import { jsPDF } from "jspdf";
import {
  bandLabels,
  coverageText,
  money,
  percent,
  shortCode,
  type BandKey,
  type BudgetResponse,
  type HousePosition,
} from "./budgetDashboardData";
import { SelectableProposta } from "./propostasData";

export interface AbntPdfParams {
  response: BudgetResponse;
  position: HousePosition | null;
  selectedOrganName?: string | null;
  selectedOrganKey?: string;
  totalAvailableAmendments?: number;
  selectedPropostas?: SelectableProposta[];
}

const MARGIN_TOP = 30; // 3 cm (ABNT NBR 14724)
const MARGIN_LEFT = 30; // 3 cm (ABNT NBR 14724)
const MARGIN_RIGHT = 20; // 2 cm (ABNT NBR 14724)
const MARGIN_BOTTOM = 20; // 2 cm (ABNT NBR 14724)
const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT; // 160 mm
const MAX_Y = PAGE_HEIGHT - MARGIN_BOTTOM;

// Mandato Prime Brand Palette (RGB)
const NAVY: [number, number, number] = [10, 42, 114]; // #0A2A72
const NAVY_DARK: [number, number, number] = [7, 30, 82]; // #071E52
const EMERALD: [number, number, number] = [4, 120, 87]; // #047857
const AMBER: [number, number, number] = [245, 158, 11]; // #F59E0B
const CRIMSON: [number, number, number] = [220, 38, 38]; // #DC2626
const SLATE_INK: [number, number, number] = [15, 23, 42]; // #0F172A
const SLATE_BODY: [number, number, number] = [42, 52, 71]; // #2A3447
const SLATE_MUTED: [number, number, number] = [90, 107, 137]; // #5A6B89
const ICE_BG: [number, number, number] = [238, 243, 251]; // #EEF3FB
const ZEBRA_BG: [number, number, number] = [248, 250, 253]; // #F8FAFD
const BORDER_LIGHT: [number, number, number] = [220, 228, 243]; // #DCE4F3

const BAND_RGB: Record<BandKey, [number, number, number]> = {
  conflict: CRIMSON,
  paid: EMERALD,
  committed_unpaid: NAVY,
  budget_uncommitted: AMBER,
  unconfirmed: [148, 163, 184],
};

export function createBudgetDashboardAbntPdf({
  response,
  position,
  selectedOrganName,
  selectedOrganKey = "all",
  totalAvailableAmendments,
  selectedPropostas,
}: AbntPdfParams): Uint8Array {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const summary = response.executiveSummary;
  const metrics = summary.metrics;
  const extensions = summary.extensions;
  const year = response.year;
  const totalUniverse = totalAvailableAmendments ?? summary.amendments;
  const isFilteredSelection = summary.amendments < totalUniverse;

  const formattedDate = response.generatedAt ? new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(response.generatedAt) : "não informado";

  const metricByKey = (key: "budget" | "indications" | "committed" | "paid") =>
    metrics.find((m) => m.key === key);

  let y = MARGIN_TOP;

  function ensureSpace(neededMm: number) {
    if (y + neededMm > MAX_Y - 4) {
      doc.addPage();
      y = MARGIN_TOP;
    }
  }

  function addSectionTitle(num: string, title: string) {
    ensureSpace(16);
    y += 4;

    // Badge numeral elegante em Azul Executivo
    doc.setFillColor(...NAVY);
    doc.roundedRect(MARGIN_LEFT, y - 4, 8, 5.2, 1, 1, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(num.padStart(2, "0"), MARGIN_LEFT + 4, y - 0.5, { align: "center" });

    // Título da seção ABNT NBR 6024
    doc.setFont("times", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...NAVY);
    doc.text(title.toUpperCase(), MARGIN_LEFT + 10.5, y);

    y += 2;
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_LEFT, y, MARGIN_LEFT + CONTENT_WIDTH, y);
    y += 5.5;
  }

  function addParagraph(
    text: string,
    indentMm = 12.5,
    fontSize = 11.5,
    lineStep = 5.8
  ) {
    doc.setFont("times", "normal");
    doc.setFontSize(fontSize);
    doc.setTextColor(...SLATE_BODY);
    const firstLinePrefix = indentMm > 0 ? "     " : "";
    const lines = doc.splitTextToSize(`${firstLinePrefix}${text}`, CONTENT_WIDTH);
    for (const line of lines) {
      ensureSpace(lineStep + 2);
      doc.text(line, MARGIN_LEFT, y);
      y += lineStep;
    }
    y += 2;
  }

  function addAbntTable(
    caption: string,
    headers: string[],
    colWidths: number[],
    alignments: ("left" | "right" | "center")[],
    rows: string[][],
    sourceNote: string,
    accentFirstCol = false
  ) {
    const rowHeight = 6.2;
    ensureSpace(24 + Math.min(rows.length, 3) * rowHeight);

    // Título da tabela acima (ABNT NBR 14724 / IBGE) — 10pt
    doc.setFont("times", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...SLATE_INK);
    const captionLines = doc.splitTextToSize(caption, CONTENT_WIDTH);
    for (const cl of captionLines) {
      ensureSpace(5);
      doc.text(cl, MARGIN_LEFT, y);
      y += 4.5;
    }

    const drawHeader = () => {
      // Faixa suave no cabeçalho (padrão ABNT aberto nas laterais)
      doc.setFillColor(...ICE_BG);
      doc.rect(MARGIN_LEFT, y, CONTENT_WIDTH, 6.8, "F");

      doc.setDrawColor(...NAVY);
      doc.setLineWidth(0.45);
      doc.line(MARGIN_LEFT, y, MARGIN_LEFT + CONTENT_WIDTH, y); // Fio superior
      y += 4.6;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(...NAVY);
      let x = MARGIN_LEFT;
      headers.forEach((h, idx) => {
        const w = colWidths[idx];
        const align = alignments[idx] ?? "left";
        const tx =
          align === "right" ? x + w - 2 : align === "center" ? x + w / 2 : x + 2;
        doc.text(h, tx, y, { align });
        x += w;
      });
      y += 2.2;
      doc.setDrawColor(...NAVY);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_LEFT, y, MARGIN_LEFT + CONTENT_WIDTH, y); // Fio cabeçalho
      y += 4.2;
    };

    drawHeader();

    rows.forEach((row, rIdx) => {
      doc.setFont("times", "normal");
      doc.setFontSize(9.5);

      const wrappedCells = row.map((cell, idx) =>
        doc.splitTextToSize(cell, Math.max(10, colWidths[idx] - 3.5))
      );
      const maxLines = Math.max(1, ...wrappedCells.map((c) => c.length));
      const needed = maxLines * 4.2 + 2.6;

      if (y + needed > MAX_Y - 8) {
        doc.setDrawColor(...NAVY);
        doc.setLineWidth(0.4);
        doc.line(MARGIN_LEFT, y - 1.5, MARGIN_LEFT + CONTENT_WIDTH, y - 1.5);
        doc.addPage();
        y = MARGIN_TOP;
        drawHeader();
      }

      // Zebra striping sutil (sem bordas verticais externas — padrão ABNT/IBGE)
      if (rIdx % 2 === 1) {
        doc.setFillColor(...ZEBRA_BG);
        doc.rect(MARGIN_LEFT, y - 3.4, CONTENT_WIDTH, needed, "F");
      }

      let x = MARGIN_LEFT;
      wrappedCells.forEach((cellLines, idx) => {
        const w = colWidths[idx];
        const align = alignments[idx] ?? "left";
        const tx =
          align === "right" ? x + w - 2 : align === "center" ? x + w / 2 : x + 2;

        if (accentFirstCol && idx === 0) {
          doc.setFont("helvetica", "bold");
          doc.setFontSize(8.5);
          doc.setTextColor(...NAVY);
        } else {
          doc.setFont("times", "normal");
          doc.setFontSize(9.5);
          doc.setTextColor(...SLATE_BODY);
        }

        cellLines.forEach((cl: string, lineIdx: number) => {
          doc.text(cl, tx, y + lineIdx * 4.2, { align });
        });
        x += w;
      });

      y += needed;
    });

    // Fio inferior
    doc.setDrawColor(...NAVY);
    doc.setLineWidth(0.45);
    doc.line(MARGIN_LEFT, y - 1.6, MARGIN_LEFT + CONTENT_WIDTH, y - 1.6);
    y += 3.2;

    // Fonte abaixo da tabela (10pt, espaço simples)
    doc.setFont("times", "italic");
    doc.setFontSize(9);
    doc.setTextColor(...SLATE_MUTED);
    const srcLines = doc.splitTextToSize(sourceNote, CONTENT_WIDTH);
    for (const sl of srcLines) {
      ensureSpace(5);
      doc.text(sl, MARGIN_LEFT, y);
      y += 4;
    }
    y += 3.5;
  }

  // =========================================================================
  // PÁGINA 1 — CABEÇALHO INSTITUCIONAL DE ALTO IMPACTO + ELEMENTOS ABNT
  // =========================================================================
  // Faixa superior institucional em Azul Executivo
  doc.setFillColor(...NAVY_DARK);
  doc.rect(0, 0, PAGE_WIDTH, 22, "F");
  // Filete dourado/âmbar institucional
  doc.setFillColor(...AMBER);
  doc.rect(0, 22, PAGE_WIDTH, 1.3, "F");

  // Monograma vetorial MP
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(MARGIN_LEFT, 5.2, 11.5, 11.5, 2, 2, "F");
  doc.setDrawColor(...AMBER);
  doc.setLineWidth(0.5);
  doc.roundedRect(MARGIN_LEFT, 5.2, 11.5, 11.5, 2, 2, "S");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...NAVY_DARK);
  doc.text("MP", MARGIN_LEFT + 5.75, 12.3, { align: "center" });

  // Texto institucional no cabeçalho
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text("CÂMARA DOS DEPUTADOS • MANDATO PRIME", MARGIN_LEFT + 15, 9.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(219, 234, 254);
  doc.text(
    "Gabinete Parlamentar 412 — Dep. Elena Vance (PL/SP)",
    MARGIN_LEFT + 15,
    14.5
  );

  // Badge de norma na direita do cabeçalho
  doc.setFillColor(29, 78, 216);
  doc.roundedRect(PAGE_WIDTH - MARGIN_RIGHT - 42, 6.8, 42, 7.5, 3.7, 3.7, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    `ABNT NBR 14724 • ${year}`,
    PAGE_WIDTH - MARGIN_RIGHT - 21,
    11.6,
    { align: "center" }
  );

  y = 33;

  // Título Principal Editorial
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...NAVY);
  doc.text(
    "RELATÓRIO TÉCNICO-ORÇAMENTÁRIO • PROJEÇÃO C05 V1 + EXTENSÃO V2",
    MARGIN_LEFT,
    y
  );
  y += 6;

  doc.setFont("times", "bold");
  doc.setFontSize(15.5);
  doc.setTextColor(...SLATE_INK);
  doc.text("RELATÓRIO EXECUTIVO DE EXECUÇÃO ORÇAMENTÁRIA", MARGIN_LEFT, y);
  y += 5.5;

  doc.setFont("times", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...SLATE_MUTED);
  doc.text(
    `Exercício Financeiro de ${year} • Recorte: ${
      selectedOrganName ?? "Todos os Órgãos Orçamentários (SIOP)"
    }`,
    MARGIN_LEFT,
    y
  );
  y += 5;

  // Cartões de metadados do documento (4 colunas compactas)
  const metaItems = [
    { label: "EXERCÍCIO", value: String(year) },
    {
      label: "EMENDAS NO PDF",
      value: isFilteredSelection
        ? `${summary.amendments} de ${totalUniverse} sel.`
        : `${summary.amendments} emendas`,
    },
    { label: "ÓRGÃO SIOP", value: selectedOrganName ? selectedOrganName.split("(")[0].trim() : "Todos" },
    { label: "RETRATO", value: formattedDate },
  ];
  const metaW = (CONTENT_WIDTH - 9) / 4;
  metaItems.forEach((m, idx) => {
    const mx = MARGIN_LEFT + idx * (metaW + 3);
    doc.setFillColor(...ZEBRA_BG);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.25);
    doc.roundedRect(mx, y, metaW, 12.5, 1.5, 1.5, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(m.label, mx + 2.5, y + 4.2);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(...NAVY);
    const clipped = doc.splitTextToSize(m.value, metaW - 5)[0] ?? m.value;
    doc.text(clipped, mx + 2.5, y + 9.4);
  });
  y += 17.5;

  // Nota institucional recuada a 8cm da margem esquerda (ABNT NBR 14724)
  const noteX = MARGIN_LEFT + 68;
  const noteWidth = CONTENT_WIDTH - 68;
  doc.setFont("times", "italic");
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_MUTED);
  const notaLines = doc.splitTextToSize(
    `Documento executivo emitido em conformidade com as normas ABNT NBR 14724, NBR 6024 e NBR 6028 para acompanhamento das emendas parlamentares do exercício de ${year}.`,
    noteWidth - 4
  );
  doc.setDrawColor(...AMBER);
  doc.setLineWidth(0.7);
  doc.line(noteX, y - 2, noteX, y + notaLines.length * 4.1 - 1);
  notaLines.forEach((nl: string) => {
    doc.text(nl, noteX + 3, y + 1);
    y += 4.1;
  });
  y += 5;

  // RESUMO ABNT ESTILIZADO (NBR 6028 — bloco com borda esquerda em Azul Executivo)
  const budgetVal = money(metricByKey("budget")?.amount);
  const indicationsVal = money(metricByKey("indications")?.amount);
  const committedVal = money(metricByKey("committed")?.amount);
  const paidVal = money(metricByKey("paid")?.amount);
  const rankText =
    position?.status === "available"
      ? `${position.rank}º lugar entre ${position.totalDeputies} parlamentares (${percent(
          position.paidPercentage
        )} de cota paga), com projeção hipotética de ${
          position.scenario?.rank ?? "—"
        }º lugar caso os valores empenhados pendentes sejam liquidados`
      : "posição parlamentar indisponível nesta consulta";

  const resumoText = `Este relatório consolida o retrato orçamentário do Gabinete 412 referente ao exercício de ${year}, contemplando ${
    summary.amendments
  } emenda(s) selecionada(s)${
    isFilteredSelection ? ` (recorte personalizado de um universo de ${totalUniverse} emendas)` : ""
  }. Observa-se dotação atual (LOA) de ${budgetVal}, indicações de ${indicationsVal}, montante empenhado de ${committedVal} e pagamentos efetivados de ${paidVal}. No benchmark da Câmara dos Deputados, registra-se ${rankText}. A consolidação preserva os graus de cobertura das fontes oficiais (SIOP, Portal da Transparência, Transferegov e FNS) e sinaliza ${
    extensions.attentionIndications.eligible
  } emenda(s) com alerta de saldo.${
    selectedOrganName && selectedOrganKey !== "all"
      ? ` Embora identificado o órgão ${selectedOrganName}, os indicadores gerais permanecem no escopo do exercício.`
      : ""
  }`;

  doc.setFont("times", "normal");
  doc.setFontSize(10);
  const resumoLines = doc.splitTextToSize(resumoText, CONTENT_WIDTH - 10);
  const boxHeight = 13 + resumoLines.length * 4.4 + 8;

  doc.setFillColor(...ICE_BG);
  doc.roundedRect(MARGIN_LEFT, y, CONTENT_WIDTH, boxHeight, 2, 2, "F");
  doc.setFillColor(...NAVY);
  doc.rect(MARGIN_LEFT, y, 1.5, boxHeight, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text("RESUMO EXECUTIVO (ABNT NBR 6028)", MARGIN_LEFT + 5, y + 6);

  let ry = y + 11.5;
  doc.setFont("times", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...SLATE_BODY);
  for (const rl of resumoLines) {
    doc.text(rl, MARGIN_LEFT + 5, ry);
    ry += 4.4;
  }
  ry += 1.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...NAVY);
  doc.text("Palavras-chave:", MARGIN_LEFT + 5, ry);
  doc.setFont("times", "italic");
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_BODY);
  doc.text(
    `Emendas parlamentares. Execução orçamentária. SIOP ${year}. Gabinete 412. Controle fiscal.`,
    MARGIN_LEFT + 30.5,
    ry
  );

  y += boxHeight + 7;

  // =========================================================================
  // SEÇÃO 1 — POSIÇÃO PARLAMENTAR E CENÁRIO PREDITIVO
  // =========================================================================
  addSectionTitle("1", "Posição Parlamentar e Cenário Preditivo");
  addParagraph(
    position?.status === "available"
      ? `No acompanhamento legislativo da Câmara dos Deputados referente ao exercício de ${year}, o gabinete ocupa a ${position.rank}ª colocação dentre ${position.totalDeputies} deputados ativos, com ${percent(
          position.paidPercentage
        )} da cota efetivamente paga (média da Casa em ${percent(
          position.houseAveragePercentage
        )} e média da bancada paulista em ${percent(
          position.stateAveragePercentage
        )}). Em exercício simulado hipotético, a liquidação dos ${money(
          position.committedAwaitingPayment
        )} empenhados aguardando pagamento elevaria a classificação para o ${
          position.scenario?.rank ?? "—"
        }º lugar, sem caráter preditivo ou alteração da posição publicada.`
      : `Os dados de comparação legislativa na Câmara dos Deputados encontram-se temporariamente indisponíveis para o recorte consultado (${year}).`
  );

  addAbntTable(
    `Tabela 1 — Indicadores de benchmark parlamentar e cenário hipotético (${year})`,
    ["Indicador Legislativo", "Valor Apurado", "Situação / Referência"],
    [70, 38, 52],
    ["left", "right", "left"],
    [
      [
        "Classificação atual na Câmara",
        position?.status === "available"
          ? `${position.rank}º de ${position.totalDeputies}`
          : "Indisponível",
        position?.status === "available" ? "Posição publicada" : "Sem dados confirmados",
      ],
      [
        "Percentual da cota paga",
        position?.status === "available" ? percent(position.paidPercentage) : "Indisponível",
        "Base Pago ÷ Dotação LOA",
      ],
      [
        "Média geral da Câmara",
        percent(position?.houseAveragePercentage),
        "Universo de 511 gabinetes",
      ],
      [
        "Média da bancada estadual (SP)",
        percent(position?.stateAveragePercentage),
        "Referência regional",
      ],
      [
        "Empenhado aguardando pagamento",
        position ? money(position.committedAwaitingPayment) : "Indisponível",
        "Saldo passível de liquidação",
      ],
      [
        "Projeção em cenário simulado",
        position?.scenario
          ? `${position.scenario.rank}º lugar (+${position.scenario.gain} pos.)`
          : "Indisponível",
        "Simulação hipotética (C05)",
      ],
    ],
    `Fonte: Câmara dos Deputados e projeção C05 / Mandato Prime (${year}).`,
    true
  );

  // =========================================================================
  // SEÇÃO 2 — INDICADORES ORÇAMENTÁRIOS E FUNIL DE CONVERSÃO (COM CARDS VISUAIS)
  // =========================================================================
  addSectionTitle("2", "Indicadores Orçamentários e Funil de Conversão");
  addParagraph(
    `Os estágios orçamentários refletem momentos administrativos distintos e não cumulativos. Abaixo, os quatro macroindicadores consolidados para o conjunto de ${summary.amendments} emenda(s) selecionada(s) e o respectivo funil de conversão sobre a dotação autorizada de ${budgetVal}.`
  );

  // 4 Cards KPI vetoriais estilizados
  ensureSpace(26);
  const kpiCards = [
    {
      label: "DOTAÇÃO (LOA)",
      value: budgetVal,
      sub: `${summary.amendments} emendas • 100%`,
      accent: SLATE_MUTED,
    },
    {
      label: "INDICAÇÕES",
      value: indicationsVal,
      sub: `${percent(
        extensions.budgetStageProgress.stages.find((s) => s.key === "indications")?.ratePercent
      )} s/ LOA`,
      accent: AMBER,
    },
    {
      label: "EMPENHADO",
      value: committedVal,
      sub: `${percent(
        extensions.budgetStageProgress.stages.find((s) => s.key === "committed")?.ratePercent
      )} s/ LOA`,
      accent: NAVY,
    },
    {
      label: "PAGO / LIQUIDADO",
      value: paidVal,
      sub: `${percent(
        extensions.budgetStageProgress.stages.find((s) => s.key === "paid")?.ratePercent
      )} s/ LOA`,
      accent: EMERALD,
    },
  ];
  const kpiW = (CONTENT_WIDTH - 9) / 4;
  kpiCards.forEach((k, idx) => {
    const kx = MARGIN_LEFT + idx * (kpiW + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.3);
    doc.roundedRect(kx, y, kpiW, 20, 1.8, 1.8, "FD");
    // Barra colorida superior
    doc.setFillColor(...k.accent);
    doc.rect(kx, y, kpiW, 1.4, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(k.label, kx + 2.5, y + 5.5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.setTextColor(...SLATE_INK);
    doc.text(k.value, kx + 2.5, y + 11.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(...k.accent);
    doc.text(k.sub, kx + 2.5, y + 16.8);
  });
  y += 25;

  // Barras visuais de conversão do Funil
  ensureSpace(32);
  doc.setFont("times", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...SLATE_INK);
  doc.text(`Gráfico 1 — Conversão escalonada do Funil Orçamentário (${year})`, MARGIN_LEFT, y);
  y += 5;

  const funnelColors: Record<string, [number, number, number]> = {
    budget: SLATE_MUTED,
    indications: AMBER,
    committed: NAVY,
    paid: EMERALD,
  };
  extensions.budgetStageProgress.stages.forEach((st) => {
    const m = metricByKey(st.key);
    const pct = Math.min(100, Math.max(0, st.ratePercent ?? 0));
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(...SLATE_BODY);
    doc.text(st.label, MARGIN_LEFT, y + 3);

    doc.setFont("helvetica", "bold");
    doc.text(
      `${money(m?.amount ?? null)} (${percent(st.ratePercent)})`,
      MARGIN_LEFT + CONTENT_WIDTH,
      y + 3,
      { align: "right" }
    );

    const barY = y + 4.3;
    doc.setFillColor(...ICE_BG);
    doc.roundedRect(MARGIN_LEFT, barY, CONTENT_WIDTH, 2.8, 1.4, 1.4, "F");
    if (pct > 0) {
      doc.setFillColor(...(funnelColors[st.key] ?? NAVY));
      doc.roundedRect(
        MARGIN_LEFT,
        barY,
        Math.max(2.8, (CONTENT_WIDTH * pct) / 100),
        2.8,
        1.4,
        1.4,
        "F"
      );
    }
    y += 9;
  });
  y += 2;

  addAbntTable(
    `Tabela 2 — Síntese das etapas orçamentárias e graus de cobertura (${year})`,
    ["Etapa Orçamentária", "Montante (R$)", "% s/ Dotação", "Cobertura"],
    [54, 42, 28, 36],
    ["left", "right", "right", "left"],
    extensions.budgetStageProgress.stages.map((st) => {
      const m = metricByKey(st.key);
      return [
        st.label,
        money(m?.amount ?? null),
        st.ratePercent !== null ? percent(st.ratePercent) : "Indisponível",
        coverageText(m?.coverage),
      ];
    }),
    `Fonte: SIOP e Portal da Transparência — Retrato consolidado em ${formattedDate}.`
  );

  // =========================================================================
  // SEÇÃO 3 — DISTRIBUIÇÃO POR ÓRGÃO (SIOP) E EXECUÇÃO TERRITORIAL
  // =========================================================================
  addSectionTitle("3", "Distribuição por Órgão Orçamentário e Execução Territorial");
  addParagraph(
    `As emendas selecionadas distribuem-se segundo a classificação oficial do Sistema Integrado de Planejamento e Orçamento (SIOP). ${
      selectedOrganName && selectedOrganKey !== "all"
        ? `O destaque foi aplicado ao órgão "${selectedOrganName}", mantendo a visibilidade comparativa das demais pastas presentes no recorte.`
        : "A Tabela 3 detalha o comportamento financeiro por órgão executor e a Tabela 4 consolida os principais municípios contemplados."
    }`
  );

  if (summary.ministries.organs.length > 0) {
    addAbntTable(
      `Tabela 3 — Execução financeira por classificação oficial SIOP (${year})`,
      ["Órgão Orçamentário (SIOP)", "Emendas", "Dotação (R$)", "Pago (R$)", "Cobertura"],
      [58, 18, 32, 30, 22],
      ["left", "center", "right", "right", "left"],
      summary.ministries.organs.map((org) => {
        const orgBudget = org.metrics.find((m) => m.key === "budget")?.amount ?? null;
        const orgPaid = org.metrics.find((m) => m.key === "paid");
        const marker =
          selectedOrganKey !== "all" && org.key === selectedOrganKey ? " [Recorte]" : "";
        return [
          `${org.code} - ${org.shortName}${marker}`,
          String(org.amendmentCount),
          money(orgBudget),
          money(orgPaid?.amount ?? null),
          coverageText(orgPaid?.coverage),
        ];
      }),
      "Fonte: Classificação Institucional SIOP e ordens bancárias confirmadas.",
      true
    );
  }

  if (summary.municipalTerritory.municipalities.length > 0) {
    addAbntTable(
      `Tabela 4 — Principais municípios contemplados por parcelas conhecidas (${year})`,
      ["Município / UF", "Dotação (R$)", "Empenhado (R$)", "Pago (R$)", "Cobertura"],
      [44, 30, 30, 30, 26],
      ["left", "right", "right", "right", "left"],
      summary.municipalTerritory.municipalities.map((mun) => {
        const b = mun.metrics.find((m) => m.key === "budget")?.amount ?? null;
        const c = mun.metrics.find((m) => m.key === "committed")?.amount ?? null;
        const p = mun.metrics.find((m) => m.key === "paid");
        return [
          `${mun.municipality} — ${mun.uf}`,
          money(b),
          money(c),
          money(p?.amount ?? p?.knownAmount ?? null),
          coverageText(p?.coverage),
        ];
      }),
      "Nota: Parcelas conhecidas vinculadas às emendas selecionadas; não representam necessariamente o total municipal.",
      true
    );
  }

  // =========================================================================
  // SEÇÃO 4 — ETAPA FINANCEIRA (5 FAIXAS) E INDICAÇÕES EM ALERTA
  // =========================================================================
  addSectionTitle("4", "Etapa Financeira (5 Faixas) e Indicações em Alerta");
  addParagraph(
    `O modelo C05 classifica cada emenda em cinco faixas mutuamente exclusivas de execução financeira. No recorte atual, contabilizam-se ${summary.amendments} emenda(s) classificadas e ${extensions.attentionIndications.eligible} indicação(ões) em alerta de saldo.`
  );

  // Barra proporcional vetorial das 5 Faixas
  const bandOrder: BandKey[] = [
    "conflict",
    "paid",
    "committed_unpaid",
    "budget_uncommitted",
    "unconfirmed",
  ];
  ensureSpace(22);
  doc.setFont("times", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...SLATE_INK);
  doc.text(`Gráfico 2 — Proporção das 5 faixas financeiras (${year})`, MARGIN_LEFT, y);
  y += 4.5;

  doc.setFillColor(...ICE_BG);
  doc.roundedRect(MARGIN_LEFT, y, CONTENT_WIDTH, 5.5, 2, 2, "F");
  let bx = MARGIN_LEFT;
  const denomBands = Math.max(1, summary.amendments);
  bandOrder.forEach((bk) => {
    const count = summary.bands.counts[bk];
    if (count > 0) {
      const segW = (CONTENT_WIDTH * count) / denomBands;
      doc.setFillColor(...BAND_RGB[bk]);
      doc.rect(bx, y, segW, 5.5, "F");
      bx += segW;
    }
  });
  y += 8.5;

  // Legenda em 2 linhas com bolinhas coloridas
  let lx = MARGIN_LEFT;
  let ly = y;
  bandOrder.forEach((bk, idx) => {
    if (idx === 3) {
      lx = MARGIN_LEFT;
      ly += 5;
    }
    doc.setFillColor(...BAND_RGB[bk]);
    doc.circle(lx + 1.5, ly - 1, 1.3, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE_BODY);
    const labelStr = `${bandLabels[bk]} (${summary.bands.counts[bk]})`;
    doc.text(labelStr, lx + 4.2, ly);
    lx += idx < 3 ? 52 : 66;
  });
  y = ly + 6;

  addAbntTable(
    `Tabela 5 — Distribuição das emendas nas cinco faixas financeiras (${year})`,
    ["Faixa Financeira", "Quantidade", "Participação (%)"],
    [90, 35, 35],
    ["left", "right", "right"],
    bandOrder.map((k) => {
      const count = summary.bands.counts[k];
      const pct = summary.amendments > 0 ? (count / summary.amendments) * 100 : 0;
      return [bandLabels[k], `${count} emendas`, percent(pct)];
    }),
    `Empenhado aguardando pagamento (incl. restos): ${money(
      summary.bands.committedAwaitingPayment.amount
    )} (${coverageText(summary.bands.committedAwaitingPayment.coverage)}).`
  );

  if (extensions.attentionIndications.items.length > 0) {
    addAbntTable(
      `Tabela 6 — Indicações que pedem atenção por saldos individuais (${year})`,
      ["Emenda", "Órgão", "Acima da Dotação", "Não Empenhado"],
      [34, 42, 42, 42],
      ["left", "left", "right", "right"],
      extensions.attentionIndications.items.map((item) => [
        shortCode(item.amendment),
        item.organName,
        item.excessIndication.amount !== null ? money(item.excessIndication.amount) : "—",
        item.indicatedNotCommitted.amount !== null
          ? money(item.indicatedNotCommitted.amount)
          : "—",
      ]),
      "Nota: Valores apurados individualmente por emenda conforme saldos confirmados.",
      true
    );
  }

  // =========================================================================
  // SEÇÃO 5 — RELAÇÃO DETALHADA DAS EMENDAS SELECIONADAS
  // =========================================================================
  addSectionTitle("5", "Relação Detalhada das Emendas Selecionadas");
  addParagraph(
    `A Tabela 7 discrimina individualmente as ${summary.amendments} emenda(s) incluída(s) na seleção deste relatório, exibindo código identificador, objeto e município, órgão setorial, faixa financeira e estágios de execução.`
  );

  addAbntTable(
    `Tabela 7 — Detalhamento individual das emendas incluídas no relatório (${year})`,
    ["Código", "Objeto / Município", "Faixa", "Dotação", "Empenhado", "Pago"],
    [25, 51, 24, 20, 20, 20],
    ["left", "left", "left", "right", "right", "right"],
    summary.bands.assignments.map((a) => [
      shortCode(a.amendment),
      `${a.title} (${a.municipality}/${a.uf})`,
      bandLabels[a.band],
      money(a.budget).replace("R$\u00a0", "R$ "),
      money(a.committed).replace("R$\u00a0", "R$ "),
      money(a.paid).replace("R$\u00a0", "R$ "),
    ]),
    `Total listado: ${summary.amendments} emenda(s). Valores nulos indicam ausência de confirmação nas bases públicas.`,
    true
  );

  // =========================================================================
  // SEÇÃO 6 — PROPOSIÇÕES LEGISLATIVAS VINCULADAS AO MANDATO
  // =========================================================================
  if (selectedPropostas && selectedPropostas.length > 0) {
    addSectionTitle("6", "Proposições Legislativas Vinculadas ao Mandato");
    addParagraph(
      `A Tabela 8 relaciona as ${selectedPropostas.length} proposição(ões) legislativa(s) selecionada(s) para acompanhamento estratégico conjunto com a execução orçamentária do mandato.`
    );

    addAbntTable(
      `Tabela 8 — Relação de proposições legislativas e acompanhamento do mandato (${year})`,
      ["Número / Tipo", "Ementa e Objeto", "Casa / Tema", "Situação / Papel"],
      [32, 62, 34, 32],
      ["left", "left", "left", "left"],
      selectedPropostas.map((p) => [
        `${p.numero}\n(${p.tipo})`,
        p.ementa,
        `${p.casa}\nTema: ${p.tema}`,
        `${p.situacao}\nPapel: ${p.papel}`,
      ]),
      `Total listado: ${selectedPropostas.length} proposição(ões).`,
      true
    );
  }

  // =========================================================================
  // SEÇÃO 7 — LIMITES DA CONSULTA & REGRAS DE INTERPRETAÇÃO
  // =========================================================================
  addSectionTitle("7", "Limites da Consulta e Regras de Interpretação");
  addParagraph(
    "1) Etapas distintas: Dotação, indicação, empenho, liquidação e pagamento pertencem a momentos administrativos diferentes e jamais devem ser somados entre si.",
    0,
    10.5,
    5.2
  );
  addParagraph(
    "2) Cobertura parcial: Ausência de confirmação nas bases públicas não equivale a valor zero; parcelas municipais exibidas não representam obrigatoriamente o total recebido pelo município.",
    0,
    10.5,
    5.2
  );
  addParagraph(
    "3) Execução temporal: A curva acumulada utiliza exclusivamente posições mensais confirmadas ou consolidadas; totais anuais não são rateados artificialmente entre meses.",
    0,
    10.5,
    5.2
  );
  addParagraph(
    "4) Órgãos orçamentários: A filtragem adota classificações oficiais SIOP e identifica a análise setorial sem converter órgãos em eixos temáticos arbitrários.",
    0,
    10.5,
    5.2
  );

  // =========================================================================
  // SEÇÃO 8 — REFERÊNCIAS (ABNT NBR 6023)
  // =========================================================================
  addSectionTitle("8", "Referências");
  const refs = [
    `BRASIL. Câmara dos Deputados. Painel de Acompanhamento de Emendas Parlamentares e Execução Orçamentária. Brasília, DF, ${year}.`,
    `BRASIL. Controladoria-Geral da União. Portal da Transparência: Despesas Públicas e Ordens Bancárias. Brasília, DF, ${year}.`,
    `BRASIL. Ministério da Gestão e da Inovação em Serviços Públicos. Plataforma Transferegov: Convênios e Contratos de Repasse. Brasília, DF, ${year}.`,
    `BRASIL. Ministério da Saúde. Fundo Nacional de Saúde (FNS): Transferências Fundo a Fundo. Brasília, DF, ${year}.`,
    `BRASIL. Ministério do Planejamento e Orçamento. Sistema Integrado de Planejamento e Orçamento (SIOP). Brasília, DF, ${year}.`,
    "ASSOCIAÇÃO BRASILEIRA DE NORMAS TÉCNICAS. ABNT NBR 14724: Informação e documentação — Trabalhos acadêmicos e técnicos — Apresentação. Rio de Janeiro, 2011.",
  ];
  for (const r of refs) {
    addParagraph(r, 0, 10, 4.6);
  }

  // =========================================================================
  // CABEÇALHO CORRENTE, RODAPÉ E PAGINAÇÃO ABNT (PÁGINAS 2+)
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i > 1) {
      // Cabeçalho discreto + paginação ABNT no canto superior direito
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(
        `MANDATO PRIME • RELATÓRIO ORÇAMENTÁRIO (${year})`,
        MARGIN_LEFT,
        20
      );
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(...NAVY);
      doc.text(String(i), PAGE_WIDTH - MARGIN_RIGHT, 20, { align: "right" });

      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_LEFT, 22, PAGE_WIDTH - MARGIN_RIGHT, 22);
    }

    // Rodapé institucional em todas as páginas
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_LEFT, PAGE_HEIGHT - 14, PAGE_WIDTH - MARGIN_RIGHT, PAGE_HEIGHT - 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      `Gabinete 412 — Dep. Elena Vance • Padrão ABNT NBR 14724 • Emitido em ${formattedDate}`,
      MARGIN_LEFT,
      PAGE_HEIGHT - 9.5
    );
    doc.text(
      `Página ${i} de ${totalPages}`,
      PAGE_WIDTH - MARGIN_RIGHT,
      PAGE_HEIGHT - 9.5,
      { align: "right" }
    );
  }

  const arrayBuffer = doc.output("arraybuffer");
  return new Uint8Array(arrayBuffer);
}
