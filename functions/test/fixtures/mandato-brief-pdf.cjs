/** Entirely synthetic input for visual inspection; no tenant or personal data. */
module.exports = {
  reportId: "a".repeat(64),
  contentHash: "b".repeat(64),
  createdAt: "2026-12-03T12:00:00.000Z",
  years: [2025, 2026],
  scopeLabel: "Município Sintético/RO",
  body: [
    "Resumo factual do gabinete",
    "Resumo executivo de emendas - 2025, 2026\nDados inteiramente sintéticos para revisão do PDF.\nDotação: R$ 1.500.000,00.\nEmpenhado: R$ 850.000,00.\nPago: R$ 320.000,00 de parcelas conhecidas; total indisponível.\nLiquidado: indisponível.\n2025: R$ -1.234,56 de ajuste publicado; cobertura parcial.\n2026: falta de retrato não confirma valor zero.",
    "Perguntas sugeridas para conferência:",
    "Quais fontes precisam de atualização? Os exercícios preservam posições temporais diferentes; nenhuma parcela comprova conclusão de obra.",
    "Eventos internos:",
    "Reunião sintética: 14 inscrições cumulativas; 9 check-ins internos. Inscrição autodeclarada não confirma identidade civil.",
    "Produção legislativa salva:",
    ...Array.from(
      { length: 18 },
      (_, i) =>
        `Referência sintética ${String(i + 1).padStart(2, "0")}: Produção legislativa salva para revisão, com consulta limitada à página carregada. Situação: em análise; não equivale a aprovação, execução financeira ou entrega. A fonte pode estar incompleta. Posição: 2026-12-03T12:00:00Z.`,
    ),
    "Referências orçamentárias:",
    "[budget:2025] posição 2026-12-03T12:00:00Z; escopo " +
      "c".repeat(64) +
      "; hash " +
      "d".repeat(64) +
      ".",
    "[budget:2026] retrato indisponível; não confirma inexistência de emendas.",
  ].join("\n\n"),
  notice:
    "Exemplo inteiramente sintético para revisão do layout. Pagamento publicado não confirma crédito bancário, conclusão de obra ou entrega física.",
};
