import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

test("gestão de acessos espera sessão e navegação antes de decidir a autorização", async ({ page }) => {
  let releaseAccess!: () => void;
  let releaseNavigation!: () => void;
  const access = new Promise<void>(resolve => { releaseAccess = resolve; });
  const navigation = new Promise<void>(resolve => { releaseNavigation = resolve; });
  const fixture = await persona(page, ["gabinete.equipe.read"], ["office.team"], false, async (name, data) => {
    if (name === "getMandatoAccess") await access;
    if (name === "mandatoTeam" && data.action === "getNavigationContext") await navigation;
  });
  await fixture.login("/gestao-acessos");
  const loading = page.getByRole("status").filter({ hasText: "Carregando sessão" });
  await expect(loading).toBeVisible();
  await expect(loading.locator("[data-loading-spinner]")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Gestão de Equipe, Perfis e Convites" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toHaveCount(0);
  releaseAccess();
  await expect.poll(() => fixture.calls.some(call => call.data.action === "getNavigationContext")).toBe(true);
  await expect(loading).toBeVisible();
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toHaveCount(0);
  releaseNavigation();
  await expect(page.getByRole("heading", { name: "Gestão de Equipe, Perfis e Convites" })).toBeVisible();
});

test("recarregar no celular exibe loading centralizado até confirmar o acesso", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let pause: Promise<void> | undefined;
  const fixture = await persona(page, ["politica.territorio.read"], ["political.territory"], false, async (name, data) => {
    if (name === "mandatoTeam" && data.action === "getNavigationContext" && pause) await pause;
    if (name === "mandatePublicData") return { result: { rows: [], warnings: [], note: "Consulta territorial de teste concluída" } };
  });
  await fixture.login("/mapa-territorial");
  const heading = page.getByRole("heading", { name: "Mapa territorial", exact: true });
  await expect(heading).toBeVisible();
  await expect(page.getByText("Consulta territorial de teste concluída")).toBeVisible();
  let release!: () => void;
  pause = new Promise<void>(resolve => { release = resolve; });
  const queriesBeforeReload = fixture.calls.filter(call => call.name === "mandatePublicData").length;
  await page.reload();
  const loading = page.getByRole("status").filter({ hasText: "Carregando sessão" });
  const spinner = loading.locator("[data-loading-spinner]");
  await expect(spinner).toBeVisible();
  await expect.poll(async () => {
    const ring = await spinner.boundingBox();
    const label = await loading.locator("span").last().boundingBox();
    return Boolean(ring && label && Math.abs(ring.x + ring.width / 2 - 195) < 2 && label.y > ring.y + ring.height);
  }).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(spinner).toHaveCSS("animation-name", "none");
  await page.locator("html").evaluate(el => el.classList.add("dark"));
  await expect(loading.locator("span").last()).toBeVisible();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "getNavigationContext").length).toBe(2);
  await expect(heading).toHaveCount(0);
  expect(fixture.calls.filter(call => call.name === "mandatePublicData")).toHaveLength(queriesBeforeReload);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  release();
  await expect(heading).toBeVisible();
  await expect(loading).toHaveCount(0);
});

test("falha transitória de navegação oferece nova consulta e recupera o acesso", async ({ page }) => {
  let fail = true;
  const fixture = await persona(page, ["gabinete.equipe.read"], ["office.team"], false, (name, data) => {
    if (fail && name === "mandatoTeam" && data.action === "getNavigationContext") {
      return { error: { status: "UNAVAILABLE", message: "Falha sintética de rede." } };
    }
  });
  await fixture.login("/gestao-acessos");
  await expect(page.getByRole("heading", { name: "Não foi possível verificar seu acesso" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toHaveCount(0);
  await page.getByText("Detalhes para suporte", { exact: true }).click();
  await expect(page.getByText("Consulta: permissões de navegação.")).toContainText("unavailable");
  await expect(page.getByText("Falha sintética de rede.", { exact: true })).toHaveCount(0);
  fail = false;
  await page.getByRole("button", { name: "Tentar novamente", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Gestão de Equipe, Perfis e Convites" })).toBeVisible();
  expect(fixture.calls.filter(call => call.name === "getMandatoAccess")).toHaveLength(2);
});

test("falha de política identifica a consulta e mantém o dashboard fechado", async ({ page }) => {
  const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"], false, (name, data) => {
    if (name === "mandatoTeam" && data.action === "getNavigationContext") {
      return { error: { status: "FAILED_PRECONDITION", message: "Mensagem privada do serviço.", details: { reason: "POLICY_UNAVAILABLE" } } };
    }
  });
  await fixture.login("/dashboard");
  await expect(page.getByRole("heading", { name: "Não foi possível verificar seu acesso" })).toBeVisible();
  await page.getByText("Detalhes para suporte", { exact: true }).click();
  await expect(page.getByText("Consulta: permissões de navegação.")).toContainText("POLICY_UNAVAILABLE");
  await expect(page.getByText("Mensagem privada do serviço.", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Voltar à entrada" }).click();
  await expect(page.getByRole("heading", { name: "Gerenciador de Campanha e Mandato" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar no Gabinete", exact: true })).toHaveCount(0);
});

test("revalidação mantém a tela enquanto aguarda e bloqueia ao receber revogação", async ({ page }) => {
  let outcome: "success" | "temporary" | "denied" = "success";
  let pause: Promise<void> | undefined;
  const fixture = await persona(page, ["politica.resultados.meu.read"], ["political.myResult"], false, async (name, data) => {
    if (name === "mandatoTeam" && data.action === "getNavigationContext") {
      if (pause) await pause;
      if (outcome === "temporary") return { error: { status: "UNAVAILABLE", message: "Falha transitória" } };
      if (outcome === "denied") return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado" } };
    }
    if (name === "mandatoMyResult" && data.action === "get")
      return {result: {version: 1, state: "not_linked", revision: 1}};
  });
  await fixture.login("/meu-resultado");
  const content = page.getByRole("heading", { name: "Candidatura ainda não vinculada" });
  const refresh = page.getByRole("button", { name: "Atualizar", exact: true });
  await expect(content).toBeVisible();

  let release!: () => void;
  pause = new Promise<void>(resolve => { release = resolve; });
  await refresh.click();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "getNavigationContext").length).toBe(2);
  await expect(content).toBeVisible();
  await expect(page.getByRole("heading", { name: "Verificando acesso ao gabinete…" })).toHaveCount(0);
  release();
  pause = undefined;
  await expect(refresh).toBeEnabled();
  expect(fixture.calls.filter(call => call.name === "mandatoMyResult" && call.data.action === "get")).toHaveLength(1);

  outcome = "temporary";
  await refresh.click();
  await expect(page.getByText("Não foi possível atualizar seu acesso. Tente novamente.")).toBeVisible();
  await expect(content).toBeVisible();
  await expect(refresh).toBeEnabled();

  outcome = "denied";
  await refresh.click();
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  await expect(content).toHaveCount(0);
});

test("restauração orçamentária sobrepõe C01 e C02 sem consultar o gabinete antes da confirmação", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"], false, async name => {
    if (name === "getMandatoAccess") await pending;
  });
  await fixture.login("/dashboard");
  try {
    await expect.poll(() => fixture.calls.filter(c => c.data.action === "getNavigationContext")).toHaveLength(1);
    expect(fixture.calls.filter(c => c.name === "getMandatoAccess")).toHaveLength(1);
    expect(fixture.calls.some(c => c.name === "manageAmendments")).toBe(false);
    await expect(page.getByText("Carregando sessão e permissões…")).toBeVisible();
  } finally { release(); }
  await expect.poll(() => fixture.calls.filter(c => c.data.action === "savedDashboard")).toHaveLength(1);
  expect(fixture.calls.filter(c => c.data.action === "getNavigationContext")).toHaveLength(1);
});

test("falha antecipada da navegação bloqueia a leitura de emendas", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.amendments"], false, async (name, data) => {
    if (name === "getMandatoAccess") await pending;
    if (data.action === "getNavigationContext") {
      return { error: { status: "PERMISSION_DENIED", message: "Acesso revogado" } };
    }
  });
  await fixture.login("/consulta-emendas");
  try {
    await expect.poll(() => fixture.calls.some(c => c.data.action === "getNavigationContext")).toBe(true);
  } finally { release(); }
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  expect(fixture.calls.some(c => c.name === "manageAmendments")).toBe(false);
});
