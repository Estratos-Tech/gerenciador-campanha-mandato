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
  hierarchy?: string[];
  officialUrl: string;
  originalOfficialUrl: string;
  xmlSha256: string;
  scope?: DouFederalScope | null;
  parentContext?: {
    id: string;
    title: string;
    summary: string;
    hierarchy: string[];
    officialUrl: string;
    xmlSha256: string;
    scope?: DouFederalScope | null;
  };
};

export type InlabsIndexSection = { zip: boolean; pdf: boolean };
export type InlabsIndexCatalog = {
  complete: boolean;
  date: string;
  fileCount: number;
  sections: Record<'DO1' | 'DO1E', InlabsIndexSection>;
  issues: string[];
};

function plain(value: unknown): string {
  if (typeof value !== 'string') return '';
  const document = load(value);
  document('script,style').remove();
  return document.text().replace(/\s+/g, ' ').trim();
}

/** Parses only the observed public INLABS listing shape; unknown rows or pagination keep absence unproven. */
export function parseInlabsIndex(bytes: Uint8Array, expectedDay: string): InlabsIndexCatalog {
  if (!validDay(expectedDay)) throw new Error('Data inválida para o índice do INLABS.');
  const issues = new Set<string>();
  const seenNames = new Set<string>();
  const sections: InlabsIndexCatalog['sections'] = {
    DO1: { zip: false, pdf: false },
    DO1E: { zip: false, pdf: false },
  };
  let fileCount = 0;
  let complete = false;
  try {
    const $ = load(Buffer.from(bytes).toString('utf8'));
    const tables = $('#main-table');
    if (tables.length !== 1 || !tables.hasClass('table') || !tables.hasClass('table-bordered') ||
        !tables.hasClass('table-hover') || !tables.hasClass('table-sm') || !tables.hasClass('bg-white')) {
      issues.add('index-table-contract-unknown');
      return { complete, date: expectedDay, fileCount, sections, issues: [...issues] };
    }
    const table = tables.first();
    const heads = table.find('thead tr');
    const bodies = table.find('tbody');
    if (heads.length !== 1 || heads.first().children('th').map((_, node) => $(node).text().trim()).get().join('|') !== 'Nome|Tamanho|Modificado' ||
        bodies.length !== 1 || table.find('tfoot').length ||
        $('[rel="next"], .pagination, [data-next-page]').length ||
        $('a').toArray().some(node => /\b(?:próxima|proxima|next|mais)\b/i.test($(node).text()))) {
      issues.add('index-pagination-or-header-unknown');
      return { complete, date: expectedDay, fileCount, sections, issues: [...issues] };
    }
    const rows = bodies.first().children('tr').toArray();
    let infoRows = 0;
    for (const row of rows) {
      const cells = $(row).children('td');
      const anchors = $(row).find('a[href]').toArray();
      if (cells.length === 4 && cells.toArray().every(cell => $(cell).hasClass('border-0')) && anchors.length === 1) {
        const href = $(anchors[0]).attr('href') || '';
        let target: URL;
        try { target = new URL(href, 'https://inlabs.in.gov.br'); } catch { issues.add('index-info-row-invalid'); continue; }
        if (target.origin !== 'https://inlabs.in.gov.br' || target.pathname !== '/' ||
            target.searchParams.get('p') !== '' || target.searchParams.has('dl') ||
            [...target.searchParams.keys()].some(key => key !== 'p') || $(anchors[0]).text().trim() !== '..') issues.add('index-info-row-invalid');
        else infoRows++;
        continue;
      }
      if (cells.length !== 3 || anchors.length !== 1) { issues.add('index-file-row-unknown'); continue; }
      const href = $(anchors[0]).attr('href') || '';
      let target: URL;
      try { target = new URL(href, 'https://inlabs.in.gov.br'); } catch { issues.add('index-file-link-invalid'); continue; }
      const name = target.searchParams.get('dl') || '';
      if (target.origin !== 'https://inlabs.in.gov.br' || target.pathname !== '/' ||
          target.searchParams.get('p') !== expectedDay ||
          [...target.searchParams.keys()].some(key => !['p', 'dl'].includes(key)) || !name) {
        issues.add('index-file-link-invalid');
        continue;
      }
      if (seenNames.has(name)) { issues.add('index-duplicate-file'); continue; }
      seenNames.add(name);
      let section: 'DO1' | 'DO1E' | undefined;
      let format: 'zip' | 'pdf' | undefined;
      const zip = name.match(/^(\d{4}-\d{2}-\d{2})-(DO1E|DO1)\.zip$/i);
      const pdf = name.match(/^(\d{4})_(\d{2})_(\d{2})_ASSINADO_do1(?:_extra_([A-Z]))?\.pdf$/i);
      if (zip && zip[1] === expectedDay) { section = zip[2].toUpperCase() as 'DO1' | 'DO1E'; format = 'zip'; }
      else if (pdf && `${pdf[1]}-${pdf[2]}-${pdf[3]}` === expectedDay) { section = pdf[4] ? 'DO1E' : 'DO1'; format = 'pdf'; }
      else {
        // Other DOU sections are valid entries, but they must still follow a recognizable date/name contract.
        const otherZip = name.match(/^(\d{4}-\d{2}-\d{2})-(DO[23]E?)\.zip$/i);
        const otherPdf = name.match(/^(\d{4})_(\d{2})_(\d{2})_ASSINADO_do[23](?:_extra_[A-Z])?\.pdf$/i);
        if ((otherZip && otherZip[1] === expectedDay) || (otherPdf && `${otherPdf[1]}-${otherPdf[2]}-${otherPdf[3]}` === expectedDay)) {
          fileCount++;
          continue;
        }
        issues.add('index-filename-unknown');
        continue;
      }
      if (format === 'zip' && sections[section].zip) issues.add('index-duplicate-section-zip');
      sections[section][format] = true;
      fileCount++;
    }
    if (!rows.length || infoRows !== 1 || fileCount < 1) issues.add('index-catalog-not-enumerable');
    complete = issues.size === 0;
  } catch {
    issues.add('index-html-invalid');
  }
  return { complete, date: expectedDay, fileCount, sections, issues: [...issues] };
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
    ...(hierarchy?.length ? { hierarchy } : {}), ...(idMateria !== undefined ? { idMateria } : {}), originalOfficialUrl,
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
  const values = [...records.values()];
  for (const record of values) {
    if (record.title) continue;
    const parents = record.idMateria ? values.filter((candidate) =>
      candidate.id !== record.id && candidate.title && candidate.idMateria === record.idMateria &&
      candidate.section === record.section && candidate.edition === record.edition &&
      candidate.occurredOn === record.occurredOn &&
      JSON.stringify(candidate.hierarchy || []) === JSON.stringify(record.hierarchy || [])) : [];
    if (parents.length === 1) {
      const parent = parents[0];
      record.parentContext = {
        id: parent.id,
        title: parent.title,
        summary: parent.summary,
        hierarchy: [...(parent.hierarchy || [])],
        officialUrl: parent.officialUrl,
        xmlSha256: parent.xmlSha256,
        scope: parent.scope,
      };
      record.scope = parent.scope;
    } else {
      warnings.add('document-needs-parent-context');
    }
  }
  return { coverage: 'unverified' as const, date: input.date, archiveSha256: sha256(input.bytes),
    xmlFiles: documents.length, skippedOtherDates, rejectedFiles, records: [...records.values()], warnings: [...warnings] };
}
