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
  await expect(page.getByRole("status")).toContainText("Carregando sessão");
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toHaveCount(0);
  releaseAccess();
  await expect.poll(() => fixture.calls.some(call => call.data.action === "getNavigationContext")).toBe(true);
  await expect(page.getByRole("status")).toContainText("Carregando sessão");
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toHaveCount(0);
  releaseNavigation();
  await expect(page.getByRole("heading", { name: "Gestão de Equipe, Perfis e Convites" })).toBeVisible();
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
  fail = false;
  await page.getByRole("button", { name: "Tentar novamente", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Gestão de Equipe, Perfis e Convites" })).toBeVisible();
  expect(fixture.calls.filter(call => call.name === "getMandatoAccess")).toHaveLength(2);
});
