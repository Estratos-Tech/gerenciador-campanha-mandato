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
  const centers = titles.map((i) => i.x + i.width / 2);
  const fullWidthBody = lines.some(
    (i) =>
      !parseDouActDescriptor(i.text) &&
      !/^(?:ministerio|gabinete)/.test(normalizeMatchText(i.text)) &&
      i.x < layout.width * 0.25 &&
      i.x + i.width > layout.width * 0.75,
  );
  if (
    (centers.length && Math.max(...centers) - Math.min(...centers) > layout.width * 0.2) ||
    (titles.length && !fullWidthBody)
  ) {
    warnings.push(
      "Layout com colunas ou limites do texto ainda não confirmados; página retida para reconciliação.",
    );
    return { acts, warnings, complete: false };
  }
  let root = "",
    office = "";
  const agency = (value: string) =>
    /^(?:ministerio d[oa]s? [\p{L} ]+|atos do poder executivo|presidencia da republica)$/u.test(
      normalizeMatchText(value),
    );
  const boundary = (value: string): boolean =>
    !!parseDouActDescriptor(value) ||
    agency(value) ||
    (value === value.toUpperCase() &&
      /^(?:portaria\b|decreto\b|medida provisoria\b|resolucao\b|despacho\b|retificac(?:ao|oes)\b|instrucao normativa\b|extrato\b|edital\b)/.test(
        normalizeMatchText(value),
      ));
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n],
      normalized = normalizeMatchText(line.text);
    if (agency(line.text)) {
      root = line.text;
      office = "";
      continue;
    }
    if (/^(?:gabinete d[oa]|secretaria\b|departamento\b|diretoria\b)/.test(normalized)) {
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
    while (end < lines.length && !boundary(lines[end].text)) end++;
    const segment = lines.slice(n + 1, end);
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
    const complete = end < lines.length;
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
      page: metadata.page,
      complete,
      warnings: actWarnings,
      bounds: { top: line.y - line.height, bottom: lines[end]?.y ?? footerY },
    });
    warnings.push(...actWarnings);
  }
  // A page without eligible headings can contain a continuation; do not certify full act coverage.
  if (!titles.length)
    warnings.push(
      "Página sem início de ato elegível identificável; possível continuidade não reconciliada.",
    );
  return { acts, warnings: [...new Set(warnings)], complete: !warnings.length };
}
