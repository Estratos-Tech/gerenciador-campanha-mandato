import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { collectionWindowEnd } from './legislative-monitor-recovery';
import { mapLimit, normalizeMatchText, type MonitorEvent, type MonitorSource, type MonitorSourceResponse } from './legislative-monitor-core';
import { boundedSourceFetch, decodeSourceCheckpoint, encodeSourceCheckpoint, finishSourceRecovery, openSourceRecovery, readSourceBytes, type SourceRecovery, type SourceRecoveryTask } from './legislative-monitor-recovery';

type Input = Parameters<MonitorSource['collect']>[0];
type Capture = { url: string; bytes: Buffer; contentType: string };
type Card = { id: string; key: string; url: string; title: string; summary: string; date: string };
type Session = Map<string, string>;
type PageMetadata = { keys: string[]; callbackState: string; pageIndex: number; pageCount: number };
type Lane = 'today' | 'history';
type PaTaskSeed = { card: Card; listingEvidence: NonNullable<MonitorEvent['evidence']>; period: { start: string; end: string }; lane: Lane };
type PaRecovery = SourceRecovery & {
  today?: { day: string; page: number; seen: string[]; complete: boolean };
  nextLane?: Lane;
  historyCompletedThrough?: string;
};
const ORIGIN = 'https://www.alepa.pa.gov.br';
const LIST = `${ORIGIN}/Legislativo/Proposicoes`;
const CALLBACK = `${ORIGIN}/Legislativo/CallbackPanelProposicoes`;
const GRID = `${ORIGIN}/Legislativo/CardViewProposicoes`;
const clean = (value: string) => value.replace(/\s+/g, ' ').trim().normalize('NFC');
const hash = (value: Buffer) => createHash('sha256').update(value).digest('hex');
const saoPaulo = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const plusDays = (day: string, offset: number) => new Date(Date.parse(`${day}T12:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

function localDay(value: string): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw Error('Relógio ou checkpoint PA inválido.');
  return saoPaulo.format(time);
}

function queryPeriod(start: string, end: string) {
  return { start: `${start}T03:00:00.000Z`, end: `${end}T03:00:00.000Z` };
}

function validRecoveryTask(task: SourceRecoveryTask): boolean {
  try {
    const seed = task.seed as unknown as PaTaskSeed, card = seed.card;
    const url = new URL(card.url), type = normalizeMatchText(url.searchParams.get('tipo') || '').replaceAll(' ', '-');
    return task.id === `proposal:${card.key}` && (seed.lane === 'today' || seed.lane === 'history') &&
      url.protocol === 'https:' && url.origin === ORIGIN && !url.username && !url.password && !url.hash && url.pathname === '/Legislativo/DetalhesProposicao' &&
      [...url.searchParams.keys()].every(key => ['IdProposicao', 'tipo', 'situacao', 'decisao', 'veto'].includes(key)) &&
      url.searchParams.get('IdProposicao') === card.id && /^[1-9]\d{0,17}$/.test(card.id) &&
      card.key === `${type}:${card.id}` && typeof card.title === 'string' && !!card.title &&
      typeof card.summary === 'string' && typeof card.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(card.date) &&
      new Date(`${card.date}T00:00:00.000Z`).toISOString().slice(0, 10) === card.date &&
      !!seed.period && /^\d{4}-\d{2}-\d{2}$/.test(seed.period.start) && /^\d{4}-\d{2}-\d{2}$/.test(seed.period.end) &&
      !!seed.listingEvidence && typeof seed.listingEvidence === 'object';
  } catch { return false; }
}
function officialDay(value: string): string {
  const m = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : '';
  if (!iso || !Number.isFinite(Date.parse(`${iso}T00:00:00Z`)) || new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso) throw Error('Data oficial PA inválida.');
  return iso;
}
async function read(url: string, fetcher: typeof fetch, init: RequestInit = {}, maxBytes = 3_000_000, session?: Session): Promise<Capture> {
  const target = new URL(url), headers = new Headers(init.headers);
  const ownHost = target.origin === ORIGIN && target.pathname.startsWith('/Legislativo/');
  if (session && ownHost && session.size) headers.set('Cookie', [...session].map(([name, value]) => `${name}=${value}`).join('; '));
  const response = await fetcher(url, { ...init, headers, redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  if (session && ownHost && typeof response.headers.getSetCookie === 'function') {
    for (const cookie of response.headers.getSetCookie()) {
      const [pair, ...attributes] = cookie.split(';'), equals = pair.indexOf('=');
      if (equals < 1) continue;
      const name = pair.slice(0, equals).trim(), value = pair.slice(equals + 1).trim();
      const invalidValue = [...value].some(character => character.charCodeAt(0) <= 0x20 || character.charCodeAt(0) === 0x7f || character === ';');
      if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name) || invalidValue) continue;
      const attrs = new Map(attributes.map(attribute => {
        const index = attribute.indexOf('=');
        return index < 0 ? [attribute.trim().toLowerCase(), ''] : [attribute.slice(0, index).trim().toLowerCase(), attribute.slice(index + 1).trim()];
      }));
      const domain = attrs.get('domain')?.toLowerCase().replace(/^\./, '');
      if (domain && domain !== target.hostname && domain !== 'alepa.pa.gov.br') continue;
      if (attrs.has('path') && !target.pathname.startsWith(attrs.get('path')!)) continue;
      if (attrs.get('max-age') === '0' || attrs.has('expires') && Date.parse(attrs.get('expires')!) < Date.now()) session.delete(name);
      else session.set(name, value);
    }
  }
  if (Number(response.headers.get('content-length')) > maxBytes) throw Error('Resposta PA acima do limite.');
  const bytes = await readSourceBytes(response, maxBytes);
  return { url, bytes, contentType: response.headers.get('content-type') || '' };
}
function decode(capture: Capture): string {
  return new TextDecoder(/charset=["']?([^\s;"']+)/i.exec(capture.contentType)?.[1] || 'utf-8', { fatal: true }).decode(capture.bytes);
}
function metadata(capture: Capture, now: string): NonNullable<MonitorEvent['evidence']> {
  return { sourceUrl: capture.url, contentSha256: hash(capture.bytes), capturedAt: now, contentType: capture.contentType };
}
function callbackParts(capture: Capture) {
  const response = decode(capture);
  const marker = '/*DXHTML*/';
  const index = response.indexOf(marker);
  // Accept only the observed transport envelope. Never evaluate JavaScript or callback state.
  const envelope = index < 0 ? '' : response.slice(0, index).trim();
  const initial = /^\/\*DX\*\/\(\{\s*'id'\s*:\s*\d+\s*,\s*'result'\s*:\s*'<%html%>'\s*\}\)$/.test(envelope);
  const grid = /^\/\*DX\*\/\(\{\s*'id'\s*:\s*\d+\s*,\s*'result'\s*:\s*\{\s*'stateObject'\s*:\s*\{\s*'keys'\s*:\s*\[(?:\s*'[1-9]\d{0,17}'\s*,?)*\]\s*,\s*'callbackState'\s*:\s*'[A-Za-z0-9+=/]{1,50000}'\s*,\s*'selection'\s*:\s*''\s*\}\s*,\s*'html'\s*:\s*'<%html%>'\s*\}\s*\}\)$/.test(envelope);
  if (!initial && !grid) throw Error('Envelope público PA não reconhecido.');
  return { envelope, markup: response.slice(index + marker.length), grid };
}
function cardsFrom(capture: Capture, start: string, end: string): Card[] {
  const $ = load(callbackParts(capture).markup);
  $('script,style,noscript,template,form,input').remove();
  const cards = new Map<string, Card>();
  $('.card-proposicao').each((_, node) => {
    const onClick = $(node).attr('onclick') || '';
    const action = onClick.match(/^\s*onCardClick\(\s*(['"])([^'"\r\n]+)\1\s*\)\s*;?\s*$/);
    if (!action) throw Error('Identidade da ficha PA não reconhecida.');
    const url = new URL(action[2], ORIGIN);
    const id = url.searchParams.get('IdProposicao') || '';
    if (url.origin !== ORIGIN || url.username || url.password || url.pathname !== '/Legislativo/DetalhesProposicao' || !/^[1-9]\d{0,17}$/.test(id)) throw Error('Identificador PA fora do contrato público.');
    const caption = clean($(node).find('span').first().text());
    const fields = caption.match(/^(.+\d+\/\d{4})\s*,\s*DE\s+(\d{2}\/\d{2}\/\d{4})$/i);
    const summary = clean($(node).find('p').first().text());
    if (!fields || !summary) throw Error('Ficha PA sem título, data ou ementa confiável.');
    const date = officialDay(fields[2]);
    if (date < start || date > end) throw Error('Datas retornadas não respeitam a janela PA solicitada.');
    const title = clean(fields[1]);
    const type = normalizeMatchText(clean(url.searchParams.get('tipo') || ''));
    const typeInTitle = normalizeMatchText(title.match(/^(.+?)\s+N[º°O.]?\s+\d/iu)?.[1] || '');
    const parameters = [...url.searchParams.keys()];
    const validParameters = new Set(['IdProposicao', 'tipo', 'situacao', 'decisao', 'veto']);
    if (!/^[a-z]+(?: [a-z]+)*$/.test(type) || type !== typeInTitle || url.hash ||
        new Set(parameters).size !== parameters.length || parameters.some(name => !validParameters.has(name)) ||
        ['situacao', 'decisao', 'veto'].some(name => url.searchParams.has(name) && !/^-?\d{1,4}$/.test(url.searchParams.get(name)!))) {
      throw Error('Tipo de proposição ou endereço público PA divergente.');
    }
    // The portal can assign the same numeric ID in separate proposition categories.
    const key = type.replaceAll(' ', '-') + ':' + id;
    const card = { id, key, url: url.href, title, summary, date };
    const previous = cards.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(card)) throw Error('Identificador PA repetido com dados contraditórios.');
    cards.set(key, card);
  });
  if (!cards.size && !/n[ãa]o foi encontrada nenhuma proposi[çc][ãa]o/i.test(clean($('body').text()))) throw Error('Resposta PA sem fichas nem confirmação de vazio.');
  return [...cards.values()];
}

function pageMetadata(capture: Capture, cards: Card[], expectedIndex: number): PageMetadata {
  const parts = callbackParts(capture);
  if (parts.grid !== (expectedIndex > 0)) throw Error('Envelope de paginação PA divergente.');
  const $ = load(parts.markup);
  const scripts = $('script').toArray().map(node => $(node).text()).filter(script => parts.grid
    ? /ASPx\.GetControlCollection\(\)\.Get\('cardViewProposicoes'\)/.test(script) && /\.SetProperties\(\{/.test(script)
    : /ASPx\.createControl\([^,]+,\s*'cardViewProposicoes'/.test(script));
  if (scripts.length !== 1) throw Error('Metadados da grade não confirmados.');
  const script = scripts[0];
  const state = (parts.grid ? parts.envelope : script).match(/'stateObject'\s*:\s*\{\s*'keys'\s*:\s*(\[(?:\s*'[1-9]\d{0,17}'\s*,?)*\])\s*,\s*'callbackState'\s*:\s*'([A-Za-z0-9+=/]{1,50000})'/);
  const index = script.match(/'pageIndex'\s*:\s*(\d+)/), count = script.match(/'pageCount'\s*:\s*(\d+)/);
  if (!state || !index || !count) throw Error('Metadados da grade incompletos.');
  const keys: string[] = JSON.parse(state[1].replaceAll("'", '"'));
  const pageIndex = Number(index[1]), pageCount = Number(count[1]);
  if (JSON.stringify(keys) !== JSON.stringify(cards.map(card => card.id)) || pageIndex !== expectedIndex || !Number.isSafeInteger(pageCount) || pageCount <= pageIndex || pageCount > 100_000) throw Error('Metadados da grade divergentes.');
  return { keys, callbackState: state[2], pageIndex, pageCount };
}

function pageForm(metadata: PageMetadata, page: number): URLSearchParams {
  const keys = JSON.stringify(metadata.keys), command = `8|GOTOPAGE${String(page).length}|${page}`;
  return new URLSearchParams({ DXCallbackName: 'cardViewProposicoes',
    __DXCallbackArgument: `c0:KV|${keys.length};${keys};CT|2;{};GB|${command.length};${command};`,
    cardViewProposicoes: JSON.stringify({ keys: metadata.keys, callbackState: metadata.callbackState, selection: '', toolbar: '{}' }).replaceAll('"', '&quot;'),
    DXMVCEditorsValues: '{}' });
}

async function document(capture: Capture, id: string, fetcher: typeof fetch, now: string, warnings: Set<string>) {
  const $ = load(decode(capture));
  let url: URL | undefined;
  $('a[href]').each((_, a) => {
    const candidate = new URL($(a).attr('href')!, ORIGIN);
    if (candidate.origin === 'https://downloads.alepa.pa.gov.br' && !candidate.username && !candidate.password && !candidate.search && !candidate.hash && ['/projeto/', '/mocao/'].some(folder => candidate.pathname.toLowerCase() === folder + id + '.pdf')) url = candidate;
  });
  if (!url) { warnings.add('Artefato PDF original PA ausente ou fora da rota oficial comprovada.'); return { body: '', retry: false }; }
  try {
    const raw = await read(url.href, fetcher, { headers: { Accept: 'application/pdf' } }, 15_000_000);
    const evidence = metadata(raw, now);
    if (raw.bytes.subarray(0, 5).toString('ascii') !== '%PDF-') throw Error('Resposta não é PDF.');
    evidence.rawContentBase64 = raw.bytes.toString('base64');
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: new Uint8Array(raw.bytes) });
    let body: string;
    try { body = (await parser.getText()).pages.map(page => page.text).join('\n').trim(); }
    finally { await parser.destroy(); }
    if (body.replace(/[^\p{L}]/gu, '').length < 20) { warnings.add('PDF PA sem texto extraível suficiente; OCR não executado.'); return { body: '', evidence, retry: true }; }
    if (body.length > 2_000_000) warnings.add('Texto PDF PA excede 2 MB; trecho além do limite fica pendente para revisão.');
    return { body: body.slice(0, 2_000_000), evidence, retry: body.length > 2_000_000 };
  } catch { warnings.add('Artefato PDF PA indisponível ou ilegível; corpo não confirmado e mantido para retry.'); return { body: '', retry: true }; }
}

/** Public read-only callbacks; session and per-page state are fresh and live only during this call. */
export async function collectPaSource(input: Input, fetcher: typeof fetch = fetch, limits: { maxItems?: number; maxPages?: number } = {}): Promise<MonitorSourceResponse> {
  const warnings = new Set(['Paginação PA conservadora e limitada por coleta; nenhuma cobertura integral é presumida.',
    'Movimentações e atualização de matérias antigas fora da janela não têm descoberta comprovada; não foram gerados eventos de movimento.',
    'Data diária da ficha preservada sem inferir hora oficial.']);
  const limit = Math.min(100, Math.max(1, Math.floor(limits.maxItems ?? 30)));
  const maxPages = Math.min(5, Math.max(1, Math.floor(limits.maxPages ?? 3)));
  let recovery: PaRecovery;
  let today: string;
  try {
    const sourceCheckpoint = input.state?.sourceCheckpoint;
    const state = sourceCheckpoint ? { ...input.state, sourceCheckpoint: decodeSourceCheckpoint(sourceCheckpoint) } : input.state;
    recovery = openSourceRecovery('pa', { ...input, state }) as PaRecovery;
    today = localDay(collectionWindowEnd(input));
  } catch (error) { return { status: 'error', events: [], error: error instanceof Error ? error.message : 'Checkpoint PA inválido.' }; }
  if (!recovery.pending.every(validRecoveryTask)) return { status: 'error', events: [], error: 'Tarefa pendente PA fora do contrato; checkpoint anterior preservado.' };
  if (!recovery.today || recovery.today.day !== today) recovery.today = { day: today, page: 0, seen: [], complete: false };
  if (!['today', 'history'].includes(recovery.nextLane || 'today')) recovery.nextLane = 'today';

  const fetchBounded = boundedSourceFetch(fetcher, 450, 120_000);
  const pendingIds = new Set(recovery.pending.map(task => task.id));
  const enqueue = (card: Card, listingEvidence: NonNullable<MonitorEvent['evidence']>, period: { start: string; end: string }, lane: Lane) => {
    const seen = lane === 'today' ? recovery.today!.seen : recovery.seen;
    if (seen.includes(card.key)) return;
    const taskId = `proposal:${card.key}`;
    if (pendingIds.has(taskId)) { seen.push(card.key); return; }
    if (recovery.pending.length >= 50_000) { warnings.add('Fila PA atingiu o limite seguro; a página atual permanece para retomada.'); throw new Error('PA_QUEUE_FULL'); }
    seen.push(card.key);
    const seed: PaTaskSeed = { card, listingEvidence, period, lane };
    recovery.pending.push({ id: taskId, seed, progress: { stage: 'detail' } });
    pendingIds.add(taskId);
  };

  const scanLane = async (lane: Lane, period: { start: string; end: string }, initialPage: number): Promise<{ readable: boolean; complete: boolean; nextPage: number }> => {
    const session: Session = new Map();
    let readable = false;
    let capture: Capture;
    let cards: Card[];
    let page = 0;
    let newPages = 0;
    let initialPageCount: number | undefined;
    let nextPage = initialPage;
    const addPage = (items: Card[], pageCapture: Capture) => {
      for (const card of items) {
        if (card.date >= period.end) { warnings.add('O portal PA incluiu data no limite superior; registro encaminhado à faixa diária correspondente.'); continue; }
        if (lane === 'today' ? card.date !== today : card.date >= today) continue;
        enqueue(card, metadata(pageCapture, input.now), period, lane);
      }
    };
    try {
      await read(LIST, fetchBounded, {}, 3_000_000, session);
      const body = new URLSearchParams({ DXCallbackName: 'cbpProposicoes', __DXCallbackArgument: 'c0:[object Object]',
        'model[Numero]': '', 'model[Ano]': '', 'model[IdAutor]': '', 'model[Texto]': '',
        'model[DataInicio]': queryPeriod(period.start, period.end).start, 'model[DataFim]': queryPeriod(period.start, period.end).end });
      capture = await read(CALLBACK, fetchBounded, { method: 'POST', headers: { Accept: 'text/plain,text/html,*/*', 'Content-Type': 'application/x-www-form-urlencoded', Referer: LIST }, body: body.toString() }, 3_000_000, session);
      cards = cardsFrom(capture, period.start, plusDays(period.end, 1));
      readable = true;
      addPage(cards, capture);
    } catch (error) {
      warnings.add(`Consulta ${lane === 'today' ? 'diária' : 'histórica'} PA interrompida; cursor e pendências preservados: ${error instanceof Error ? error.message : 'falha de acesso'}.`);
      return { readable, complete: false, nextPage: initialPage };
    }
    if (!cards.length) {
      warnings.add('Consulta PA concluída sem fichas na página atual.');
      return { readable, complete: true, nextPage: 0 };
    }
    while (true) {
      let current: PageMetadata;
      try { current = pageMetadata(capture, cards, page); }
      catch { warnings.add('Metadados da grade PA indisponíveis ou divergentes; página mantida para retomada.'); return { readable, complete: false, nextPage: Math.min(nextPage, page) }; }
      if (initialPageCount === undefined) initialPageCount = current.pageCount;
      if (current.pageCount !== initialPageCount) { warnings.add('Total de páginas PA mudou durante a enumeração; página mantida para retomada.'); return { readable, complete: false, nextPage: Math.min(nextPage, page) }; }
      if (page >= initialPage) { newPages += 1; nextPage = page + 1; }
      if (current.pageCount === page + 1) return { readable, complete: true, nextPage: 0 };
      if (page >= initialPage && newPages >= maxPages) {
        warnings.add(`Limite de ${maxPages} páginas PA por faixa atingido; a próxima página foi salva.`);
        return { readable, complete: false, nextPage: page + 1 };
      }
      if (!session.size) { warnings.add('Sessão pública efêmera ausente; página PA mantida para retomada.'); return { readable, complete: false, nextPage }; }
      let next: Capture;
      try { next = await read(GRID, fetchBounded, { method: 'POST', headers: { Accept: 'text/plain,text/html,*/*', 'Content-Type': 'application/x-www-form-urlencoded', Referer: LIST }, body: pageForm(current, page + 1).toString() }, 3_000_000, session); }
      catch { warnings.add('Paginação PA interrompida; página e fichas confirmadas foram preservadas.'); return { readable, complete: false, nextPage: page + 1 }; }
      let nextCards: Card[];
      try { nextCards = cardsFrom(next, period.start, plusDays(period.end, 1)); }
      catch { warnings.add('Identidade ou data da próxima página PA não foi validada; cursor mantido.'); return { readable, complete: false, nextPage: page + 1 }; }
      try {
        const nextMetadata = pageMetadata(next, nextCards, page + 1);
        if (nextMetadata.pageCount !== initialPageCount) throw Error('Número de páginas alterado.');
      } catch { warnings.add('Metadados da próxima página PA divergentes; cursor mantido.'); return { readable, complete: false, nextPage: page + 1 }; }
      if (JSON.stringify(nextCards.map(card => card.key)) === JSON.stringify(cards.map(card => card.key))) {
        warnings.add('Página PA repetiu fichas já vistas; cursor mantido para nova tentativa.');
        return { readable, complete: false, nextPage: page + 1 };
      }
      try { addPage(nextCards, next); }
      catch (error) {
        if (error instanceof Error && error.message === 'PA_QUEUE_FULL') return { readable, complete: false, nextPage: page + 1 };
        warnings.add('Identidade PA contraditória entre páginas; cursor mantido.'); return { readable, complete: false, nextPage: page + 1 };
      }
      capture = next; cards = nextCards; page += 1;
    }
  };

  const todayPeriod = { start: today, end: plusDays(today, 1) };
  const todayCursor = recovery.today.complete ? 0 : recovery.today.page;
  recovery.today.complete = false;
  const todayResult = await scanLane('today', todayPeriod, todayCursor);
  recovery.today.page = todayResult.complete ? 0 : todayResult.nextPage;
  recovery.today.complete = todayResult.complete;

  let historyResult: { readable: boolean; complete: boolean; nextPage: number } | undefined;
  if (recovery.historyCompletedThrough !== today) {
    const historyPeriod = { start: plusDays(recovery.from, -1), end: recovery.through };
    historyResult = await scanLane('history', historyPeriod, recovery.page);
    recovery.page = historyResult.complete ? 0 : historyResult.nextPage;
    recovery.listingComplete = historyResult.complete;
    if (historyResult.complete) recovery.historyCompletedThrough = recovery.through;
  } else {
    recovery.listingComplete = true;
  }

  const available = recovery.pending;
  const ordered: SourceRecoveryTask[] = [];
  let lane: Lane = recovery.nextLane === 'history' ? 'history' : 'today';
  const wanted = Math.min(limit, available.length);
  while (ordered.length < wanted) {
    let index = available.findIndex(task => (task.seed as PaTaskSeed).lane === lane);
    if (index < 0) { lane = lane === 'today' ? 'history' : 'today'; index = available.findIndex(task => (task.seed as PaTaskSeed).lane === lane); }
    if (index < 0) break;
    ordered.push(available.splice(index, 1)[0]);
    lane = lane === 'today' ? 'history' : 'today';
  }
  recovery.nextLane = lane;
  if (recovery.pending.length > 0 && ordered.length >= limit) warnings.add('Limite de itens PA por coleta atingido; fichas restantes seguem na fila fair de retomada.');

  const outcomes = await mapLimit(ordered, 4, async task => {
    const seed = task.seed as PaTaskSeed;
    const { card, listingEvidence } = seed;
    try {
      const detail = await read(card.url, fetchBounded, { headers: { Accept: 'text/html' } });
      const $ = load(decode(detail));
      if (clean($('h3.sub-title').first().text()).toUpperCase() !== card.title.toUpperCase()) throw Error('Identidade da ficha PA divergente.');
      const original = await document(detail, card.id, fetchBounded, input.now, warnings);
      const event: MonitorEvent = { sourceEventId: `proposal:${card.key}`, subjectId: card.key, kind: 'proposal', title: card.title,
        url: card.url, occurredOn: card.date, summary: card.summary, body: original.body, evidence: original.evidence || metadata(detail, input.now),
        rawPayload: { listing: card, lane: seed.lane, window: seed.period, listingEvidence, detailEvidence: metadata(detail, input.now) } };
      return { taskId: task.id, event, retry: original.retry };
    } catch {
      warnings.add(`Detalhe PA indisponível ou com identidade divergente; ${card.key} segue na fila de retry.`);
      return { taskId: task.id, retry: true };
    }
  });
  const failed = new Set(outcomes.filter(outcome => outcome.retry).map(outcome => outcome.taskId));
  recovery.pending.push(...ordered.filter(task => failed.has(task.id)));
  const events = outcomes.flatMap(outcome => outcome.event ? [outcome.event] : []);
  const wasReadable = todayResult.readable || historyResult?.readable || available.length > 0;
  if (!wasReadable) {
    if (!input.state?.sourceCheckpoint && !input.state?.lastSuccessAt && !input.state?.baselineAt) return { status: 'error', events: [], error: 'Fontes públicas PA indisponíveis.' };
    warnings.add('Listagens PA indisponíveis neste ciclo; checkpoint anterior foi preservado.');
  }
  let sourceCheckpoint: string;
  try { sourceCheckpoint = encodeSourceCheckpoint(finishSourceRecovery(recovery, true)); }
  catch { return { status: 'error', events: [], error: 'Checkpoint PA excedeu o limite seguro; checkpoint anterior preservado.' }; }
  const coverageWarnings = [...warnings];
  return { status: 'partial', events: events.map(event => ({ ...event, coverageWarnings })),
    sourceCheckpoint, warning: coverageWarnings.join(' ') };
}

export const paMonitorSource: MonitorSource = { id: 'pa', collect: collectPaSource };
