import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { collectionWindowEnd } from './legislative-monitor-recovery';
import { mapLimit, type MonitorEvent, type MonitorSourceResponse, type MonitorSourceState } from './legislative-monitor-core';

type FetchLike = typeof fetch;
type CollectionInput = { state?: MonitorSourceState; cursor?: string; now: string; queryFromDay?: string; queryThroughDay?: string };
type PageResult = { items: any[]; warnings: string[]; error?: string; retryableFailure?: boolean; nextUrl?: string; visitedPageHashes: string[] };
type RetryProposal = { id: string; start: string; end: string; movementNextUrl?: string; movementVisitedPageHashes?: string[] };
type ListingWindow = { start: string; end: string; nextUrl: string | null; queue: string[]; visitedPageHashes: string[] };
type CamaraCheckpoint = { version: 1; window?: ListingWindow; retry: RetryProposal[]; completedThrough?: string };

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

async function readResponse(url: string | URL, fetcher: FetchLike, accept = 'application/json') {
  const response = await fetcher(url, {
    headers: { Accept: accept },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);

  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
    try { await response.body?.cancel(); } catch { /* The response can already be closed. */ }
    throw new Error('Resposta excede o limite da coleta.');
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
      if (byteLength > MAX_RESPONSE_BYTES) {
        oversized = true;
        try { await reader.cancel(); } catch { /* Preserve the size-limit failure. */ }
        break;
      }
      chunks.push(Buffer.from(result.value));
    }
  } catch (error) {
    try { await reader.cancel(error); } catch { /* Preserve the read failure. */ }
    throw error;
  }
  if (oversized) throw new Error('Resposta excede o limite da coleta.');
  return { response, bytes: Buffer.concat(chunks, byteLength) };
}
async function readJson(url: string | URL, fetcher: FetchLike): Promise<any> {
  const { bytes } = await readResponse(url, fetcher);
  return JSON.parse(bytes.toString('utf8'));
}

async function extractText(bytes: Buffer, contentType: string): Promise<string> {
  if (/pdf/i.test(contentType) || bytes.subarray(0, 5).toString('ascii') === '%PDF-') {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: new Uint8Array(bytes) });
    try {
      return (await parser.getText()).pages.map(page => page.text).join('\n').trim();
    } finally {
      await parser.destroy();
    }
  }
  return load(bytes.toString('utf8'))('body').text().replace(/\s+/g, ' ').trim();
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
        nextUrl: nextUrl as string | null,
        queue: [...new Set(window.queue as string[])],
        visitedPageHashes: [...new Set(window.visitedPageHashes as string[])],
      };
    }
    for (const item of value.retry) {
      if (!item || !validId(item.id) || !isCivilDay(item.start) || !isCivilDay(item.end) || item.start > item.end) throw new Error();
      const retry: RetryProposal = { id: item.id, start: item.start, end: item.end };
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
      const retryableFailure = /HTTP 429/.test(String(error));
      if (!readable) return { items, warnings, error: 'A primeira página da fonte não respondeu.', retryableFailure, nextUrl, visitedPageHashes: [...visited] };
      warnings.push('Uma página da fonte ficou indisponível; registros já lidos foram preservados.');
      break;
    }
    if (!Array.isArray(payload?.dados)) {
      visited.delete(currentHash);
      nextUrl = safeCurrentUrl;
      if (!readable) return { items, warnings, error: 'Formato inesperado na primeira página da fonte.', nextUrl, visitedPageHashes: [...visited] };
      warnings.push('Uma página retornou formato inesperado; registros já lidos foram preservados.');
      break;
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

async function proposalText(detail: any, fetcher: FetchLike): Promise<{ body: string; evidence?: MonitorEvent['evidence']; warning?: string; retryable?: boolean }> {
  const inline = text(detail.texto || detail.textoIntegral || detail.texto_integral || detail.inteiroTeor);
  if (inline) return { body: inline };
  const rawUrl = text(detail.urlInteiroTeor || detail.url_inteiro_teor || detail.urlTexto);
  if (!rawUrl) return { body: '', warning: 'Inteiro teor indisponível no detalhe da proposição.' };
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' || !(url.hostname === 'dadosabertos.camara.leg.br' || url.hostname.endsWith('.camara.leg.br'))) {
      return { body: '', warning: 'URL de inteiro teor fora do domínio oficial esperado.' };
    }
    const { response, bytes } = await readResponse(url, fetcher, 'application/pdf,text/html;q=0.9,*/*;q=0.8');
    const body = await extractText(bytes, response.headers.get('content-type') || '');
    if (!body) return { body: '', warning: 'Inteiro teor sem texto extraível.', retryable: true };
    return {
      body,
      evidence: {
        sourceUrl: url.href,
        capturedAt: new Date().toISOString(),
        contentSha256: createHash('sha256').update(bytes).digest('hex'),
        rawContentBase64: bytes.toString('base64'),
        contentType: response.headers.get('content-type') || 'application/octet-stream',
      },
    };
  } catch {
    return { body: '', warning: 'Falha ao obter ou extrair o inteiro teor oficial.', retryable: true };
  }
}

export async function collectCamaraSource(input: CollectionInput, fetcher: FetchLike = fetch): Promise<MonitorSourceResponse> {
  const decoded = decodeCheckpoint(input.state?.sourceCheckpoint);
  if (decoded.invalid) return { status: 'error', events: [], error: 'Checkpoint da Câmara inválido; a retomada foi interrompida.' };
  const checkpoint = decoded.value;
  const hadCheckpoint = !!input.state?.sourceCheckpoint;
  const warnings: string[] = [];
  const events: MonitorEvent[] = [];

  const processProposal = async (retry: RetryProposal): Promise<{ events: MonitorEvent[]; warnings: string[]; retry?: RetryProposal }> => {
    const proposalEvents: MonitorEvent[] = [];
    const proposalWarnings: string[] = [];
    let shouldRetry = false;
    let movementNextUrl = retry.movementNextUrl;
    let movementVisitedPageHashes = retry.movementVisitedPageHashes;
    const id = retry.id;

    try {
      const detailPayload = await readJson(CAMARA_API + '/proposicoes/' + encodeURIComponent(id), fetcher);
      const detail = detailPayload?.dados;
      if (!detail || String(detail.id) !== id) throw new Error('Proposição divergente.');

      const fullText = await proposalText(detail, fetcher);
      const fullTextAvailableInline = !!text(detail.texto || detail.textoIntegral || detail.texto_integral || detail.inteiroTeor);
      const fullTextUrl = text(detail.urlInteiroTeor || detail.url_inteiro_teor || detail.urlTexto);
      if (fullText.retryable && fullTextUrl) shouldRetry = true;
      const year = detail.ano;
      const title = (text(detail.siglaTipo) + ' ' + text(String(detail.numero ?? '')) + (year ? '/' + text(String(year)) : '')).trim();
      const url = 'https://www.camara.leg.br/propostas-legislativas/' + encodeURIComponent(id);
      const presentation = detail.dataApresentacao || detail.dataHora;
      const common = {
        subjectId: id,
        title: title || 'Proposição ' + id,
        url,
        summary: text(detail.ementaDetalhada || detail.ementa),
        body: fullText.body,
        ...(fullText.evidence ? { evidence: fullText.evidence } : {}),
        rawPayload: { list: { id }, detail },
        ...sourceDateFields(presentation),
      };

      if (eventIsAfterBaseline(presentation, input)) {
        proposalEvents.push({ ...common, sourceEventId: 'proposal:' + id, kind: 'proposal' });
      }
      if (fullText.warning) proposalWarnings.push('Inteiro teor da proposição ' + id + ': ' + fullText.warning);
      if (fullTextAvailableInline) shouldRetry = false;

      const movementUrl = new URL(CAMARA_API + '/proposicoes/' + encodeURIComponent(id) + '/tramitacoes');
      movementUrl.search = new URLSearchParams({ dataInicio: retry.start, dataFim: retry.end }).toString();
      const movementFirstUrl = retry.movementNextUrl ? new URL(retry.movementNextUrl) : movementUrl;
      const movementPages = await readPages(
        movementFirstUrl,
        fetcher,
        MAX_MOVEMENT_PAGES,
        retry.movementVisitedPageHashes || [],
      );
      movementNextUrl = undefined;
      movementVisitedPageHashes = undefined;
      if (movementPages.error) proposalWarnings.push('Tramitações indisponíveis para a proposição ' + id + '.');
      for (const warning of movementPages.warnings) proposalWarnings.push('Proposição ' + id + ': ' + warning);
      if (movementPages.error || movementPages.nextUrl) {
        shouldRetry = true;
        movementNextUrl = movementPages.nextUrl || movementFirstUrl.href;
        movementVisitedPageHashes = movementPages.visitedPageHashes.slice(-MAX_MOVEMENT_TRACKED_PAGES);
      }

      const movements = new Map<string, any>();
      for (const movement of movementPages.items) {
        const sequence = movement?.sequencia ?? movement?.id;
        if (sequence === undefined || sequence === null || String(sequence).trim() === '') {
          proposalWarnings.push('Tramitação sem identificador para a proposição ' + id + '.');
          continue;
        }
        movements.set(String(sequence), movement);
      }
      for (const [sequence, movement] of movements) {
        const movementDate = movement.dataHora || movement.dataTramitacao || movement.data;
        if (!eventIsAfterBaseline(movementDate, input)) continue;
        proposalEvents.push({
          ...common,
          sourceEventId: 'movement:' + sequence,
          kind: 'movement',
          summary: text(movement.descricaoTramitacao || movement.despacho || movement.descricao || common.summary),
          ...sourceDateFields(movementDate),
          rawPayload: { proposal: detail, movement },
        });
      }
    } catch {
      proposalWarnings.push('Detalhe indisponível para a proposição ' + id + '.');
      shouldRetry = true;
    }

    return {
      events: proposalEvents,
      warnings: proposalWarnings,
      ...(shouldRetry ? {
        retry: {
          id,
          start: retry.start,
          end: retry.end,
          ...(movementNextUrl ? { movementNextUrl, movementVisitedPageHashes: movementVisitedPageHashes || [] } : {}),
        },
      } : {}),
    };
  };

  const retryBatch = checkpoint.retry.slice(0, MAX_RETRIES_PER_RUN);
  let retryQueue = checkpoint.retry.slice(retryBatch.length);
  const retryResults = await mapLimit(retryBatch, 8, processProposal);
  for (const result of retryResults) {
    events.push(...result.events);
    warnings.push(...result.warnings);
    if (result.retry) retryQueue.push(result.retry);
  }
  checkpoint.retry = retryQueue;

  if (checkpoint.window && checkpoint.window.queue.length === 0 && checkpoint.window.nextUrl === null) {
    checkpoint.completedThrough = collectionWindowEnd(input);
    checkpoint.window = undefined;
  }
  if (!checkpoint.window) {
    const start = dateOnly(collectionStart(input, checkpoint.completedThrough));
    const end = dateOnly(new Date(collectionWindowEnd(input)));
    const listUrl = new URL(CAMARA_API + '/proposicoes');
    listUrl.search = new URLSearchParams({
      dataInicio: start,
      dataFim: end,
      itens: '100',
      ordem: 'DESC',
      ordenarPor: 'id',
    }).toString();
    checkpoint.window = { start, end, nextUrl: listUrl.href, queue: [], visitedPageHashes: [] };
  }

  const window = checkpoint.window;
  if (window.queue.length === 0 && window.nextUrl) {
    const pageUrl = safeApiPageUrl(window.nextUrl, '/api/v2/proposicoes');
    if (!pageUrl) return { status: 'error', events: [], error: 'URL de retomada da Câmara inválida.' };
    const listing = await readPages(new URL(pageUrl), fetcher, MAX_LIST_PAGES_PER_RUN, window.visitedPageHashes);
    warnings.push(...listing.warnings);
    if (listing.error) {
      if (!hadCheckpoint && !listing.retryableFailure) return { status: 'error', events: [], error: 'Consulta de proposições da Câmara indisponível.' };
      window.nextUrl = listing.nextUrl || pageUrl;
      window.visitedPageHashes = listing.visitedPageHashes;
      warnings.push(listing.error);
      return {
        status: 'partial',
        events,
        sourceCheckpoint: JSON.stringify(checkpoint),
        warning: [...new Set(warnings)].slice(0, 8).join(' '),
      };
    }
    const ids = new Set<string>();
    for (const item of listing.items) {
      if (item?.id === undefined || item?.id === null) continue;
      const id = String(item.id);
      if (validId(id)) ids.add(id);
      else warnings.push('A listagem retornou identificador inválido de proposição.');
    }
    window.queue.push(...[...ids].filter(id => !window.queue.includes(id)));
    window.nextUrl = listing.nextUrl || null;
    window.visitedPageHashes = listing.visitedPageHashes;
  }

  const knownRetryIds = new Set(checkpoint.retry.map(item => item.id));
  window.queue = window.queue.filter(id => !knownRetryIds.has(id));
  const budget = Math.max(0, MAX_PROPOSALS_PER_RUN - retryBatch.length);
  const batch = window.queue.splice(0, budget).map(id => ({ id, start: window.start, end: window.end }));
  const proposalResults = await mapLimit(batch, 8, processProposal);
  for (const result of proposalResults) {
    events.push(...result.events);
    warnings.push(...result.warnings);
    if (result.retry && !checkpoint.retry.some(item => item.id === result.retry?.id && item.start === result.retry?.start && item.end === result.retry?.end)) {
      checkpoint.retry.push(result.retry);
    }
  }

  checkpoint.retry = [...new Map(checkpoint.retry.map(item => [item.id + ':' + item.start + ':' + item.end, item])).values()];
  if (window.queue.length === 0 && window.nextUrl === null) {
    checkpoint.completedThrough = collectionWindowEnd(input);
    checkpoint.window = undefined;
  }
  if (checkpoint.retry.length) warnings.push('Uma ou mais proposições ficaram pendentes para nova tentativa.');
  if (checkpoint.window?.queue.length) warnings.push('Há proposições aguardando o próximo lote da Câmara.');
  if (checkpoint.window?.nextUrl) warnings.push('Há páginas da Câmara aguardando retomada.');

  const partial = warnings.length > 0 || checkpoint.retry.length > 0 || !!checkpoint.window;
  return {
    status: partial ? 'partial' : 'ok',
    events,
    ...(partial ? { sourceCheckpoint: JSON.stringify(checkpoint) } : { nextCursor: collectionWindowEnd(input), sourceCheckpoint: '' }),
    ...(partial ? { warning: [...new Set(warnings)].slice(0, 8).join(' ') || 'A coleta da Câmara continuará na próxima execução.' } : {}),
  };
}
