import { pathToFileURL } from "node:url";
import { normalizeMatchText } from "./legislative-monitor-core";
import { buildDouActIdentity, parseDouActDescriptor } from "./legislative-monitor-dou-identity";
import { confirmsFederalScope, douFederalCandidate } from "./legislative-monitor-dou-scope";

export type DouPageLayout = {
  width: number;
  height: number;
  items: Array<{ text: string; x: number; y: number; width: number; height: number }>;
};
export type DouPageMetadata = {
  date: string;
  edition: string;
  section: string;
  page: number;
  journalCode: string;
};
export type DouPageLeadingContinuation = {
  columnIndex: number;
  columnCount: number;
  startY: number;
  root?: string;
  office?: string;
  text: string;
  endsAt: "page-end" | "new-act" | "new-issuer" | "ambiguous";
};

/** Public PDF.js geometry avoids joining reading columns through plain text extraction. */
export async function readDouPageLayout(bytes: Buffer): Promise<DouPageLayout> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
    require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs"),
  ).href;
  const document = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: true,
    verbosity: 0,
  }).promise;
  try {
    if (document.numPages !== 1)
      throw new Error("A página certificada deve conter uma única página física.");
    const page = await document.getPage(1),
      viewport = page.getViewport({ scale: 1 }),
      content = await page.getTextContent();
    const items = content.items.flatMap((item) => {
      if (!("str" in item) || !item.str.trim()) return [];
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      return [{ text: item.str.trim(), x, y, width: item.width, height: item.height }];
    });
    return { width: viewport.width, height: viewport.height, items };
  } finally {
    await document.destroy();
  }
}

/** Conservative geometry: unresolved columns/continuations remain explicitly partial. */
export function extractDouPageActs(layout: DouPageLayout, metadata: DouPageMetadata) {
  const warnings: string[] = [];
  const acts: Array<{
    title: string;
    summary: string;
    body: string;
    hierarchy: string[];
    identity: NonNullable<ReturnType<typeof buildDouActIdentity>>;
    columnIndex: number;
    columnCount: number;
    page: number;
    complete: boolean;
    warnings: string[];
    bounds: { top: number; bottom: number };
  }> = [];
  const footerY = Math.min(
    layout.height * 0.96,
    ...layout.items
      .filter((i) =>
        /documento assinado digitalmente|este documento pode ser verificado|codigo\s+\d{17}/.test(
          normalizeMatchText(i.text),
        ),
      )
      .map((i) => i.y - i.height),
  );
  const items = layout.items
    .filter((i) => i.y > layout.height * 0.045 && i.y < footerY)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: typeof items = [];
  for (const item of items) {
    const previous = lines.at(-1);
    if (
      previous &&
      Math.abs(previous.y - item.y) < Math.min(previous.height, item.height) * 0.35 &&
      item.x >= previous.x &&
      item.x - previous.x - previous.width < layout.width * 0.025
    ) {
      previous.text += ` ${item.text}`;
      previous.width = Math.max(previous.width, item.x + item.width - previous.x);
    } else lines.push({ ...item });
  }
  const titles = lines.filter((i) => parseDouActDescriptor(i.text));
  const titleCenters = titles.map((i) => i.x + i.width / 2).sort((a, b) => a - b);
  const titleClusters: number[][] = [];
  for (const center of titleCenters) {
    const cluster = titleClusters.at(-1);
    if (!cluster || center - cluster.at(-1)! > layout.width * 0.18) titleClusters.push([center]);
    else cluster.push(center);
  }
  const agency = (value: string) =>
    /^(?:ministerio d[oa]s? [\p{L} ]+|atos do poder executivo|presidencia da republica)$/u.test(
      normalizeMatchText(value),
    );
  const officeHeading = (value: string) =>
    /^(?:gabinete d[oa]|secretaria\b|departamento\b|diretoria\b)/.test(
      normalizeMatchText(value),
    );
  const starts = lines
    .filter((line) => line.width < layout.width * 0.62 && line.x > layout.width * 0.025)
    .map((line) => line.x)
    .sort((a, b) => a - b);
  let geometrySplit: number | undefined,
    geometryGap = layout.width * 0.18;
  for (let i = 4; i <= starts.length - 4; i++) {
    const gap = starts[i] - starts[i - 1];
    if (gap > geometryGap) {
      geometryGap = gap;
      geometrySplit = (starts[i] + starts[i - 1]) / 2;
    }
  }
  let columns: (typeof lines)[] = [lines];
  if (titleClusters.length === 2 || (titleClusters.length <= 1 && geometrySplit)) {
    const split =
      titleClusters.length === 2
        ? (titleClusters[0].at(-1)! + titleClusters[1][0]) / 2
        : geometrySplit!;
    columns = [[], []];
    let ambiguousFullWidth = false;
    for (const line of lines) {
      const spansGutter =
        line.width > layout.width * 0.62 &&
        line.x < split - layout.width * 0.04 &&
        line.x + line.width > split + layout.width * 0.04;
      if (spansGutter) {
        if (agency(line.text) || officeHeading(line.text)) {
          columns[0].push(line);
          columns[1].push(line);
        } else ambiguousFullWidth = true;
      } else {
        const center = line.x + line.width / 2;
        if (Math.abs(center - split) < layout.width * 0.04) ambiguousFullWidth = true;
        else columns[center < split ? 0 : 1].push(line);
      }
    }
    if (ambiguousFullWidth) {
      warnings.push("Layout com conteúdo que atravessa colunas; página retida para reconciliação.");
      return { acts, continuations: [], pageHeight: layout.height, warnings, complete: false };
    }
  } else if (titleClusters.length > 2) {
    warnings.push(
      "Mais de duas colunas com títulos identificados; página retida para reconciliação.",
    );
    return { acts, continuations: [], pageHeight: layout.height, warnings, complete: false };
  }
  const boundary = (value: string): boolean =>
    !!parseDouActDescriptor(value) ||
    agency(value) ||
    (value === value.toUpperCase() &&
      /^(?:portaria\b|decreto\b|medida provisoria\b|resolucao\b|despacho\b|retificac(?:ao|oes)\b|instrucao normativa\b|extrato\b|edital\b)/.test(
        normalizeMatchText(value),
      ));
  const continuations: DouPageLeadingContinuation[] = [];
  for (const [columnIndex, column] of columns.entries()) {
    let leadRoot = "",
      leadOffice = "",
      startY = 0,
      started = false,
      endsAt: DouPageLeadingContinuation["endsAt"] = "page-end";
    const lead: string[] = [];
    let leadCharacters = 0;
    for (const line of column) {
      if (agency(line.text)) {
        if (started) {
          endsAt = "new-issuer";
          break;
        }
        leadRoot = line.text;
        continue;
      }
      if (officeHeading(line.text)) {
        if (started) {
          endsAt = "new-issuer";
          break;
        }
        leadOffice = line.text;
        continue;
      }
      if (boundary(line.text)) {
        endsAt = parseDouActDescriptor(line.text) ? "new-act" : "ambiguous";
        break;
      }
      if (!started && line.y < layout.height * 0.09) continue;
      if (!started) {
        started = true;
        startY = line.y;
      }
      leadCharacters += line.text.length + (lead.length ? 1 : 0);
      if (leadCharacters > 200_000) {
        endsAt = "ambiguous";
        break;
      }
      lead.push(line.text);
    }
    continuations.push({
      columnIndex,
      columnCount: columns.length,
      startY,
      ...(leadRoot ? { root: leadRoot } : {}),
      ...(leadOffice ? { office: leadOffice } : {}),
      text: lead.join("\n"),
      endsAt,
    });
  }
  for (const [columnIndex, column] of columns.entries()) {
    let root = "",
      office = "";
    const columnTitles = column.filter((i) => parseDouActDescriptor(i.text));
    for (let n = 0; n < column.length; n++) {
      const line = column[n];
      if (agency(line.text)) {
        root = line.text;
        office = "";
        continue;
      }
      if (officeHeading(line.text)) {
        office = line.text;
        continue;
      }
      const descriptor = parseDouActDescriptor(line.text);
      if (!descriptor) continue;
      const hierarchy = [root, ...(office ? [office] : [])];
      const identity = buildDouActIdentity({ ...metadata, title: line.text, hierarchy });
      if (!identity) {
        warnings.push("Ato com emissor ou identidade composta ainda não confirmados.");
        continue;
      }
      let end = n + 1;
      while (end < column.length && !boundary(column[end].text)) end++;
      const segment = column.slice(n + 1, end);
      const formula = segment.findIndex((i) =>
        /^(?:o|a|os|as)\s+(?:ministro|ministra|presidente|secretario|secretaria)|^art\.?\s*1\b/.test(
          normalizeMatchText(i.text),
        ),
      );
      if (formula < 1) {
        warnings.push("Ementa e início do corpo não separados com segurança; ato retido.");
        continue;
      }
      const summary = segment
          .slice(0, formula)
          .map((i) => i.text)
          .join(" "),
        body = segment.map((i) => i.text).join("\n");
      const scope = douFederalCandidate({ artType: descriptor.type, hierarchyList: hierarchy });
      if (!scope || !confirmsFederalScope(scope, summary, body)) continue;
      const complete = end < column.length;
      const actWarnings = complete
        ? []
        : [
            "Segmento oficial confirmado; continuidade em outras páginas ainda não reconciliada. Cobertura parcial.",
          ];
      acts.push({
        title: line.text,
        summary,
        body,
        hierarchy,
        identity,
        columnIndex,
        columnCount: columns.length,
        page: metadata.page,
        complete,
        warnings: actWarnings,
        bounds: { top: line.y - line.height, bottom: column[end]?.y ?? footerY },
      });
      warnings.push(...actWarnings);
    }
    // A page without an identified act opening can be a continuation of the previous page.
    if (!columnTitles.length)
      warnings.push(
        "Página sem início de ato elegível identificável; possível continuidade não reconciliada.",
      );
  }
  return {
    acts,
    continuations,
    pageHeight: layout.height,
    warnings: [...new Set(warnings)],
    complete: !warnings.length,
  };
}
