import { createHash } from "node:crypto";
import type {
  MonitorEvent,
  MonitorSource,
  MonitorSourceResponse,
} from "./legislative-monitor-core";
import {
  boundedSourceFetch,
  finishSourceRecovery,
  openSourceDays,
  readSourceBytes,
} from "./legislative-monitor-recovery";

type Input = Parameters<MonitorSource["collect"]>[0];
type Page = { num: number; text: string };
type Edition = { id: string; number: string; day: string };
type Item = {
  type: string;
  number: string;
  year: string;
  processNumber: string;
  processYear: string;
  body: string;
  startPage: number;
  endPage: number;
};
const ORIGIN = "https://diariooficial.al.ms.gov.br";
const MAX_BYTES = 15_000_000;
const MAX_EDITIONS = 3;
const WARNING =
  "Cobertura parcial MS: somente publicações delimitadas de PLs em PROJETOS APRESENTADOS no Diário da ALEMS, com retomada de datas e edições. Não cobre outros formatos, todo o SGPL, pautas, votações ou todos os movimentos. Data de publicação sem hora oficial.";
const months = [
  "janeiro",
  "fevereiro",
  "março",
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

function calendarDay(raw: string): string | undefined {
  if (!/^\d{4}-\d\d-\d\d$/.test(raw)) return undefined;
  const date = new Date(`${raw}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === raw ? raw : undefined;
}

/** Conservative layout contract checked against edition 3190, pp. 4–5. Other sections remain unsupported. */
export function parseMsDiaryItems(
  pages: Page[],
  edition: Edition,
): { items: Item[]; warnings: string[] } {
  const warnings = new Set<string>();
  const lines: Array<{ text: string; page: number }> = [];
  let identityConfirmed = false;
  for (const page of pages) {
    const header = page.text.match(
      /Diário Oficial ALEMS n\.\s*(\d+)[^\n]*?\b(\d{1,2}) DE ([A-ZÇ]+) DE (\d{4})/i,
    );
    if (header) {
      const month = months.indexOf(header[3].toLocaleLowerCase("pt-BR")) + 1;
      const day = `${header[4]}-${String(month).padStart(2, "0")}-${header[2].padStart(2, "0")}`;
      if (header[1] !== edition.number || day !== edition.day)
        return { items: [], warnings: ["Identidade ou data do PDF diverge da listagem oficial."] };
      identityConfirmed = true;
    }
    for (const text of page.text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)) {
      if (
        /^(?:Diário Oficial ALEMS n\.|DIÁRIO OFICIAL ELETRÔNICO|tui a Infraestrutura de Chaves Públicas Brasileira)/i.test(
          text,
        )
      )
        continue;
      lines.push({ text, page: page.num });
    }
  }
  if (!identityConfirmed)
    return {
      items: [],
      warnings: ["Identidade e data da edição não confirmadas no texto do PDF."],
    };
  const items: Item[] = [];
  for (let start = 0; start < lines.length; start += 1) {
    if (lines[start].text !== "PROJETOS APRESENTADOS") continue;
    const end = lines.findIndex(
      (line, index) => index > start && line.text === "PROJETOS COM PRAZOS PARA EMENDAS",
    );
    if (end < 0) {
      warnings.add(
        "Seção de projetos apresentados sem fechamento comprovado; nenhum trecho dessa seção é elegível.",
      );
      continue;
    }
    const section = lines.slice(start + 1, end);
    const fromPage = lines[start].page,
      toPage = lines[end].page;
    const continuous =
      Number.isSafeInteger(fromPage) &&
      Number.isSafeInteger(toPage) &&
      toPage >= fromPage &&
      toPage - fromPage < 200 &&
      Array.from({ length: toPage - fromPage + 1 }, (_, index) => fromPage + index).every(
        (num) =>
          pages.filter((page) => page.num === num).length === 1 &&
          lines.some((line) => line.page === num),
      );
    if (
      !continuous ||
      section.some((line) =>
        /^(?:ORDEM DO DIA|MATÉRIAS APRECIADAS|PROJETOS APRESENTADOS|PAUTA(?:\s.*)?|\d+[ªº]\s+PARTE.*)$/.test(
          line.text,
        ),
      )
    ) {
      warnings.add("Seção descontínua ou com mudança de seção intermediária; trechos omitidos.");
      start = end;
      continue;
    }
    const boundaries = section.flatMap((line, index) =>
      /^Autor(?:a)?:\s*\S/.test(line.text) ? [index] : [],
    );
    const parsed: Item[] = [];
    let ambiguous = !boundaries.length || boundaries[0] !== 0;
    for (let index = 0; index < boundaries.length; index += 1) {
      const block = section.slice(boundaries[index], boundaries[index + 1] ?? section.length);
      const proposal = block[1]?.text.match(/^Projeto de (Lei) n[º°o.]\s*(\d{1,6})\/(\d{4})$/);
      const process = block[2]?.text.match(/^Processo n[º°o.]\s*(\d{1,6})\/(\d{4})$/);
      const body = block
        .slice(1)
        .map((line) => line.text)
        .join("\n");
      if (!proposal || !process || !/^Art\.\s*1[º°o.]?\b/m.test(body) || body.length > 80_000) {
        ambiguous = true;
        continue;
      }
      parsed.push({
        type: "PL",
        number: String(Number(proposal[2])),
        year: proposal[3],
        processNumber: String(Number(process[1])),
        processYear: process[2],
        body,
        startPage: block[1].page,
        endPage: block[block.length - 1].page,
      });
    }
    if (ambiguous)
      warnings.add(
        "Há item sem delimitação, processo ou texto articulado verificável; a seção ambígua foi omitida.",
      );
    else items.push(...parsed);
    start = end;
  }
  const key = (item: Item) =>
    `${item.type}:${item.number}/${item.year}:${item.processNumber}/${item.processYear}`;
  const counts = new Map<string, number>();
  items.forEach((item) => counts.set(key(item), (counts.get(key(item)) || 0) + 1));
  if ([...counts.values()].some((count) => count > 1))
    warnings.add("Identidade de projeto repetida na edição; os itens ambíguos foram omitidos.");
  if (!items.length)
    warnings.add(
      "Nenhum projeto apresentado com trecho delimitado foi identificado; isso não comprova ausência de proposições.",
    );
  return { items: items.filter((item) => counts.get(key(item)) === 1), warnings: [...warnings] };
}

async function read(url: URL, fetcher: typeof fetch) {
  if (url.origin !== ORIGIN) throw Error("Origem não oficial.");
  const response = await fetcher(url, {
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    headers: { Accept: "application/json,application/pdf" },
  });
  if (!response.ok) throw Error("Fonte indisponível.");
  const bytes = await readSourceBytes(response, MAX_BYTES);
  return bytes;
}

async function pdfPages(bytes: Buffer): Promise<Page[]> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(bytes) });
  try {
    return (await parser.getText()).pages;
  } finally {
    await parser.destroy();
  }
}

export async function collectMsDiarySource(
  input: Input,
  fetcher: typeof fetch = fetch,
  extractPages: (bytes: Buffer) => Promise<Page[]> = pdfPages,
): Promise<MonitorSourceResponse> {
  const now = new Date(input.now);
  if (!Number.isFinite(+now))
    return { status: "error", events: [], error: "Instante de coleta MS inválido." };
  const calendar = openSourceDays("diario-ms", input),
    recovery = calendar.recovery;
  fetcher = boundedSourceFetch(fetcher, 100, 120_000);
  const events = new Map<string, MonitorEvent>();
  const warnings = new Set([WARNING]);
  const known = new Set(recovery.seen),
    queued = new Set(recovery.pending.map((task) => task.id)),
    readDays = new Set<string>(),
    downloads = new Map<string, string>();
  let successes = 0;
  const readDay = async (iso: string) => {
    const formatted = iso.split("-").reverse().join("/");
    const url = new URL("/DiarioOficial/DiarioList", ORIGIN);
    url.search = new URLSearchParams({ retNum: "", retDT: formatted }).toString();
    try {
      const rows: unknown = JSON.parse((await read(url, fetcher)).toString("utf8"));
      if (!Array.isArray(rows)) throw Error("Listagem inesperada.");
      successes += 1;
      readDays.add(iso);
      for (const row of rows) {
        const number =
          typeof row?.numDiario === "string"
            ? row.numDiario.match(/^Diário Oficial Eletrônico n[º°o.]\s*(\d+)$/)?.[1]
            : undefined;
        if (
          !Number.isSafeInteger(row?.id) ||
          row.id < 1 ||
          !number ||
          row.dtPub !== formatted ||
          !calendarDay(iso) ||
          typeof row.linkURL !== "string"
        ) {
          warnings.add("Metadados de edição incompletos ou divergentes; data retida.");
          readDays.delete(iso);
          continue;
        }
        const id = String(row.id);
        downloads.set(id, row.linkURL);
        if (!known.has(id) && !queued.has(id)) {
          recovery.pending.push({ id, seed: { edition: { id, number, day: iso } }, progress: {} });
          queued.add(id);
        }
        known.add(id);
      }
    } catch {
      warnings.add(`Listagem do Diário MS indisponível ou inválida em ${formatted}.`);
    }
  };
  for (const iso of calendar.days) await readDay(iso);
  calendar.finish(readDays);
  const tasks = recovery.pending.splice(0, MAX_EDITIONS);
  for (const task of tasks) {
    const edition = task.seed.edition as Edition,
      { id, number, day: iso } = edition;
    const formatted = iso.split("-").reverse().join("/");
    try {
      if (!downloads.has(id)) await readDay(iso);
      const reference = downloads.get(id);
      if (!reference)
        throw Error("Referência oficial de download ainda não disponível; edição retida.");
      const download = new URL(reference, ORIGIN);
      if (
        download.origin !== ORIGIN ||
        download.pathname !== "/DiarioOficial/DownloadPdf" ||
        download.username ||
        download.password
      )
        throw Error("Download fora do contrato.");
      const bytes = await read(download, fetcher);
      if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw Error("Documento não é PDF.");
      const parsed = parseMsDiaryItems(await extractPages(bytes), { id, number, day: iso });
      if (parsed.warnings.length) recovery.pending.push(task);
      parsed.warnings.forEach((warning) => warnings.add(warning));
      const source = new URL("/DiarioOficial/DiarioList", ORIGIN);
      source.search = new URLSearchParams({ retNum: number, retDT: formatted }).toString();
      const evidence = {
        sourceUrl: source.href,
        capturedAt: input.now,
        contentSha256: createHash("sha256").update(bytes).digest("hex"),
        rawContentBase64: bytes.toString("base64"),
        contentType: "application/pdf",
      };
      for (const item of parsed.items) {
        const subjectId = `${item.type}:${item.number}/${item.year}:processo:${item.processNumber}/${item.processYear}`;
        const sourceEventId = `diario:${id}:projetos-apresentados:${subjectId}`;
        events.set(sourceEventId, {
          sourceEventId,
          subjectId,
          kind: "publication",
          title: `${item.type} ${item.number}/${item.year} — projeto apresentado publicado no Diário ALEMS ${number}`,
          url: source.href,
          body: item.body,
          occurredOn: iso,
          coverageWarnings: [WARNING],
          rawPayload: {
            editionId: id,
            editionNumber: number,
            publishedOn: iso,
            section: "PROJETOS APRESENTADOS",
            proposal: `${item.type} ${item.number}/${item.year}`,
            process: `${item.processNumber}/${item.processYear}`,
            startPage: item.startPage,
            endPage: item.endPage,
          },
          evidence,
        });
      }
    } catch {
      recovery.pending.push(task);
      warnings.add("Falha no download ou delimitação do PDF oficial; edição retida.");
    }
  }
  recovery.seen = [...known];
  if (recovery.pending.length)
    warnings.add(
      `${recovery.pending.length} edição(ões) MS aguardam retomada; lote de três não descarta o excedente.`,
    );
  return successes || events.size || recovery.pending.length
    ? {
        status: "partial",
        events: [...events.values()],
        sourceCheckpoint: finishSourceRecovery(recovery, true),
        warning: [...warnings].join(" "),
      }
    : {
        status: "error",
        events: [],
        error: "Listagens oficiais do Diário MS indisponíveis ou inválidas.",
      };
}

export const msDiaryMonitorSource: MonitorSource = {
  id: "diario-ms",
  collect: (input) => collectMsDiarySource(input),
};
