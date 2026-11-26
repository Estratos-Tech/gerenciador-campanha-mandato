import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { unzipSync } from 'fflate';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { confirmsFederalScope, douFederalCandidate, type DouFederalScope } from './legislative-monitor-dou-scope';

const MAX_ZIP_BYTES = 80_000_000;
const MAX_XML_BYTES = 4_000_000;
const MAX_EXPANDED_BYTES = 64_000_000;
const MAX_FILES = 3000;
const MAX_ZIP_ENTRIES = 30_000;
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const validDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export type DouArchiveRecord = {
  id: string;
  idMateria?: string;
  section: string;
  edition: string;
  page: string;
  occurredOn: string;
  title: string;
  summary: string;
  body: string;
  officialUrl: string;
  originalOfficialUrl: string;
  xmlSha256: string;
  scope?: DouFederalScope | null;
};

function plain(value: unknown): string {
  if (typeof value !== 'string') return '';
  const document = load(value);
  document('script,style').remove();
  return document.text().replace(/\s+/g, ' ').trim();
}

function readRecord(bytes: Uint8Array, expectedDay: string): DouArchiveRecord {
  const declaration = Buffer.from(bytes.subarray(0, 200)).toString('ascii');
  const encoding = declaration.match(/<\?xml\b[^>]*encoding\s*=\s*['"]([^'"]+)/i)?.[1]?.toLowerCase() || 'utf-8';
  if (!['utf-8', 'utf8', 'iso-8859-1', 'windows-1252'].includes(encoding)) throw new Error('unsupported-xml-encoding');
  const xml = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('xml-declaration-refused');
  if (XMLValidator.validate(xml) !== true) throw new Error('invalid-xml');
  const parsed = new XMLParser({
    ignoreAttributes: false, parseTagValue: false, parseAttributeValue: false,
    transformTagName: name => name.toLowerCase(), transformAttributeName: name => name.toLowerCase(),
  }).parse(xml);
  const article = parsed.xml?.article ?? parsed.article;
  if (!article || Array.isArray(article) || typeof article !== 'object') throw new Error('unexpected-xml-contract');
  const id = article['@_id'];
  const section = article['@_pubname'];
  const date = article['@_pubdate'];
  const edition = article['@_editionnumber'];
  const page = article['@_numberpage'];
  if (typeof id !== 'string' || !/^\d{1,40}$/.test(id) ||
      typeof section !== 'string' || !/^DO1(?:E|_EXTRA_[A-Z])?$/.test(section) ||
      typeof date !== 'string' || !/^\d{2}\/\d{2}\/\d{4}$/.test(date) || date.split('/').reverse().join('-') !== expectedDay ||
      typeof edition !== 'string' || !/^\d+(?:-[A-Z])?$/.test(edition) ||
      typeof page !== 'string' || !/^[1-9]\d*$/.test(page)) throw new Error('invalid-official-metadata');
  let officialUrl: URL;
  try { officialUrl = new URL(article['@_pdfpage']); } catch { throw new Error('invalid-official-url'); }
  const originalOfficialUrl = officialUrl.href;
  // Official historical XMLs use this HTTP PDF link; preserve it and expose the HTTPS equivalent.
  if (officialUrl.protocol === 'http:' && officialUrl.hostname === 'pesquisa.in.gov.br' &&
      officialUrl.pathname === '/imprensa/jsp/visualiza/index.jsp') officialUrl.protocol = 'https:';
  if (officialUrl.protocol !== 'https:' || !['www.in.gov.br', 'pesquisa.in.gov.br'].includes(officialUrl.hostname) ||
      officialUrl.port || officialUrl.username || officialUrl.password) throw new Error('invalid-official-url');
  const title = plain(article.body?.identifica || article.body?.titulo);
  const summary = plain(article.body?.ementa);
  const body = plain(article.body?.texto);
  const hierarchy = typeof article['@_artcategory'] === 'string' ? article['@_artcategory'].split('/').map((part: string) => part.trim()).filter(Boolean) : undefined;
  const candidate = douFederalCandidate({ artType: article['@_arttype'], hierarchyList: hierarchy });
  if (!body || candidate === undefined) throw new Error('incomplete-document');
  const idMateria = article['@_idmateria'];
  if (idMateria !== undefined && (typeof idMateria !== 'string' || !/^\d{1,40}$/.test(idMateria))) throw new Error('invalid-official-metadata');
  return { id, section, edition, page, occurredOn: expectedDay, title, summary, body,
    ...(idMateria !== undefined ? { idMateria } : {}), originalOfficialUrl,
    officialUrl: officialUrl.href, xmlSha256: sha256(bytes),
    scope: !title ? undefined : candidate && confirmsFederalScope(candidate, summary, body) ? candidate : null };
}

/** Local review of an INLABS archive. Parsing documents does not certify publication time or completeness. */
export function auditDouXmlArchive(input: { bytes: Uint8Array; date: string }) {
  if (!validDay(input.date)) throw new Error('Data inválida para o arquivo do DOU.');
  if (input.bytes.byteLength > MAX_ZIP_BYTES) throw new Error('ZIP excede o limite de tamanho.');
  if (Buffer.from(input.bytes.subarray(0, 4)).toString('hex') !== '504b0304') throw new Error('Arquivo ZIP ausente ou inválido.');
  let expandedBytes = 0;
  let entryCount = 0;
  let selectedFiles = 0;
  let skippedOtherDates = 0;
  const names = new Set<string>();
  const files = unzipSync(input.bytes, { filter(file) {
    entryCount++;
    if (entryCount > MAX_ZIP_ENTRIES) throw new Error('ZIP excede o limite de entradas.');
    if (/^[\\/]|^[a-z]:/i.test(file.name) || file.name.split(/[\\/]/).includes('..') || /\0/.test(file.name) || file.name.length > 512) {
      throw new Error('ZIP contém caminho inseguro.');
    }
    if (names.has(file.name)) throw new Error('ZIP contém caminho duplicado.');
    names.add(file.name);
    if (!/\.xml$/i.test(file.name)) return false;
    const fileDay = file.name.match(/_(\d{8})_/i)?.[1];
    if (fileDay && fileDay !== input.date.replaceAll('-', '')) { skippedOtherDates++; return false; }
    selectedFiles++;
    if (selectedFiles > MAX_FILES) throw new Error('ZIP excede o limite de XMLs da data.');
    expandedBytes += file.originalSize;
    if (file.originalSize > MAX_XML_BYTES || expandedBytes > MAX_EXPANDED_BYTES) throw new Error('ZIP excede o limite de expansão.');
    return true;
  } });
  const documents = Object.values(files);
  if (!documents.length) throw new Error('ZIP não contém XML para revisão.');
  const records = new Map<string, DouArchiveRecord>();
  const warnings = new Set<string>();
  let rejectedFiles = 0;
  for (const bytes of documents) {
    try {
      if (bytes.byteLength > MAX_XML_BYTES) throw new Error('xml-size-exceeded');
      const record = readRecord(bytes, input.date);
      if (!record.title) warnings.add('document-needs-parent-context');
      const key = `${record.section}:${record.edition}:${record.id}`;
      const previous = records.get(key);
      if (previous && previous.xmlSha256 !== record.xmlSha256) throw new Error('conflicting-official-id');
      records.set(key, record);
    } catch (error) {
      rejectedFiles++;
      const code = error instanceof Error ? error.message : 'invalid-document';
      warnings.add(/^[a-z-]+$/.test(code) ? code : 'invalid-document');
    }
  }
  return { coverage: 'unverified' as const, date: input.date, archiveSha256: sha256(input.bytes),
    xmlFiles: documents.length, skippedOtherDates, rejectedFiles, records: [...records.values()], warnings: [...warnings] };
}
