import { createHash } from "node:crypto";
import { load } from "cheerio";
import {
  mapLimit,
  type MonitorEvent,
  type MonitorSource,
  type MonitorSourceResponse,
  type MonitorSourceState,
} from "./legislative-monitor-core";
import {
  boundedSourceFetch,
  collectionWindowEnd,
  decodeSourceCheckpoint,
  encodeSourceCheckpoint,
  finishSourceRecovery,
  openSourceRecovery,
  readSourceBytes,
  type SourceRecovery,
  type SourceRecoveryTask,
} from "./legislative-monitor-recovery";

type Input = { state?: MonitorSourceState; cursor?: string; now: string; queryThroughDay?: string };
type FetchLike = typeof fetch;
type Capture = { bytes: Buffer; url: string; contentType: string };
type Candidate = {
  id: string;
  detailPath: string;
  listEmenta: string;
  listDate?: string;
  author: string;
  rowHtml: string;
  listUrl: string;
  listSha256: string;
};
type RjLane = "today" | "history";
type RjTaskSeed = { candidate: Candidate; lane: RjLane };
type RjRecovery = SourceRecovery & {
  today?: { day: string; page: number; seen: string[]; complete: boolean };
  nextLane?: RjLane;
  historyCompletedThrough?: string;
};

const ORIGIN = "https://www3.alerj.rj.gov.br";
const LIST_PATH = "/lotus_notes/default.asp";
const LIST_ID = "157";
const LIST_VIEW = "/scpro2327.nsf/Internet/LeiInt";
const RECORD_VIEW = "/scpro2327.nsf/18c1dd68f96be3e7832566ec0018d833/";
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_RESPONSE_BYTES = 15_000_000;
const MAX_PAGES = 50;
const MAX_ITEMS = 250;
const MAX_TEXT_CHARS = 2_000_000;
const LIMITATION =
  "A interface oficial da ALERJ é uma listagem HTML de Projetos de Lei da legislatura atual, sem total ou contrato de API publicado; a enumeração permanece parcial.";
const MOVEMENT_LIMITATION =
  "A ficha mostra datas de entrada, despacho e publicação, mas não publica identificador próprio estável por movimentação; movimentos não são emitidos.";

const clean = (value: unknown): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const digest = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const normalizeHeader = (value: string): string =>
  clean(value)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]/g, "");

function saoPauloDay(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function shiftDay(day: string, amount: number): string {
  const value = new Date(`${day}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

function parseDay(value: unknown): string | undefined {
  const match = clean(value).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return undefined;
  const day = `${match[3]}-${match[2]}-${match[1]}`;
  const parsed = new Date(`${day}T12:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day
    ? day
    : undefined;
}

async function read(url: URL, fetcher: FetchLike): Promise<Capture> {
  if (
    url.protocol !== "https:" ||
    url.origin !== ORIGIN ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new Error("URL fora da origem oficial HTTPS da ALERJ.");
  const response = await fetcher(url, {
    headers: { Accept: "text/html,application/xhtml+xml" },
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const contentType = response.headers.get("content-type") || "";
  if (!/text\/html|application\/xhtml\+xml/i.test(contentType))
    throw new Error("Resposta da ALERJ não é HTML.");
  if (Number(response.headers.get("content-length")) > MAX_RESPONSE_BYTES)
    throw new Error("Resposta excede o limite da coleta.");
  const bytes = await readSourceBytes(response, MAX_RESPONSE_BYTES);
  return { bytes, url: url.href, contentType };
}

function decoded(capture: Capture): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(capture.bytes);
}

function wrapperUrl(notePath?: string): URL {
  const url = new URL(LIST_PATH, ORIGIN);
  url.searchParams.set("id", LIST_ID);
  if (notePath) url.searchParams.set("url", Buffer.from(notePath, "utf8").toString("base64"));
  return url;
}

function safeRecordPath(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    const url = new URL(value, ORIGIN);
    if (
      url.protocol !== "https:" ||
      url.origin !== ORIGIN ||
      url.username ||
      url.password ||
      url.hash ||
      !url.pathname.startsWith(RECORD_VIEW) ||
      !new RegExp(`^${RECORD_VIEW.replaceAll("/", "\\/")}[a-f\\d]{32}$`, "i").test(url.pathname) ||
      !url.searchParams.has("OpenDocument") ||
      [...url.searchParams.keys()].some((key) => key !== "OpenDocument")
    )
      return undefined;
    return `${url.pathname}?OpenDocument`;
  } catch {
    return undefined;
  }
}

function safeNextPath(value: unknown): { path: string; start: number } | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    const url = new URL(value, ORIGIN);
    if (
      url.protocol !== "https:" ||
      url.origin !== ORIGIN ||
      url.username ||
      url.password ||
      url.hash ||
      url.pathname !== LIST_VIEW ||
      !url.searchParams.has("OpenForm") ||
      [...url.searchParams.keys()].some((key) => !["OpenForm", "Start"].includes(key))
    )
      return undefined;
    const rawStart = url.searchParams.get("Start");
    if (!rawStart || !/^\d{1,8}$/.test(rawStart)) return undefined;
    return { path: `${url.pathname}?OpenForm&Start=${rawStart}`, start: Number(rawStart) };
  } catch {
    return undefined;
  }
}

function validRecoveryTask(task: SourceRecoveryTask): boolean {
  try {
    const seed = task.seed as unknown as RjTaskSeed,
      candidate = seed.candidate;
    const listUrl = new URL(candidate.listUrl);
    const validDate =
      candidate.listDate === undefined ||
      (/^\d{4}-\d{2}-\d{2}$/.test(candidate.listDate) &&
        new Date(`${candidate.listDate}T00:00:00.000Z`).toISOString().slice(0, 10) ===
          candidate.listDate);
    return (
      task.id === `proposal:${candidate.id}` &&
      (seed.lane === "today" || seed.lane === "history") &&
      /^\d{11}$/.test(candidate.id) &&
      !!safeRecordPath(candidate.detailPath) &&
      typeof candidate.listEmenta === "string" &&
      typeof candidate.author === "string" &&
      typeof candidate.rowHtml === "string" &&
      validDate &&
      listUrl.protocol === "https:" &&
      listUrl.origin === ORIGIN &&
      !listUrl.username &&
      !listUrl.password &&
      !listUrl.hash &&
      listUrl.pathname === LIST_PATH &&
      [...listUrl.searchParams.keys()].every((key) => ["id", "url"].includes(key)) &&
      listUrl.searchParams.get("id") === LIST_ID &&
      /^[a-f\d]{64}$/i.test(candidate.listSha256)
    );
  } catch {
    return false;
  }
}

function rowCandidate(
  row: any,
  page: Capture,
  listPage: ReturnType<typeof load>,
): Candidate | undefined {
  const cells = listPage(row).find("td").toArray();
  const id =
    clean(listPage(row).find("td a[data-role]").first().text()) || clean(listPage(cells[0]).text());
  if (!/^\d{11}$/.test(id) || cells.length < 4) return undefined;
  const detailPath = safeRecordPath(
    listPage(row).find("td a[data-role]").first().attr("data-role"),
  );
  if (!detailPath) return undefined;
  const rawEmenta = clean(listPage(cells[2]).text());
  const suffix = rawEmenta.indexOf(`=> ${id}`);
  const listEmenta = (suffix >= 0 ? rawEmenta.slice(0, suffix) : rawEmenta).trim();
  const listDate = parseDay(listPage(cells[3]).text());
  return {
    id,
    detailPath,
    listEmenta,
    ...(listDate ? { listDate } : {}),
    author: clean(listPage(cells[4]).text()),
    rowHtml: listPage(row).toString(),
    listUrl: page.url,
    listSha256: digest(page.bytes),
  };
}

function parseListPage(capture: Capture): {
  candidates: Candidate[];
  next?: { path: string; start: number };
  empty: boolean;
  invalidRows: boolean;
} {
  const $ = load(decoded(capture));
  const table = $("table.table")
    .toArray()
    .find((element) => {
      const headerText =
        clean($(element).find("thead").text()) || clean($(element).find("tr").first().text());
      const header = normalizeHeader(headerText);
      return header.includes("cadastro") && header.includes("projetodelei");
    });
  if (!table) throw new Error("Tabela oficial de Projetos de Lei da ALERJ ausente.");
  const rows: Candidate[] = [];
  let invalidRows = false;
  for (const row of $(table).find("tbody tr").toArray()) {
    const cells = $(row).find("td").toArray();
    if (!cells.length || !clean($(cells[0]).text())) continue;
    const item = rowCandidate(row, capture, $);
    if (!item) {
      invalidRows = true;
      continue;
    }
    rows.push(item);
  }
  if (!rows.length && invalidRows)
    throw new Error("Linhas da lista de Projetos de Lei sem identificadores oficiais válidos.");
  const current = new URL(capture.url).searchParams.get("url");
  const currentPath = current ? Buffer.from(current, "base64").toString("utf8") : "";
  const currentStart = Number(
    new URLSearchParams(currentPath.split("?")[1] || "").get("Start") || 1,
  );
  const nextOptions = $("[data-role]")
    .toArray()
    .map((element) => safeNextPath($(element).attr("data-role")))
    .filter(
      (entry): entry is { path: string; start: number } => !!entry && entry.start > currentStart,
    )
    .sort((left, right) => left.start - right.start);
  return { candidates: rows, next: nextOptions[0], empty: rows.length === 0, invalidRows };
}

function labeledValue($: ReturnType<typeof load>, root: any, label: string): string {
  for (const row of root.find("table tr").toArray()) {
    const cells = $(row).find("td,th").toArray();
    for (let index = 0; index < cells.length - 1; index += 1) {
      if (
        clean($(cells[index]).text()).toLocaleLowerCase("pt-BR") ===
        label.toLocaleLowerCase("pt-BR")
      )
        return clean($(cells[index + 1]).text());
    }
  }
  return "";
}

function detailRecord(
  capture: Capture,
  candidate: Candidate,
  capturedAt: string,
): { event: MonitorEvent; warnings: string[]; retry: boolean } {
  const $ = load(decoded(capture));
  const content = $("#divConteudo");
  if (!content.length) throw new Error("Conteúdo do cadastro oficial da ALERJ ausente.");
  const officialId = labeledValue($, content, "Código");
  if (officialId !== candidate.id)
    throw new Error(`Identificador oficial divergente: esperado ${candidate.id}.`);
  const contentText = clean(content.text());
  const ementaMatch = contentText.match(
    /EMENTA:\s*([\s\S]*?)(?=\s*(?:Autor(?:\(es\))?:?|Código|Protocolo|A ASSEMBLEIA|RESOLVE:)|$)/i,
  );
  const summary = clean(ementaMatch?.[1]) || candidate.listEmenta;
  const publishedText = labeledValue($, content, "Publicação");
  const detailDate = parseDay(publishedText);
  const warnings: string[] = [];
  if (!summary) warnings.push(`Ementa ausente ou não extraível em ${candidate.id}.`);
  if (candidate.listDate && detailDate && candidate.listDate !== detailDate)
    warnings.push(
      `Data de publicação divergente na ficha ${candidate.id}; prevalece a data da ficha.`,
    );
  const bodyContent = content.clone();
  bodyContent.find("script,style,noscript,form,a,footer").remove();
  bodyContent.find("br").replaceWith("\n");
  bodyContent.find("p,div,table,tr,li").each((_, element) => {
    $(element).append("\n");
  });
  let body = bodyContent
    .text()
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const retry = body.length > MAX_TEXT_CHARS;
  if (retry) {
    body = body.slice(0, MAX_TEXT_CHARS);
    warnings.push(`Texto integral da ALERJ excede 2 MB; o cadastro permanece na fila de revisão.`);
  }
  if (!body) warnings.push(`Texto integral sem conteúdo extraível em ${candidate.id}.`);
  const title = contentText.match(/PROJETO DE LEI\s*N[º°o]\s*([\d/]+)/i)?.[1];
  const url = capture.url;
  const evidence: NonNullable<MonitorEvent["evidence"]> = {
    sourceUrl: url,
    capturedAt,
    contentType: capture.contentType,
    contentSha256: digest(capture.bytes),
  };
  evidence.rawContentBase64 = capture.bytes.toString("base64");
  const event: MonitorEvent = {
    sourceEventId: `proposal:${candidate.id}`,
    subjectId: candidate.id,
    kind: "proposal",
    title: title ? `Projeto de Lei ${title}` : `Projeto de Lei RJ ${candidate.id}`,
    url,
    summary,
    body,
    ...(detailDate || candidate.listDate ? { occurredOn: detailDate || candidate.listDate } : {}),
    rawPayload: {
      sourceUrl: url,
      listSourceUrl: candidate.listUrl,
      listSha256: candidate.listSha256,
      officialRegistrationId: candidate.id,
      detailPath: candidate.detailPath,
      listRowHtml: candidate.rowHtml,
      listing: {
        ementa: candidate.listEmenta,
        publicationDate: candidate.listDate,
        author: candidate.author,
      },
      record: { id: officialId, title, ementa: summary, publicationDate: publishedText },
    },
    evidence,
    ...(warnings.length ? { coverageWarnings: warnings } : {}),
  };
  return { event, warnings, retry };
}

function listingEvent(candidate: Candidate, capturedAt: string, warning: string): MonitorEvent {
  const url = wrapperUrl(candidate.detailPath).href;
  return {
    sourceEventId: `proposal:${candidate.id}`,
    subjectId: candidate.id,
    kind: "proposal",
    title: `Projeto de Lei RJ ${candidate.id}`,
    url,
    summary: candidate.listEmenta,
    body: "",
    ...(candidate.listDate ? { occurredOn: candidate.listDate } : {}),
    rawPayload: {
      sourceUrl: candidate.listUrl,
      capturedAt,
      listSha256: candidate.listSha256,
      officialRegistrationId: candidate.id,
      detailPath: candidate.detailPath,
      listRowHtml: candidate.rowHtml,
      listing: {
        ementa: candidate.listEmenta,
        publicationDate: candidate.listDate,
        author: candidate.author,
      },
    },
    coverageWarnings: [warning],
  };
}

function warningText(warnings: string[]): string {
  const values = [...new Set(warnings.filter(Boolean))];
  return [
    ...values.slice(0, 12),
    ...(values.length > 12 ? [`${values.length - 12} avisos adicionais omitidos.`] : []),
  ].join(" ");
}

export async function collectRjSource(
  input: Input,
  fetcher: FetchLike = fetch,
  limits: { maxItems?: number; maxPages?: number } = {},
): Promise<MonitorSourceResponse> {
  let recovery: RjRecovery;
  let nowDate: Date;
  let today: string;
  try {
    const sourceCheckpoint = input.state?.sourceCheckpoint;
    const state = sourceCheckpoint
      ? { ...input.state, sourceCheckpoint: decodeSourceCheckpoint(sourceCheckpoint) }
      : input.state;
    recovery = openSourceRecovery("rj", { ...input, state }) as RjRecovery;
    nowDate = new Date(input.now);
    if (!Number.isFinite(nowDate.getTime())) throw new Error("Relógio de coleta inválido.");
    today = saoPauloDay(new Date(collectionWindowEnd(input)));
    if (recovery.page > 99_999_999)
      throw new Error("Start de retomada da ALERJ excede o limite oficial observado.");
  } catch (error) {
    return {
      status: "error",
      events: [],
      error: error instanceof Error ? error.message : "Checkpoint da ALERJ inválido.",
    };
  }
  if (!recovery.pending.every(validRecoveryTask))
    return {
      status: "error",
      events: [],
      error: "Tarefa pendente ALERJ fora do contrato; checkpoint anterior preservado.",
    };
  if (!recovery.today || recovery.today.day !== today)
    recovery.today = { day: today, page: 0, seen: [], complete: false };
  if (!["today", "history"].includes(recovery.nextLane || "today")) recovery.nextLane = "today";
  const cutoff = shiftDay(recovery.from, -1);
  const capturedAt = nowDate.toISOString();
  const maxItems = Math.min(MAX_ITEMS, Math.max(1, Math.floor(limits.maxItems ?? MAX_ITEMS)));
  const maxPages = Math.min(MAX_PAGES, Math.max(1, Math.floor(limits.maxPages ?? MAX_PAGES)));
  const warnings = [LIMITATION, MOVEMENT_LIMITATION];
  const fetchBounded = boundedSourceFetch(fetcher, 450, 120_000);
  const pendingIds = new Set(recovery.pending.map((task) => task.id));
  let queueFull = false;
  let anyListReadable = false;

  const enqueuePage = (parsed: ReturnType<typeof parseListPage>, capture: Capture) => {
    for (const candidate of parsed.candidates) {
      if (!candidate.listDate)
        warnings.push(
          `Data de publicação ausente ou inválida para o cadastro ${candidate.id}; tarefa mantida na faixa diária.`,
        );
      if (!candidate.listEmenta)
        warnings.push(`Ementa ausente na listagem do cadastro ${candidate.id}.`);
      if (candidate.listDate && candidate.listDate > today) {
        warnings.push(
          `Data futura fora da janela atual no cadastro ${candidate.id}; registro não enfileirado.`,
        );
        continue;
      }
      if (candidate.listDate && candidate.listDate < cutoff) continue;
      const lane: RjLane =
        !candidate.listDate || candidate.listDate === today ? "today" : "history";
      const seen = lane === "today" ? recovery.today!.seen : recovery.seen;
      if (seen.includes(candidate.id)) continue;
      const taskId = `proposal:${candidate.id}`;
      if (pendingIds.has(taskId)) {
        seen.push(candidate.id);
        continue;
      }
      if (recovery.pending.length >= 50_000) {
        queueFull = true;
        warnings.push(
          "Fila ALERJ atingiu o limite seguro; a página não avançará até haver espaço.",
        );
        continue;
      }
      seen.push(candidate.id);
      const seed: RjTaskSeed = {
        candidate: { ...candidate, listUrl: capture.url, listSha256: digest(capture.bytes) },
        lane,
      };
      recovery.pending.push({ id: taskId, seed, progress: { stage: "detail" } });
      pendingIds.add(taskId);
    }
    if (parsed.invalidRows)
      warnings.push(
        "Uma ou mais linhas da lista da ALERJ não tinham identificadores oficiais válidos; paginação será repetida.",
      );
  };

  const scanLane = async (
    lane: RjLane,
    cursor: number,
  ): Promise<{ readable: boolean; complete: boolean; nextStart: number }> => {
    let currentStart = 1;
    let readable = false;
    let pages = 0;
    const seenStarts = new Set<number>();
    const threshold = lane === "today" ? today : cutoff;
    const isOlderPage = (parsed: ReturnType<typeof parseListPage>) =>
      parsed.candidates.length > 0 &&
      !parsed.invalidRows &&
      parsed.candidates.every((row) => !!row.listDate && row.listDate < threshold);
    const fetchAndParse = async (url: URL) => {
      const capture = await read(url, fetchBounded);
      const parsed = parseListPage(capture);
      return { capture, parsed };
    };
    try {
      const first = await fetchAndParse(wrapperUrl());
      readable = true;
      anyListReadable = true;
      pages = 1;
      enqueuePage(first.parsed, first.capture);
      if (queueFull) return { readable, complete: false, nextStart: cursor };
      if (first.parsed.empty && cursor === 0) {
        warnings.push(
          "Consulta concluída: a listagem oficial da ALERJ não retornou proposições nesta página.",
        );
        return { readable, complete: true, nextStart: 0 };
      }
      if (isOlderPage(first.parsed)) return { readable, complete: true, nextStart: 0 };
      let next =
        cursor > 0 ? safeNextPath(`${LIST_VIEW}?OpenForm&Start=${cursor}`) : first.parsed.next;
      while (next) {
        if (seenStarts.has(next.start)) {
          warnings.push("A paginação da ALERJ repetiu o mesmo início; Start mantido para retry.");
          return {
            readable,
            complete: false,
            nextStart: currentStart === 1 ? next.start : currentStart,
          };
        }
        seenStarts.add(next.start);
        if (pages > 0 && pages - 1 >= maxPages) {
          warnings.push(
            `Limite local de ${maxPages} páginas ALERJ por faixa atingido; Start foi salvo para retomada.`,
          );
          return { readable, complete: false, nextStart: next.start };
        }
        currentStart = next.start;
        let page: { capture: Capture; parsed: ReturnType<typeof parseListPage> };
        try {
          page = await fetchAndParse(wrapperUrl(next.path));
        } catch {
          warnings.push(
            `Página ALERJ Start=${currentStart} falhou; o mesmo Start e as tarefas pendentes serão retomados.`,
          );
          return { readable, complete: false, nextStart: currentStart };
        }
        readable = true;
        anyListReadable = true;
        pages += 1;
        enqueuePage(page.parsed, page.capture);
        if (queueFull) return { readable, complete: false, nextStart: currentStart };
        if (page.parsed.empty) {
          warnings.push("Consulta concluída: a página oficial da ALERJ não retornou proposições.");
          return { readable, complete: true, nextStart: 0 };
        }
        if (queueFull) return { readable, complete: false, nextStart: currentStart };
        if (isOlderPage(page.parsed)) return { readable, complete: true, nextStart: 0 };
        if (!page.parsed.next) {
          warnings.push(
            `ALERJ não publicou continuação após Start=${currentStart}; a listagem permanece incompleta.`,
          );
          return { readable, complete: false, nextStart: currentStart };
        }
        next = page.parsed.next;
      }
      if (queueFull)
        return { readable, complete: false, nextStart: currentStart === 1 ? cursor : currentStart };
      if (cursor === 0 && first.parsed.next) {
        warnings.push(
          "ALERJ interrompeu a paginação sem confirmar o fim; Start foi salvo para retomada.",
        );
        return { readable, complete: false, nextStart: first.parsed.next.start };
      }
      warnings.push("ALERJ não apresentou continuação; o total de registros não foi comprovado.");
      return { readable, complete: false, nextStart: currentStart === 1 ? cursor : currentStart };
    } catch {
      warnings.push(
        lane === "today"
          ? "A primeira página da ALERJ indisponível; a faixa diária e suas pendências seguem no checkpoint."
          : "A lista oficial de Projetos de Lei da ALERJ está indisponível ou mudou de formato; Start e pendências foram preservados.",
      );
      return { readable, complete: false, nextStart: cursor };
    }
  };

  const todayCursor = recovery.today.complete ? 0 : recovery.today.page;
  recovery.today.complete = false;
  const todayResult = await scanLane("today", todayCursor);
  recovery.today.page = todayResult.complete ? 0 : todayResult.nextStart;
  recovery.today.complete = todayResult.complete;

  let historyResult: { readable: boolean; complete: boolean; nextStart: number } | undefined;
  if (recovery.historyCompletedThrough !== today) {
    historyResult = await scanLane("history", recovery.page);
    recovery.page = historyResult.complete ? 0 : historyResult.nextStart;
    recovery.listingComplete = historyResult.complete;
    if (historyResult.complete) recovery.historyCompletedThrough = recovery.through;
  } else {
    recovery.listingComplete = true;
  }

  const available = recovery.pending;
  const ordered: SourceRecoveryTask[] = [];
  let lane: RjLane = recovery.nextLane === "history" ? "history" : "today";
  const wanted = Math.min(maxItems, available.length);
  while (ordered.length < wanted) {
    let index = available.findIndex((task) => (task.seed as RjTaskSeed).lane === lane);
    if (index < 0) {
      lane = lane === "today" ? "history" : "today";
      index = available.findIndex((task) => (task.seed as RjTaskSeed).lane === lane);
    }
    if (index < 0) break;
    ordered.push(available.splice(index, 1)[0]);
    lane = lane === "today" ? "history" : "today";
  }
  recovery.nextLane = lane;
  if (recovery.pending.length)
    warnings.push(`ALERJ mantém ${recovery.pending.length} detalhes na fila fair de retry.`);

  const results = await mapLimit(ordered, 4, async (task) => {
    const seed = task.seed as RjTaskSeed;
    const { candidate } = seed;
    try {
      if (!safeRecordPath(candidate.detailPath))
        throw new Error("Rota de detalhe fora do contrato oficial.");
      const url = wrapperUrl(candidate.detailPath);
      const capture = await read(url, fetchBounded);
      const detail = detailRecord(capture, candidate, capturedAt);
      warnings.push(...detail.warnings);
      return { taskId: task.id, event: detail.event, retry: detail.retry };
    } catch {
      warnings.push(
        `Ficha oficial ausente, inválida ou divergente para o cadastro ${candidate.id}; ementa da lista preservada e retry pendente.`,
      );
      return {
        taskId: task.id,
        event: listingEvent(
          candidate,
          capturedAt,
          "Inteiro teor da ficha não foi validado contra o identificador oficial do cadastro.",
        ),
        retry: true,
      };
    }
  });
  const failed = new Set(results.filter((result) => result.retry).map((result) => result.taskId));
  recovery.pending.push(...ordered.filter((task) => failed.has(task.id)));
  if (
    !anyListReadable &&
    !input.state?.sourceCheckpoint &&
    !input.state?.lastSuccessAt &&
    !input.state?.baselineAt
  ) {
    return {
      status: "error",
      events: [],
      error: "Lista oficial de Projetos de Lei da ALERJ indisponível.",
    };
  }
  const warning = warningText(warnings);
  let sourceCheckpoint: string;
  try {
    sourceCheckpoint = encodeSourceCheckpoint(finishSourceRecovery(recovery, true));
  } catch {
    return {
      status: "error",
      events: [],
      error: "Checkpoint ALERJ excedeu o limite seguro; checkpoint anterior preservado.",
    };
  }
  return {
    status: "partial",
    events: results.map((result) => result.event),
    sourceCheckpoint,
    warning,
  };
}

export const rjMonitorSource: MonitorSource = {
  id: "rj",
  collect: collectRjSource,
};
