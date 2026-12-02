const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deflateSync } = require('node:zlib');
const { PDFParse } = require('pdf-parse');
const { createOfficialPdfOcrSession, OCR_MODEL } = require('../lib/official-pdf-ocr');

function syntheticScannedPdf(pageWidth = 612, pageHeight = 792) {
  const width = 1200, height = 220, scale = 12;
  const glyphs = {
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  };
  const pixels = Buffer.alloc(width * height * 3, 255);
  const phrase = 'SAUDE SUS';
  let x = 72;
  for (const character of phrase) {
    if (character === ' ') { x += scale * 4; continue; }
    glyphs[character].forEach((row, y) => [...row].forEach((bit, column) => {
      if (bit !== '1') return;
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
        const at = ((64 + y * scale + dy) * width + x + column * scale + dx) * 3;
        pixels[at] = pixels[at + 1] = pixels[at + 2] = 0;
      }
    }));
    x += scale * 7;
  }
  const compressed = deflateSync(pixels);
  const content = Buffer.from(`q ${pageWidth} 0 0 ${pageWidth * 112 / 612} 0 ${pageHeight * 340 / 792} cm /Im0 Do Q\n`);
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`),
    Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`), compressed, Buffer.from('\nendstream')]),
    Buffer.concat([Buffer.from(`<< /Length ${content.length} >>\nstream\n`), content, Buffer.from('endstream')]),
  ];
  let document = Buffer.from('%PDF-1.4\n');
  const offsets = [0];
  for (let index = 0; index < objects.length; index++) {
    offsets.push(document.length);
    document = Buffer.concat([document, Buffer.from(`${index + 1} 0 obj\n`), objects[index], Buffer.from('\nendobj\n')]);
  }
  const xrefOffset = document.length;
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.concat([document, Buffer.from(xref)]);
}

test('OCR Node 22 reconhece fixture PDF escaneada em memória com proveniência do modelo', async () => {
  assert.match(process.version, /^v22\./);
  const parser = new PDFParse({ data: new Uint8Array(syntheticScannedPdf()) });
  const session = await createOfficialPdfOcrSession({ maxPages: 1, maxElapsedMs: 12_000, maxPagePixels: 2_000_000 });
  try {
    const info = await parser.getInfo({ parsePageInfo: true });
    const result = await session.recognizePage(parser, 1, info.pages[0]);
    assert.equal(result.status, 'recognized');
    // The fixture uses a tiny bitmap alphabet; require a known word, not full fidelity.
    assert.match(result.text.trim(), /SUS/);
    assert.ok(Number.isFinite(result.confidence) && result.confidence >= 0 && result.confidence <= 100);
    assert.equal(result.modelSha256, OCR_MODEL.sha256);
    assert.equal(result.pageNumber, 1);
  } finally {
    await session.close();
    await parser.destroy();
  }
});

test('OCR rejeita geometria ilegível e encerra após o limite de páginas', async () => {
  const session = await createOfficialPdfOcrSession({ maxPages: 1, maxElapsedMs: 12_000, maxPagePixels: 100_000 });
  let screenshots = 0;
  const parser = { getScreenshot: async () => { screenshots++; throw new Error('não deveria renderizar'); } };
  try {
    const tooLarge = await session.recognizePage(parser, 1, { width: 1_000_000, height: 1 });
    assert.equal(tooLarge.status, 'page-too-large');
    assert.equal(screenshots, 0);
    const first = await session.recognizePage(parser, 2, { width: 150, height: 150 });
    assert.equal(first.status, 'render-error');
    const exhausted = await session.recognizePage(parser, 3, { width: 150, height: 150 });
    assert.equal(exhausted.status, 'page-budget');
  } finally { await session.close(); }
});

test('OCR reduz MediaBox grande para o teto de pixels em vez de rejeitar um documento legível', async () => {
  const parser = new PDFParse({ data: new Uint8Array(syntheticScannedPdf(3000, 4000)) });
  const session = createOfficialPdfOcrSession({ maxPages: 1, maxElapsedMs: 15_000, maxPagePixels: 2_000_000 });
  try {
    const info = await parser.getInfo({ parsePageInfo: true });
    const result = await session.recognizePage(parser, 1, info.pages[0]);
    assert.equal(result.status, 'recognized'); assert.match(result.text, /SUS/);
    assert.ok(result.width * result.height <= 2_000_000);
    assert.ok(result.width >= 256 && result.height >= 256);
  } finally { await session.close(); await parser.destroy(); }
});

test('OCR respeita abort antes de iniciar uma página', async () => {
  const controller = new AbortController();
  controller.abort();
  const session = await createOfficialPdfOcrSession({ signal: controller.signal });
  try {
    const result = await session.recognizePage({ getScreenshot: async () => { throw new Error('não deveria renderizar'); } }, 1, { width: 612, height: 792 });
    assert.equal(result.status, 'aborted');
  } finally { await session.close(); }
});

test('OCR aplica deadline da consulta também durante a renderização', async () => {
  const session = await createOfficialPdfOcrSession({ maxPages: 1, maxElapsedMs: 20, maxPageTimeoutMs: 15 });
  const startedAt = Date.now();
  try {
    const result = await session.recognizePage({ getScreenshot: async () => new Promise(resolve => setTimeout(() => resolve({ pages: [] }), 150)) }, 1, { width: 612, height: 792 });
    assert.equal(result.status, 'deadline');
    assert.ok(Date.now() - startedAt < 100);
  } finally { await session.close(); }
});

test('OCR compartilha um único render/worker entre sessões simultâneas', async () => {
  const first = createOfficialPdfOcrSession({ maxPages: 1 });
  const second = createOfficialPdfOcrSession({ maxPages: 1 });
  let active = 0, maximumActive = 0;
  const parser = { getScreenshot: async () => {
    active++; maximumActive = Math.max(maximumActive, active);
    await new Promise(resolve => setTimeout(resolve, 30));
    active--;
    return { pages: [{ pageNumber: 1, width: 1, height: 1, data: new Uint8Array() }] };
  } };
  try {
    const results = await Promise.all([first.recognizePage(parser, 1, { width: 612, height: 792 }), second.recognizePage(parser, 1, { width: 612, height: 792 })]);
    assert.deepEqual(results.map(result => result.status), ['render-error', 'render-error']);
    assert.equal(maximumActive, 1);
  } finally { await Promise.all([first.close(), second.close()]); }
});

test('OCR devolve cancelamento enquanto a página espera na fila global', async () => {
  const first = createOfficialPdfOcrSession({ maxPages: 1 });
  const secondController = new AbortController();
  const second = createOfficialPdfOcrSession({ maxPages: 1, signal: secondController.signal });
  const parser = { getScreenshot: async () => {
    await new Promise(resolve => setTimeout(resolve, 120));
    return { pages: [{ pageNumber: 1, width: 1, height: 1, data: new Uint8Array() }] };
  } };
  try {
    const firstPage = first.recognizePage(parser, 1, { width: 612, height: 792 });
    const secondPage = second.recognizePage(parser, 1, { width: 612, height: 792 });
    setTimeout(() => secondController.abort(), 15);
    const secondStartedAt = Date.now();
    assert.equal((await secondPage).status, 'aborted');
    assert.ok(Date.now() - secondStartedAt < 80);
    assert.equal((await firstPage).status, 'render-error');
  } finally { await Promise.all([first.close(), second.close()]); }
});
