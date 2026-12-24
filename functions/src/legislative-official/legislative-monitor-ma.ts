import { createHash } from "node:crypto";
import { load } from "cheerio";
import type {
  MonitorEvent,
  MonitorSource,
  MonitorSourceResponse,
} from "./legislative-monitor-core";
import {
  boundedSourceFetch,
  finishSourceRecovery,
  openSourceRecovery,
  readSourceBytes,
} from "./legislative-monitor-recovery";

type Input = Parameters<MonitorSource["collect"]>[0];
type FetchLike = typeof fetch;
type DiaryEdition = { number: string; publishedOn: string; pdfUrl: string };
type TextLine = { x: number; y: number; text: string };
type Page = { num: number; width: number; height: number; lines: TextLine[] };
type Item = {
  type: "PL";
  number: string;
  year: string;
  body: string;
  startPage: number;
  endPage: number;
};
type PdfTextItem = { str: string; transform: number[]; width?: number; height?: number };
type PdfPage = { view: number[]; getTextContent(): Promise<{ items: unknown[] }> };
type PdfDocument = {
  numPages: number;
  getPage(num: number): Promise<PdfPage>;
  destroy(): Promise<void>;
};
type PdfJs = {
  getDocument(options: { data: Uint8Array; useSystemFonts: boolean }): {
    promise: Promise<PdfDocument>;
  };
};

const ORIGIN = "https://www.al.ma.leg.br";
const LIST_URL = ORIGIN + "/sitealema/diarios/";
const MAX_LIST_BYTES = 5_000_000;
const MAX_PDF_BYTES = 15_000_000;
const MAX_PAGES = 200;
const MAX_EDITIONS = 3;
const WARNING =
  "MA: cobertura parcial; somente PLs formalmente identificados no Diário, delimitados pela próxima rubrica formal reconhecida e com assinatura final verificada. Não cobre requerimentos, movimentos, pauta, votações ou todos os atos; data de publicação sem hora.";
const MONTHS = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalized(value: string): string {
  return cleanText(value).normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

function validDay(year: number, month: number, day: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return undefined;
  return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function parseListingDate(value: string): string | undefined {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
  if (!match) return undefined;
  return validDay(2000 + Number(match[3]), Number(match[2]), Number(match[1]));
}

function officialPdfUrl(value: string): string | undefined {
  try {
    const url = new URL(value, LIST_URL);
    if (
      url.protocol !== "https:" ||
      url.origin !== ORIGIN ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/^\/sitealema\/wp-content\/uploads\/\d{4}\/\d{2}\/[^/]+\.pdf$/i.test(url.pathname)
    )
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

function isValidListingPage(html: string): boolean {
  const $ = load(html);
  const title = normalized($("title").first().text());
  return /^diarios\s*[–—-]\s*assembleia\s+legislativa\s+do\s+maran/.test(title);
}

function parseMaDiaryListing(html: string): { editions: DiaryEdition[]; warnings: string[] } {
  if (!isValidListingPage(html)) throw new Error("Página oficial de diários fora do contrato.");
  const $ = load(html);
  const warnings = new Set<string>();
  const byIdentity = new Map<string, DiaryEdition[]>();
  $("a[href]").each((_index, element) => {
    const anchor = $(element);
    const label = cleanText(anchor.text());
    const match = label.match(/^Diário\s+N[º°o.]?\s*(\d{1,6})\s*-\s*(\d{2}\/\d{2}\/\d{2})$/i);
    if (!match) return;
    const number = String(Number(match[1]));
    const publishedOn = parseListingDate(match[2]);
    const pdfUrl = officialPdfUrl(anchor.attr("href") || "");
    if (!publishedOn || !pdfUrl) {
      warnings.add("Link de edição do Diário com data ou URL não verificável foi omitido.");
      return;
    }
    const key = number + ":" + publishedOn;
    const rows = byIdentity.get(key) || [];
    if (!rows.some((row) => row.pdfUrl === pdfUrl)) rows.push({ number, publishedOn, pdfUrl });
    byIdentity.set(key, rows);
  });
  const editions: DiaryEdition[] = [];
  for (const [identity, rows] of byIdentity) {
    if (rows.length !== 1) {
      warnings.add("Edição MA " + identity + " repetida com PDFs divergentes; registros omitidos.");
      continue;
    }
    editions.push(rows[0]);
  }
  editions.sort(
    (a, b) => b.publishedOn.localeCompare(a.publishedOn) || Number(b.number) - Number(a.number),
  );
  if (!editions.length)
    warnings.add(
      "A listagem oficial não trouxe links de edições verificáveis; isso não comprova ausência de publicações.",
    );
  return { editions, warnings: [...warnings] };
}

function isPdfTextItem(value: unknown): value is PdfTextItem {
  const item = value as Partial<PdfTextItem> | null;
  return (
    !!item &&
    typeof item.str === "string" &&
    Array.isArray(item.transform) &&
    Number.isFinite(item.transform[4]) &&
    Number.isFinite(item.transform[5])
  );
}

function pageLines(items: unknown[], width: number): TextLine[] {
  const groups = new Map<
    string,
    Array<{ column: 0 | 1; y: number; items: Array<{ x: number; text: string }> }>
  >();
  for (const value of items) {
    if (!isPdfTextItem(value) || !value.str.trim()) continue;
    const x = value.transform[4];
    const y = value.transform[5];
    const column: 0 | 1 = x < width / 2 ? 0 : 1;
    const bucket = Math.round(y);
    let group: { column: 0 | 1; y: number; items: Array<{ x: number; text: string }> } | undefined;
    for (const candidate of [bucket - 1, bucket, bucket + 1]) {
      group = groups.get(column + ":" + candidate)?.find((row) => Math.abs(row.y - y) < 1.2);
      if (group) break;
    }
    if (!group) {
      group = { column, y, items: [] };
      const key = column + ":" + bucket;
      const rows = groups.get(key) || [];
      rows.push(group);
      groups.set(key, rows);
    }
    group.items.push({ x, text: value.str });
  }

  return [...groups.values()]
    .flat()
    .map((group) => ({
      x: Math.min(...group.items.map((item) => item.x)),
      y: group.y,
      text: cleanText(
        group.items
          .sort((a, b) => a.x - b.x)
          .map((item) => item.text)
          .join(" "),
      ),
    }))
    .filter((line) => !!line.text);
}

const importEsm = new Function("specifier", "return import(specifier)") as (
  specifier: string,
) => Promise<unknown>;

export async function extractMaDiaryPages(bytes: Buffer): Promise<Page[]> {
  const pdfjs = (await importEsm("pdfjs-dist/legacy/build/pdf.mjs")) as PdfJs;
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
  const document = await task.promise;
  try {
    if (
      !Number.isSafeInteger(document.numPages) ||
      document.numPages < 1 ||
      document.numPages > MAX_PAGES
    ) {
      throw new Error("Número de páginas do PDF fora do limite.");
    }
    const pages: Page[] = [];
    for (let num = 1; num <= document.numPages; num += 1) {
      const page = await document.getPage(num);
      const width = page.view[2] - page.view[0];
      const height = page.view[3] - page.view[1];
      if (!(width > 0) || !(height > 0)) throw new Error("Dimensão de página inválida.");
      const content = await page.getTextContent();
      if (content.items.length > 20_000)
        throw new Error("PDF acima do limite de texto por página.");
      pages.push({ num, width, height, lines: pageLines(content.items, width) });
    }
    return pages;
  } finally {
    await document.destroy();
  }
}

function isPageFurniture(line: TextLine, page: Page): boolean {
  if (/DIÁRIO DA ASSEMBLEIA/i.test(line.text)) return true;
  return /^\d{1,3}$/.test(line.text) && line.y > page.height - 55;
}

function orderedLines(pages: Page[]): Array<TextLine & { page: number }> | undefined {
  if (!pages.length || pages.length > MAX_PAGES) return undefined;
  const sorted = [...pages].sort((a, b) => a.num - b.num);
  if (
    sorted.some(
      (page, index) =>
        page.num !== index + 1 ||
        !(page.width > 0) ||
        !(page.height > 0) ||
        !Array.isArray(page.lines),
    )
  )
    return undefined;
  return sorted.flatMap((page) => {
    const usable = page.lines.filter(
      (line) =>
        Number.isFinite(line.x) &&
        Number.isFinite(line.y) &&
        typeof line.text === "string" &&
        cleanText(line.text) &&
        !isPageFurniture(line, page),
    );
    const mid = page.width / 2;
    const left = usable.filter((line) => line.x < mid).sort((a, b) => b.y - a.y || a.x - b.x);
    const right = usable.filter((line) => line.x >= mid).sort((a, b) => b.y - a.y || a.x - b.x);
    return [...left, ...right].map((line) => ({
      ...line,
      text: cleanText(line.text),
      page: page.num,
    }));
  });
}

function issueIdentity(
  lines: Array<TextLine & { page: number }>,
  edition: Pick<DiaryEdition, "number" | "publishedOn">,
): boolean {
  const headerPattern =
    /ANO\s+[IVXLCDM]+\s*-\s*N[º°o.]?\s*(\d+)\s*-\s*SÃO LUÍS,\s*[^,]+,\s*(\d{1,2})\s+DE\s+([\p{L}]+)\s+DE\s+(\d{4})/iu;
  const headers = lines.flatMap((line) => {
    const match = line.text.match(headerPattern);
    if (!match) return [];
    const month = MONTHS.indexOf(normalized(match[3]));
    const publishedOn =
      month < 0 ? undefined : validDay(Number(match[4]), month + 1, Number(match[2]));
    return [{ number: String(Number(match[1])), publishedOn }];
  });
  return (
    headers.length === 1 &&
    headers[0].number === edition.number &&
    headers[0].publishedOn === edition.publishedOn
  );
}

const proposalHeading = /^PROJETO\s+DE\s+LEI\s+N[º°o.]?\s*(\d{1,6})\s*\/\s*(\d{4})$/i;
const documentHeading =
  /^(?:PROJETO\s+DE\s+(?:LEI(?:\s+COMPLEMENTAR)?|RESOLUÇÃO|DECRETO\s+LEGISLATIVO|EMENDA\s+CONSTITUCIONAL)|MEDIDA\s+PROVISÓRIA|MENSAGEM|REQUERIMENTO|RESOLUÇÃO(?:\s+(?:LEGISLATIVA|ADMINISTRATIVA))?|DECRETO\s+LEGISLATIVO|ATO\s+DA\s+MESA|INDICAÇÃO|MOÇÃO|PARECER|VETO)\s+N[º°o.]?\s*\d{1,6}\s*\/\s*\d{4}$/i;
const genericFormalHeading =
  /^[\p{Lu}\d][\p{Lu}\p{M}\d\s./:º°-]{2,90}\s+N[º°o.]?\s*\d{1,6}\s*\/\s*\d{4}$/u;

function isDocumentHeading(value: string): boolean {
  return documentHeading.test(value) || genericFormalHeading.test(value);
}

function hasVerifiedSignature(lines: Array<TextLine & { page: number }>): boolean {
  const tail = lines
    .slice(-12)
    .map((line) => line.text)
    .join(" ");
  return (
    /Plenário\s+Deputado\b/i.test(tail) &&
    /em\s+São\s+Luís,\s*\d{1,2}\s+de\s+[\p{L}]+\s+de\s+\d{4}/iu.test(tail) &&
    /\b(?:Deputado|Deputada)\s+Estadual\b/i.test(tail)
  );
}

export function parseMaDiaryItems(
  pages: Page[],
  edition: Pick<DiaryEdition, "number" | "publishedOn">,
): { items: Item[]; warnings: string[] } {
  const warnings = new Set<string>();
  const lines = orderedLines(pages);
  if (!lines)
    return {
      items: [],
      warnings: ["PDF MA sem paginação ou geometria verificável; edição omitida."],
    };
  if (!issueIdentity(lines, edition)) {
    return {
      items: [],
      warnings: [
        "Número ou data do cabeçalho do PDF MA diverge da listagem oficial ou não foi confirmado.",
      ],
    };
  }
  const items: Item[] = [];
  for (let start = 0; start < lines.length; start += 1) {
    const match = lines[start].text.match(proposalHeading);
    if (!match) continue;
    const end = lines.findIndex((line, index) => index > start && isDocumentHeading(line.text));
    if (end < 0) {
      warnings.add(
        "PL " +
          match[1] +
          "/" +
          match[2] +
          " sem próxima rubrica formal de ato; publicação omitida.",
      );
      continue;
    }
    const block = lines.slice(start, end);
    const body = block
      .map((line) => line.text)
      .join("\n")
      .trim();
    const coveredPages = new Set(block.map((line) => line.page));
    const continuous = Array.from(
      { length: block.at(-1)!.page - block[0].page + 1 },
      (_value, index) => block[0].page + index,
    ).every((pageNum) => coveredPages.has(pageNum));
    if (
      !continuous ||
      body.length > 100_000 ||
      !/\bArt\.\s*1[º°o.]?/i.test(body) ||
      !hasVerifiedSignature(block)
    ) {
      warnings.add(
        "PL " +
          match[1] +
          "/" +
          match[2] +
          " sem corpo, páginas contínuas ou assinatura verificável; publicação omitida.",
      );
      start = end - 1;
      continue;
    }
    items.push({
      type: "PL",
      number: String(Number(match[1])),
      year: match[2],
      body,
      startPage: block[0].page,
      endPage: block.at(-1)!.page,
    });
    start = end - 1;
  }
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = item.number + "/" + item.year;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  if ([...counts.values()].some((count) => count > 1))
    warnings.add(
      "Há identidades formais de PL repetidas na edição MA; os registros ambíguos foram omitidos.",
    );
  const unique = items.filter((item) => counts.get(item.number + "/" + item.year) === 1);
  if (!unique.length)
    warnings.add(
      "Nenhum PL formalmente delimitado foi identificado; isso não comprova ausência de proposições ou publicações.",
    );
  return { items: unique, warnings: [...warnings] };
}

async function read(
  url: URL,
  fetcher: FetchLike,
  accept: string,
  maxBytes: number,
): Promise<{ bytes: Buffer; contentType: string }> {
  if (url.origin !== ORIGIN || url.protocol !== "https:" || url.username || url.password)
    throw new Error("Origem não oficial.");
  const response = await fetcher(url, {
    headers: { Accept: accept },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const bytes = await readSourceBytes(response, maxBytes);
  return { bytes, contentType: response.headers.get("content-type") || "application/octet-stream" };
}

export async function collectMaDiarySource(
  input: Input,
  fetcher: FetchLike = fetch,
  extractPages: (bytes: Buffer) => Promise<Page[]> = extractMaDiaryPages,
): Promise<MonitorSourceResponse> {
  if (!Number.isFinite(Date.parse(input.now)))
    return { status: "error", events: [], error: "Instante de coleta MA inválido." };
  const recovery = openSourceRecovery("diario-ma", input);
  fetcher = boundedSourceFetch(fetcher, 100, 120_000);
  let listingHtml: string;
  try {
    const response = await read(new URL(LIST_URL), fetcher, "text/html", MAX_LIST_BYTES);
    listingHtml = response.bytes.toString("utf8");
  } catch {
    if (!recovery.pending.length)
      return {
        status: "error",
        events: [],
        error: "Listagem oficial do Diário da ALEMA indisponível.",
      };
    listingHtml = "";
  }

  let listing: ReturnType<typeof parseMaDiaryListing>;
  try {
    listing = parseMaDiaryListing(listingHtml);
  } catch {
    if (!recovery.pending.length)
      return {
        status: "error",
        events: [],
        error: "Listagem oficial do Diário da ALEMA fora do contrato esperado.",
      };
    listing = {
      editions: [],
      warnings: [
        "Catálogo MA indisponível ou inválido; edições já enfileiradas continuam recuperáveis.",
      ],
    };
  }

  const warnings = new Set([WARNING, ...listing.warnings]);
  const known = new Set(recovery.seen),
    queued = new Set(recovery.pending.map((task) => task.id));
  for (const edition of listing.editions) {
    const id = createHash("sha256").update(JSON.stringify(edition)).digest("hex");
    if (!known.has(id) && !queued.has(id)) {
      if (recovery.pending.length >= 50_000)
        throw Error("Fila de edições MA excede o orçamento; progresso preservado.");
      recovery.pending.push({ id, seed: { edition }, progress: {} });
      queued.add(id);
    }
    known.add(id);
  }
  recovery.seen = [...known];
  const tasks = recovery.pending.splice(0, MAX_EDITIONS);
  const events = new Map<string, MonitorEvent>();
  for (const task of tasks) {
    const edition = task.seed.edition as DiaryEdition;
    try {
      const pdfUrl = officialPdfUrl(edition.pdfUrl);
      if (!pdfUrl) throw new Error("URL do PDF fora do contrato.");
      const { bytes, contentType } = await read(
        new URL(pdfUrl),
        fetcher,
        "application/pdf",
        MAX_PDF_BYTES,
      );
      if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-")
        throw new Error("Resposta não é PDF.");
      const parsed = parseMaDiaryItems(await extractPages(bytes), edition);
      if (parsed.warnings.length) recovery.pending.push(task);
      parsed.warnings.forEach((warning) => warnings.add(warning));
      const evidence = {
        sourceUrl: pdfUrl,
        capturedAt: input.now,
        contentSha256: createHash("sha256").update(bytes).digest("hex"),
        rawContentBase64: bytes.toString("base64"),
        contentType,
      };
      for (const item of parsed.items) {
        const subjectId = "PL:" + item.number + "/" + item.year;
        const sourceEventId =
          "diario:" + edition.number + ":" + edition.publishedOn + ":publication:" + subjectId;
        events.set(sourceEventId, {
          sourceEventId,
          subjectId,
          kind: "publication",
          title:
            "PL " +
            item.number +
            "/" +
            item.year +
            " — publicação no Diário da Assembleia do Maranhão nº " +
            edition.number,
          url: pdfUrl,
          body: item.body,
          occurredOn: edition.publishedOn,
          coverageWarnings: [WARNING],
          rawPayload: {
            editionNumber: edition.number,
            publishedOn: edition.publishedOn,
            section: "PROJETO DE LEI",
            proposal: subjectId,
            startPage: item.startPage,
            endPage: item.endPage,
            nextHeadingClosesItem: true,
          },
          evidence,
        });
      }
    } catch {
      recovery.pending.push(task);
      warnings.add(
        "Falha ao baixar ou delimitar PDF oficial do Diário MA nº " +
          edition.number +
          "; edição não confirmada.",
      );
    }
  }
  if (recovery.pending.length)
    warnings.add(
      `${recovery.pending.length} edição(ões) MA aguardam leitura ou reconciliação; o lote de três não descarta o excedente.`,
    );
  // This public page alone does not certify completeness of the historical catalog.
  recovery.listingComplete = false;
  return {
    status: "partial",
    events: [...events.values()],
    sourceCheckpoint: finishSourceRecovery(recovery, true),
    warning: [...warnings].join(" "),
  };
}

export const maDiaryMonitorSource: MonitorSource = {
  id: "diario-ma",
  collect: (input) => collectMaDiarySource(input),
};
