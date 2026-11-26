import { createHash } from "node:crypto";
import { load } from "cheerio";
import {
  normalizeMatchText,
  type MonitorEvent,
  type MonitorSource,
  type MonitorSourceResponse,
} from "./legislative-monitor-core";
import {
  boundedSourceFetch,
  finishSourceRecovery,
  openSourceDays,
  readSourceBytes,
} from "./legislative-monitor-recovery";

type Input = Parameters<MonitorSource["collect"]>[0];
type Publication = {
  matterId: string;
  publicationId: string;
  protocol: string;
  title: string;
  category: "registro-sessao" | "ata-comissao";
  folders: string[];
};
const ORIGIN = "https://dioe.pr.gov.br";
const TYPE_ID = 10;
const MAX_BYTES = 2_000_000;
const MAX_EDITIONS = 2;
const MAX_PUBLICATIONS = 20;
const WARNING =
  "Cobertura parcial PR: registros de sessões e atas de comissões identificados no sumário do Diário Oficial da Assembleia, com retomada de datas, edições e matérias. Não cobre todas as proposições ou movimentos. A data é da publicação, sem hora oficial; não indica a realização ou conclusão da sessão ou votação.";
const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const numeric = (value: unknown): value is string =>
  typeof value === "string" && /^[1-9]\d{0,17}$/.test(value);

/** Use the official article boundaries; the PDF's two-column text is not safe to split by project keywords. */
export function parsePrDiarySummary(html: string): { items: Publication[]; warnings: string[] } {
  const $ = load(html);
  const items = new Map<string, Publication>();
  const conflicts = new Set<string>();
  const warnings = new Set<string>();
  if ($("ul#tree").length !== 1)
    return { items: [], warnings: ["Sumário oficial de matérias ausente ou ambíguo."] };
  $("ul#tree a.linkMateria").each((_, link) => {
    const element = $(link);
    const folders = element
      .parents("li")
      .toArray()
      .reverse()
      .map((parent) => clean($(parent).children("span.folder").first().text()))
      .filter(Boolean);
    const normalized = folders.map(normalizeMatchText);
    const last = normalized[normalized.length - 1];
    const category =
      normalized[0] === "sessoes plenarias" && last === "sessao - alep"
        ? "registro-sessao"
        : normalized[0] === "processo legislativo" &&
            ["comissoes permanentes", "comissoes temporarias"].includes(normalized[1]) &&
            last === "ata - alep"
          ? "ata-comissao"
          : undefined;
    if (!category) return;
    const matterId = element.attr("identificador");
    const publicationId = element.attr("data-id");
    const protocol = element.attr("data-protocolo") || "";
    const title = clean(element.text());
    if (
      !numeric(matterId) ||
      !numeric(publicationId) ||
      element.attr("data-materia-id") !== matterId ||
      !/^[1-9]\d{0,8}\/\d{4}$/.test(protocol) ||
      !title.startsWith(`#${protocol} - `)
    ) {
      warnings.add("Matéria legislativa sem identidade oficial consistente; item omitido.");
      return;
    }
    if (conflicts.has(publicationId)) return;
    const item: Publication = { matterId, publicationId, protocol, title, category, folders };
    const previous = items.get(publicationId);
    if (previous && JSON.stringify(previous) !== JSON.stringify(item)) {
      items.delete(publicationId);
      conflicts.add(publicationId);
      warnings.add("Identidade de publicação conflitante no sumário; item omitido.");
      return;
    }
    items.set(publicationId, item);
  });
  return { items: [...items.values()], warnings: [...warnings] };
}

async function read(path: string, fetcher: typeof fetch) {
  const url = new URL(path, ORIGIN);
  if (url.origin !== ORIGIN || url.username || url.password) throw Error("Origem não oficial.");
  const response = await fetcher(url, {
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    headers: { Accept: "application/json,text/html" },
  });
  if (!response.ok) throw Error("Fonte indisponível.");
  const bytes = await readSourceBytes(response, MAX_BYTES);
  return bytes;
}

export async function collectPrDiarySource(
  input: Input,
  fetcher: typeof fetch = fetch,
): Promise<MonitorSourceResponse> {
  const now = new Date(input.now);
  if (!Number.isFinite(+now))
    return { status: "error", events: [], error: "Instante de coleta PR inválido." };
  const calendar = openSourceDays("diario-pr", input),
    recovery = calendar.recovery;
  fetcher = boundedSourceFetch(fetcher, 150, 120_000);
  const warnings = new Set([WARNING]);
  const events = new Map<string, MonitorEvent>();
  const known = new Set(recovery.seen),
    queued = new Set(recovery.pending.map((task) => task.id)),
    readDays = new Set<string>();
  let lists = 0;
  for (const iso of calendar.days) {
    const formatted = iso.split("-").reverse().join("/");
    const listPath = `/apifront/portal/edicoes/edicoes_from_data/${iso}.json?tipoEdicao=${TYPE_ID}`;
    try {
      const list = JSON.parse((await read(listPath, fetcher)).toString("utf8"));
      if (list.erro !== false || list.data !== iso || !Array.isArray(list.itens))
        throw Error("Listagem inesperada.");
      lists += 1;
      readDays.add(iso);
      for (const edition of list.itens) {
        if (
          !Number.isSafeInteger(edition?.id) ||
          edition.id < 1 ||
          !Number.isSafeInteger(edition.numero) ||
          edition.numero < 1 ||
          edition.data !== formatted ||
          edition.tipo_edicao_id !== TYPE_ID ||
          typeof edition.tipo_edicao_nome !== "string" ||
          normalizeMatchText(edition.tipo_edicao_nome) !== "diario oficial da assembleia"
        ) {
          warnings.add("Edição sem metadados legislativos consistentes; data permanece pendente.");
          readDays.delete(iso);
          continue;
        }
        const key = `edition:${edition.id}`;
        if (!known.has(key) && !queued.has(key)) {
          recovery.pending.push({ id: key, seed: { edition, iso, kind: "edition" }, progress: {} });
          queued.add(key);
        }
        known.add(key);
      }
    } catch {
      warnings.add(`Consulta oficial PR indisponível ou inválida em ${formatted}.`);
    }
  }
  calendar.finish(readDays);
  const editionTasks = recovery.pending
    .filter((task) => task.seed.kind === "edition")
    .slice(0, MAX_EDITIONS);
  const editionKeys = new Set(editionTasks.map((task) => task.id));
  recovery.pending = recovery.pending.filter((task) => !editionKeys.has(task.id));
  for (const task of editionTasks) {
    const { edition, iso } = task.seed;
    try {
      const summaryPath = `/portal/visualizacoes/view_html_diario/${edition.id}`;
      const summary = await read(summaryPath, fetcher);
      const parsed = parsePrDiarySummary(summary.toString("utf8"));
      parsed.warnings.forEach((warning) => warnings.add(warning));
      if (parsed.warnings.length) recovery.pending.push(task);
      const summarySha256 = createHash("sha256").update(summary).digest("hex");
      for (const publication of parsed.items) {
        const key = `publication:${edition.id}:${publication.publicationId}`;
        if (!queued.has(key) && !known.has(key)) {
          recovery.pending.push({
            id: key,
            seed: { kind: "publication", edition, publication, iso, summaryPath, summarySha256 },
            progress: {},
          });
          queued.add(key);
        }
      }
    } catch {
      recovery.pending.push(task);
      warnings.add("Sumário oficial PR indisponível ou inválido; edição retida.");
    }
  }
  const publicationTasks = recovery.pending
    .filter((task) => task.seed.kind === "publication")
    .slice(0, MAX_PUBLICATIONS);
  const publicationKeys = new Set(publicationTasks.map((task) => task.id));
  recovery.pending = recovery.pending.filter((task) => !publicationKeys.has(task.id));
  for (const task of publicationTasks) {
    const { edition, publication, iso, summaryPath, summarySha256 } = task.seed;
    const path = `/apifront/portal/edicoes/publicacoes_ver_conteudo/${publication.matterId}/${edition.id}`;
    try {
      const raw = await read(path, fetcher);
      const $ = load(raw.toString("utf8"));
      $("script,style,noscript,nav,header,footer").remove();
      const sections = $("body div").filter((_, element) =>
        /^WordSection\d+$/.test($(element).attr("class") || ""),
      );
      const body = clean(
        sections
          .toArray()
          .map((section) => $(section).text())
          .join("\n"),
      );
      if (!sections.length || body.length < 30 || body.length > 2_000_000)
        throw Error("Corpo sem delimitação confirmada ou acima do orçamento.");
      const sourceEventId = `diario:${edition.id}:publicacao:${publication.publicationId}`;
      const url = new URL(path, ORIGIN).href;
      events.set(sourceEventId, {
        sourceEventId,
        subjectId: `protocolo:${publication.protocol}`,
        kind: "publication",
        title: body.slice(0, 240),
        url,
        body,
        occurredOn: iso,
        coverageWarnings: [WARNING],
        rawPayload: {
          edition,
          publication,
          summaryUrl: new URL(summaryPath, ORIGIN).href,
          summarySha256,
        },
        evidence: {
          sourceUrl: url,
          capturedAt: input.now,
          contentSha256: createHash("sha256").update(raw).digest("hex"),
          rawContentBase64: raw.toString("base64"),
          contentType: "text/html",
        },
      });
      known.add(task.id);
    } catch {
      recovery.pending.push(task);
      warnings.add(
        "Conteúdo individual PR indisponível ou sem delimitação confirmada; matéria retida.",
      );
    }
  }
  recovery.seen = [...known];
  if (recovery.pending.length)
    warnings.add(`${recovery.pending.length} edição(ões)/matéria(s) PR permanecem na retomada.`);
  return lists || events.size || recovery.pending.length
    ? {
        status: "partial",
        events: [...events.values()],
        sourceCheckpoint: finishSourceRecovery(recovery, true),
        warning: [...warnings].join(" "),
      }
    : { status: "error", events: [], error: "Listagens oficiais PR indisponíveis ou inválidas." };
}

export const prDiaryMonitorSource: MonitorSource = {
  id: "diario-pr",
  collect: (input) => collectPrDiarySource(input),
};
