import { createHash } from "node:crypto";
import { collectCamaraSource } from "./legislative-monitor-camara";
import { collectDouCertifiedEvidence } from "./legislative-monitor-dou-certified";
import { collectExecutiveSpSource } from "./legislative-monitor-executive-sp";
import { collectExecutiveDfSource } from "./legislative-monitor-executive-df";
export { collectCamaraSource } from "./legislative-monitor-camara";
import { load } from "cheerio";
import { confirmsFederalScope, douFederalCandidate } from "./legislative-monitor-dou-scope";
import {
  buildDouActIdentity,
  parseDouActDescriptor,
  consolidateDouRepresentations,
} from "./legislative-monitor-dou-identity";
import {
  boundedSourceFetch,
  collectionWindowEnd,
  finishSourceRecovery,
  openSourceRecovery,
  type SourceRecovery,
} from "./legislative-monitor-recovery";
import { rnMonitorSource } from "./legislative-monitor-rn";
import {
  apMonitorSource,
  mtMonitorSource,
  peMonitorSource,
} from "./legislative-monitor-state-north";
import { ceMonitorSource } from "./legislative-monitor-state-other";
import { msDiaryMonitorSource } from "./legislative-monitor-ms";
import { prDiaryMonitorSource } from "./legislative-monitor-pr";
import { paMonitorSource } from "./legislative-monitor-pa";
import { scMonitorSource, spMonitorSource } from "./legislative-monitor-state-south";
import { maDiaryMonitorSource } from "./legislative-monitor-ma";
import { rsMonitorSource } from "./legislative-monitor-rs";
import { rjMonitorSource } from "./legislative-monitor-rj";
import { collectSenadoSource } from "./legislative-monitor-senado";
import {
  collectCamaraCommitteeSource,
  collectSenadoCommitteeSource,
} from "./legislative-monitor-committees";
import {
  collectAlbaSource,
  collectAlegoSource,
  collectAlesEsSource,
  collectAleseSource,
  collectAlmgSource,
  collectClDfSource,
} from "./legislative-monitor-state-api";
import {
  mapLimit,
  normalizeMatchText,
  type MonitorEvent,
  type MonitorSource,
  type MonitorSourceResponse,
  type MonitorSourceState,
} from "./legislative-monitor-core";

type FetchLike = typeof fetch;
type CollectionInput = { state?: MonitorSourceState; cursor?: string; now: string; queryThroughDay?: string };
const DOU_ORIGIN = "https://www.in.gov.br";
const SAPL_UFS = new Set(["AC", "AL", "AM", "PB", "PI", "RO", "RR", "TO"]);
const SAPL_HOST = (uf: string) => `https://sapl.al.${uf.toLowerCase()}.leg.br`;
const maxPages = 50;

const text = (value: unknown): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const dateParts = (value: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
};
const dateOnly = (value: Date) => {
  const parts = dateParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
};

function parseSourceDate(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const raw = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const normalized = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(raw)
    ? `${raw}-03:00`
    : raw;
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

function collectionStart(input: CollectionInput): Date {
  const checkpoint = input.state?.lastSuccessAt || input.state?.baselineAt;
  const base = checkpoint
    ? new Date(checkpoint)
    : new Date(Date.parse(collectionWindowEnd(input)) - 24 * 60 * 60 * 1000);
  if (!Number.isFinite(base.getTime()))
    return new Date(Date.parse(collectionWindowEnd(input)) - 24 * 60 * 60 * 1000);
  base.setUTCDate(base.getUTCDate() - 1);
  return base;
}

async function readResponse(
  url: string | URL,
  fetcher: FetchLike,
  accept = "application/json",
  allowedStatus?: number,
) {
  const response = await fetcher(url, {
    headers: { Accept: accept },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok && response.status !== allowedStatus) throw new Error(`HTTP ${response.status}`);
  const maxBytes = 15_000_000;
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw new Error("Resposta excede o limite da coleta.");
  }
  let bytes: Buffer;
  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) throw new Error("Resposta excede o limite da coleta.");
        chunks.push(Buffer.from(value));
      }
      bytes = Buffer.concat(chunks, size);
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    } finally {
      reader.releaseLock();
    }
  } else {
    bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes) throw new Error("Resposta excede o limite da coleta.");
  }
  return { response, bytes };
}

async function readJson(url: string | URL, fetcher: FetchLike): Promise<any> {
  const { bytes } = await readResponse(url, fetcher);
  return JSON.parse(bytes.toString("utf8"));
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
  return load(bytes.toString("utf8"))("body").text().replace(/\s+/g, " ").trim();
}

function douIndexEntries(html: string, date: string, section: string) {
  const script = load(html)("script#params").html();
  if (!script) throw new Error("Índice oficial do DOU ausente.");
  const payload = JSON.parse(script);
  const sectionCode = section.toUpperCase();
  if (
    payload.dateUrl !== date ||
    typeof payload.section !== "string" ||
    !payload.section.split(",").includes(sectionCode) ||
    !Array.isArray(payload.jsonArray)
  ) {
    throw new Error("Índice do DOU com data, seção ou formato inesperado.");
  }
  const listedSections: string[] = payload.section.split(",");
  const extraAbsent =
    section === "do1e" && payload.typeNormDay?.DO1E === false && payload.jsonArray.length === 0;
  if (!payload.jsonArray.length && !extraAbsent)
    throw new Error("Índice vazio sem confirmação oficial.");
  let incompleteRows = false;
  const articles = (payload.jsonArray as any[]).flatMap((row) => {
    const slug = text(row?.urlTitle);
    const id = /^[a-z0-9.*_/-]+$/i.test(slug) ? slug.match(/-(\d+)\/?$/)?.[1] : undefined;
    const normalizedPath = slug.startsWith("/web/dou/-/")
      ? slug
      : `/web/dou/-/${slug.replace(/^\/+/, "")}`;
    const validSection =
      section === "do1"
        ? row?.pubName === "DO1"
        : /^DO1(?:E|_EXTRA_[A-Z])$/.test(row?.pubName || "");
    if (
      !id ||
      !validSection ||
      slug.split("/").includes("..") ||
      !listedSections.includes(row.pubName) ||
      row.pubDate !== date.replaceAll("-", "/") ||
      !/^\d+(?:-[A-Z])?$/.test(row.editionNumber || "") ||
      !/^\d+$/.test(String(row.numberPage || ""))
    ) {
      incompleteRows = true;
      return [];
    }
    return [
      {
        id,
        slug: normalizedPath,
        edition: row.editionNumber,
        section: row.pubName,
        page: row.numberPage,
        artType: row.artType,
        hierarchyList: row.hierarchyList,
        title: text(row.title),
        scope: douFederalCandidate(row),
      },
    ];
  });
  if (!articles.length && incompleteRows)
    throw new Error("Índice do DOU sem publicação identificável.");
  return { articles, extraAbsent, incompleteRows };
}

function douExtraAbsences(
  checkpoint: string | undefined,
  days: string[],
  now: string,
): Record<string, string> {
  if (!checkpoint) return {};
  try {
    const data = JSON.parse(checkpoint);
    const absences = data.extraAbsenceByDay ?? { [data.occurredOn]: data.extraAbsentAt };
    return Object.fromEntries(
      days.flatMap((day) => {
        const value = absences[day];
        return typeof value === "string" &&
          Date.parse(value) < Date.parse(now) &&
          dateOnly(new Date(value)) === day
          ? [[day, value]]
          : [];
      }),
    );
  } catch {
    return {};
  }
}

function douRecoveryWindow(input: CollectionInput, today: string) {
  const shift = (day: string, offset: number) =>
    new Date(Date.parse(day) + offset * 86_400_000).toISOString().slice(0, 10);
  const validDay = (value: unknown): value is string =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  const baseline = Date.parse(input.state?.baselineAt || "");
  const baselineDay = Number.isFinite(baseline) ? dateOnly(new Date(baseline)) : today;
  const firstDay = baselineDay <= today ? baselineDay : today;
  const tomorrow = shift(today, 1);
  let previous: { nextDay?: unknown; retryDays?: unknown; retryNext?: unknown } = {};
  try {
    previous = JSON.parse(input.state?.sourceCheckpoint || "{}")?.recovery || {};
  } catch {
    /* Start from the baseline. */
  }
  let nextDay =
    validDay(previous.nextDay) && previous.nextDay >= firstDay && previous.nextDay <= tomorrow
      ? previous.nextDay
      : firstDay;
  const retryDays = new Set<string>(
    Array.isArray(previous.retryDays)
      ? previous.retryDays.filter(
          (day): day is string => validDay(day) && day >= firstDay && day <= today,
        )
      : [],
  );
  const yesterday = shift(today, -1);
  const recent = firstDay < today ? [yesterday, today] : [today];
  const backlog = nextDay < yesterday ? nextDay : undefined;
  const retry = [...retryDays].find((day) => !recent.includes(day));
  const historical = (previous.retryNext === true ? retry : undefined) || backlog || retry;
  // At most one historical date plus the two recent dates per hourly execution.
  const days = [...new Set([...(historical ? [historical] : []), ...recent])];
  const finish = (readableDays: Set<string>) => {
    for (const day of days) {
      if (readableDays.has(day)) retryDays.delete(day);
      else retryDays.add(day);
    }
    while (nextDay <= today && days.includes(nextDay)) nextDay = shift(nextDay, 1);
    return { nextDay, retryDays: [...retryDays], retryNext: previous.retryNext !== true };
  };
  return { days, baselineDay: firstDay, tomorrow, finish };
}

export async function collectDouSource(
  input: CollectionInput,
  fetcher: FetchLike = fetch,
): Promise<MonitorSourceResponse> {
  let priorCheckpoint: Record<string, any> = {};
  try {
    if (input.state?.sourceCheckpoint) {
      const previous = JSON.parse(input.state.sourceCheckpoint);
      if (!previous || typeof previous !== "object" || Array.isArray(previous)) throw new Error();
      priorCheckpoint = previous;
    }
  } catch {
    return {
      status: "error",
      events: [],
      error: "Checkpoint DOU inválido; progresso anterior preservado.",
    };
  }
  const today = dateOnly(new Date(collectionWindowEnd(input)));
  const recoveryWindow = douRecoveryWindow(input, today);
  const { days } = recoveryWindow;
  const absences = douExtraAbsences(
    input.state?.sourceCheckpoint,
    [...days, recoveryWindow.baselineDay],
    input.now,
  );
  const events: MonitorEvent[] = [];
  const warnings = new Set(["A paginação total do índice do DOU ainda não foi comprovada."]);
  const readableDays = new Set<string>();
  let successes = 0;

  for (const occurredOn of days) {
    let readable = true;
    const date = occurredOn.split("-").reverse().join("-");
    for (const section of ["do1", "do1e"]) {
      const indexUrl = new URL("/leiturajornal", DOU_ORIGIN);
      indexUrl.search = new URLSearchParams({ data: date, secao: section }).toString();
      try {
        const { bytes } = await readResponse(indexUrl, fetcher, "text/html,application/xhtml+xml");
        const index = douIndexEntries(bytes.toString("utf8"), date, section);
        if (index.extraAbsent && occurredOn === today) absences[occurredOn] = input.now;
        if (index.incompleteRows) {
          readable = false;
          warnings.add("Parte dos atos do índice do DOU veio sem metadados oficiais completos.");
        }
        if (section === "do1e" && index.articles.length) {
          warnings.add(
            "O índice de edições extras do DOU não informa a hora oficial. Edições do mesmo dia sem comprovação temporal ficam fora do boletim.",
          );
        }
        successes += 1;
        if (index.articles.some((article) => article.scope === undefined)) {
          readable = false;
          warnings.add(
            "Há artigos do DOU sem dados de órgão ou tipo para verificar o recorte federal.",
          );
        }
        const articles = new Map<string, (typeof index.articles)[number]>();
        for (const article of index.articles) {
          if (article.scope) articles.set(article.id, article);
        }

        const selected = await mapLimit(
          [...articles.values()],
          4,
          async (article): Promise<MonitorEvent | null> => {
            const articleUrl = new URL(article.slug, DOU_ORIGIN);
            try {
              const { response, bytes: raw } = await readResponse(
                articleUrl,
                fetcher,
                "text/html,application/xhtml+xml",
              );
              const page = load(raw.toString("utf8"))("div.texto-dou");
              const body = text(page.text());
              const summary = text(page.find("p.ementa").first().text());
              if (!body || !article.scope) {
                readable = false;
                warnings.add(
                  "A classificação ou o texto de alguns atos candidatos do DOU ainda não pôde ser confirmado.",
                );
                return null;
              }
              if (!confirmsFederalScope(article.scope, summary, body)) return null;
              const title =
                text(page.find("p.identifica").first().text()) ||
                article.title ||
                `Publicação DOU ${article.id}`;
              const listedDescriptor = parseDouActDescriptor(article.title),
                pageDescriptor = parseDouActDescriptor(title);
              if (
                listedDescriptor &&
                JSON.stringify(listedDescriptor) !== JSON.stringify(pageDescriptor)
              ) {
                readable = false;
                warnings.add(
                  "Título/identidade do corpo HTML diverge do índice oficial; ato retido para reconciliação.",
                );
                return null;
              }
              const identity = buildDouActIdentity({
                title,
                date: occurredOn,
                edition: article.edition,
                section: article.section,
                hierarchy: article.hierarchyList,
              });
              const numberedTitle = /^(?:portaria|decreto|medida provisoria)\b.*\d/.test(
                normalizeMatchText(title),
              );
              if (numberedTitle && !identity) {
                readable = false;
                warnings.add(
                  "Ato com título numerado sem identidade composta inequívoca; retido para evitar duplicação HTML/PDF.",
                );
                return null;
              }
              const eventId = identity?.id || `${section}:${article.id}`;
              return {
                sourceEventId: eventId,
                subjectId: eventId,
                kind: "publication",
                title,
                summary,
                content: body,
                url: articleUrl.href,
                occurredOn,
                rawPayload: {
                  ...article,
                  nativePortalId: article.id,
                  ...(identity ? { identity } : {}),
                },
                evidence: {
                  sourceUrl: articleUrl.href,
                  capturedAt: input.now,
                  contentSha256: createHash("sha256").update(raw).digest("hex"),
                  rawContentBase64: raw.toString("base64"),
                  contentType: response.headers.get("content-type") || "text/html",
                },
              };
            } catch {
              readable = false;
              warnings.add(
                `Há publicações da seção ${section.toUpperCase()} sem texto oficial acessível.`,
              );
              return null;
            }
          },
        );
        events.push(...selected.filter((event): event is MonitorEvent => event !== null));
      } catch {
        readable = false;
        warnings.add(
          `Índice da seção ${section.toUpperCase()} indisponível ou inválido em ${occurredOn}.`,
        );
      }
    }
    if (readable) readableDays.add(occurredOn);
  }

  let certified: Awaited<ReturnType<typeof collectDouCertifiedEvidence>> | undefined;
  if (!successes || readableDays.size < days.length || priorCheckpoint.certified) {
    try {
      certified = await collectDouCertifiedEvidence(
        {
          now: input.now,
          days,
          ...(priorCheckpoint.certified
            ? { checkpoint: JSON.stringify(priorCheckpoint.certified) }
            : {}),
        },
        fetcher,
      );
      events.push(...certified.events);
      warnings.add(certified.warning);
    } catch (error) {
      warnings.add((error as Error).message);
    }
  }
  if (!successes && !certified?.documents.length)
    return {
      status: "error",
      events: [],
      error:
        "Índice obrigatório do DOU e alternativa certificada indisponíveis; progresso anterior preservado.",
    };
  const recovery = recoveryWindow.finish(readableDays);
  if (recovery.nextDay < recoveryWindow.tomorrow || recovery.retryDays.length) {
    warnings.add(
      `Recuperação do DOU em andamento: próxima data ${recovery.nextDay}; ${recovery.retryDays.length} data(s) aguardando nova leitura.`,
    );
  }
  return {
    status: "partial",
    events: consolidateDouRepresentations(events),
    ...(certified?.documents.length ? { documents: certified.documents } : {}),
    warning: [...warnings].join(" "),
    sourceCheckpoint: JSON.stringify({
      ...priorCheckpoint,
      extraAbsenceByDay: absences,
      recovery,
      ...(certified ? { certified: JSON.parse(certified.checkpoint) } : {}),
    }),
  };
}

function saplPayloadRows(value: any): any[] | null {
  if (Array.isArray(value?.results)) return value.results;
  if (Array.isArray(value?.dados)) return value.dados;
  if (Array.isArray(value)) return value;
  return null;
}

function saplNext(value: any): string | undefined {
  if (typeof value?.next === "string" && value.next) return value.next;
  const links = value?.pagination?.links;
  const link = Array.isArray(links) ? links.find((item: any) => item?.rel === "next") : undefined;
  return typeof link?.href === "string" ? link.href : undefined;
}

function saplId(value: unknown): string | undefined {
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return saplId(record.id ?? record.pk ?? record.codigo);
  }
  return value === undefined || value === null || value === "" ? undefined : String(value);
}

async function saplText(
  detail: any,
  base: string,
  fetcher: FetchLike,
): Promise<{ body: string; evidence?: MonitorEvent["evidence"]; warning?: string }> {
  const direct = [
    detail.texto_integral,
    detail.texto_original,
    detail.inteiro_teor,
    detail.inteiroTeor,
    detail.texto,
  ].filter((part: unknown): part is string => typeof part === "string");
  const isLink = (value: string) => /^(?:https?:\/\/|\/[^/])/i.test(value.trim());
  const linked = direct.find(isLink);
  const inline = direct.filter((value) => !isLink(value)).join("\n");
  if (!linked)
    return {
      body: inline,
      ...(!inline ? { warning: "Texto integral não publicado em campo textual." } : {}),
    };
  try {
    const url = new URL(linked, base);
    const official = new URL(base);
    if (url.protocol === "http:" && url.host === official.host && official.protocol === "https:")
      url.protocol = "https:";
    if (url.origin !== official.origin || url.username || url.password) throw new Error();
    const { response, bytes } = await readResponse(
      url,
      fetcher,
      "application/pdf,text/html;q=0.9,*/*;q=0.8",
    );
    const contentType = response.headers.get("content-type") || "application/octet-stream";
    const body = await extractText(bytes, contentType);
    return {
      body: body || inline,
      evidence: {
        sourceUrl: url.href,
        contentSha256: createHash("sha256").update(bytes).digest("hex"),
        rawContentBase64: bytes.toString("base64"),
        contentType,
      },
      ...(!body ? { warning: "Texto integral da matéria sem texto extraível." } : {}),
    };
  } catch {
    return { body: inline, warning: "Falha ao buscar o texto integral oficial da matéria." };
  }
}

type SaplListing = {
  next?: string;
  implicitPage?: boolean;
  seen: string[];
  expectedCount?: number;
  complete: boolean;
};
type SaplLists = { movements: SaplListing; proposals: SaplListing };
type SaplRecovery = SourceRecovery & {
  lists?: SaplLists;
  daily?: { day: string; lists: SaplLists };
};
async function readSaplListing(
  url: URL,
  fetcher: FetchLike,
  cursor: SaplListing,
): Promise<{ items: Map<string, any>; warning?: string; readable: boolean }> {
  const items = new Map<string, any>();
  if (cursor.complete) return { items, readable: true };
  const seen = new Set(cursor.seen);
  const finish = () => {
    cursor.seen = [...seen];
    if (cursor.expectedCount !== undefined && cursor.expectedCount !== seen.size) {
      cursor.next = url.href;
      cursor.implicitPage = false;
      cursor.seen = [];
      return {
        items,
        readable: true,
        warning:
          "O total anunciado pelo SAPL diverge dos registros lidos; a completude da lista não foi confirmada.",
      };
    }
    cursor.complete = true;
    delete cursor.next;
    return { items, readable: true };
  };
  let current = new URL(cursor.next || url);
  const firstPageNumber = Number(current.searchParams.get("page") || 1);
  let implicitPage = cursor.implicitPage || false;
  for (let page = 1; page <= maxPages; page += 1) {
    let payload: any;
    try {
      if (
        current.origin !== url.origin ||
        current.pathname !== url.pathname ||
        current.username ||
        current.password
      )
        throw new Error();
      const { bytes, response } = await readResponse(
        current,
        fetcher,
        "application/json",
        implicitPage ? 404 : undefined,
      );
      payload = JSON.parse(bytes.toString("utf8"));
      if (response.status === 404) {
        const message = normalizeMatchText(text(payload?.detail));
        if (/^(?:pagina invalida|invalid page)\.?$/.test(message)) return finish();
        throw new Error();
      }
    } catch {
      return { items, readable: page > 1, warning: "Lista ou página SAPL indisponível." };
    }
    const rows = saplPayloadRows(payload);
    if (!rows) return { items, readable: page > 1, warning: "Formato de lista SAPL inesperado." };
    if (Number.isSafeInteger(payload?.count) && payload.count >= 0) {
      if (cursor.expectedCount !== undefined && cursor.expectedCount !== payload.count) {
        cursor.next = url.href;
        cursor.implicitPage = false;
        cursor.expectedCount = payload.count;
        cursor.seen = [];
        return {
          items,
          readable: true,
          warning: "Total SAPL mudou; janela será reconciliada sem descartar documentos pendentes.",
        };
      }
      cursor.expectedCount = payload.count;
    }
    const previousCount = seen.size;
    for (const item of rows) {
      const id = saplId(item?.id ?? item?.pk ?? item?.codigo);
      if (id) {
        items.set(id, item);
        seen.add(id);
      }
    }
    if (!rows.length) return finish();
    if (seen.size === previousCount)
      return { items, readable: true, warning: "A paginação SAPL não avançou." };
    const next = saplNext(payload);
    if (next) {
      try {
        const target = new URL(next, current);
        if (
          target.origin !== url.origin ||
          target.pathname !== url.pathname ||
          target.username ||
          target.password
        )
          throw Error();
        for (const [filter, value] of url.searchParams) {
          if (target.searchParams.has(filter) && target.searchParams.get(filter) !== value)
            throw Error();
          target.searchParams.set(filter, value);
        }
        current = target;
      } catch {
        return {
          items,
          readable: true,
          warning: "Continuação SAPL fora da origem oficial; página preservada para reconciliação.",
        };
      }
      implicitPage = false;
    } else if (Array.isArray(payload)) {
      current = new URL(url);
      implicitPage = true;
      current.searchParams.set("page", String(firstPageNumber + page));
    } else {
      return finish();
    }
    cursor.next = current.href;
    cursor.implicitPage = implicitPage;
    cursor.seen = [...seen];
  }
  return { items, readable: true, warning: "Paginação SAPL excedeu o limite desta coleta." };
}

function saplDate(raw: unknown): Pick<MonitorEvent, "occurredAt" | "occurredOn"> {
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return { occurredOn: raw };
  return { occurredAt: parseSourceDate(raw) };
}

export async function collectSaplSource(
  uf: string,
  input: CollectionInput,
  fetcher: FetchLike = fetch,
): Promise<MonitorSourceResponse> {
  const normalizedUf = uf.toUpperCase();
  if (!SAPL_UFS.has(normalizedUf))
    return { status: "error", events: [], error: "UF sem adapter SAPL aprovado." };
  const base = SAPL_HOST(normalizedUf);
  const recovery = openSourceRecovery(`sapl-${normalizedUf.toLowerCase()}`, input) as SaplRecovery;
  if (!input.state?.sourceCheckpoint) recovery.from = dateOnly(collectionStart(input));
  if (!recovery.lists || (recovery.lists.movements.complete && recovery.lists.proposals.complete)) {
    recovery.lists = {
      movements: { seen: [], complete: false },
      proposals: { seen: [], complete: false },
    };
  }
  for (const cursor of Object.values(recovery.lists)) {
    if (
      !cursor ||
      typeof cursor.complete !== "boolean" ||
      !Array.isArray(cursor.seen) ||
      !cursor.seen.every((id) => typeof id === "string" && id.length <= 200) ||
      (cursor.next !== undefined && typeof cursor.next !== "string")
    )
      throw Error("Checkpoint de lista SAPL inválido; progresso preservado.");
  }
  fetcher = boundedSourceFetch(fetcher, 450, 120_000);
  const start = recovery.from;
  const movementUrl = new URL("/api/materia/tramitacao/", base);
  movementUrl.searchParams.set("data_tramitacao__gte", start);
  const proposalUrl = new URL("/api/materia/materialegislativa/", base);
  proposalUrl.searchParams.set("data_apresentacao__gte", start);
  if (input.queryThroughDay) {
    movementUrl.searchParams.set("data_tramitacao__lte", input.queryThroughDay);
    proposalUrl.searchParams.set("data_apresentacao__lte", input.queryThroughDay);
  }
  const currentMovements = new Map<string, any>(),
    currentProposals = new Map<string, any>(),
    currentWarnings: string[] = [];
  if (
    recovery.lists.movements.next ||
    recovery.lists.proposals.next ||
    recovery.through < dateOnly(new Date(collectionWindowEnd(input)))
  ) {
    const today = dateOnly(new Date(collectionWindowEnd(input)));
    if (
      !recovery.daily ||
      recovery.daily.day !== today ||
      (recovery.daily.lists.movements.complete && recovery.daily.lists.proposals.complete)
    )
      recovery.daily = {
        day: today,
        lists: {
          movements: { seen: [], complete: false },
          proposals: { seen: [], complete: false },
        },
      };
    const recentMovement = new URL(movementUrl),
      recentProposal = new URL(proposalUrl);
    recentMovement.searchParams.set("data_tramitacao__gte", today);
    recentProposal.searchParams.set("data_apresentacao__gte", today);
    const recent = await Promise.all([
      readSaplListing(recentMovement, fetcher, recovery.daily.lists.movements),
      readSaplListing(recentProposal, fetcher, recovery.daily.lists.proposals),
    ]);
    for (const [id, row] of recent[0].items) currentMovements.set(id, row);
    for (const [id, row] of recent[1].items) currentProposals.set(id, row);
    for (const result of recent)
      if (result.warning) currentWarnings.push(`Janela atual: ${result.warning}`);
  }
  const [movements, proposals] = await Promise.all([
    readSaplListing(movementUrl, fetcher, recovery.lists.movements),
    readSaplListing(proposalUrl, fetcher, recovery.lists.proposals),
  ]);
  for (const [id, row] of currentMovements) movements.items.set(id, row);
  for (const [id, row] of currentProposals) proposals.items.set(id, row);
  if (!movements.readable && !proposals.readable && !recovery.pending.length) {
    return { status: "error", events: [], error: `Listas SAPL de ${normalizedUf} indisponíveis.` };
  }
  const warnings = new Set<string>(currentWarnings);
  if (movements.warning) warnings.add(`Tramitações: ${movements.warning}`);
  if (proposals.warning) warnings.add(`Proposições: ${proposals.warning}`);
  const matters = new Map<
    string,
    Promise<{
      detail: any;
      fullText: Awaited<ReturnType<typeof saplText>>;
      url: string;
      retry: boolean;
    }>
  >();
  function matterFor(id: string, fallback: any) {
    const previous = matters.get(id);
    if (previous) return previous;
    const pending = (async () => {
      const detailUrl = new URL(`/api/materia/materialegislativa/${encodeURIComponent(id)}/`, base);
      let detail = fallback && typeof fallback === "object" ? fallback : {};
      let retry = false;
      try {
        const response = await readJson(detailUrl, fetcher);
        const value =
          response?.results && !Array.isArray(response.results)
            ? response.results
            : response?.materia || response?.dados || response;
        if (!value || saplId(value.id ?? value.pk) !== id) throw new Error();
        detail = value;
      } catch {
        retry = true;
        warnings.add("Parte dos detalhes de proposições SAPL está indisponível.");
      }
      const fullText = await saplText(detail, base, fetcher);
      if (fullText.warning) warnings.add(fullText.warning);
      return { detail, fullText, url: detailUrl.href, retry: retry || !!fullText.warning };
    })();
    matters.set(id, pending);
    return pending;
  }

  const candidates = [
    ...[...proposals.items].map(([id, row]) => ({
      id,
      subjectId: id,
      row,
      kind: "proposal" as const,
      fallback: row,
    })),
    ...[...movements.items].map(([id, row]) => {
      const fallback = row.materia ?? row.materia_legislativa ?? row.proposicao;
      return { id, subjectId: saplId(fallback), row, kind: "movement" as const, fallback };
    }),
  ];
  const queued = new Map(recovery.pending.map((task) => [task.id, task]));
  for (const candidate of candidates) {
    const key = `${candidate.kind}:${candidate.id}`;
    if (!queued.has(key)) queued.set(key, { id: key, seed: { candidate }, progress: {} });
  }
  recovery.pending = [...queued.values()];
  const batch = recovery.pending.splice(0, 100);
  const collected = await mapLimit(batch, 8, async (task): Promise<MonitorEvent | null> => {
    const candidate = task.seed.candidate as (typeof candidates)[number];
    const { subjectId, kind, row } = candidate;
    if (!subjectId) {
      warnings.add("Tramitação sem identificador da proposição.");
      recovery.pending.push(task);
      return null;
    }
    const { detail, fullText, url, retry } = await matterFor(subjectId, candidate.fallback);
    if (retry) recovery.pending.push(task);
    const date =
      kind === "proposal"
        ? (detail.data_apresentacao ?? row.data_apresentacao)
        : (row.data_tramitacao ?? row.dataHora ?? row.data_hora ?? row.data);
    const timing = saplDate(date);
    if (!timing.occurredAt && !timing.occurredOn)
      warnings.add("Parte das ocorrências SAPL não tem data oficial legível.");
    const title =
      text(detail.__str__) ||
      [text(detail.tipo?.descricao || detail.sigla_tipo), detail.numero, detail.ano]
        .filter(Boolean)
        .join(" ");
    return {
      sourceEventId: `${kind}:${candidate.id}`,
      subjectId,
      kind,
      title: title || `Matéria legislativa ${subjectId}`,
      summary:
        kind === "proposal"
          ? text(detail.ementa)
          : text(
              row.tramitacao?.descricao ||
                row.tramitacao ||
                row.descricao ||
                row.texto ||
                row.despacho,
            ),
      body: [text(detail.ementa), fullText.body].filter(Boolean).join("\n"),
      url,
      ...timing,
      rawPayload:
        kind === "proposal" ? { proposal: row, detail } : { movement: row, matter: detail },
      evidence: { sourceUrl: url, ...fullText.evidence, capturedAt: input.now },
      ...(fullText.warning ? { coverageWarnings: [fullText.warning] } : {}),
    };
  });
  const events = collected.filter((event): event is MonitorEvent => event !== null);
  recovery.listingComplete = recovery.lists.movements.complete && recovery.lists.proposals.complete;
  if (recovery.pending.length)
    warnings.add(
      `${recovery.pending.length} detalhe(s)/documento(s) SAPL permanecem na retomada independente da lista.`,
    );
  const sourceCheckpoint = finishSourceRecovery(recovery, true);
  return warnings.size
    ? { status: "partial", events, sourceCheckpoint, warning: [...warnings].join(" ") }
    : { status: "ok", events, sourceCheckpoint, nextCursor: collectionWindowEnd(input) };
}

const federalSources: MonitorSource[] = [
  { id: "camara", collect: collectCamaraSource },
  { id: "senado", collect: collectSenadoSource },
  { id: "dou", collect: collectDouSource },
  { id: "camara-comissoes", collect: collectCamaraCommitteeSource },
  { id: "senado-comissoes", collect: collectSenadoCommitteeSource },
];

const stateSources = new Map<string, MonitorSource>(
  [...SAPL_UFS].map((uf) => [
    uf,
    { id: `sapl-${uf.toLowerCase()}`, collect: (input) => collectSaplSource(uf, input) },
  ]),
);
stateSources.set("RN", rnMonitorSource);
stateSources.set("PE", peMonitorSource);
stateSources.set("AP", apMonitorSource);
stateSources.set("MT", mtMonitorSource);
stateSources.set("CE", ceMonitorSource);
stateSources.set("MS", msDiaryMonitorSource);
stateSources.set("PR", prDiaryMonitorSource);
stateSources.set("PA", paMonitorSource);
stateSources.set("SC", scMonitorSource);
stateSources.set("SP", spMonitorSource);
stateSources.set("MA", maDiaryMonitorSource);
stateSources.set("RS", rsMonitorSource);
stateSources.set("RJ", rjMonitorSource);
stateSources.set("GO", { id: "alego", collect: collectAlegoSource });
stateSources.set("ES", { id: "ales-es", collect: collectAlesEsSource });
stateSources.set("MG", { id: "almg-mg", collect: collectAlmgSource });
stateSources.set("DF", { id: "cldf", collect: collectClDfSource });
stateSources.set("BA", { id: "alba", collect: collectAlbaSource });
stateSources.set("SE", { id: "alese", collect: collectAleseSource });

export function legislativeStateSourceId(uf: string) {
  const code = uf.toUpperCase();
  return stateSources.get(code)?.id ?? `assembleia-${code.toLowerCase()}`;
}

const executivePilots = new Map<string, MonitorSource>([
  ["SP", { id: "executivo-sp", collect: collectExecutiveSpSource }],
  ["DF", { id: "executivo-df", collect: collectExecutiveDfSource }],
]);

export function expectedLegislativeSourceIds(stateUfs: readonly string[]) {
  return [
    ...new Set([
      ...federalSources.map((source) => source.id),
      ...stateUfs.map(legislativeStateSourceId),
      ...stateUfs.flatMap((uf) => executivePilots.get(uf.toUpperCase())?.id || []),
    ]),
  ];
}

export function buildLegislativeSources(stateUfs: readonly string[]): {
  sources: MonitorSource[];
  unsupportedStateUfs: string[];
  unconfiguredSourceIds: string[];
} {
  const sources = [...federalSources];
  const unsupportedStateUfs: string[] = [];
  for (const uf of new Set(stateUfs.map((code) => code.toUpperCase()))) {
    const source = stateSources.get(uf);
    if (source) sources.push(source);
    else unsupportedStateUfs.push(uf);
    const pilot = executivePilots.get(uf);
    if (pilot) sources.push(pilot);
  }
  return { sources, unsupportedStateUfs, unconfiguredSourceIds: [] };
}
