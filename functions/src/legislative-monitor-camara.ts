import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { collectionWindowEnd } from './legislative-monitor-recovery';
import { mapLimit, type MonitorEvent, type MonitorSourceResponse, type MonitorSourceState } from './legislative-monitor-core';
import { officialReadResources, officialReadSignal } from './official-source-read-context';
import { createCamaraDocumentBatch, type CamaraTextProgress, type CamaraTextReading } from './legislative-monitor-camara-document';

type FetchLike = typeof fetch;
type CollectionInput = { state?: MonitorSourceState; cursor?: string; now: string; queryFromDay?: string; queryThroughDay?: string };
type PageResult = { items: any[]; warnings: string[]; error?: string; failure?: ReadFailure; retryableFailure?: boolean; nextUrl?: string; visitedPageHashes: string[] };
type RetryProposal = { id: string; start: string; end: string; movementNextUrl?: string; movementVisitedPageHashes?: string[]; textProgress?: string };
type ListingWindow = { start: string; end: string; through?: string; nextUrl: string | null; queue: string[]; visitedPageHashes: string[] };
type Phase = 'listing' | 'detail' | 'history' | 'text';
type Failure = { id: string; start: string; end: string; phase: Phase; code: string; attempts: number; retryable: boolean; nextAt?: string; httpStatus?: number; durationMs: number };
type CamaraCheckpoint = { version: 1; window?: ListingWindow; retry: RetryProposal[]; completedThrough?: string; listingComplete?: boolean; failures?: Failure[]; enumerated?: string[]; ocr?: string[] };
type TextResult = { body: string; evidence?: MonitorEvent['evidence']; complete?: boolean; progress?: CamaraTextProgress; reading?: CamaraTextReading; warnings?: string[]; unverified?: boolean };
type PhaseEntry = { detail?: any; fullText?: TextResult; history: any[]; historyComplete?: boolean; size?: number };
class ReadFailure extends Error {
  constructor(readonly code: string, readonly retryable = false, readonly httpStatus?: number, readonly retryAfterMs = 0) { super(code); }
}
function classify(error: unknown): ReadFailure {
  if (error instanceof ReadFailure) return error;
  const e = error as Error;
  if (e?.name === 'TimeoutError' || /Timeout|Queue/.test(e?.name || '')) return new ReadFailure('timeout', true);
  if (e?.name === 'AbortError' || /Cancelled/.test(e?.name || '')) return new ReadFailure('cancelled');
  if (/Orçamento|budget/i.test(e?.message || '')) return new ReadFailure('local-budget', true);
  return new ReadFailure('network', true);
}
function failureWarning(failure: Failure): string {
  const phase = { listing: 'Listagem', detail: 'Detalhe', history: 'Tramitações', text: 'Inteiro teor' }[failure.phase];
  const label = failure.code === 'missing-text' ? 'inteiro teor indisponível no detalhe' : failure.code;
  return `${phase} ${failure.id === 'catalog' ? 'da Câmara' : 'da proposição ' + failure.id}: ${label}${failure.httpStatus ? ' (HTTP ' + failure.httpStatus + ')' : ''}; tentativa ${failure.attempts}/3${failure.retryable ? ', aguardando recuperação' : ', não recuperado nesta consulta'}.`;
}

const CAMARA_ORIGIN = 'https://dadosabertos.camara.leg.br';
const CAMARA_API = CAMARA_ORIGIN + '/api/v2';
const MAX_LIST_PAGES_PER_RUN = 1;
const MAX_MOVEMENT_PAGES = 3;
const MAX_PROPOSALS_PER_RUN = 50;
const MAX_RETRIES_PER_RUN = 10;
const MAX_TRACKED_PAGES = 5_000;
const MAX_MOVEMENT_TRACKED_PAGES = 20;
const MAX_RESPONSE_BYTES = 15_000_000;

const text = (value: unknown): string => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

function dateOnly(value: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return fields.year + '-' + fields.month + '-' + fields.day;
}

function parseSourceDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const raw = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const normalized = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(raw) ? raw + '-03:00' : raw;
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

function sourceDateFields(value: unknown): Pick<MonitorEvent, 'occurredAt' | 'occurredOn'> {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return { occurredOn: value };
  const occurredAt = parseSourceDate(value);
  return occurredAt ? { occurredAt } : {};
}

function collectionStart(input: CollectionInput, completedThrough?: string): Date {
  if (input.queryFromDay) return new Date(`${input.queryFromDay}T12:00:00Z`);
  const checkpoint = completedThrough || input.state?.lastSuccessAt || input.state?.baselineAt;
  const fallback = new Date(Date.parse(collectionWindowEnd(input)) - 24 * 60 * 60 * 1000);
  const base = checkpoint ? new Date(checkpoint) : fallback;
  if (!Number.isFinite(base.getTime())) return fallback;
  base.setUTCDate(base.getUTCDate() - 1);
  return base;
}

function eventIsAfterBaseline(value: unknown, input: CollectionInput): boolean {
  if (!input.state?.baselineAt) return true;
  const day = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
  if (day) {
    if (input.queryFromDay) return day >= input.queryFromDay;
    const baselineDay = dateOnly(new Date(input.state.baselineAt));
    return day > baselineDay;
  }
  const occurredAt = parseSourceDate(value);
  const baseline = Date.parse(input.state.baselineAt);
  return !!occurredAt && Number.isFinite(baseline) && Date.parse(occurredAt) > baseline;
}

async function readResponse(url: string | URL, fetcher: FetchLike, accept = 'application/json', maxBytes = MAX_RESPONSE_BYTES) {
  let response: Response;
  try { response = await fetcher(url, {
    headers: { Accept: accept },
    redirect: 'error',
    signal: officialReadSignal() ? AbortSignal.any([officialReadSignal()!, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
  }); } catch (error) { throw classify(error); }
  if (!response.ok) {
    const raw = response.headers.get('retry-after') || '';
    const delay = /^\d+$/.test(raw) ? Number(raw) * 1000 : Number.isFinite(Date.parse(raw)) ? Math.max(0, Date.parse(raw) - Date.now()) : 0;
    try { await response.body?.cancel(); } catch { /* Preserve HTTP classification. */ }
    throw new ReadFailure('http', response.status === 408 || response.status === 429 || response.status >= 500, response.status, Math.min(delay, 7 * 86400000));
  }

  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    try { await response.body?.cancel(); } catch { /* The response can already be closed. */ }
    throw new ReadFailure('response-limit');
  }

  const stream = response.body;
  if (!stream) return { response, bytes: Buffer.alloc(0) };
  const reader = stream.getReader();
  const chunks: Buffer[] = [];
  let byteLength = 0;
  let oversized = false;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      byteLength += result.value.byteLength;
      if (byteLength > maxBytes) {
        oversized = true;
        try { await reader.cancel(); } catch { /* Preserve the size-limit failure. */ }
        break;
      }
      chunks.push(Buffer.from(result.value));
    }
  } catch (error) {
    try { await reader.cancel(error); } catch { /* Preserve the read failure. */ }
    throw classify(error);
  }
  if (oversized) throw new ReadFailure('response-limit');
  return { response, bytes: Buffer.concat(chunks, byteLength) };
}
async function readJson(url: string | URL, fetcher: FetchLike): Promise<any> {
  const { response, bytes } = await readResponse(url, fetcher);
  if (!/application\/(?:[\w.+-]*\+)?json/i.test(response.headers.get('content-type') || '')) throw new ReadFailure('json-mime');
  try { return JSON.parse(bytes.toString('utf8')); } catch { throw new ReadFailure('invalid-json'); }
}

function nextPage(value: any): string | undefined {
  if (typeof value?.next === 'string' && value.next) return value.next;
  const link = Array.isArray(value?.links) ? value.links.find((item: any) => item?.rel === 'next') : undefined;
  return typeof link?.href === 'string' ? link.href : undefined;
}

function isCivilDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,20}$/.test(value);
}

function safeApiPageUrl(value: string, pathname: string): string | undefined {
  try {
    const url = new URL(value);
    if (value.length > 1_024 || url.protocol !== 'https:' || url.origin !== CAMARA_ORIGIN || url.pathname !== pathname ||
      url.username || url.password || url.hash || url.searchParams.getAll('pagina').length > 1) return undefined;
    for (const key of url.searchParams.keys()) if (url.searchParams.getAll(key).length > 1) return undefined;
    const page = url.searchParams.get('pagina');
    if (page !== null && !/^[1-9]\d{0,5}$/.test(page)) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

function decodeCheckpoint(raw: string | undefined): { value: CamaraCheckpoint; invalid: boolean } {
  const empty = { version: 1 as const, retry: [] as RetryProposal[] };
  if (!raw) return { value: empty, invalid: false };
  try {
    const value = JSON.parse(raw);
    if (value?.version !== 1 || !Array.isArray(value.retry)) throw new Error();
    const checkpoint: CamaraCheckpoint = { version: 1, retry: [] };
    if (value.completedThrough !== undefined) {
      if (typeof value.completedThrough !== 'string' || value.completedThrough.length > 64 ||
        !Number.isFinite(Date.parse(value.completedThrough))) throw new Error();
      checkpoint.completedThrough = value.completedThrough;
    }
    if (value.window !== undefined) {
      const window = value.window;
      if (!window || !isCivilDay(window.start) || !isCivilDay(window.end) || window.start > window.end ||
        (window.nextUrl !== null && typeof window.nextUrl !== 'string') || !Array.isArray(window.queue) ||
        window.queue.length > 100 || !Array.isArray(window.visitedPageHashes) ||
        window.visitedPageHashes.length > MAX_TRACKED_PAGES) throw new Error();
      const path = '/api/v2/proposicoes';
      const nextUrl = window.nextUrl === null ? null : safeApiPageUrl(window.nextUrl, path);
      if (window.nextUrl !== null && !nextUrl) throw new Error();
      if (window.queue.some((id: unknown) => !validId(id)) ||
        window.visitedPageHashes.some((hash: unknown) => typeof hash !== 'string' || !/^[a-f0-9]{32}$/.test(hash))) throw new Error();
      checkpoint.window = {
        start: window.start,
        end: window.end,
        ...(typeof window.through === 'string' && Number.isFinite(Date.parse(window.through)) ? { through: window.through } : {}),
        nextUrl: nextUrl as string | null,
        queue: [...new Set(window.queue as string[])],
        visitedPageHashes: [...new Set(window.visitedPageHashes as string[])],
      };
    }
    for (const item of value.retry) {
      if (!item || !validId(item.id) || !isCivilDay(item.start) || !isCivilDay(item.end) || item.start > item.end) throw new Error();
      const retry: RetryProposal = { id: item.id, start: item.start, end: item.end };
      if (item.textProgress !== undefined) {
        if (typeof item.textProgress !== 'string' || !/^[a-f0-9]{64}$/.test(item.textProgress)) throw new Error();
        retry.textProgress = item.textProgress;
      }
      if (item.movementNextUrl !== undefined) {
        const path = '/api/v2/proposicoes/' + encodeURIComponent(item.id) + '/tramitacoes';
        const movementNextUrl = typeof item.movementNextUrl === 'string' ? safeApiPageUrl(item.movementNextUrl, path) : undefined;
        if (!movementNextUrl || !Array.isArray(item.movementVisitedPageHashes) ||
          item.movementVisitedPageHashes.length > MAX_MOVEMENT_TRACKED_PAGES ||
          item.movementVisitedPageHashes.some((hash: unknown) => typeof hash !== 'string' || !/^[a-f0-9]{32}$/.test(hash))) throw new Error();
        retry.movementNextUrl = movementNextUrl;
        retry.movementVisitedPageHashes = [...new Set(item.movementVisitedPageHashes as string[])];
      } else if (item.movementVisitedPageHashes !== undefined) {
        throw new Error();
      }
      checkpoint.retry.push(retry);
    }
    if (value.listingComplete !== undefined) {
      if (typeof value.listingComplete !== 'boolean' || value.listingComplete && !checkpoint.completedThrough) throw new Error();
      checkpoint.listingComplete = value.listingComplete;
    }
    if (value.enumerated !== undefined) {
      if (!Array.isArray(value.enumerated) || value.enumerated.length > 20000 || value.enumerated.some((id: unknown) => !validId(id))) throw new Error();
      checkpoint.enumerated = [...new Set<string>(value.enumerated)];
    }
    if (value.ocr !== undefined) {
      if (!Array.isArray(value.ocr) || value.ocr.length > 20000 || value.ocr.some((id: unknown) => !validId(id))) throw new Error();
      checkpoint.ocr = [...new Set<string>(value.ocr)];
    }
    if (value.failures !== undefined) {
      if (!Array.isArray(value.failures) || value.failures.length > 20000) throw new Error();
      checkpoint.failures = value.failures.map((item: Failure) => {
        if (!item || !(validId(item.id) || item.id === 'catalog') || !['listing', 'detail', 'history', 'text'].includes(item.phase) ||
          !isCivilDay(item.start) || !isCivilDay(item.end) || item.start > item.end || typeof item.code !== 'string' || !/^[a-z-]{1,40}$/.test(item.code) ||
          !Number.isSafeInteger(item.attempts) || item.attempts < 1 || item.attempts > 3 || typeof item.retryable !== 'boolean' ||
          !Number.isFinite(item.durationMs) || item.durationMs < 0 || item.durationMs > 1e9 ||
          item.nextAt !== undefined && (typeof item.nextAt !== 'string' || !Number.isFinite(Date.parse(item.nextAt))) ||
          item.httpStatus !== undefined && (!Number.isSafeInteger(item.httpStatus) || item.httpStatus < 100 || item.httpStatus > 599)) throw new Error();
        return { id: item.id, start: item.start, end: item.end, phase: item.phase, code: item.code, attempts: item.attempts, retryable: item.retryable,
          durationMs: item.durationMs, ...(item.nextAt ? { nextAt: item.nextAt } : {}), ...(item.httpStatus ? { httpStatus: item.httpStatus } : {}) };
      });
    }
    return { value: checkpoint, invalid: false };
  } catch {
    return { value: empty, invalid: true };
  }
}

function pageHash(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32);
}

async function readPages(firstUrl: URL, fetcher: FetchLike, maxPages: number, priorHashes: string[] = []): Promise<PageResult> {
  const items: any[] = [];
  const warnings: string[] = [];
  const visited = new Set(priorHashes);
  let pageUrl = firstUrl.href;
  let readable = false;
  let nextUrl: string | undefined;

  for (let page = 0; page < maxPages && pageUrl; page += 1) {
    let current: URL;
    try {
      current = new URL(pageUrl, firstUrl);
    } catch {
      warnings.push('Link de paginação inválido.');
      break;
    }
    const safeCurrentUrl = safeApiPageUrl(current.href, firstUrl.pathname);
    if (!safeCurrentUrl) {
      warnings.push('Paginação fora do endpoint oficial esperado.');
      break;
    }
    const currentHash = pageHash(safeCurrentUrl);
    if (visited.has(currentHash)) {
      warnings.push('A paginação encontrou uma página repetida já consultada.');
      break;
    }
    if (visited.size < MAX_TRACKED_PAGES) visited.add(currentHash);

    let payload: any;
    try {
      payload = await readJson(safeCurrentUrl, fetcher);
    } catch (error) {
      visited.delete(currentHash);
      nextUrl = safeCurrentUrl;
      const failure = classify(error);
      const retryableFailure = failure.retryable;
      if (!readable) return { items, warnings, error: 'A primeira página da fonte não respondeu.', failure, retryableFailure, nextUrl, visitedPageHashes: [...visited] };
      warnings.push('Uma página da fonte ficou indisponível; registros já lidos foram preservados.');
      return { items, warnings, failure, retryableFailure, nextUrl, visitedPageHashes: [...visited] };
    }
    if (!Array.isArray(payload?.dados)) {
      visited.delete(currentHash);
      nextUrl = safeCurrentUrl;
      if (!readable) return { items, warnings, failure: new ReadFailure('invalid-shape'), error: 'Formato inesperado na primeira página da fonte.', nextUrl, visitedPageHashes: [...visited] };
      warnings.push('Uma página retornou formato inesperado; registros já lidos foram preservados.');
      return { items, warnings, failure: new ReadFailure('invalid-shape'), nextUrl, visitedPageHashes: [...visited] };
    }

    readable = true;
    items.push(...payload.dados);
    const next = nextPage(payload);
    if (!next) break;
    let resolved: string;
    try {
      const nextUrl = new URL(next, current);
      for (const [key, value] of firstUrl.searchParams) {
        if (key === 'pagina') continue;
        nextUrl.searchParams.delete(key);
        nextUrl.searchParams.set(key, value);
      }
      resolved = nextUrl.href;
    } catch {
      warnings.push('Link de paginação inválido.');
      break;
    }
    const safeNextUrl = safeApiPageUrl(resolved, firstUrl.pathname);
    if (!safeNextUrl) {
      warnings.push('Paginação fora do endpoint oficial esperado.');
      break;
    }
    if (visited.has(pageHash(safeNextUrl))) {
      warnings.push('A paginação encontrou uma página repetida já consultada.');
      break;
    }
    if (page === maxPages - 1) {
      warnings.push('A paginação chegou ao limite desta execução; a próxima página ficou pendente.');
      nextUrl = safeNextUrl;
      break;
    }
    pageUrl = safeNextUrl;
  }

  return { items, warnings, ...(nextUrl ? { nextUrl } : {}), visitedPageHashes: [...visited] };
}

async function proposalText(detail: any, fetcher: FetchLike, batch: ReturnType<typeof createCamaraDocumentBatch>, previous?: CamaraTextProgress): Promise<TextResult> {
  const inline = text(detail.texto || detail.textoIntegral || detail.texto_integral || detail.inteiroTeor);
  if (inline) return { body: inline };
  const rawUrl = text(detail.urlInteiroTeor || detail.url_inteiro_teor || detail.urlTexto);
  if (!rawUrl) throw new ReadFailure('missing-text');
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new ReadFailure('document-url'); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !(url.hostname === 'dadosabertos.camara.leg.br' || url.hostname.endsWith('.camara.leg.br'))) throw new ReadFailure('document-url');
  return batch.run(async reader => {
    const { response, bytes } = await readResponse(url, fetcher, 'application/pdf,application/msword,text/html;q=0.9,*/*;q=0.8', 64_000_000);
    const mime = response.headers.get('content-type') || '';
    const hash = createHash('sha256').update(bytes).digest('hex');
    let extracted: Omit<TextResult, 'evidence'>;
    if (/pdf/i.test(mime) || bytes.subarray(0, 5).toString('ascii') === '%PDF-') {
      extracted = await batch.readPdf(reader, bytes, hash, previous);
      if (extracted.complete) delete extracted.progress;
    } else if (/word|officedocument/i.test(mime) || bytes.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1') {
      if (bytes.length > MAX_RESPONSE_BYTES) throw new ReadFailure('response-limit');
      extracted = { body: (await reader.getWordText(bytes)).text.trim(), reading: { method: 'word', ocrPages: [] } };
    } else if (/html|text\/plain/i.test(mime)) {
      extracted = { body: load(bytes.toString('utf8'))('body').text().replace(/\s+/g, ' ').trim() };
    } else throw new ReadFailure('document-mime');
    if (!extracted.body && extracted.complete !== false && !extracted.unverified) throw new ReadFailure('document-empty', true);
    return { ...extracted, evidence: {
      sourceUrl: url.href, capturedAt: new Date().toISOString(), contentSha256: hash, contentType: mime || 'application/octet-stream',
      ...(!officialReadResources() ? { rawContentBase64: bytes.toString('base64') } : {}),
    } };
  });
}

export async function collectCamaraSource(input: CollectionInput, fetcher: FetchLike = fetch): Promise<MonitorSourceResponse> {
  const documents = createCamaraDocumentBatch(officialReadSignal());
  try { return await collectCamaraBatch(input, fetcher, documents); }
  finally { await documents.close(); }
}

async function collectCamaraBatch(input: CollectionInput, fetcher: FetchLike, documents: ReturnType<typeof createCamaraDocumentBatch>): Promise<MonitorSourceResponse> {
  const decoded = decodeCheckpoint(input.state?.sourceCheckpoint);
  if (decoded.invalid) return { status: 'error', events: [], error: 'Checkpoint da Câmara inválido; a retomada foi interrompida.' };
  const checkpoint = decoded.value;
  const events: MonitorEvent[] = [];
  const warnings: string[] = [];
  const failures = checkpoint.failures ||= [];
  const enumerated = new Set(checkpoint.enumerated || []);
  const resources = officialReadResources();
  const clock = Date.parse(input.now);
  const failureKey = (item: Pick<Failure, 'id' | 'start' | 'end' | 'phase'>) => [item.id, item.start, item.end, item.phase].join(':');
  // A malformed record limits coverage, but must not block other valid pages.
  const recordFailure = (code: string) => ['proposal-id-invalid', 'movement-id-missing'].includes(code);
  const find = (task: RetryProposal, phase: Phase) => failures.find(f => !recordFailure(f.code) && failureKey(f) === failureKey({ ...task, phase }));
  const clear = (task: RetryProposal, phase: Phase) => {
    const index = failures.findIndex(f => !recordFailure(f.code) && failureKey(f) === failureKey({ ...task, phase }));
    if (index >= 0) failures.splice(index, 1);
  };
  const due = (task: RetryProposal, phase: Phase) => {
    const failure = find(task, phase);
    return !failure || failure.retryable && (!failure.nextAt || Date.parse(failure.nextAt) <= clock);
  };
  const failed = (task: RetryProposal, phase: Phase, cause: unknown, started: number) => {
    const error = classify(cause), previous = find(task, phase);
    const attempts = Math.min(3, (previous?.attempts || 0) + 1);
    const retryable = error.retryable && attempts < 3;
    const delay = Math.max(error.retryAfterMs, error.httpStatus === 429 ? 1000 : 0, attempts > 1 ? 1000 * 2 ** (attempts - 1) : 0);
    if (recordFailure(error.code)) {
      const index = failures.findIndex(f => f.code === error.code && failureKey(f) === failureKey({ ...task, phase }));
      if (index >= 0) failures.splice(index, 1);
    } else clear(task, phase);
    failures.push({ id: task.id, start: task.start, end: task.end, phase, code: error.code, attempts, retryable,
      durationMs: Math.max(0, Date.now() - started), ...(error.httpStatus ? { httpStatus: error.httpStatus } : {}),
      ...(retryable && delay ? { nextAt: new Date(clock + delay).toISOString() } : {}) });
  };
  const hasRetry = (task: RetryProposal) => failures.some(f => f.id === task.id && f.start === task.start && f.end === task.end && f.retryable);
  const taskDue = (task: RetryProposal) => {
    const pending = failures.filter(f => f.id === task.id && f.start === task.start && f.end === task.end && f.retryable);
    return !pending.length || pending.some(f => !f.nextAt || Date.parse(f.nextAt) <= clock);
  };
  const remember = (key: string, entry: PhaseEntry) => {
    if (!resources) return;
    resources.delete(key);
    entry.size = Buffer.byteLength(JSON.stringify(entry));
    // Only pending phases are retained, within this query's RAM budget.
    const entries = [...resources.entries()].filter(([key]) => key.startsWith('camara:'));
    let size = entries.reduce((sum, [, value]) => sum + ((value as PhaseEntry).size || 0), 0);
    while (entries.length && size + entry.size > 32_000_000) {
      const [oldKey, oldValue] = entries.shift()!;
      resources.delete(oldKey); size -= (oldValue as PhaseEntry).size || 0;
    }
    if (entry.size <= 32_000_000 && !officialReadSignal()?.aborted) resources.set(key, entry);
  };
  const processProposal = async (task: RetryProposal): Promise<RetryProposal | undefined> => {
    const key = 'camara:' + [task.id, task.start, task.end].join(':');
    const entry: PhaseEntry = (resources?.get(key) as PhaseEntry | undefined) || { history: [] };
    let next = task.movementNextUrl, visited = task.movementVisitedPageHashes;
    if (!entry.detail && due(task, 'detail')) {
      const started = Date.now();
      try {
        const payload = await readJson(CAMARA_API + '/proposicoes/' + task.id, fetcher);
        if (!payload?.dados || String(payload.dados.id) !== task.id) throw new ReadFailure('invalid-detail');
        entry.detail = payload.dados; clear(task, 'detail');
      } catch (error) { failed(task, 'detail', error, started); }
    }
    if (entry.detail) {
      // Read history independently; a slow or missing document cannot hide movements.
      if (!entry.historyComplete && due(task, 'history')) {
        const started = Date.now();
        const url = new URL(CAMARA_API + '/proposicoes/' + task.id + '/tramitacoes');
        url.search = new URLSearchParams({ dataInicio: task.start, dataFim: task.end }).toString();
        const pages = await readPages(new URL(next || url.href), fetcher, MAX_MOVEMENT_PAGES, visited || []);
        entry.history.push(...pages.items);
        next = pages.nextUrl; visited = pages.visitedPageHashes.slice(-MAX_MOVEMENT_TRACKED_PAGES);
        if (pages.failure) failed(task, 'history', pages.failure, started);
        else {
          clear(task, 'history');
          const permanentWarning = pages.warnings.find(w => !/limite desta execução/.test(w));
          if (permanentWarning) {
            warnings.push('Proposição ' + task.id + ': ' + permanentWarning);
            failed(task, 'history', new ReadFailure('pagination-invalid'), started);
          }
          entry.historyComplete = !next;
        }
      }
      if ((!entry.fullText || entry.fullText.complete === false) && due(task, 'text')) {
        const started = Date.now();
        try {
          entry.fullText = await proposalText(entry.detail, fetcher, documents, entry.fullText?.progress); clear(task, 'text');
          if (entry.fullText.reading?.ocrPages.length) checkpoint.ocr = [...new Set([...(checkpoint.ocr || []), task.id])];
          if (entry.fullText.unverified && entry.fullText.complete !== false) failed(task, 'text', new ReadFailure('ocr-unverified'), started);
        }
        catch (error) { failed(task, 'text', error, started); }
      }
      const detail = entry.detail, fullText = entry.fullText;
      const title = (text(detail.siglaTipo) + ' ' + text(String(detail.numero ?? '')) + (detail.ano ? '/' + text(String(detail.ano)) : '')).trim();
      const presentation = detail.dataApresentacao || detail.dataHora;
      const common = {
        subjectId: task.id, title: title || 'Proposição ' + task.id,
        url: 'https://www.camara.leg.br/propostas-legislativas/' + task.id,
        summary: text(detail.ementaDetalhada || detail.ementa), body: fullText?.body || '',
        ...(fullText?.evidence ? { evidence: fullText.evidence } : {}),
        rawPayload: { list: { id: task.id }, detail, textReading: fullText?.reading },
        ...(fullText?.warnings?.length ? { coverageWarnings: fullText.warnings } : {}), ...sourceDateFields(presentation),
      };
      if (eventIsAfterBaseline(presentation, input)) events.push({ ...common, sourceEventId: 'proposal:' + task.id, kind: 'proposal' });
      const movements = new Map<string, any>();
      for (const movement of entry.history) {
        const sequence = movement?.sequencia ?? movement?.id;
        if (sequence === undefined || sequence === null || !String(sequence).trim()) {
          if (!find(task, 'history')) failed(task, 'history', new ReadFailure('movement-id-missing'), Date.now());
          continue;
        }
        movements.set(String(sequence), movement);
      }
      for (const [sequence, movement] of movements) {
        const date = movement.dataHora || movement.dataTramitacao || movement.data;
        if (eventIsAfterBaseline(date, input)) events.push({ ...common, sourceEventId: 'movement:' + sequence, kind: 'movement',
          summary: text(movement.descricaoTramitacao || movement.despacho || movement.descricao || common.summary),
          ...sourceDateFields(date), rawPayload: { proposal: detail, movement, textReading: fullText?.reading } });
      }
    }
    if (hasRetry(task) || next && !find(task, 'history') || entry.fullText?.complete === false) {
      remember(key, entry);
      const progress = entry.fullText?.progress;
      return { id: task.id, start: task.start, end: task.end,
        ...(progress ? { textProgress: createHash('sha256').update(JSON.stringify([progress.hash, progress.remaining, progress.attempts, progress.rejected])).digest('hex') } : {}),
        ...(next ? { movementNextUrl: next, movementVisitedPageHashes: visited || [] } : {}) };
    }
    resources?.delete(key);
    return undefined;
  };

  const retryBatch = checkpoint.retry.filter(taskDue).slice(0, MAX_RETRIES_PER_RUN);
  checkpoint.retry = checkpoint.retry.filter(task => !retryBatch.includes(task));
  for (const item of await mapLimit(retryBatch, 4, processProposal)) if (item) checkpoint.retry.push(item);
  const finishWindow = () => {
    if (checkpoint.window && !checkpoint.window.queue.length && checkpoint.window.nextUrl === null) {
      checkpoint.completedThrough = checkpoint.window.through || collectionWindowEnd(input);
      checkpoint.window = undefined; checkpoint.listingComplete = true;
    }
  };
  finishWindow();
  if (!checkpoint.window && !checkpoint.listingComplete) {
    const through = collectionWindowEnd(input), start = dateOnly(collectionStart(input, checkpoint.completedThrough));
    const end = dateOnly(new Date(through));
    const url = new URL(CAMARA_API + '/proposicoes');
    url.search = new URLSearchParams({ dataInicio: start, dataFim: end, itens: '100', ordem: 'DESC', ordenarPor: 'id' }).toString();
    checkpoint.window = { start, end, through, nextUrl: url.href, queue: [], visitedPageHashes: [] };
  }
  const window = checkpoint.window;
  if (window) {
    const catalog = { id: 'catalog', start: window.start, end: window.end };
    if (!window.queue.length && window.nextUrl && due(catalog, 'listing')) {
      const pageUrl = safeApiPageUrl(window.nextUrl, '/api/v2/proposicoes');
      if (!pageUrl) return { status: 'error', events: [], error: 'URL de retomada da Câmara inválida.' };
      const started = Date.now();
      const listing = await readPages(new URL(pageUrl), fetcher, MAX_LIST_PAGES_PER_RUN, window.visitedPageHashes);
      window.nextUrl = listing.nextUrl || null;
      window.visitedPageHashes = listing.visitedPageHashes;
      if (listing.failure) {
        failed(catalog, 'listing', listing.failure, started);
        if (!find(catalog, 'listing')?.retryable) window.nextUrl = null;
      } else {
        clear(catalog, 'listing');
        const permanentWarning = listing.warnings.find(w => !/limite desta execução/.test(w));
        if (permanentWarning) { warnings.push(permanentWarning); failed(catalog, 'listing', new ReadFailure('pagination-invalid'), started); }
      }
      for (const item of listing.items) {
        const id = String(item?.id ?? '');
        if (validId(id)) { if (!window.queue.includes(id)) window.queue.push(id); enumerated.add(id); }
        else failed(catalog, 'listing', new ReadFailure('proposal-id-invalid'), started);
      }
    }
    const retryIds = new Set(checkpoint.retry.map(item => item.id));
    window.queue = window.queue.filter(id => !retryIds.has(id));
    const batch = window.queue.splice(0, Math.max(0, MAX_PROPOSALS_PER_RUN - retryBatch.length)).map(id => ({ id, start: window.start, end: window.end }));
    for (const item of await mapLimit(batch, 4, processProposal)) if (item) checkpoint.retry.push(item);
    finishWindow();
  }
  checkpoint.retry = [...new Map(checkpoint.retry.map(item => [[item.id, item.start, item.end].join(':'), item])).values()];
  checkpoint.enumerated = [...enumerated];
  const pending = checkpoint.retry.length + (checkpoint.window?.queue.length || 0) + (checkpoint.window?.nextUrl ? 1 : 0);
  const unavailable = new Set(failures.filter(f => !f.retryable).map(f => f.id)).size;
  warnings.push(...failures.map(failureWarning));
  if (checkpoint.retry.length) warnings.push('Uma ou mais proposições ficaram pendentes para nova tentativa.');
  if (checkpoint.window?.queue.length) warnings.push('Há proposições aguardando o próximo lote da Câmara.');
  if (checkpoint.window?.nextUrl) warnings.push('Há páginas da Câmara aguardando retomada.');
  if (checkpoint.ocr?.length) warnings.push('Há texto reconhecido por OCR em ' + checkpoint.ocr.length + ' proposição(ões). Transcrição automática sujeita a erros; confira a proveniência nos resultados e a publicação oficial.');
  const partial = failures.length > 0 || pending > 0 || !!checkpoint.ocr?.length;
  const future = failures.filter(f => f.retryable && f.nextAt).map(f => Date.parse(f.nextAt!) - clock).filter(n => n > 0);
  const runnable = checkpoint.retry.some(taskDue) || !!checkpoint.window?.queue.length ||
    !!checkpoint.window?.nextUrl && due({ id: 'catalog', start: checkpoint.window.start, end: checkpoint.window.end }, 'listing');
  const unreadable = partial && !pending && !enumerated.size;
  return {
    status: unreadable ? 'error' : partial ? 'partial' : 'ok', events,
    sourceCheckpoint: pending ? JSON.stringify(checkpoint) : '',
    ...(!pending && !partial ? { nextCursor: checkpoint.completedThrough || collectionWindowEnd(input) } : {}),
    ...(partial ? { warning: [...new Set(warnings)].slice(0, 12).join(' ') } : {}),
    ...(unreadable ? { error: 'A listagem da Câmara não pôde ser validada; consulte o motivo da falha.' } : {}),
    ...(!runnable && future.length ? { retryAfterMs: Math.min(...future) } : {}),
    readProgress: { enumerated: enumerated.size, pending, unavailable },
  };
}
