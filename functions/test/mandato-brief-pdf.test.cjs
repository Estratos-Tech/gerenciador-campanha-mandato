const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { PDFDocument } = require("pdf-lib");
const { PDFName, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream } = require("pdf-lib");
const { createHash } = require("node:crypto");
const { PDFParse } = require("pdf-parse");
const { renderMandatoBriefPdf } = require("../lib/mandato-brief-pdf");
function input(overrides = {}) {
  return {
    reportId: "a".repeat(64),
    contentHash: "b".repeat(64),
    createdAt: "2026-12-03T12:00:00.000Z",
    years: [2025, 2026],
    scopeLabel: "Cidade Sintética/RO",
    body:
      "Resumo factual do gabinete\n\nExercícios 2025 e 2026: indicações, execução e posição disponíveis.\n\n2025: R$ -1.234,56 de parcelas conhecidas; cobertura parcial.\n\n2026: valor indisponível; ausência não confirma zero.\n\nReferências orçamentárias:\n\n[budget:2025] posição 2026-12-03T12:00:00Z; escopo " +
      "c".repeat(64) +
      ".",
    notice: "Pagamento publicado não confirma crédito bancário nem entrega física.",
    ...overrides,
  };
}
async function text(bytes) {
  const parser = new PDFParse({ data: bytes });
  try {
    return await parser.getText();
  } finally {
    await parser.destroy();
  }
}
test("C09 PDF incorpora fonte e conserva acentos, valores com sinal, lacunas e referências", async () => {
  const result = await renderMandatoBriefPdf(input()),
    pdf = await PDFDocument.load(result.bytes),
    extracted = await text(result.bytes);
  assert.equal(pdf.getPageCount(), result.pages);
  assert.equal(result.pages, 1);
  assert.equal(pdf.getAuthor(), "Mandato Prime");
  assert.match(extracted.text, /indicações, execução e posição/);
  assert.match(extracted.text, /R\$ -1\.234,56/);
  assert.match(extracted.text, /ausência não confirma zero/);
  assert.match(extracted.text, /\[budget:2025\]/);
  assert.match(extracted.text, /crédito bancário nem entrega física/);
  assert.equal(pdf.getCreationDate().toISOString(), input().createdAt);
  const fonts = pdf.getPages()[0].node.Resources().lookup(PDFName.of("Font"), PDFDict);
  const font = fonts.lookup(fonts.keys()[0], PDFDict),
    descendant = font.lookup(PDFName.of("DescendantFonts"), PDFArray).lookup(0, PDFDict);
  const descriptor = descendant.lookup(PDFName.of("FontDescriptor"), PDFDict),
    embedded = descriptor.lookup(PDFName.of("FontFile2"), PDFRawStream);
  // Text extraction can pass while glyph outlines disappear. Preserve the font's original glyph IDs.
  assert.equal(
    createHash("sha256").update(decodePDFRawStream(embedded).decode()).digest("hex"),
    "29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031",
  );
  assert.equal(pdf.catalog.has(require("pdf-lib").PDFName.of("OpenAction")), false);
});
test("C09 PDF pagina texto longo sem perder o fim nem duplicar o conteúdo", async () => {
  const paragraphs = Array.from(
    { length: 90 },
    (_, i) =>
      `Registro ${String(i).padStart(3, "0")}: informação sintética com fonte preservada e cobertura parcial. ` +
      "Palavra ".repeat(35),
  );
  const result = await renderMandatoBriefPdf(
    input({ body: paragraphs.join("\n\n") + "\n\nMARCADOR FINAL ÚNICO" }),
  );
  assert.ok(result.pages > 2);
  const extracted = await text(result.bytes);
  assert.equal((extracted.text.match(/MARCADOR FINAL ÚNICO/g) || []).length, 1);
  for (let i = 0; i < 90; i++)
    assert.equal(
      (extracted.text.match(new RegExp(`Registro ${String(i).padStart(3, "0")}:`, "g")) || [])
        .length,
      1,
    );
  for (let page = 1; page <= result.pages; page++)
    assert.ok(extracted.text.includes(`${page} / ${result.pages}`));
});
test("C09 PDF recusa caracteres sem glifo e recorte excessivo sem substituição silenciosa", async () => {
  await assert.rejects(
    renderMandatoBriefPdf(input({ body: "Conteúdo 😀" })),
    (error) =>
      error.code === "failed-precondition" && error.details.reason === "REPORT_GLYPH_UNAVAILABLE",
  );
  await assert.rejects(renderMandatoBriefPdf(input({ body: "x".repeat(240001) })), {
    code: "resource-exhausted",
  });
  await assert.rejects(
    renderMandatoBriefPdf(input({ body: "Linha de referência\n".repeat(5000) })),
    { code: "resource-exhausted" },
  );
});

test("C09 PDF em background admite mais de 80 páginas e preserva o marcador final", async () => {
  const report = input({
    body: "Linha de referência\n".repeat(4100) + "MARCADOR FINAL ASSÍNCRONO",
  });
  const result = await renderMandatoBriefPdf(report, "background"),
    pdf = await PDFDocument.load(result.bytes);
  assert.ok(result.pages > 80 && result.pages <= 240);
  assert.equal(pdf.getPageCount(), result.pages);
  const extracted = await text(result.bytes);
  assert.match(extracted.text, /MARCADOR FINAL ASSÍNCRONO/);
});
