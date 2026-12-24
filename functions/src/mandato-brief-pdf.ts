import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { HttpsError } from "firebase-functions/v2/https";

export type BriefPdfInput = {
  reportId: string;
  createdAt: string;
  years: readonly number[];
  scopeLabel: string;
  body: string;
  notice: string;
  contentHash: string;
};
export type EventPdfAppendix = {
  photos: { id: string; mime: string; bytes: Uint8Array }[];
};
const fontHash = "29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031";
let bundledFont: Promise<Buffer> | undefined;
function fontBytes() {
  return (bundledFont ??= readFile(join(__dirname, "../assets/mandato-report/Inter.ttf")).then(
    (bytes) => {
      if (createHash("sha256").update(bytes).digest("hex") !== fontHash)
        throw new HttpsError("failed-precondition", "Fonte do relatório indisponível.");
      return bytes;
    },
  ));
}
const ink = rgb(0.09, 0.16, 0.23),
  muted = rgb(0.34, 0.4, 0.47),
  accent = rgb(0.04, 0.38, 0.43),
  rule = rgb(0.81, 0.86, 0.88);
const width = 595.28,
  height = 841.89,
  margin = 48,
  bottom = 64,
  lineWidth = width - margin * 2;
const inlineLimits = { pages: 80, text: 240000, bytes: 5 * 1024 * 1024 };
const tooLarge = (): never => {
  throw new HttpsError(
    "resource-exhausted",
    "Reduza o recorte para exportar este relatório em PDF.",
  );
};
const headings = new Set([
  "Resumo factual do gabinete",
  "Roteiro de conferência do gabinete",
  "Perguntas sugeridas para conferência:",
  "Eventos internos:",
  "Produção legislativa salva:",
  "Referências orçamentárias:",
]);

/** Prints only the immutable factual body; all financial calculations remain in C05. */
export async function renderMandatoBriefPdf(
  input: BriefPdfInput,
  mode: "inline" | "background" = "inline",
  eventAppendix?: EventPdfAppendix,
): Promise<{ bytes: Uint8Array; pages: number }> {
  const limits =
    mode === "background" ? { pages: 240, text: 600000, bytes: 15 * 1024 * 1024 } : inlineLimits;
  if (
    !/^[a-f0-9]{64}$/.test(input.reportId) ||
    !/^[a-f0-9]{64}$/.test(input.contentHash) ||
    !Number.isFinite(Date.parse(input.createdAt))
  )
    throw new HttpsError("failed-precondition", "Identificação do relatório indisponível.");
  if (input.body.length + input.notice.length + input.scopeLabel.length > limits.text) tooLarge();
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  // The variable Inter font loses glyph outlines with fontkit's subset mapping.
  // Preserve its original glyph IDs and embed the complete licensed font.
  const font = await pdf.embedFont(await fontBytes(), { subset: false }),
    characters = new Set(font.getCharacterSet());
  const normalize = (text: string) => {
    const value = text
      .normalize("NFC")
      .replace(/\r\n?/g, "\n")
      .replace(/\t/g, "    ")
      .replace(/[\u2010-\u2015]/g, "-");
    let result = "";
    for (const char of value) {
      const code = char.codePointAt(0)!;
      if (char !== "\n" && (code < 32 || code === 127 || !characters.has(code))) {
        if (eventAppendix) {
          result += `[U+${code.toString(16).toUpperCase()}]`;
          continue;
        }
        throw new HttpsError(
          "failed-precondition",
          "O PDF não suporta um caractere do relatório. Use a exportação TXT ou JSON.",
          { reason: "REPORT_GLYPH_UNAVAILABLE" },
        );
      }
      result += char;
    }
    return result;
  };
  const body = normalize(input.body),
    notice = normalize(input.notice),
    scope = normalize(input.scopeLabel);
  const created = new Date(input.createdAt);
  pdf.setTitle(eventAppendix ? "Relatório pós-evento" : "Relatório factual do gabinete");
  pdf.setAuthor("Mandato Prime");
  pdf.setCreator(eventAppendix ? "Mandato Prime - C08 PDF v1" : "Mandato Prime - C09 PDF v1");
  pdf.setSubject(eventAppendix ? "Registro interno do evento" : "Resumo factual dos exercícios " + input.years.join(", "));
  pdf.setCreationDate(created);
  pdf.setModificationDate(created);
  let page: PDFPage | undefined,
    y = 0;
  function newPage() {
    if (pdf.getPageCount() >= limits.pages) tooLarge();
    page = pdf.addPage([width, height]);
    page.drawText("MANDATO PRIME", { x: margin, y: height - 38, font, size: 9, color: accent });
    const label = eventAppendix ? "RELATÓRIO PÓS-EVENTO" : "RELATÓRIO FACTUAL";
    page.drawText(label, {
      x: width - margin - font.widthOfTextAtSize(label, 8),
      y: height - 38,
      font,
      size: 8,
      color: muted,
    });
    page.drawLine({
      start: { x: margin, y: height - 50 },
      end: { x: width - margin, y: height - 50 },
      thickness: 0.7,
      color: rule,
    });
    y = height - 76;
  }
  const ensure = (needed: number) => {
    if (!page || y - needed < bottom) newPage();
  };
  function lines(text: string, size: number, face: PDFFont = font) {
    const output: string[] = [];
    for (const paragraph of text.split("\n")) {
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        if (face.widthOfTextAtSize(word, size) > lineWidth) {
          if (line) output.push(line);
          line = "";
          for (const char of word) {
            if (line && face.widthOfTextAtSize(line + char, size) > lineWidth) {
              output.push(line);
              line = "";
            }
            line += char;
          }
        } else if (line && face.widthOfTextAtSize(line + " " + word, size) > lineWidth) {
          output.push(line);
          line = word;
        } else line = line ? line + " " + word : word;
      }
      output.push(line);
    }
    return output;
  }
  function paragraph(text: string, size = 10, color = ink, heading = false) {
    const wrapped = lines(text, size),
      leading = size * 1.48;
    if (heading) ensure(leading + 32);
    else if (wrapped.length <= 3) ensure(wrapped.length * leading + 5);
    for (const line of wrapped) {
      ensure(leading);
      page!.drawText(line, { x: margin, y: y - size, font, size, color });
      y -= leading;
    }
    y -= heading ? 9 : 6;
  }
  newPage();
  paragraph(eventAppendix ? "Relatório pós-evento" : "Relatório do gabinete", 23, ink, true);
  paragraph(eventAppendix ? scope : "Exercícios " + input.years.join(", ") + " | " + scope, 10, muted);
  paragraph("Criado em " + created.toISOString() + " | Geração determinística", 8, muted);
  paragraph("ID: " + input.reportId, 7.6, muted);
  paragraph("Hash do conteúdo: " + input.contentHash, 7.6, muted);
  y -= 8;
  for (const block of body.split(/\n\n+/)) {
    if (headings.has(block)) paragraph(block, 13, accent, true);
    else paragraph(block, 10, ink);
  }
  paragraph("Limites de interpretação", 13, accent, true);
  paragraph(notice, 9, muted);
  if (eventAppendix?.photos.length) {
    newPage();
    paragraph("Acervo fotográfico interno", 15, accent, true);
    for (const photo of eventAppendix.photos) {
      try {
        // Reject oversized PNG dimensions before decompressing untrusted image data.
        const png = photo.mime === "image/png", bytes = Buffer.from(photo.bytes);
        if (png && (bytes.length < 24 || bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > 4_000_000))
          throw new Error("Dimensões indisponíveis");
        const image = png ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
        const scale = Math.min(lineWidth / image.width, 300 / image.height, 1);
        const h = image.height * scale, w = image.width * scale;
        ensure(h + 32);
        page!.drawImage(image, { x: margin + (lineWidth - w) / 2, y: y - h, width: w, height: h });
        y -= h + 10;
        paragraph("Foto " + photo.id, 8, muted);
      } catch {
        paragraph("Foto " + photo.id + " - imagem indisponível para incorporação.", 9, muted);
      }
    }
  }
  const pages = pdf.getPages();
  for (const [index, p] of pages.entries()) {
    p.drawLine({
      start: { x: margin, y: 48 },
      end: { x: width - margin, y: 48 },
      thickness: 0.6,
      color: rule,
    });
    p.drawText(eventAppendix ? "Uso interno | Relatório pós-evento" : "Uso interno | Relatório factual", {
      x: margin,
      y: 33,
      font,
      size: 7.5,
      color: muted,
    });
    const label = `${index + 1} / ${pages.length}`;
    p.drawText(label, {
      x: width - margin - font.widthOfTextAtSize(label, 8),
      y: 33,
      font,
      size: 8,
      color: muted,
    });
  }
  const bytes = await pdf.save({ useObjectStreams: true, addDefaultPage: false });
  if (bytes.length > limits.bytes) tooLarge();
  return { bytes, pages: pages.length };
}
