import { test, expect } from "@playwright/test";
import { persona } from "./support/persona";

test("catálogo agrupa ações de Estratégias por página", async ({ page }) => {
  const strategy = [
    { id: "politica.estrategias.read", label: "Consultar estratégias e métricas sociais" },
    { id: "politica.estrategias.write", label: "Gerenciar estratégias e conversas" },
    { id: "politica.estrategias.analyze", label: "Consultar IA de estratégias" },
  ].map(item => ({ ...item, areaId: "legislative", delegable: true }));
  const p = await persona(page, ["gabinete.perfis.read", "gabinete.perfis.create"], ["office.team"], false, (name, data) => {
    if (name !== "mandatoTeam") return;
    if (data.action === "listProfiles") return { result: { policyRevision: 1, items: [], nextCursor: null } };
    if (data.action === "listPermissionCatalog") return { result: { policyRevision: 1, items: [
      { id: "legislativo.minutas.write", label: "Gerenciar minutas", areaId: "legislative", delegable: true },
      { id: "legislativo.monitores.manage", label: "Gerenciar monitores", areaId: "legislative", delegable: true },
      { id: "legislativo.proposicoes.read", label: "Consultar produção legislativa", areaId: "legislative", delegable: true },
      ...strategy,
    ], nextCursor: null } };
  });
  await p.login("/gestao-acessos");
  await page.getByRole("button", { name: /Perfis \(/ }).click();
  await page.getByRole("button", { name: "Novo Perfil Customizado" }).click();
  const dialog = page.getByRole("dialog", { name: "Novo Perfil RBAC" });
  await dialog.getByText("Atuação Política", { exact: true }).click();
  const group = dialog.locator("details").filter({ has: page.locator("summary", { hasText: "Estratégias" }) }).last();
  await expect(group.locator("summary").first()).toContainText("0/3");
  await group.locator("summary").first().click();
  for (const action of strategy) await expect(group.getByLabel(action.label)).toBeVisible();
});

test("perfis exibem permissões por página e arquivamento conforme o tipo", async ({ page }) => {
  const profiles = [
    { id: "gestor_gabinete", name: "Gestor", kind: "system", status: "active", revision: 1 },
    { id: "assessor", name: "Assessor", kind: "system", status: "active", revision: 1 },
    { id: "custom", name: "Personalizado", kind: "custom", status: "active", revision: 1 },
  ];
  const p = await persona(page, ["gabinete.perfis.read", "gabinete.perfis.archive"], ["office.team"], false, (name, data) => {
    if (name !== "mandatoTeam") return;
    if (data.action === "listProfiles") return { result: { policyRevision: 1, items: profiles, nextCursor: null } };
    if (data.action === "listPermissionCatalog") return { result: { policyRevision: 1, items: [
      { id: "gabinete.equipe.read", label: "Consultar equipe", areaId: "gabinete", delegable: true },
      { id: "legislativo.proposicoes.read", label: "Consultar proposições", areaId: "legislativo", delegable: true },
    ], nextCursor: null } };
    if (data.action === "getProfile") return { result: { profile: { ...profiles.find(item => item.id === data.profileId), permissionIds: ["gabinete.equipe.read", "legislativo.proposicoes.read"] } } };
    if (data.action === "archiveProfile") return { result: { status: "completed", revision: 2, policyRevision: 2 } };
  });
  await p.login("/gestao-acessos");
  await page.getByRole("button", { name: /Perfis \(/ }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  const cards = page.locator("div").filter({ has: page.getByText("Assessor", { exact: true }) }).filter({ has: page.getByRole("button", { name: "Ver permissões" }) });
  await cards.last().getByRole("button", { name: "Ver permissões" }).click();
  const dialog = page.getByRole("dialog", { name: "Permissões de Assessor" });
  await dialog.getByText("Gestão do Gabinete", { exact: true }).click();
  await dialog.getByText("Equipe", { exact: true }).click();
  await expect(dialog.getByText("Consultar equipe")).toBeVisible();
  await dialog.getByRole("button", { name: /fechar/i }).click();
  await cards.last().getByRole("button", { name: "Arquivar" }).click();
  await page.getByRole("dialog", { name: "Arquivar perfil" }).getByRole("button", { name: "Arquivar perfil" }).click();
  await expect.poll(() => p.calls.some(call => call.data.action === "archiveProfile" && call.data.profileId === "assessor")).toBe(true);
  await expect(page.getByRole("button", { name: "Arquivar" }).first()).toBeDisabled();
  const themeButton = page.getByRole("button", { name: /modo escuro|tema escuro|alternar tema/i }).first();
  if (await themeButton.count()) {
    await themeButton.click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByText("Perfis do Gabinete")).toBeVisible();
  }
});

test("administrador vê edição para perfis de sistema e customizados", async ({ page }) => {
  const profiles = [
    { id: "gestor_gabinete", name: "Gestor", kind: "system", status: "active", revision: 1 },
    { id: "assessor", name: "Assessor", kind: "system", status: "active", revision: 1 },
    { id: "custom", name: "Personalizado", kind: "custom", status: "active", revision: 1 },
  ];
  const p = await persona(page, ["gabinete.perfis.read", "gabinete.perfis.update"], ["office.team"], false, (name, data) => {
    if (name !== "mandatoTeam") return;
    if (data.action === "listProfiles") return { result: { policyRevision: 1, items: profiles, nextCursor: null } };
    if (data.action === "listPermissionCatalog") return { result: { policyRevision: 1, items: [], nextCursor: null } };
    if (data.action === "getProfile") return { result: { profile: { ...profiles.find(item => item.id === data.profileId), permissionIds: [] } } };
  });
  await p.login("/gestao-acessos");
  await page.getByRole("button", { name: /Perfis \(/ }).click();
  await expect(page.getByRole("button", { name: "Editar" })).toHaveCount(3);
});

test("seleção em massa inclui apenas permissões disponíveis e permite desmarcar", async ({ page }) => {
  const p = await persona(page, ["gabinete.perfis.read", "gabinete.perfis.create"], ["office.team"], false, (name, data) => {
    if (name !== "mandatoTeam") return;
    if (data.action === "listProfiles") return { result: { policyRevision: 1, items: [], nextCursor: null } };
    if (data.action === "listPermissionCatalog") return { result: { policyRevision: 1, items: [
      { id: "politica.resultados.meu.read", label: "Consultar Meu Resultado", areaId: "politica", delegable: true },
      { id: "politica.instagram.read", label: "Consultar métricas do Instagram", areaId: "politica", delegable: true },
      { id: "politica.territorio.read", label: "Consultar território", areaId: "politica", delegable: false },
    ], nextCursor: null } };
  });
  await p.login("/gestao-acessos");
  await page.getByRole("button", { name: /Perfis \(/ }).click();
  await page.getByRole("button", { name: "Novo Perfil Customizado" }).click();
  const dialog = page.getByRole("dialog", { name: "Novo Perfil RBAC" });
  await dialog.getByRole("button", { name: "Selecionar todas as permissões" }).click();
  await dialog.getByText("Atuação Política", { exact: true }).click();
  await dialog.getByText("Meu Resultado", { exact: true }).click();
  await expect(dialog.getByLabel("Consultar Meu Resultado")).toBeChecked();
  await expect(dialog.getByLabel("Consultar métricas do Instagram")).toBeChecked();
  await dialog.getByText("Mapa territorial", { exact: true }).click();
  await expect(dialog.getByLabel("Consultar território")).toBeDisabled();
  await expect(dialog.getByLabel("Consultar território")).not.toBeChecked();
  await dialog.getByRole("checkbox", { name: "Selecionar permissões de Atuação Política · Meu Resultado" }).uncheck();
  await expect(dialog.getByLabel("Consultar Meu Resultado")).not.toBeChecked();
  await expect(dialog.getByLabel("Consultar métricas do Instagram")).not.toBeChecked();
  await dialog.getByRole("checkbox", { name: "Selecionar permissões de Atuação Política", exact: true }).check();
  await expect(dialog.getByLabel("Consultar Meu Resultado")).toBeChecked();
  await expect(dialog.getByLabel("Consultar métricas do Instagram")).toBeChecked();
  await expect(dialog.getByLabel("Consultar território")).not.toBeChecked();
  await dialog.getByRole("button", { name: "Desmarcar todas as permissões" }).click();
  await expect(dialog.getByLabel("Consultar Meu Resultado")).not.toBeChecked();
  await expect(dialog.getByLabel("Consultar métricas do Instagram")).not.toBeChecked();
});

test("equipe reutiliza a lista ao voltar e retira os dados após revogação", async ({ page }) => {
  let revoke!: () => void;
  const pending = new Promise<void>(resolve => { revoke = resolve; });
  let memberReads = 0;
  const p = await persona(page, ["gabinete.equipe.read", "gabinete.perfis.read", "gabinete.perfis.assign"],
    ["office.team", "office.self"], false, async (name, data) => {
      if (name !== "mandatoTeam" || data.action !== "listMembers") return;
      memberReads++;
      if (memberReads > 1) {
        await pending;
        return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado" } };
      }
    });
  await p.login("/gestao-acessos");
  const member = page.getByText("Assessor de teste", { exact: true });
  await expect(member).toBeVisible();
  expect(p.calls.some(c => ["listPermissionCatalog", "listAssignableProfiles"].includes(c.data.action))).toBe(false);
  await page.locator('a[href="/meu-perfil"]:visible').first().click();
  await expect(page).toHaveURL(/\/meu-perfil$/);
  await page.goBack();
  await expect.poll(() => memberReads).toBe(2);
  await expect(member).toBeVisible();
  revoke();
  await expect(member).toHaveCount(0);
});

test("menu antecipa equipe e perfis e o modal reutiliza o catálogo autorizado", async ({ page }) => {
  const profile = { id: "perfil-teste", name: "Perfil sintético", kind: "custom", status: "active", revision: 1 };
  const p = await persona(page, ["orcamento.emendas.read", "gabinete.equipe.read", "gabinete.perfis.read", "gabinete.perfis.assign"],
    ["budget.dashboard", "office.team"], false, (name, data) => {
      if (name !== "mandatoTeam") return;
      if (data.action === "listProfiles" || data.action === "listAssignableProfiles")
        return { result: { items: [profile], policyRevision: 1, nextCursor: null } };
      if (data.action === "getProfile") return { result: { profile: { ...profile, permissionIds: ["gabinete.equipe.read"] } } };
      if (data.action === "listPermissionCatalog") return { result: { policyRevision: 1, items: [
        { id: "gabinete.equipe.read", label: "Consultar equipe", areaId: "gabinete", delegable: true },
      ], nextCursor: null } };
    });
  await p.login("/dashboard");
  await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
  const target = page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Gestão do Gabinete", exact: true });
  const count = (action: string) => p.calls.filter(call => call.name === "mandatoTeam" && call.data.action === action).length;
  await target.hover();
  await expect.poll(() => count("listMembers")).toBe(1);
  await expect.poll(() => count("listProfiles")).toBe(1);
  expect(count("listAssignableProfiles")).toBe(0);
  expect(count("listPermissionCatalog")).toBe(0);
  await page.waitForTimeout(100);
  await target.click();
  await expect(page.getByText("Assessor de teste", { exact: true })).toBeVisible();
  expect(count("listMembers")).toBe(1);
  expect(count("listProfiles")).toBe(1);

  const assign = page.getByRole("button", { name: "Alterar Perfis" }).first();
  await assign.hover();
  await expect.poll(() => count("listAssignableProfiles")).toBe(1);
  await assign.click();
  const assignDialog = page.getByRole("dialog");
  await expect(assignDialog.getByText("Perfil sintético", { exact: false }).first()).toBeVisible();
  expect(count("listAssignableProfiles")).toBe(1);
  await assignDialog.getByRole("button", { name: /fechar/i }).click();

  await page.getByRole("button", { name: /Perfis \(/ }).click();
  const permissions = page.getByRole("button", { name: "Ver permissões" }).first();
  await permissions.hover();
  await expect.poll(() => count("getProfile")).toBe(1);
  await expect.poll(() => count("listPermissionCatalog")).toBe(1);
  await permissions.click();
  const dialog = page.getByRole("dialog", { name: "Permissões de Perfil sintético" });
  await expect(dialog).toBeVisible();
  expect(count("getProfile")).toBe(1);
  expect(count("listPermissionCatalog")).toBe(1);
  expect(p.calls.some(call => call.name === "mandatoTeam" && ["assignProfiles", "createInvitation", "saveProfile"].includes(call.data.action))).toBe(false);
});

test("recusa do perfil antecipado bloqueia a leitura das permissões", async ({ page }) => {
  const profile = { id: "perfil-protegido", name: "Perfil protegido", kind: "custom", status: "active", revision: 1 };
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const p = await persona(page, ["gabinete.perfis.read"], ["office.team"], false, async (name, data) => {
    if (name !== "mandatoTeam") return;
    if (data.action === "listProfiles") return { result: { policyRevision: 1, items: [profile], nextCursor: null } };
    if (data.action === "getProfile") {
      await pending;
      return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado." } };
    }
    if (data.action === "listPermissionCatalog") return { result: { policyRevision: 1, items: [], nextCursor: null } };
  });
  await p.login("/gestao-acessos");
  await page.getByRole("button", { name: /Perfis \(/ }).click();
  const trigger = page.getByRole("button", { name: "Ver permissões" });
  await trigger.hover();
  try {
    await expect.poll(() => p.calls.filter(call => call.data.action === "getProfile")).toHaveLength(1);
    await trigger.click();
  } finally { release(); }
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Permissões de Perfil protegido" })).toHaveCount(0);
});

test("benchmark da Gestão de Acessos e seus modais", async ({ browser, baseURL }) => {
  test.skip(!process.env.BENCH_TEAM_NAVIGATION, "Medição optativa em build local de produção.");
  test.setTimeout(120_000);
  const delayMs = 400;
  const profile = { id: "perfil-medicao", name: "Perfil sintético medido", kind: "custom", status: "active", revision: 1 };
  const samples: { mode: string; teamMs: number; assignMs: number; profileMs: number }[] = [];
  for (const mode of ["cold", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1366, height: 900 } });
    try {
      await page.addInitScript(saveData => {
        Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData, effectiveType: "4g" } });
      }, mode === "cold");
      const p = await persona(page, ["orcamento.emendas.read", "gabinete.equipe.read", "gabinete.perfis.read", "gabinete.perfis.assign"],
        ["budget.dashboard", "office.team"], false, async (name, data) => {
          if (name !== "mandatoTeam") return;
          if (["listMembers", "listProfiles", "listAssignableProfiles", "getProfile", "listPermissionCatalog"].includes(data.action))
            await new Promise(resolve => setTimeout(resolve, delayMs));
          if (data.action === "listMembers") return { result: { policyRevision: 1, items: [{
            uid: "staff-medicao", displayName: "Assessor sintético medido", active: true, profileIds: [profile.id], revision: 1,
          }], nextCursor: null } };
          if (data.action === "listProfiles" || data.action === "listAssignableProfiles")
            return { result: { items: [profile], policyRevision: 1, nextCursor: null } };
          if (data.action === "getProfile") return { result: { profile: { ...profile, permissionIds: ["gabinete.equipe.read"] } } };
          if (data.action === "listPermissionCatalog") return { result: { policyRevision: 1, items: [
            { id: "gabinete.equipe.read", areaId: "gabinete", label: "Consultar equipe", delegable: true },
          ], nextCursor: null } };
        });
      await p.login("/dashboard");
      await expect(page.getByRole("heading", { name: "Etapa financeira por emenda" })).toBeVisible();
      const count = (action: string) => p.calls.filter(call => call.name === "mandatoTeam" && call.data.action === action).length;
      async function measure(trigger: import("@playwright/test").Locator, visible: import("@playwright/test").Locator, actions: string[]) {
        for (const action of actions) expect(count(action)).toBe(0);
        await trigger.hover();
        await page.waitForTimeout(800);
        for (const action of actions) expect(count(action)).toBe(mode === "prefetch" ? 1 : 0);
        const start = performance.now();
        await trigger.click();
        await visible.waitFor({ state: "visible", timeout: 10_000 });
        const elapsed = Math.round(performance.now() - start);
        for (const action of actions) expect(count(action)).toBe(1);
        return elapsed;
      }
      const teamMs = await measure(
        page.getByRole("navigation", { name: "Macroáreas" }).getByRole("link", { name: "Gestão do Gabinete", exact: true }),
        page.getByText("Assessor sintético medido", { exact: true }), ["listMembers", "listProfiles"]);
      const assignMs = await measure(page.getByRole("button", { name: "Alterar Perfis" }).first(),
        page.getByRole("dialog").getByText("Perfil sintético medido", { exact: false }).first(), ["listAssignableProfiles"]);
      await page.getByRole("dialog").getByRole("button", { name: /fechar/i }).click();
      await page.getByRole("button", { name: /Perfis \(/ }).click();
      const profileMs = await measure(page.getByRole("button", { name: "Ver permissões" }).first(),
        page.getByRole("dialog", { name: "Permissões de Perfil sintético medido" }).getByText("Gestão do Gabinete", { exact: true }),
        ["getProfile", "listPermissionCatalog"]);
      samples.push({ mode, teamMs, assignMs, profileMs });
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_TEAM_NAVIGATION", JSON.stringify({ delayMs, samples }));
});
