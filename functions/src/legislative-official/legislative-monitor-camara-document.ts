import { createBoundedOfficialPdfReader } from './official-pdf-reader';
import { createOfficialPdfOcrSession, OCR_MODEL } from './official-pdf-ocr';

type Page = { number: number; text: string; ocr?: { confidence: number; modelSha256: string; rotationDegrees?: number } };
export type CamaraTextProgress = { hash: string; total: number; pages: Page[]; remaining: number[]; attempts: Record<number, number>; rejected: number[] };
export type CamaraTextReading = { method: 'native' | 'ocr' | 'mixed' | 'word'; totalPages?: number; ocrPages: Array<{ page: number; confidence: number; modelSha256: string; rotationDegrees?: number }>; model?: string };
type Parser = Awaited<ReturnType<typeof createBoundedOfficialPdfReader>>;

/** One source batch owns one warm process. It is closed before returning the batch. */
export function createCamaraDocumentBatch(signal?: AbortSignal) {
  let parser: Parser | undefined, ocr: ReturnType<typeof createOfficialPdfOcrSession> | undefined;
  let chain: Promise<unknown> = Promise.resolve(), closed = false, resetReader = false;
  const deadlineAt = Date.now() + 110_000;
  const run = <T>(work: (parser: Parser) => Promise<T>): Promise<T> => {
    const task = chain.then(async () => {
      if (closed || signal?.aborted) throw Object.assign(Error('Leitura cancelada.'), { name: 'AbortError' });
      parser ||= await createBoundedOfficialPdfReader(undefined, { signal, deadlineAt, callTimeoutMs: 30_000, memoryMb: 192 });
      try {
        const result = await work(parser);
        if (resetReader) { await parser.destroy(); parser = undefined; resetReader = false; }
        return result;
      }
      catch (error) {
        if (((error as Error)?.name || '').startsWith('OfficialPdfRead')) { await parser?.destroy(); parser = undefined; }
        throw error;
      }
    });
    chain = task.catch(() => undefined);
    return task;
  };
  return {
    run,
    async readPdf(reader: Parser, bytes: Buffer, hash: string, previous?: CamaraTextProgress) {
      await reader.replaceDocument(bytes);
      let progress = previous?.hash === hash ? previous : undefined;
      if (!progress) {
        const native = await reader.getText();
        if (native.pages.length !== native.total || native.total > 2000) throw Error('Orçamento ou enumeração de páginas PDF inválida.');
        const pages = native.pages.map(page => ({ number: page.num, text: page.text })) as Page[];
        let textless = pages.filter(page => !page.text.trim()).map(page => page.number);
        if (textless.length) {
          try {
            const images = await reader.getImage({ partial: textless, imageBuffer: false, imageDataUrl: false, imageThreshold: 0 });
            // Same criterion as the existing SP reader: OCR textless raster pages.
            textless = textless.filter(number => images.pages.find(page => page.pageNumber === number)?.images.length !== 0);
          } catch { /* If inventory fails, attempt rendering all textless pages. */ }
        }
        progress = { hash, total: native.total, pages, remaining: textless, attempts: {}, rejected: [] };
      }
      if (progress.remaining.length) {
        const info = await reader.getInfo({ parsePageInfo: true });
        ocr ||= createOfficialPdfOcrSession({ signal, deadlineAt, maxPages: 8, maxPagePixels: 4_000_000, maxRenderScale: 3, maxPageTimeoutMs: 15_000, rotationFallback: true });
        for (const number of progress.remaining) {
          const geometry = info.pages.find(page => page.pageNumber === number);
          if (!geometry) throw Error('Geometria de página oficial ausente.');
          const result = await ocr.recognizePage(reader, number, geometry);
          if (result.status === 'aborted') throw Object.assign(Error('Leitura cancelada.'), { name: 'AbortError' });
          if (['page-budget', 'queue-full'].includes(result.status) || result.status === 'deadline' && Date.now() >= deadlineAt) break;
          if (result.status === 'recognized') {
            const page = progress.pages.find(page => page.number === number)!;
            page.text = result.text;
            page.ocr = { confidence: result.confidence, modelSha256: result.modelSha256, ...(result.rotationDegrees !== undefined ? { rotationDegrees: result.rotationDegrees } : {}) };
            if (!result.text.trim() || result.confidence < 40) progress.rejected.push(number);
            progress.remaining = progress.remaining.filter(value => value !== number);
          } else {
            progress.attempts[number] = (progress.attempts[number] || 0) + 1;
            if (progress.attempts[number] >= 3) {
              progress.rejected.push(number);
              progress.remaining = progress.remaining.filter(value => value !== number);
            }
            if (['deadline', 'render-error', 'worker-error'].includes(result.status)) { resetReader = true; break; }
          }
        }
      }
      const ocrPages = progress.pages.filter(page => page.ocr).map(page => ({ page: page.number, ...page.ocr! }));
      const reading: CamaraTextReading = { method: ocrPages.length ? ocrPages.length === progress.total ? 'ocr' : 'mixed' : 'native',
        totalPages: progress.total, ocrPages, ...(ocrPages.length ? { model: OCR_MODEL.name } : {}) };
      const warnings = ocrPages.length ? [
        'Texto reconhecido por OCR local nas páginas ' + ocrPages.map(page => page.page).join(', ') + '. Transcrição automática sujeita a erros; confira a fonte. Modelo ' + OCR_MODEL.name + '; SHA-256 ' + OCR_MODEL.sha256 + '.',
      ] : [];
      const rotated = ocrPages.filter(page => page.rotationDegrees);
      if (rotated.length) warnings.push('Rotação para leitura OCR: ' + rotated.map(page => page.page + ' (' + page.rotationDegrees + '°)').join(', ') + '.');
      if (progress.rejected.length) warnings.push('Páginas sem transcrição OCR suficientemente legível: ' + progress.rejected.join(', ') + '.');
      // Publish body only after visiting every raster page; metadata remains useful meanwhile.
      return { body: progress.remaining.length ? '' : progress.pages.map(page => page.text).join('\n').trim(), reading, warnings, complete: !progress.remaining.length,
        unverified: !!progress.rejected.length, progress };
    },
    async close() { closed = true; await chain; await ocr?.close(); await parser?.destroy(); parser = undefined; ocr = undefined; },
  };
}
