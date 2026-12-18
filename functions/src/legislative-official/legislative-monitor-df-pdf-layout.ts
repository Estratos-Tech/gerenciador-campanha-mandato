import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export type DfPdfPage = { number?: number; physicalNumber: number; markerValues: number[]; text: string };
type PositionedItem = { str: string; x: number; y: number; right: number };
type PositionedLine = { y: number; items: PositionedItem[] };
type TextRun = { y: number; left: number; right: number; text: string };

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
const isStandaloneHeading = (value: string) => value.length <= 180 && /^[A-ZÀ-Ü0-9][A-ZÀ-Ü0-9 .,:;()/'’º°-]*$/.test(value);

function lineRuns(line: PositionedLine, pageWidth: number): TextRun[] {
  const runs: TextRun[] = [];
  let current: PositionedItem[] = [];
  const flush = () => {
    if (!current.length) return;
    const first = current[0];
    const last = current[current.length - 1];
    let text = '';
    let prior: PositionedItem | undefined;
    for (const item of current) {
      const gap = prior ? item.x - prior.right : 0;
      text += prior && gap > Math.max(1.5, pageWidth * 0.003) && !/\s$/.test(text) && !/^\s/.test(item.str) ? ' ' : '';
      text += item.str;
      prior = item;
    }
    runs.push({ y: line.y, left: first.x, right: last.right, text: clean(text) });
    current = [];
  };
  for (const item of [...line.items].sort((a, b) => a.x - b.x)) {
    const prior = current[current.length - 1];
    if (prior && item.x - prior.right > Math.max(8, pageWidth * 0.015)) flush();
    current.push(item);
  }
  flush();
  return runs;
}

function columnBoundary(runs: TextRun[], pageWidth: number): number | undefined {
  const body = runs.filter(run => !isStandaloneHeading(run.text) && run.right - run.left < pageWidth * 0.65);
  const starts = body.map(run => run.left).sort((a, b) => a - b);
  let best: { gap: number; boundary: number } | undefined;
  for (let index = 0; index < starts.length - 1; index++) {
    const gap = starts[index + 1] - starts[index];
    if (gap < pageWidth * 0.22) continue;
    const leftCount = starts.filter(x => x <= starts[index]).length;
    const rightCount = starts.length - leftCount;
    if (leftCount < 1 || rightCount < 1) continue;
    if (!best || gap > best.gap) best = { gap, boundary: (starts[index] + starts[index + 1]) / 2 };
  }
  return best?.boundary;
}

function orderRuns(runs: TextRun[], pageWidth: number): TextRun[] {
  const separators = runs.filter(run => run.right - run.left >= pageWidth * 0.72);
  const body = runs.filter(run => !separators.includes(run));
  const boundary = columnBoundary(body, pageWidth);
  if (boundary === undefined) return [...runs].sort((a, b) => b.y - a.y || a.left - b.left);
  const left = body.filter(run => run.left < boundary);
  const right = body.filter(run => run.left >= boundary);
  if (!left.length || !right.length) return [...runs].sort((a, b) => b.y - a.y || a.left - b.left);
  const median = (values: number[]) => {
    const ordered = [...values].sort((a, b) => a - b);
    return ordered[Math.floor(ordered.length / 2)];
  };
  const leftCenter = median(left.map(run => run.left));
  const rightCenter = median(right.map(run => run.left));
  const centerTolerance = Math.max(12, (rightCenter - leftCenter) * 0.2);
  const centeredSeparators = runs.filter(run => !separators.includes(run) && isStandaloneHeading(run.text) &&
    Math.abs(Math.abs(run.left - leftCenter) - Math.abs(run.left - rightCenter)) <= centerTolerance);
  separators.push(...centeredSeparators);
  const ordered: TextRun[] = [];
  let upperY = Number.POSITIVE_INFINITY;
  const sortedSeparators = separators.sort((a, b) => b.y - a.y || a.left - b.left);
  for (const separator of sortedSeparators) {
    const band = (column: TextRun[]) => column.filter(run => run.y < upperY && run.y > separator.y).sort((a, b) => b.y - a.y || a.left - b.left);
    ordered.push(...band(left), ...band(right), separator);
    upperY = separator.y;
  }
  const band = (column: TextRun[]) => column.filter(run => run.y < upperY).sort((a, b) => b.y - a.y || a.left - b.left);
  ordered.push(...band(left), ...band(right));
  return ordered;
}

/** Extracts printed pages from the official PDF while preserving visual column order. */
export async function extractDfPdfPageSections(pdf: Buffer): Promise<{ pages: DfPdfPage[]; warning?: string }> {
  if (pdf.subarray(0, 5).toString() !== '%PDF-') return { pages: [], warning: 'Arquivo SINJ não contém uma assinatura PDF válida.' };
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const standardFontDataUrl = pathToFileURL(join(dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts/')).href;
  const document = await pdfjs.getDocument({ data: new Uint8Array(pdf), standardFontDataUrl, verbosity: 0 }).promise;
  const pages: DfPdfPage[] = [];
  const warnings = new Set<string>();
  let priorPrintedPage: number | undefined;
  let priorPhysicalPage: number | undefined;
  try {
    for (let physicalNumber = 1; physicalNumber <= document.numPages; physicalNumber++) {
      const page = await document.getPage(physicalNumber);
      const pageWidth = page.getViewport({ scale: 1 }).width;
      const content = await page.getTextContent({ includeMarkedContent: false });
      const items: PositionedItem[] = content.items.flatMap(item => {
        if (!('str' in item) || typeof item.str !== 'string' || !item.str.trim() || !('transform' in item)) return [];
        const x = item.transform[4];
        const y = item.transform[5];
        return [{ str: item.str, x, y, right: x + item.width }];
      });
      items.sort((a, b) => b.y - a.y || a.x - b.x);
      const lines: PositionedLine[] = [];
      for (const item of items) {
        const prior = lines[lines.length - 1];
        if (!prior || Math.abs(prior.y - item.y) > 1.5) lines.push({ y: item.y, items: [item] });
        else prior.items.push(item);
      }
      const runs = orderRuns(lines.flatMap(line => lineRuns(line, pageWidth)), pageWidth);
      const marked: Array<{ value: number; run: TextRun }> = [];
      for (const run of runs) for (const marker of run.text.matchAll(/P[ÁA]GINA\s*(\d{1,4})/giu)) marked.push({ value: Number(marker[1]), run });
      if (marked.length === 0 && !runs.some(run => run.text.trim())) {
        let provedBlank = false;
        try {
          const operators = await page.getOperatorList();
          const stateOnly = new Set<number>([pdfjs.OPS.save, pdfjs.OPS.restore, pdfjs.OPS.transform]);
          provedBlank = operators.fnArray.every(operator => stateOnly.has(operator));
        } catch { /* Failed inspection does not prove an empty page. */ }
        if (!provedBlank) {
          pages.push({ physicalNumber, markerValues: [], text: '' });
          warnings.add(`Página física ${physicalNumber} do PDF sem texto extraído; ausência de atos não comprovada.`);
        }
        page.cleanup();
        continue;
      }
      if (marked.length !== 1) {
        const values = marked.map(marker => marker.value);
        warnings.add(`Página física ${physicalNumber} do PDF tem ${marked.length ? `marcadores impressos ambíguos (${values.join(',')})` : 'marcador impresso ausente'}; conteúdo identificado usa somente localizador físico e a edição permanece parcial.`);
        const text = runs.map(run => run.text.replace(/P[ÁA]GINA\s*\d{1,4}/giu, ' ').trim()).filter(Boolean).join('\n');
        pages.push({ physicalNumber, markerValues: values, text });
        page.cleanup();
        continue;
      }
      const printedPage = marked[0].value;
      if (!Number.isSafeInteger(printedPage) || printedPage < 1) {
        warnings.add(`Página física ${physicalNumber} do PDF tem marcador impresso inválido (${printedPage}); conteúdo identificado usa somente localizador físico e a edição permanece parcial.`);
        const text = runs.map(run => run.text.replace(/P[ÁA]GINA\s*\d{1,4}/giu, ' ').trim()).filter(Boolean).join('\n');
        pages.push({ physicalNumber, markerValues: [printedPage], text });
        page.cleanup();
        continue;
      }
      if (priorPrintedPage !== undefined && printedPage !== priorPrintedPage + 1) {
        warnings.add(`Marcador impresso ${printedPage} na página física ${physicalNumber} não sucede ${priorPrintedPage}, observado na página física ${priorPhysicalPage}; edição permanece parcial.`);
      }
      priorPrintedPage = printedPage;
      priorPhysicalPage = physicalNumber;
      const text = runs.map(run => run.text.replace(/P[ÁA]GINA\s*\d{1,4}/giu, ' ').trim()).filter(Boolean).join('\n');
      pages.push({ number: printedPage, physicalNumber, markerValues: [printedPage], text });
      page.cleanup();
    }
    if (!document.numPages) warnings.add('PDF oficial sem páginas físicas extraíveis.');
  } finally {
    await document.destroy();
  }
  return { pages, warning: [...warnings].join(' ') || undefined };
}
