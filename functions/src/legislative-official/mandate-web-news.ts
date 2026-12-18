import { HttpsError } from 'firebase-functions/v2/https';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { load } from 'cheerio';
import { validPeriod } from '../mandate-content';

const FEED = 'https://news.google.com/rss/search';
const MAX_BYTES = 2_000_000;
const MAX_ITEMS = 100;
const malformed = () => new HttpsError('data-loss', 'Google News retornou RSS inválido ou metadados inesperados.');

function plainText(value: unknown): string {
  if (typeof value !== 'string' || value.length > 10000) throw malformed();
  const $ = load(value);
  $('script, style, iframe, object').remove();
  const text = $.root().text().replace(/\s+/g, ' ').trim();
  if (!text || text.length > 2000) throw malformed();
  return text;
}
function newsLink(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096) throw malformed();
  let url: URL;
  try { url = new URL(value); } catch { throw malformed(); }
  if (url.protocol !== 'https:' || url.hostname !== 'news.google.com' ||
      url.port || url.username || url.password || !/^\/rss\/articles\/[A-Za-z0-9_-]+$/.test(url.pathname)) throw malformed();
  return url.href;
}

export type WebNewsMetadata = { title: string; publishedAt: string; url: string; publisher: string };

export function parseWebNewsRss(xml: string): WebNewsMetadata[] {
  // No DTD/custom entities, external entities, HTML pages or recovered malformed XML.
  if (Buffer.byteLength(xml) > MAX_BYTES || /<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw malformed();
  let raw: any;
  try {
    raw = new XMLParser({ ignoreAttributes: false, parseTagValue: false, parseAttributeValue: false }).parse(xml);
  } catch { throw malformed(); }
  const channel = raw?.rss?.channel;
  if (raw?.rss?.['@_version'] !== '2.0' || !channel || typeof channel !== 'object' || Array.isArray(channel) || typeof channel.title !== 'string') throw malformed();
  const items = channel.item === undefined ? [] : Array.isArray(channel.item) ? channel.item : [channel.item];
  if (items.length > MAX_ITEMS) throw new HttpsError('resource-exhausted', 'RSS excedeu o limite de 100 itens. Refine o período.');
  return items.map((item: any) => {
    if (!item || typeof item.pubDate !== 'string' || !Number.isFinite(Date.parse(item.pubDate))) throw malformed();
    return {
      title: plainText(item.title),
      publishedAt: new Date(item.pubDate).toISOString(),
      url: newsLink(item.link),
      publisher: plainText(typeof item.source === 'string' ? item.source : item.source?.['#text']),
    };
  });
}

export type WebNewsInput = { start: string; end: string; identity: { name: string } };
export type WebNewsFeedResult = Awaited<ReturnType<typeof webNewsQuery>>;

// Also used before constructing the persistent cache key/document.
export function prepareWebNewsQuery(data: WebNewsInput) {
  if (typeof data.start !== 'string' || typeof data.end !== 'string') throw new HttpsError('invalid-argument', 'Informe datas válidas.');
  validPeriod(data.start, data.end);
  const name = data.identity?.name;
  if (typeof name !== 'string' || !name.trim() || name.length > 200 ||
      [...name].some(char => char === '"' || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127))
    throw new HttpsError('failed-precondition', 'Revise o nome do parlamentar no cadastro do cliente.');
  const before = new Date(Date.parse(data.end) + 86400000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(before)) throw new HttpsError('invalid-argument', 'Data final fora do intervalo suportado.');
  const query = `"${name.normalize('NFC').trim().replace(/\s+/g, ' ')}" after:${data.start} before:${before}`;
  const url = new URL(FEED);
  url.search = new URLSearchParams({ hl: 'pt-BR', gl: 'BR', ceid: 'BR:pt-419', q: query }).toString();
  return { query, url };
}

// Called after authorization: registered tenant identity or an explicitly selected research topic.
export async function webNewsQuery(data: WebNewsInput) {
  const { query, url } = prepareWebNewsQuery(data);
  let xml: string;
  try {
    const response = await fetch(url.href, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
      redirect: 'error', signal: AbortSignal.timeout(18000),
    });
    if (!response.ok) throw new HttpsError('unavailable', `Google News indisponível (HTTP ${response.status}).`);
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!mime || !['application/rss+xml', 'application/xml', 'text/xml'].includes(mime)) throw malformed();
    if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new HttpsError('resource-exhausted', 'RSS excedeu o limite de tamanho.');
    if (!response.body) throw malformed();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) throw new HttpsError('resource-exhausted', 'RSS excedeu o limite de tamanho.');
        chunks.push(value);
      }
      xml = Buffer.concat(chunks).toString('utf8');
    } finally { await reader.cancel(); reader.releaseLock(); }
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('unavailable', 'Não foi possível consultar o RSS do Google News (rede, redirecionamento ou tempo limite).');
  }
  const rows = parseWebNewsRss(xml).filter(row => row.publishedAt.slice(0, 10) >= data.start && row.publishedAt.slice(0, 10) <= data.end);
  return {
    rows, count: rows.length, source: 'Google News RSS',
    period: { start: data.start, end: data.end }, query, feedUrl: url.href,
    checkedAt: new Date().toISOString(),
    scope: 'Somente metadados do RSS; nenhum artigo foi acessado. Cobertura limitada pelo Google News, sujeita a homônimos e sem garantia de exaustividade.',
  };
}
