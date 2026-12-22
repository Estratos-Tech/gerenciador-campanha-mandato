import {summaryFixture} from "./support/amendment-snapshot";
import { test, expect, Page } from "@playwright/test";
// Browser journeys with real Firebase Web SDK and synthetic HTTP responses.
// These tests do not prove deployed authorization, gates or external data sources.
import { persona } from "./support/persona";
import { platformPersona } from "./support/platform";

test("interface original de login preservada, sem workspace paralelo", async ({
  page,
}) => {
  await persona(page, [], []);
  await page.goto("/entrar");
  await expect(
    page.getByRole("button", { name: "Entrar com Google" }),
  ).toBeVisible();
  await expect(page.locator(".prime-app,.prime-integration")).toHaveCount(0);
});

test("entrada abre gestão quando o perfil não possui Dashboard", async ({ page }) => {
  const p = await persona(page, ["gabinete.equipe.read"], ["office.team"]);
  await p.login("/entrar");
  await page.getByRole("button", { name: "Entrar no Gabinete" }).click();
  await expect(page).toHaveURL(/\/gestao-acessos$/);
  await expect(page.getByText("Assessor de teste", { exact: true })).toBeVisible();
});

for (const failedCall of ["getMandatoAccess", "mandatoTeam"] as const) {
  test(`entrada identifica falha interna em ${failedCall} sem sugerir ativação`, async ({ page }) => {
    const p = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"], false,
      (name, data) => name === failedCall && (name !== "mandatoTeam" || data.action === "getNavigationContext")
        ? { error: { status: "INTERNAL", message: "internal [0]" } } : undefined);
    await p.login("/entrar");
    await expect(page.getByText("Verificação de acesso temporariamente indisponível")).toBeVisible();
    await page.getByText("Detalhes para suporte").click();
    await expect(page.getByText(new RegExp(`Consulta: .*\\(${failedCall}\\)`))).toBeVisible();
    await expect(page.getByText("Ir para Ativação")).toHaveCount(0);
  });
}
test("agenda de eventos restaura a sessão sem alterar eventos",async({page})=>{
  const p=await persona(page,["politica.eventos.read"],["political.events"]);
  await p.login("/agenda-eventos");
  await expect(page.getByRole("heading",{name:"Agenda de Eventos do Mandato",exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading",{name:"Agenda de Eventos do Mandato",exact:true})).toBeVisible();
  expect(p.calls.some(c=>c.data.action==="saveEvent")).toBe(false);
  await expect.poll(()=>p.calls.some(c=>c.data.action==="listEvents")).toBe(true);
});

test("URL direta não concede acesso a equipe", async ({ page }) => {
  const p = await persona(
    page,
    ["politica.eventos.read"],
    ["political.events"],
  );
  await p.login("/gestao-acessos");
  await expect(
    page.getByText("Acesso indisponível", {
      exact: true,
    }),
  ).toBeVisible();
  expect(p.calls.some((c) => c.data.action === "listMembers")).toBe(false);
});
test("cadastro de evento não grava eventos",async({page})=>{
  const p=await persona(page,["politica.eventos.read", "politica.eventos.write"],["political.events"]);
  await p.login("/cadastro-evento");
  await expect(page.getByRole("heading",{name:"Cadastro de Evento",exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading",{name:"Cadastro de Evento",exact:true})).toBeVisible();
  expect(p.calls.some(c=>c.data.action==="saveEvent")).toBe(false);
});

test("minuta é salva na tela original sem protocolo oficial", async ({
  page,
}) => {
  const p = await persona(
    page,
    ["legislativo.proposicoes.read", "legislativo.minutas.write"],
    ["legislative.drafts"],
  );
  await p.login("/cadastro-proposicao");
  await page.getByRole("button",{name:"Nova minuta",exact:true}).last().click();
  await page.getByLabel("Título",{exact:true}).fill("Minuta de teste");
  await page.getByLabel("Texto da minuta",{exact:true}).fill("Texto de trabalho");
  await page
    .getByRole("button", { name: "Salvar minuta", exact: true })
    .click();
  await expect
    .poll(() => p.calls.some((c) => c.data.action === "saveDraft"))
    .toBe(true);
  expect(
    p.calls.find((c) => c.data.action === "saveDraft")?.data,
  ).toMatchObject({
    expectedRevision: 0,
    status: "draft",
  });
});
test("liderança usa cadastro original e não cria usuário Auth", async ({
  page,
}) => {
  const p = await persona(
    page,
    ["politica.liderancas.write"],
    ["political.leaders"],
  );
  await p.login("/cadastro-lideranca");
  await page.getByLabel("Nome completo").fill("Nova liderança");
  await page.getByLabel("UF",{exact:true}).selectOption("SP");
  await page.getByLabel("Código IBGE (7 dígitos)").fill("3509502");
  await page.getByLabel("Município declarado").fill("Campinas");
  await page.getByRole("button",{name:"Revisar dados"}).click();
  expect(p.calls.some(c=>c.data.action==="createLeader")).toBe(false);
  await page.getByRole("button",{name:"Confirmar cadastro"}).click();
  await expect
    .poll(() => p.calls.some((c) => c.data.action === "createLeader"))
    .toBe(true);
});
test("recepção não grava atendimentos",async({page})=>{
  const p=await persona(page,["politica.recepcao.read", "politica.atendimentos.create"],["political.reception"]);
  await p.login("/modo-recepcao");
  await expect(page.getByRole("heading",{name:"Fila de atendimento",exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading",{name:"Fila de atendimento",exact:true})).toBeVisible();
  expect(p.calls.some(c=>c.data.action==="createAttendance")).toBe(false);
  await expect.poll(()=>p.calls.some(c=>c.data.action==="listAttendance")).toBe(true);
});

test("portaria não registra presenças",async({page})=>{
  const p=await persona(page,["politica.eventos.read", "politica.eventos.write"],["political.eventCheckIn"]);
  await p.login("/portaria-checkin");
  await expect(page.getByRole("heading",{name:"Portaria & Check-in",exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading",{name:"Portaria & Check-in",exact:true})).toBeVisible();
  expect(p.calls.some(c=>c.data.action==="checkIn")).toBe(false);
  await expect.poll(()=>p.calls.some(c=>c.data.action==="listEvents")).toBe(true);
});

test("inscrição pública não recebe dados pessoais",async({page})=>{
  const p=await persona(page,[],[]);
  await p.login("/inscricao-publica?convite=synthetic");
  await expect(page.getByText(/Convite inválido/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Convite inválido/)).toBeVisible();
  expect(p.calls.some(c=>c.data.action==="register")).toBe(false);
  expect(p.calls.some(c=>c.name==="mandatoEvents")).toBe(false);
});

test("equipe original exibe apenas membros retornados e respeita grants", async ({
  page,
}) => {
  const p = await persona(page, ["gabinete.equipe.read"], ["office.team"]);
  await p.login("/gestao-acessos");
  await expect(
    page.getByText("Assessor de teste", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Convidar membro", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Suspender", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("Dep. Elena Vance", { exact: true })).toHaveCount(
    0,
  );
});

test("dashboard original preserva indisponibilidade de evidência financeira", async ({
  page,
}) => {
  const p = await persona(
    page,
    ["orcamento.emendas.read"],
    ["budget.dashboard"],
    false,
    (name, data) => name === "manageAmendments" && data.action === "savedDashboard" ? { result: {
      rows: [], page: 1, total: 12, hasMore: false, cacheStatus: "partial", generatedAt: null, partial: true, stale: false, sources: [],
      executiveSummary: { amendments: 12, scopeComplete: false,
        metrics: [{ key: "committed", amount: null, knownAmount: 38655400.81, coverage: "partial", contributions: [] },
          { key: "paid", amount: null, knownAmount: 13939671, coverage: "partial", contributions: [] }],
        bands: { counts: { conflict: 0, paid: 0, committed_unpaid: 0, budget_uncommitted: 0, unconfirmed: 12 }, assignments: [] },
        ministries: { organs: [] }, municipalTerritory: { municipalities: [] },
        extensions: { ministerialAxes: { options: [] }, budgetStageProgress: { stages: [] }, temporalExecution: { series: [] }, attentionIndications: { eligible: 0, items: [] } } },
    } } : undefined,
  );
  await p.login("/dashboard");
  await expect(
    page.getByText("Posição indisponível", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("A coleta retornou cobertura parcial.")).toHaveCount(0);
  const indicators = page.getByRole("region", { name: "Indicadores orçamentários" });
  await expect(indicators.getByText("R$ 38.655.400,81")).toBeVisible();
  await expect(indicators.getByText("R$ 13.939.671,00")).toBeVisible();
  await expect(indicators.getByText("12 emendas no retrato", { exact: false })).toHaveCount(0);
  await expect(indicators.getByText("Subtotal confirmado", { exact: false })).toHaveCount(0);
  await page.getByText("Limites da Consulta & Regras de Interpretação").click();
  await expect(page.getByRole("region", { name: "Limites da consulta e interpretação" })).toContainText("subtotais confirmados");
  expect(
    p.calls.find(
      (c) => c.name === "manageAmendments" && c.data.action === "savedDashboard",
    )?.data.tenantId,
  ).toBe("demo-office");
});

test("dashboard identifica chamada e referência quando o serviço de Emendas falha", async ({ page }) => {
  const p = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"], false, (name, data) =>
    name === "manageAmendments" && data.action === "context" ? { error: { status: "INTERNAL", message: "internal [0]" } } : undefined);
  await p.login("/dashboard");
  const alert = page.locator("p[role=alert]");
  await expect(alert).toContainText("Falha ao consultar histórico autorizado.");
  await expect(alert).toContainText("Código: internal.");
  await expect(alert).toContainText(/Referência: [0-9a-f-]{36}/);
  expect(p.calls.some(call => call.name === "manageAmendments" && call.data.action === "unifiedSearch")).toBe(false);
});

test("consulta usa o retrato autorizado, filtros e dossiê sem linhas demonstrativas", async ({ page }) => {
  const p = await persona(page, ["orcamento.emendas.read"], ["budget.amendments"], false, (name, data) => {
    if (name !== "manageAmendments" || data.action !== "searchSummaries") return undefined;
    return summaryFixture([{ amendment: "202641200018", paymentStatus: "Pagamento registrado", paid: 100,
        committed: 150, essential: { year: 2026, rp: "RP6", beneficiaries: ["Hospital de teste"], totalPaid: 100 },
        rows: [{ id: "fonte-1", source: "transparencia", beneficiary: "Hospital de teste", status: "Pago", date: "2026-12-01", amount: 100, detail: "Pagamento publicado", municipality: "Campinas", uf: "SP" }],
        financial: { metrics: { budget: { amount: 200, coverage: "confirmed" }, indications: { amount: 180, coverage: "confirmed" }, committed: { amount: 150, coverage: "confirmed" }, paid: { amount: 100, coverage: "confirmed" } } },
        conflicts: [], programIdentities: [{ key: "p", code: "123", name: "Saúde" }] }], data);
  });
  await p.login("/consulta-emendas");
  await expect(page.locator("[data-amendment-card] > summary").filter({hasText:"202641200018"})).toBeVisible();
  await expect(page.getByRole("button", { name: "Atualizar fontes" })).toHaveCount(0);
  await page.getByRole("textbox",{name:"Buscar emendas"}).fill("sem resultado");
  await expect(page.getByText("Nenhuma emenda corresponde ao filtro carregado.")).toBeVisible();
  await page.getByRole("textbox",{name:"Buscar emendas"}).fill("Hospital");
  await page.locator("[data-amendment-card] > summary").filter({hasText:"202641200018"}).click();
  await page.getByRole("link", { name: "Abrir dossiê" }).click();
  await expect(page).toHaveURL(/detalhe-emenda\?codigo=202641200018/);
  expect(p.calls.some(call => call.name === "manageAmendments" && call.data.action === "searchSummaries" && call.data.tenantId === "demo-office")).toBe(true);
});

test("atualização das fontes exige gestão de integrações", async ({ page }) => {
  let syncStarted = false;
  let releaseSync: () => void = () => {};
  const syncGate = new Promise<void>(resolve => { releaseSync = resolve; });
  const p = await persona(page, ["orcamento.emendas.read", "gabinete.integracoes.manage"], ["budget.amendments"], false,
    async (name, data) => {
      if (name !== "manageAmendments") return undefined;
      if (data.action === "sync") { syncStarted = true; await syncGate; syncStarted = false; return { result: {} }; }
      if (data.action === "refreshProgress") return { result: { refreshing: syncStarted,
        progress: syncStarted ? { status: "running", year: 2026, source: "transparencia", statusLabel: "Consultando fontes", completed: 3, total: 12, updatedAt: "2026-12-15T10:00:00.000Z" } : null } };
      return undefined;
    });
  await p.login("/consulta-emendas");
  await page.getByRole("button", { name: "Atualizar fontes" }).click();
  await expect.poll(() => p.calls.some(call => call.name === "manageAmendments" && call.data.action === "sync" && call.data.year === 2026)).toBe(true);
  await expect(page.getByRole("progressbar", { name: "Progresso da atualização do retrato" })).toHaveAttribute("value", "3");
  await expect(page.getByText("3 de 12 etapas",{exact:true})).toBeVisible();
  await expect(page.getByRole("button", { name: "Atualizar fontes" })).toBeDisabled();
  releaseSync();
  await expect(page.getByRole("button", { name: "Atualizar fontes" })).toBeEnabled();
});

test("consulta coletiva mostra o recorte sem registros", async ({ page }) => {
  const p = await persona(page, ["orcamento.emendas.read"], ["budget.amendments"]);
  await p.login("/consulta-emendas");
  await page.getByRole("combobox", { name: "RP" }).selectOption("RP7");
  await expect(page.getByText("Nenhuma emenda corresponde ao filtro carregado.")).toBeVisible();
  expect(p.calls.some(call => call.name === "manageAmendments" && call.data.action === "collectiveSnapshot" && call.data.filter.year === 2026)).toBe(true);
});

test("Kanban original move apenas etapa interna com revisão", async ({
  page,
}) => {
  const p = await persona(
    page,
    ["orcamento.emendas.read", "orcamento.registros.write"],
    ["budget.tracking"],
  );
  await p.login("/acompanhamento-kanban");
  await expect(page.getByRole("link",{name:"202641200018",exact:true})).toBeVisible();
  await page.getByRole("button", { name: "Avançar →", exact: true }).click();
  await expect
    .poll(() => p.calls.some((c) => c.data.action === "moveTrackedAmendment"))
    .toBe(true);
  expect(
    p.calls.find((c) => c.data.action === "moveTrackedAmendment")?.data,
  ).toMatchObject({
    stage: "reviewing",
    expectedRevision: 1,
    tenantId: "demo-office",
  });
  await expect(
    page.getByRole("button", { name: "← Recuar", exact: true }),
  ).toBeEnabled();
});
test("alerta é lido sem declarar resolução financeira", async ({page})=>{
 let read=false;
 const p=await persona(page,["orcamento.emendas.read","orcamento.alertas.mark_read"],["budget.executionAlerts"],false,(name,data)=>{
   if(name!=="mandatoAlertCenter")return;
   if(data.action==="summary")return {result:{version:1,unread:read?0:1}};
   if(data.action==="read"){read=true;return {result:{version:1,read:true}};}
   return {result:{version:1,events:data.origin==="amendments"?[{id:"a".repeat(64),title:"Alerta salvo",createdAt:"2026-12-16T12:00:00Z",read}]:[],nextCursor:null}};
 });
 await p.login("/alertas-execucao");
 await page.getByRole("button",{name:"Marcar como lido",exact:true}).click();
 await expect(page.getByText("Lido",{exact:true})).toBeVisible();
 expect(p.calls.some(call=>call.name==="mandatoAlertCenter"&&call.data.action==="read")).toBe(true);
 await expect(page.getByText("Tratado",{exact:true})).toHaveCount(0);
});

test("nota na tela original usa identificador idempotente próprio", async ({
  page,
}) => {
  const p = await persona(
    page,
    ["orcamento.emendas.read", "orcamento.registros.write"],
    ["budget.tracking"],
  );
  await p.login("/acompanhamento-kanban");
  await page.getByRole("button",{name:"Abrir cartão 202641200018"}).click();
  await page.getByRole("dialog").locator("textarea").fill("Nota interna de teste");
  await page
    .getByRole("button", { name: "Adicionar anotação", exact: true })
    .click();
  await expect
    .poll(() => p.calls.some((c) => c.data.action === "addTrackedNote"))
    .toBe(true);
  expect(
    p.calls.find((c) => c.data.action === "addTrackedNote")?.data.noteId,
  ).toMatch(/^[a-f0-9-]{36}$/);
});
test("ativação original inspeciona convite antes de liberar Google", async ({
  page,
}) => {
  const p = await persona(page, [], []);
  await page.goto(
    "/ativar-mandato#convite=" +
      "A".repeat(43) +
      "&email=persona%40example.invalid",
  );
  await expect(
    page.getByRole("button", {
      name: "Entrar com Google",
      exact: true,
    }),
  ).toBeEnabled();
  expect(p.calls.find((c) => c.data.action === "inspect")?.data.recipient).toBe(
    "persona@example.invalid",
  );
  expect(p.calls.some((c) => c.data.action === "accept")).toBe(false);
});

test("superadmin original consulta somente a projeção administrativa", async ({
  page,
}) => {
  const p = await platformPersona(page);
  await p.login("/superadmin-console");
  await page.getByRole("button",{name:"Suporte",exact:true}).click();
  await expect
    .poll(() =>
      p.calls.some(
        (c) => c.name === "mandatoPlatform" && c.data.action === "listTenants",
      ),
    )
    .toBe(true);
  await expect(
    page.getByRole("heading",{name:"Gabinetes na Plataforma (mandatoPlatform)"}),
  ).toBeVisible();
  await expect(
    page.getByText("mp.leg.br/onboarding/tok_8f42a9", { exact: true }),
  ).toHaveCount(0);
});
test("território integrado apresenta o mapa sem votos demonstrativos", async ({
  page,
}) => {
  const p = await persona(
    page,
    ["politica.territorio.read"],
    ["political.territory"],
  );
  await p.login("/mapa-territorial");
  await expect(page.getByRole("heading", { name: "Mapa territorial" })).toBeVisible();
  await expect.poll(() => p.calls.some(call => call.name === "mandatePublicData" && call.data.action === "politicians")).toBe(true);
  await expect(page.getByText("212.480", { exact: true })).toHaveCount(0);
});
test("pagamentos sem transporte não executam operação bancária", async ({
  page,
}) => {
  const p = await persona(
    page,
    ["orcamento.financeiro.read", "orcamento.financeiro.write"],
    [],
  );
  await p.login("/pagamentos");
  await expect(
    page.getByText("Acesso indisponível", {
      exact: true,
    }),
  ).toBeVisible();
  expect(p.calls.some((c) => /bb|payment|finance/i.test(c.name))).toBe(false);
});

test("módulo financeiro não aparece nem abre sem permissão", async ({ page }) => {
  const p = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"]);
  await p.login("/dashboard");

  await expect(page.getByRole("link", { name: "Financeiro do Gabinete" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Pagamentos & Remessas" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Reembolsos & Notas" })).toHaveCount(0);

  for (const route of ["/financeiro", "/pagamentos", "/reembolsos"]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { name: "Acesso indisponível", exact: true })).toBeVisible();
  }
  expect(p.calls.some((c) => /bb|payment|finance/i.test(c.name))).toBe(false);
});

test("captação QR não emite credenciais ao abrir ou recarregar o cartão", async ({ page }) => {
  const p = await persona(page, ["politica.liderancas.read", "politica.liderancas.write"], ["political.leaders"], false, (name, data) => {
    if (name !== "mandatoIntake") return;
    if (data.action === "listLinks") return { result: { version: 1, items: [], nextAfterLinkId: null } };
    if (data.action === "listCaptures") return { result: { version: 1, items: [], nextAfterId: null } };
  });
  await p.login("/cartao-qr-assessor");
  for (const attempt of [1, 2]) {
    if (attempt === 2) await page.reload();
    await expect(page.getByRole("heading", { name: "Cartão Privado do Assessor & Capturas" })).toBeVisible();
    await expect.poll(() => p.calls.filter(c => c.data.action === "listLinks").length).toBe(attempt);
  }
  expect(p.calls.filter(c => c.name === "mandatoIntake" && !["listLinks", "listCaptures"].includes(String(c.data.action)))).toEqual([]);
});

test("captação QR sem permissão não consulta capturas nem links", async ({ page }) => {
  const p = await persona(page, ["politica.eventos.read"], ["political.events"]);
  await p.login("/cartao-qr-assessor");
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  expect(p.calls.filter(c => c.name === "mandatoIntake")).toEqual([]);
});

test("comunicação pendente não prepara nem envia mensagens",async({page})=>{
  const p=await persona(page,["politica.eventos.read", "politica.segmentos.read", "politica.comunicacao.send"],["political.communications"]);
  await p.login("/comunicacao-segmentada");
  await expect(page.getByRole("heading",{name:"Tela em integração"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading",{name:"Tela em integração"})).toBeVisible();
  expect(p.calls.filter(c=>!["getMandatoAccess","mandatoTeam","mandatoSelf","manageAmendments","mandatoAlertCenter"].includes(c.name))).toEqual([]);
});
