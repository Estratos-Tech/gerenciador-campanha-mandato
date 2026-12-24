import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const OCR_MODEL = {
  name: '@tesseract.js-data/por@1.0.0/4.0.0_best_int',
  sha256: 'dacebc1386ddaaf8389f81094236cca0d690897cde693d48cbdaa881c86e2b4c',
} as const;

export type OcrPageGeometry = { width: number; height: number };
export type OcrPageRenderer = {
  getScreenshot(input: { partial: number[]; scale: number; imageBuffer: true; imageDataUrl: false }): Promise<{
    pages: Array<{ pageNumber: number; width: number; height: number; data: Uint8Array }>;
  }>;
};
export type OcrPageResult =
  | { status: 'recognized'; pageNumber: number; text: string; confidence: number; rotationDegrees?: number; width: number; height: number; model: string; modelSha256: string; elapsedMs: number }
  | { status: 'aborted' | 'deadline' | 'page-budget' | 'queue-full' | 'page-too-large' | 'render-error' | 'worker-error'; pageNumber: number; reason: string };
export type OfficialPdfOcrSession = {
  recognizePage(parser: OcrPageRenderer, pageNumber: number, geometry: OcrPageGeometry): Promise<OcrPageResult>;
  close(): Promise<void>;
};
export type OfficialPdfOcrOptions = {
  signal?: AbortSignal;
  deadlineAt?: number;
  maxElapsedMs?: number;
  maxPages?: number;
  maxPagePixels?: number;
  maxPageTimeoutMs?: number;
  rotationFallback?: boolean;
  maxRenderScale?: number;
};

type Worker = {
  recognize(image: Uint8Array, options?: { rotateRadians: number }): Promise<{ data: { text?: unknown; confidence?: unknown } }>;
  terminate(): Promise<unknown>;
};
type CreateWorker = (language: string, oem: number, options: Record<string, unknown>) => Promise<Worker>;
let globalOcrQueue: Promise<void> = Promise.resolve();
let globalOcrQueued = 0;
const MAX_GLOBAL_OCR_QUEUE = 6;

const localRequire = createRequire(__filename);
const modelDirectory = path.join(path.dirname(localRequire.resolve('@tesseract.js-data/por')), '4.0.0_best_int');
const modelPath = path.join(modelDirectory, 'por.traineddata.gz');
const workerPath = path.resolve(path.dirname(localRequire.resolve('tesseract.js')), 'worker-script', 'node', 'index.js');
const corePath = path.dirname(localRequire.resolve('tesseract.js-core'));

function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason || new Error('OCR abortado.'));
  return new Promise<T>((resolve, reject) => {
    const aborted = () => reject(signal.reason || new Error('OCR abortado.'));
    signal.addEventListener('abort', aborted, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', aborted));
  });
}

function safeText(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

async function rotateRaster(bytes: Uint8Array, degrees: number, maxPixels: number): Promise<Uint8Array> {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.length < 24 || data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || data.readUInt32BE(16) * data.readUInt32BE(20) > maxPixels) throw Error('Raster fora do orçamento.');
  const { createCanvas, loadImage } = localRequire('@napi-rs/canvas') as typeof import('@napi-rs/canvas');
  const image = await loadImage(data);
  if (image.width * image.height > maxPixels) throw Error('Raster fora do orçamento.');
  const sideways = Math.abs(degrees) === 90;
  const canvas = createCanvas(sideways ? image.height : image.width, sideways ? image.width : image.height);
  const context = canvas.getContext('2d');
  context.translate(canvas.width / 2, canvas.height / 2); context.rotate(degrees * Math.PI / 180);
  context.drawImage(image, -image.width / 2, -image.height / 2);
  return canvas.toBuffer('image/png');
}

function waitForQueuedResult(job: Promise<OcrPageResult>, signal: AbortSignal | undefined, deadlineAt: number, pageNumber: number) {
  if (signal?.aborted) return Promise.resolve<OcrPageResult>({ status: 'aborted', pageNumber, reason: 'consulta cancelada na fila OCR' });
  const remainingMs = deadlineAt - Date.now();
  if (remainingMs <= 0) return Promise.resolve<OcrPageResult>({ status: 'deadline', pageNumber, reason: 'orçamento total esgotado na fila OCR' });
  return new Promise<OcrPageResult>(resolve => {
    let settled = false;
    const finish = (result: OcrPageResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve(result);
    };
    const onAbort = () => finish({ status: 'aborted', pageNumber, reason: 'consulta cancelada na fila OCR' });
    const timer = setTimeout(() => finish({ status: 'deadline', pageNumber, reason: 'orçamento total esgotado na fila OCR' }), remainingMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    job.then(finish, () => finish({ status: 'worker-error', pageNumber, reason: 'fila OCR falhou' }));
  });
}

export function createOfficialPdfOcrSession(options: OfficialPdfOcrOptions = {}): OfficialPdfOcrSession {
  const maxPages = Math.max(0, Math.min(8, Math.floor(options.maxPages ?? 2)));
  const maxPagePixels = Math.max(10_000, Math.min(4_000_000, Math.floor(options.maxPagePixels ?? 2_000_000)));
  const maxPageTimeoutMs = Math.max(250, Math.min(15_000, Math.floor(options.maxPageTimeoutMs ?? 10_000)));
  const deadlineAt = options.deadlineAt ?? Date.now() + Math.max(0, Math.min(120_000, options.maxElapsedMs ?? 110_000));
  let startedPages = 0;
  let closed = false;
  let worker: Worker | undefined;
  let workerPromise: Promise<Worker> | undefined;
  let queue: Promise<void> = Promise.resolve();

  const disposeWorker = async () => {
    const current = worker;
    worker = undefined;
    workerPromise = undefined;
    if (current) {
      try { await current.terminate(); } catch { /* Best-effort worker cleanup. */ }
    }
  };

  const ensureWorker = async (signal: AbortSignal) => {
    if (!workerPromise) {
      const creating = (async () => {
        const model = await readFile(modelPath);
        const hash = createHash('sha256').update(model).digest('hex');
        if (hash !== OCR_MODEL.sha256) throw new Error('Modelo OCR local não corresponde ao hash fixado.');
        const tesseract = localRequire('tesseract.js') as { createWorker: CreateWorker };
        const created = await tesseract.createWorker('por', 1, {
          langPath: modelDirectory,
          workerPath,
          corePath,
          cacheMethod: 'none',
          gzip: true,
          logger: () => undefined,
        });
        if (signal.aborted || closed) {
          await created.terminate();
          throw new Error('Inicialização do worker cancelada.');
        }
        worker = created;
        return created;
      })();
      workerPromise = creating;
      void creating.catch(() => { if (workerPromise === creating) workerPromise = undefined; });
    }
    try { return await withAbort(workerPromise, signal); }
    catch (error) {
      if (signal.aborted) {
        const pending = workerPromise;
        workerPromise = undefined;
        void pending?.then(value => value.terminate()).catch(() => undefined);
      }
      throw error;
    }
  };

  const recognizePage = async (parser: OcrPageRenderer, pageNumber: number, geometry: OcrPageGeometry): Promise<OcrPageResult> => {
    if (closed) return { status: 'worker-error', pageNumber, reason: 'sessão OCR encerrada' };
    if (options.signal?.aborted) return { status: 'aborted', pageNumber, reason: 'consulta cancelada' };
    if (Date.now() >= deadlineAt) return { status: 'deadline', pageNumber, reason: 'orçamento total da consulta esgotado' };
    if (startedPages >= maxPages) return { status: 'page-budget', pageNumber, reason: 'limite de páginas OCR desta consulta atingido' };
    if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || !Number.isFinite(geometry.width) || !Number.isFinite(geometry.height) || geometry.width <= 0 || geometry.height <= 0) {
      return { status: 'page-too-large', pageNumber, reason: 'geometria de página inválida' };
    }
    const nativePixels = geometry.width * geometry.height;
    let scale = Math.min(Math.max(1, Math.min(3, options.maxRenderScale ?? 2)), Math.sqrt(maxPagePixels / nativePixels));
    const size = () => ({ width: Math.ceil(geometry.width * scale), height: Math.ceil(geometry.height * scale) });
    // Scanned PDFs often use image dimensions as their MediaBox. Downsample the
    // page while keeping the raster budget, including integer rounding.
    for (let attempt = 0; attempt < 4; attempt++) {
      const target = size(), pixels = target.width * target.height;
      if (pixels <= maxPagePixels) break;
      scale *= Math.sqrt(maxPagePixels / pixels) * 0.999;
    }
    const target = size();
    if (!Number.isFinite(scale) || scale <= 0 || Math.min(target.width, target.height) < 256 ||
        Math.max(target.width, target.height) > 8192 || target.width * target.height > maxPagePixels) {
      return { status: 'page-too-large', pageNumber, reason: 'página não cabe no teto de pixels com geometria legível' };
    }

    startedPages++;
    if (globalOcrQueued >= MAX_GLOBAL_OCR_QUEUE) return { status: 'queue-full', pageNumber, reason: 'fila OCR global cheia; página permanecerá pendente' };
    globalOcrQueued++;
    const job = globalOcrQueue.then(async (): Promise<OcrPageResult> => {
      globalOcrQueued--;
      if (closed) return { status: 'worker-error', pageNumber, reason: 'sessão OCR encerrada' };
      if (options.signal?.aborted) return { status: 'aborted', pageNumber, reason: 'consulta cancelada na fila OCR' };
      const remainingMs = Math.min(maxPageTimeoutMs, deadlineAt - Date.now());
      if (remainingMs <= 0) return { status: 'deadline', pageNumber, reason: 'orçamento total da consulta esgotado na fila OCR' };
      const pageStartedAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error('deadline')), remainingMs);
      const cancelFromCaller = () => controller.abort(options.signal?.reason || new Error('aborted'));
      options.signal?.addEventListener('abort', cancelFromCaller, { once: true });
      const signal = controller.signal;
      let screenshot: { pageNumber: number; width: number; height: number; data: Uint8Array } | undefined;
      try {
        try {
          const rendered = await withAbort(parser.getScreenshot({ partial: [pageNumber], scale, imageBuffer: true, imageDataUrl: false }), signal);
          screenshot = rendered.pages.find(page => page.pageNumber === pageNumber);
        } catch {
          if (options.signal?.aborted) return { status: 'aborted', pageNumber, reason: 'consulta cancelada durante renderização' };
          if (signal.aborted) return { status: 'deadline', pageNumber, reason: 'prazo OCR da consulta esgotado durante renderização' };
          return { status: 'render-error', pageNumber, reason: 'renderização da página falhou' };
        }
        if (!screenshot?.data?.byteLength || screenshot.width * screenshot.height > maxPagePixels) return { status: 'render-error', pageNumber, reason: 'renderização de página vazia ou acima do teto de pixels' };
        const currentWorker = await ensureWorker(signal);
        const recognition = currentWorker.recognize(screenshot.data);
        let result = await withAbort(recognition, signal), rotationDegrees = 0;
        if (options.rotationFallback && (!safeText(result.data.text) || Number(result.data.confidence) < 60)) {
          for (const degrees of [90, -90, 180]) {
            if (signal.aborted) break;
            try {
              const raster = await rotateRaster(screenshot.data, degrees, maxPagePixels);
              const alternate = await withAbort(currentWorker.recognize(raster), signal);
              if (safeText(alternate.data.text) && Number(alternate.data.confidence) > Number(result.data.confidence || 0)) { result = alternate; rotationDegrees = degrees; }
              if (Number(result.data.confidence) >= 60) break;
            } catch { await disposeWorker(); break; }
          }
        }
        if (options.signal?.aborted) return { status: 'aborted', pageNumber, reason: 'consulta cancelada durante OCR' };
        return {
          status: 'recognized', pageNumber, text: safeText(result.data.text),
          confidence: Number.isFinite(Number(result.data.confidence)) ? Math.max(0, Math.min(100, Number(result.data.confidence))) : 0,
          ...(options.rotationFallback ? { rotationDegrees } : {}),
          width: screenshot.width, height: screenshot.height, model: OCR_MODEL.name, modelSha256: OCR_MODEL.sha256,
          elapsedMs: Math.max(0, Date.now() - pageStartedAt),
        };
      } catch (error) {
        await disposeWorker();
        if (options.signal?.aborted) return { status: 'aborted', pageNumber, reason: 'consulta cancelada durante OCR' };
        if (controller.signal.aborted) return { status: 'deadline', pageNumber, reason: 'prazo OCR da consulta esgotado' };
        return { status: 'worker-error', pageNumber, reason: error instanceof Error && /hash fixado/.test(error.message) ? 'hash do modelo OCR não confere' : 'worker OCR falhou' };
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', cancelFromCaller);
        screenshot = undefined;
      }
    });
    globalOcrQueue = job.then(() => undefined, () => undefined);
    queue = job.then(() => undefined, () => undefined);
    return waitForQueuedResult(job, options.signal, deadlineAt, pageNumber);
  };

  return {
    recognizePage,
    async close() {
      if (closed) return;
      closed = true;
      await queue;
      await disposeWorker();
      if (workerPromise && !worker) void workerPromise.then(value => value.terminate()).catch(() => undefined);
    },
  };
}
