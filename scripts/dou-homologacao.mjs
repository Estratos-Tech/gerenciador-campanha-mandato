import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';

const origin = 'https://www.in.gov.br';
const sections = ['do1', 'do1e'];
const hour = 60 * 60 * 1000;
const brazilDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' });

async function readHtml(url, fetch) {
  const response = await fetch(url, { headers: { Accept: 'text/html' }, redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

function indexEntries(html, date, section) {
  const script = html.match(/<script\b[^>]*\bid=["']params["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!script) throw new Error('Índice oficial ausente');
  const payload = JSON.parse(script[1]);
  if (payload.dateUrl !== date || !payload.section?.split(',').includes(section.toUpperCase()) ||
      !Array.isArray(payload.jsonArray)) {
    throw new Error('Índice com data, seção ou formato inesperado');
  }
  if (payload.jsonArray.length === 0 && (section !== 'do1e' || payload.typeNormDay?.DO1E !== false)) {
    throw new Error('Índice vazio sem confirmação de ausência de edição');
  }
  const listedSections = payload.section.split(',');
  return payload.jsonArray.map((row) => {
    const slug = row?.urlTitle;
    const id = typeof slug === 'string' && /^[a-z0-9.*_/-]+$/i.test(slug) ? slug.match(/-(\d+)$/)?.[1] : null;
    if (!id || slug.split('/').includes('..') || !listedSections.includes(row.pubName) ||
        row.pubDate !== date.replaceAll('-', '/') || !/^\d+(?:-[A-Z])?$/.test(row.editionNumber ?? '') ||
        !/^\d+$/.test(row.numberPage ?? '')) {
      throw new Error('Publicação com metadados incompletos');
    }
    return {
      id, edition: row.editionNumber, section: row.pubName, page: row.numberPage,
      source: new URL(`/web/dou/-/${slug}`, origin).href,
    };
  });
}

async function readEdition(article, fetch) {
  try {
    const html = await readHtml(new URL(article.source), fetch);
    if (!/<div\b[^>]*\bclass=["'][^"']*\btexto-dou\b[^"']*["'][^>]*>[\s\S]*?<p\b[^>]*>\s*\S/i.test(html)) {
      throw new Error('Corpo do ato ausente');
    }
    return { ...article, sha256: createHash('sha256').update(html).digest('hex') };
  } catch (error) {
    return { ...article, error: error.message };
  }
}

const certifiedCatalog = new URL('https://pesquisa.in.gov.br/imprensa/core/jornalList.action');

async function readCertifiedEditions(date, fetch) {
  const home = new URL('/inicio', origin);
  const html = await readHtml(home, fetch);
  const codes = (section) => {
    const value = html.match(new RegExp(`jornais\\['${section}'\\]\\s*=\\s*(\\[[0-9,\\s]+\\]);`))?.[1];
    if (!value) throw new Error('Formulário certificado sem códigos de seção conhecidos');
    return JSON.parse(value).join(',');
  };
  const [day, month, year] = date.split('-');
  const calendar = `${day}/${month}/${year}`;
  const body = new URLSearchParams({
    'edicao.jornal_hidden': codes('todos'), 'edicao.txtPesquisa': '',
    'edicao.dtInicio': `${day}/${month}`, 'edicao.dtFim': `${day}/${month}`,
    'edicao.ano': year, 'edicao.fonetica': 'null', g: '68942', t: 'com.liferay.journal.model.JournalArticle',
  });
  for (const section of ['todos', 'do1', 'do2', 'do3']) body.append('__checkbox_edicao.jornal', codes(section));
  for (const section of sections) {
    body.append('edicao.jornal', codes(section));
    body.append('jornal', section);
  }
  const response = await fetch(certifiedCatalog, {
    method: 'POST', body, headers: { Accept: 'text/html', Referer: home.href },
    redirect: 'error', signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const page = await response.text();
  const editions = [...page.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(([, row]) => {
    const link = row.match(/\.\.\/jsp\/visualiza\/index\.jsp\?([^'"]+)/i)?.[1];
    if (!link) return [];
    const parts = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .slice(0, 4).map(([, value]) => value.replace(/<[^>]*>/g, '').trim());
    const [label, number, dateLabel, pagesLabel] = parts;
    const normalized = (label ?? '').normalize('NFD').replace(/\p{M}/gu, '');
    if (!/\bSecao 1\b/i.test(normalized)) return [];
    const params = new URLSearchParams(link.replaceAll('&amp;', '&'));
    const code = params.get('jornal');
    const pages = Number(params.get('totalArquivos'));
    const extra = normalized.match(/\bExtra ([A-Z])\b/i)?.[1]?.toUpperCase();
    if (!/^\d+$/.test(number) || dateLabel !== calendar || params.get('data') !== calendar ||
        !/^\d+$/.test(code ?? '') || String(pages) !== pagesLabel || !Number.isSafeInteger(pages) || pages < 1 ||
        (/\bExtra\b/i.test(normalized) && !extra)) throw new Error('Edição certificada com metadados inconsistentes');
    const source = new URL('/imprensa/jsp/visualiza/index.jsp', certifiedCatalog);
    source.search = new URLSearchParams({ jornal: code, pagina: '1', data: calendar, totalArquivos: String(pages) });
    return [{ section: extra ? 'do1e' : 'do1', edition: extra ? `${number}-${extra}` : number, pages, source: source.href }];
  });
  if (!editions.length && !/Nenhum registro encontrado para a pesquisa/i.test(page)) throw new Error('Catálogo certificado sem resultado reconhecível');
  return editions;
}

function compareCertifiedEditions(section, rows, certified) {
  const info = { source: certifiedCatalog.href };
  if (certified.error || !rows) return { ...info, status: 'unavailable', error: certified.error || 'Índice HTML indisponível' };
  const catalog = certified.editions.filter(edition => edition.section === section);
  const indexed = new Map();
  for (const row of rows) {
    if (!indexed.has(row.edition)) indexed.set(row.edition, new Set());
    indexed.get(row.edition).add(Number(row.page));
  }
  const missingInIndex = catalog.filter(item => !indexed.has(item.edition)).map(item => item.edition);
  const known = new Set(catalog.map(item => item.edition));
  const missingInCatalog = [...indexed.keys()].filter(edition => !known.has(edition));
  const editions = catalog.map(item => {
    const starts = [...(indexed.get(item.edition) ?? [])];
    return {
      ...item,
      indexedStarts: starts.length,
      outsideCertifiedRange: starts.filter(page => page < 1 || page > item.pages),
    };
  });
  const mismatch = missingInIndex.length || missingInCatalog.length || editions.some(item => item.outsideCertifiedRange.length);
  return { ...info, status: mismatch ? 'mismatch' : 'aligned', editions, missingInIndex, missingInCatalog };
}

export async function runDouCycle({ date, seen, fetch = globalThis.fetch, certified = false }) {
  const evidence = certified
    ? readCertifiedEditions(date, fetch).then(editions => ({ editions }), error => ({ error: error.message }))
    : null;
  const indexedBySection = new Map();
  const reports = await Promise.all(sections.map(async (section) => {
    const url = new URL('/leiturajornal', origin);
    url.search = new URLSearchParams({ data: date, secao: section });
    const report = { date, section, source: url.href, observedAt: new Date().toISOString(), coverage: 'index-sample' };
    let rows;
    try {
      rows = indexEntries(await readHtml(url, fetch), date, section);
    } catch (error) {
      return { ...report, status: 'error', error: error.message };
    }
    const unique = new Map(rows.map((row) => [row.id, row]));
    indexedBySection.set(section, [...unique.values()]);
    const previous = seen.get(section) ?? new Set();
    const discovered = [...unique.keys()].filter((id) => !previous.has(id)).length;
    const baseline = !seen.has(section);
    seen.set(section, new Set([...previous, ...unique.keys()]));
    if (rows.length === 0) return { ...report, status: 'empty', baseline, discovered: 0, repeated: 0 };

    const samples = new Map();
    for (const row of unique.values()) {
      if (!samples.has(row.edition)) samples.set(row.edition, row);
    }
    const editions = [];
    for (const sample of samples.values()) editions.push(await readEdition(sample, fetch));
    const status = editions.some((edition) => edition.error) ? 'partial' : 'ok';
    return { ...report, status, baseline, discovered, repeated: unique.size - discovered, editions };
  }));
  if (!evidence) return reports;
  const catalog = await evidence;
  return reports.map(report => ({ ...report, certified: compareCertifiedEditions(report.section, indexedBySection.get(report.section), catalog) }));
}

async function main() {
  const { values } = parseArgs({ options: { once: { type: 'boolean' }, date: { type: 'string' }, certified: { type: 'boolean' } } });
  if (values.date) {
    const input = new Date(`${values.date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date) || Number.isNaN(+input) ||
        input.toISOString().slice(0, 10) !== values.date) {
      throw new Error('Use --date=AAAA-MM-DD para a data da edição');
    }
  }
  const seen = new Map();
  const sampledSections = new Set();
  let incomplete = false;
  for (let cycle = 1; cycle <= (values.once ? 1 : 2); cycle += 1) {
    const startedAt = Date.now();
    const date = values.date ? values.date.split('-').reverse().join('-') : brazilDate.format().replaceAll('/', '-');
    const reports = await runDouCycle({ date, seen, certified: values.certified });
    for (const report of reports) {
      console.log(JSON.stringify({ cycle, ...report }));
      if (report.status === 'ok') sampledSections.add(report.section);
      if (report.status === 'error' || report.status === 'partial' ||
          (report.certified && report.certified.status !== 'aligned')) incomplete = true;
    }
    if (!values.once && cycle === 1) await wait(Math.max(0, hour - (Date.now() - startedAt)));
  }
  const pending = sections.filter((section) => !sampledSections.has(section));
  console.log(JSON.stringify({ result: incomplete || pending.length ? 'incomplete' : 'samples-read', pending }));
  if (incomplete || pending.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
