const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createBoundedOfficialPdfReader } = require('../lib/official-pdf-reader');
const { nativeTextAndBlankPagePdf, syntheticScannedPdf } = require('./official-pdf-fixtures.cjs');

test('leitor isolado extrai texto e localizadores de PDF fictício somente em RAM', async () => {
  const parser = await createBoundedOfficialPdfReader(nativeTextAndBlankPagePdf('SUS TEXTO SINTETICO'));
  try {
    const text = await parser.getText();
    assert.match(text.pages[0].text, /SUS TEXTO SINTETICO/);
    const info = await parser.getInfo({ parsePageInfo: true });
    assert.equal(info.total, 2); assert.equal(info.pages[0].pageNumber, 1);
    assert.ok(info.pages[0].width > 0);
  } finally { await parser.destroy(); }
});

test('leitor isolado inventaria e renderiza a página escaneada para OCR sem gravar imagem', async () => {
  const parser = await createBoundedOfficialPdfReader(syntheticScannedPdf());
  try {
    const images = await parser.getImage({ imageBuffer: false, imageDataUrl: false, imageThreshold: 0 });
    assert.equal(images.pages[0].images.length, 1);
    const screenshot = await parser.getScreenshot({ partial: [1], scale: 1, imageBuffer: true, imageDataUrl: false });
    assert.ok(screenshot.pages[0].data.byteLength > 0);
    assert.ok(screenshot.pages[0].width * screenshot.pages[0].height > 0);
  } finally { await parser.destroy(); }
});

test('prazo interrompe a inicialização/leitura e libera o recurso para o próximo PDF', async () => {
  const parser = await createBoundedOfficialPdfReader(syntheticScannedPdf(), { callTimeoutMs: 1 });
  await assert.rejects(parser.getText(), { name: 'OfficialPdfReadTimeoutError' });
  await parser.destroy();
  const next = await createBoundedOfficialPdfReader(nativeTextAndBlankPagePdf('LEITURA APOS TIMEOUT'));
  try { assert.match((await next.getText()).pages[0].text, /LEITURA APOS TIMEOUT/); }
  finally { await next.destroy(); }
});

test('cancelamento encerra o processamento isolado sem entregar conteúdo tardio', async () => {
  const controller = new AbortController();
  const parser = await createBoundedOfficialPdfReader(syntheticScannedPdf(), { signal: controller.signal });
  const pending = parser.getText();
  controller.abort();
  await assert.rejects(pending, { name: 'OfficialPdfReadCancelledError' });
  await assert.rejects(parser.getText(), /encerrad/);
  await parser.destroy();
});

test('cancelamento entre a reserva e a criação do processo não inicia uma leitura órfã', async () => {
  const controller = new AbortController();
  const pending = createBoundedOfficialPdfReader(syntheticScannedPdf(), { signal: controller.signal });
  controller.abort();
  let parser;
  try { await assert.rejects(pending.then(value => { parser = value; return value; }), { name: 'OfficialPdfReadCancelledError' }); }
  finally { await parser?.destroy(); }
});

test('cancelamento na fila de PDF libera a espera e permite nova leitura após liberar os processos', async () => {
  const first = await createBoundedOfficialPdfReader(syntheticScannedPdf());
  const second = await createBoundedOfficialPdfReader(syntheticScannedPdf());
  const controller = new AbortController();
  try {
    const waiting = createBoundedOfficialPdfReader(syntheticScannedPdf(), { signal: controller.signal });
    controller.abort();
    await assert.rejects(waiting, { name: 'OfficialPdfReadCancelledError' });
  } finally { await first.destroy(); await second.destroy(); }
  const next = await createBoundedOfficialPdfReader(nativeTextAndBlankPagePdf('FILA LIBERADA'));
  try { assert.match((await next.getText()).pages[0].text, /FILA LIBERADA/); }
  finally { await next.destroy(); }
});

test('inventário parcial de imagens não decodifica páginas que já têm texto nativo', async () => {
  const parser = await createBoundedOfficialPdfReader(syntheticScannedPdf('SAUDE SUS', 3));
  try {
    const images = await parser.getImage({ partial: [2], imageBuffer: false, imageDataUrl: false, imageThreshold: 0 });
    assert.deepEqual(images.pages.map(page => page.pageNumber), [2]);
    assert.equal(images.pages[0].images.length, 1);
  } finally { await parser.destroy(); }
});
