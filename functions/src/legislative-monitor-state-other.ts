import { createHash } from "node:crypto";
import { load } from "cheerio";
import {
  mapLimit,
  type MonitorEvent,
  type MonitorSource,
  type MonitorSourceResponse,
} from "./legislative-monitor-core";
import {
  boundedSourceFetch,
  finishSourceRecovery,
  openSourceRecovery,
  readSourceBytes,
  type SourceRecovery,
} from "./legislative-monitor-recovery";

type CollectionInput = Parameters<MonitorSource["collect"]>[0];
type CeRecovery = SourceRecovery & {
  firstPageHash?: string;
  scanHashes?: string[];
  catalogIds?: string[];
  recordRevisions?: string[];
};

type FetchLike = typeof fetch;
type CeMovement = { occurredOn?: string; description: string; ordinal: number };
type CeRecord = {
  subjectId: string;
  proposalId: string;
  title: string;
  summary: string;
  occurredOn?: string;
  documentUrl?: string;
  rawDocumentHref?: string;
  rejectedDocumentUrl?: boolean;
  sourcePageUrl: string;
  rawRecordHtml: string;
  movements: CeMovement[];
};
type OfficialDocument = { body: string; evidence: NonNullable<MonitorEvent["evidence"]> };

const CE_ORIGIN = "https://www2.al.ce.gov.br";
const CE_LIST_PATH = "/legislativo/proposicoes/numero.php";
const MAX_PAGES = 150;
const MAX_DOCUMENTS = 30;
const MAX_BYTES = 15_000_000;
const REQUEST_TIMEOUT_MS = 20_000;
const PAGE_CONCURRENCY = 4;

const text = (value: unknown) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const sha256 = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");

function parseOfficialDate(value: string): string | undefined {
  const match = value.trim().match(/^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/);
  if (!match) return undefined;
  const [, day, month, rawYear] = match;
  const year = rawYear.length === 2 ? `20${rawYear}` : rawYear;
  const iso = `${year}-${month}-${day}`;
  const parsed = new Date(`${iso}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso
    ? iso
    : undefined;
}

function pageUrl(page: number): string {
  const url = new URL(CE_LIST_PATH, CE_ORIGIN);
  url.search = new URLSearchParams({
    nome: "31_legislatura",
    tabela: "projeto_lei",
    opcao: "T",
    absolutepage: String(page),
  }).toString();
  return url.href;
}

async function fetchPage(
  url: string,
  fetcher: FetchLike,
): Promise<{ html: Buffer; page: number; pages: number; total: number; records: CeRecord[] }> {
  const response = await fetcher(url, {
    headers: { Accept: "text/html" },
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const html = await readSourceBytes(response, MAX_BYTES);

  const $ = load(html);
  const pageText = $("body").text().replace(/\s+/g, " ");
  const pageMatch = pageText.match(/\bP[aá]gina\s+(\d+)\s+de\s+(\d+)/i);
  const totalMatch = pageText.match(/Exibindo\s+registros\s+\d+\s+[aá]\s+\d+\s+\(de\s+(\d+)\)/i);
  const requestedPage = Number(new URL(url).searchParams.get("absolutepage"));
  if (!pageMatch || !totalMatch || Number(pageMatch[1]) !== requestedPage)
    throw new Error("Metadados de paginação da ALECE não reconhecidos.");

  const records = $("body > center")
    .toArray()
    .flatMap((wrapper) => {
      const block = $(wrapper);
      const tables = block.find("table").toArray();
      const header = tables.find((table) =>
        $(table).children("tbody").children("tr").first().text().includes("Nº do Proj."),
      );
      if (!header) return [];
      const headerText = $(header).text().replace(/\s+/g, " ").trim();
      const number = headerText.match(/Nº\s*do\s*Proj\.?\s*:\s*(\d+)\s*\/\s*(\d{2}|\d{4})/i);
      if (!number) return [];
      const [, rawNumber, rawYear] = number;
      const year = rawYear.length === 2 ? `20${rawYear}` : rawYear;
      const numberLabel = `${rawNumber}/${year}`;
      const subjectId = `PL:${numberLabel}`;
      const entry = headerText.match(/Entrada\s*:\s*(\d{2}\.\d{2}\.(?:\d{4}|\d{2}))(?!\d)/i)?.[1];
      const ementaTable = tables.find(
        (table) => $(table).find("b").first().text().replace(/\s+/g, " ").trim() === "Ementa:",
      );
      const ementaLink = ementaTable ? $(ementaTable).find("a[href]").first() : undefined;
      const summary = text(ementaLink?.text());
      const rawDocumentUrl = ementaLink?.attr("href");
      const documentUrl = officialDocumentUrl(rawDocumentUrl);
      const historyTable = tables.find((table) =>
        $(table)
          .children("tbody")
          .children("tr")
          .first()
          .text()
          .trim()
          .startsWith("Distribuição/Comissões:"),
      );
      const historyMarkup = historyTable
        ? ($(historyTable).html() || "").replace(/<br\s*\/?\s*>/gi, "\n")
        : "";
      const historyText = historyMarkup
        ? load(`<div>${historyMarkup}</div>`)("div").text().replace(/\s+/g, " ").trim()
        : "";
      const locationAt = historyText.search(/Localiza[cç][aã]o\s*:/i);
      const history = locationAt >= 0 ? historyText.slice(locationAt) : "";
      const counts = new Map<string, number>();
      const movements: CeMovement[] = [];
      const pattern =
        /\bEm\s+(\d{2}\.\d{2}\.(?:\d{4}|\d{2}))(?!\d)\s*-\s*(.*?)(?=\s+Em\s+\d{2}\.\d{2}\.(?:\d{4}|\d{2})\s*-|$)/gi;
      for (const match of history.matchAll(pattern)) {
        const description = text(match[2]);
        if (!description) continue;
        const occurredOn = parseOfficialDate(match[1]);
        const key = `${occurredOn || match[1]}\u0000${description}`;
        const ordinal = counts.get(key) || 0;
        counts.set(key, ordinal + 1);
        movements.push({ ...(occurredOn ? { occurredOn } : {}), description, ordinal });
      }

      const rawRecordHtml = block.html() || "";
      return [
        {
          subjectId,
          proposalId: numberLabel,
          title: `PL ${numberLabel}`,
          summary,
          ...(entry && parseOfficialDate(entry) ? { occurredOn: parseOfficialDate(entry) } : {}),
          ...(documentUrl ? { documentUrl } : {}),
          ...(rawDocumentUrl ? { rawDocumentHref: rawDocumentUrl } : {}),
          ...(rawDocumentUrl && !documentUrl ? { rejectedDocumentUrl: true } : {}),
          sourcePageUrl: url,
          rawRecordHtml,
          movements,
        } satisfies CeRecord,
      ];
    });

  return {
    html,
    page: Number(pageMatch[1]),
    pages: Number(pageMatch[2]),
    total: Number(totalMatch[1]),
    records,
  };
}

function officialDocumentUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, CE_ORIGIN);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "www2.al.ce.gov.br" ||
      url.port ||
      url.username ||
      url.password ||
      !/^\/legislativo\/tramit\d{4}\/[a-z0-9_-]+\.(?:pdf|html?)$/i.test(url.pathname)
    )
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

async function extractDocument(
  url: string,
  fetcher: FetchLike,
  capturedAt: string,
): Promise<OfficialDocument> {
  const response = await fetcher(url, {
    headers: { Accept: "application/pdf,text/html;q=0.9,text/plain;q=0.8,*/*;q=0.5" },
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = await readSourceBytes(response, MAX_BYTES);
  const contentType = response.headers.get("content-type") || "application/octet-stream";
  let body = "";
  if (/pdf/i.test(contentType) || bytes.subarray(0, 5).toString("ascii") === "%PDF-") {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: new Uint8Array(bytes) });
    try {
      body = (await parser.getText()).pages
        .map((page) => page.text)
        .join("\n")
        .trim();
    } finally {
      await parser.destroy();
    }
  } else if (/html/i.test(contentType) || /<html|<body|<p[ >]/i.test(bytes.toString("utf8"))) {
    const document = load(bytes);
    document("script,style,noscript").remove();
    body = document("body").text().replace(/\s+/g, " ").trim();
  } else {
    body = bytes.toString("utf8").trim();
  }
  if (!body) throw new Error("Documento sem texto extraível.");
  return {
    body,
    evidence: {
      sourceUrl: url,
      capturedAt,
      contentSha256: sha256(bytes),
      rawContentBase64: bytes.toString("base64"),
      contentType,
    },
  };
}

function movementId(record: CeRecord, movement: CeMovement): string {
  return sha256(
    `${record.subjectId}\u0000${movement.occurredOn || ""}\u0000${movement.description}\u0000${movement.ordinal}`,
  );
}

function makeEvents(
  record: CeRecord,
  document: OfficialDocument | undefined,
  now: string,
): MonitorEvent[] {
  const fullText = document?.body || "";
  const sourceUrl = document?.evidence.sourceUrl || record.sourcePageUrl;
  const evidence = { ...document?.evidence, sourceUrl, capturedAt: now };
  const rawPayload = {
    sourcePageUrl: record.sourcePageUrl,
    officialProposalNumber: record.proposalId,
    recordHtml: record.rawRecordHtml,
    recordHtmlSha256: sha256(record.rawRecordHtml),
    documentUrl: record.documentUrl || null,
    rawDocumentHref: record.rawDocumentHref || null,
  };
  const events: MonitorEvent[] = [
    {
      sourceEventId: `proposal:${record.subjectId}`,
      subjectId: record.subjectId,
      kind: "proposal",
      title: record.title,
      summary: record.summary,
      body: [record.summary, fullText].filter(Boolean).join("\n"),
      url: record.documentUrl || record.sourcePageUrl,
      ...(record.occurredOn ? { occurredOn: record.occurredOn } : {}),
      rawPayload,
      evidence,
    },
  ];
  for (const movement of record.movements) {
    const description = movement.description;
    events.push({
      sourceEventId: `movement:${movementId(record, movement)}`,
      subjectId: record.subjectId,
      kind: "movement",
      title: `${record.title} — ${description.slice(0, 120)}`,
      summary: description,
      body: [record.summary, fullText, description].filter(Boolean).join("\n"),
      url: record.documentUrl || record.sourcePageUrl,
      ...(movement.occurredOn ? { occurredOn: movement.occurredOn } : {}),
      rawPayload: {
        ...rawPayload,
        movement: { description, occurredOn: movement.occurredOn || null, idKind: "local-hash" },
      },
      evidence,
    });
  }
  return events;
}

export async function collectCeSource(
  input: CollectionInput,
  fetcher: FetchLike = fetch,
  limits: { maxPages?: number; maxDocuments?: number } = {},
): Promise<MonitorSourceResponse> {
  let recovery: CeRecovery;
  try {
    recovery = openSourceRecovery("ce", input);
  } catch (error) {
    return { status: "error", events: [], error: (error as Error).message };
  }
  if (
    (recovery.scanHashes !== undefined &&
      (!Array.isArray(recovery.scanHashes) ||
        !recovery.scanHashes.every(
          (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value),
        ))) ||
    [recovery.catalogIds, recovery.recordRevisions].some(
      (ids) =>
        ids !== undefined &&
        (!Array.isArray(ids) ||
          ids.length > 50_000 ||
          ids.some((value) => typeof value !== "string" || value.length > 200)),
    )
  )
    return { status: "error", events: [], error: "Checkpoint CE inválido; progresso preservado." };
  fetcher = boundedSourceFetch(fetcher, 450, 120_000);
  let firstPage: Awaited<ReturnType<typeof fetchPage>>;
  try {
    firstPage = await fetchPage(pageUrl(1), fetcher);
  } catch {
    if (!recovery.pending.length)
      return {
        status: "error",
        events: [],
        error: "Lista oficial de proposições da ALECE indisponível ou fora do contrato esperado.",
      };
    // Failed documents remain recoverable even when the current listing is unavailable.
    firstPage = {
      html: Buffer.alloc(0),
      page: 1,
      pages: recovery.expectedPages || 1,
      total: recovery.expectedTotal || 0,
      records: [],
    };
  }
  if (firstPage.page !== 1 || firstPage.pages < 1 || firstPage.total < 0) {
    return {
      status: "error",
      events: [],
      error: "Metadados de paginação da lista oficial da ALECE inválidos.",
    };
  }

  const warnings = [
    "CE: o recorte cobre apenas Projetos de Lei em tramitação da 31ª legislatura; outras espécies e situações não estão cobertas.",
    "CE: a listagem não publica ID oficial por movimento; os IDs de movimento são hashes locais determinísticos da data e linha oficial.",
    "CE: o HTML pode mudar durante a paginação e não comprova um snapshot consistente da fonte.",
    "CE: enumeração e documentos usam retomadas independentes; data de tentativa não exclui documentos antigos.",
  ];
  const bySubject = new Map<string, CeRecord>(),
    queued = new Set(recovery.pending.map((task) => task.id)),
    seen = new Set(recovery.recordRevisions || recovery.seen);
  const enqueue = (records: CeRecord[]) => {
    for (const record of records) {
      if (record.rejectedDocumentUrl)
        warnings.push(
          `Link de documento de ${record.title} fora do domínio oficial CE foi preservado sem acesso.`,
        );
      if (!record.summary) warnings.push(`Ementa de ${record.title} ausente na lista CE.`);
      if (!record.movements.length)
        warnings.push(`Histórico de movimentos de ${record.title} não veio legível na lista CE.`);
      bySubject.set(record.subjectId, record);
      const id = `${record.subjectId}:${sha256(JSON.stringify(record))}`;
      if (!seen.has(id) && !queued.has(id)) {
        if (recovery.pending.length >= 50_000)
          throw Error("Fila CE acima do orçamento; progresso preservado.");
        recovery.pending.push({ id, seed: { record }, progress: {} });
        queued.add(id);
      }
      seen.add(id);
    }
  };
  const firstHash = sha256(JSON.stringify(firstPage.records));
  if (firstPage.html.length) {
    const changed =
      (recovery.expectedTotal !== undefined && recovery.expectedTotal !== firstPage.total) ||
      (recovery.expectedPages !== undefined && recovery.expectedPages !== firstPage.pages) ||
      (recovery.firstPageHash !== undefined && recovery.firstPageHash !== firstHash);
    if (changed) {
      recovery.page = 1;
      recovery.scanHashes = [];
      recovery.catalogIds = [];
      warnings.push("Catálogo CE mudou; paginação reiniciada sem descartar documentos pendentes.");
    }
    recovery.firstPageHash = firstHash;
    recovery.expectedPages = firstPage.pages;
    recovery.expectedTotal = firstPage.total;
    if (recovery.page < 1 || !recovery.scanHashes || !recovery.catalogIds) {
      recovery.page = 1;
      recovery.scanHashes = [];
      recovery.catalogIds = [];
    }
    enqueue(firstPage.records);
    const maxPages = Math.max(1, Math.min(MAX_PAGES, limits.maxPages || MAX_PAGES));
    for (let count = 0; count < maxPages && recovery.page <= firstPage.pages; count++) {
      try {
        const result =
          recovery.page === 1 ? firstPage : await fetchPage(pageUrl(recovery.page), fetcher);
        if (
          result.pages !== firstPage.pages ||
          result.total !== firstPage.total ||
          (!result.records.length && result.total > 0)
        )
          throw Error("Total ou corpo da página divergente.");
        const pageHash = sha256(JSON.stringify(result.records.map((record) => record.subjectId)));
        if (result.records.length && recovery.scanHashes.includes(pageHash))
          throw Error("Página repetida; não confirma progresso.");
        const ids = result.records.map((record) => record.subjectId);
        if (new Set(ids).size !== ids.length || ids.some((id) => recovery.catalogIds!.includes(id)))
          throw Error("Identidades sobrepostas entre páginas CE; reconciliação pendente.");
        enqueue(result.records);
        recovery.scanHashes.push(pageHash);
        recovery.catalogIds.push(...ids);
        recovery.page++;
      } catch (error) {
        warnings.push(`Página ${recovery.page} CE pendente: ${(error as Error).message}`);
        break;
      }
    }
    recovery.listingComplete = recovery.page > firstPage.pages;
    if (recovery.listingComplete && recovery.catalogIds.length !== firstPage.total) {
      recovery.listingComplete = false;
      recovery.page = 1;
      recovery.scanHashes = [];
      recovery.catalogIds = [];
      warnings.push(
        "Total de identidades CE divergente; janela permanece pendente de reconciliação.",
      );
    }
  } else
    warnings.push("Catálogo CE indisponível; documentos já enfileirados continuam recuperáveis.");
  const batch = recovery.pending.splice(
    0,
    Math.max(1, Math.min(MAX_DOCUMENTS, limits.maxDocuments || MAX_DOCUMENTS)),
  );
  const events = new Map<string, MonitorEvent>();
  for (const record of bySubject.values())
    for (const event of makeEvents(record, undefined, input.now))
      events.set(event.sourceEventId, event);
  await mapLimit(batch, PAGE_CONCURRENCY, async (task) => {
    const record = task.seed.record as CeRecord;
    try {
      const verifiedUrl = record.documentUrl ? officialDocumentUrl(record.documentUrl) : undefined;
      if (record.documentUrl && !verifiedUrl)
        throw Error("URL do checkpoint CE fora da origem oficial.");
      const document = verifiedUrl
        ? await extractDocument(verifiedUrl, fetcher, input.now)
        : undefined;
      for (const event of makeEvents(record, document, input.now))
        events.set(event.sourceEventId, event);
    } catch {
      recovery.pending.push(task);
      warnings.push("Falha ao obter ou extrair documento oficial CE; tarefa preservada.");
      for (const event of makeEvents(record, undefined, input.now))
        if (!events.has(event.sourceEventId)) events.set(event.sourceEventId, event);
    }
  });
  recovery.seen = [];
  recovery.recordRevisions = [...seen];
  if (!recovery.listingComplete) warnings.push(`Paginação CE continua na página ${recovery.page}.`);
  if (recovery.pending.length)
    warnings.push(
      `${recovery.pending.length} documento(s) CE aguardam retomada independente da listagem.`,
    );
  return {
    status: "partial",
    events: [...events.values()],
    sourceCheckpoint: finishSourceRecovery(recovery, true),
    warning: [...new Set(warnings)].join(" "),
  };
}

export const ceMonitorSource: MonitorSource = { id: "ce", collect: collectCeSource };
