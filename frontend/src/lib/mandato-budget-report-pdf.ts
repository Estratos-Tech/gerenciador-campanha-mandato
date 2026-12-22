import { jsPDF } from "jspdf";
import type { BudgetResponse, HousePosition } from "./budgetDashboardData";
import { money, percent } from "./budgetDashboardData";

export type BudgetReportRow = {
  code: string;
  rp?: string;
  beneficiary?: string;
  program?: string;
  uf?: string;
  municipality?: string;
  budget?: number | null;
  committed?: number | null;
  paid?: number | null;
  status?: string;
};

export type BudgetReportSections = {
  summary: boolean;
  funnel: boolean;
  organs: boolean;
  temporal: boolean;
  amendments: boolean;
};

export type BudgetReportAmendmentTable = {
  code: string;
  headings: string[];
  rows: string[][];
};

export type BudgetReportPdfParams = {
  dashboard?: BudgetResponse | null;
  position?: HousePosition | null;
  rows?: BudgetReportRow[];
  amendmentTables?: BudgetReportAmendmentTable[];
  year: number;
  filterSummary?: string;
  sections: BudgetReportSections;
};

const NAVY: [number, number, number] = [10, 42, 114];
const NAVY_DARK: [number, number, number] = [7, 30, 82];
const BLUE: [number, number, number] = [29, 78, 216];
const AMBER: [number, number, number] = [245, 158, 11];
const EMERALD: [number, number, number] = [4, 120, 87];
const INK: [number, number, number] = [15, 23, 42];
const BODY: [number, number, number] = [42, 52, 71];
const MUTED: [number, number, number] = [90, 107, 137];
const ICE: [number, number, number] = [238, 243, 251];
const LINE: [number, number, number] = [220, 228, 243];
const ZEBRA: [number, number, number] = [248, 250, 253];

const formatDate = (value: number | null | undefined) => value
  ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(value)
  : "não informado";

export function createBudgetReportPdf({ dashboard, position, rows = [], amendmentTables = [], year, filterSummary = "Recorte atual", sections }: BudgetReportPdfParams): Uint8Array {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = 297;
  const pageHeight = 210;
  const left = 18;
  const right = 18;
  const width = pageWidth - left - right;
  const bottom = pageHeight - 18;
  let y = 18;
  const summary = dashboard?.executiveSummary;
  const metric = (key: "budget" | "indications" | "committed" | "paid") => summary?.metrics.find(item => item.key === key);

  const addPageIfNeeded = (needed: number) => {
    if (y + needed <= bottom) return;
    doc.addPage();
    y = 24;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(`MANDATO PRIME · RELATÓRIO ORÇAMENTÁRIO (${year})`, left, 14);
    doc.setDrawColor(...LINE);
    doc.line(left, 16, pageWidth - right, 16);
  };

  const addSection = (number: string, title: string) => {
    addPageIfNeeded(14);
    y += 5;
    doc.setFillColor(...NAVY);
    doc.roundedRect(left, y - 4, 8, 5.5, 1, 1, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text(number, left + 4, y - .4, { align: "center" });
    doc.setFont("times", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...NAVY);
    doc.text(title, left + 11, y);
    y += 3;
    doc.setDrawColor(...LINE);
    doc.setLineWidth(.3);
    doc.line(left, y, left + width, y);
    y += 7;
  };

  const addText = (text: string, size = 10, color = BODY) => {
    doc.setFont("times", "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, width - 8) as string[];
    lines.forEach(line => { addPageIfNeeded(5); doc.text(line, left + 4, y); y += 4.7; });
    y += 2;
  };

  const addTable = (headers: string[], rowsToDraw: string[][], widths: number[]) => {
    addPageIfNeeded(18);
    doc.setFillColor(...ICE);
    doc.rect(left, y, width, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.3);
    doc.setTextColor(...NAVY);
    let x = left;
    headers.forEach((header, index) => { doc.text(header, x + 2, y + 4.6); x += widths[index]; });
    y += 8;
    rowsToDraw.forEach((row, rowIndex) => {
      const wrapped = row.map((cell, index) => doc.splitTextToSize(cell, widths[index] - 4) as string[]);
      const height = Math.max(6, ...wrapped.map(lines => lines.length * 3.8 + 2));
      addPageIfNeeded(height + 2);
      if (rowIndex % 2) { doc.setFillColor(...ZEBRA); doc.rect(left, y - 2, width, height, "F"); }
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.2); doc.setTextColor(...BODY);
      let cellX = left;
      wrapped.forEach((lines, index) => { lines.forEach((line, lineIndex) => doc.text(line, cellX + 2, y + lineIndex * 3.8)); cellX += widths[index]; });
      y += height;
      doc.setDrawColor(...LINE); doc.setLineWidth(.2); doc.line(left, y, left + width, y);
    });
    y += 4;
  };

  // Template visual: institutional band, monogram and amber rule.
  doc.setFillColor(...NAVY_DARK); doc.rect(0, 0, pageWidth, 30, "F");
  doc.setFillColor(...AMBER); doc.rect(0, 30, pageWidth, 1.5, "F");
  doc.setFillColor(255, 255, 255); doc.roundedRect(left, 7, 12, 12, 2, 2, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY_DARK); doc.text("MP", left + 6, 14.5, { align: "center" });
  doc.setFontSize(9); doc.setTextColor(255, 255, 255); doc.text("MANDATO PRIME · GESTÃO PARLAMENTAR", left + 16, 11);
  doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(219, 234, 254); doc.text("Relatório emitido a partir do retrato autorizado do gabinete", left + 16, 16);
  doc.setFont("times", "bold"); doc.setFontSize(20); doc.setTextColor(255, 255, 255); doc.text("Dashboard e emendas", left, 44);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...MUTED); doc.text(`Relatório técnico-orçamentário · Exercício financeiro de ${year}`, left, 51);
  y = 63;

  const meta = [["EXERCÍCIO", String(year)], ["EMENDAS", String(summary?.amendments ?? rows.length)], ["FILTROS", filterSummary], ["RETRATO", formatDate(dashboard?.generatedAt)]];
  const metaWidth = (width - 9) / 4;
  meta.forEach(([label, value], index) => {
    const x = left + index * (metaWidth + 3);
    doc.setFillColor(...ZEBRA); doc.setDrawColor(...LINE); doc.roundedRect(x, y, metaWidth, 14, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold"); doc.setFontSize(6.5); doc.setTextColor(...MUTED); doc.text(label, x + 2.5, y + 4.7);
    doc.setFontSize(8); doc.setTextColor(...NAVY); doc.text(doc.splitTextToSize(value, metaWidth - 5)[0] ?? value, x + 2.5, y + 10.5);
  });
  y += 22;

  if (sections.summary) {
    addSection("01", "Resumo executivo");
    const b = metric("budget"), c = metric("committed"), p = metric("paid");
    addText(`Este documento reúne o recorte ${filterSummary}. A consolidação contém ${summary?.amendments ?? rows.length} emenda(s), com dotação ${money(b?.amount ?? null)}, empenhado ${money(c?.amount ?? null)} e pago ${money(p?.amount ?? null)}. Valores sem confirmação permanecem indisponíveis e não são convertidos em zero.`);
    if (position?.status === "available") addText(`Posição publicada na Câmara: ${position.rank}º de ${position.totalDeputies}, com ${percent(position.paidPercentage)} da cota paga.`, 9.5);
  }

  if (sections.funnel && summary) {
    addSection("02", "Funil orçamentário");
    const stages = summary.extensions.budgetStageProgress.stages;
    stages.forEach(stage => {
      addPageIfNeeded(11);
      const item = metric(stage.key);
      const pct = Math.min(100, Math.max(0, stage.ratePercent ?? 0));
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...BODY); doc.text(stage.label, left, y + 3);
      doc.setFont("helvetica", "bold"); doc.text(`${money(item?.amount ?? null)} · ${percent(stage.ratePercent)}`, left + width, y + 3, { align: "right" });
      doc.setFillColor(...ICE); doc.roundedRect(left, y + 5, width, 3, 1.5, 1.5, "F");
      doc.setFillColor(...(stage.key === "paid" ? EMERALD : stage.key === "indications" ? AMBER : BLUE));
      if (pct) doc.roundedRect(left, y + 5, Math.max(3, width * pct / 100), 3, 1.5, 1.5, "F");
      y += 13;
    });
  }

  if (sections.organs && summary) {
    addSection("03", "Distribuição por órgão");
    addTable(["Órgão SIOP", "Emendas", "Dotação", "Pago"], summary.ministries.organs.slice(0, 12).map(org => [org.shortName, String(org.amendmentCount), money(org.metrics.find(item => item.key === "budget")?.amount ?? null), money(org.metrics.find(item => item.key === "paid")?.amount ?? null)]), [80, 20, 30, 30]);
  }

  if (sections.temporal && summary) {
    addSection("04", "Série temporal");
    const points = summary.extensions.temporalExecution.series.filter(point => point.mandato !== null);
    const max = Math.max(100, ...points.map(point => point.mandato ?? 0));
    doc.setDrawColor(...LINE); doc.setFillColor(...ICE); doc.rect(left, y, width, 38, "F");
    points.forEach((point, index) => {
      const x = left + 5 + (index / Math.max(1, points.length - 1)) * (width - 10);
      const bar = ((point.mandato ?? 0) / max) * 28;
      doc.setFillColor(...BLUE); doc.roundedRect(x - 1.5, y + 33 - bar, 3, bar, 1, 1, "F");
      doc.setFontSize(6); doc.setTextColor(...MUTED); doc.text(point.month, x, y + 36, { align: "center" });
    });
    y += 45;
  }

  if (sections.amendments) {
    addSection("05", amendmentTables.length ? "Detalhamento das emendas" : "Emendas no recorte");
    if (amendmentTables.length) {
      amendmentTables.slice(0, 100).forEach(table => {
        addText(`Emenda ${table.code}`, 9.5, NAVY);
        addTable(table.headings, table.rows.slice(0, 250), [28, 24, 47, 25, 35, 27, 28, 30, 27]);
      });
    } else if (rows.length) {
      addTable(["Código", "RP", "Beneficiário / programa", "UF", "Pago", "Situação"], rows.slice(0, 100).map(row => [row.code, row.rp ?? "—", row.beneficiary || row.program || "Não informado", row.uf || "—", money(row.paid ?? null), row.status || "Não informada"]), [42, 22, 92, 22, 40, 43]);
    } else addText("Nenhuma emenda foi carregada para o recorte atual.");
  }

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page); doc.setDrawColor(...LINE); doc.setLineWidth(.25); doc.line(left, pageHeight - 14, pageWidth - right, pageHeight - 14);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
    doc.text(`Mandato Prime · Dados do retrato autorizado · Emitido em ${formatDate(dashboard?.generatedAt)}`, left, pageHeight - 9);
    doc.text(`Página ${page} de ${totalPages}`, pageWidth - right, pageHeight - 9, { align: "right" });
  }
  return new Uint8Array(doc.output("arraybuffer") as ArrayBuffer);
}
