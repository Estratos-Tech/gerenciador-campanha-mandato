const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createBoundedOfficialPdfReader } = require('../lib/official-pdf-reader');
const { nativeTextAndBlankPagePdf, syntheticScannedPdf } = require('./official-pdf-fixtures.cjs');

test('o mesmo processo lê dois PDFs sucessivos sem misturar os textos', async t => {
  const child = require('node:child_process'), original = child.spawn; let starts = 0;
  t.mock.method(child, 'spawn', (...args) => { starts++; return original(...args); });
  const parser = await createBoundedOfficialPdfReader(nativeTextAndBlankPagePdf('PRIMEIRO SINTETICO'));
  try {
    assert.match((await parser.getText()).pages[0].text, /PRIMEIRO/);
    await parser.replaceDocument(nativeTextAndBlankPagePdf('SEGUNDO SINTETICO'));
    const value = await parser.getText();
    assert.match(value.pages[0].text, /SEGUNDO/); assert.doesNotMatch(value.pages[0].text, /PRIMEIRO/);
    assert.equal(starts, 1);
  } finally { await parser.destroy(); }
});

test('leitor isolado extrai Word OOXML de Buffer e recusa outro ZIP', async () => {
  const { zipSync, strToU8 } = require('fflate');
  const docx = zipSync({
    '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/></Types>'),
    'word/document.xml': strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>SUS saúde e orçamento sintético</w:t></w:r></w:p></w:body></w:document>'),
    'word/footnotes.xml': strToU8('<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:footnote w:id="1"><w:p><w:r><w:t>NOTA SINTETICA</w:t></w:r></w:p></w:footnote></w:footnotes>'),
    'padding.bin': Buffer.alloc(800, 123),
  }, { level: 0 });
  const parser = await createBoundedOfficialPdfReader(nativeTextAndBlankPagePdf('WORD TEST'));
  try {
    const result = await parser.getWordText(docx);
    assert.match(result.text, /SUS saúde e orçamento sintético/);
    assert.match(result.text, /NOTA SINTETICA/);
    assert.doesNotMatch(result.text, /\\n/, 'seções Word devem usar quebras reais, sem escape literal');
    await assert.rejects(parser.getWordText(zipSync({'other.txt': strToU8('outro zip')})));
  } finally { await parser.destroy(); }
});


test('leitor isolado extrai texto e localizadores de PDF fictício somente em RAM', async () => {
  const parser = await createBoundedOfficialPdfReader(nativeTextAndBlankPagePdf('SUS TEXTO SINTETICO'));
  try {
    const text = await parser.getText();
    assert.deepEqual(text.pages.map(page => page.num), [1, 2]);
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
