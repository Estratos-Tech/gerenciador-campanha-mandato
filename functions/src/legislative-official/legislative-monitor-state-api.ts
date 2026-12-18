import { createHash } from "node:crypto";
import { load } from "cheerio";
import {
  mapLimit,
  type MonitorEvent,
  type MonitorSourceResponse,
  type MonitorSourceState,
} from "./legislative-monitor-core";
import {
  boundedSourceFetch,
  finishSourceRecovery,
  collectionWindowEnd,
  openSourceRecovery,
  readSourceBytes,
  type SourceRecovery,
  type SourceRecoveryTask,
} from "./legislative-monitor-recovery";

type CollectionInput = {
  state?: MonitorSourceState;
  cursor?: string;
  now: string;
  queryThroughDay?: string;
};

type SourceResponse = MonitorSourceResponse;

type FetchLike = typeof fetch;
type Options = { pageSize?: number; maxRequests?: number };
type PageResult = {
  items: any[];
  total: number;
  pageSize: number;
  pageNumber: number;
  totalPages?: number;
};

const ALES_FAMILY = {
  ES: {
    id: "ales-es",
    label: "ALES",
    origin: "https://www3.al.es.gov.br",
    documentHosts: ["www3.al.es.gov.br", "al.es.gov.br", "www.al.es.gov.br"],
  },
  BA: {
    id: "alba",
    label: "ALBA",
    origin: "https://albalegis.nopapercloud.com.br",
    documentHosts: ["albalegis.nopapercloud.com.br"],
  },
  SE: {
    id: "alese",
    label: "ALESE",
    origin: "https://aleselegis.al.se.leg.br",
    documentHosts: ["aleselegis.al.se.leg.br"],
  },
  GO: {
    id: "alego",
    label: "ALEGO",
    origin: "https://alegodigital.al.go.leg.br",
    documentHosts: ["alegodigital.al.go.leg.br"],
  },
} satisfies Record<string, { id: string; label: string; origin: string; documentHosts: string[] }>;
type AlesHouse = (typeof ALES_FAMILY)[keyof typeof ALES_FAMILY];
const ALMG_ORIGIN = "https://dadosabertos.almg.gov.br";
const CLDF_ORIGIN = "https://ple.cl.df.gov.br";
const CLDF_API = `${CLDF_ORIGIN}/pleservico/api/public`;
const MAX_BYTES = 15_000_000;
const MAX_RECOVERY_TASKS = 50_000;
const MAX_RECOVERY_CHECKPOINT_BYTES = 45_000_000;
const PAGE_SIZES = { ales: 100, almg: 20, cldf: 20 };
type ListingCursor = Pick<
  SourceRecovery,
  "from" | "through" | "page" | "expectedTotal" | "expectedPages" | "listingComplete" | "seen"
> & { pageCapacity?: number; scanHashes?: string[] };
type ApiRecovery = SourceRecovery & {
  pageCapacity?: number;
  recentWindow?: ListingCursor;
  deferredWindows?: ListingCursor[];
  lastRecentDay?: string;
  movementWatch?: AlmgMovementWatch[];
  movementWatchCursor?: number;
  movementWatchTruncated?: boolean;
};
type AlmgMovementWatch = {
  id: string;
  row: Record<string, unknown>;
  movementIds: string[];
  baselineReady: boolean;
};
type TaskResult = { events: MonitorEvent[]; warnings: string[]; retry: boolean; movementHistoryAvailable?: boolean };
type PageReader = (cursor: ListingCursor, pageIndex: number) => Promise<PageResult>;

const valueText = (value: unknown): string =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim()
    : typeof value === "number" && Number.isFinite(value)
      ? String(value)
      : "";
const joinText = (...values: unknown[]): string => values.map(valueText).filter(Boolean).join("\n");
const hash = (value: Uint8Array | string): string =>
  createHash("sha256").update(value).digest("hex");

function eventDate(value: unknown): Pick<MonitorEvent, "occurredAt" | "occurredOn"> {
  if (typeof value !== "string" || !value.trim()) return {};
  const raw = value.trim();
  const local = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (/^\d{4}-\d\d-\d\d$/.test(raw)) return { occurredOn: raw };
  if (local && !local[4]) return { occurredOn: `${local[3]}-${local[2]}-${local[1]}` };
  const normalized = local
    ? `${local[3]}-${local[2]}-${local[1]}T${local[4] || "00"}:${local[5] || "00"}:${local[6] || "00"}-03:00`
    : /^\d{4}-\d\d-\d\d \d\d:\d\d(?::\d\d)?$/.test(raw)
      ? `${raw.replace(" ", "T")}-03:00`
      : raw;
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? { occurredAt: new Date(timestamp).toISOString() } : {};
}

async function fetchBytes(
  url: string | URL,
  fetcher: FetchLike,
  accept: string,
  method = "GET",
  body?: unknown,
): Promise<{ bytes: Buffer; contentType: string }> {
  const response = await fetcher(url, {
    method,
    headers: {
      Accept: accept,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = await readSourceBytes(response, MAX_BYTES);
  if (bytes.byteLength > MAX_BYTES) throw new Error("Resposta acima do limite da coleta.");
  return { bytes, contentType: response.headers.get("content-type") || "application/octet-stream" };
}

async function json(
  url: string | URL,
  fetcher: FetchLike,
  method = "GET",
  body?: unknown,
): Promise<any> {
  const { bytes } = await fetchBytes(url, fetcher, "application/json", method, body);
  return JSON.parse(bytes.toString("utf8"));
}

async function optionalJson(
  url: string | URL,
  fetcher: FetchLike,
): Promise<{ status: number; data?: any; error?: string }> {
  try {
    const response = await fetcher(url, {
      headers: { Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return { status: response.status };
    const bytes = await readSourceBytes(response, MAX_BYTES);
    if (bytes.byteLength > MAX_BYTES)
      return { status: response.status, error: "Resposta acima do limite da coleta." };
    return { status: response.status, data: JSON.parse(bytes.toString("utf8")) };
  } catch (error) {
    return { status: 0, error: error instanceof Error ? error.message : "Falha de rede." };
  }
}

async function extractText(bytes: Buffer, contentType: string): Promise<string> {
  if (/pdf/i.test(contentType) || bytes.subarray(0, 5).toString("ascii") === "%PDF-") {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: new Uint8Array(bytes) });
    try {
      return (await parser.getText()).pages
        .map((page) => page.text)
        .join("\n")
        .trim();
    } finally {
      await parser.destroy();
    }
  }
  const html = bytes.toString("utf8");
  if (/html/i.test(contentType) || /<html|<body|<p[ >]/i.test(html)) {
    const document = load(html);
    document("script,style,noscript").remove();
    return document("body").text().replace(/\s+/g, " ").trim();
  }
  return html.trim();
}

function pageSize(value: unknown, fallback: number): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500)
    throw new Error("Tamanho de página fora do limite aceito.");
  return parsed;
}

function warningText(warnings: string[]): string {
  return [...new Set(warnings.filter(Boolean))].join(" ");
}

function localDate(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function shiftDay(value: string, offset: number): string {
  return new Date(Date.parse(`${value}T12:00:00Z`) + offset * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

function validDay(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

function validListingCursor(value: any): value is ListingCursor {
  return (
    value &&
    validDay(value.from) &&
    validDay(value.through) &&
    value.from <= value.through &&
    Number.isSafeInteger(value.page) &&
    value.page >= 0 &&
    typeof value.listingComplete === "boolean" &&
    Array.isArray(value.seen) &&
    value.seen.every((id: unknown) => typeof id === "string" && id.length <= 200) &&
    (value.expectedTotal === undefined ||
      (Number.isSafeInteger(value.expectedTotal) && value.expectedTotal >= 0)) &&
    (value.expectedPages === undefined ||
      (Number.isSafeInteger(value.expectedPages) && value.expectedPages >= 1)) &&
    (value.pageCapacity === undefined ||
      (Number.isSafeInteger(value.pageCapacity) &&
        value.pageCapacity >= 1 &&
        value.pageCapacity <= 500)) &&
    (value.scanHashes === undefined ||
      (Array.isArray(value.scanHashes) &&
        value.scanHashes.length <= 50_000 &&
        value.scanHashes.every(
          (hash: unknown) => typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash),
        )))
  );
}

function openApiRecovery(source: string, input: CollectionInput): ApiRecovery {
  const checkpoint = input.state?.sourceCheckpoint || input.state?.cursor || input.cursor;
  const state = checkpoint ? { ...input.state, sourceCheckpoint: checkpoint } : input.state;
  const recovery = openSourceRecovery(source, { state, now: input.now, queryThroughDay: input.queryThroughDay }) as ApiRecovery;
  if (!validListingCursor(recovery))
    throw new Error("Checkpoint de paginação inválido; progresso anterior preservado.");
  if (!checkpoint && !input.state?.lastSuccessAt && !input.state?.baselineAt) {
    const today = localDate(new Date(collectionWindowEnd(input)));
    recovery.from = shiftDay(today, -1);
    recovery.through = today;
  }
  if (!Number.isSafeInteger(recovery.expectedTotal)) delete recovery.pageCapacity;
  if (recovery.recentWindow !== undefined && !validListingCursor(recovery.recentWindow)) {
    throw new Error("Checkpoint da janela recente inválido; progresso anterior preservado.");
  }
  if (recovery.lastRecentDay !== undefined && !validDay(recovery.lastRecentDay)) {
    throw new Error("Checkpoint do último dia recente inválido; progresso anterior preservado.");
  }
  if (
    recovery.deferredWindows !== undefined &&
    (!Array.isArray(recovery.deferredWindows) ||
      recovery.deferredWindows.length > 50_000 ||
      !recovery.deferredWindows.every(validListingCursor))
  ) {
    throw new Error("Checkpoint das janelas recentes inválido; progresso anterior preservado.");
  }
  if (recovery.movementWatch !== undefined && (!Array.isArray(recovery.movementWatch) || recovery.movementWatch.length > 1_000 || !recovery.movementWatch.every(item => item && typeof item.id === "string" && item.id.length <= 200 && item.row && typeof item.row === "object" && Array.isArray(item.movementIds) && item.movementIds.length <= 500 && item.movementIds.every(id => typeof id === "string" && id.length <= 200) && typeof item.baselineReady === "boolean" && (() => { const key = almgKey(item.row); return key && item.id === `${key.type}-${key.number}-${key.year}`; })()))) {
    throw new Error("Checkpoint da revisão rotativa de tramitações inválido; progresso anterior preservado.");
  }
  if (recovery.movementWatchCursor !== undefined && (!Number.isSafeInteger(recovery.movementWatchCursor) || recovery.movementWatchCursor < 0)) {
    throw new Error("Cursor da revisão rotativa de tramitações inválido; progresso anterior preservado.");
  }
  if (recovery.movementWatchTruncated !== undefined && typeof recovery.movementWatchTruncated !== "boolean") {
    throw new Error("Indicador do limite da revisão rotativa inválido; progresso anterior preservado.");
  }
  return recovery;
}

function enqueueRows(
  recovery: ApiRecovery,
  cursor: ListingCursor,
  rows: any[],
  identify: (row: any) => boolean,
  warnings: string[],
  source: string,
): boolean {
  const pending = new Map(recovery.pending.map((task) => [task.id, task]));
  const additions: SourceRecoveryTask[] = [];
  const additionIds = new Set<string>();
  const watchAdditions: AlmgMovementWatch[] = [];
  const movementWatch = recovery.movementWatch || [];
  for (const row of rows) {
    if (!identify(row)) {
      warnings.push(
        `${source} retornou proposição sem identidade oficial; registro retido como lacuna de cobertura.`,
      );
      continue;
    }
    if (source === "ALMG") {
      const key = almgKey(row);
      const watchId = key ? `${key.type}-${key.number}-${key.year}` : "";
      if (watchId && !movementWatch.some(item => item.id === watchId) && !watchAdditions.some(item => item.id === watchId)) {
        watchAdditions.push({ id: watchId, row: { siglaTipoProjeto: key!.type, numero: key!.number, ano: key!.year, dataPublicacao: row.dataPublicacao, ementa: row.ementa }, movementIds: [], baselineReady: false });
      }
    }
    const id = `row:${hash(JSON.stringify(row))}`;
    if (cursor.seen.includes(id) || pending.has(id) || additionIds.has(id)) continue;
    additionIds.add(id);
    additions.push({ id, seed: { row }, progress: {} });
  }
  if (!additions.length && !watchAdditions.length) return true;
  const nextPending = [...pending.values(), ...additions];
  const nextSeen = [...cursor.seen, ...additions.map((task) => task.id)];
  const nextMovementWatch = [...movementWatch];
  let movementWatchTruncated = recovery.movementWatchTruncated;
  for (const item of watchAdditions) {
    const candidateWatch = [...nextMovementWatch, item];
    if (candidateWatch.length > 1_000 || Buffer.byteLength(JSON.stringify(candidateWatch), "utf8") > 8_000_000) movementWatchTruncated = true;
    else nextMovementWatch.push(item);
  }
  const candidate =
    cursor === recovery
      ? { ...recovery, pending: nextPending, seen: nextSeen, ...(nextMovementWatch.length ? { movementWatch: nextMovementWatch } : {}), ...(movementWatchTruncated ? { movementWatchTruncated } : {}) }
      : cursor === recovery.recentWindow
        ? { ...recovery, pending: nextPending, recentWindow: { ...cursor, seen: nextSeen }, ...(nextMovementWatch.length ? { movementWatch: nextMovementWatch } : {}), ...(movementWatchTruncated ? { movementWatchTruncated } : {}) }
        : {
            ...recovery,
            pending: nextPending,
            deferredWindows: (recovery.deferredWindows || []).map((window) =>
              window === cursor ? { ...cursor, seen: nextSeen } : window,
            ),
            ...(nextMovementWatch.length ? { movementWatch: nextMovementWatch } : {}),
            ...(movementWatchTruncated ? { movementWatchTruncated } : {}),
          };
  if (
    nextPending.length > MAX_RECOVERY_TASKS ||
    Buffer.byteLength(JSON.stringify(candidate), "utf8") > MAX_RECOVERY_CHECKPOINT_BYTES
  ) {
    return false;
  }
  recovery.pending = nextPending;
  if (nextMovementWatch.length) recovery.movementWatch = nextMovementWatch;
  if (movementWatchTruncated) recovery.movementWatchTruncated = true;
  cursor.seen = nextSeen;
  return true;
}

async function processPending(
  recovery: ApiRecovery,
  warnings: string[],
  process: (task: SourceRecoveryTask) => Promise<TaskResult>,
): Promise<MonitorEvent[]> {
  const pending = new Map(recovery.pending.map((task) => [task.id, task]));
  const recentIds = new Set(recovery.recentWindow?.seen || []);
  const recent = [...pending.values()].filter((task) => recentIds.has(task.id)).slice(0, 50);
  const selected = new Set(recent.map((task) => task.id));
  const batch = [
    ...recent,
    ...[...pending.values()].filter((task) => !selected.has(task.id)).slice(0, 100 - recent.length),
  ];
  for (const task of batch) pending.delete(task.id);
  const results = await mapLimit(batch, 4, async (task) => {
    try {
      return { task, result: await process(task) };
    } catch {
      return {
        task,
        result: {
          events: [],
          warnings: ["Falha ao processar registro oficial; tarefa preservada para retomada."],
          retry: true,
        } as TaskResult,
      };
    }
  });
  const events: MonitorEvent[] = [];
  const processedWatchIds = new Set<string>();
  for (const { task, result } of results) {
    events.push(...result.events);
    warnings.push(...result.warnings);
    if (result.retry) pending.set(task.id, task);
    const key = almgKey(task.seed.row);
    const watchId = key ? `${key.type}-${key.number}-${key.year}` : "";
    if (watchId) {
      processedWatchIds.add(watchId);
      const watch = recovery.movementWatch?.find(item => item.id === watchId);
      const movementIds = result.events.filter(event => event.kind === "movement").map(event => event.sourceEventId);
      if (watch && result.movementHistoryAvailable) {
        if (movementIds.length > 500) {
          recovery.movementWatch = recovery.movementWatch?.filter(item => item.id !== watchId);
          recovery.movementWatchTruncated = true;
          warnings.push(`ALMG ${watchId}: histórico excede 500 identidades e foi removido da revisão rotativa.`);
        } else {
          watch.movementIds = [...new Set(movementIds)];
          watch.baselineReady = true;
        }
      }
    }
  }

  const movementWatch = recovery.movementWatch || [];
  const watchBatchSize = Math.min(25, movementWatch.length);
  const watchCursor = movementWatch.length ? (recovery.movementWatchCursor || 0) % movementWatch.length : 0;
  const watchBatch = Array.from({ length: watchBatchSize }, (_, index) => movementWatch[(watchCursor + index) % movementWatch.length]).filter(item => !processedWatchIds.has(item.id));
  if (movementWatch.length) recovery.movementWatchCursor = (watchCursor + watchBatchSize) % movementWatch.length;
  const emitted = new Set(events.map(event => `${event.subjectId}\n${event.sourceEventId}`));
  const watchResults = await mapLimit(watchBatch, 4, async watch => {
    const task: SourceRecoveryTask = { id: `watch:${watch.id}`, seed: { row: watch.row, watchOnly: true }, progress: {} };
    try {
      return { watch, result: await process(task) };
    } catch {
      return { watch, result: { events: [], warnings: ["Falha ao revisar histórico de tramitação; a identidade permanece na fila rotativa."], retry: true } as TaskResult };
    }
  });
  for (const { watch, result } of watchResults) {
    warnings.push(...result.warnings);
    if (!result.movementHistoryAvailable) {
      warnings.push(`ALMG ${watch.id}: histórico não confirmado nesta revisão; baseline preservado.`);
      continue;
    }
    const movementEvents = result.events.filter(event => event.kind === "movement");
    if (movementEvents.length > 500) {
      recovery.movementWatch = recovery.movementWatch?.filter(item => item.id !== watch.id);
      recovery.movementWatchTruncated = true;
      warnings.push(`ALMG ${watch.id}: histórico excede 500 identidades e foi removido da revisão rotativa.`);
      continue;
    }
    const currentIds = movementEvents.map(event => event.sourceEventId);
    if (!watch.baselineReady) {
      watch.movementIds = [...new Set(currentIds)];
      watch.baselineReady = true;
      continue;
    }
    const known = new Set(watch.movementIds);
    for (const event of movementEvents) {
      const identity = `${event.subjectId}\n${event.sourceEventId}`;
      if (known.has(event.sourceEventId) || emitted.has(identity)) continue;
      events.push(event);
      emitted.add(identity);
    }
    const updatedIds = [...new Set([...watch.movementIds, ...currentIds])];
    if (updatedIds.length > 500) {
      recovery.movementWatch = recovery.movementWatch?.filter(item => item.id !== watch.id);
      recovery.movementWatchTruncated = true;
      warnings.push(`ALMG ${watch.id}: baseline excedeu 500 identidades; revisão encerrada para preservar consistência.`);
    } else watch.movementIds = updatedIds;
  }
  if (recovery.movementWatchTruncated) warnings.push("ALMG: fila rotativa atingiu um limite de quantidade ou tamanho; parte do histórico permanece sem revisão.");
  recovery.pending = [...pending.values()];
  if (recovery.pending.length)
    warnings.push(
      `${recovery.pending.length} tarefa(s) de detalhe/documento permanecem na retomada; falhas alternam com trabalho novo.`,
    );
  return events;
}

function expectedPageCount(total: number, capacity: number, reported = 0): number {
  return Math.max(1, Math.ceil(total / capacity), reported);
}

function checkListingMetadata(
  cursor: ListingCursor,
  result: PageResult,
  pageIndex: number,
  source: string,
  warnings: string[],
): { pages: number; changed: boolean } {
  if (
    !Number.isSafeInteger(result.total) ||
    result.total < 0 ||
    !Number.isSafeInteger(result.pageSize) ||
    result.pageSize < 1 ||
    result.pageSize > 500
  ) {
    throw new Error(`${source}: metadados de total ou tamanho de página inválidos.`);
  }
  const calculatedPages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const reportedPages =
    Number.isSafeInteger(result.totalPages) && (result.totalPages as number) >= 0
      ? (result.totalPages as number)
      : 0;
  if (result.totalPages !== undefined && reportedPages !== result.totalPages)
    warnings.push(
      `${source}: total de páginas inválido; a paginação usa o total de itens e fica parcial.`,
    );
  if (reportedPages > 0 && reportedPages !== calculatedPages)
    warnings.push(
      `${source}: total de páginas não confere com total e tamanho informados; a consulta conserva ambos e usa o maior.`,
    );
  const pages = expectedPageCount(result.total, result.pageSize, reportedPages);
  const changed =
    cursor.expectedTotal !== undefined &&
    (cursor.expectedTotal !== result.total ||
      (cursor.pageCapacity !== undefined && cursor.pageCapacity !== result.pageSize) ||
      (cursor.expectedPages !== undefined && cursor.expectedPages !== pages));
  if (changed) {
    warnings.push(
      `${source}: total ou tamanho de página mudou durante a consulta; o checkpoint retém eventos e reinicia esta janela da página inicial.`,
    );
    if (pageIndex > 0) cursor.page = 0;
  }
  cursor.expectedTotal = result.total;
  cursor.expectedPages = pages;
  cursor.pageCapacity = result.pageSize;
  return { pages, changed: changed && pageIndex > 0 };
}

function freshListingCursor(from: string, through: string): ListingCursor {
  return { from, through, page: 0, listingComplete: false, seen: [] };
}

function prepareListingWindows(
  recovery: ApiRecovery,
  input: CollectionInput,
): { recent: ListingCursor; deferred: ListingCursor[]; historical: ListingCursor | undefined } {
  const today = localDate(new Date(collectionWindowEnd(input)));
  const yesterday = shiftDay(today, -1);
  const previousRecentDay = recovery.lastRecentDay || recovery.recentWindow?.through;
  recovery.deferredWindows ||= [];
  if (recovery.recentWindow && recovery.recentWindow.through !== today) {
    if (!recovery.recentWindow.listingComplete)
      recovery.deferredWindows.push(recovery.recentWindow);
    delete recovery.recentWindow;
  }
  if (previousRecentDay && previousRecentDay < today) {
    const catchupFrom = shiftDay(previousRecentDay, 1);
    const missingFrom = catchupFrom < recovery.from ? recovery.from : catchupFrom;
    if (
      missingFrom <= yesterday &&
      missingFrom > recovery.through &&
      !recovery.deferredWindows.some(
        (window) => window.from <= missingFrom && window.through >= yesterday,
      )
    ) {
      recovery.deferredWindows.push(freshListingCursor(missingFrom, yesterday));
    }
  }
  if (!recovery.recentWindow) recovery.recentWindow = freshListingCursor(today, today);
  else if (recovery.recentWindow.listingComplete) {
    recovery.recentWindow.page = 0;
    recovery.recentWindow.listingComplete = false;
  }
  recovery.lastRecentDay = today;

  if (recovery.from <= yesterday) {
    if (recovery.through > yesterday && recovery.page === 0 && recovery.expectedTotal === undefined)
      recovery.through = yesterday;
  } else {
    recovery.listingComplete = true;
    recovery.page = 0;
    delete recovery.expectedTotal;
    delete recovery.expectedPages;
    delete recovery.pageCapacity;
  }
  recovery.deferredWindows = recovery.deferredWindows.filter((window) => !window.listingComplete);
  return {
    recent: recovery.recentWindow,
    deferred: recovery.deferredWindows.slice().sort((a, b) => b.through.localeCompare(a.through)),
    historical:
      recovery.from <= recovery.through && !recovery.listingComplete ? recovery : undefined,
  };
}

async function listWindow(input: {
  source: string;
  recovery: ApiRecovery;
  cursor: ListingCursor;
  fetchPage: PageReader;
  identify: (row: any) => boolean;
  warnings: string[];
}): Promise<string | undefined> {
  const { source, recovery, cursor, fetchPage, identify, warnings } = input;
  if (cursor.page === 0) cursor.scanHashes = [];
  else if (!cursor.scanHashes) {
    cursor.page = 0;
    cursor.scanHashes = [];
  }
  let firstError: string | undefined;
  while (!cursor.listingComplete) {
    if (recovery.pending.length >= MAX_RECOVERY_TASKS) {
      warnings.push(
        `${source}: fila de ${recovery.pending.length} registros aguarda processamento; a próxima página permanece no checkpoint.`,
      );
      break;
    }
    const pageIndex = cursor.page;
    if (cursor.expectedPages !== undefined && pageIndex >= cursor.expectedPages) {
      cursor.listingComplete = true;
      break;
    }
    let result: PageResult;
    try {
      result = await fetchPage(cursor, pageIndex);
    } catch (error) {
      const message = error instanceof Error ? error.message : "falha de consulta";
      if (pageIndex === 0) firstError = message;
      warnings.push(
        `Paginação ${source} interrompida na página ${pageIndex + 1} (${message}); eventos e progresso anteriores foram retidos.`,
      );
      break;
    }
    let pagination: { pages: number; changed: boolean };
    try {
      pagination = checkListingMetadata(cursor, result, pageIndex, source, warnings);
    } catch (error) {
      const message = error instanceof Error ? error.message : "metadados inválidos";
      if (pageIndex === 0) firstError = message;
      warnings.push(`${source}: ${message} Eventos e checkpoint anterior permanecem preservados.`);
      break;
    }
    const requestedPageNumber = pageIndex + (source === "CLDF" ? 0 : 1);
    if (result.pageNumber !== requestedPageNumber) {
      warnings.push(
        `${source} informou página ${result.pageNumber} quando ${requestedPageNumber} foi solicitada; a posição não avançou.`,
      );
      break;
    }
    const pageHash = hash(JSON.stringify(result.items));
    if (result.items.length && cursor.scanHashes.includes(pageHash)) {
      warnings.push(
        `${source}: página repetida; posição permanece pendente e o total não comprova completude.`,
      );
      break;
    }
    if (!enqueueRows(recovery, cursor, result.items, identify, warnings, source)) {
      warnings.push(
        `${source}: limite seguro do checkpoint alcançado; esta página será relida sem descartar o progresso anterior.`,
      );
      break;
    }
    if (pagination.changed) break;
    const nextIndex = pageIndex + 1;
    const expectedByItems = result.total > pageIndex * result.pageSize;
    const beforeExpectedEnd = nextIndex < pagination.pages;
    if (!result.items.length && (expectedByItems || beforeExpectedEnd)) {
      warnings.push(
        `${source}: página ${pageIndex + 1} vazia antes do total informado; posição mantida para retomada.`,
      );
      break;
    }
    if (result.items.length < result.pageSize && beforeExpectedEnd && expectedByItems) {
      warnings.push(
        `${source}: página ${pageIndex + 1} incompleta antes do total informado; posição mantida para retomada.`,
      );
      break;
    }
    cursor.page = nextIndex;
    cursor.scanHashes.push(pageHash);
    if (cursor.page >= pagination.pages) cursor.listingComplete = true;
  }
  return firstError;
}

function cursorHasProgress(cursor: ListingCursor | undefined): boolean {
  return Boolean(
    cursor && (cursor.page > 0 || cursor.seen.length > 0 || cursor.expectedTotal !== undefined),
  );
}

function hasRecoveryProgress(recovery: ApiRecovery): boolean {
  return (
    recovery.pending.length > 0 ||
    cursorHasProgress(recovery) ||
    cursorHasProgress(recovery.recentWindow) ||
    (recovery.deferredWindows || []).some(cursorHasProgress)
  );
}

function alesRows(payload: any): { rows: any[]; total: number } {
  const rawTotal = payload?.total;
  const total =
    typeof rawTotal === "number" || (typeof rawTotal === "string" && rawTotal.trim())
      ? Number(rawTotal)
      : NaN;
  if (!Array.isArray(payload?.Data) || !Number.isSafeInteger(total) || total < 0)
    throw new Error("Formato de proposições ALES inesperado.");
  return { rows: payload.Data, total };
}

function alesMovementDate(movement: any): Pick<MonitorEvent, "occurredAt" | "occurredOn"> {
  const candidates = [
    movement.dataAssinatura,
    movement.dataAcaoSaida,
    movement.dataRecebimento,
    movement.data,
  ]
    .map(eventDate)
    .filter((date) => date.occurredAt || date.occurredOn);
  return (
    candidates
      .sort((a, b) =>
        String(a.occurredAt || a.occurredOn).localeCompare(String(b.occurredAt || b.occurredOn)),
      )
      .at(-1) || {}
  );
}

async function alesBody(
  house: AlesHouse,
  row: any,
  fetcher: FetchLike,
): Promise<{ body: string; evidence?: MonitorEvent["evidence"]; warning?: string }> {
  const inline = joinText(row.texto, row.textoIntegral, row.inteiroTeor);
  if (inline) return { body: inline };
  const rawFile = valueText(row.arquivo);
  if (!rawFile)
    return { body: "", warning: "A proposição não publicou texto integral nem arquivo." };
  let url: URL;
  try {
    url = new URL(rawFile, house.origin);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !house.documentHosts.includes(url.hostname) ||
      /https?:/i.test(url.pathname)
    )
      throw new Error();
  } catch {
    return { body: "", warning: "URL do arquivo inválida ou fora do domínio oficial aprovado." };
  }
  try {
    const { bytes, contentType } = await fetchBytes(
      url,
      fetcher,
      "application/pdf,text/html;q=0.9,text/plain;q=0.8,*/*;q=0.5",
    );
    const body = await extractText(bytes, contentType);
    if (!body) return { body: "", warning: "Arquivo oficial sem texto extraível." };
    return {
      body,
      evidence: {
        sourceUrl: url.href,
        contentSha256: hash(bytes),
        rawContentBase64: bytes.toString("base64"),
        contentType,
      },
    };
  } catch {
    return { body: "", warning: "Falha ao obter ou extrair o arquivo oficial." };
  }
}

function makeAlesEvents(
  row: any,
  queryUrl: string,
  now: string,
  fullText: string,
  evidence?: MonitorEvent["evidence"],
  warning?: string,
): MonitorEvent[] {
  const subjectId = valueText(row.id);
  if (!subjectId) return [];
  const title =
    [valueText(row.tipo || row.sigla), valueText(row.numero), valueText(row.ano)]
      .filter(Boolean)
      .join(" ") || `Proposição ${subjectId}`;
  const ementa = valueText(row.assunto || row.ementa);
  const proposalWarnings = warning ? [warning] : [];
  const events: MonitorEvent[] = [
    {
      sourceEventId: `proposal:${subjectId}`,
      subjectId,
      kind: "proposal",
      title,
      summary: ementa,
      body: joinText(ementa, fullText),
      url: valueText(row.urlPublica || row.url) || queryUrl,
      ...eventDate(row.data),
      rawPayload: row,
      evidence: { ...evidence, sourceUrl: evidence?.sourceUrl || queryUrl, capturedAt: now },
      ...(proposalWarnings.length ? { coverageWarnings: proposalWarnings } : {}),
    },
  ];
  const movements = Array.isArray(row.Tramitacoes) ? row.Tramitacoes : [];
  for (const movement of movements) {
    const movementId = valueText(movement.id);
    if (!movementId) continue;
    const description = joinText(
      movement.fase,
      movement.setor,
      movement.acao,
      movement.complemento,
    );
    events.push({
      sourceEventId: `movement:${movementId}`,
      subjectId,
      kind: "movement",
      title: `${title} — ${valueText(movement.fase) || "Movimentação"}`,
      summary: description,
      body: joinText(ementa, fullText, description),
      url: valueText(row.urlPublica || row.url) || queryUrl,
      ...alesMovementDate(movement),
      rawPayload: { proposition: row, movement },
      evidence: { ...evidence, sourceUrl: evidence?.sourceUrl || queryUrl, capturedAt: now },
      ...(proposalWarnings.length ? { coverageWarnings: proposalWarnings } : {}),
    });
  }
  return events;
}

async function collectAlesFamilySource(
  house: AlesHouse,
  input: CollectionInput,
  fetcher: FetchLike,
  options: Options,
): Promise<SourceResponse> {
  const recovery = openApiRecovery(house.id, input);
  fetcher = boundedSourceFetch(fetcher, options.maxRequests);
  const listingRequest = boundedSourceFetch(fetcher, 150);
  const size = pageSize(options.pageSize, PAGE_SIZES.ales);
  const warnings = [
    `O filtro ${house.label} por data cobre a data do protocolo; movimentos de proposições protocoladas antes do intervalo não são descobertos.`,
  ];
  const windows = prepareListingWindows(recovery, input);
  const fetchPage: PageReader = async (cursor, pageIndex) => {
    const url = new URL("/api/publico/proposicao/", house.origin);
    url.search = new URLSearchParams({
      dataInicio: cursor.from,
      dataFinal: cursor.through,
      pag: String(pageIndex + 1),
      qtd: String(size),
    }).toString();
    const result = alesRows(await json(url, listingRequest));
    return { items: result.rows, total: result.total, pageSize: size, pageNumber: pageIndex + 1 };
  };
  const failures = [
    await listWindow({
      source: house.label,
      recovery,
      cursor: windows.recent,
      fetchPage,
      identify: (row) => Boolean(valueText(row.id)),
      warnings,
    }),
  ];
  for (const cursor of windows.deferred) {
    failures.push(
      await listWindow({
        source: house.label,
        recovery,
        cursor,
        fetchPage,
        identify: (row) => Boolean(valueText(row.id)),
        warnings,
      }),
    );
  }
  if (windows.historical) {
    failures.push(
      await listWindow({
        source: house.label,
        recovery,
        cursor: windows.historical,
        fetchPage,
        identify: (row) => Boolean(valueText(row.id)),
        warnings,
      }),
    );
  }

  if (!windows.recent.listingComplete)
    warnings.push(
      `${house.label}: janela recente de ${windows.recent.from} ainda tem páginas pendentes.`,
    );
  if (recovery.deferredWindows?.length)
    warnings.push(
      `${house.label}: ${recovery.deferredWindows.length} janela(s) recente(s) anterior(es) aguardam retomada.`,
    );
  if (windows.historical && !windows.historical.listingComplete)
    warnings.push(
      `${house.label}: janela histórica ${recovery.from}–${recovery.through} continua em retomada.`,
    );
  const events = await processPending(recovery, warnings, async (task) => {
    const row = task.seed.row;
    const text = await alesBody(house, row, fetcher);
    const itemWarnings = text.warning
      ? [`${valueText(row.sigla)} ${valueText(row.numero)}/${valueText(row.ano)}: ${text.warning}`]
      : [];
    const detailUrl = new URL("/api/publico/proposicao/", house.origin);
    detailUrl.search = new URLSearchParams({
      proposicaoID: valueText(row.id),
      pag: "1",
      qtd: "1",
    }).toString();
    const inline = joinText(row.texto, row.textoIntegral, row.inteiroTeor);
    return {
      events: makeAlesEvents(
        row,
        detailUrl.href,
        input.now,
        text.body,
        text.evidence,
        text.warning,
      ),
      warnings: itemWarnings,
      retry: Boolean(!inline && valueText(row.arquivo) && text.warning),
    };
  });
  const hadProgress = hasRecoveryProgress(recovery);
  const firstFailure = failures.find(Boolean);
  if (firstFailure && !hadProgress && !events.length) {
    return {
      status: "error",
      events: [],
      error: `Lista oficial ${house.label} indisponível: ${firstFailure}.`,
    };
  }
  recovery.deferredWindows = (recovery.deferredWindows || []).filter(
    (window) => !window.listingComplete,
  );
  return {
    status: "partial",
    events,
    sourceCheckpoint: finishSourceRecovery(recovery, true),
    warning: warningText(warnings),
  };
}

export function collectAlesEsSource(
  input: CollectionInput,
  fetcher: FetchLike = fetch,
  options: Options = {},
) {
  return collectAlesFamilySource(ALES_FAMILY.ES, input, fetcher, options);
}

export function collectAlbaSource(
  input: CollectionInput,
  fetcher: FetchLike = fetch,
  options: Options = {},
) {
  return collectAlesFamilySource(ALES_FAMILY.BA, input, fetcher, options);
}

export function collectAleseSource(
  input: CollectionInput,
  fetcher: FetchLike = fetch,
  options: Options = {},
) {
  return collectAlesFamilySource(ALES_FAMILY.SE, input, fetcher, options);
}

export function collectAlegoSource(
  input: CollectionInput,
  fetcher: FetchLike = fetch,
  options: Options = {},
) {
  return collectAlesFamilySource(ALES_FAMILY.GO, input, fetcher, options);
}

function almgDate(date: string): string {
  return date.replaceAll("-", "");
}

function almgResult(payload: any): PageResult {
  const result = payload?.resultado;
  if (!result || result.erro || !Array.isArray(result.listaItem))
    throw new Error("Formato de pesquisa ALMG inesperado.");
  const rawTotal = result.noOcorrencias;
  const total =
    typeof rawTotal === "number" || (typeof rawTotal === "string" && rawTotal.trim())
      ? Number(rawTotal)
      : NaN;
  return {
    items: result.listaItem,
    total,
    pageSize: Number(result.tamanhoPagina),
    pageNumber: Number(result.numPagina),
  };
}

function almgKey(row: any): { type: string; number: string; year: string } | undefined {
  const type = valueText(row.siglaTipoProjeto || row.siglaTipoProposicao);
  const number = valueText(row.numero);
  const year = valueText(row.ano);
  return type && number && year ? { type, number, year } : undefined;
}

function almgMatterEvents(input: {
  row: any;
  detail: any;
  originalText?: any;
  bodyText: string;
  detailUrl: string;
  now: string;
  textWarning?: string;
}): MonitorEvent[] {
  const { row, detail, originalText, bodyText, detailUrl, now, textWarning } = input;
  const key = almgKey(detail || row);
  if (!key) return [];
  const subjectId = valueText(detail?.codigo) || `${key.type}-${key.number}-${key.year}`;
  const title = `${key.type} ${key.number}/${key.year}`;
  const ementa = valueText(detail?.ementa || row.ementa);
  const warnings = textWarning ? [textWarning] : [];
  const evidence = {
    sourceUrl: detailUrl,
    capturedAt: now,
    contentSha256: hash(JSON.stringify({ detail, originalText: originalText || null })),
  };
  const events: MonitorEvent[] = [
    {
      sourceEventId: `proposal:${subjectId}`,
      subjectId,
      kind: "proposal",
      title,
      summary: ementa,
      body: joinText(ementa, bodyText),
      url: detailUrl,
      ...eventDate(detail?.dataPublicacao || row.dataPublicacao),
      rawPayload: { row, detail, originalText: originalText || null },
      evidence,
      ...(warnings.length ? { coverageWarnings: warnings } : {}),
    },
  ];
  const history = Array.isArray(detail?.listaHistoricoTramitacoes)
    ? detail.listaHistoricoTramitacoes
    : [];
  for (let index = 0; index < history.length; index += 1) {
    const movement = history[index];
    const date = valueText(movement.data);
    const step = valueText(movement.passo) || String(index + 1);
    const description = joinText(movement.local, movement.historico);
    events.push({
      sourceEventId: `movement:${step}:${date || "undated"}`,
      subjectId,
      kind: "movement",
      title: `${title} — ${valueText(movement.local) || "Tramitação"}`,
      summary: description,
      body: joinText(ementa, bodyText, description),
      url: detailUrl,
      ...eventDate(date),
      rawPayload: { row, detail, movement, originalText: originalText || null },
      evidence,
      ...(warnings.length ? { coverageWarnings: warnings } : {}),
    });
  }
  return events;
}

export async function collectAlmgSource(
  input: CollectionInput,
  fetcher: FetchLike = fetch,
  options: Options = {},
): Promise<SourceResponse> {
  const recovery = openApiRecovery("almg-mg", input);
  fetcher = boundedSourceFetch(fetcher, options.maxRequests);
  const listingRequest = boundedSourceFetch(fetcher, 150);
  const size = pageSize(options.pageSize, PAGE_SIZES.almg);
  const warnings = [
    "O filtro ALMG ini/fim cobre data de publicação, não movimentos de proposições já publicadas.",
    "ALMG revisita até 25 proposições conhecidas por coleta; a fila limitada não comprova cobertura integral do catálogo histórico.",
  ];
  const windows = prepareListingWindows(recovery, input);
  const fetchPage: PageReader = async (cursor, pageIndex) => {
    const url = new URL("/api/v2/proposicoes/pesquisa/direcionada", ALMG_ORIGIN);
    url.search = new URLSearchParams({
      ini: almgDate(cursor.from),
      fim: almgDate(cursor.through),
      p: String(pageIndex + 1),
      tp: String(size),
      formato: "json",
    }).toString();
    return almgResult(await json(url, listingRequest));
  };
  const failures = [
    await listWindow({
      source: "ALMG",
      recovery,
      cursor: windows.recent,
      fetchPage,
      identify: (row) => Boolean(almgKey(row)),
      warnings,
    }),
  ];
  for (const cursor of windows.deferred) {
    failures.push(
      await listWindow({
        source: "ALMG",
        recovery,
        cursor,
        fetchPage,
        identify: (row) => Boolean(almgKey(row)),
        warnings,
      }),
    );
  }
  if (windows.historical) {
    failures.push(
      await listWindow({
        source: "ALMG",
        recovery,
        cursor: windows.historical,
        fetchPage,
        identify: (row) => Boolean(almgKey(row)),
        warnings,
      }),
    );
  }
  if (!windows.recent.listingComplete)
    warnings.push(`ALMG: janela recente de ${windows.recent.from} ainda tem páginas pendentes.`);
  if (recovery.deferredWindows?.length)
    warnings.push(
      `ALMG: ${recovery.deferredWindows.length} janela(s) recente(s) anterior(es) aguardam retomada.`,
    );
  if (windows.historical && !windows.historical.listingComplete)
    warnings.push(
      `ALMG: janela histórica ${recovery.from}–${recovery.through} continua em retomada.`,
    );

  const events = await processPending(recovery, warnings, async (task) => {
    const row = task.seed.row;
    const watchOnly = task.seed.watchOnly === true;
    const key = almgKey(row);
    if (!key)
      return {
        events: [],
        warnings: ["ALMG retém tarefa sem tipo, número ou ano identificável."],
        retry: true,
      };
    const detailUrl = new URL(
      `/api/v2/proposicoes/${encodeURIComponent(key.type)}/${encodeURIComponent(key.number)}/${encodeURIComponent(key.year)}`,
      ALMG_ORIGIN,
    );
    detailUrl.searchParams.set("formato", "json");
    const textUrl = new URL(`${detailUrl.pathname}/textos`, ALMG_ORIGIN);
    textUrl.searchParams.set("formato", "json");
    let detail: any;
    let originalText: any;
    let bodyText = "";
    let textWarning = "";
    let retry = false;
    let movementHistoryAvailable = false;
    try {
      const detailPayload = await json(detailUrl, fetcher);
      detail = detailPayload?.resultado?.listaItem?.[0];
      if (
        !detail ||
        !almgKey(detail) ||
        almgKey(detail)?.type !== key.type ||
        almgKey(detail)?.number !== key.number ||
        almgKey(detail)?.year !== key.year
      ) {
        throw new Error("Detalhe não corresponde à proposição consultada.");
      }
      movementHistoryAvailable = Array.isArray(detail.listaHistoricoTramitacoes);
    } catch {
      detail = row;
      textWarning = "Detalhe oficial da proposição indisponível.";
      retry = true;
    }
    if (!watchOnly) {
      try {
        const textPayload = await json(textUrl, fetcher);
        originalText = textPayload?.textos?.textoOriginal;
        const rawText = valueText(originalText?.texto);
        bodyText = rawText ? load(rawText)("body").text().replace(/\s+/g, " ").trim() : "";
        if (!bodyText)
          textWarning = joinText(
            textWarning,
            "Texto integral oficial não publicado para a proposição.",
          );
      } catch {
        textWarning = joinText(textWarning, "Falha ao obter o texto integral oficial da proposição.");
        retry = true;
      }
    }
    const itemWarnings: string[] = [];
    if (
      !Array.isArray(detail?.listaHistoricoTramitacoes) ||
      !detail.listaHistoricoTramitacoes.length
    ) {
      itemWarnings.push(
        `${key.type} ${key.number}/${key.year}: histórico de tramitação indisponível.`,
      );
    }
    if (textWarning) itemWarnings.push(`${key.type} ${key.number}/${key.year}: ${textWarning}`);
    return {
      events: almgMatterEvents({
        row,
        detail,
        originalText,
        bodyText,
        detailUrl: detailUrl.href,
        now: input.now,
        textWarning,
      }),
      warnings: itemWarnings,
      retry: watchOnly ? !movementHistoryAvailable : retry,
      movementHistoryAvailable,
    };
  });
  const firstFailure = failures.find(Boolean);
  if (firstFailure && !hasRecoveryProgress(recovery) && !events.length) {
    return {
      status: "error",
      events: [],
      error: `Pesquisa oficial ALMG indisponível: ${firstFailure}.`,
    };
  }
  recovery.deferredWindows = (recovery.deferredWindows || []).filter(
    (window) => !window.listingComplete,
  );
  return {
    status: "partial",
    events,
    sourceCheckpoint: finishSourceRecovery(recovery, true),
    warning: warningText(warnings),
  };
}

function cldfResult(payload: any): PageResult {
  const rawTotal = payload?.totalElements;
  const total =
    typeof rawTotal === "number" || (typeof rawTotal === "string" && rawTotal.trim())
      ? Number(rawTotal)
      : NaN;
  if (!Array.isArray(payload?.content) || !Number.isFinite(total)) {
    throw new Error("Formato de consulta CLDF inesperado.");
  }
  const size = Number(payload.size);
  if (!Number.isInteger(size) || size < 1)
    throw new Error("Metadados de paginação CLDF inválidos.");
  return {
    items: payload.content,
    total,
    pageSize: size,
    pageNumber: Number(payload.number),
    totalPages: Number(payload.totalPages),
  };
}

function isEmptyPayload(value: any): boolean {
  return (
    value === null ||
    value === undefined ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === "object" && !Array.isArray(value) && !Object.keys(value).length)
  );
}

export async function collectClDfSource(
  input: CollectionInput,
  fetcher: FetchLike = fetch,
  options: Options = {},
): Promise<SourceResponse> {
  const recovery = openApiRecovery("cldf", input);
  fetcher = boundedSourceFetch(fetcher, options.maxRequests);
  const listingRequest = boundedSourceFetch(fetcher, 150);
  const size = pageSize(options.pageSize, PAGE_SIZES.cldf);
  const warnings = [
    "CLDF: a documentação pública lista rotas de detalhe, tramitações e documentos; resposta e conteúdo são confirmados por registro, com cobertura parcial enquanto houver falhas ou formatos não verificados.",
  ];
  const windows = prepareListingWindows(recovery, input);
  const fetchPage: PageReader = async (cursor, pageIndex) => {
    const url = new URL(`${CLDF_API}/proposicao/filter`);
    url.search = new URLSearchParams({
      page: String(pageIndex),
      size: String(size),
      sort: "dataLeitura,DESC",
    }).toString();
    return cldfResult(
      await json(url, listingRequest, "POST", { dataInicio: cursor.from, dataFim: cursor.through }),
    );
  };
  const failures = [
    await listWindow({
      source: "CLDF",
      recovery,
      cursor: windows.recent,
      fetchPage,
      identify: (row) => Boolean(valueText(row.id)),
      warnings,
    }),
  ];
  for (const cursor of windows.deferred) {
    failures.push(
      await listWindow({
        source: "CLDF",
        recovery,
        cursor,
        fetchPage,
        identify: (row) => Boolean(valueText(row.id)),
        warnings,
      }),
    );
  }
  if (windows.historical) {
    failures.push(
      await listWindow({
        source: "CLDF",
        recovery,
        cursor: windows.historical,
        fetchPage,
        identify: (row) => Boolean(valueText(row.id)),
        warnings,
      }),
    );
  }
  if (!windows.recent.listingComplete)
    warnings.push(`CLDF: janela recente de ${windows.recent.from} ainda tem páginas pendentes.`);
  if (recovery.deferredWindows?.length)
    warnings.push(
      `CLDF: ${recovery.deferredWindows.length} janela(s) recente(s) anterior(es) aguardam retomada.`,
    );
  if (windows.historical && !windows.historical.listingComplete)
    warnings.push(
      `CLDF: janela histórica ${recovery.from}–${recovery.through} continua em retomada.`,
    );

  const events = await processPending(recovery, warnings, async (task) => {
    const row = task.seed.row;
    const id = valueText(row.id);
    if (!id)
      return {
        events: [],
        warnings: ["CLDF retém tarefa sem identificador de proposição."],
        retry: true,
      };
    const detailUrl = `${CLDF_API}/proposicao/${encodeURIComponent(id)}`;
    const detail = await optionalJson(detailUrl, fetcher);
    const movements = await optionalJson(`${detailUrl}/tramitacoes`, fetcher);
    const documents = await optionalJson(`${detailUrl}/documentos`, fetcher);
    const itemWarnings: string[] = [];
    if (detail.status !== 200 || isEmptyPayload(detail.data))
      itemWarnings.push(`Detalhe CLDF sem conteúdo (HTTP ${detail.status}).`);
    if (movements.status !== 200 || isEmptyPayload(movements.data))
      itemWarnings.push(`Tramitações CLDF sem conteúdo (HTTP ${movements.status}).`);
    if (documents.status !== 200 || isEmptyPayload(documents.data))
      itemWarnings.push(`Documentos CLDF sem conteúdo (HTTP ${documents.status}).`);
    const title =
      valueText(row.siglaNumeroAno || row.descricaoProposicao || row.tipoProposicao) ||
      `Proposição CLDF ${id}`;
    const retry = detail.status !== 200 || movements.status !== 200 || documents.status !== 200;
    return {
      events: [
        {
          sourceEventId: `proposal:${id}`,
          subjectId: id,
          kind: "proposal" as const,
          title,
          summary: valueText(row.ementa),
          body: joinText(row.ementa, row.pesquisa),
          url: detailUrl,
          ...eventDate(row.dataLeitura),
          rawPayload: {
            row,
            detail: detail.data,
            movements: movements.data,
            documents: documents.data,
          },
          evidence: { sourceUrl: detailUrl, capturedAt: input.now },
          coverageWarnings: itemWarnings,
        },
      ],
      warnings: itemWarnings,
      retry,
    };
  });
  const firstFailure = failures.find(Boolean);
  if (firstFailure && !hasRecoveryProgress(recovery) && !events.length) {
    return {
      status: "error",
      events: [],
      error: `Lista oficial CLDF indisponível: ${firstFailure}.`,
    };
  }
  recovery.deferredWindows = (recovery.deferredWindows || []).filter(
    (window) => !window.listingComplete,
  );
  return {
    status: "partial",
    events,
    sourceCheckpoint: finishSourceRecovery(recovery, true),
    warning: warningText(warnings),
  };
}
