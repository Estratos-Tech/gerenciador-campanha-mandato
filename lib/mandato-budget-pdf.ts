import type { BudgetResponse } from './mandato-budget-design';
import type { HousePosition } from './mandato-house-design';

export interface BudgetDashboardPdfInput {
  response: BudgetResponse;
  position: HousePosition | null;
  selectedOrgan: string | null;
}

const metricLabels: Record<string, string> = {
  budget: 'Dotação atual (LOA)', indications: 'Indicações formalizadas', committed: 'Empenhado',
  settled: 'Liquidado', paid: 'Pago total',
};
const bandLabels: Record<string, string> = {
  conflict: 'Em conflito', paid: 'Com pagamento', committed_unpaid: 'Empenhadas sem pagamento',
  budget_uncommitted: 'Dotação sem empenho', unconfirmed: 'Sem confirmação suficiente',
};
const seriesLabels: Record<string, string> = { mandate: 'Mandato', caucus: 'Bancada', chamber: 'Câmara' };
const coverageNames: Record<string, string> = { confirmed: 'Confirmado', partial: 'Parcial', unavailable: 'Indisponível', conflict: 'Em conflito' };
const comparisonReasons: Record<string, string> = {
  NO_COMPARABLE_AMENDMENTS: 'sem emendas comparáveis', INCOMPLETE_COVERAGE: 'cobertura incompleta',
  NO_POSITIVE_BASE: 'base não positiva', CONFLICT: 'em conferência',
};
const seriesReasons: Record<string, string> = {
  MONTHLY_HISTORY_NOT_MATERIALIZED: 'sem integração mensal nem retratos mensais armazenados',
  COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED: 'sem retratos mensais comparáveis',
};

/** Builds a local, read-only PDF from the already authorized C05 DTOs. */
export async function createBudgetDashboardPdf({ response, position, selectedOrgan }: BudgetDashboardPdfInput): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const summary = response.executiveSummary;
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.08, 0.15, 0.25), muted = rgb(0.31, 0.39, 0.48), blue = rgb(0.04, 0.17, 0.45);
  const line = rgb(0.82, 0.86, 0.90), surface = rgb(0.96, 0.98, 0.99);
  const width = 595.28, height = 841.89, margin = 42, contentWidth = width - margin * 2;
  const characterSet = new Set(regular.getCharacterSet());
  const clean = (value: unknown) => Array.from(String(value ?? '').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u2022\u00b7]/g, ' | ')
    .replace(/[\r\t]+/g, ' ').replace(/\s+/g, ' ').trim()).map(character => characterSet.has(character.codePointAt(0)!) ? character : '?').join('');
  const wrap = (value: unknown, size: number, font = regular, maxWidth = contentWidth) => {
    const words = clean(value).split(' ').filter(Boolean), rows: string[] = [];
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > maxWidth && current) { rows.push(current); current = word; }
      else current = next;
    }
    if (current) rows.push(current);
    return rows;
  };
  let page = pdf.addPage([width, height]), y = height - margin;
  const newPage = () => { page = pdf.addPage([width, height]); y = height - margin; };
  const ensure = (needed: number) => { if (y - needed < margin + 22) newPage(); };
  const text = (value: unknown, size = 9, color = muted, font = regular, indent = 0) => {
    const rows = wrap(value, size, font, contentWidth - indent);
    ensure(rows.length * (size + 4) + 4);
    for (const row of rows) { page.drawText(row, { x: margin + indent, y: y - size, size, font, color }); y -= size + 4; }
    y -= 3;
  };
  const heading = (value: string) => {
    ensure(28); y -= 8;
    page.drawText(clean(value), { x: margin, y: y - 12, size: 12, font: bold, color: blue });
    y -= 18; page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.7, color: line }); y -= 10;
  };
  const money = (value: number | null | undefined) => value == null ? 'Indisponível' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  const stamp = response.generatedAt == null ? 'Não informado' : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(response.generatedAt);

  page.drawText('MANDATO PRIME | ORÇAMENTO', { x: margin, y, size: 8, font: bold, color: muted }); y -= 25;
  page.drawText('Dashboard Executivo', { x: margin, y, size: 22, font: bold, color: ink }); y -= 25;
  text(`Exercício ${summary.year} | ${summary.amendments} emendas | Retrato consultado em ${stamp}`, 9, muted);
  if (response.partial || response.stale || !summary.scopeComplete) {
    text(`Cobertura: ${response.partial ? 'parcial' : ''}${response.partial && response.stale ? ' | ' : ''}${response.stale ? 'desatualizada' : ''}${!summary.scopeComplete ? ' | incompleta' : ''}. Ausência de confirmação não significa valor zero.`, 9, muted);
  }

  heading('Indicadores do exercício');
  const keys = ['budget', 'indications', 'committed', 'settled', 'paid'];
  const cards = keys.map(key => summary.metrics.find(metric => metric.key === key)).filter(Boolean);
  for (let index = 0; index < cards.length; index += 2) {
    ensure(54);
    const pair = cards.slice(index, index + 2), gap = 10, cardWidth = (contentWidth - gap) / 2;
    pair.forEach((item, itemIndex) => {
      const x = margin + itemIndex * (cardWidth + gap), top = y;
      page.drawRectangle({ x, y: top - 48, width: cardWidth, height: 48, color: surface, borderColor: line, borderWidth: 0.7 });
      page.drawText(clean(metricLabels[item!.key] ?? item!.key), { x: x + 9, y: top - 15, size: 8, font: regular, color: muted });
      page.drawText(clean(money(item!.amount ?? item!.knownAmount)), { x: x + 9, y: top - 34, size: 11, font: bold, color: ink });
      page.drawText(clean(coverageNames[item!.coverage] ?? 'Indisponível'), { x: x + cardWidth - 75, y: top - 15, size: 7, font: regular, color: muted });
    });
    y -= 56;
  }

  heading('Posição na Câmara');
  if (position?.status === 'available') {
    text(`Posição publicada: ${position.rank}º de ${position.totalDeputies} | Execução da cota: ${position.paidPercentage}%`, 9, ink);
    text(`Cota parlamentar: ${money(position.quota)} | Média da Casa: ${money(position.houseAveragePaid)} | Média da bancada: ${money(position.stateAveragePaid)}`, 9);
    text(`Base RP6 | arquivo publicado em ${position.sourcePublishedAt ?? 'data não informada'} | consulta ${position.checkedAt} | universo conciliado ${position.universe?.matched ?? 'indisponível'} de ${position.universe?.expected ?? 'indisponível'}.`, 8);
    if (position.provenance) text(`Fontes da posição: ${position.provenance.archive.url} | ${position.provenance.chamber.urls.join(' | ')}`, 7);
    if (position.scenario) text(`Simulação hipotética: se ${money(position.committedAwaitingPayment)} empenhados e ainda não pagos fossem pagos, a posição simulada seria ${position.scenario.rank}º. Não é previsão de pagamento e não altera a posição publicada.`, 9);
  } else text('Posição e simulação indisponíveis para este exercício.', 9);

  heading('Funil orçamentário');
  for (const comparison of summary.funnel.comparisons) {
    const label = `${metricLabels[comparison.base] ?? comparison.base} para ${metricLabels[comparison.key] ?? comparison.key}`;
    const rate = comparison.ratePercent == null ? `Indisponível (${comparisonReasons[comparison.reason] ?? 'sem cálculo confirmado'})` : `${comparison.ratePercent.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
    text(`${label}: ${rate} | ${money(comparison.numerator)} / ${money(comparison.denominator)}`, 9, ink);
  }

  heading('Etapas financeiras por emenda');
  for (const [key, label] of Object.entries(bandLabels)) text(`${label}: ${summary.bands.counts[key as keyof typeof summary.bands.counts]} emendas`, 9, ink);

  heading('Órgãos e execução territorial');
  text(`Órgão selecionado para esta análise: ${selectedOrgan ?? 'Todos'}. Os indicadores executivos acima permanecem no recorte completo do exercício.`, 8);
  for (const group of summary.ministries.organs.slice(0, 5)) {
    const paid = group.metrics.find(metric => metric.key === 'paid');
    text(`${group.name} (${group.code}): ${money(paid?.knownAmount)} conhecido | ${paid?.coverage ?? 'indisponível'} | ${group.amendments} emendas`, 8, ink, regular, 8);
  }
  for (const group of summary.municipalTerritory.municipalities.slice(0, 5)) {
    const paid = group.metrics.find(metric => metric.key === 'paid');
    text(`${group.municipality} - ${group.uf}: ${money(paid?.knownAmount)} conhecido | ${paid?.coverage ?? 'indisponível'} | ${group.amendments} emendas`, 8, ink, regular, 8);
  }

  heading('Indicações que pedem atenção');
  if (!summary.extensions.attentionIndications.items.length) text('Nenhuma indicação com saldo confirmado positivo neste retrato.', 9);
  for (const item of summary.extensions.attentionIndications.items) {
    text(`Emenda ${item.amendment}: acima da dotação ${money(item.excessIndication.amount)} (${item.excessIndication.coverage}); indicado ainda não empenhado ${money(item.indicatedNotCommitted.amount)} (${item.indicatedNotCommitted.coverage}). Saldos independentes.`, 8, ink);
  }

  heading('Execução temporal');
  for (const series of summary.extensions.temporalExecution.series) text(`${seriesLabels[series.key] ?? series.key}: indisponível (${seriesReasons[series.reason] ?? 'sem dados confirmados'}).`, 8);

  heading('Cobertura e interpretação');
  text(`Escopo ${summary.scopeComplete ? 'completo' : 'incompleto'} | Resposta ${response.partial ? 'parcial' : 'integral'} | Retrato ${response.stale ? 'desatualizado' : 'atual'}.`, 9, ink);
  text('Os valores são copiados do retrato C05 autorizado. O relatório não recalcula indicadores, não transforma ausência em zero e não soma parcelas territoriais para compor totais completos. Etapas orçamentárias são distintas.', 8);

  const pages = pdf.getPages();
  pages.forEach((current, index) => {
    current.drawLine({ start: { x: margin, y: margin - 8 }, end: { x: width - margin, y: margin - 8 }, thickness: 0.5, color: line });
    current.drawText(`Dashboard Executivo | Exercício ${summary.year} | ${index + 1}/${pages.length}`, { x: margin, y: margin - 21, size: 7, font: regular, color: muted });
  });
  pdf.setTitle(`Dashboard Executivo - ${summary.year}`);
  pdf.setAuthor('Mandato Prime');
  pdf.setSubject('Resumo do retrato orçamentário C05');
  pdf.setCreator('Mandato Prime');
  return pdf.save();
}
