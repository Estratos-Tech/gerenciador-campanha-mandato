import { createHash } from "node:crypto";
import { load } from "cheerio";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import {
  mapLimit,
  type MonitorEvent,
  type MonitorSource,
  type MonitorSourceResponse,
} from "./legislative-monitor-core";
import {
  boundedSourceFetch,
  collectionWindowEnd,
  finishSourceRecovery,
  openSourceRecovery,
  readSourceBytes,
  type SourceRecovery,
  type SourceRecoveryTask,
} from "./legislative-monitor-recovery";

type Input = Parameters<MonitorSource["collect"]>[0];
type Limits = { maxItems?: number; maxPages?: number; maxRequests?: number };
type Capture = { bytes: Buffer; url: string; contentType: string };
const PE = "https://dadosabertos.alepe.pe.gov.br/api/v1/proposicoes/projetos/";
const MAX_BYTES = 15_000_000;
const clean = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const numeric = (v: unknown): string | undefined =>
  /^[1-9]\d{0,17}$/.test(String(v ?? "")) ? String(v) : undefined;
const array = (v: any): any[] => (v === undefined || v === "" ? [] : Array.isArray(v) ? v : [v]);
const digest = (v: string | Buffer) => createHash("sha256").update(v).digest("hex");
const itemLimit = (limits: Limits) => Math.max(1, Math.floor(limits.maxItems ?? 100));
const pageLimit = (limits: Limits) => Math.max(1, Math.floor(limits.maxPages ?? 5));

function year(input: Input): string {
  const now = new Date(collectionWindowEnd(input));
  if (!Number.isFinite(now.getTime())) throw Error("Relógio de coleta inválido.");
  return new Intl.DateTimeFormat("en", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(
    now,
  );
}
function day(value: unknown, warnings: Set<string>): string | undefined {
  const match = clean(value).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : "";
  if (
    iso &&
    Number.isFinite(Date.parse(`${iso}T00:00:00Z`)) &&
    new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso
  )
    return iso;
  warnings.add("Data oficial ausente ou inválida; nenhum horário foi fabricado.");
  return undefined;
}
async function read(url: string, fetcher: typeof fetch): Promise<Capture> {
  const response = await fetcher(url, {
    headers: { Accept: "application/xml,text/html,application/pdf,text/plain" },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  const bytes = await readSourceBytes(response, MAX_BYTES);
  return { bytes, url, contentType: response.headers.get("content-type") || "" };
}
function decoded(capture: Capture): string {
  const charset = /charset=["']?([^\s;"']+)/i.exec(capture.contentType)?.[1] || "utf-8";
  return new TextDecoder(charset, { fatal: true }).decode(capture.bytes);
}
function evidence(
  capture: Capture,
  now: string,
  warnings: Set<string>,
): NonNullable<MonitorEvent["evidence"]> {
  const result: NonNullable<MonitorEvent["evidence"]> = {
    sourceUrl: capture.url,
    capturedAt: now,
    contentType: capture.contentType,
    contentSha256: digest(capture.bytes),
  };
  if (capture.bytes.length <= 250_000) result.rawContentBase64 = capture.bytes.toString("base64");
  else warnings.add("Artefato acima do limite bruto inline; hash e URL preservados.");
  return result;
}
function xml(capture: Capture): any {
  const content = decoded(capture);
  if (/<!DOCTYPE|<!ENTITY/i.test(content) || XMLValidator.validate(content) !== true)
    throw Error("XML inválido ou DTD não permitido.");
  return new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    parseAttributeValue: false,
  }).parse(content);
}
function bodyText(value: unknown): string {
  if (typeof value !== "string") return "";
  if (!/<[a-z][\s\S]*>/i.test(value)) return clean(value);
  const $ = load(value);
  $("script,style,noscript,template").remove();
  return clean($("body").text());
}
function movement(
  base: Omit<MonitorEvent, "sourceEventId" | "kind">,
  date: unknown,
  content: string,
  warnings: Set<string>,
): MonitorEvent {
  warnings.add(
    "Histórico sem identificador oficial por movimento: chave derivada de data e conteúdo; repetições idênticas podem ser indistinguíveis.",
  );
  const occurredOn = day(date, warnings);
  return {
    ...base,
    sourceEventId: `movement:derived:${digest(JSON.stringify([clean(date), content]))}`,
    kind: "movement",
    content,
    ...(occurredOn ? { occurredOn } : {}),
    rawPayload: {
      ...(base.rawPayload as object),
      movement: { date: clean(date), content, identity: "derived-date-content" },
    },
  };
}
function partial(events: MonitorEvent[], warnings: Set<string>): MonitorSourceResponse {
  const unique = new Map(events.map((e) => [`${e.subjectId}:${e.sourceEventId}`, e]));
  const coverageWarnings = [...warnings];
  return {
    status: "partial",
    events: [...unique.values()].map((e) => ({ ...e, coverageWarnings })),
    warning: coverageWarnings.join(" "),
  };
}

/** Official annual XML listing and number/year detail; historical movement discovery is unproven. */
export async function collectPeSource(
  input: Input,
  fetcher: typeof fetch = fetch,
  limits: Limits = {},
): Promise<MonitorSourceResponse> {
  const warnings = new Set([
    "Consulta anual PE; movimentos de matérias de anos anteriores fora da lista não têm descoberta incremental comprovada.",
    "Datas da fonte têm precisão diária; publicação não comprova horário de apresentação.",
    "Detalhe PE sem docid: associação por número, ano e ementa concordante com a lista.",
  ]);
  let recovery: SourceRecovery;
  let annualYear: string;
  const boundedFetch = boundedSourceFetch(fetcher, limits.maxRequests);
  try {
    recovery = openSourceRecovery("pe", input);
    annualYear =
      recovery.page > 0 &&
      typeof (recovery as SourceRecovery & { annualYear?: string }).annualYear === "string"
        ? (recovery as SourceRecovery & { annualYear: string }).annualYear
        : year(input);
    if (!recovery.listingComplete) {
      const url = `${PE}?${new URLSearchParams({ ano: annualYear, formato: "xml" })}`;
      const root = xml(await read(url, boundedFetch));
      if (!Object.hasOwn(root, "projetos")) throw Error("Raiz anual inesperada.");
      const candidates = array(root.projetos?.projeto);
      if (
        candidates.some(
          (r) =>
            !numeric(r?.["@_docid"]) || !numeric(r?.["@_numero"]) || r?.["@_ano"] !== annualYear,
        )
      )
        throw Error("Identidade anual inválida.");
      const existing = new Map(recovery.pending.map((task) => [task.id, task]));
      for (const item of new Map(candidates.map((r) => [r["@_docid"], r])).values()) {
        const id = String(item["@_docid"]);
        if (!recovery.seen.includes(id)) recovery.seen.push(id);
        const taskId = `detail:${id}`;
        const prior = existing.get(taskId);
        const task: SourceRecoveryTask = {
          id: taskId,
          seed: { item, annualYear },
          progress: prior?.progress || {},
        };
        if (prior) recovery.pending[recovery.pending.indexOf(prior)] = task;
        else recovery.pending.push(task);
      }
      recovery.listingComplete = true;
    }
    (recovery as SourceRecovery & { annualYear?: string }).annualYear = annualYear;
  } catch {
    if (!recovery! || (!recovery.seen.length && !recovery.pending.length))
      return {
        status: "error",
        events: [],
        error: "Lista anual PE indisponível ou XML inválido; não equivale a resposta vazia.",
      };
    warnings.add("Lista anual PE interrompida; fila anterior preservada para retomada.");
  }
  const selected = recovery.pending.slice(0, itemLimit(limits));
  const batches = await mapLimit(selected, 4, async (task) => {
    try {
      const item = task.seed.item;
      const url = `${PE}?${new URLSearchParams({ numero: item["@_numero"], ano: item["@_ano"] })}`;
      const capture = await read(url, boundedFetch);
      const detail = xml(capture).projeto;
      // The detail XML has no docid; reject disagreement instead of attaching another text.
      if (!detail || !clean(item["@_ementa"]) || clean(detail.ementa) !== clean(item["@_ementa"]))
        throw Error("Detalhe divergente.");
      const body = [
        bodyText(detail.materia || detail.materiaHtml),
        bodyText(detail.justificativa || detail.justificativaHtml),
      ]
        .filter(Boolean)
        .join("\n");
      if (!body) warnings.add("Inteiro teor PE ausente ou sem corpo extraível.");
      const occurredOn = day(detail.dataPublicacao, warnings);
      const base = {
        subjectId: item["@_docid"],
        title: `${clean(item["@_tipo"])} ${item["@_numero"]}/${item["@_ano"]}`,
        url,
        summary: clean(detail.ementa),
        body,
        evidence: evidence(capture, input.now, warnings),
        rawPayload: { sourceUrl: url, listing: item, detail },
      };
      const events: MonitorEvent[] = [
        {
          ...base,
          sourceEventId: `proposal:${base.subjectId}`,
          kind: "proposal",
          ...(occurredOn ? { occurredOn } : {}),
        },
      ];
      for (const event of array(detail.historico?.evento)) {
        const action = bodyText(event?.acao);
        if (action) events.push(movement(base, event["@_data"], action, warnings));
      }
      return { events, retry: !body };
    } catch {
      warnings.add(
        "Detalhe PE indisponível ou divergente; corpo não atribuído à proposição e tarefa preservada.",
      );
      return { events: [], retry: true };
    }
  });
  const retrying = batches.flatMap((batch, index) => (batch.retry ? [selected[index]] : []));
  recovery.pending = [...recovery.pending.slice(selected.length), ...retrying];
  if (recovery.pending.length)
    warnings.add(
      "Fila de detalhes PE permanece para o próximo ciclo; nenhum item pendente foi descartado.",
    );
  return {
    ...partial(
      batches.flatMap((batch) => batch.events),
      warnings,
    ),
    sourceCheckpoint: finishSourceRecovery(recovery),
  };
}

export const peMonitorSource: MonitorSource = { id: "pe", collect: collectPeSource };

const HTML_HOUSES = {
  AP: {
    origin: "https://elegis.al.ap.leg.br",
    list: "/portal/proposicoes",
    detail: (id: string) => `/portal/proposicao/${id}`,
    filePrefix: "/storage/proposicoes/",
  },
  MT: {
    origin: "https://www.al.mt.gov.br",
    list: "/proposicao",
    detail: (id: string) => `/proposicao/cpdoc/${id}/visualizar`,
    filePrefix: "/storage/webdisco/cp/",
  },
};
type HtmlUf = keyof typeof HTML_HOUSES;

function html(capture: Capture) {
  if (!/text\/html|application\/xhtml\+xml/i.test(capture.contentType))
    throw Error("Formato HTML inesperado.");
  return load(decoded(capture));
}
function listUrl(uf: HtmlUf, annualYear: string, page: number): string {
  const house = HTML_HOUSES[uf];
  const query = new URLSearchParams({
    [uf === "AP" ? "ano" : "almt_form_proposicao_search_proposicao[ano]"]: annualYear,
    page: String(page),
  });
  return `${house.origin}${house.list}?${query}`;
}
async function pdfArtifact(
  href: string,
  uf: HtmlUf,
  fetcher: typeof fetch,
  now: string,
  warnings: Set<string>,
) {
  const house = HTML_HOUSES[uf];
  let url: URL;
  try {
    url = new URL(href, house.origin);
    if (
      !href ||
      url.origin !== house.origin ||
      url.username ||
      url.password ||
      !url.pathname.startsWith(house.filePrefix) ||
      !/\.pdf$/i.test(url.pathname)
    )
      throw Error("URL de artefato não comprovada.");
  } catch {
    warnings.add("Documento PDF ausente ou fora da rota comprovada; inteiro teor parcial.");
    return { body: "", retry: true };
  }
  let capture: Capture;
  try {
    capture = await read(url.href, fetcher);
  } catch {
    warnings.add(
      "Documento PDF indisponível; tarefa preservada para retomada e inteiro teor parcial.",
    );
    return { body: "", retry: true };
  }
  const artifactEvidence = evidence(capture, now, warnings);
  try {
    if (capture.bytes.subarray(0, 5).toString("ascii") !== "%PDF-")
      throw Error("Resposta não é PDF.");
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: new Uint8Array(capture.bytes) });
    let body: string;
    try {
      body = (await parser.getText()).pages
        .map((p) => p.text)
        .join("\n")
        .trim();
    } finally {
      await parser.destroy();
    }
    if (body.replace(/[^\p{L}]/gu, "").length < 20) {
      warnings.add("PDF sem texto suficiente; OCR não executado e inteiro teor não confirmado.");
      return { body: "", evidence: artifactEvidence, retry: true };
    }
    return { body, evidence: artifactEvidence, retry: false };
  } catch {
    warnings.add(
      "Documento PDF ilegível ou não confirmado; tarefa preservada para nova tentativa.",
    );
    return { body: "", retry: true };
  }
}

async function collectHtmlSource(
  uf: HtmlUf,
  input: Input,
  fetcher: typeof fetch,
  limits: Limits,
): Promise<MonitorSourceResponse> {
  const house = HTML_HOUSES[uf];
  const warnings = new Set([
    `Consulta anual ${uf} de páginas HTML; movimentos de matérias antigas fora da enumeração não têm descoberta incremental comprovada.`,
    "Datas diárias e histórico sem ID por movimento limitam o aceite; não foi inferida hora oficial.",
  ]);
  if (uf === "MT")
    warnings.add(
      "MT: recorte de projetos em tramitação; enumeração de matérias encerradas não comprovada.",
    );
  let recovery: SourceRecovery;
  let annualYear: string;
  const boundedFetch = boundedSourceFetch(fetcher, limits.maxRequests);
  try {
    recovery = openSourceRecovery(uf.toLocaleLowerCase("en-US"), input);
    annualYear =
      recovery.page > 0 &&
      typeof (recovery as SourceRecovery & { annualYear?: string }).annualYear === "string"
        ? (recovery as SourceRecovery & { annualYear: string }).annualYear
        : year(input);
    (recovery as SourceRecovery & { annualYear?: string }).annualYear = annualYear;
  } catch {
    return {
      status: "error",
      events: [],
      error: `Checkpoint ou relógio da fonte ${uf} inválido; pendências preservadas.`,
    };
  }

  let page = recovery.page || 1;
  let pagesFetched = 0;
  try {
    while (!recovery.listingComplete && pagesFetched < pageLimit(limits)) {
      const capture = await read(listUrl(uf, annualYear, page), boundedFetch);
      const $ = html(capture);
      const found: string[] = [];
      if (uf === "AP") {
        if (!$("table").length) throw Error("Tabela de proposições AP ausente.");
        $("table tbody a[href]").each((_, a) => {
          const url = new URL($(a).attr("href")!, house.origin);
          const match = url.pathname.match(/^\/portal\/proposicao\/(\d+)$/);
          if (url.origin === house.origin && match && numeric(match[1])) found.push(match[1]);
        });
      } else {
        $('[id^="collapse-group-"]').each((_, node) => {
          const match = $(node)
            .attr("id")
            ?.match(/^collapse-group-(\d+)$/);
          if (match && numeric(match[1])) found.push(match[1]);
        });
      }
      if (!found.length && !/nenhum|n[ãa]o.{0,35}encontrad/i.test(clean($("body").text())))
        throw Error("Lista sem registros ou confirmação de vazio.");
      const known = new Set(recovery.seen);
      const queued = new Map(recovery.pending.map((task) => [task.id, task]));
      for (const value of found) {
        if (known.has(value)) continue;
        known.add(value);
        recovery.seen.push(value);
        const taskId = `proposal:${value}`;
        if (!queued.has(taskId))
          recovery.pending.push({ id: taskId, seed: { id: value, annualYear }, progress: {} });
      }
      let next = false;
      $("a[href]").each((_, a) => {
        const url = new URL($(a).attr("href")!, house.origin);
        if (
          url.origin === house.origin &&
          url.pathname === house.list &&
          url.searchParams.get("page") === String(page + 1)
        )
          next = true;
      });
      recovery.page = page + 1;
      recovery.listingComplete = !next;
      pagesFetched++;
      if (!next) break;
      page++;
    }
  } catch {
    if (!recovery.seen.length && !recovery.pending.length)
      return {
        status: "error",
        events: [],
        error: `Lista oficial ${uf} indisponível, com TLS/CAPTCHA ou formato não comprovado; não é vazio confirmado.`,
      };
    warnings.add(
      "Paginação HTML interrompida; página e tarefas confirmadas permanecem para retomada.",
    );
  }
  if (!recovery.listingComplete && pagesFetched >= pageLimit(limits))
    warnings.add(
      `Limite de ${pageLimit(limits)} páginas por execução; próxima página preservada no checkpoint.`,
    );
  const selected = recovery.pending.slice(0, itemLimit(limits));
  const batches = await mapLimit(selected, 4, async (task) => {
    try {
      const processId = String(task.seed.id);
      const url = `${house.origin}${house.detail(processId)}`;
      const capture = await read(url, boundedFetch);
      const $ = html(capture);
      let title: string, summary: string, file: string, protocol: string | undefined;
      const rows: Array<{ date: string; content: string }> = [];
      if (uf === "AP") {
        const section = $("section.app");
        title = clean(section.find("h1").first().text());
        const paragraph = (label: string) =>
          section
            .find("p")
            .filter((_, node) => clean($(node).find("strong").first().text()) === label)
            .first();
        summary = clean(paragraph("Ementa:").text()).replace(/^Ementa:\s*/, "");
        protocol = day(
          clean(paragraph("Data de Protocolo:").text()).replace(/^Data de Protocolo:\s*/, ""),
          warnings,
        );
        file = paragraph("Texto Original:").find("a[href]").first().attr("href") || "";
        section
          .find("h2")
          .filter((_, node) => clean($(node).text()) === "Movimentação da proposição")
          .next("table")
          .find("tbody tr")
          .each((_, node) => {
            const cells = $(node).find("td");
            if (cells.length >= 2)
              rows.push({ date: clean(cells.eq(0).text()), content: clean(cells.eq(1).text()) });
          });
      } else {
        title = clean($("title").text()).replace(/\s*-\s*Projeto em Tramitação\s*$/i, "");
        summary = clean($("h4.text-justify").first().text());
        const frame = $(`#proposicao-tramitacoes-${processId}`);
        if (!frame.length) throw Error("Identidade de tramitação MT divergente.");
        frame.find("div.mb-1").each((_, node) => {
          const match = clean($(node).text()).match(/^(\d{2}\/\d{2}\/\d{4})\s*-\s*(.+)$/);
          if (match) rows.push({ date: match[1], content: match[2] });
        });
        const references = $("h4")
          .filter(
            (_, node) =>
              clean($(node).text()) === "Referências para conteúdo e justificativa da proposição",
          )
          .first()
          .closest(".card-body");
        file = references.find("a[href]").first().attr("href") || "";
        warnings.add(
          "MT: data de apresentação não confirmada no detalhe; proposição emitida sem data fabricada.",
        );
      }
      if (!title || !summary) throw Error("Detalhe sem identidade ou ementa.");
      const artifact = await pdfArtifact(file, uf, boundedFetch, input.now, warnings);
      // Store the page hash, not institutional forms or their transient CSRF fields.
      const pageEvidence = {
        sourceUrl: url,
        capturedAt: input.now,
        contentSha256: digest(capture.bytes),
        contentType: capture.contentType,
      };
      const base = {
        subjectId: processId,
        title,
        summary,
        url,
        body: artifact.body,
        evidence: artifact.evidence || pageEvidence,
        rawPayload: {
          sourceUrl: url,
          pageEvidence,
          title,
          summary,
          protocol,
          artifact: artifact.evidence,
        },
      };
      const events: MonitorEvent[] = [
        {
          ...base,
          kind: "proposal",
          sourceEventId: `proposal:${processId}`,
          ...(protocol ? { occurredOn: protocol } : {}),
        },
      ];
      if (!rows.length) warnings.add("Detalhe sem histórico estruturado de movimentos na amostra.");
      for (const row of rows) events.push(movement(base, row.date, row.content, warnings));
      return { events, retry: artifact.retry };
    } catch {
      warnings.add(`Detalhe ${uf} indisponível ou divergente; processo preservado para retomada.`);
      return { events: [], retry: true };
    }
  });
  const retrying = batches.flatMap((batch, index) => (batch.retry ? [selected[index]] : []));
  recovery.pending = [...recovery.pending.slice(selected.length), ...retrying];
  if (recovery.pending.length)
    warnings.add(
      `Limite de tarefas por execução atingido; fila ${uf} mantém ${recovery.pending.length} tarefa(s) para a próxima execução.`,
    );
  return {
    ...partial(
      batches.flatMap((batch) => batch.events),
      warnings,
    ),
    sourceCheckpoint: finishSourceRecovery(recovery),
  };
}

export const collectApSource = (input: Input, fetcher: typeof fetch = fetch, limits: Limits = {}) =>
  collectHtmlSource("AP", input, fetcher, limits);
export const collectMtSource = (input: Input, fetcher: typeof fetch = fetch, limits: Limits = {}) =>
  collectHtmlSource("MT", input, fetcher, limits);
export const apMonitorSource: MonitorSource = { id: "ap", collect: collectApSource };
export const mtMonitorSource: MonitorSource = { id: "mt", collect: collectMtSource };
