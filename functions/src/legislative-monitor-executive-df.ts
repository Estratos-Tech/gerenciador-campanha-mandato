import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { mapLimit, normalizeMatchText, type MonitorEvent, type MonitorSource, type MonitorSourceResponse } from './legislative-monitor-core';
import { boundedSourceFetch, finishSourceRecovery, openSourceRecovery, readSourceBytes, type SourceRecovery } from './legislative-monitor-recovery';

type Input = Parameters<MonitorSource['collect']>[0];
type ListingRow = { _source?: Record<string, any>; _metadata?: Record<string, any> };
type DfDaily = { day: string; page: number; total?: number; firstPageIds: string[]; ids: string[]; hashes: string[]; complete: boolean };
type DfRecovery = SourceRecovery & { scanDay?: string; dayIds?: string[]; dayHashes?: string[]; daily?: DfDaily };
type Limits = { pageSize?: number; maxListPages?: number; maxItems?: number; maxRequests?: number };

const PORTAL = 'https://www.sinj.df.gov.br';
const DATATABLE = `${PORTAL}/sinj/ashx/Datatable/ResultadoDePesquisaDiarioDatatable.ashx`;
const ISSUE_TEXT = `${PORTAL}/sinj/TextoArquivoDiario.aspx`;
const MAX_JSON = 5_000_000;
const MAX_HTML = 11_000_000;
const MAX_ACT_TEXT = 500_000;
const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const clean = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const validDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const dayText = (value: unknown): string | undefined => {
  const match = typeof value === 'string' && value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return undefined;
  const date = `${match[3]}-${match[2]}-${match[1]}`;
  return validDay(date) ? date : undefined;
};
const saoPauloDay = (value: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
function nextDay(value: string): string {
  return new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

const columns = ['', '_score', 'nm_tipo_fonte', 'nr_diario', 'secao_diario', 'dt_assinatura', '', 'function'];
function listingBody(day: string, start: number, size: number, echo: number): URLSearchParams {
  const [year, month, date] = day.split('-');
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries({ ch_tipo_fonte: '1', tipo_pesquisa: 'diario', nm_tipo_fonte: 'DODF', op_dt_assinatura: 'igual' })) form.append(key, value);
  form.append('dt_assinatura', `${date}/${month}/${year}`);
  form.append('dt_assinatura', '');
  form.append('bbusca', 'sinj_diario');
  form.append('sEcho', String(echo));
  form.append('iColumns', String(columns.length));
  form.append('sColumns', columns.join(','));
  form.append('iDisplayStart', String(start));
  form.append('iDisplayLength', String(size));
  form.append('sSearch', '');
  form.append('bRegex', 'false');
  form.append('iSortCol_0', '1');
  form.append('sSortDir_0', 'desc');
  form.append('iSortingCols', '1');
  columns.forEach((column, index) => {
    form.append(`mDataProp_${index}`, column);
    form.append(`sSearch_${index}`, '');
    form.append(`bRegex_${index}`, 'false');
    form.append(`bSearchable_${index}`, 'true');
    form.append(`bSortable_${index}`, index > 0 && index < 7 ? 'true' : 'false');
  });
  return form;
}

async function bytes(response: Response, max: number, contentType: RegExp): Promise<Buffer> {
  if (!response.ok) throw new Error(`SINJ HTTP ${response.status}.`);
  if (!contentType.test(response.headers.get('content-type') || '')) throw new Error('SINJ respondeu em formato inesperado.');
  return readSourceBytes(response, max);
}

function listingRow(raw: ListingRow, date: string): { id: string; docId: string; fileId: string; issueNumber: string; issueDate: string; edition: string; row: Record<string, any> } {
  const row = raw?._source;
  const metadata = raw?._metadata || row?._metadata;
  const issueDate = dayText(row?.dt_assinatura);
  const issueNumber = String(row?.nr_diario ?? '').trim();
  const file = Array.isArray(row?.arquivos) && row.arquivos.length === 1 ? row.arquivos[0]?.arquivo_diario : undefined;
  const fileId = clean(file?.id_file);
  const docId = String(metadata?.id_doc ?? '');
  if (!row || clean(row.nm_tipo_fonte).toLocaleUpperCase('pt-BR') !== 'DODF' || issueDate !== date || !/^\d+$/.test(issueNumber) || !/^\d{1,20}$/.test(docId) || !UUID.test(fileId) || clean(file?.filename).length > 240) {
    throw new Error('Registro DODF sem data, identificação oficial ou arquivo único verificável.');
  }
  return { id: fileId, docId, fileId, issueNumber, issueDate, edition: clean(row.nm_tipo_edicao), row };
}

function pageSections(html: string): { pages: Array<{ number: number; text: string }>; preamble?: string; warning?: string } {
  const $ = load(html);
  const container = $('#div_texto');
  if (!container.length) return { pages: [], warning: 'Texto oficial da edição sem a área #div_texto.' };
  container.find('script,style,noscript').remove();
  container.find('br').replaceWith('\n');
  container.find('p,div,tr,li,h1,h2,h3,h4,h5,h6,td').append('\n');
  const text = container.text().replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  const marks = [...text.matchAll(/\f\s*PÁGINA\s*(\d{1,4})\s*/giu)];
  if (!marks.length) return { pages: [], warning: 'Edição sem marcadores impressos de página; segmentação não comprovada.' };
  const pages = marks.map((mark, index) => ({
    number: Number(mark[1]),
    text: text.slice((mark.index || 0) + mark[0].length, marks[index + 1]?.index ?? text.length),
  }));
  if (pages.some((page, index) => !Number.isSafeInteger(page.number) || page.number < 1 || (index > 0 && page.number !== pages[index - 1].number + 1))) {
    return { pages, warning: 'Marcadores de página ausentes, repetidos ou não contíguos; cobertura da edição é parcial.' };
  }
  const preamble = text.slice(0, marks[0].index || 0);
  return { pages, preamble, ...(preamble.trim() || pages[0].number !== 1 ? { warning: 'Texto anterior ao primeiro marcador não tem página comprovada; apenas contexto institucional é aproveitado e a edição permanece parcial.' } : {}) };
}

const ACT_PREFIX = /^(PORTARIA(?:\s+CONJUNTA)?|DECRETO(?:\s+LEGISLATIVO)?|LEI(?:\s+COMPLEMENTAR)?|RESOLUÇÃO(?:\s+NORMATIVA)?|INSTRUÇÃO(?:\s+NORMATIVA)?|ORDEM\s+DE\s+SERVIÇO|EDITAL|AVISO|EXTRATO|ATO|DECISÃO|DESPACHO|RETIFICAÇÃO|CONTRATO|CONVÊNIO|TERMO(?:\s+DE\s+[A-ZÀ-Ü]+)?|DELIBERAÇÃO|COMUNICADO|CIRCULAR|APOSTILA|REGIMENTO|CHAMAMENTO\s+PÚBLICO)\b/i;
const OTHER_POWER = /^(?:PODER\s+(?:LEGISLATIVO|JUDICIÁRIO|JUDICIARIO)(?:\b|\s)|CÂMARA\s+LEGISLATIVA(?:\s+DO\s+(?:DISTRITO\s+FEDERAL|DF))?\b|TRIBUNAL\s+DE\s+(?:CONTAS\s+DO\s+DISTRITO\s+FEDERAL|JUSTIÇA\s+DO\s+DISTRITO\s+FEDERAL)(?:\b|\s)|MINISTÉRIO\s+PÚBLICO(?:\s+DO\s+DISTRITO\s+FEDERAL\s+E\s+TERRITÓRIOS)?\b|DEFENSORIA\s+PÚBLICA(?:\s+DO\s+DISTRITO\s+FEDERAL)?\b)/i;
const EXEC_POWER = /^(?:PODER\s+EXECUTIVO|GOVERNO\s+DO\s+DISTRITO\s+FEDERAL|GOVERNO\s+DO\s+DF)$/i;
const ORG_HEADING = /^(?:SECRETARIA(?:\s+DE\s+ESTADO)?\s+DE\s+.+|GABINETE\s+DO\s+GOVERNADOR(?:\s+DO\s+DISTRITO\s+FEDERAL)?|CASA\s+CIVIL(?:\s+DO\s+DISTRITO\s+FEDERAL)?|CONTROLADORIA-GERAL\s+DO\s+DISTRITO\s+FEDERAL|PROCURADORIA-GERAL\s+DO\s+DISTRITO\s+FEDERAL|POLÍCIA\s+(?:CIVIL|MILITAR)\s+DO\s+DISTRITO\s+FEDERAL|CORPO\s+DE\s+BOMBEIROS\s+MILITAR\s+DO\s+DISTRITO\s+FEDERAL|DEPARTAMENTO\s+DE\s+TRÂNSITO\s+DO\s+DISTRITO\s+FEDERAL|DETRAN-DF|AGÊNCIA\s+DE\s+FISCALIZAÇÃO\s+DO\s+DISTRITO\s+FEDERAL|FUNDAÇÃO\s+.+\s+DO\s+DISTRITO\s+FEDERAL|AUTARQUIA\s+.+\s+DO\s+DISTRITO\s+FEDERAL)$/i;
const UNKNOWN_ORG_HEADING = /^(?:COMPANHIA|INSTITUTO|FUNDAÇÃO|FUNDACAO|AGÊNCIA|AGENCIA|AUTARQUIA|DEPARTAMENTO|CONSELHO|EMPRESA|HOSPITAL|UNIVERSIDADE|CENTRAL|INSTITUIÇÃO|INSTITUICAO|ORGANIZAÇÃO|ORGANIZACAO)\b/;
const SECTION_HEADING = /^(?:SEÇÃO\s+(?:I|II|III|IV|V|VI|VII|VIII|IX|X)\b|SUMÁRIO|ÍNDICE)$/i;
// Formal institutional names confirmed in SINJ Decrees 44.407/2023 and 48.539/2026.
const VERIFIED_ORG_NAMES = new Set(['FUNDAÇÃO HEMOCENTRO DE BRASÍLIA', 'UNIVERSIDADE DO DISTRITO FEDERAL PROFESSOR JORGE AMAURY MAIA NUNES']);
const isOrganHeading = (line: string) => ORG_HEADING.test(line) || VERIFIED_ORG_NAMES.has(line);

type Segment = { title: string; text: string; pageStart: number; pageEnd: number; ordinal: number; organ?: string };
function segmentActs(pages: Array<{ number: number; text: string }>, preamble = ''): { acts: Segment[]; warnings: string[] } {
  const acts: Segment[] = [];
  const warnings = new Set<string>();
  const ordinals = new Map<string, number>();
  let power: 'executive' | 'other' | undefined;
  let organ: string | undefined;
  let current: Segment | undefined;
  // Unnumbered material supplies only explicit institutional context, never an act or a page.
  for (const rawLine of preamble.split('\n')) {
    const line = clean(rawLine);
    if (line !== line.toLocaleUpperCase('pt-BR')) continue;
    if (EXEC_POWER.test(line)) { power = 'executive'; organ = undefined; }
    else if (OTHER_POWER.test(line)) { power = 'other'; organ = undefined; }
    else if (power === 'executive' && isOrganHeading(line) && line.length <= 180) organ = line;
    else if (UNKNOWN_ORG_HEADING.test(line)) organ = undefined;
  }
  const finish = () => {
    if (!current) return;
    current.text = clean(current.text);
    // An issuing role in the opening sentence is evidence of authorship, unlike a topical mention.
    const issuer = current.text.slice(current.title.length).trim().match(/^(?:O|A)\s+SECRET[ÁA]RI[OA](?:-EXECUTIV[OA])?,?\s+D[AO]\s+(SECRETARIA\s+DE\s+ESTADO\s+D[EAO]S?\s+[A-ZÀ-Ü ,]+?\s+DO\s+DISTRITO\s+FEDERAL)(?:,|\s+no uso)/i)?.[1];
    if (!current.organ && issuer) current.organ = clean(issuer).toLocaleUpperCase('pt-BR');
    if (power === 'executive' && current.organ && current.text.length <= MAX_ACT_TEXT) acts.push(current);
    else if (power === 'executive') warnings.add(`Trecho do Executivo na página ${current.pageStart} sem órgão ou limites verificáveis foi omitido.`);
    current = undefined;
  };
  for (const page of pages) {
    for (const rawLine of page.text.split('\n')) {
      const line = clean(rawLine);
      if (!line) continue;
      if (SECTION_HEADING.test(line)) continue;
      if (EXEC_POWER.test(line)) { finish(); power = 'executive'; organ = undefined; continue; }
      if (OTHER_POWER.test(line) && line.length <= 180 && line === line.toLocaleUpperCase('pt-BR')) { finish(); power = 'other'; organ = undefined; continue; }
      const organLine = line.replace(/^(SECRETARIA(?: DE ESTADO)?) D[AO]S? /, '$1 DE ');
      if (power === 'executive' && isOrganHeading(organLine) && line.length <= 180 && line === line.toLocaleUpperCase('pt-BR')) {
        finish(); organ = line.toLocaleUpperCase('pt-BR'); continue;
      }
      if (power === 'executive' && (UNKNOWN_ORG_HEADING.test(line) || /^SECRETARIA\b/.test(line)) && line.length <= 180 && !/[a-z]/.test(line.replace(/\bn[º°]/g, 'Nº'))) {
        finish(); organ = undefined;
        warnings.add(`Cabeçalho de órgão não catalogado na página ${page.number}; atos seguintes não herdam o órgão anterior.`);
        continue;
      }
      // SINJ plain text can concatenate a dated title with its opening paragraph.
      const datedTitle = line.match(/^(.{1,190}?,?\s+DE\s+\d{1,2}\s+DE\s+[A-ZÇÃÕÉÍÓÚ]+\s+DE\s+\d{4})(?=\s|$)/)?.[1];
      const title = datedTitle && ACT_PREFIX.test(datedTitle) ? datedTitle : line;
      const prefix = line.match(ACT_PREFIX)?.[0];
      const mixedDatedTitle = prefix && /^\s+N[º°.]?\s*\d[\d./-]*,?\s+DE\s+\d{1,2}\s+DE\s+[A-ZÇÃÕÉÍÓÚ]+\s+DE\s+\d{4}\.?$/i.test(line.slice(prefix.length));
      const titleCandidate = ACT_PREFIX.test(title) && title.length <= 240 && (!/[a-z]/.test(title.replace(/\bn[º°]/g, 'Nº')) || mixedDatedTitle);
      if (titleCandidate) {
        finish();
        const anchorKey = `${organ || ''}\u0000${page.number}\u0000${normalizeMatchText(title)}`;
        const ordinal = (ordinals.get(anchorKey) || 0) + 1;
        ordinals.set(anchorKey, ordinal);
        current = { title, text: line, pageStart: page.number, pageEnd: page.number, ordinal, organ };
        continue;
      }
      if (power === 'executive' && ACT_PREFIX.test(line) && line === line.toLocaleUpperCase('pt-BR')) {
        finish(); warnings.add(`Possível início de ato sem título separável na página ${page.number}; edição permanece pendente.`); continue;
      }
      if (current) { current.text += `\n${line}`; current.pageEnd = page.number; }
    }
  }
  finish();
  return { acts, warnings: [...warnings] };
}

function officialDay(value: string): string | undefined {
  const match = value.match(/,\s*(\d{1,2})\s+DE\s+([A-ZÇÃÕÉÍÓÚ]+)\s+DE\s+(\d{4})/i);
  if (!match) return undefined;
  const months: Record<string, string> = { JANEIRO: '01', FEVEREIRO: '02', MARÇO: '03', MARCO: '03', ABRIL: '04', MAIO: '05', JUNHO: '06', JULHO: '07', AGOSTO: '08', SETEMBRO: '09', OUTUBRO: '10', NOVEMBRO: '11', DEZEMBRO: '12' };
  const day = `${match[3]}-${months[match[2].toLocaleUpperCase('pt-BR')]}-${match[1].padStart(2, '0')}`;
  return validDay(day) ? day : undefined;
}

function eventFrom(segment: Segment, issue: ReturnType<typeof listingRow>, html: Buffer, url: string, capturedAt: string, storeIssueHtml: boolean): MonitorEvent {
  const body = segment.text;
  const actHash = sha(body);
  const identity = sha(JSON.stringify({ fileId: issue.fileId, organ: segment.organ, page: segment.pageStart, anchor: segment.title, ordinal: segment.ordinal }));
  const id = `derived:df:${identity}`;
  const evidenceBytes = Buffer.from(body, 'utf8');
  const issueHash = sha(html);
  return {
    sourceEventId: id,
    subjectId: id,
    kind: 'publication',
    title: segment.title,
    url,
    body,
    occurredOn: issue.issueDate,
    rawPayload: {
      official: { portal: PORTAL, editionDocumentId: issue.docId, fileId: issue.fileId, issueNumber: issue.issueNumber, issueDate: issue.issueDate, edition: issue.edition },
      derivedIdentity: { method: 'edition-organ-page-anchor-ordinal-sha256', page: segment.pageStart, pageEnd: segment.pageEnd, organ: segment.organ, ordinal: segment.ordinal, hash: identity, textSha256: actHash },
      issueSource: { url, htmlSha256: issueHash, byteLength: html.length, originalStoredOnFirstAct: true, htmlStoredOnThisEvent: storeIssueHtml },
      actDate: officialDay(segment.title),
    },
    evidence: {
      sourceUrl: url,
      capturedAt,
      contentSha256: storeIssueHtml ? issueHash : sha(evidenceBytes),
      contentType: storeIssueHtml ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8',
      rawContentBase64: (storeIssueHtml ? html : evidenceBytes).toString('base64'),
    },
  };
}

/** Reads DODF editions from the SINJ interface; act IDs are derived from verified edition text. */
export async function collectExecutiveDfSource(input: Input, fetcher: typeof fetch = fetch, limits: Limits = {}): Promise<MonitorSourceResponse> {
  if (!Number.isFinite(Date.parse(input.now))) return { status: 'error', events: [], error: 'Relógio da coleta SINJ inválido.' };
  let recovery: DfRecovery;
  try { recovery = openSourceRecovery('executivo-df', input) as DfRecovery; }
  catch { return { status: 'error', events: [], error: 'Checkpoint SINJ inválido; progresso anterior preservado.' }; }
  const warnings = new Set<string>([
    'SINJ/DODF: o portal oferece busca oficial por edição, sem API pública de atos individualizados; identificadores de atos são derivados do texto segmentado.',
    'A data de assinatura do DODF informa apenas o dia; edições Extra na data da linha de base ficam retidas, pois não foi validada hora oficial.',
  ]);
  const events: MonitorEvent[] = [];
  const request = boundedSourceFetch(fetcher, limits.maxRequests || 120, 120_000);
  const pageSize = Math.max(1, Math.min(100, Number.isSafeInteger(limits.pageSize) ? limits.pageSize! : 100));
  const maxListPages = Math.max(1, Math.min(20, Number.isSafeInteger(limits.maxListPages) ? limits.maxListPages! : 3));
  const maxItems = Math.max(1, Math.min(5, Number.isSafeInteger(limits.maxItems) ? limits.maxItems! : 2));
  const today = saoPauloDay(input.now);
  const baselineAt = input.state?.baselineAt;
  if (baselineAt && !Number.isFinite(Date.parse(baselineAt))) return { status: 'error', events: [], error: 'Linha de base SINJ inválida; progresso preservado.' };
  const baselineDay = baselineAt ? saoPauloDay(baselineAt) : today;
  if (today < recovery.from) return { status: 'error', events: [], error: 'Data corrente SINJ anterior à linha de base; progresso preservado.' };
  recovery.through = today;
  let scanDay = validDay(recovery.scanDay) ? recovery.scanDay : recovery.from;
  if (scanDay > recovery.through) {
    scanDay = recovery.from;
    recovery.page = 0;
    recovery.dayIds = [];
    recovery.dayHashes = [];
    delete recovery.expectedTotal;
    delete recovery.expectedPages;
  }
  if (scanDay < recovery.from || scanDay > recovery.through || !Array.isArray(recovery.dayIds || []) || !Array.isArray(recovery.dayHashes || []) ||
      (recovery.dayIds || []).some(id => typeof id !== 'string' || id.length > 200) || (recovery.dayHashes || []).some(hash => !/^[a-f\d]{64}$/.test(hash))) {
    return { status: 'error', events: [], error: 'Retomada SINJ inconsistente; progresso anterior preservado.' };
  }
  recovery.scanDay = scanDay;
  recovery.dayIds ||= [];
  recovery.dayHashes ||= [];
  const known = new Set(recovery.seen);
  const queued = new Set(recovery.pending.map(task => task.id));
  const resolveRows = (rows: ListingRow[], date: string) => rows.map((rawRow) => {
    try { return { issue: listingRow(rawRow, date), invalid: false as const }; }
    catch {
      const docId = String(rawRow?._metadata?.id_doc ?? rawRow?._source?._metadata?.id_doc ?? '');
      const id = /^\d{1,20}$/.test(docId) ? `pending:${docId}` : `pending:${sha(JSON.stringify([date, rawRow])).slice(0, 32)}`;
      return { issue: { id, docId, fileId: '', issueNumber: '', issueDate: date, edition: clean(rawRow?._source?.nm_tipo_edicao), row: rawRow?._source || {} }, invalid: true as const };
    }
  });
  const enqueueRows = (listed: ReturnType<typeof resolveRows>) => {
    const ids = listed.map(item => item.issue.id);
    for (const { issue, invalid } of listed) {
      if (!known.has(issue.id) && !queued.has(issue.id)) {
        recovery.pending.push({ id: issue.id, seed: { docId: issue.docId, fileId: issue.fileId, issueNumber: issue.issueNumber, issueDate: issue.issueDate, edition: issue.edition, row: issue.row }, progress: invalid ? { validationPending: true } : {} });
        queued.add(issue.id);
      }
      if (invalid) warnings.add('Linha do catálogo SINJ com arquivo ou identidade ambígua; edição foi retida para retomada, sem ser contada como ausente.');
      known.add(issue.id);
    }
    return ids;
  };
  const readIndexPage = async (date: string, page: number, echo: number) => {
    const offset = page * pageSize;
    const form = listingBody(date, offset, pageSize, echo);
    const response = await request(DATATABLE, { method: 'POST', redirect: 'error', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: form.toString() });
    const raw = await bytes(response, MAX_JSON, /application\/json/i.test(response.headers.get('content-type') || '') ? /application\/json/i : /$a/);
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) as Record<string, any>;
    const total = Number(data.iTotalDisplayRecords);
    if (!Array.isArray(data.aaData) || !Number.isSafeInteger(total) || total < 0 || Number(data.offset) !== offset || Number(data.sEcho) !== echo) throw new Error('Paginação ou total informado pelo SINJ inválido.');
    if (data.aaData.length !== Math.min(pageSize, Math.max(0, total - offset))) throw new Error('Quantidade de linhas DODF divergente do total oficial.');
    return { rows: data.aaData as ListingRow[], total };
  };
  const sameIds = (left: string[], right: string[]) => left.length === right.length && left.every((id, index) => id === right[index]);
  const dailyRequired = scanDay < today || recovery.pending.length >= 2_000;
  let daily: DfDaily = recovery.daily?.day === today ? recovery.daily : { day: today, page: 0, firstPageIds: [], ids: [], hashes: [], complete: !dailyRequired };
  if (!Number.isSafeInteger(daily.page) || daily.page < 0 || !Array.isArray(daily.firstPageIds) || !Array.isArray(daily.ids) || !Array.isArray(daily.hashes) ||
      [...daily.firstPageIds, ...daily.ids].some(id => typeof id !== 'string' || id.length > 200) || daily.hashes.some(hash => !/^[a-f\d]{64}$/.test(hash))) {
    return { status: 'error', events: [], error: 'Retomada da consulta diária SINJ inválida; progresso preservado.' };
  }
  let dailyFailed = false;
  try {
    if (!dailyRequired) daily.complete = true;
    else {
    const first = await readIndexPage(today, 0, 1);
    const firstRows = resolveRows(first.rows, today);
    const firstIds = firstRows.map(item => item.issue.id);
    const hadProgress = daily.total !== undefined;
    const changed = hadProgress && (daily.total !== first.total || !sameIds(daily.firstPageIds, firstIds));
    if (changed) {
      daily = { day: today, page: 0, total: first.total, firstPageIds: [], ids: [], hashes: [], complete: false };
      warnings.add('A página ou total DODF de hoje mudou; a paginação diária foi reiniciada sem apagar as edições já enfileiradas.');
    }
    const hash = sha(JSON.stringify(firstIds));
    enqueueRows(firstRows);
    if (!hadProgress || changed) { daily.ids = [...firstIds]; daily.hashes = firstIds.length ? [hash] : []; }
    daily.total = first.total;
    daily.firstPageIds = firstIds;
    if (first.total <= pageSize) { daily.complete = true; daily.page = 0; }
    else {
      daily.complete = false;
      if (daily.page < 1) daily.page = 1;
      if (!changed && hadProgress && daily.page * pageSize < 10_000) {
        const continuation = await readIndexPage(today, daily.page, 2);
        if (continuation.total !== first.total) {
          daily = { day: today, page: 0, total: continuation.total, firstPageIds: [], ids: [...firstIds], hashes: firstIds.length ? [hash] : [], complete: false };
          daily.firstPageIds = firstIds;
          warnings.add('O total do catálogo DODF mudou durante a paginação diária; a página continua pendente para reconciliação.');
        } else {
          const pageRows = resolveRows(continuation.rows, today);
          const pageIds = pageRows.map(item => item.issue.id);
          const pageHash = sha(JSON.stringify(pageIds));
          if (new Set(pageIds).size !== pageIds.length || pageIds.some(id => daily.ids.includes(id)) || daily.hashes.includes(pageHash)) {
            daily = { day: today, page: 0, total: first.total, firstPageIds: firstIds, ids: [...firstIds], hashes: firstIds.length ? [hash] : [], complete: false };
            warnings.add('Sobreposição na paginação diária DODF; página não foi tratada como concluída.');
          } else {
            enqueueRows(pageRows);
            daily.ids.push(...pageIds);
            if (pageIds.length) daily.hashes.push(pageHash);
            if ((daily.page + 1) * pageSize >= first.total) { daily.complete = true; daily.page = 0; }
            else daily.page++;
          }
        }
      }
      if (first.total > 10_000) warnings.add('O catálogo SINJ de hoje excede dez mil linhas; a página além do limite oficial permanece pendente.');
    }
    }
  } catch (error) {
    dailyFailed = true;
    warnings.add(error instanceof Error ? error.message : 'Falha ao consultar o catálogo SINJ de hoje.');
  }
  recovery.daily = daily;
  let listingFailed = false;
  let pagesRead = 0;
  while (scanDay <= recovery.through && pagesRead < maxListPages && recovery.pending.length < 2_000) {
    try {
      const data = await readIndexPage(scanDay, recovery.page, pagesRead + 1);
      const offset = recovery.page * pageSize;
      if (recovery.expectedTotal !== undefined && recovery.expectedTotal !== data.total) {
        recovery.page = 0; recovery.dayIds = []; recovery.dayHashes = []; recovery.expectedTotal = data.total; recovery.expectedPages = Math.ceil(data.total / pageSize);
        warnings.add('O total do DODF mudou durante a paginação; enumeração reiniciada sem descartar documentos já descobertos.');
        pagesRead++;
        continue;
      }
      const listed = resolveRows(data.rows, scanDay);
      const ids = listed.map(item => item.issue.id);
      const pageHash = sha(JSON.stringify(ids));
      if ((ids.length && recovery.dayHashes.includes(pageHash)) || new Set(ids).size !== ids.length || ids.some(id => recovery.dayIds!.includes(id))) throw new Error('Página SINJ repetida ou com sobreposição; offset não avançou.');
      recovery.dayHashes.push(pageHash);
      recovery.dayIds.push(...ids);
      enqueueRows(listed);
      pagesRead++;
      recovery.expectedTotal = data.total;
      recovery.expectedPages = Math.ceil(data.total / pageSize);
      if (offset + data.rows.length >= data.total) {
        if (recovery.dayIds.length !== data.total) throw new Error('Identidades de edições não correspondem ao total publicado pelo SINJ.');
        scanDay = nextDay(scanDay);
        recovery.scanDay = scanDay;
        recovery.page = 0;
        recovery.dayIds = [];
        recovery.dayHashes = [];
        delete recovery.expectedTotal;
        delete recovery.expectedPages;
        recovery.listingComplete = scanDay > recovery.through;
      } else {
        recovery.page++;
      }
    } catch (error) {
      listingFailed = true;
      warnings.add(error instanceof Error ? error.message : 'Falha ao consultar o catálogo SINJ.');
      break;
    }
  }
  if (scanDay <= recovery.through) warnings.add(`Catálogo SINJ pendente em ${scanDay}, página ${recovery.page + 1}; a retomada continua no próximo ciclo.`);

  const todayTasks = recovery.pending.filter(task => task.seed.issueDate === today);
  const tasks = [...todayTasks.slice(0, maxItems), ...recovery.pending.filter(task => task.seed.issueDate !== today).slice(0, Math.max(0, maxItems - todayTasks.length))];
  const activeTasks = new Set(tasks.map(task => task.id));
  recovery.pending = recovery.pending.filter(task => !activeTasks.has(task.id));
  const outcomes = await mapLimit(tasks, 3, async task => {
    try {
      const issue = listingRow({ _source: task.seed.row, _metadata: { id_doc: task.seed.docId } }, task.seed.issueDate);
      if (/extra/i.test(issue.edition) && issue.issueDate === baselineDay) {
        warnings.add('Edição Extra da linha de base sem hora oficial permanece retida; a data civil não comprova publicação posterior.');
        return { task, retained: true, events: [] as MonitorEvent[], warning: undefined };
      }
      const url = new URL(ISSUE_TEXT);
      url.searchParams.set('id_file', issue.fileId);
      const response = await request(url, { redirect: 'error', headers: { Accept: 'text/html' } });
      const sourceBytes = await bytes(response, MAX_HTML, /text\/html/i);
      const html = new TextDecoder('utf-8', { fatal: true }).decode(sourceBytes);
      const parsed = pageSections(html);
      if (!parsed.pages.length) throw new Error(parsed.warning || 'Texto oficial sem páginas identificáveis.');
      const segmented = segmentActs(parsed.pages, parsed.preamble);
      const sourceUrl = url.href;
      const resultEvents = segmented.acts.map((act, index) => eventFrom(act, issue, sourceBytes, sourceUrl, input.now, index === 0));
      if (!resultEvents.length) throw new Error('Nenhum ato executivo com título, página e órgão explícitos foi identificado; edição retida.');
      const partialWarnings = [parsed.warning, ...segmented.warnings].filter((item): item is string => !!item);
      for (const warning of partialWarnings) warnings.add(warning);
      return { task, retained: partialWarnings.length > 0, events: resultEvents, warning: partialWarnings.join(' ') || undefined };
    } catch (error) {
      return { task, retained: true, events: [] as MonitorEvent[], warning: error instanceof Error ? error.message : 'Falha ao ler edição SINJ.' };
    }
  });
  const retained = new Map(recovery.pending.map(task => [task.id, task]));
  for (const outcome of outcomes) {
    if (outcome.retained) retained.set(outcome.task.id, outcome.task);
    else retained.delete(outcome.task.id);
    events.push(...outcome.events);
    if (outcome.warning) warnings.add(outcome.warning);
  }
  recovery.pending = [...retained.values()];
  recovery.seen = [...known];
  recovery.listingComplete = scanDay > recovery.through && !listingFailed && !dailyFailed && (!dailyRequired || daily.complete);
  if (recovery.pending.length) warnings.add(`${recovery.pending.length} edição(ões) SINJ aguardam leitura ou data mais precisa; não foram tratadas como ausência.`);
  if (listingFailed && !events.length && recovery.pending.length === 0) {
    return { status: 'error', events: [], error: [...warnings].at(-1) || 'Catálogo SINJ indisponível.' };
  }
  return { status: 'partial', events, sourceCheckpoint: finishSourceRecovery(recovery), warning: [...warnings].join(' ') };
}

export const dfExecutiveMonitorSource: MonitorSource = { id: 'executivo-df', collect: collectExecutiveDfSource };
