import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { collectionWindowEnd } from './legislative-monitor-recovery';
import { mapLimit } from './legislative-monitor-core';
import type { MonitorEvent, MonitorSource, MonitorSourceResponse } from './legislative-monitor-core';
import { openSourceRecovery, finishSourceRecovery, boundedSourceFetch, readSourceBytes } from './legislative-monitor-recovery';

type Input = Parameters<MonitorSource['collect']>[0];
type Row = Record<string, any>;
type JsonResponse = { data: Row; sourceUrl: string; contentType: string; raw: Buffer; sha256: string; capturedAt?: string };
type PageItem = { row: Row; response: JsonResponse };
type PageCollection = { items: PageItem[]; complete: boolean; error?: string; nextPage?: number; total?: number; pages?: number; changed?: boolean };
type Evidence = NonNullable<MonitorEvent['evidence']>;

const API = 'https://legis-api-portal-prd.al.sp.gov.br';
const PORTAL = 'https://www.al.sp.gov.br';
const SEM_PAPEL = 'https://sempapel.al.sp.gov.br';
const PAGE_SIZE = 100;
const MAX_LIST_PAGES = 2;
const MAX_DETAIL_PAGES = 10;
const MAX_DOCS = 20;
const MAX_BYTES = 5_000_000;
const MAX_TEXT = 2_000_000;
const MAX_CONCURRENCY = 5;
const MAX_SP_MOVEMENT_DAYS = 100;
const MAX_SP_PDF_RAW_BYTES = 250_000;
const text = (value: unknown): string => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const numericId = (value: unknown): string | undefined => /^(?:[1-9]\d{0,17})$/.test(String(value ?? '')) ? String(value) : undefined;
const digest = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function officialDay(value: unknown): string | undefined {
  const raw = text(value);
  const day = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const parsed = Date.parse(`${day}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === day ? day : undefined;
}

async function readJson(url: string, fetcher: typeof fetch): Promise<JsonResponse> {
  const response = await fetcher(url, {
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const contentType = response.headers.get('content-type') || '';
  if (!/application\/json/i.test(contentType)) throw new Error('Formato JSON esperado.');
  const raw = await readSourceBytes(response, MAX_BYTES);
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Objeto JSON esperado.');
  return { data, sourceUrl: url, contentType, raw, sha256: createHash('sha256').update(raw).digest('hex') };
}

function pageMetadata(response: JsonResponse, expectedPage: number, pageSize: number) {
  const data = response.data;
  if (!Array.isArray(data.content) || !Number.isSafeInteger(data.totalElements) || data.totalElements < 0 ||
      !Number.isSafeInteger(data.totalPages) || data.totalPages < 0 || data.number !== expectedPage ||
      !Number.isSafeInteger(data.size) || data.size < 1) {
    throw new Error('Formato de página oficial inesperado.');
  }
  if (data.content.length > pageSize) throw new Error('Página excede o tamanho solicitado.');
  if (data.totalPages !== Math.ceil(data.totalElements / data.size) || data.content.length !== Math.max(0, Math.min(data.size, data.totalElements - expectedPage * data.size))) throw new Error('Total ou conteúdo da página oficial inconsistente.');
  return { rows: data.content as Row[], totalPages: data.totalPages as number, totalElements: data.totalElements as number };
}

async function readPages(input: {
  path: string;
  params: URLSearchParams;
  pageSize: number;
  maxPages: number;
  fetcher: typeof fetch;
  startPage?: number;
  previousTotal?: number;
  previousPages?: number;
}): Promise<PageCollection> {
  const items: PageItem[] = [];
  let expectedPages = input.previousPages;
  let expectedTotal = input.previousTotal;
  const firstPage = input.startPage || 0;

  for (let page = firstPage; page < firstPage + input.maxPages; page++) {
    const params = new URLSearchParams(input.params);
    params.set('page', String(page));
    params.set('size', String(input.pageSize));
    const url = `${API}${input.path}?${params}`;
    let response: JsonResponse;
    let metadata: ReturnType<typeof pageMetadata>;
    try {
      response = await readJson(url, input.fetcher);
      metadata = pageMetadata(response, page, input.pageSize);
      if (expectedPages !== undefined && (metadata.totalPages !== expectedPages || metadata.totalElements !== expectedTotal)) {
        return { items, complete: false, nextPage: 0, changed: true, error: 'Metadados de paginação mudaram; enumeração será reiniciada sem perder tarefas.' };
      }
    } catch {
      return { items, complete: false, nextPage: page, total: expectedTotal, pages: expectedPages, error: page === 0 ? 'Primeira página oficial indisponível ou inválida.' : 'Paginação oficial interrompida.' };
    }

    expectedPages = metadata.totalPages;
    expectedTotal = metadata.totalElements;
    for (const row of metadata.rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return { items, complete: false, nextPage: page, error: 'Registro oficial inválido.' };
      items.push({ row, response });
    }
    if (metadata.totalPages === 0 || page + 1 >= metadata.totalPages) {
      return { items, complete: true, total: metadata.totalElements, pages: metadata.totalPages };
    }
    if (!metadata.rows.length) return { items, complete: false, nextPage: page, total: expectedTotal, pages: expectedPages, error: 'Página vazia antes do total informado.' };
  }

  return { items, complete: false, nextPage: firstPage + input.maxPages, total: expectedTotal, pages: expectedPages, error: 'Lote de páginas concluído; continuação preservada no checkpoint.' };
}

function responseEvidence(response: JsonResponse, capturedAt: string): Evidence {
  return {
    sourceUrl: response.sourceUrl,
    contentSha256: response.sha256,
    capturedAt: response.capturedAt || capturedAt,
    contentType: response.contentType,
  };
}

function emptyPageCollection(): PageCollection {
  return { items: [], complete: true };
}

type SpFeedEvent = {
  id: string;
  date: string;
  description: string;
  notification: Row;
  sourceUrl: string;
  contentType: string;
  sha256: string;
  capturedAt: string;
};
type SpRecovery = ReturnType<typeof openSourceRecovery> & {
  movementFeedInitialized?: boolean;
  pendingMovementDays?: string[];
  movementThrough?: string;
  movementCursor?: string;
  proposalListingComplete?: boolean;
};

const spDayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);
}
function previousDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - 86_400_000).toISOString().slice(0, 10);
}
function daysBetween(from: string, through: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= through; day = nextDay(day)) days.push(day);
  return days;
}
function checkpointWasComplete(checkpoint: unknown): boolean {
  if (typeof checkpoint !== 'string' || !checkpoint.trim().startsWith('{')) return false;
  try {
    const saved = JSON.parse(checkpoint);
    return saved?.version === 1 && saved?.source === 'sp' && saved?.listingComplete === true;
  } catch { return false; }
}
async function readSpMovementDay(day: string, fetcher: typeof fetch): Promise<{ rows: Row[]; response: JsonResponse }> {
  const url = `${API}/notificacao/tramitacoes/${day}`;
  const result = await fetcher(url, {
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!result.ok) throw new Error(`HTTP ${result.status}`);
  const contentType = result.headers.get('content-type') || '';
  if (!/application\/json/i.test(contentType)) throw new Error('Formato JSON esperado.');
  const raw = await readSourceBytes(result, MAX_BYTES);
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  if (!Array.isArray(value)) throw new Error('Lista de tramitações esperada.');
  const response: JsonResponse = {
    data: { items: value } as Row,
    sourceUrl: url,
    contentType,
    raw,
    sha256: createHash('sha256').update(raw).digest('hex'),
  };
  return { rows: value as Row[], response };
}

function spNotificationCandidate(notification: Row): { processId: string; row: Row; eventId: string; date: string; description: string } | undefined {
  const processId = numericId(notification?.idProcesso);
  const content = notification?.conteudo;
  const event = notification?.evento;
  if (!processId || !content || typeof content !== 'object' || Array.isArray(content) || content.flPropositura !== true || !event || typeof event !== 'object' || Array.isArray(event)) return undefined;
  const eventId = numericId(event.id);
  const date = officialDay(event.data);
  const description = text(event.descricao);
  const row: Row = {
    idProcesso: processId,
    flPropositura: true,
    tipoProcesso: text(content.tipo) || text(content.sigla),
    numeroTipo: content.numero,
    anoTipo: content.ano,
    descricao: text(content.nome),
    resumo: text(content.ementa),
  };
  if (!eventId || !date || !description || !spHasProposalIdentity(row.descricao, row)) return undefined;
  return { processId, row, eventId, date, description };
}

function spSourceUrl(value: unknown): boolean {
  try {
    const url = new URL(String(value));
    if (url.origin !== API || url.username || url.password) return false;
    if (url.pathname === '/processo') return url.searchParams.get('flPropositura') === 'true' && !!officialDay(url.searchParams.get('dtInicio')) && !!officialDay(url.searchParams.get('dtFim'));
    return /^\/notificacao\/tramitacoes\/\d{4}-\d{2}-\d{2}$/.test(url.pathname) && !!officialDay(url.pathname.split('/').at(-1));
  } catch { return false; }
}

function validSavedSpFeedEvent(value: unknown, processId: string): value is SpFeedEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as SpFeedEvent;
  const parsed = spNotificationCandidate(event.notification);
  return !!parsed && parsed.processId === processId && parsed.eventId === event.id && parsed.date === event.date && parsed.description === event.description &&
    spSourceUrl(event.sourceUrl) && event.sourceUrl.endsWith(`/${event.date}`) && typeof event.contentType === 'string' && /application\/json/i.test(event.contentType) &&
    typeof event.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(event.sha256) && typeof event.capturedAt === 'string' && Number.isFinite(Date.parse(event.capturedAt));
}

function spHasProposalIdentity(value: unknown, row: Row): boolean {
  const number = String(row.numeroTipo ?? '').trim();
  const year = String(row.anoTipo ?? '').trim();
  if (!/^\d{1,6}$/.test(number) || !/^\d{4}$/.test(year)) return false;
  const label = text(value).replace(/(?<=\d)\.(?=\d{3}(?:\D|$))/g, '');
  return new RegExp(`(^|\\D)0*${Number(number)}\\s*\\/\\s*${year}(?!\\d)`).test(label);
}

function spInitialDocumentLabel(row: Row): string {
  return text(row.descricao) || text(row.tipo) || text(row.nomeDocumento) || text(row.titulo);
}

function spDigitalPageUrl(value: unknown): { url: string; id: string } {
  let parsed: URL;
  try { parsed = new URL(text(value)); }
  catch { throw new Error('URL do Sem Papel inválida.'); }
  const id = numericId(parsed.searchParams.get('id'));
  if (parsed.origin !== SEM_PAPEL || parsed.pathname !== '/Sistema/Protocolo/Processo2/Digital.aspx' ||
      parsed.username || parsed.password || !id) {
    throw new Error('URL fora do host oficial Sem Papel ou sem identificador válido.');
  }
  return { url: parsed.href, id };
}

function spPdfUrl(value: string, pageUrl: string, expectedId: string): string {
  let parsed: URL;
  try { parsed = new URL(value, pageUrl); }
  catch { throw new Error('Link do PDF oficial inválido.'); }
  const relativePath = parsed.searchParams.get('arquivo') || '';
  const segments = relativePath.split('/');
  if (parsed.origin !== SEM_PAPEL || parsed.pathname !== '/Sistema/Protocolo/Processo2/Digital.aspx' ||
      parsed.username || parsed.password ||
      parsed.searchParams.get('id') !== expectedId || segments.length < 4 || segments[0] !== 'Arquivo' ||
      segments[1] !== 'Documents' || !/^[A-Za-z0-9_-]+$/.test(segments[2]) ||
      segments.slice(3).some(segment => !segment || segment === '.' || segment === '..' || !/^[A-Za-z0-9._() -]+$/.test(segment)) ||
      !/\.pdf$/i.test(segments[segments.length - 1])) {
    throw new Error('Link do PDF sem vínculo verificável com o Sem Papel oficial.');
  }
  return new URL(`/${relativePath}`, SEM_PAPEL).href;
}

async function readSpInitialPdf(input: {
  document: Row;
  proposal: Row;
  fetcher: typeof fetch;
}): Promise<{ label: string; digitalPageUrl: string; digitalPageHtml: string; digitalPageSha256: string; fileUrl: string; bytes: Buffer; contentType: string; sha256: string; body: string; linkedByOfficialRedirect: boolean }> {
  const label = spInitialDocumentLabel(input.document);
  if (!/\b(?:proposi[cç][aã]o|documento)\s+inicial\b/i.test(label) || !spHasProposalIdentity(label, input.proposal)) {
    throw new Error('Documento inicial sem identificação da proposição.');
  }
  const reference = spDigitalPageUrl(input.document.urlDocumento);
  let currentUrl = reference.url;
  let pageResponse: Response | undefined;
  let linkedByOfficialRedirect = false;
  const visited = new Set<string>();
  for (let hop = 0; hop <= 2; hop++) {
    if (visited.has(currentUrl)) throw new Error('Redirecionamento circular no Sem Papel.');
    visited.add(currentUrl);
    const response = await input.fetcher(currentUrl, {
      headers: { Accept: 'text/html,application/xhtml+xml' }, redirect: 'manual', signal: AbortSignal.timeout(20_000),
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) { pageResponse = response; break; }
    try { await response.body?.cancel(); } catch { /* Redirect bodies are not document evidence. */ }
    const location = response.headers.get('location');
    if (!location || hop === 2) throw new Error('Redirecionamento Sem Papel sem destino válido ou acima do limite.');
    const target = new URL(location, currentUrl);
    if (target.origin !== SEM_PAPEL || target.pathname !== '/Sistema/Protocolo/Processo2/Digital.aspx' || target.username || target.password || target.searchParams.get('id') !== reference.id) throw new Error('Redirecionamento fora do vínculo oficial Sem Papel.');
    if (target.searchParams.has('arquivo')) {
      spPdfUrl(target.href, currentUrl, reference.id);
      const documentReference = target.searchParams.get('identificador') || '';
      if (!/^[A-Za-z0-9_-]{1,200}$/.test(documentReference) || target.searchParams.get('tipoId') !== 'P' + reference.id) throw new Error('Redirecionamento identifica outro documento do Sem Papel.');
      linkedByOfficialRedirect = true;
    }
    currentUrl = target.href;
  }
  if (!pageResponse) throw new Error('Visualizador Sem Papel não obtido.');
  if (!pageResponse.ok) throw new Error(`Página Sem Papel HTTP ${pageResponse.status}.`);
  const pageUrl = pageResponse.url || currentUrl;
  const pageParsed = new URL(pageUrl);
  const pageContentType = pageResponse.headers.get('content-type') || '';
  if (pageParsed.origin !== SEM_PAPEL || pageParsed.pathname !== '/Sistema/Protocolo/Processo2/Digital.aspx' ||
      pageParsed.searchParams.get('id') !== reference.id ||
      !/^text\/html|^application\/xhtml\+xml/i.test(pageContentType) ||
      Number(pageResponse.headers.get('content-length')) > MAX_BYTES) {
    throw new Error('Página do Sem Papel fora do host oficial ou em formato inesperado.');
  }
  const pageBytes = await readSourceBytes(pageResponse, MAX_BYTES);
  const digitalPageHtml = new TextDecoder('utf-8', { fatal: true }).decode(pageBytes);
  const $ = load(digitalPageHtml);
  const identityTexts = [text($('title').first().text()), ...$('body *').toArray().map(element => text($(element).text()))];
  const printedIdentity = identityTexts.some(value => spHasProposalIdentity(value, input.proposal));
  if ($('title,h1,h2').toArray().some(element => {
    const heading = text($(element).text());
    return /\d[\d.]*\s*\/\s*\d{4}/.test(heading) && !spHasProposalIdentity(heading, input.proposal);
  })) throw new Error('Página Sem Papel identifica outra proposição.');
  if (!printedIdentity && !linkedByOfficialRedirect) throw new Error('Página Sem Papel identifica outra proposição.');

  let fileUrl: string | undefined = linkedByOfficialRedirect && pageParsed.searchParams.has('arquivo') ? spPdfUrl(pageUrl, pageUrl, reference.id) : undefined;
  $('a[href]').each((_, element) => {
    if (fileUrl) return;
    const anchor = $(element);
    if (!/\b(?:proposi[cç][aã]o|documento)\s+inicial\b/i.test(text(anchor.text()))) return;
    const href = anchor.attr('href');
    if (!href) return;
    try { fileUrl = spPdfUrl(href, pageUrl, reference.id); }
    catch { /* Ignore unrelated or malformed attachment links. */ }
  });
  if (!fileUrl) throw new Error('PDF da Proposição Inicial não localizado no Sem Papel oficial.');

  const pdfResponse = await input.fetcher(fileUrl, {
    headers: { Accept: 'application/pdf' },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!pdfResponse.ok) throw new Error(`PDF Sem Papel HTTP ${pdfResponse.status}.`);
  const pdfUrl = pdfResponse.url || fileUrl;
  const pdfParsed = new URL(pdfUrl);
  const contentType = pdfResponse.headers.get('content-type') || '';
  if (pdfParsed.origin !== SEM_PAPEL || pdfParsed.href !== fileUrl || Number(pdfResponse.headers.get('content-length')) > MAX_BYTES) {
    throw new Error('PDF Sem Papel fora do host oficial ou acima do limite.');
  }
  const bytes = await readSourceBytes(pdfResponse, MAX_BYTES);
  if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('Arquivo PDF Sem Papel inválido.');
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  let body: string;
  try {
    const extracted = (await parser.getText()).pages.map(page => page.text).join('\n').replace(/\s+/g, ' ').trim();
    if (extracted.length > MAX_TEXT) throw new Error('Texto do PDF acima do orçamento; documento permanece pendente.');
    body = extracted;
  }
  finally { await parser.destroy(); }
  return {
    label,
    digitalPageUrl: pageUrl,
    digitalPageHtml,
    digitalPageSha256: createHash('sha256').update(pageBytes).digest('hex'),
    fileUrl: pdfUrl,
    bytes,
    contentType: /application\/pdf/i.test(contentType) ? contentType : 'application/pdf',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    body,
    linkedByOfficialRedirect,
  };
}

/**
 * The public Alesp search UI calls this API with date and page filters. The date filter
 * discovers publications; it does not provide a change feed for older proposals' movements.
 */
export async function collectSpSource(
  input: Input,
  fetcher: typeof fetch = fetch,
  options: { pageSize?: number; maxListPages?: number; maxDetailPages?: number; maxItems?: number; maxRequests?: number; maxMovementDays?: number } = {},
): Promise<MonitorSourceResponse> {
  const now = Date.parse(input.now);
  if (!Number.isFinite(now)) return { status: 'error', events: [], error: 'Relógio da coleta Alesp inválido.' };
  const previousCycleComplete = checkpointWasComplete(input.state?.sourceCheckpoint);
  let recovery: ReturnType<typeof openSourceRecovery>;
  try { recovery = openSourceRecovery('sp', input); }
  catch { return { status: 'error', events: [], error: 'Checkpoint Alesp inválido; progresso anterior preservado.' }; }
  const spRecovery = recovery as SpRecovery;
  if (previousCycleComplete) {
    delete spRecovery.pendingMovementDays;
    delete spRecovery.movementThrough;
    delete spRecovery.movementCursor;
    spRecovery.proposalListingComplete = false;
  }
  const today = spDayFormat.format(new Date(collectionWindowEnd(input)));
  const baselineTime = Date.parse(input.state?.baselineAt || '');
  const baselineDay = Number.isFinite(baselineTime) ? spDayFormat.format(new Date(baselineTime)) : recovery.from;
  if ((spRecovery.pendingMovementDays !== undefined && (!Array.isArray(spRecovery.pendingMovementDays) || !spRecovery.pendingMovementDays.every(day => officialDay(day) === day))) ||
      (spRecovery.movementThrough !== undefined && officialDay(spRecovery.movementThrough) !== spRecovery.movementThrough) ||
      (spRecovery.movementCursor !== undefined && officialDay(spRecovery.movementCursor) !== spRecovery.movementCursor) ||
      (spRecovery.proposalListingComplete !== undefined && typeof spRecovery.proposalListingComplete !== 'boolean') ||
      (spRecovery.movementFeedInitialized !== undefined && typeof spRecovery.movementFeedInitialized !== 'boolean')) {
    return { status: 'error', events: [], error: 'Checkpoint diário Alesp inválido; progresso anterior preservado.' };
  }
  if (!spRecovery.movementFeedInitialized) {
    spRecovery.pendingMovementDays = [...new Set([...(spRecovery.pendingMovementDays || []), ...daysBetween(baselineDay < recovery.from ? baselineDay : recovery.from, recovery.through)])];
    spRecovery.movementThrough ||= recovery.through;
    spRecovery.movementFeedInitialized = true;
  }
  if (!spRecovery.pendingMovementDays) {
    spRecovery.pendingMovementDays = daysBetween(recovery.from, recovery.through);
    spRecovery.movementThrough = recovery.through;
    spRecovery.proposalListingComplete = false;
  }
  if (!spRecovery.movementThrough || spRecovery.movementThrough < recovery.from || spRecovery.movementThrough > today) {
    return { status: 'error', events: [], error: 'Intervalo de tramitações Alesp inválido; progresso anterior preservado.' };
  }
  spRecovery.pendingMovementDays = [...new Set(spRecovery.pendingMovementDays)].sort();
  if (today > spRecovery.movementThrough) {
    spRecovery.pendingMovementDays.push(...daysBetween(nextDay(spRecovery.movementThrough), today));
    spRecovery.movementThrough = today;
  }
  const recentMovementDays = [today, previousDay(today)];
  spRecovery.pendingMovementDays = [...new Set([...spRecovery.pendingMovementDays, ...recentMovementDays])].sort();
  const movementDaysInScope = new Set([...daysBetween(baselineDay < recovery.from ? baselineDay : recovery.from, spRecovery.movementThrough), ...spRecovery.pendingMovementDays, ...recentMovementDays]);
  fetcher = boundedSourceFetch(fetcher, options.maxRequests);
  const startDay = recovery.from, endDay = recovery.through;
  const pageSize = Number.isSafeInteger(options.pageSize) && (options.pageSize as number) >= 1 && (options.pageSize as number) <= PAGE_SIZE
    ? options.pageSize as number : PAGE_SIZE;
  const warnings = new Set<string>([
    'A pesquisa por período de publicação não substitui o feed diário oficial de tramitações por data do evento.',
    'A cobertura do inteiro teor depende de localizar e validar o documento inicial e o PDF público correspondente no Sem Papel.',
  ]);
  const pendingMovementDays = new Set(spRecovery.pendingMovementDays);
  const maxMovementDays = Number.isSafeInteger(options.maxMovementDays) && (options.maxMovementDays as number) >= 2
    ? Math.min(options.maxMovementDays as number, MAX_SP_MOVEMENT_DAYS) : MAX_SP_MOVEMENT_DAYS;
  const recentDaysToRead = recentMovementDays.filter(day => pendingMovementDays.has(day));
  const historicalDays = spRecovery.pendingMovementDays.filter(day => !recentMovementDays.includes(day));
  const cursorIndex = spRecovery.movementCursor ? historicalDays.findIndex(day => day > spRecovery.movementCursor!) : 0;
  const rotatedHistoricalDays = cursorIndex > 0
    ? [...historicalDays.slice(cursorIndex), ...historicalDays.slice(0, cursorIndex)] : historicalDays;
  const historicalDaysToRead = rotatedHistoricalDays.slice(0, Math.max(0, maxMovementDays - recentDaysToRead.length));
  if (historicalDaysToRead.length) spRecovery.movementCursor = historicalDaysToRead[historicalDaysToRead.length - 1];
  const movementDaysToRead = [...recentDaysToRead, ...historicalDaysToRead];
  const feedCandidates = new Map<string, { row: Row; response: JsonResponse; events: SpFeedEvent[] }>();
  const feedEventsById = new Map<string, SpFeedEvent>();
  for (const day of movementDaysToRead) {
    try {
      const { rows, response } = await readSpMovementDay(day, fetcher);
      let dayComplete = true;
      for (const notification of rows) {
        if (!notification || typeof notification !== 'object' || Array.isArray(notification)) {
          dayComplete = false;
          warnings.add(`Feed diário Alesp inválido em ${day}; a data continua pendente.`);
          continue;
        }
        if (notification.conteudo?.flPropositura === false) continue;
        const parsed = spNotificationCandidate(notification);
        if (!parsed || parsed.date !== day) {
          dayComplete = false;
          warnings.add(`Feed diário Alesp sem identidade/data de evento válida em ${day}; a data continua pendente.`);
          continue;
        }
        const signature = `${parsed.processId}\n${parsed.date}\n${parsed.description}`;
        const existingEvent = feedEventsById.get(parsed.eventId);
        if (existingEvent) {
          if (`${String(existingEvent.notification.idProcesso)}\n${existingEvent.date}\n${existingEvent.description}` !== signature) {
            dayComplete = false;
            warnings.add(`ID de evento Alesp repetido com conteúdo divergente em ${day}; a data continua pendente.`);
          }
          continue;
        }
        const event: SpFeedEvent = {
          id: parsed.eventId,
          date: parsed.date,
          description: parsed.description,
          notification,
          sourceUrl: response.sourceUrl,
          contentType: response.contentType,
          sha256: response.sha256,
          capturedAt: input.now,
        };
        feedEventsById.set(event.id, event);
        const candidate = feedCandidates.get(parsed.processId) || { row: parsed.row, response, events: [] };
        candidate.events.push(event);
        feedCandidates.set(parsed.processId, candidate);
      }
      if (dayComplete) pendingMovementDays.delete(day);
    } catch {
      warnings.add(`Feed diário Alesp indisponível em ${day}; a data continua pendente.`);
    }
  }
  spRecovery.pendingMovementDays = [...pendingMovementDays].sort();
  if (spRecovery.pendingMovementDays.length) {
    warnings.add(`Retomada do feed Alesp: ${spRecovery.pendingMovementDays.length} data(s) de tramitação pendente(s).`);
  }

  const list = spRecovery.proposalListingComplete
    ? emptyPageCollection()
    : recovery.pending.length > 300 ? { items: [], complete: false } as PageCollection : await readPages({
      path: '/processo',
      params: new URLSearchParams({
        flPropositura: 'true',
        dtInicio: startDay,
        dtFim: endDay,
        sort: 'desc',
      }),
      pageSize,
      maxPages: options.maxListPages || MAX_LIST_PAGES,
      fetcher,
      startPage: recovery.page,
      previousTotal: recovery.expectedTotal,
      previousPages: recovery.expectedPages,
    });
  if (!list.items.length && list.error && !recovery.pending.length && !list.changed && !feedCandidates.size && !spRecovery.pendingMovementDays.length) {
    recovery.listingComplete = false;
    spRecovery.proposalListingComplete = false;
    return { status: 'error', events: [], error: 'Pesquisa oficial Alesp indisponível, inválida ou sem paginação reproduzível.', sourceCheckpoint: finishSourceRecovery(recovery) };
  }
  if (!list.complete) warnings.add(list.error || 'Listagem oficial incompleta.');
  if (list.changed) {
    recovery.page = 0; recovery.seen = []; delete recovery.expectedPages; delete recovery.expectedTotal;
    spRecovery.proposalListingComplete = false;
  }
  else if (list.total !== undefined) {
    recovery.page = list.nextPage ?? recovery.page;
    recovery.expectedTotal = list.total;
    recovery.expectedPages = list.pages;
    spRecovery.proposalListingComplete = list.complete;
  }
  const pending = new Map(recovery.pending.map(task => [task.id, task]));
  const candidates = new Map<string, PageItem>();
  const queueCandidate = (processId: string, row: Row, response: JsonResponse, feedEvents: SpFeedEvent[] = [], prefer: boolean) => {
    const existing = pending.get(processId);
    const seed = existing ? { ...existing.seed } : {};
    const savedEvents = Array.isArray(seed.feedEvents) ? seed.feedEvents as SpFeedEvent[] : [];
    const mergedEvents = new Map<string, SpFeedEvent>();
    for (const event of [...savedEvents, ...feedEvents]) if (event && typeof event.id === 'string') mergedEvents.set(event.id, event);
    if (!existing || prefer || !seed.row) Object.assign(seed, {
      row,
      sourceUrl: response.sourceUrl,
      contentType: response.contentType,
      sha256: response.sha256,
      capturedAt: response.capturedAt || input.now,
    });
    seed.feedEvents = [...mergedEvents.values()];
    pending.set(processId, { id: processId, seed, progress: existing?.progress || {} });
  };
  for (const [processId, candidate] of feedCandidates) queueCandidate(processId, candidate.row, candidate.response, candidate.events, false);
  for (const item of list.items) {
    const processId = numericId(item.row.idProcesso);
    if (!processId || item.row.flPropositura !== true) {
      warnings.add('Registro oficial sem identificador válido ou fora do escopo de proposituras foi ignorado.');
      continue;
    }
    if (!recovery.seen.includes(processId)) recovery.seen.push(processId);
    queueCandidate(processId, item.row, item.response, [], true);
  }
  if (spRecovery.proposalListingComplete && recovery.seen.length !== recovery.expectedTotal) {
    warnings.add('Total de identidades Alesp diverge do anunciado; enumeração será repetida.');
    spRecovery.proposalListingComplete = false; recovery.page = 0; recovery.seen = []; delete recovery.expectedTotal; delete recovery.expectedPages;
  }
  const work = [...pending.values()].slice(0, options.maxItems || 100);
  for (const task of work) {
    if (numericId(task.seed.row?.idProcesso) !== task.id || !spSourceUrl(task.seed.sourceUrl) ||
        (task.seed.feedEvents !== undefined && (!Array.isArray(task.seed.feedEvents) || !task.seed.feedEvents.every((event: unknown) => validSavedSpFeedEvent(event, task.id)))) ||
        !/^[0-9a-f]{64}$/i.test(String(task.seed.sha256 || '')) || typeof task.seed.contentType !== 'string') {
      return { status: 'error', events: [], error: 'Tarefa Alesp inválida; checkpoint preservado.' };
    }
    candidates.set(task.id, { row: task.seed.row, response: { ...task.seed, data: {}, raw: Buffer.alloc(0) } as JsonResponse });
  }
  const itemResults = await mapLimit(work, MAX_CONCURRENCY, async task => {
    const processId = task.id, listed = candidates.get(processId)!;
    const itemWarnings = new Set<string>();
    let retryableFailure = false;
    let detail: JsonResponse | undefined;
    let documents = emptyPageCollection();
    let movements = emptyPageCollection();
    const detailUrl = `${API}/processo/detalhes/principais/${processId}`;
    try {
      const response = await readJson(detailUrl, fetcher);
      if (numericId(response.data.idProcesso) !== processId || response.data.flPropositura !== true) throw new Error('Proposição divergente.');
      detail = response;
    } catch {
      itemWarnings.add('Detalhe oficial indisponível ou divergente; proposição emitida somente com os campos da listagem.');
      retryableFailure = true;
    }

    if (detail) {
      const [docResult, movementResult] = await Promise.all([
        readPages({
          path: `/processo/documentos/${processId}`,
          params: new URLSearchParams({ incluirCorpo: 'true' }),
          pageSize: MAX_DOCS,
          maxPages: options.maxDetailPages || MAX_DETAIL_PAGES,
          fetcher,
          startPage: task.progress.docPage || 0,
          previousTotal: task.progress.docTotal,
          previousPages: task.progress.docPages,
        }),
        detail.data.flPossuiTramitacao === false
          ? Promise.resolve(emptyPageCollection())
          : readPages({
            path: `/processo/tramitacoes/${processId}`,
            params: new URLSearchParams({ sort: 'desc' }),
            pageSize: PAGE_SIZE,
            maxPages: options.maxDetailPages || MAX_DETAIL_PAGES,
            fetcher,
            startPage: task.progress.movePage || 0,
            previousTotal: task.progress.moveTotal,
            previousPages: task.progress.movePages,
          }),
      ]);
      documents = docResult;
      movements = movementResult;
      if (documents.error || !documents.complete) {
        itemWarnings.add('Metadados de documentos oficiais incompletos.');
        retryableFailure = true;
      }
      if (movements.error || !movements.complete) {
        itemWarnings.add('Histórico oficial de tramitação incompleto.');
        retryableFailure = true;
      }
    }

    const initialDocuments = documents.items.filter(({ row }) => {
      const label = spInitialDocumentLabel(row);
      return /\b(?:proposi[cç][aã]o|documento)\s+inicial\b/i.test(label) && spHasProposalIdentity(label, listed.row);
    });
    if (task.progress.initialDocument && !initialDocuments.some(item => String(item.row.idDocumento) === String(task.progress.initialDocument.idDocumento))) {
      initialDocuments.push({ row: task.progress.initialDocument, response: listed.response });
    }
    if (initialDocuments.length === 1) task.progress.initialDocument = initialDocuments[0].row;
    let initialPdf: Awaited<ReturnType<typeof readSpInitialPdf>> | undefined;
    if (initialDocuments.length === 1) {
      try {
        initialPdf = await readSpInitialPdf({ document: initialDocuments[0].row, proposal: listed.row, fetcher });
        if (!initialPdf.body) itemWarnings.add('PDF inicial oficial sem camada textual extraível; o arquivo e seu hash foram preservados.');
        if (initialPdf.bytes.length > MAX_SP_PDF_RAW_BYTES) itemWarnings.add('PDF inicial acima do orçamento de evidência bruta inline; URL e hash preservados.');
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        itemWarnings.add(/host oficial|vínculo verificável|identifica outra proposição/i.test(message)
          ? 'Documento inicial fora do host oficial Sem Papel ou com vínculo/identificação divergente; inteiro teor não comprovado.'
          : 'Falha ao obter ou extrair o documento inicial do Sem Papel; inteiro teor não comprovado.');
        retryableFailure = true;
      }
    } else if (initialDocuments.length > 1) {
      itemWarnings.add('Mais de um documento inicial corresponde à proposição; seleção ambígua, inteiro teor não comprovado.');
      retryableFailure = true;
    } else if (documents.items.length) {
      itemWarnings.add('Documento inicial com identificação da proposição não localizado; inteiro teor não comprovado.');
    }

    const title = text(listed.row.descricao) || `${text(listed.row.tipoProcesso)} ${listed.row.numeroTipo || ''}/${listed.row.anoTipo || ''}`.trim();
    const summary = text(listed.row.resumo) || text(detail?.data.resumo);
    const documentBodies = documents.items
      .map(({ row }) => text(row.texto) || text(row.corpo) || text(row.conteudo) || text(row.textoIntegral))
      .filter(Boolean);
    const documentSummaries = documents.items.map(({ row }) => text(row.resumo)).filter(Boolean);
    const documentBodyItem = documents.items.find(({ row }) => text(row.texto) || text(row.corpo) || text(row.conteudo) || text(row.textoIntegral));
    let body = initialPdf?.body || documentBodies.join('\n\n');
    if (body.length > MAX_TEXT) {
      body = ''; retryableFailure = true;
      itemWarnings.add('Texto acima do orçamento de leitura; documento permanece pendente sem truncamento silencioso.');
    }
    const publicationDay = officialDay(listed.row.dtPublicacao) || officialDay(detail?.data.dtPublicacao);
    const autuationDay = officialDay(detail?.data.dtAutuacao);
    const proposalDay = publicationDay || autuationDay;
    if (!publicationDay && autuationDay) itemWarnings.add('Data de publicação ausente; data oficial de autuação foi preservada separadamente como data do evento.');
    if (!proposalDay) itemWarnings.add('A proposição não informa uma data oficial válida.');
    if (!body) itemWarnings.add('Inteiro teor não extraído; ementa e resumos oficiais permanecem disponíveis para correspondência textual.');

    const basePayload = {
      listing: listed.row,
      listingSourceUrl: listed.response.sourceUrl,
      detail: detail?.data,
      detailSourceUrl: detail?.sourceUrl,
      documents: documents.items.map(item => item.row),
      documentSourceUrls: [...new Set(documents.items.map(item => item.response.sourceUrl))],
      ...(initialPdf ? {
        initialDocument: {
          label: initialPdf.label,
          digitalPageUrl: initialPdf.digitalPageUrl,
          digitalPageSha256: initialPdf.digitalPageSha256,
          fileUrl: initialPdf.fileUrl,
          fileSha256: initialPdf.sha256,
          contentType: initialPdf.contentType,
          byteLength: initialPdf.bytes.length,
          linkedByOfficialRedirect: initialPdf.linkedByOfficialRedirect,
        },
      } : {}),
    };
    const pdfEvidence: Evidence | undefined = initialPdf ? {
      sourceUrl: initialPdf.fileUrl,
      contentSha256: initialPdf.sha256,
      capturedAt: input.now,
      contentType: initialPdf.contentType,
      ...(initialPdf.bytes.length <= MAX_SP_PDF_RAW_BYTES ? { rawContentBase64: initialPdf.bytes.toString('base64') } : {}),
    } : undefined;
    const proposal: MonitorEvent = {
      sourceEventId: `proposal:${processId}`,
      subjectId: processId,
      kind: 'proposal',
      title,
      url: `${PORTAL}/processo/${processId}`,
      ...(summary ? { summary } : {}),
      ...(body ? { body } : {}),
      ...(documentSummaries.length ? { content: documentSummaries.join('\n').slice(0, MAX_TEXT) } : {}),
      ...(proposalDay ? { occurredOn: proposalDay } : {}),
      evidence: pdfEvidence || (documentBodyItem ? responseEvidence(documentBodyItem.response, input.now) : responseEvidence(listed.response, input.now)),
      rawPayload: {
        ...basePayload,
        ...(initialPdf ? { semPapelDigitalPageHtml: initialPdf.digitalPageHtml } : {}),
      },
      coverageWarnings: [...itemWarnings],
    };

    const events: MonitorEvent[] = [proposal];
    for (const feedEvent of (task.seed.feedEvents || []) as SpFeedEvent[]) {
      events.push({
        sourceEventId: `movement:${processId}:${feedEvent.id}`,
        subjectId: processId,
        kind: 'movement',
        title: `${title} — tramitação`,
        url: `${PORTAL}/processo/${processId}`,
        ...(summary ? { summary } : {}),
        content: feedEvent.description,
        ...(body ? { body } : {}),
        occurredOn: feedEvent.date,
        evidence: {
          sourceUrl: feedEvent.sourceUrl,
          contentSha256: feedEvent.sha256,
          capturedAt: feedEvent.capturedAt,
          contentType: feedEvent.contentType,
        },
        rawPayload: { ...basePayload, notification: feedEvent.notification, notificationSourceUrl: feedEvent.sourceUrl },
        coverageWarnings: [...itemWarnings],
      });
    }
    for (const movementItem of movements.items) {
      const movement = movementItem.row;
      const description = text(movement.descricao);
      const movementDay = officialDay(movement.data);
      if (!description) {
        itemWarnings.add('Movimento oficial sem descrição textual foi preservado apenas na evidência bruta.');
        continue;
      }
      if (movementDay && movementDaysInScope.has(movementDay)) {
        warnings.add('Movimentos do histórico com identidade derivada foram suprimidos nas datas cobertas pelo feed diário; a fonte não expõe chave comum para provar equivalência com o ID do feed.');
        continue;
      }
      if (!movementDay) itemWarnings.add('Movimento sem data oficial válida; a data de observação não a substitui.');
      events.push({
        sourceEventId: `movement:${processId}:${digest([movement.data, description]).slice(0, 32)}`,
        subjectId: processId,
        kind: 'movement',
        title: `${title} — tramitação`,
        url: `${PORTAL}/processo/${processId}`,
        ...(summary ? { summary } : {}),
        content: description,
        ...(body ? { body } : {}),
        ...(movementDay ? { occurredOn: movementDay } : {}),
        evidence: responseEvidence(movementItem.response, input.now),
        rawPayload: { ...basePayload, movement, movementSourceUrl: movementItem.response.sourceUrl },
        coverageWarnings: [...itemWarnings],
      });
    }
    if (detail) {
      if (documents.changed || movements.changed) {
        task.progress.docPage = 0; task.progress.movePage = 0;
        delete task.progress.docTotal; delete task.progress.docPages; delete task.progress.moveTotal; delete task.progress.movePages;
      } else {
        task.progress.docTotal = documents.total; task.progress.docPages = documents.pages;
        task.progress.moveTotal = movements.total; task.progress.movePages = movements.pages;
        if (movements.nextPage !== undefined) task.progress.movePage = movements.nextPage;
        else if (documents.nextPage !== undefined) { task.progress.docPage = documents.nextPage; task.progress.movePage = 0; }
      }
    }
    return { task, events, warnings: [...itemWarnings], retryableFailure };
  });

  const events = itemResults.flatMap(result => result.events);
  for (const result of itemResults) {
    result.warnings.forEach(warning => warnings.add(warning));
    pending.delete(result.task.id);
    if (result.retryableFailure) pending.set(result.task.id, result.task);
  }
  recovery.pending = [...pending.values()];
  recovery.listingComplete = spRecovery.proposalListingComplete === true && spRecovery.pendingMovementDays.length === 0;
  if (spRecovery.pendingMovementDays.length || !spRecovery.proposalListingComplete) warnings.add(`Retomada Alesp: ${recovery.pending.length} proposição(ões) pendente(s); próxima página ${recovery.page}.`);
  return {
    status: 'partial',
    events,
    warning: [...warnings].join(' '),
    sourceCheckpoint: finishSourceRecovery(recovery, true),
  };
}

export const spMonitorSource: MonitorSource = { id: 'sp', collect: collectSpSource };

const SC_PORTAL = 'https://portalelegis.alesc.sc.gov.br';
const SC_MAX_LIST_PAGES = 5;
const SC_MAX_DOCUMENTS = 5;
const SC_MAX_BYTES = 15_000_000;
const SC_MAX_TEXT = 2_000_000;
const SC_CONCURRENCY = 4;

type ScResponse = { sourceUrl: string; contentType: string; bytes: Buffer; sha256: string; html?: string; capturedAt?: string };
type ScListingItem = { id: string; title: string; summary: string; enteredOn?: string; rawHtml: string; response: ScResponse };
type ScListResult = { items: ScListingItem[]; complete: boolean; error?: string; nextPage?: number; total?: number; changed?: boolean };
type ScDocument = { id: string; label: string; url: string; sha256?: string; contentType?: string; body?: string; rawContentBase64?: string };

async function readScResponse(url: string, fetcher: typeof fetch, accept: string): Promise<ScResponse> {
  const requestedUrl = new URL(url);
  if (requestedUrl.origin !== SC_PORTAL) throw new Error('Host oficial ALESC inesperado na URL solicitada.');
  const response = await fetcher(url, {
    headers: { Accept: accept },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const sourceUrl = response.url || url;
  if (new URL(sourceUrl).origin !== SC_PORTAL) throw new Error('Host oficial ALESC inesperado na resposta.');
  const contentType = response.headers.get('content-type') || '';
  const bytes = await readSourceBytes(response, SC_MAX_BYTES);
  return {
    sourceUrl,
    contentType,
    bytes,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

async function readScHtml(url: string, fetcher: typeof fetch): Promise<ScResponse> {
  const response = await readScResponse(url, fetcher, 'text/html,application/xhtml+xml');
  if (!/^(?:text\/html|application\/xhtml\+xml)\b/i.test(response.contentType)) throw new Error('Página HTML oficial esperada.');
  response.html = new TextDecoder('utf-8').decode(response.bytes);
  return response;
}

function brazilianDay(value: unknown): string | undefined {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text(value));
  return match ? officialDay(`${match[3]}-${match[2]}-${match[1]}`) : undefined;
}

function scCount(value: string): number | undefined {
  const normalized = value.trim().replace(/\./g, '').replace(',', '.');
  const result = Number(normalized);
  return Number.isSafeInteger(result) && result >= 0 ? result : undefined;
}

function parseScListing(response: ScResponse): { items: ScListingItem[]; total?: number } {
  const $ = load(response.html || '');
  const items: ScListingItem[] = [];
  $('.card.card-alesc').each((_, element) => {
    const card = $(element);
    const anchor = card.find('h4.card-title a[href^="/proposicoes/"]').first();
    const href = anchor.attr('href') || '';
    const idMatch = /^\/proposicoes\/([A-Za-z0-9]{5})\/?$/.exec(href);
    const title = text(anchor.text());
    if (!idMatch || !title) return;
    const summary = text(card.find('p').first().text());
    let enteredOn: string | undefined;
    card.find('.row').each((__, row) => {
      const columns = $(row).children().toArray().map(column => text($(column).text()));
      if (/^entrada$/i.test(columns[0] || '')) enteredOn = brazilianDay(columns.slice(1).join(' '));
    });
    items.push({ id: idMatch[1], title, summary, enteredOn, rawHtml: $.html(element), response });
  });
  const pageSummary = $('body').text().replace(/\s+/g, ' ');
  const counter = /Exibindo\s+[\d.]+\s*-\s*[\d.]+\s+de\s+([\d.]+)/i.exec(pageSummary);
  return { items, total: counter ? scCount(counter[1]) : undefined };
}

async function readScListing(input: {
  startDay: string;
  endDay: string;
  fetcher: typeof fetch;
  startPage?: number;
  maxPages?: number;
  previousTotal?: number;
  seen?: string[];
}): Promise<ScListResult> {
  const items: ScListingItem[] = [];
  let expectedTotal = input.previousTotal;
  const seen = new Set(input.seen || []);
  const firstPage = input.startPage || 0;
  const maxPages = input.maxPages || SC_MAX_LIST_PAGES;
  for (let page = firstPage + 1; page <= firstPage + maxPages; page++) {
    const params = new URLSearchParams({ inicio: input.startDay, fim: input.endDay, page: String(page) });
    const url = `${SC_PORTAL}/proposicoes/processo-legislativo?${params}`;
    let response: ScResponse;
    let parsed: ReturnType<typeof parseScListing>;
    try {
      response = await readScHtml(url, input.fetcher);
      parsed = parseScListing(response);
    } catch {
      return { items, complete: false, nextPage: page - 1, total: expectedTotal, error: page === 1 ? 'Consulta oficial ALESC indisponível ou HTML inesperado.' : 'Paginação oficial ALESC interrompida.' };
    }
    if (parsed.total === undefined) return { items, complete: false, error: 'Total oficial da listagem ALESC ausente ou inválido.' };
    if (expectedTotal !== undefined && parsed.total !== expectedTotal) return { items, complete: false, nextPage: 0, changed: true, error: 'Total da listagem ALESC mudou; enumeração será reiniciada sem perder tarefas.' };
    expectedTotal = parsed.total;
    if (expectedTotal === 0) return { items, complete: items.length === 0, total: 0 };
    if (!parsed.items.length) return { items, complete: false, error: 'Página ALESC sem registros antes do total informado.' };
    let added = 0;
    for (const item of parsed.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
      added++;
    }
    if (!added) return { items, complete: false, error: 'Paginação ALESC repetiu proposições sem avançar.' };
    if (seen.size >= expectedTotal) return { items, complete: true, total: expectedTotal };
  }
  return { items, complete: false, nextPage: firstPage + maxPages, total: expectedTotal, error: 'Lote de páginas ALESC concluído; continuação preservada no checkpoint.' };
}

function scEvidence(response: ScResponse, capturedAt: string): Evidence {
  return {
    sourceUrl: response.sourceUrl,
    contentSha256: response.sha256,
    capturedAt: response.capturedAt || capturedAt,
    contentType: response.contentType,
  };
}

function scIdentityKey(value: unknown): string {
  return text(value).toLocaleLowerCase('pt-BR').replace(/[^\p{L}\p{N}]/gu, '');
}

function scPageMatchesProposal(response: ScResponse, proposalTitle: string): boolean {
  const $ = load(response.html || '');
  const titles: string[] = [];
  $('meta').each((_, element) => {
    const meta = $(element);
    if (text(meta.attr('name')).toLocaleLowerCase('pt-BR') === 'title') titles.push(text(meta.attr('content')));
  });
  titles.push(text($('title').first().text()), text($('h1').first().text()));
  const expected = scIdentityKey(proposalTitle);
  return Boolean(expected) && titles.some(title => scIdentityKey(title).includes(expected));
}

function parseScMovements(response: ScResponse, proposalId: string, capturedAt: string): { events: MonitorEvent[]; warnings: string[] } {
  const $ = load(response.html || '');
  const warnings = new Set<string>();
  const events: MonitorEvent[] = [];
  $('li.timeline-item').each((index, element) => {
    const movement = $(element);
    const title = text(movement.find('p.mb-1.fw-bold').first().text());
    const dateText = text(movement.find('p.text-muted small').first().text()) || /\b\d{2}\/\d{2}\/\d{4}\b/.exec(text(movement.text()))?.[0] || '';
    const occurredOn = brazilianDay(dateText);
    const routeNode = movement.find('p.bg-light').first();
    const endpoints = routeNode.find('small').toArray().map(node => text($(node).text())).filter(Boolean);
    const route = endpoints.length > 1 ? `${endpoints[0]} → ${endpoints[1]}` : text(routeNode.text());
    const content = [title, route].filter(Boolean).join(' — ');
    if (!content) {
      warnings.add('ALESC publicou um item de tramitação sem descrição textual; o HTML bruto foi preservado.');
      return;
    }
    if (!occurredOn) warnings.add('Movimento ALESC sem data oficial válida; a data de captura não a substitui.');
    const suppliedId = text(movement.attr('data-movement-id') || movement.attr('data-event-id') || movement.attr('data-id') || movement.find('[data-movement-id],[data-event-id],[data-id]').first().attr('data-movement-id') || movement.find('[data-movement-id],[data-event-id],[data-id]').first().attr('data-event-id') || movement.find('[data-movement-id],[data-event-id],[data-id]').first().attr('data-id'));
    const movementId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(suppliedId) ? suppliedId : undefined;
    if (!movementId) warnings.add('ALESC não expôs identificador oficial neste movimento; a chave foi derivada da data e do conteúdo.');
    events.push({
      sourceEventId: movementId ? `movement:${movementId}` : `movement:${proposalId}:${digest([occurredOn, content]).slice(0, 32)}`,
      subjectId: proposalId,
      kind: 'movement',
      title: 'Tramitação ALESC',
      url: response.sourceUrl,
      content,
      ...(occurredOn ? { occurredOn } : {}),
      evidence: scEvidence(response, capturedAt),
      rawPayload: { movementHtml: $.html(element), movementId, dateText, title, route },
    });
  });
  return { events, warnings: [...warnings] };
}

function scDocumentReferences(response: ScResponse): Array<{ id: string; label: string; url: string; rawHtml: string }> {
  const $ = load(response.html || '');
  const found = new Map<string, { id: string; label: string; url: string; rawHtml: string }>();
  $('a[href^="/documentos/"]').each((_, element) => {
    const anchor = $(element);
    const href = anchor.attr('href') || '';
    const match = /^\/documentos\/([A-Za-z0-9_-]+)\/?$/.exec(href);
    if (!match || found.has(match[1])) return;
    const item = anchor.closest('li');
    const label = text(anchor.attr('title')) || text(item.find('.badge').first().text()) || text(anchor.text()) || 'Documento oficial';
    found.set(match[1], { id: match[1], label, url: `${SC_PORTAL}/documentos/${match[1]}/download`, rawHtml: $.html(item.length ? item : anchor) });
  });
  return [...found.values()].sort((left, right) => Number(/projeto original/i.test(right.label)) - Number(/projeto original/i.test(left.label)));
}

async function extractScDocument(input: { reference: { id: string; label: string; url: string; rawHtml: string }; fetcher: typeof fetch; warnings: Set<string> }): Promise<ScDocument | undefined> {
  try {
    const response = await readScResponse(input.reference.url, input.fetcher, 'application/pdf,text/html,text/plain');
    let body = '';
    const decode = () => new TextDecoder(/charset=["']?([^\s;"']+)/i.exec(response.contentType)?.[1] || 'utf-8').decode(response.bytes);
    if (/application\/pdf/i.test(response.contentType) || response.bytes.subarray(0, 5).toString('ascii') === '%PDF-') {
      const { PDFParse } = await import('pdf-parse');
      const parser = new PDFParse({ data: new Uint8Array(response.bytes) });
      try { body = (await parser.getText()).pages.map(page => page.text).join('\n').trim(); }
      finally { await parser.destroy(); }
    } else if (/^text\/html\b|^application\/xhtml\+xml\b/i.test(response.contentType)) {
      const $ = load(decode()); $('script,style,noscript,template').remove();
      body = $('body').text().replace(/\s+/g, ' ').trim();
    } else if (/^text\/plain\b/i.test(response.contentType)) body = decode().trim();
    else input.warnings.add('Formato de documento ALESC sem extração de texto suportada.');
    if (!body) input.warnings.add('Documento ALESC sem camada de texto; cobertura do inteiro teor parcial.');
    if (body.length > SC_MAX_TEXT) throw new Error('Documento acima do orçamento de texto; permanece pendente.');
    const rawBudget = 250_000;
    return {
      id: input.reference.id,
      label: input.reference.label,
      url: response.sourceUrl,
      sha256: response.sha256,
      contentType: response.contentType,
      ...(body ? { body } : {}),
      ...(response.bytes.length <= rawBudget ? { rawContentBase64: response.bytes.toString('base64') } : {}),
      ...((/application\/pdf/i.test(response.contentType) || response.bytes.subarray(0, 5).toString('ascii') === '%PDF-') && response.bytes.length > rawBudget
        ? (input.warnings.add('PDF ALESC acima do orçamento de evidência bruta inline; URL e hash preservados.'), {})
        : {}),
    };
  } catch {
    input.warnings.add('Falha ao obter ou extrair documento ALESC; o inteiro teor não está coberto para essa proposição.');
    return undefined;
  }
}

/** Date filtered HTML is a rolling entry view, not a feed for movements on older propositions. */
export async function collectScSource(input: Input, fetcher: typeof fetch = fetch,
  options: { maxListPages?: number; maxDocuments?: number; maxItems?: number; maxRequests?: number } = {}): Promise<MonitorSourceResponse> {
  const now = Date.parse(input.now);
  if (!Number.isFinite(now)) return { status: 'error', events: [], error: 'Relógio da coleta ALESC inválido.' };
  let recovery: ReturnType<typeof openSourceRecovery>;
  try { recovery = openSourceRecovery('sc', input); }
  catch { return { status: 'error', events: [], error: 'Checkpoint ALESC inválido; progresso anterior preservado.' }; }
  type MovementWatch = { id: string; title: string; movementIds: string[] };
  type ScRecovery = typeof recovery & { movementWatch?: MovementWatch[]; movementWatchCursor?: number; movementWatchTruncated?: boolean };
  const watched = recovery as ScRecovery;
  if (watched.movementWatch !== undefined && (!Array.isArray(watched.movementWatch) || watched.movementWatch.length > 2_000 || !watched.movementWatch.every(item => item && /^[A-Za-z0-9]{5}$/.test(item.id) && typeof item.title === 'string' && item.title.length <= 300 && Array.isArray(item.movementIds) && item.movementIds.length <= 500 && item.movementIds.every(id => typeof id === 'string' && id.length <= 200)))) return { status: 'error', events: [], error: 'Fila rotativa ALESC inválida; progresso anterior preservado.' };
  if (watched.movementWatchCursor !== undefined && (!Number.isSafeInteger(watched.movementWatchCursor) || watched.movementWatchCursor < 0)) return { status: 'error', events: [], error: 'Cursor da fila rotativa ALESC inválido; progresso anterior preservado.' };
  fetcher = boundedSourceFetch(fetcher, options.maxRequests);
  const startDay = recovery.from, endDay = recovery.through;
  const warnings = new Set<string>([
    'A ALESC foi consultada por HTML oficial; não foi confirmada API pública de proposições nesta integração.',
    'A listagem por Entrada descobre proposições no intervalo, mas não acompanha movimentações de proposições antigas fora da janela.',
    'ALESC revisita até 25 proposições antigas por coleta, em rotação; a cobertura permanece parcial e limitada às movimentações publicadas após o baseline individual.',
    'A paginação e os documentos são retomados por lotes; movimentos sem ID oficial usam chave derivada de data e conteúdo.',
    'A busca no inteiro teor depende de camada textual extraível do PDF; documentos digitalizados podem ficar sem cobertura.',
  ]);
  const listing = recovery.pending.length > 300 ? { items: [], complete: false } as ScListResult : await readScListing({ startDay, endDay, fetcher,
    startPage: recovery.page, maxPages: options.maxListPages, previousTotal: recovery.expectedTotal, seen: recovery.seen });
  if (!listing.items.length && !listing.complete && !recovery.pending.length && !listing.changed) return { status: 'error', events: [], error: listing.error || 'Listagem oficial ALESC indisponível.' };
  if (!listing.complete) warnings.add(listing.error || 'Listagem oficial ALESC incompleta.');
  if (listing.changed) { recovery.page = 0; recovery.seen = []; delete recovery.expectedTotal; }
  else if (listing.total !== undefined) {
    recovery.page = listing.nextPage ?? recovery.page;
    recovery.expectedTotal = listing.total;
    recovery.listingComplete = listing.complete;
  }
  const pending = new Map(recovery.pending.map(task => [task.id, task]));
  for (const listed of listing.items) {
    if (!recovery.seen.includes(listed.id)) recovery.seen.push(listed.id);
    if (!pending.has(listed.id)) pending.set(listed.id, { id: listed.id, seed: { id: listed.id, title: listed.title, summary: listed.summary,
      enteredOn: listed.enteredOn, rawHtml: listed.rawHtml, sourceUrl: listed.response.sourceUrl, sha256: listed.response.sha256, contentType: listed.response.contentType, capturedAt: input.now }, progress: {} });
  }
  const work = [...pending.values()].slice(0, options.maxItems || 100);
  if (work.some(task => !/^[A-Za-z0-9]{5}$/.test(task.id) || !String(task.seed.sourceUrl).startsWith(SC_PORTAL + '/proposicoes/processo-legislativo?'))) return { status: 'error', events: [], error: 'Tarefa ALESC inválida; checkpoint preservado.' };
  const itemResults = await mapLimit(work, SC_CONCURRENCY, async task => {
    const listed: ScListingItem = { ...task.seed, response: { sourceUrl: task.seed.sourceUrl, contentType: task.seed.contentType, sha256: task.seed.sha256, capturedAt: task.seed.capturedAt, bytes: Buffer.alloc(0), html: task.seed.rawHtml } } as ScListingItem;
    const itemWarnings = new Set<string>();
    let retryableFailure = false;
    let history: ScResponse | undefined;
    let documentsPage: ScResponse | undefined;
    try {
      history = await readScHtml(`${SC_PORTAL}/proposicoes/${listed.id}/tramitacoes`, fetcher);
      if (!scPageMatchesProposal(history, listed.title)) {
        history = undefined;
        itemWarnings.add('Título da página oficial de tramitações diverge da proposição; histórico descartado.');
        retryableFailure = true;
      }
    } catch (error) {
      itemWarnings.add(error instanceof Error && /Host oficial ALESC/.test(error.message)
        ? 'Resposta ALESC fora do host oficial; histórico descartado.'
        : 'Histórico oficial ALESC indisponível; somente os campos da listagem foram preservados.');
      retryableFailure = true;
    }
    try {
      documentsPage = await readScHtml(`${SC_PORTAL}/proposicoes/${listed.id}/documentos`, fetcher);
      if (!scPageMatchesProposal(documentsPage, listed.title)) {
        documentsPage = undefined;
        itemWarnings.add('Título da página oficial de documentos diverge da proposição; documentos descartados.');
        retryableFailure = true;
      }
    } catch (error) {
      itemWarnings.add(error instanceof Error && /Host oficial ALESC/.test(error.message)
        ? 'Resposta ALESC fora do host oficial; documentos descartados.'
        : 'Página oficial de documentos ALESC indisponível; inteiro teor não comprovado.');
      retryableFailure = true;
    }

    let detailSummary = '';
    if (history) { const historyPage = load(history.html || ''); detailSummary = text(historyPage('p.fst-italic').first().text()); }
    const summary = listed.summary || detailSummary;
    const references = documentsPage ? scDocumentReferences(documentsPage) : [];
    if (!references.length) itemWarnings.add('Nenhum documento baixável foi localizado na página oficial da proposição.');
    const revision = digest(references.map(reference => [reference.id, reference.url, reference.label]));
    if (task.progress.documentRevision !== revision) { task.progress.doneDocuments = []; task.progress.documentOffset = 0; task.progress.documentRevision = revision; }
    const completedDocuments = new Set<string>(task.progress.doneDocuments || []);
    const offset = Number(task.progress.documentOffset || 0) % Math.max(1, references.length);
    const ordered = [...references.slice(offset), ...references.slice(0, offset)].filter(reference => !completedDocuments.has(reference.id));
    const selected = ordered.slice(0, options.maxDocuments || SC_MAX_DOCUMENTS);
    const docs: ScDocument[] = [];
    for (const reference of selected) {
      const document = await extractScDocument({ reference, fetcher, warnings: itemWarnings });
      if (document) { docs.push(document); if (document.body) completedDocuments.add(reference.id); else retryableFailure = true; }
      else retryableFailure = true;
      task.progress.documentOffset = (references.indexOf(reference) + 1) % Math.max(1, references.length);
    }
    task.progress.doneDocuments = [...completedDocuments];
    if (completedDocuments.size < references.length) {
      retryableFailure = true;
      itemWarnings.add(`Retomada de documentos ALESC: ${references.length - completedDocuments.size} arquivo(s) pendente(s).`);
    }
    const body = docs.map(document => document.body || '').filter(Boolean).join('\n\n');
    if (!body) itemWarnings.add('Texto integral ALESC não extraído; a correspondência fica limitada à ementa e aos dados dos movimentos.');

    const movementData = history ? parseScMovements(history, listed.id, input.now) : { events: [] as MonitorEvent[], warnings: [] as string[] };
    movementData.warnings.forEach(warning => itemWarnings.add(warning));
    if (!history || !movementData.events.length) itemWarnings.add('Nenhum movimento textual válido foi obtido para a proposição.');
    const itemEvidenceResponse = docs.find(document => document.body)?.url
      ? { sourceUrl: docs.find(document => document.body)!.url, contentType: docs.find(document => document.body)!.contentType || 'application/pdf', sha256: docs.find(document => document.body)!.sha256 || '', rawContentBase64: docs.find(document => document.body)!.rawContentBase64, capturedAt: input.now }
      : history || listed.response;
    const proposal: MonitorEvent = {
      sourceEventId: `proposal:${listed.id}`,
      subjectId: listed.id,
      kind: 'proposal',
      title: listed.title,
      url: `${SC_PORTAL}/proposicoes/${listed.id}`,
      ...(summary ? { summary } : {}),
      ...(body ? { body } : {}),
      ...(listed.enteredOn ? { occurredOn: listed.enteredOn } : {}),
      evidence: {
        sourceUrl: itemEvidenceResponse.sourceUrl,
        contentSha256: itemEvidenceResponse.sha256,
        capturedAt: itemEvidenceResponse.capturedAt || input.now,
        contentType: itemEvidenceResponse.contentType,
        ...('rawContentBase64' in itemEvidenceResponse && itemEvidenceResponse.rawContentBase64 ? { rawContentBase64: itemEvidenceResponse.rawContentBase64 } : {}),
      },
      rawPayload: {
        listing: { id: listed.id, title: listed.title, summary: listed.summary, enteredOn: listed.enteredOn, html: listed.rawHtml },
        listingSourceUrl: listed.response.sourceUrl,
        historySourceUrl: history?.sourceUrl,
        documentsSourceUrl: documentsPage?.sourceUrl,
        documents: docs.map(({ id, label, url, sha256, contentType, rawContentBase64 }) => ({ id, label, url, sha256, contentType, rawContentBase64 })),
      },
      coverageWarnings: [...itemWarnings],
    };
    const movementEvents = movementData.events.map(event => ({
      ...event,
      title: `${listed.title} — tramitação`,
      url: `${SC_PORTAL}/proposicoes/${listed.id}/tramitacoes`,
      ...(summary ? { summary } : {}),
      ...(body ? { body } : {}),
      evidence: history ? scEvidence(history, input.now) : event.evidence,
      rawPayload: { listingSourceUrl: listed.response.sourceUrl, proposalId: listed.id, movement: event.rawPayload, documents: docs.map(({ id, label, url, sha256 }) => ({ id, label, url, sha256 })) },
      coverageWarnings: [...itemWarnings],
    }));
    return { task, events: [proposal, ...movementEvents], warnings: [...itemWarnings], retryableFailure, watchBaseline: history ? movementData.events.map(event => event.sourceEventId) : undefined };
  });

  const events = itemResults.flatMap(result => result.events);
  for (const result of itemResults) {
    result.warnings.forEach(warning => warnings.add(warning));
    pending.delete(result.task.id);
    if (result.retryableFailure) pending.set(result.task.id, result.task);
    watched.movementWatch ||= [];
    if (result.watchBaseline && !watched.movementWatch.some(item => item.id === result.task.id)) {
      const candidate = { id: result.task.id, title: String(result.task.seed.title || '').slice(0, 300), movementIds: result.watchBaseline };
      const exceedsCheckpointBudget = Buffer.byteLength(JSON.stringify([...watched.movementWatch, candidate]), 'utf8') > 8_000_000;
      if (result.watchBaseline.length > 500 || watched.movementWatch.length >= 2_000 || exceedsCheckpointBudget) watched.movementWatchTruncated = true;
      else watched.movementWatch.push(candidate);
    }
  }
  const watchList = watched.movementWatch || [];
  const watchBatchSize = Math.min(25, watchList.length);
  const cursor = watchList.length ? (watched.movementWatchCursor || 0) % watchList.length : 0;
  const watchBatch = Array.from({ length: watchBatchSize }, (_, index) => watchList[(cursor + index) % watchList.length]);
  watched.movementWatchCursor = watchList.length ? (cursor + watchBatchSize) % watchList.length : 0;
  const eventIdentity = (event: MonitorEvent) => `${event.subjectId}\n${event.sourceEventId}`;
  const eventIds = new Set(events.map(eventIdentity));
  for (const item of watchBatch) {
    try {
      const history = await readScHtml(`${SC_PORTAL}/proposicoes/${item.id}/tramitacoes`, fetcher);
      if (!scPageMatchesProposal(history, item.title)) throw new Error('Título divergente');
      const parsed = parseScMovements(history, item.id, input.now);
      const known = new Set(item.movementIds);
      const newlyObserved = parsed.events.filter(event => !known.has(event.sourceEventId));
      const updatedIds = [...new Set([...item.movementIds, ...parsed.events.map(event => event.sourceEventId)])];
      if (updatedIds.length > 500) {
        watched.movementWatchTruncated = true;
        warnings.add(`Histórico ALESC ${item.id} excedeu 500 identidades; revisão suspensa para não perder o baseline.`);
        continue;
      }
      item.movementIds = updatedIds;
      for (const event of newlyObserved) {
        const identity = eventIdentity(event);
        if (eventIds.has(identity)) continue;
        eventIds.add(identity);
        events.push({ ...event, title: `${item.title} — tramitação`, url: `${SC_PORTAL}/proposicoes/${item.id}/tramitacoes`, rawPayload: { ...event.rawPayload as object, proposalId: item.id, watch: true } });
      }
      parsed.warnings.forEach(warning => warnings.add(warning));
    } catch {
      warnings.add(`Revisão rotativa ALESC falhou para ${item.id}; o item permanece na fila para próxima passagem.`);
    }
  }
  if (watched.movementWatchTruncated) warnings.add('Fila rotativa ALESC atingiu um limite de quantidade ou tamanho; alguns históricos ficam fora da revisão e a cobertura é parcial.');
  recovery.pending = [...pending.values()];
  if (recovery.pending.length || !recovery.listingComplete) warnings.add(`Retomada ALESC: ${recovery.pending.length} proposição(ões) pendente(s); próxima página ${recovery.page + 1}.`);
  return {
    status: 'partial',
    events,
    warning: [...warnings].join(' '),
    sourceCheckpoint: finishSourceRecovery(recovery, Boolean(watched.movementWatch?.length || watched.movementWatchTruncated)),
  };
}

export const scMonitorSource: MonitorSource = { id: 'sc', collect: collectScSource };
