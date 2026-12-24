import type { MonitorSourceState } from "./legislative-monitor-core";
import { gzipSync, gunzipSync } from "node:zlib";

export class SourceReadBudgetError extends Error {
  constructor() {
    super("Orçamento desta execução atingido; trabalho permanece na retomada.");
    this.name = "SourceReadBudgetError";
  }
}

export type SourceRecoveryTask = {
  id: string;
  seed: Record<string, any>;
  progress: Record<string, any>;
};
export type SourceRecovery = {
  version: 1;
  source: string;
  from: string;
  through: string;
  page: number;
  seen: string[];
  expectedTotal?: number;
  expectedPages?: number;
  listingComplete: boolean;
  pending: SourceRecoveryTask[];
};
const dayFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const validDay = (value: unknown): boolean =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
function dayOf(value?: string): string | undefined {
  if (validDay(value)) return value;
  if (value && /^\d{4}-\d{2}-\d{2}/.test(value) && !validDay(value.slice(0, 10))) return undefined;
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? dayFormat.format(new Date(time)) : undefined;
}

/** A query boundary, never a publication or capture timestamp. Background collection is unchanged. */
export function collectionWindowEnd(input: { now: string; queryThroughDay?: string }): string {
  const today = dayOf(input.now);
  if (!today) throw Error('Relógio da coleta inválido.');
  const target = input.queryThroughDay;
  if (target === undefined) return input.now;
  if (!validDay(target) || target > today) throw Error('Data final da consulta inválida.');
  if (target === today) return input.now;
  // Locate the end of the civil day through Intl; do not assume a historical UTC offset.
  let lower = Date.parse(`${target}T00:00:00Z`) - 18 * 3_600_000;
  let upper = lower + 72 * 3_600_000;
  while (upper - lower > 1) {
    const middle = Math.floor((lower + upper) / 2);
    if (dayFormat.format(new Date(middle)) <= target) lower = middle;
    else upper = middle;
  }
  if (dayFormat.format(new Date(lower)) !== target) throw Error('Data final fora do calendário suportado.');
  return new Date(lower).toISOString();
}

/** Internal, versioned work queue. A failed document never controls the listing watermark. */
export function openSourceRecovery(
  source: string,
  input: { state?: MonitorSourceState; now: string; queryFromDay?: string; queryThroughDay?: string },
): SourceRecovery {
  const today = dayOf(collectionWindowEnd(input));
  if (!today) throw new Error("Relógio da coleta inválido.");
  if (input.queryFromDay !== undefined && (!validDay(input.queryFromDay) || input.queryFromDay > today)) throw new Error('Data inicial da consulta inválida.');
  const checkpoint = input.state?.sourceCheckpoint;
  if (checkpoint?.trim().startsWith("{")) {
    try {
      if (Buffer.byteLength(checkpoint, "utf8") > 50_000_000) throw new Error();
      const saved = JSON.parse(checkpoint) as SourceRecovery;
      if (
        saved.version !== 1 ||
        saved.source !== source ||
        !validDay(saved.from) ||
        !validDay(saved.through) ||
        saved.from > saved.through ||
        saved.through > today ||
        !Number.isSafeInteger(saved.page) ||
        saved.page < 0 ||
        typeof saved.listingComplete !== "boolean" ||
        !Array.isArray(saved.seen) ||
        !saved.seen.every((id) => typeof id === "string" && id.length <= 200) ||
        !Array.isArray(saved.pending) ||
        saved.pending.length > 50_000 ||
        !saved.pending.every(
          (task) =>
            task &&
            typeof task.id === "string" &&
            task.id.length > 0 &&
            task.id.length <= 200 &&
            task.seed &&
            typeof task.seed === "object" &&
            task.progress &&
            typeof task.progress === "object",
        )
      )
        throw new Error();
      const sameBoundedWindow = input.queryFromDay !== undefined && input.queryThroughDay !== undefined &&
        saved.from === input.queryFromDay && saved.through === today;
      if (saved.listingComplete && !sameBoundedWindow) {
        saved.from = saved.through;
        saved.through = today;
        saved.page = 0;
        saved.seen = [];
        saved.listingComplete = false;
        delete saved.expectedPages;
        delete saved.expectedTotal;
      }
      return saved;
    } catch {
      throw new Error("Checkpoint de retomada inválido; pendências não foram descartadas.");
    }
  }
  if (checkpoint && !dayOf(checkpoint))
    throw new Error("Checkpoint legado inválido; progresso anterior preservado.");
  const from = input.queryFromDay ||
    dayOf(checkpoint) ||
    dayOf(input.state?.lastSuccessAt) ||
    dayOf(input.state?.baselineAt) ||
    today;
  return {
    version: 1,
    source,
    from: from > today ? today : from,
    through: today,
    page: 0,
    seen: [],
    listingComplete: false,
    pending: [],
  };
}

export function finishSourceRecovery(state: SourceRecovery, preserveMetadata = false): string {
  if (state.pending.length > 50_000)
    throw new Error(
      "Fila de retomada excede cinquenta mil tarefas; progresso anterior preservado.",
    );
  if (state.listingComplete && state.pending.length === 0 && !preserveMetadata)
    return state.through;
  const checkpoint = JSON.stringify(state);
  if (Buffer.byteLength(checkpoint, "utf8") > 50_000_000)
    throw new Error("Checkpoint de retomada excede o orçamento; progresso anterior preservado.");
  return checkpoint;
}

/** A small historical batch plus current days; failed catalogs never erase the date interval. */
export function openSourceDays(source: string, input: { state?: MonitorSourceState; now: string; queryFromDay?: string; queryThroughDay?: string }) {
  type Calendar = { nextDay: string; failedDays: string[]; lastRetryDay?: string };
  const recovery = openSourceRecovery(source, input) as SourceRecovery & { calendar?: Calendar };
  const today = dayOf(collectionWindowEnd(input))!,
    shift = (day: string, n: number) =>
      new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
  const calendar = recovery.calendar || { nextDay: recovery.from, failedDays: [] };
  if (
    !validDay(calendar.nextDay) ||
    calendar.nextDay < recovery.from ||
    calendar.nextDay > shift(today, 1) ||
    !Array.isArray(calendar.failedDays) ||
    calendar.failedDays.some((day) => !validDay(day) || day < recovery.from || day > today)
  )
    throw Error("Checkpoint de datas inválido; progresso anterior preservado.");
  recovery.calendar = calendar;
  const recent = [today, ...(recovery.from < today ? [shift(today, -1)] : [])],
    historical: string[] = [];
  const retries = calendar.failedDays.filter((day) => !recent.includes(day)).sort();
  const retry =
    retries.find((day) => !calendar.lastRetryDay || day > calendar.lastRetryDay) || retries[0];
  if (retry) {
    historical.push(retry);
    calendar.lastRetryDay = retry;
  }
  let next = calendar.nextDay;
  while (next <= today && historical.length < 3) {
    if (!recent.includes(next) && !historical.includes(next)) historical.push(next);
    next = shift(next, 1);
  }
  const days = [...new Set([...recent, ...historical])];
  return {
    recovery: recovery as SourceRecovery & { calendar: Calendar },
    days,
    finish(success: Set<string>) {
      const failed = new Set(calendar.failedDays);
      for (const day of days) {
        if (success.has(day)) failed.delete(day);
        else failed.add(day);
      }
      calendar.failedDays = [...failed];
      while (calendar.nextDay <= today && days.includes(calendar.nextDay))
        calendar.nextDay = shift(calendar.nextDay, 1);
      recovery.listingComplete = calendar.nextDay > today && !calendar.failedDays.length;
    },
  };
}

/** Keep large internal work queues below Firestore's document limit without truncating them. */
export function encodeSourceCheckpoint(value: string): string {
  const bytes = Buffer.byteLength(value, "utf8");
  if (bytes > 50_000_000)
    throw new Error("Checkpoint acima do orçamento; progresso anterior preservado.");
  if (bytes < 150_000) return value;
  const encoded = "gzip-v1:" + gzipSync(Buffer.from(value, "utf8")).toString("base64url");
  if (Buffer.byteLength(encoded, "utf8") > 700_000)
    throw new Error("Checkpoint compactado acima do orçamento; progresso anterior preservado.");
  return encoded;
}

export function decodeSourceCheckpoint(value: string): string {
  if (!value.startsWith("gzip-v1:")) return value;
  try {
    if (value.length > 700_000 || !/^gzip-v1:[A-Za-z0-9_-]+$/.test(value)) throw new Error();
    return gunzipSync(Buffer.from(value.slice(8), "base64url"), {
      maxOutputLength: 50_000_000,
    }).toString("utf8");
  } catch {
    throw new Error("Checkpoint compactado inválido; pendências não foram descartadas.");
  }
}

export function boundedSourceFetch(
  fetcher: typeof fetch,
  maxRequests = 450,
  timeoutMs = 120_000,
): typeof fetch {
  let requests = 0;
  let rateLimited = false;
  const deadline = Date.now() + timeoutMs;
  return async (url, init = {}) => {
    const remaining = deadline - Date.now();
    if (rateLimited) throw new Error("HTTP429: demais requisições aguardam o próximo ciclo.");
    if (requests >= maxRequests || remaining <= 0)
      throw new SourceReadBudgetError();
    requests++;
    const signals = [AbortSignal.timeout(remaining)];
    if (init.signal) signals.push(init.signal);
    const response = await fetcher(url, { ...init, signal: AbortSignal.any(signals) });
    if (response.status === 429) rateLimited = true;
    return response;
  };
}

export async function readSourceBytes(response: Response, maxBytes: number): Promise<Buffer> {
  if (Number(response.headers.get("content-length")) > maxBytes) {
    try {
      await response.body?.cancel();
    } catch {
      /* Preserve the size failure. */
    }
    throw new Error("Resposta acima do limite.");
  }
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error("Resposta acima do limite.");
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    try {
      await reader.cancel(error);
    } catch {
      /* Preserve the original failure. */
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}
