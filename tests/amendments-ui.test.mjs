import { test, after } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: {
    alias: [
      {
        find: "@/lib/firebase",
        replacement: resolve("tests/fixtures/firebase-ui-test.ts"),
      },
      { find: "@", replacement: process.cwd() },
    ],
  },
  cacheDir: ".local/amendments-ui-test-cache",
  plugins: [react()],
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());
const { AmendmentResultCard } = await server.ssrLoadModule(
  "/app/amendments-view.tsx",
);
const { AmendmentFinancialSummary } = await server.ssrLoadModule(
  "/app/amendment-financial-summary.tsx",
);
const { AmendmentDossierView } = await server.ssrLoadModule(
  "/app/amendment-dossier-view.tsx",
);
const { AmendmentDetailNavigation } = await server.ssrLoadModule(
  "/app/amendment-detail-navigation.tsx",
);
const { AmendmentBreadcrumb, nextAmendmentTrail } = await server.ssrLoadModule(
  "/app/amendment-breadcrumb.tsx",
);
const { parseSiopRecordId } = await server.ssrLoadModule(
  "/app/amendment-siop-record-tooltip.tsx",
);
const { AmendmentDetailList } = await server.ssrLoadModule(
  "/app/amendment-detail-pagination.tsx",
);
const { AmendmentClientCache } = await server.ssrLoadModule(
  "/app/amendment-client-cache.ts",
);
const { formatOriginalPayload, siopRecordFromOriginalPayload } =
  await server.ssrLoadModule("/app/amendment-raw-payloads.tsx");
const { formatCnpj, formatCnpjInText } = await server.ssrLoadModule(
  "/lib/format-cnpj.ts",
);
const {
  formatAmendmentMoney,
  formatAmendmentMoneyString,
  formatAmendmentMoneyText,
} = await server.ssrLoadModule("/lib/format-amendment-money.ts");
const { CollectiveCard, CollectiveResultCard, collectiveBeneficiaryProfile } =
  await server.ssrLoadModule("/app/amendments-collective-view.tsx");
const { AmendmentsAlertsPage } = await server.ssrLoadModule(
  "/app/amendments-alerts-page.tsx",
);
const { readAmendmentsSnapshot, summarizeAmendments } =
  await server.ssrLoadModule("/app/amendments-snapshot.ts");
const { AmendmentsDashboard } = await server.ssrLoadModule(
  "/app/amendments-dashboard.tsx",
);
const { collectiveCards } = await server.ssrLoadModule(
  "/app/amendments-collective-projection.ts",
);
const { dashboardModel } = await server.ssrLoadModule(
  "/app/amendments-dashboard-model.ts",
);
const { amendmentStatusPresentation, amendmentPartyPresentation } =
  await server.ssrLoadModule("/app/amendment-prototype-model.ts");

test("páginas de alertas distinguem programas e movimentações sem afirmar lista vazia antes da leitura", () => {
  for (const [kind, title] of [
    ["programs", "Alertas de programas"],
    ["amendments", "Alertas de emendas"],
  ]) {
    const html = renderToStaticMarkup(
      React.createElement(AmendmentsAlertsPage, {
        tenantId: "tenant-test",
        kind,
      }),
    );
    assert.ok(html.includes(title));
    assert.ok(html.includes("Carregando alertas"));
    assert.ok(!html.includes("Nenhuma novidade no retrato disponível"));
  }
});

const row = {
  id: "202643600007",
  amendment: "202643600007",
  rows: [],
  paymentStatus: "Pagamento registrado",
  paid: 100,
  committed: 150,
  settled: 120,
  lastPaymentDate: "2026-11-10",
  essential: {
    rp: "RP6",
    year: 2026,
    amendment: "202643600007",
    budgetUnits: [],
    beneficiaries: ["Cidade A", "Cidade B"],
    commitments: [],
    liquidations: [],
    payments: [],
    totalPaid: 100,
    clientAttributedPaid: 100,
    clientAttributionStatus: "Autoria confirmada",
  },
  conflicts: [],
};
const financialMetric = (amount, formula = "Regra auditável.") => ({
  amount,
  coverage: "confirmed",
  formula,
  included: [],
  excluded: [],
});

test("panorama deduplica emendas e separa cobertura parcial, zero confirmado e ausência", () => {
  const known = {
    ...row,
    financial: {
      metrics: {
        budget: financialMetric(1000),
        committed: financialMetric(0),
        paid: { ...financialMetric(200), coverage: "partial" },
        withoutCommitment: financialMetric(null),
      },
    },
  };
  const result = dashboardModel([
    known,
    known,
    { ...row, amendment: "202643600008" },
  ]);
  assert.equal(result.total, 2);
  assert.deepEqual(
    result.metrics.map((metric) => [metric.key, metric.amount, metric.covered]),
    [
      ["budget", 1000, 1],
      ["committed", 0, 1],
      ["paid", null, 0],
      ["withoutCommitment", null, 0],
    ],
  );
  assert.equal(result.paid, 0);
  assert.equal(result.incomplete, 2);
});

test("pesquisa une somente CNPJ completo e ignora classificações de localidade", () => {
  const common = {
    amendment: row.amendment,
    year: 2026,
    source: "parcerias",
    beneficiary: "Entidade",
  };
  const records = [
    { ...common, id: "1", beneficiaryDocument: "12345678000190" },
    {
      ...common,
      id: "2",
      source: "siop",
      beneficiaryDocument: "12.345.678/0001-90",
    },
    { ...common, id: "3" },
    { ...common, id: "4" },
    { ...common, id: "5", beneficiary: "Cidade", officialClassification: true },
    {
      ...common,
      id: "6",
      beneficiaryDocument: "98765432000110",
      amendment: "202643600099",
    },
    { ...common, id: "7", beneficiaryDocument: "98765432000110", year: 2025 },
  ];
  const result = dashboardModel([{ ...row, rows: records }]);
  assert.equal(result.beneficiaries.length, 3);
  assert.equal(
    result.beneficiaries.find((item) => item.document === "12345678000190")
      .amendments.size,
    1,
  );
});

test("card transplanta seis indicadores e expansão do protótipo sem ficha ou controles adicionais", () => {
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row,
      disabled: false,
      onOpen: () => {},
    }),
  );
  assert.equal((html.match(/Ver detalhes/g) || []).length, 0);
  assert.equal((html.match(/<button\b/g) || []).length, 0);
  assert.equal((html.match(/R\$\s*100,00/g) || []).length, 1);
  assert.match(html, /Confira as destinações e operações publicadas/);
  assert.match(html, /Registros publicados · ver detalhes/);
  assert.doesNotMatch(html, /UO:|Abrir detalhes|min-w-\[1100px\]/);
  assert.doesNotMatch(html, /Último pagamento|Referências nas fontes/);
  assert.match(html, /Empenhado/);
  assert.match(html, /<article class="amendment-card report-fidelity k-neutro"/);
  assert.equal(
    (html.match(/class="amendment-value\b/g) || []).length,
    6,
  );
  assert.equal((html.match(/<th scope="col"/g) || []).length, 8);
  assert.match(html, /<details class="amendment-details">/);
  assert.match(html, /<\/details><\/article>/);
  assert.doesNotMatch(
    html,
    /amendment-report-card|class="topo"|class="vals"|conteúdo em preparação|Liquidado/,
  );
});

test("card reproduz complementação, responsável, último parecer e chamada do relatório", () => {
  const proposal = {
    id: "proposta-33193",
    proposalId: "33193/2026",
    source: "parcerias",
    amendment: row.amendment,
    year: 2026,
    beneficiary: "ORGANIZAÇÃO DA SOCIEDADE CIVIL PENIEL",
    beneficiaryDocument: "10931619000173",
    status: "Proposta/Plano de Trabalho em Complementação",
    date: "2026-10-23",
    detail: "Último parecer: 23/10/2026.",
    amount: 130000,
    beneficiaryAmount: 130000,
    committed: 130000,
    paid: 0,
    payment: false,
    objectStage: "proposal",
  };
  const indication = {
    ...proposal,
    id: "indicacao-sem-proposta",
    proposalId: undefined,
    beneficiary: "OUTRA ENTIDADE",
    beneficiaryDocument: "00000000000002",
    beneficiaryRole: "indication",
    objectStage: "indication",
    status: "Beneficiário indicado",
    detail: "Valor indicado; proposta ainda não localizada.",
  };
  const status = amendmentStatusPresentation(
    proposal,
    new Date("2026-11-13T12:00:00Z"),
  );
  assert.equal(status.tone, "critical");
  assert.equal(status.owner, "Aguardando resposta do proponente");
  assert.equal(status.timeline, "Último parecer: 23/10/2026 · parada há 21 dias");

  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row: { ...row, rows: [proposal, indication] },
    }),
  );
  assert.match(html, /data-tone="critical"/);
  assert.match(html, /1 proposta e 1 valor sem proposta · ver detalhes/);
  assert.match(html, /1 em complementação/);
  assert.match(html, /⚠ 1 situação crítica/);
  assert.match(html, /<div class="status-main emphasized">/);
  assert.match(html, /Aguardando resposta do proponente/);
  assert.match(html, /Último parecer: 23\/10\/2026/);
  assert.equal((html.match(/class="beneficiary-disclosure"/g) || []).length, 2);
  assert.match(html, /2 beneficiários com CNPJ confirmado/);
  assert.match(html, /Parte publicada/);
  assert.doesNotMatch(html, /Proponente \/ beneficiário/);
});

test("parte publicada separa papel, nome e CNPJ sem tratar documento como nome", () => {
  const fns = amendmentPartyPresentation({
    id: "fns-1",
    source: "investsus-fns",
    amendment: row.amendment,
    beneficiary: "10931619000173",
    status: "Em análise",
    date: "",
    amount: 1,
    detail: "",
    objectStage: "proposal",
  });
  assert.deepEqual(fns, {
    name: "Nome não publicado pela fonte",
    document: "10931619000173",
    role: "Beneficiário consultado no FNS",
    namePublished: false,
  });
  const receiver = amendmentPartyPresentation({
    id: "proposta-1",
    source: "parcerias",
    amendment: row.amendment,
    beneficiary: "Entidade recebedora",
    status: "Em análise",
    date: "",
    amount: 1,
    detail: "",
    objectStage: "proposal",
  });
  assert.equal(receiver.name, "Entidade recebedora");
  assert.equal(receiver.document, null);
  assert.equal(receiver.role, "Ente recebedor da proposta");
});

test("cores de situação distinguem análise ministerial e espera financeira", () => {
  const ministry = amendmentStatusPresentation({
    id: "a",
    source: "parcerias",
    amendment: row.amendment,
    beneficiary: "Entidade",
    status: "Proposta em Análise Técnica de Mérito",
    date: "2026-11-09",
    amount: 1,
    detail: "",
  });
  const financial = amendmentStatusPresentation({
    id: "b",
    source: "parcerias",
    amendment: row.amendment,
    beneficiary: "Entidade",
    status: "Proposta aprovada",
    date: "2026-11-09",
    amount: 1,
    committed: 1,
    paid: 0,
    detail: "",
  });
  assert.equal(ministry.tone, "ministry");
  assert.equal(ministry.owner, "Com o ministério");
  assert.equal(financial.tone, "financial");
  assert.equal(financial.owner, "Aguardando pagamento");
});

test("card exibe a consolidação financeira e alerta o excesso sem chamá-lo de disponibilidade", () => {
  const financial = {
    amendment: "202643600006",
    paidIncludesRemains: true,
    reconciliationAlert:
      "As indicações publicadas excedem a dotação confirmada. O excesso é não reconciliado e não representa recurso disponível.",
    sourceCoverage: [],
    metrics: {
      budget: financialMetric(430000),
      indications: financialMetric(630000),
      proposals: financialMetric(430000),
      committed: financialMetric(430000),
      paidInYear: financialMetric(0),
      remainsPaid: financialMetric(0),
      paid: financialMetric(0),
      withoutCommitment: financialMetric(0),
      withoutIndication: financialMetric(0),
      excessIndication: financialMetric(200000),
      indicatedNotCommitted: financialMetric(200000),
    },
  };
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row: { ...row, amendment: "202643600006", financial },
      disabled: false,
      onOpen: () => {},
    }),
  );
  for (const label of [
    "Dotação atual",
    "Propostas vigentes",
    "Empenhado",
    "Pago",
    "Sem empenho",
    "Sem indicação",
  ])
    assert.match(html, new RegExp(label));
  assert.match(html, /R\$\s*430\.000,00/);
  assert.match(html, /não representa recurso disponível/);
});

test("card mantém indicadores limpos e ficha detalhada explica ausência sem fabricar saldo", () => {
  const unavailable = financialMetric(
    null,
    "Soma das classificações únicas da dotação vigente.",
  );
  unavailable.coverage = "unavailable";
  const committed = financialMetric(
    5633738,
    "Total empenhado consolidado pelo Portal da Transparência.",
  );
  const derived = financialMetric(
    null,
    "Sem empenho = máximo(dotação − empenhado, 0).",
  );
  derived.coverage = "partial";
  const financial = {
    amendment: "202643600006",
    paidIncludesRemains: true,
    reconciliationAlert: null,
    sourceCoverage: [
      {
        source: "siop",
        status: "not_configured",
        message: "Complemento SIOP não ativado; consulta pública disponível.",
      },
      {
        source: "transparencia",
        status: "ok",
        message: "Última coleta concluída.",
      },
    ],
    metrics: {
      budget: unavailable,
      indications: financialMetric(5862622),
      proposals: unavailable,
      committed,
      paidInYear: financialMetric(38671),
      remainsPaid: financialMetric(0),
      paid: financialMetric(38671),
      withoutCommitment: derived,
      withoutIndication: derived,
      excessIndication: derived,
      indicatedNotCommitted: derived,
    },
  };
  const card = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row: { ...row, financial },
      disabled: false,
      onOpen: () => {},
    }),
  );
  assert.doesNotMatch(
    card,
    /Como foi calculado|Razão neste retrato|Complemento SIOP não ativado/,
  );
  const detail = renderToStaticMarkup(
    React.createElement(AmendmentFinancialSummary, { financial }),
  );
  assert.match(detail, /Como foi calculado: Dotação atual/);
  assert.match(detail, /Razão neste retrato:/);
  assert.match(detail, /Complemento SIOP não ativado/);
  assert.match(
    detail,
    /Cálculo bloqueado porque dotação não possui confirmação completa/,
  );
  assert.match(detail, /bloqueio evita fabricar saldos/);
});

test("snapshot rejeita mudança de versão, duplicação e leitura incompleta", async () => {
  const first = {
    rows: [row],
    page: 1,
    total: 2,
    hasMore: true,
    contentHash: "a",
    generatedAt: 100,
    cacheStatus: "fresh",
  };
  const other = { ...row, id: "202643600008", amendment: "202643600008" };
  for (const second of [
    { ...first, page: 2, rows: [other], hasMore: false, contentHash: "b" },
    { ...first, page: 2, rows: [row], hasMore: false },
    { ...first, page: 2, rows: [], hasMore: false },
    {
      ...first,
      page: 2,
      rows: [{ ...other, essential: { ...other.essential, year: 2025 } }],
      hasMore: false,
    },
  ])
    await assert.rejects(() =>
      readAmendmentsSnapshot(2026, async (page) =>
        page === 1 ? first : second,
      ),
    );
  const result = await readAmendmentsSnapshot(2026, async (page) =>
    page === 1 ? first : { ...first, page: 2, rows: [other], hasMore: false },
  );
  assert.equal(result.rows.length, 2);
});

test("agregados do protótipo excluem parciais e preservam zero confirmado", () => {
  const financial = {
    metrics: {
      budget: financialMetric(1000),
      indications: financialMetric(0),
      proposals: { ...financialMetric(200), coverage: "partial" },
      committed: financialMetric(0),
      paid: financialMetric(null),
      withoutCommitment: financialMetric(1000),
    },
  };
  const metrics = summarizeAmendments([
    { ...row, financial },
    { ...row, financial },
  ]);
  assert.equal(metrics.find((m) => m.key === "budget").amount, 1000);
  assert.equal(metrics.find((m) => m.key === "indications").amount, 0);
  assert.equal(metrics.find((m) => m.key === "proposals").amount, null);
  assert.equal(metrics.find((m) => m.key === "paid").amount, null);
});

test("card sem cobertura não fabrica saldo nem classificação de risco", () => {
  const pending = {
    ...row,
    paymentStatus: "Pagamento não informado",
    paid: 0,
    committed: 0,
    settled: 0,
    lastPaymentDate: null,
  };
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row: pending,
      disabled: false,
      onOpen: () => {},
    }),
  );
  assert.doesNotMatch(html, /data-tone="critical"/);
  assert.match(html, /valores ausentes permanecem não informados/);
});

test("métrica consolidada nula não é substituída por total legado", () => {
  const metric = { ...financialMetric(null), coverage: "unavailable" };
  const financial = {
    paidIncludesRemains: true,
    metrics: Object.fromEntries(
      [
        "budget",
        "proposals",
        "committed",
        "paid",
        "withoutCommitment",
        "withoutIndication",
        "indications",
        "excessIndication",
        "indicatedNotCommitted",
        "indicatedNotCommitted",
      ].map((key) => [key, metric]),
    ),
  };
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row: { ...row, financial },
      disabled: false,
      onOpen: () => {},
    }),
  );
  assert.doesNotMatch(html, /R\$\s*100,00|R\$\s*150,00/);
  assert.match(html, /Não informado/);
});

test("card coletivo não atribui pagamento à indicação nem soma dotações de fontes", () => {
  const link = {
    id: "ind-1",
    amendment: "202699990001",
    type: "RP7",
    author: "Bancada",
    supporter: "Parlamentar",
    beneficiary: "Entidade",
    municipality: "",
    uf: "RO",
    reference: "Indicação",
    budgetUnit: "",
    relationship: "Indicação de beneficiário",
    indicated: 500,
    committed: null,
    paid: 900,
    budgetAmount: 1000,
    source: "SIOP",
    sourceUrl: "",
    date: "",
  };
  const html = renderToStaticMarkup(
    React.createElement(CollectiveResultCard, {
      links: [link],
      name: "Parlamentar",
      year: 2026,
      onOpen: () => {},
    }),
  );
  assert.match(html, /class="amendment-card"/);
  assert.match(html, /Não individualizado/);
  assert.doesNotMatch(html, /R\$\s*900,00|R\$\s*1\.000,00|role="button"/);
  assert.match(html, /<\/details><div class="prototype-card-footer">/);
});

test("expansão usa details nativo sem abrir modal ou aninhar controles", () => {
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, { row }),
  );
  assert.match(html, /<details class="amendment-details"><summary>/);
  assert.doesNotMatch(html, /<button|role="dialog"|role="button"/);
});

test("beneficiário não ocupa o resumo visual do card", () => {
  const single = {
    ...row,
    essential: { ...row.essential, beneficiaries: ["12345678000190"] },
  };
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row: single,
      disabled: false,
      onOpen: () => {},
      onBeneficiary: () => {},
    }),
  );
  assert.doesNotMatch(html, /12\.345\.678\/0001-90/);
  assert.match(html, /Confira as destinações e operações publicadas/);
});

test("dashboard reserva dados ausentes sem exibir funcionalidades fora do escopo", () => {
  const html = renderToStaticMarkup(
    React.createElement(AmendmentsDashboard, {
      tenantId: "test",
      defaultName: "Parlamentar",
    }),
  );
  assert.match(html, /Inteligência de Emendas/);
  assert.match(html, /Carregando todas as páginas do exercício/);
  assert.match(html, /data-loading-skeleton="amendments"/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /Série histórica indisponível/);
  assert.match(html, /Saúde das fontes/);
  assert.match(html, /Distribuição das emendas no mapa/);
  assert.match(html, /data-loading-skeleton="map"/);
  assert.doesNotMatch(
    html,
    /Pesquisa de beneficiários|Alertas de emendas|Ficha completa/,
  );
});

test("projeção coletiva não soma fontes nem atribui pagamento de indicação", () => {
  const base = {
    id: "a",
    amendment: row.amendment,
    type: "RP7",
    relationship: "Indicação de beneficiário",
    source: "SIOP",
    paid: 300,
    indicated: 100,
  };
  const result = collectiveCards(
    { rows: [base, { ...base, id: "b", source: "Parcerias" }] },
    2026,
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].rows.length, 2);
  assert.equal(result[0].paid, null);
  assert.equal(result[0].financial, undefined);
  assert.ok(result[0].rows.every((r) => r.paid === null));
});

test("dossiê mostra linha do tempo antes da linhagem técnica e elimina duplicações", () => {
  const dossier = {
    route: {
      sector: "education",
      agency: "26901",
      actions: [],
      applicationModes: [],
      expenseGroups: [],
      object: null,
      basis: "UO",
      coverage: [
        {
          source: "fnde",
          status: "not_connected",
          message: "Sem API",
          reason: "UO",
        },
      ],
    },
    calculations: [
      { field: "paid", value: 100, rule: "Portal", included: [], excluded: [] },
    ],
    timeline: [
      {
        id: "1",
        date: "2026-11-10",
        stage: "Empenho",
        title: "Empenho",
        source: "transparencia",
        sourceRecordId: "2026NE000001",
        documentCode: "2026NE000001",
      },
    ],
    objects: [],
    physicalExecution: {
      status: "not_connected",
      message: "Indisponível",
      projects: [],
    },
    accountability: { status: "not_connected", message: "Indisponível" },
  };
  const html = renderToStaticMarkup(
    React.createElement(AmendmentDossierView, {
      dossier,
      tenantId: "demo",
      year: 2026,
      amendment: row.amendment,
      onSelectReference: () => {},
      onSelectDocument: () => {},
      cache: new AmendmentClientCache(),
    }),
  );
  assert.ok(
    html.indexOf("Linha do tempo") < html.indexOf("Cobertura das fontes"),
  );
  assert.ok(
    html.indexOf("Evidência e payloads") < html.indexOf("Cobertura das fontes"),
  );
  assert.ok(
    html.indexOf("Cobertura das fontes") < html.indexOf("Memória de cálculo"),
  );
  assert.doesNotMatch(
    html,
    /Empenho · Empenho|registro 2026NE000001 · documento 2026NE000001/,
  );
  assert.match(
    html,
    /<details[^>]*><summary[^>]*>Cobertura das fontes<\/summary>/,
  );
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.match(html, /<button[^>]*>2026NE000001<\/button>/);
});

test("cache de detalhes é limpo e rejeita resposta anterior à atualização", () => {
  const cache = new AmendmentClientCache();
  const first = cache.version;
  cache.write("details", "tenant:2026:emenda", { paid: 100 }, first);
  assert.deepEqual(cache.read("details", "tenant:2026:emenda"), { paid: 100 });
  cache.clear();
  cache.write("details", "tenant:2026:emenda", { paid: 100 }, first);
  assert.equal(cache.read("details", "tenant:2026:emenda"), undefined);
});

test("CNPJ e JSON original recebem formatação sem alterar o conteúdo", () => {
  assert.equal(formatCnpj("12345678000190"), "12.345.678/0001-90");
  assert.equal(
    formatCnpjInText("Entidade 12345678000190"),
    "Entidade 12.345.678/0001-90",
  );
  assert.equal(
    formatOriginalPayload('{"valor":1,"itens":[2]}'),
    '{\n  "valor": 1,\n  "itens": [\n    2\n  ]\n}',
  );
});

test("registro composto do SIOP encontra o item e o beneficiário no payload original", () => {
  const item = {
    classificacao: {
      emenda: "43600009",
      exercicio: "2026",
      autor: "4360",
      programacao: "20.36901.10.302.5118.8535.0011",
      dotacao: "9999.6.1001.4440.6",
    },
    valor: { dotacao: 100 },
    detalhamento: [
      {
        classificacao: { beneficiario: "12345678000190" },
        valor: { beneficiario: 50 },
      },
      {
        classificacao: { beneficiario: "98765432000110" },
        valor: { beneficiario: 40 },
      },
    ],
  };
  const payload = JSON.stringify({ data: { itens: [item] } });
  const found = siopRecordFromOriginalPayload(
    payload,
    "43600009-20.36901.10.302.5118.8535.0011-9999.6.1001.4440.6-12345678000190",
  );
  assert.equal(found.classificacao.emenda, "43600009");
  assert.equal(found.detalhamento.length, 1);
  assert.equal(found.detalhamento[0].valor.beneficiario, 50);
  assert.equal(
    siopRecordFromOriginalPayload(
      payload,
      "43600009-20.36901.10.302.5118.8535.0011-9999.6.1001.4440.6-00000000000000",
    ),
    null,
  );
});

test("valores de emendas aparecem em reais sem modificar números de documentos", () => {
  assert.equal(formatAmendmentMoney(1234.56), "R$ 1.234,56");
  assert.equal(formatAmendmentMoney(0), "R$ 0,00");
  assert.equal(formatAmendmentMoneyString("1234.56"), "R$ 1.234,56");
  assert.equal(
    formatAmendmentMoneyString("Revisão necessária"),
    "Revisão necessária",
  );
  assert.equal(
    formatAmendmentMoneyText(
      "Documento 2026NE000001. Dotação: 1234.56; empenhado: 0; pago no exercício: 10. Valores consolidados.",
    ),
    "Documento 2026NE000001. Dotação: R$ 1.234,56; empenhado: R$ 0,00; pago no exercício: R$ 10,00. Valores consolidados.",
  );
});

test("listas do detalhe exibem dez registros por página", () => {
  const html = renderToStaticMarkup(
    React.createElement(AmendmentDetailList, {
      items: Array.from({ length: 11 }, (_, index) => index + 1),
      label: "registros",
      render: (item) => React.createElement("p", { key: item }, `Item ${item}`),
    }),
  );
  assert.match(html, /Item 10/);
  assert.doesNotMatch(html, /Item 11/);
  assert.match(html, /Página 1 de 2/);
});

test("beneficiários coletivos exibem CNPJ formatado e dez itens por página", () => {
  const links = Array.from({ length: 11 }, (_, index) => ({
    id: `origem-${index + 1}`,
    amendment: row.amendment,
    type: "RP7",
    author: "Bancada",
    supporter: "Parlamentar",
    beneficiary: `Empresa ${index + 1}`,
    beneficiaryDocument: "12345678000190",
    municipality: "Cidade",
    uf: "DF",
    reference: `Registro ${index + 1}`,
    budgetUnit: "",
    relationship: "Indicação de beneficiário",
    indicated: 100,
    committed: null,
    paid: null,
    cancelled: null,
    source: "SIOP",
    sourceUrl: "https://example.org/registro",
    date: "",
  }));
  const html = renderToStaticMarkup(
    React.createElement(CollectiveCard, {
      links,
      year: 2026,
      name: "Parlamentar",
      tenantId: "demo",
    }),
  );
  assert.match(html, /12\.345\.678\/0001-90/);
  assert.match(html, /Empresa 10/);
  assert.doesNotMatch(html, /Empresa 11/);
  assert.match(html, /Página 1 de 2/);
  assert.match(html, /Caminho de navegação da emenda/);
});

test("caminho preserva origem relacionada e reinicia ao mudar de ramo ou emenda", () => {
  const amendment = { kind: "amendment", key: "202643600009" };
  const document = {
    kind: "document",
    key: "doc-1",
    documentCode: "2026NE000001",
  };
  const beneficiary = { kind: "beneficiary", key: "11155765000117" };
  const another = { kind: "beneficiary", key: "22222222000122" };
  const path = nextAmendmentTrail(
    nextAmendmentTrail([amendment], document),
    beneficiary,
    true,
  );
  assert.deepEqual(path, [amendment, document, beneficiary]);
  const html = renderToStaticMarkup(
    React.createElement(AmendmentBreadcrumb, {
      trail: path,
      onSelect: () => {},
    }),
  );
  assert.match(html, /Emenda 202643600009<\/button>/);
  assert.match(html, /Documento 2026NE000001<\/button>/);
  assert.match(
    html,
    /aria-current="page"[^>]*>Beneficiário 11\.155\.765\/0001-17/,
  );
  assert.deepEqual(nextAmendmentTrail(path, another), [amendment, another]);
  assert.deepEqual(nextAmendmentTrail(path, amendment), [amendment]);
  assert.deepEqual(
    nextAmendmentTrail(path, { kind: "amendment", key: "202643600010" }),
    [{ kind: "amendment", key: "202643600010" }],
  );
});

test("tooltip de registro SIOP separa os classificadores oficiais sem tratar códigos como valores", () => {
  const parts = parseSiopRecordId(
    "43600009-20.36901.10.302.5118.8535.0011-9999.6.1000.4441.6-11155765000117",
  );
  assert.equal(parts?.length, 14);
  assert.deepEqual(
    parts?.map((part) => part.label),
    [
      "Emenda no SIOP (sem exercício)",
      "Esfera orçamentária",
      "Unidade orçamentária (UO)",
      "Função",
      "Subfunção",
      "Programa",
      "Ação",
      "Localizador",
      "IDOC",
      "Identificador de uso (IDUSO)",
      "Fonte de recursos",
      "Natureza da despesa",
      "Resultado primário (RP)",
      "CNPJ do beneficiário indicado",
    ],
  );
  assert.deepEqual(
    parts?.map((part) => part.value),
    [
      "43600009",
      "20",
      "36901",
      "10",
      "302",
      "5118",
      "8535",
      "0011",
      "9999",
      "6",
      "1000",
      "4441",
      "6",
      "11.155.765/0001-17",
    ],
  );
  assert.equal(parseSiopRecordId("2026NE000001"), null);
});

test("ficha coletiva reúne nome e localidade somente por CNPJ idêntico na mesma emenda", () => {
  const siop = {
    beneficiary: "11.155.765/0001-17",
    beneficiaryDocument: "11155765000117",
    municipality: "",
    uf: "RO",
    source: "SIOP",
  };
  const transferegov = {
    beneficiary: "FUNDO MUNICIPAL DE SAÚDE",
    beneficiaryDocument: "11155765000117",
    municipality: "PORTO VELHO",
    uf: "RO",
    source: "Transferegov",
  };
  const outro = {
    beneficiary: "Outro fundo",
    beneficiaryDocument: "11155765000118",
    municipality: "Outra cidade",
    uf: "RO",
    source: "Transferegov",
  };
  const profile = collectiveBeneficiaryProfile(
    [siop, transferegov, outro],
    "11.155.765/0001-17",
  );
  assert.equal(profile.name, "FUNDO MUNICIPAL DE SAÚDE");
  assert.equal(profile.municipality, "PORTO VELHO");
  assert.equal(profile.uf, "RO");
  assert.deepEqual(profile.records, [siop, transferegov]);
  assert.equal(
    collectiveBeneficiaryProfile([transferegov], "FUNDO MUNICIPAL DE SAÚDE")
      .records.length,
    0,
  );
});

test("detalhes mantêm navegação sequencial sem menu lateral", () => {
  const groups = [
    {
      title: "Emendas",
      items: [
        {
          target: { kind: "amendment", key: row.amendment },
          label: row.amendment,
        },
      ],
    },
    {
      title: "Documentos",
      items: [
        {
          target: { kind: "document", key: "doc-1" },
          label: "2026NE000001",
          description: "Empenho",
        },
      ],
    },
    {
      title: "Beneficiários",
      items: [
        {
          target: { kind: "beneficiary", key: "12345678000190" },
          label: "12.345.678/0001-90",
        },
      ],
    },
  ];
  const html = renderToStaticMarkup(
    React.createElement(AmendmentDetailNavigation, {
      groups,
      active: { kind: "document", key: "doc-1" },
      onSelect: () => {},
    }),
  );
  assert.match(html, /aria-label="Navegação sequencial do detalhe"/);
  assert.match(html, /aria-label="Item anterior"/);
  assert.match(html, /aria-label="Próximo item"/);
  assert.doesNotMatch(
    html,
    /Navegar por emendas, documentos e beneficiários|Filtrar itens do detalhe|2026NE000001|12\.345\.678\/0001-90/,
  );
});

const { siopActivationLabel } = await server.ssrLoadModule(
  "/app/amendments-siop-settings.tsx",
);
test("estado do SIOP distingue configuração atual de retrato ainda não atualizado", () => {
  assert.equal(
    siopActivationLabel(undefined, "not_configured"),
    "Retrato: não ativado",
  );
  assert.equal(
    siopActivationLabel({ sourceMode: "public" }, "ok"),
    "Complemento desativado",
  );
  assert.equal(
    siopActivationLabel({ sourceMode: "enriched" }, "not_configured"),
    "Acesso não cadastrado",
  );
  for (const credential of ["siopLoginStored", "siopTokenStored"]) {
    const settings = { sourceMode: "enriched", [credential]: true };
    assert.equal(
      siopActivationLabel(settings, "not_configured"),
      "Acesso salvo · atualizar fontes",
    );
    assert.equal(
      siopActivationLabel(settings, undefined),
      "Acesso salvo · atualizar fontes",
    );
    assert.equal(
      siopActivationLabel(settings, "error"),
      null,
      "falha da coleta não vira sucesso",
    );
    assert.equal(siopActivationLabel(settings, "ok"), null);
  }
});

const { withDetailedProposals } = await server.ssrLoadModule(
  "/app/amendment-prototype-model.ts",
);
test("consulta individual atualiza propostas sem alterar totais do snapshot", () => {
  const financial = {
    amendment: row.amendment,
    metrics: {
      budget: financialMetric(1000),
      proposals: financialMetric(null),
      paid: financialMetric(0),
    },
  };
  const original = { ...row, financial };
  const result = withDetailedProposals(original, {
    rows: [
      {
        id: "p",
        source: "parcerias",
        amendment: row.amendment,
        beneficiary: "Entidade fictícia",
        status: "Aprovada",
        date: "",
        detail: "",
        payment: false,
        proposalId: "731926",
        objectStage: "proposal",
        amendmentAttributedAmount: 430000,
        amount: 900000,
      },
    ],
    financial: {
      ...financial,
      metrics: {
        ...financial.metrics,
        budget: financialMetric(2000),
        proposals: financialMetric(430000),
      },
    },
  });
  assert.equal(result.financial.metrics.proposals.amount, 430000);
  assert.equal(result.financial.metrics.budget.amount, 1000);
  assert.equal(original.financial.metrics.proposals.amount, null);
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, { row: result }),
  );
  assert.match(html, /<code>731926<\/code>/);
  assert.match(html, /Parcela desta emenda: R\$\s*430\.000,00/);
});
