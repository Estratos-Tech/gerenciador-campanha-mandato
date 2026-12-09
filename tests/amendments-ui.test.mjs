import { test, after } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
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
const { formatOriginalPayload, siopRecordFromOriginalPayload, archivedFnasPayload, officialEvidencePage } =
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
const { TransferProgramsView } = await server.ssrLoadModule(
  "/app/transfer-programs-view.tsx",
);
const { sourcePublication } = await server.ssrLoadModule(
  "/app/amendment-alert-publication.ts",
);
const { readAmendmentsSnapshot, summarizeAmendments } =
  await server.ssrLoadModule("/app/amendments-snapshot.ts");
const { AmendmentsMap } = await server.ssrLoadModule("/app/amendments-map.tsx");
const { AmendmentsDashboard } = await server.ssrLoadModule(
  "/app/amendments-dashboard.tsx",
);
const { writeAmendmentsCache } = await server.ssrLoadModule(
  "/app/amendments-dashboard-cache.ts",
);
const { collectiveCards } = await server.ssrLoadModule(
  "/app/amendments-collective-projection.ts",
);
const { dashboardModel, rankUncommittedAmendments, amendmentExecutionStages, rankIndicationPressure, amendmentCoverageMatrix, amendmentExecutionComparison, amendmentTerritoryRanking, amendmentProposalSituations } = await server.ssrLoadModule(
  "/app/amendments-dashboard-model.ts",
);
const { amendmentStatusPresentation, amendmentPartyPresentation, prototypeAmendment } =
  await server.ssrLoadModule("/app/amendment-prototype-model.ts");
const { AmendmentReportTable } = await server.ssrLoadModule("/app/amendment-report-table.tsx");
const { amendmentLimits } = await server.ssrLoadModule("/app/amendments-query-limits.ts");
const { fnasAwaitingCollection } = await server.ssrLoadModule("/app/amendment-fnas-coverage.ts");

test("páginas de alertas distinguem programas e movimentações sem afirmar lista vazia antes da leitura", () => {
  for (const [kind, title] of [
    ["programs", "Alertas de programas"],
    ["amendments", "Alertas de emendas"],
  ]) {
    const html = renderToStaticMarkup(
      React.createElement(MemoryRouter,null,React.createElement(AmendmentsAlertsPage, {
        tenantId: "tenant-test",
        kind,
      })),
    );
    assert.ok(html.includes(title));
    assert.ok(html.includes("Carregando alertas"));
    assert.ok(!html.includes("Nenhuma novidade no retrato disponível"));
  }
});

test("consulta de programas usa seu próprio estado de carregamento", () => {
  const html=renderToStaticMarkup(React.createElement(MemoryRouter,null,
    React.createElement(AmendmentsAlertsPage,{tenantId:"tenant-test",kind:"programs",programView:"programs",embedded:true})));
  assert.doesNotMatch(html,/Carregando alertas…/);
  assert.match(html,/Programas disponíveis no período/);
  assert.match(html,/Filtros avançados de programas/);
  assert.match(html,/Situação do prazo/);
  assert.doesNotMatch(html,/Leitura dos alertas/);
});

test('publicação da fonte distingue data, horário e ausência de informação', () => {
  assert.equal(sourcePublication('2026-11-25'), '25/11/2026 (horário não informado)');
  assert.equal(sourcePublication('2026-11-25T15:30:00Z'), '25/11/2026 às 12:30');
  assert.equal(sourcePublication('2026-11-25T00:00:00Z', true), '25/11/2026 (horário não informado)');
  assert.equal(sourcePublication(), 'não informada');
});

test('alerta de programa exibe publicação do alerta e data da fonte separadas', () => {
  const program={id:'p1',sourceId:'p1',code:'123',name:'Programa Saúde',year:2026,publicationDate:'2026-11-24',ministryCode:'',ministry:'Saúde',executor:'',budgetAction:'',actionCode:'',instrument:'',eligibilities:[],states:[],qualification:'',callForProjects:false,rps:[],rpEvidence:'',matchedAmendments:[],matches:[],windowKind:'voluntary',windowLabel:'Prazo',startDate:'2026-11-24',endDate:'2026-12-01',status:'open',daysToDeadline:6,sourceUrl:''};
  const html=renderToStaticMarkup(React.createElement(TransferProgramsView,{tenantId:'tenant-test',uf:'RO',monitor:null,programs:[],notifications:[{id:'n1',title:'Programa publicado',note:'Novo programa',read:false,createdAt:'2026-11-25T15:30:00Z',program}],loading:false,markingRead:false,mode:'alerts',onRead:()=>{},onPeriodChange:()=>{}}));
  assert.match(html,/Alerta publicado em /);
  assert.match(html,/Publicação na fonte: 24\/11\/2026 \(horário não informado\)/);
  assert.match(html,/Filtros de programas e alertas/);
  assert.match(html,/<section aria-label="Alertas de prazos e programas"/);
  assert.doesNotMatch(html,/<summary[^>]*>Alertas de prazos e programas/);
});

test("submenu de alertas reapresenta a página em cache somente ao mesmo usuário e tenant", () => {
  writeAmendmentsCache('notification-page',['user-a','tenant-a','amendments',''],{
    items:[{id:'alerta-cache',title:'Alerta em cache',read:false,createdAt:'2026-11-25T00:00:00Z',row:{amendment:'202643600007',source:'parcerias',detail:'Movimentação já consultada',status:'Em análise',sourcePublishedAt:'2026-11-24T15:30:00Z'}}],
    hasMore:false,nextCursor:null,
  });
  const render=(cacheUserId,tenantId)=>renderToStaticMarkup(React.createElement(MemoryRouter,null,React.createElement(AmendmentsAlertsPage,{kind:'amendments',cacheUserId,tenantId})));
  const cached=render('user-a','tenant-a');
  assert.match(cached,/Movimentação já consultada/);
  assert.match(cached,/Alerta publicado em /);
  assert.match(cached,/Publicação na fonte: 24\/11\/2026 às 12:30/);
  assert.doesNotMatch(cached,/Carregando alertas/);
  assert.doesNotMatch(render('user-b','tenant-a'),/Movimentação já consultada/);
  assert.doesNotMatch(render('user-a','tenant-b'),/Movimentação já consultada/);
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

test("programa arquivado corrige acentuação antes do card e apresenta situação sobre dia e mês", () => {
  const program = {key:"transferegov:5134",source:"transferegov",code:"5134",name:"5134 - Cuidado e acolhimento de usu�rios e dependentes de �lcool e outras drogas.",status:"expired",endDate:"2026-10-09"};
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:{...row,programIdentities:[program]}}));
  assert.match(html,/Cuidado e acolhimento de usuários e dependentes de álcool/);
  assert.doesNotMatch(html,/�|Prazo expirado|09\/10\/2026/);
  assert.match(html,/<strong>Expirado<\/strong><time dateTime="2026-10-09">09\/10<\/time>/);
  assert.match(html, /class="amendment-title-row"><h3 class="amendment-title"[^>]*>[^<]+<\/h3><div class="amendment-deadline-row">/);
  assert.equal(prototypeAmendment({...row,programIdentities:[{...program,endDate:"2026-11-27"}]},[],new Date("2026-11-25T12:00:00")).deadlineLabel,"Vence em breve");
  assert.equal(prototypeAmendment({...row,programIdentities:[{...program,endDate:"2026-12-31"}]},[],new Date("2026-11-25T12:00:00")).deadlineLabel,"Vigente");
});

test("card não reserva badge quando a fonte não publica prazo", () => {
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:{...row,programIdentities:[]}}));
  assert.doesNotMatch(html,/amendment-deadline-row|deadline unavailable/);
});

test("novos gráficos preservam cobertura, deduplicação e vínculo territorial publicado", () => {
  const proposal={id:'proposta-1',source:'parcerias',amendment:row.amendment,year:2026,
    objectStage:'proposal',proposalId:'interno-1',proposalNumber:'123/2026',beneficiary:'FUNDO MUNICIPAL',
    beneficiaryDocument:'11.155.765/0001-17',municipality:'Porto Velho',uf:'RO',budgetUnitName:'Ministério da Saúde',actionName:'Atenção básica',status:'Em análise',date:'2026-11-10',amount:100,
    detail:'',payment:false};
  const known={...row,rows:[proposal],programIdentities:[{key:'siop:5119',source:'siop',code:'5119',name:'Atenção Primária à Saúde',ministry:'Ministério da Saúde'}],financial:{metrics:{budget:financialMetric(1000),indications:financialMetric(500),
    proposals:financialMetric(100),committed:financialMetric(0),paid:financialMetric(0)},sourceCoverage:[]}};
  const unknown={...row,amendment:'202643600008',essential:{...row.essential,amendment:'202643600008'},rows:[],
    financial:{metrics:{budget:{...financialMetric(null),coverage:'partial'},committed:financialMetric(0),paid:financialMetric(null)}}};
  const data=[known,known,unknown];
  const matrix=amendmentCoverageMatrix(data);
  assert.equal(matrix.length,2);
  assert.equal(matrix[0].cells[0].coverage,'confirmed');
  assert.deepEqual(matrix[0].programs,['Atenção Primária à Saúde']);
  assert.deepEqual(matrix[0].ministries,['Ministério da Saúde']);
  assert.deepEqual(matrix[0].areas,['Ministério da Saúde']);
  assert.deepEqual(matrix[0].actions,['Atenção básica']);
  assert.equal(matrix[1].cells[0].coverage,'partial');
  assert.equal(matrix[1].cells[4].coverage,'unavailable');
  assert.deepEqual(amendmentExecutionComparison(data).map(item=>[item.amendment,item.budget,item.paid]),
    [[row.amendment,1000,0],['202643600008',null,null]]);
  const territory=amendmentTerritoryRanking(data);
  assert.equal(territory.items[0].name,'Porto Velho');
  assert.equal(territory.items[0].amendments.length,1);
  assert.equal(territory.items[0].beneficiaries,1);
  assert.deepEqual([territory.items[0].metrics.budget.amount,territory.items[0].metrics.budget.confirmed,territory.items[0].metrics.paid.amount],[1000,1,null]);
  const situations=amendmentProposalSituations(data);
  assert.equal(situations.proposals,1);
  assert.equal(situations.counts.analysis,1);
  assert.equal(amendmentProposalSituations([{...unknown,financial:{metrics:{...unknown.financial.metrics,proposals:financialMetric(200)}}}]).unrepresented,1);
});

test("estado FNAS histórico de 2026 pede coleta materializada sem declarar conector ausente", () => {
  assert.equal(fnasAwaitingCollection('fnas','not_connected',2026),true);
  assert.equal(fnasAwaitingCollection('fnas','not_connected',2025),false);
  const social={...row,amendment:'202643600012',essential:{...row.essential,budgetUnits:['55901']},rows:[{id:'siop-012',source:'siop',budgetUnit:'55901'}],financial:{metrics:{proposals:financialMetric(null)},sourceCoverage:[{source:'fnas',status:'not_connected',message:'Fonte oficial sem contrato de API de emendas confirmado.'}]}};
  const limits=amendmentLimits(social).join(' ');
  assert.match(limits,/FNAS: Este retrato ainda não contém coleta FNAS materializada/);
  assert.doesNotMatch(limits,/FNAS: fonte não conectada|Fonte oficial sem contrato/);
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

test("ranking de saldo sem empenho usa o exercício inteiro e só valores confirmados", () => {
  const withSaldo = (amendment, amount, coverage = "confirmed") => ({
    ...row,
    amendment,
    essential: { ...row.essential, amendment },
    financial: { metrics: { withoutCommitment: { ...financialMetric(amount), coverage } } },
  });
  const rows = [
    withSaldo("202643600001", 500), withSaldo("202643600002", 800),
    withSaldo("202643600003", 800), withSaldo("202643600004", 0),
    withSaldo("202643600005", 9000, "partial"),
    { ...row, amendment: "202643600006" },
    withSaldo("202643600007", -2),
    withSaldo("202643600002", 800),
  ];
  const ranking = rankUncommittedAmendments(rows, 2);
  assert.deepEqual(ranking, {
    items: [
      { amendment: "202643600002", amount: 800 },
      { amendment: "202643600003", amount: 800 },
    ],
    positiveCount: 3, covered: 4, total: 7,
  });
  assert.deepEqual(rankUncommittedAmendments([withSaldo("202643600004", 0)]), {
    items: [], positiveCount: 0, covered: 1, total: 1,
  });
  assert.deepEqual(rankUncommittedAmendments([withSaldo("202643600005", 9000, "partial")]), {
    items: [], positiveCount: 0, covered: 0, total: 1,
  });
});

test("etapas financeiras classificam emenda uma vez e preservam cobertura indisponível", () => {
  const entry = (amendment, budget, committed, paid, paidCoverage = "confirmed") => ({
    ...row, amendment, essential: { ...row.essential, amendment },
    financial: { metrics: {
      budget: financialMetric(budget), committed: financialMetric(committed),
      paid: { ...financialMetric(paid), coverage: paidCoverage },
    } },
  });
  const rows = [
    entry("202643600001", 100, 80, 20), entry("202643600002", 100, 80, 0),
    entry("202643600003", 100, 0, 0), entry("202643600004", 0, 0, 0),
    entry("202643600005", 100, 0, 0, "partial"), entry("202643600002", 100, 80, 0),
  ];
  assert.deepEqual(amendmentExecutionStages(rows), {
    counts: { paid: 1, committed: 1, budget: 1, zero: 1, unavailable: 1 },
    classified: 4, total: 5,
  });
  assert.deepEqual(amendmentExecutionStages([]), {
    counts: { paid: 0, committed: 0, budget: 0, zero: 0, unavailable: 0 },
    classified: 0, total: 0,
  });
});

test("pressão de indicações separa comparações e não promove cobertura parcial a zero", () => {
  const entry = (amendment, excess, pending, excessCoverage = "confirmed") => ({
    ...row, amendment, essential: { ...row.essential, amendment },
    financial: { metrics: {
      excessIndication: { ...financialMetric(excess), coverage: excessCoverage },
      indicatedNotCommitted: financialMetric(pending),
    } },
  });
  const rows = [
    entry("202643600001", 200, 0), entry("202643600002", 0, 500),
    entry("202643600003", 1000, 300, "partial"),
    entry("202643600004", 0, 0), entry("202643600005", null, null),
    entry("202643600002", 0, 500),
  ];
  assert.deepEqual(rankIndicationPressure(rows, 2), {
    items: [
      { amendment: "202643600002", aboveBudget: 0, notCommitted: 500 },
      { amendment: "202643600003", aboveBudget: null, notCommitted: 300 },
    ],
    positiveCount: 3, total: 5, aboveBudgetCovered: 3, notCommittedCovered: 4,
  });
  assert.deepEqual(rankIndicationPressure([entry("202643600004", 0, 0)]).items, []);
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
  assert.equal((html.match(/class="metric-trigger"/g) || []).length, 6);
  assert.equal((html.match(/R\$\s*100,00/g) || []).length, 1);
  assert.match(html, /Resumo operacional indisponível nos registros deste retrato/);
  assert.match(html, /Registros publicados · ver detalhes/);
  assert.doesNotMatch(html, /UO:|Abrir detalhes|min-w-\[1100px\]/);
  assert.doesNotMatch(html, /Último pagamento|Referências nas fontes/);
  assert.match(html, /Empenhado/);
  assert.match(
    html,
    /<details id="amendment-202643600007" class="amendment-card report-fidelity k-neutro"/,
  );
  assert.equal((html.match(/class="amendment-value\b/g) || []).length, 6);
  assert.doesNotMatch(html, /Fontes e registros da emenda|Exportar HTML/);
  assert.match(html, /Info sobre programa e objetos/);
  assert.equal((html.match(/Info sobre programa e objetos/g) || []).length, 1);
  assert.doesNotMatch(html, /Ler descrições|Ver descrições/);
  assert.match(html, /Linha do tempo/);
  assert.match(html, /<details class="amendment-details">/);
  assert.match(html, /<\/details><div class="amendment-footer">/);
  assert.match(html, /<\/div><\/details>$/);
  assert.doesNotMatch(
    html,
    /amendment-report-card|class="topo"|class="vals"|conteúdo em preparação|Liquidado/,
  );
});

test("rodapé permanece acessível com detalhes fechados e Saúde exibe o órgão oficial primeiro", () => {
  const health={...row,rows:[{id:'classificacao-saude',source:'transparencia',amendment:row.amendment,year:2026,officialClassification:true,budgetUnit:'36901',budgetUnitName:'Fundo Nacional de Saúde',beneficiary:'',status:'',date:'',amount:null,detail:'',payment:false}]};
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:health,tenantId:'tenant-test'}));
  assert.match(html, /<h3 class="amendment-title">36000 Ministério da Saúde<\/h3>/);
  assert.match(html, /<\/details><div class="amendment-footer">/);
  assert.match(html, /Info sobre programa e objetos.*Linha do tempo.*Votações/);
  const mixed={...health,rows:[...health.rows,{...health.rows[0],id:'outra-unidade',budgetUnit:'55901'}]};
  assert.notEqual(prototypeAmendment(mixed).kicker,'36000 Ministério da Saúde');
});

test("acesso direto à emenda abre o card e os detalhes completos", () => {
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row,collapsible:true,initiallyExpanded:true}));
  assert.match(html, /<details id="amendment-[^"]+"[^>]* open=""/);
  assert.match(html, /<details class="amendment-details" open=""/);
});

test("card oferece descrição do programa em modal e tipo FNS em coluna própria", () => {
  const proposal = {
    id: "fns-tipo-publicado", source: "investsus-fns", amendment: row.amendment,
    year: 2026, proposalId: "36000766064202600", proposalNumber: "36000766064202600",
    beneficiary: "FUNDO MUNICIPAL DE SAÚDE", beneficiaryDocument: "11155765000117",
    status: "Proposta cadastrada", date: "2026-05-15", amount: 500000,
    amendmentAttributedAmount: 500000, object: "INCREMENTO PAP", objectStage: "proposal",
    detail: "",
  };
  const html = renderToStaticMarkup(React.createElement(AmendmentResultCard, {
    row: { ...row, rows: [proposal], programIdentities: [{
      key: "siop:5119", source: "siop", code: "5119", name: "ATENÇÃO PRIMÁRIA À SAÚDE",
    }] }, initiallyExpanded: true,
  }));
  assert.match(html, /<aside class="amendment-program-description" aria-label="Descrição do programa">/);
  assert.match(html, /ATENÇÃO PRIMÁRIA À SAÚDE/);
  assert.match(html, /Info sobre programa e objetos<\/button>/);
  assert.doesNotMatch(html, /program-description-trigger" aria-haspopup="dialog"/);
  assert.doesNotMatch(html, /amendment-descriptions-panel/);
  assert.match(html, /<th scope="col">Tipo da proposta<\/th>/);
  assert.match(html, /<td>INCREMENTO PAP<\/td>/);
  assert.equal((html.match(/<th scope="col"/g) || []).length, 9);
});

test("cards preservam a mesma borda lateral e o painel acompanha o tema claro", () => {
  const css = readFileSync(resolve("app/amendments-dashboard.css"), "utf8");
  assert.match(css, /amendment-card\.report-fidelity\s*\{ border-left: 4px solid #327eb8/);
  assert.match(css, /amendments-standard-card,[\s\S]*?border-left: 4px solid #327eb8/);
  assert.match(
    css,
    /html:not\(\.dark\) \.amendments-prototype\s*\{[\s\S]*?color-scheme:\s*light/,
  );
  assert.match(
    css,
    /html:not\(\.dark\) \.amendments-prototype \.amendment-card\.report-fidelity\s*\{[\s\S]*?--report-card:\s*#ffffff/,
  );
});

test("atualização de todas as fontes fica fora da configuração do SIOP", () => {
  const html = renderToStaticMarkup(
    React.createElement(AmendmentsDashboard, {
      tenantId: "tenant-refresh-test",
      defaultName: "Parlamentar de teste",
    }),
  );
  assert.equal((html.match(/Atualizar todas as fontes/g) || []).length, 1);
  assert.ok(html.indexOf("Atualizar todas as fontes") < html.indexOf('class="siop-settings"'));
  const dashboardSource = readFileSync(resolve("app/amendments-dashboard.tsx"), "utf8");
  assert.match(dashboardSource, /"refreshProgress"/);
  assert.match(dashboardSource, /Progresso da atualização das fontes/);
  assert.match(dashboardSource, /completed\/sourceRefreshProgress\.total/);
});

test("execução vigente mostra skeleton desde a leitura inicial do contexto", () => {
  const html = renderToStaticMarkup(
    React.createElement(AmendmentsDashboard, {
      tenantId: "tenant-house-loading-test",
      defaultName: "Parlamentar de teste",
    }),
  );
  const panel = html.match(/<section class="card panel house-position"[\s\S]*?<\/section>/)?.[0];
  assert.ok(panel);
  assert.match(panel, /aria-busy="true"/);
  assert.match(panel, /Carregando execução vigente na Câmara/);
  assert.equal((panel.match(/house-position-value-skeleton/g) || []).length, 4);
  assert.match(panel, /house-position-scenario-skeleton/);
  assert.doesNotMatch(panel, /Não informado/);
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
    municipality: "Porto Velho",
    uf: "RO",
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
  assert.equal(
    status.timeline,
    "Último parecer: 23/10/2026 · parada há 21 dias",
  );

  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row: { ...row, rows: [proposal, indication] },
    }),
  );
  assert.match(html, /data-tone="critical"/);
  assert.match(html, /1 proposta vigente · ver detalhes/);
  assert.match(html, /1 em complementação/);
  assert.doesNotMatch(html, /⚠ 1 situação crítica/);
  assert.match(html, /rt-complement/);
  assert.match(html, /Aguardando resposta do proponente/);
  assert.match(html, /Último parecer: 23\/10\/2026/);
  assert.match(html, /A proposta de ORGANIZAÇÃO DA SOCIEDADE CIVIL PENIEL · Porto Velho \(último parecer em 23\/10\/2026\) está em complementação e aguarda resposta do proponente/);
  assert.match(html, /Para OUTRA ENTIDADE · Porto Velho, há indicação publicada de R\$\s*130\.000,00, mas a cobertura atual não permite confirmar se existe proposta vinculada/);
  assert.match(html, /ORGANIZAÇÃO DA SOCIEDADE CIVIL PENIEL · Porto Velho/);
  assert.match(html, /<th scope="col">Proposta<\/th>/);
  assert.match(html, /Proposta\/Plano de Trabalho em Complementação/);
  assert.doesNotMatch(html, /Proponente \/ beneficiário/);
});

test("situações comprovadas permanecem no resumo da emenda", () => {
  const common = {
    source: "siop",
    amendment: row.amendment,
    year: 2026,
    beneficiary: "FUNDO MUNICIPAL DE SAÚDE",
    beneficiaryDocument: "10931619000173",
    beneficiaryRole: "indication",
    budgetClassificationCode: "classificacao-1",
    amount: 200000,
    beneficiaryAmount: 200000,
    date: "2026-11-10",
    detail: "",
    objectStage: "indication",
  };
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row: {
        ...row,
        rows: [
          { ...common, id: "siop-impedimento-1", status: "Com impedimento" },
          { ...common, id: "siop-impedimento-2", status: "Com impedimento" },
          { ...common, id: "siop-neutro", status: "Beneficiário indicado" },
          { ...common, id: "siop-outro-fundo", beneficiaryDocument: "12345678000190", status: "Beneficiário indicado" },
        ],
      },
    }),
  );
  assert.match(html, /impedimento ou rejeição publicados/);
  assert.match(html, /<p class="amendment-narrative">2 itens orçamentários de FUNDO MUNICIPAL DE SAÚDE têm impedimento ou rejeição publicados e exigem conferência\./);
  assert.match(html, /data-tone="critical"/);
  assert.doesNotMatch(html, /Fontes e registros da emenda/);
});

test("resumo usa vínculo territorial publicado quando não há situação operacional destacável", () => {
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, {
      row: {
        ...row,
        rows: [{
          id: "siop-vinculo",
          source: "siop",
          amendment: row.amendment,
          year: 2026,
          beneficiary: "Fundo municipal",
          status: "Beneficiário indicado",
          municipality: "Porto Velho",
          uf: "RO",
          date: "",
          amount: 100,
          detail: "",
          objectStage: "indication",
        }],
      },
    }),
  );
  assert.match(html, /<p class="amendment-narrative">Vínculo territorial publicado: Porto Velho \(RO\)\.<\/p>/);
});

test("resumo agrupa situações por operação, conserva evidência e qualifica cobertura parcial", () => {
  const indication = {
    source: "siop", amendment: row.amendment, year: 2026,
    beneficiary: "Fundo municipal", beneficiaryDocument: "10931619000173",
    beneficiaryRole: "indication", objectStage: "indication",
    status: "Com impedimento", date: "2026-11-10", detail: "",
    amount: 100, beneficiaryAmount: 100,
  };
  const view = prototypeAmendment({...row, rows: [
    {...indication, id: "imp-1"},
    {...indication, id: "imp-2"},
  ]});
  assert.match(view.summary, /^2 itens orçamentários de Fundo municipal têm impedimento ou rejeição publicados e exigem conferência\./);
  assert.match(view.summary, /cobertura atual não permite confirmar se existe proposta vinculada/);
  assert.deepEqual(view.summaryFacts[0].evidence, [
    {source: "siop", id: "imp-1"},
    {source: "siop", id: "imp-2"},
  ]);
});

test("ausência de proposta só entra no resumo quando o retrato confirma a cobertura", () => {
  const indication = {
    id: "ind-1", source: "siop", amendment: row.amendment, year: 2026,
    beneficiary: "Fundo municipal", beneficiaryDocument: "10931619000173",
    beneficiaryRole: "indication", objectStage: "indication",
    status: "Beneficiário indicado", date: "", detail: "",
    amount: 100, beneficiaryAmount: 100,
  };
  const complete = prototypeAmendment({...row, rows: [indication], financial: {
    metrics: {proposals: financialMetric(0)},
    sourceCoverage: [{source:"parcerias",status:"ok"},{source:"transferegov",status:"ok"}],
  }});
  assert.equal(complete.proposal.coverageComplete, true);
  assert.match(complete.summary, /A indicação de R\$\s*100,00 para Fundo municipal permanece sem proposta vinculada nas fontes consultadas/);
  assert.deepEqual(complete.summaryFacts[0].evidence, [{source: "siop", id: "ind-1"}]);
});

test("resumo preserva autorização, mérito e análise técnica sem reduzir tudo a proposta aprovada", () => {
  const amendment = "202643600013";
  const proposal = (id, beneficiary, document, municipality, status, amount, date) => ({
    id, source: "investsus-fns", amendment, year: 2026,
    proposalNumber: id, objectStage: "proposal", operationKind: "proposal",
    beneficiary, beneficiaryDocument: document, municipality, uf: "RO",
    status, date, dateKind: "status_transition", detail: "", amount,
  });
  const rows = [
    proposal("11264342000126008", "FUNDO MUNICIPAL DE SAUDE DE ITAPUA DO OESTE", "11264342000135", "Itapuã do Oeste", "Proposta Autorizada aguardando Empenho", 429680, "2026-11-18"),
    proposal("11264342000126009", "FUNDO MUNICIPAL DE SAUDE DE ITAPUA DO OESTE", "11264342000135", "Itapuã do Oeste", "Proposta com Mérito aprovado aguardando Análise Técnico-Econômica", 70002, "2026-11-25"),
    proposal("04128655000126028", "FUNDO MUNICIPAL DE SAUDE DE PRIMAVERA DE RONDONIA", "04128655000109", "Primavera de Rondônia", "Proposta em Análise Técnico-Econômica", 199965, "2026-11-16"),
    {
      id: "nova-brasilandia", source: "siop", amendment, year: 2026,
      beneficiary: "FUNDO MUNICIPAL DE SAUDE DE NOVA BRASILANDIA D'OESTE",
      beneficiaryDocument: "23085655000105", beneficiaryRole: "indication",
      municipality: "Nova Brasilândia D'Oeste", uf: "RO", applicationMode: "40",
      objectStage: "indication", status: "Beneficiário indicado", date: "", detail: "",
      amount: 600000, beneficiaryAmount: 600000,
    },
  ];
  const view = prototypeAmendment({...row, id: amendment, amendment, rows, financial: {
    metrics: {proposals: {...financialMetric(699647), coverage: "partial"}},
    sourceCoverage: [{source:"investsus-fns",status:"partial"}],
  }});
  assert.match(view.summary, /A proposta de FUNDO MUNICIPAL DE SAUDE DE ITAPUA DO OESTE \(R\$\s*70\.002,00, desde 25\/11\/2026\) tem mérito aprovado e aguarda análise técnico-econômica/);
  assert.match(view.summary, /A proposta de FUNDO MUNICIPAL DE SAUDE DE ITAPUA DO OESTE \(R\$\s*429\.680,00, desde 18\/11\/2026\) aguarda empenho após autorização/);
  assert.match(view.summary, /A proposta de FUNDO MUNICIPAL DE SAUDE DE PRIMAVERA DE RONDONIA \(R\$\s*199\.965,00, desde 16\/11\/2026\) está em análise técnico-econômica/);
  assert.match(view.summary, /Para FUNDO MUNICIPAL DE SAUDE DE NOVA BRASILANDIA D'OESTE, há indicação publicada de R\$\s*600\.000,00, mas a cobertura atual não permite confirmar se existe proposta vinculada/);
  assert.doesNotMatch(view.summary, /1126434200012600|04128655000126028|11264342000135/);
  assert.doesNotMatch(view.summary, /está aprovada na fonte/);
});

test("resumo só explica diferença parcial por beneficiário com indicação e proposta confirmadas", () => {
  const document = "11264342000135";
  const indication = {
    id: "ind-confirmada", source: "siop", amendment: row.amendment, year: 2026,
    beneficiary: "FUNDO MUNICIPAL DE SAUDE", beneficiaryDocument: document,
    beneficiaryRole: "indication", objectStage: "indication", status: "Beneficiário indicado",
    municipality: "Itapuã do Oeste", date: "", detail: "", amount: 500000, beneficiaryAmount: 500000,
  };
  const proposal = {
    id: "prop-confirmada", source: "discricionarias", amendment: row.amendment, year: 2026,
    proposalNumber: "12345/2026", proposalId: "12345", objectStage: "proposal",
    beneficiary: "FUNDO MUNICIPAL DE SAUDE", beneficiaryDocument: document,
    municipality: "Itapuã do Oeste", status: "Proposta aprovada", date: "", detail: "",
    amount: 429680, amendmentAttributedAmount: 429680,
  };
  const memory = (source, sourceRecordId, value) => ({
    source, sourceRecordId, value, deduplicationKey: sourceRecordId,
    snapshotAt: null, status: "included", reason: "Parcela confirmada.",
  });
  const view = prototypeAmendment({...row, rows:[indication, proposal], financial:{
    metrics:{
      indications:{...financialMetric(500000),included:[memory("siop","ind-confirmada",500000)]},
      proposals:{...financialMetric(429680),included:[memory("discricionarias","prop-confirmada",429680)]},
    },
    sourceCoverage:[{source:"parcerias",status:"ok"},{source:"transferegov",status:"ok"}],
  }});
  assert.match(view.summary,/Para FUNDO MUNICIPAL DE SAUDE · Itapuã do Oeste, a indicação confirmada supera em R\$\s*70\.320,00 o valor atribuído às propostas vinculadas/);
});

test("lista extensa pagina propostas de Parcerias sem perder a contagem total", () => {
  const proposals = Array.from({ length: 13 }, (_, index) => {
    const id = String(index + 1);
    const common = {
      source: "parcerias",
      amendment: row.amendment,
      year: 2026,
      proposalId: id,
      proposalNumber: `1100000${id.padStart(2, "0")}20260001`,
      beneficiary: "FUNDO MUNICIPAL DE ASSISTÊNCIA SOCIAL",
      beneficiaryDocument: "12345678000190",
      municipality: "Porto Velho",
      uf: "RO",
      status: "Aprovada",
      date: "2026-03-18",
      amount: null,
      amendmentAttributedAmount: 1000,
      object: "Oferta de serviços socioassistenciais.",
      detail: "",
    };
    return [
      { ...common, id: `distribuicao-${id}`, objectStage: "proposal", amount: 1000, expenseGroup: "3" },
      { ...common, id: `proposta-${id}`, objectStage: "proposal" },
      { ...common, id: `parceria-${id}`, objectStage: "instrument", instrumentId: `instrumento-${id}`, beneficiary: "", amount: null, amendmentAttributedAmount: undefined },
    ];
  }).flat();
  const reviewRow = {
    ...row,
    rows: [
      ...proposals,
      {
        id: "indicacao-auxiliar",
        source: "siop",
        amendment: row.amendment,
        beneficiary: "FUNDO MUNICIPAL DE ASSISTÊNCIA SOCIAL",
        beneficiaryDocument: "12345678000190",
        status: "Beneficiário indicado",
        date: "",
        amount: 200,
        beneficiaryAmount: 200,
        detail: "",
        objectStage: "indication",
      },
    ],
  };
  const view = prototypeAmendment(reviewRow);
  assert.equal(view.proposalRegister.length, 13);
  assert.equal(view.proposalRegister.reduce((sum, item) => sum + item.attributedAmount, 0), 13000);
  assert.equal(view.proposalRegister[0].distributions.length, 1);
  assert.equal(view.supplementarySections.flatMap(section => section.entries).length, 1);
  const html = renderToStaticMarkup(React.createElement(AmendmentResultCard, { row: reviewRow, initiallyExpanded: true }));
  assert.match(html, /13 propostas/);
  assert.equal((html.match(/data-kind="proposal"/g) || []).length, 12);
  assert.match(html, /Página 1 de 2/);
  assert.match(html, /1–12 de 13 registros/);
  assert.match(html, /data-tone="neutral"/);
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
  const narrative = html.match(/<p class="amendment-narrative">([\s\S]*?)<\/p>/)?.[1] || "";
  assert.doesNotMatch(narrative, /R\$|empenhados|sem empenho|pagamentos registrados/);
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
  assert.match(card, /href="#amendments-limit-[^"]+"[^>]*>Valor parcial</);
  assert.match(card, /href="#amendments-limit-[^"]+"[^>]*>Cobertura parcial</);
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
  assert.match(html, /data-coverage="unavailable"/);
  assert.match(html, /Cobertura parcial/);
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
  assert.doesNotMatch(html, /role="dialog"|role="button"/);
  assert.match(html, /class="metric-trigger"/);
});

test("consulta pode apresentar a emenda como dropdown sem alterar o conteúdo do card", () => {
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, { row: {...row, essential:{...row.essential,budgetUnits:["36001"]}}, collapsible: true }),
  );
  assert.match(html, /<details[^>]*class="amendment-card report-fidelity/);
  assert.match(html, /<summary class="amendment-card-disclosure-summary"><span><strong>Emenda 202643600007 · Exercício 2026 · Saúde<\/strong><small class="detail-badges amendment-card-summary-badges">/);
  assert.match(html, /class="detail-badge neutral">Registros publicados<\/span>/);
  assert.match(html, /class="detail-badge attention">Cobertura parcial<\/span>/);
  assert.match(html, /class="amendment-card-disclosure-chevron"/);
  assert.match(html, /class="amendment-main"/);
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
  assert.match(html, /Resumo operacional indisponível nos registros deste retrato/);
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
  assert.match(html, /data-section="sources"[^>]*>[\s\S]*?aria-expanded="false"/);
  assert.match(html, /<section class="card panel source-health-disclosure">/);
  assert.ok(html.lastIndexOf('Saúde das fontes')>html.lastIndexOf('Limites da consulta'));
  assert.doesNotMatch(html, /Radar de atenção|Maiores saldos sem empenho/);
  assert.match(html, /Etapa financeira por emenda/);
  assert.match(html, /Indicações que pedem atenção/);
  assert.doesNotMatch(html, /Distribuição das emendas no mapa|Mapa territorial/);
  assert.doesNotMatch(html,/Detalhamento territorial|id="amendments-alerts"|id="amendments-section-programs"|data-alert-source=/);
  assert.match(html, /id="amendments-query-limits"/);
  assert.match(html, /Limites da consulta/);
  assert.doesNotMatch(html, /Regras permanentes desta leitura/);
  assert.doesNotMatch(html,/Carregando detalhamento territorial/);
  assert.doesNotMatch(
    html,
    /Pesquisa de beneficiários|Alertas de emendas|Ficha completa/,
  );
});

test("dashboard aguarda revalidação do parlamentar antes de exibir cache legado", () => {
  const tenantId = "limits";
  const financial = {
    metrics: {
      budget: financialMetric(1000),
      indications: financialMetric(500),
      proposals: { ...financialMetric(300), coverage: "partial" },
      committed: financialMetric(200),
      paid: financialMetric(0),
      withoutCommitment: financialMetric(800),
    },
  };
  writeAmendmentsCache("context", ["preview", tenantId], {
    name: "Parlamentar",
    years: [2026],
  });
  writeAmendmentsCache("state", ["preview", tenantId], {
    settings: { sourceMode: "public" },
  });
  writeAmendmentsCache("snapshot", ["preview", tenantId, 2026], {
    rows: [
      {
        ...row,stateFinancials:[],municipalFinancials:[],municipalIndications:[],
        financial,
        rows: [
          {
            id: "siop-indication-limit",
            source: "siop",
            amendment: row.amendment,
            year: 2026,
            beneficiary: "Fundo de Saúde",
            beneficiaryDocument: "12345678000190",
            beneficiaryAmount: 500,
            budgetUnit: "36901",
            objectStage: "indication",
            status: "Beneficiário indicado",
            date: "",
            amount: 500,
            detail: "",
            payment: false,
          },
          {
            id: "fns-limit",
            source: "investsus-fns",
            amendment: row.amendment,
            year: 2026,
            beneficiary: "",
            status: "Consulta parcial",
            date: "",
            amount: null,
            detail: "",
            payment: false,
            coverageMessage: "A fonte cobre somente propostas FAF do exercício.",
          },
        ],
      },
    ],
    result: {
      rows: [],
      stateFinancialVersion:1,municipalFinancialVersion:1,
      cacheStatus: "partial",
      partial: true,
      stale: false,
      sources: [
        {
          source: "investsus-fns",
          status: "partial",
          message: "Uma proposta permaneceu pendente de consulta.",
        },
      ],
    },
  });
  const html = renderToStaticMarkup(
    React.createElement(AmendmentsDashboard, {
      tenantId,
      defaultName: "Parlamentar",
    }),
  );
  assert.match(html,/Carregando retrato/);
  assert.doesNotMatch(html,/Uma proposta permaneceu pendente de consulta/);
  assert.doesNotMatch(html,/A fonte cobre somente propostas FAF do exercício/);
  assert.match(html,/Limites da consulta/);
});

test("proposta não localizada segue a cobertura da integração aplicável e aparece nos limites", () => {
  const indication = {
    id: "indicacao-saude",
    source: "siop",
    amendment: row.amendment,
    year: 2026,
    beneficiary: "Fundo de Saúde",
    beneficiaryDocument: "12345678000190",
    beneficiaryAmount: 200000,
    budgetUnit: "36901",
    status: "Beneficiário indicado",
    date: "",
    amount: 200000,
    detail: "",
    objectStage: "indication",
  };
  const sources = [
    { source: "parcerias", status: "ok" },
    { source: "transferegov", status: "ok" },
    { source: "investsus-fns", status: "partial" },
    { source: "fnas", status: "not_connected" },
  ];
  const partial = {
    ...row,
    rows: [indication],
    essential: { ...row.essential, budgetUnits: ["36901"] },
    financial: {
      metrics: { proposals: { ...financialMetric(null), coverage: "unavailable" } },
      sourceCoverage: sources,
    },
  };
  const partialView = prototypeAmendment(partial);
  assert.equal(partialView.proposal.withoutProposalCount, 0);
  assert.equal(partialView.proposal.unresolvedCount, 1);
  assert.match(partialView.beneficiarySections[0].summary, /Proposta não localizada na cobertura disponível/);
  assert.match(amendmentLimits(partial).join(" "), /1 indicação com proposta ainda não localizada[\s\S]*FNS público: cobertura parcial[\s\S]*não comprova ausência de proposta/);
  assert.doesNotMatch(amendmentLimits(partial).join(" "), /Cobertura incompleta: propostas/);

  const complete = {
    ...partial,
    financial: {
      ...partial.financial,
      metrics: { proposals: financialMetric(0) },
      sourceCoverage: sources.map(source => source.source === "investsus-fns" ? { ...source, status: "ok" } : source),
    },
  };
  const completeView = prototypeAmendment(complete);
  assert.equal(completeView.proposal.withoutProposalCount, 1);
  assert.equal(completeView.proposal.unresolvedCount, 0);
  assert.match(completeView.beneficiarySections[0].summary, /Sem proposta vinculada nas fontes consultadas/);
  assert.match(amendmentLimits(complete).join(" "), /1 indicação sem proposta vinculada nas fontes aplicáveis com cobertura confirmada/);

  const unrelatedFNS = {
    ...complete,
    rows: [{ ...indication, budgetUnit: "30101" }],
    essential: { ...row.essential, budgetUnits: ["30101"] },
    financial: { ...complete.financial, sourceCoverage: sources },
  };
  assert.equal(prototypeAmendment(unrelatedFNS).proposal.coverageComplete, true);

  const assistance = {
    ...complete,
    rows: [
      { ...indication, id: "indicacao-assistencia", budgetUnit: "55901" },
      { ...indication, id: "distribuicao-assistencia", source: "parcerias", budgetUnit: undefined },
    ],
    essential: { ...row.essential, budgetUnits: ["55901"] },
  };
  const assistanceView = prototypeAmendment(assistance);
  assert.equal(assistanceView.proposal.missingCount, 0);
  assert.ok(assistanceView.beneficiarySections.every(section => !section.summary.includes("proposta")));
  assert.doesNotMatch(amendmentLimits(assistance).join(" "), /proposta ainda não localizada|sem proposta vinculada/);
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

test("evidência FNAS arquivada oferece arquivo legível e aponta para a página pública estável", () => {
  const binary=Buffer.from('PK1234');
  const archive=archivedFnasPayload(JSON.stringify({encoding:'base64-xlsx',sha256:'a'.repeat(64),data:binary.toString('base64')}));
  assert.equal(archive?.kind,'xlsx');
  assert.equal(archive?.size,binary.length);
  assert.equal(archivedFnasPayload('{"encoding":"base64-xlsx","data":"AAAA"}'),null);
  assert.equal(officialEvidencePage('https://paineis.mds.gov.br/public/tempcontent/session/file.xlsx?serverNodeId=x'),'https://fnas.mds.gov.br/acesse-agora-novo-portal-de-dados-do-fnas/');
  const sourcePage='https://paineis.mds.gov.br/public/extensions/Acompanhamento_de_Programacoes_do_Estrutura_SUAS/Acompanhamento_de_Programacoes_do_Estrutura_SUAS.html';
  assert.equal(archivedFnasPayload(JSON.stringify({encoding:'base64-xlsx',sha256:'a'.repeat(64),data:binary.toString('base64'),sourcePage}))?.sourcePage,sourcePage);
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
      "Acesso salvo · use Atualizar todas as fontes",
    );
    assert.equal(
      siopActivationLabel(settings, undefined),
      "Acesso salvo · use Atualizar todas as fontes",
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
test("consulta individual complementa operações sem alterar qualquer indicador materializado", () => {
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
  assert.equal(result.financial.metrics.proposals.amount, null);
  assert.equal(result.financial.metrics.budget.amount, 1000);
  assert.equal(original.financial.metrics.proposals.amount, null);
  const html = renderToStaticMarkup(
    React.createElement(AmendmentResultCard, { row: result }),
  );
  assert.doesNotMatch(html, /731926/);
  assert.match(html, /Número oficial não publicado/);
  assert.match(html, /R\$\s*430\.000,00/);
});


test("instrumento em execução não confirma pagamento e datas preservam o evento publicado", async () => {
  const {amendmentStatusPresentation} = await server.ssrLoadModule("/app/amendment-prototype-model.ts");
  const record = {source:"parcerias",id:"instrumento-1",detail:"",status:"Em execução",objectStage:"instrument",date:"2026-11-01",dateKind:"signature"};
  const view = amendmentStatusPresentation(record);
  assert.equal(view.tone,"success"); assert.equal(view.owner,"Instrumento em execução");
  assert.match(view.timeline,/Assinatura publicada/); assert.doesNotMatch(view.timeline,/Situação desde|parada há/);
  const submission=amendmentStatusPresentation({...record,objectStage:"proposal",status:"Aprovada",dateKind:"submission"});
  assert.match(submission.timeline,/Cadastrada em/);
  assert.equal(amendmentStatusPresentation({...record,status:"Pagamento parcial",paid:20,committed:100}).tone,"financial");
});

test("repasses FNAS mantêm ordem bancária, fundo recebedor e não viram propostas ou pago", () => {
  const transfers=["1001","1002"].map(ob=>({id:`fnas-repasse-110001520260001-${ob}`,source:"fnas",amendment:row.amendment,year:2026,beneficiary:"FUNDO MUNICIPAL DE ASSISTÊNCIA SOCIAL",beneficiaryRole:"fund_recipient",municipality:"Porto Velho",uf:"RO",status:"Repasse fundo a fundo publicado",date:"",amount:50000,payment:false,paid:null,committed:null,operationKind:"fund_transfer",proposalId:"110001520260001",proposalNumber:"110001520260001",instrumentId:ob,detail:"Vínculo oficial por programação.",coverageStatus:"partial"}));
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:{...row,rows:transfers,paid:null,committed:null},initiallyExpanded:true}));
  assert.match(html,/2 repasses pagos por OB · ver detalhes/);
  assert.match(html,/Repasse fundo a fundo/);
  assert.match(html,/OB 1001/);
  assert.match(html,/OB 1002/);
  assert.match(html,/data-kind="fund-transfer"/);
  assert.doesNotMatch(html,/2 propostas vigentes/);
});

test("programação FNAS sem OB aparece separada de repasse e de proposta", () => {
  const programming={id:"fnas-programacao-110001520260002",source:"fnas",amendment:row.amendment,year:2026,beneficiary:"ALTA FLORESTA D'OESTE",beneficiaryRole:"programmed_entity",beneficiaryDocument:"20973142000142",municipality:"Alta Floresta D'Oeste",uf:"RO",status:"PROGRAMAÇÃO EMPENHADA",date:"",amount:100000,amendmentAttributedAmount:100000,payment:false,paid:null,committed:50000,operationKind:"fund_programming",proposalId:"110001520260002",proposalNumber:"110001520260002",detail:"Programação sem OB publicada.",coverageStatus:"partial"};
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:{...row,rows:[programming],paid:null,committed:null},initiallyExpanded:true}));
  assert.match(html,/1 programação FNAS sem OB · ver detalhes/);
  assert.match(html,/Programação FNAS sem OB publicada/);
  assert.match(html,/20\.973\.142\/0001-42/);
  assert.match(html,/OB não publicada nesta exportação/);
  assert.match(html,/data-kind="fund-programming"/);
  assert.match(html,/100\.000,00/);
  assert.doesNotMatch(html,/1 repasse fundo a fundo|1 proposta vigente/);
});

test("plano de trabalho complementa o plano de ação sem contar seu histórico", () => {
  const plan = {id:"pa-98719",source:"transferegov",amendment:row.amendment,proposalId:"98719",proposalNumber:"09032026-2-098719",status:"CIENTE",workPlanStatus:"Em Complementação",workPlanStatusDate:"2026-11-10T19:31:38",date:"",amount:500,beneficiary:"Município",detail:"",objectStage:"proposal",operationKind:"action_plan"};
  const view = prototypeAmendment({...row,rows:[plan,{...plan,id:"public-plan-history-1",workPlanStatus:undefined,status:"CIENTE"}]});
  assert.equal(view.proposal.planCount,1);
  assert.equal(view.operationalTables.get("Planos de ação").length,1);
  assert.equal(view.planHistory.length,1);
  assert.match(view.warningBadges[0].label,/1 em complementação/);
  assert.match(view.operationalTables.get("Planos de ação")[0].status.timeline,/Situação desde: 10\/11\/2026/);
});

test("resumo não conta novamente o impedimento orçamentário já representado pelo plano", () => {
  const common = {
    amendment: row.amendment, year: 2026, beneficiary: "MUNICIPIO DE PORTO VELHO",
    beneficiaryDocument: "05903125000145", municipality: "Porto Velho", date: "", detail: "",
  };
  const view = prototypeAmendment({...row, rows:[
    {...common,id:"pa-impedido",source:"transferegov",objectStage:"proposal",operationKind:"action_plan",proposalNumber:"09032026-097485",status:"IMPEDIDO",amount:497500},
    {...common,id:"siop-impedido",source:"siop",objectStage:"indication",beneficiaryRole:"indication",status:"Com impedimento",amount:497500,beneficiaryAmount:497500},
  ]});
  assert.match(view.summary,/^O plano de ação de MUNICIPIO DE PORTO VELHO/);
  assert.equal(view.summaryFacts.filter(fact=>fact.kind==="situation").length,1);
  assert.deepEqual(view.summaryFacts.find(fact=>fact.kind==="situation").evidence,[
    {source:"transferegov",id:"pa-impedido"},
  ]);
});

test("resumo de muitos instrumentos sem parte publicada explicita o limite da fonte", () => {
  const instruments = Array.from({length: 5}, (_, index) => ({
    source: "fnas", id: `instrumento-${index + 1}`, amendment: row.amendment, year: 2026,
    beneficiary: "", beneficiaryDocument: "", municipality: "", detail: "", date: "",
    objectStage: "instrument", operationKind: "agreement", status: "Aprovado",
    instrumentId: `instrumento-${index + 1}`, amount: null,
  }));
  const view = prototypeAmendment({...row, rows: instruments});
  assert.match(view.summary, /5 instrumentos têm aprovação publicada na fonte; o resumo não dispõe de um nome vinculável a essas operações/);
  assert.doesNotMatch(view.summary, /em beneficiário não identificado/);
});

test("resumo vincula o instrumento sem nome ao recebedor da proposta correspondente", () => {
  const rows = Array.from({length: 5}, (_, index) => {
    const proposalId = String(index + 1);
    const common = {source:"parcerias", amendment:row.amendment, year:2026,
      proposalId, beneficiaryDocument:"11155765000117", date:"", detail:"", amount:null};
    return [
      {...common, id:`proposta-${proposalId}`, objectStage:"proposal", operationKind:"proposal",
        beneficiary:"FUNDO MUNICIPAL DE SAUDE DE PORTO VELHO", municipality:"Porto Velho", status:"Cadastrada"},
      {...common, id:`parceria-${proposalId}`, objectStage:"instrument", operationKind:"agreement",
        beneficiary:"", status:"Aprovado", instrumentId:`instrumento-${proposalId}`},
    ];
  }).flat();
  const view = prototypeAmendment({...row, rows});
  assert.match(view.summary, /5 instrumentos de FUNDO MUNICIPAL DE SAUDE DE PORTO VELHO têm aprovação publicada na fonte/);
  assert.doesNotMatch(view.summary, /não dispõe de um nome vinculável|a fonte não identifica os beneficiários/);
});

test("resumo recupera nome por CNPJ inequívoco na mesma emenda sem mostrar o documento", () => {
  const document = "63762041000135";
  const view = prototypeAmendment({...row, rows: [
    {source:"discricionarias", id:"ind-sem-nome", amendment:row.amendment, year:2026,
      beneficiary:"", beneficiaryDocument:document, beneficiaryRole:"indication",
      objectStage:"indication", status:"Beneficiário indicado", date:"", detail:"",
      amount:432187, beneficiaryAmount:432187},
    {source:"parcerias", id:"prop-com-nome", amendment:row.amendment, year:2026,
      beneficiary:"ASSOCIACAO PUBLICADA", beneficiaryDocument:document,
      objectStage:"proposal", operationKind:"proposal", status:"Aprovada", date:"", detail:"",
      amendmentAttributedAmount:432000, amount:432000},
  ], financial:{metrics:{proposals:financialMetric(432000)}, sourceCoverage:[
    {source:"parcerias",status:"partial"},
  ]}});
  assert.match(view.summary, /ASSOCIACAO PUBLICADA/);
  assert.doesNotMatch(view.summary, /63762041000135|63\.762\.041\/0001-35|prop-com-nome/);
});

test("resumo prefere nome publicado mais completo para o mesmo CNPJ", () => {
  const document = "11155765000117";
  const base = {amendment:row.amendment, year:2026, beneficiaryDocument:document,
    date:"", detail:"", municipality:"Porto Velho"};
  const view = prototypeAmendment({...row, rows:[
    {...base, source:"siop", id:"ind", beneficiary:"FUNDO MUNICIPAL DE SAUDE",
      objectStage:"indication", status:"Beneficiário indicado", amount:100,
      beneficiaryAmount:100},
    {...base, source:"investsus-fns", id:"proposal", beneficiary:"FUNDO MUNICIPAL DE SAUDE DE PORTO VELHO",
      objectStage:"proposal", operationKind:"proposal", status:"Proposta Empenhada aguardando Formalização",
      amount:100},
  ]});
  assert.match(view.summary, /FUNDO MUNICIPAL DE SAUDE DE PORTO VELHO/);
  assert.doesNotMatch(view.summary, /11\.155\.765\/0001-17|11155765000117/);
});

test("a ação do SIOP prevalece sobre código inválido do programa e marcador Múltiplo", () => {
  const view=prototypeAmendment({...row,programIdentities:[{source:"transferegov",code:"programa",actionCode:"1",actionName:"Nome estranho"}],rows:[
    {source:"siop",id:"item",amendment:row.amendment,actionCode:"20ZG",status:"Dotação",detail:"",beneficiary:"",date:"",amount:null},
    {source:"transparencia",id:"total",amendment:row.amendment,actionCode:"-14",actionName:"Múltiplo",officialClassification:true,status:"",detail:"",beneficiary:"",date:"",amount:null},
  ]});
  assert.deepEqual(view.actions,["20ZG"]);
  assert.equal(view.title,"Formulação e Gestão da Política Cultural");
});

test("um fundo com duas OBs tem uma linha e a parceria da programação permanece dentro dela", () => {
  const base = {source:"fnas",amendment:row.amendment,year:2026,beneficiary:"Fundo municipal",beneficiaryDocument:"99000000000199",beneficiaryRole:"fund_recipient",municipality:"Município",status:"OB efetivada",date:"",operationKind:"fund_transfer",proposalNumber:"123456789012345",detail:"",payment:false};
  const transfers = ["31","32"].map((ob,i)=>({...base,id:"fnas-"+ob,instrumentId:ob,amount:100*(i+1)}));
  const partnership = {...base,source:"parcerias",id:"proposta-42",proposalId:"42",status:"Aprovada",beneficiaryRole:"proposal_recipient",objectStage:"proposal",operationKind:"proposal",amount:300,amendmentAttributedAmount:300};
  const view = prototypeAmendment({...row,rows:[...transfers,partnership]},[]);
  const groups = view.fundSections.get("Repasses fundo a fundo");
  assert.equal(groups.length,1);
  assert.equal(groups[0].total,300);
  assert.equal(groups[0].proposals.length,1);
  assert.equal(view.proposalRegister.length,0);
  assert.equal(amendmentProposalSituations([{...row,rows:[...transfers,partnership]}]).proposals,1);
  assert.match(view.proposal.label,/1 fundo pago e 2 ordens bancárias/);
  assert.match(view.summary,/1 fundo tem repasses publicados em 2 ordens bancárias FNAS; esses registros não comprovam crédito em conta/);
  assert.deepEqual(view.summaryFacts.find(fact=>fact.kind==='composition').evidence,[
    {source:'fnas',id:'fnas-31'},
    {source:'fnas',id:'fnas-32'},
  ]);
});

test("linha FNAS usa indicação SIOP e agrega empenhos por programação sem duplicar OB", () => {
  const amendment="202643600012", doc="18919260000120";
  const base={amendment,year:2026,beneficiary:"FUNDO MUNICIPAL DE ASSISTÊNCIA SOCIAL",beneficiaryDocument:doc,municipality:"Porto Velho",detail:"",date:"2026-06-09"};
  const rows=[
    {...base,id:"ob-1",source:"fnas",operationKind:"fund_transfer",beneficiaryRole:"fund_recipient",proposalNumber:"110020520260001",instrumentId:"2985",status:"PROGRAMAÇÃO COM OB EFETIVADA",amount:200,committed:200},
    {...base,id:"ob-2",source:"fnas",operationKind:"fund_transfer",beneficiaryRole:"fund_recipient",proposalNumber:"110020520260002",instrumentId:"6905",status:"PROGRAMAÇÃO COM OB EFETIVADA",amount:500,committed:500},
    {...base,id:"siop-1",source:"siop",beneficiary:doc,beneficiaryAmount:700,amount:700,budgetProgrammingCode:"219G",budgetClassificationCode:"3341",expenseGroup:"3",status:"Dotação"},
    {...base,id:"siop-2",source:"siop",beneficiary:doc,beneficiaryAmount:250,amount:250,budgetProgrammingCode:"219G",budgetClassificationCode:"4441",expenseGroup:"4",status:"Dotação"},
    {...base,id:"parceria-1",source:"parcerias",operationKind:"proposal",objectStage:"indication",beneficiaryAmount:400,amount:400,status:"Aprovada"},
    {...base,id:"parceria-2",source:"parcerias",operationKind:"proposal",objectStage:"indication",beneficiaryAmount:700,amount:700,status:"Aprovada"},
    {...base,id:"proposta-1",source:"parcerias",operationKind:"proposal",objectStage:"proposal",proposalNumber:"110020520260001",proposalId:"1",amendmentAttributedAmount:200,amount:200,status:"Aprovada"},
    {...base,id:"proposta-2",source:"parcerias",operationKind:"proposal",objectStage:"proposal",proposalNumber:"110020520260002",proposalId:"2",amendmentAttributedAmount:500,amount:500,status:"Aprovada"},
  ];
  const view=prototypeAmendment({...row,id:amendment,amendment,rows});
  const html=renderToStaticMarkup(React.createElement(AmendmentReportTable,{view,amendment}));
  const fund=html.match(/<tr data-kind="fund-transfer"[\s\S]*?<\/tr>/)?.[0] || "";
  assert.match(fund,/950,00/);
  assert.match(fund,/Empenhado[\s\S]*700,00/);
  assert.match(fund,/Sim[\s\S]*700,00/);
  assert.match(fund,/<td>R\$[\s\S]*?700,00<\/td><td><span/);
  assert.doesNotMatch(fund,/1\.100,00/);
});

test("limite da consulta explica indicação do SIOP não conciliada com Parcerias", () => {
  const financial={metrics:{proposals:financialMetric(0),indications:{...financialMetric(null),coverage:"conflict",excluded:[{source:"parcerias",reason:"Valor ou beneficiário de Parcerias sem correspondência segura na indicação vigente do SIOP."}]}},sourceCoverage:[{source:"siop",status:"ok"},{source:"parcerias",status:"ok"}]};
  const limits=amendmentLimits({...row,financial});
  assert.match(limits.join(" "),/Indicações do SIOP e vínculos de Parcerias não conciliados/);
  assert.match(limits.join(" "),/excesso e saldo de indicação não são confirmados/);
});

test("indicação oficial de Discricionárias sem ID de proposta aparece na chamada e na tabela", () => {
  const amendment="202643600006";
  const indication={id:"discr-ind-006",source:"discricionarias",amendment,year:2026,beneficiary:"",beneficiaryDocument:"15862741000159",beneficiaryRole:"indication",objectStage:"indication",transferProgramId:"5500020260005",status:"Indicação sem ID de proposta neste arquivo",date:"",amount:200000,detail:"",payment:false};
  const view=prototypeAmendment({...row,id:amendment,amendment,rows:[indication],financial:{metrics:{proposals:financialMetric(0)},sourceCoverage:[{source:"parcerias",status:"ok"},{source:"transferegov",status:"ok"},{source:"discricionarias",status:"ok"}]}});
  assert.match(view.proposal.label,/1 valor sem proposta/);
  const html=renderToStaticMarkup(React.createElement(AmendmentReportTable,{view,amendment}));
  assert.match(html,/15\.862\.741\/0001-59/);
  assert.match(html,/Indicação sem ID de proposta no arquivo oficial/);
  assert.match(html,/200\.000,00/);
});


test("panorama tem quatro cards sem total agregado de indicações",()=>{
  const html=renderToStaticMarkup(React.createElement(AmendmentsDashboard,{tenantId:"aggregate-display-test",defaultName:"Parlamentar fictício"}));
  const kpis=html.slice(html.indexOf('<section class="kpis"'),html.indexOf('</section>',html.indexOf('<section class="kpis"')));
  assert.equal((kpis.match(/class="card kpi flow-kpi"/g)||[]).length,4);
  assert.equal((kpis.match(/class="flow-arrow"/g)||[]).length,3);
  assert.doesNotMatch(kpis,/Indicações publicadas|Indicações totais/);assert.match(kpis,/Dotação/);
});
test("dotação municipal mantém parcela indicada e não mostra card agregado de indicações",()=>{
  const located={...row,rows:[{id:"geo",source:"parcerias",amendment:row.amendment,year:2026,municipality:"Cidade A",uf:"RO",detail:""}],financial:{metrics:{budget:financialMetric(9999),indications:financialMetric(600)}},municipalIndications:[{uf:"RO",municipality:"Cidade A",amount:120.5,confirmedAmount:100,coverage:"partial",unlocatedIndications:1}]};
  const html=renderToStaticMarkup(React.createElement(AmendmentsMap,{rows:[located],selection:{uf:"RO",municipality:"Cidade A"},onSelectionChange:()=>{},loading:false}));
  assert.match(html,/<span>Dotação<\/span>/);assert.match(html,/Valor indicado/);assert.doesNotMatch(html,/Dotação do município| · município<\/span>/);assert.equal((html.match(/class="municipality-indicator"/g)||[]).length,4);assert.match(html,/class="municipality-indicator-totals"[\s\S]*<span>Dotação<\/span>[\s\S]*<span>Empenhado<\/span>[\s\S]*<span>Pago \/ repasse publicado<\/span>[\s\S]*<span>Sem empenho<\/span>/);assert.match(html,/R\$\s*120,50/);assert.match(html,/cobertura parcial/);
  const cardSummaries=[...html.matchAll(/<details class="municipality-indicator"><summary>([\s\S]*?)<\/summary>/g)].map(match=>match[1]);
  assert.equal(cardSummaries.length,4);for(const summary of cardSummaries)assert.doesNotMatch(summary,/cobertura|parcial|confirmad|indisponível/i);
  assert.match(cardSummaries.join(' '),/Não informado/);assert.match(html,/<b>Cobertura:<\/b>/);
  assert.doesNotMatch(html,/Indicações totais das emendas|9\.999,00|Ver principal/);assert.match(html,/title="Voltar para RO"/);
  const country=renderToStaticMarkup(React.createElement(AmendmentsMap,{rows:[located],selection:{uf:"",municipality:""},onSelectionChange:()=>{},loading:false}));
  assert.match(country,/<button[^>]*disabled=""[^>]*title="Você está no país"[^>]*>Voltar<\/button>/);
});


test("filtros ficam após banner e ranking territorial fica somente nas análises",async()=>{
 const {AmendmentsInsightCharts}=await server.ssrLoadModule('/app/amendments-insight-charts.tsx');
 const analyses=renderToStaticMarkup(React.createElement(AmendmentsInsightCharts,{rows:[],sources:[],loading:false,onSelectAmendment:()=>{}}));
 assert.match(analyses,/Situação das propostas/);assert.match(analyses,/Cobertura por emenda/);assert.match(analyses,/Dotação, empenhado e pago/);
 const dashboard=renderToStaticMarkup(React.createElement(AmendmentsDashboard,{tenantId:'filters-location-test',defaultName:'Parlamentar fictício'}));
 assert.doesNotMatch(dashboard,/Distribuição das emendas no mapa|Mapa territorial|amendments-year-picker/);
 assert.equal((dashboard.match(/id="territory-ranking-title"/g)||[]).length,1);
 assert.ok(dashboard.indexOf('id="amendments-section-analyses-content"')<dashboard.indexOf('id="territory-ranking-title"'));
 assert.ok(dashboard.indexOf('id="territory-ranking-title"')<dashboard.indexOf('id="amendments-section-consultation"'));
 assert.doesNotMatch(dashboard,/<details[^>]*class="[^"]*municipality-ranking-panel[^>]* open/);
 assert.equal((dashboard.match(/Filtragem avançada/g)||[]).length,1);
 assert.ok(dashboard.indexOf('class="hero"')<dashboard.indexOf('Filtragem avançada'));
 assert.ok(dashboard.indexOf('Filtragem avançada')<dashboard.indexOf('class="topbar"'));
 assert.equal((dashboard.match(/role="combobox"/g)||[]).length,7);
});

test('detalhamento estadual não inventa contagem zero quando DTO ainda não chegou',()=>{
 const located={...row,rows:[{id:'geo',source:'parcerias',amendment:row.amendment,year:2026,municipality:'Cidade A',uf:'RO',detail:''}]};
 const html=renderToStaticMarkup(React.createElement(AmendmentsMap,{rows:[located],selection:{uf:'RO',municipality:''},onSelectionChange:()=>{},loading:false}));
 assert.match(html,/Detalhamento estadual · RO/);assert.match(html,/Parcelas municipais identificadas no estado/);assert.match(html,/Não informado<!-- --> municípios identificados|Não informado municípios identificados/);assert.doesNotMatch(html,/0 municípios identificados|0 registros publicados somente/);
});

test('detalhamento usa seletor de foco qualificado por UF sem geometria ou filtros duplicados',()=>{
 const located={...row,rows:[{id:'ro',source:'parcerias',amendment:row.amendment,year:2026,municipality:'Cidade',uf:'RO',detail:''},{id:'sc',source:'parcerias',amendment:row.amendment,year:2026,municipality:'Cidade',uf:'SC',detail:''}]};
 const html=renderToStaticMarkup(React.createElement(AmendmentsMap,{rows:[located],selection:{uf:'RO',municipality:''},onSelectionChange:()=>{},loading:false}));
 assert.match(html,/aria-label="Território em foco"/);assert.match(html,/Cidade · RO/);assert.match(html,/Cidade · SC/);assert.match(html,/Detalhamento estadual · RO/);
 assert.doesNotMatch(html,/<svg|GeometryMap|Mapa territorial|Distribuição das emendas no mapa|type="checkbox"/);
});

test('apresentação Stitch preserva resumo e cobertura do legado e fecha ações sem suporte', async () => {
  const {samples,toUnified}=await server.ssrLoadModule('/firebase-app/stitch-consultation-data.ts');
  const sample=toUnified(samples[0]),view=prototypeAmendment(sample);
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:sample,stitchLayout:true,collapsible:true,initiallyExpanded:true,tracked:true,trackingLinkAvailable:false}));
  const text=html.replace(/<[^>]*>/g,'').replace(/&quot;/g,'"').replace(/&amp;/g,'&');
  assert.ok(text.includes(view.summary));
  assert.match(html,/disabled=""[^>]*title="Acompanhamento indisponível nesta prévia"/);
  assert.match(html,/disabled=""[^>]*title="Votações LOA indisponíveis nesta prévia"/);
  assert.doesNotMatch(html,/href="\/emendas\/acompanhamento"/);
  assert.match(text,/Restos pagos:.*Não informado/);
  assert.match(text,/Propostas vigentes/);
  assert.match(text,/Sem indicação/);
  assert.equal((html.match(/<th scope="col"/g)||[]).length,9);
});

test('fixture do relatório preserva 12 emendas e 89 operações sem resumos prontos', async()=>{
  const report=JSON.parse(readFileSync('app/stitch-test/fixtures/consultation-report.json','utf8'));
  assert.equal(report.amendments.length,12);
  assert.equal(report.amendments.reduce((sum,entry)=>sum+entry.records.length,0),89);
  assert.equal(report.provenance.snapshotDate,'2026-11-13');
  assert.match(report.provenance.sha256,/^[a-f0-9]{64}$/);
  for(const entry of report.amendments){
    assert.equal(entry.rp,'RP6');
    assert.deepEqual(Object.keys(entry.observedTotals).sort(),['budget','committed','paid']);
    for(const record of entry.records){assert.ok(record.status);assert.ok(!record.documentCode);}
  }
  assert.doesNotMatch(JSON.stringify(report),/"(?:summary|recommendation|recommendations|narrative|withoutCommitment|withoutIndication|proposalsTotal)"\s*:/);
  const records=report.amendments.flatMap(entry=>entry.records);
  assert.ok(records.some(record=>record.proposalNumber==='33193/2026'&&record.status.includes('Complementação')));
  assert.ok(records.some(record=>record.proposalNumber==='09032026-097484'));
});

test('fixture deduplica indicações de grupos e mantém composição do pago indisponível',async()=>{
  const {samples,toUnified}=await server.ssrLoadModule('/firebase-app/stitch-consultation-data.ts');
  const health=toUnified(samples.find(item=>item.code==='202643600007'));
  assert.equal(health.financial.metrics.indications.amount,9350000);
  assert.equal(health.financial.metrics.proposals.amount,9200000);
  assert.equal(health.financial.metrics.paid.amount,7200000);
  assert.equal(health.financial.metrics.paidInYear.amount,null);
  assert.equal(health.financial.metrics.remainsPaid.amount,null);
  const unknown=toUnified(samples.find(item=>item.code==='202643600004'));
  assert.equal(unknown.financial.metrics.withoutIndication.amount,null);
  const fund=toUnified(samples.find(item=>item.code==='202643600012'));
  assert.equal(fund.financial.metrics.withoutIndication.amount,null);
  assert.equal(prototypeAmendment(fund).proposal.fundTransferOnly,true);
  assert.ok(fund.rows.some(record=>record.paymentPublishedMonth==='06/2026'&&!record.date&&!record.instrumentId));
  const markup=renderToStaticMarkup(React.createElement(AmendmentReportTable,{view:prototypeAmendment(fund),amendment:fund.amendment}));
  assert.match(markup,/OB número não informado/);
  assert.match(markup,/mês publicado:.*06\/2026/);
});

test('operações importadas aparecem na tabela e mudanças de evidência recalculam o resumo',async()=>{
  const {samples,toUnified}=await server.ssrLoadModule('/firebase-app/stitch-consultation-data.ts');
  const original=toUnified(samples[0]),before=prototypeAmendment(original);
  const markup=renderToStaticMarkup(React.createElement(AmendmentReportTable,{view:before,amendment:original.amendment}));
  assert.match(markup,/8716\/2026/);
  assert.match(markup,/1\.730\.516,84/);
  assert.match(markup,/1\.730\.696,00/);
  const updated={...original,rows:original.rows.map(record=>record.proposalNumber==='8716/2026'?{...record,status:'Pago',paid:1500000,proposalPublishedPaid:1500000}:record)};
  const after=prototypeAmendment(updated);
  assert.notEqual(after.summary,before.summary);
  assert.match(before.summary,/aguarda pagamento/);
  assert.match(after.summary,/pagamento.*publicad/);
});
