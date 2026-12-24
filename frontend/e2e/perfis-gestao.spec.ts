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
