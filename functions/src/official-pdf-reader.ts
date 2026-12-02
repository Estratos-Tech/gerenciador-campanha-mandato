import { spawn } from 'node:child_process';
import type { PDFParse } from 'pdf-parse';

type Parser = Pick<PDFParse, 'getText' | 'getInfo' | 'getImage' | 'getScreenshot' | 'destroy'>;
type Options = { signal?: AbortSignal; deadlineAt?: number; callTimeoutMs?: number };
let active = 0;
const waiting: Array<() => void> = [];
const failure = (name: string, message: string) => Object.assign(new Error(message), { name });
const timedOut = () => failure('OfficialPdfReadTimeoutError', 'Prazo de processamento do PDF oficial esgotado.');
const cancelled = () => failure('OfficialPdfReadCancelledError', 'Leitura do PDF oficial cancelada.');

async function acquire(signal: AbortSignal | undefined, deadlineAt: number): Promise<() => void> {
  if (signal?.aborted) throw cancelled();
  if (Date.now() >= deadlineAt) throw timedOut();
  if (waiting.length >= 12) throw failure('OfficialPdfReadQueueError', 'Fila de leitura de PDF ocupada; documento continua parcial.');
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); const index = waiting.indexOf(grant); if (index >= 0) waiting.splice(index, 1); };
    const abort = () => { if (!settled) { settled = true; cleanup(); reject(signal?.aborted ? cancelled() : timedOut()); } };
    const grant = () => {
      if (settled) return;
      settled = true; cleanup(); active++;
      let released = false;
      resolve(() => { if (released) return; released = true; active--; waiting.shift()?.(); });
    };
    const timer = setTimeout(abort, Math.max(1, deadlineAt - Date.now()));
    signal?.addEventListener('abort', abort, { once: true });
    if (active < 2) grant(); else waiting.push(grant);
  });
}

// Code only. Documents cross a private process channel in RAM; no URL/file/output path is accepted.
const workerCode = `
globalThis.fetch=async()=>{throw Error('Network disabled for PDF parser');};
process.once('message',({modulePath,bytes})=>{
const {PDFParse}=require(modulePath);
const parser=new PDFParse({data:new Uint8Array(bytes),isEvalSupported:false});
process.on('message',async ({id,method,options})=>{
 try {
  let result;
  if(method==='getText') {
   const value=await parser.getText(options);
   if(value.pages.reduce((n,p)=>n+p.text.length,0)>20000000) throw Object.assign(Error(),{name:'PdfTextBudgetError'});
   result={pages:value.pages.map(p=>({text:p.text,pageNumber:p.pageNumber})),total:value.total};
  } else if(method==='getInfo') {
   const value=await parser.getInfo(options);
   result={total:value.total,pages:value.pages.map(p=>({pageNumber:p.pageNumber,width:p.width,height:p.height}))};
  } else if(method==='getImage') {
   const value=await parser.getImage({partial:options?.partial,imageBuffer:false,imageDataUrl:false,imageThreshold:0});
   result={pages:value.pages.map(p=>({pageNumber:p.pageNumber,images:p.images.map(()=>({}))}))};
  } else if(method==='getScreenshot') {
   const value=await parser.getScreenshot({...options,imageBuffer:true,imageDataUrl:false});
   result={pages:value.pages.map(p=>({pageNumber:p.pageNumber,width:p.width,height:p.height,data:p.data}))};
  } else throw Object.assign(Error(),{name:'PdfOperationError'});
  process.send({id,result});
 } catch(error) {
  const category=/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(error?.name||'')?error.name:'PdfParseError';
  process.send({id,error:category});
 }
});
});`;

/** Native PDF parsing is isolated so cancellation/deadlines can terminate its CPU work. */
export async function createBoundedOfficialPdfReader(bytes: Uint8Array, options: Options = {}): Promise<Parser> {
  const deadlineAt = Math.min(options.deadlineAt ?? Date.now() + 120_000, Date.now() + 120_000);
  const release = await acquire(options.signal, deadlineAt);
  if (options.signal?.aborted || Date.now() >= deadlineAt) { release(); throw options.signal?.aborted ? cancelled() : timedOut(); }
  let worker: ReturnType<typeof spawn>;
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(?:path|systemroot|windir|temp|tmp)$/i.test(key)));
    worker = spawn(process.execPath, ['--max-old-space-size=256', '-e', workerCode], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], serialization: 'advanced', env });
    worker.send!({ modulePath: require.resolve('pdf-parse'), bytes: Buffer.from(bytes) });
  } catch { release(); throw failure('OfficialPdfReadError', 'Não foi possível iniciar a leitura isolada do PDF.'); }
  worker.stdout?.resume(); worker.stderr?.resume();
  let closed = false, sequence = 0;
  let stopping: Promise<void> | undefined;
  let pending: { id: number; resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> } | undefined;
  const close = (error = failure('OfficialPdfReadClosedError', 'Leitura do PDF oficial encerrada.')): Promise<void> => {
    if (stopping) return stopping;
    closed = true; clearTimeout(lifetime); options.signal?.removeEventListener('abort', onAbort);
    if (pending) { clearTimeout(pending.timer); pending.reject(error); pending = undefined; }
    stopping = new Promise<void>(resolve => { if (worker.exitCode !== null || worker.signalCode !== null) resolve(); else { worker.once('close', () => resolve()); worker.kill(); } }).finally(release);
    return stopping;
  };
  const onAbort = () => { void close(cancelled()); };
  const lifetime = setTimeout(() => { void close(timedOut()); }, Math.max(1, deadlineAt - Date.now()));
  options.signal?.addEventListener('abort', onAbort, { once: true });
  worker.on('message', (message: { id: number; result?: unknown; error?: string }) => {
    if (!pending || pending.id !== message.id) return;
    const current = pending; pending = undefined; clearTimeout(current.timer);
    if (message.error) { current.reject(failure('OfficialPdfReadError', `PDF oficial não pôde ser processado (${message.error}).`)); void close(); }
    else current.resolve(message.result);
  });
  worker.on('error', () => { void close(failure('OfficialPdfReadError', 'Processamento isolado do PDF falhou.')); });
  worker.on('exit', () => { if (!closed) void close(failure('OfficialPdfReadError', 'Processamento isolado do PDF foi interrompido.')); });
  const call = (method: string, input?: unknown): Promise<unknown> => {
    if (closed) return Promise.reject(failure('OfficialPdfReadClosedError', 'Leitura do PDF oficial encerrada.'));
    if (options.signal?.aborted) { void close(cancelled()); return Promise.reject(cancelled()); }
    if (pending) return Promise.reject(failure('OfficialPdfReadError', 'Uma leitura deste PDF já está em andamento.'));
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => { void close(timedOut()); }, Math.max(1, Math.min(options.callTimeoutMs ?? 20_000, 30_000, deadlineAt - Date.now())));
      pending = { id, resolve, reject, timer };
      worker.send!({ id, method, options: input }, error => { if (error) void close(failure('OfficialPdfReadError', 'Canal isolado de leitura do PDF foi interrompido.')); });
    });
  };
  return { getText: input => call('getText', input), getInfo: input => call('getInfo', input), getImage: input => call('getImage', input), getScreenshot: input => call('getScreenshot', input), destroy: () => close() } as Parser;
}
