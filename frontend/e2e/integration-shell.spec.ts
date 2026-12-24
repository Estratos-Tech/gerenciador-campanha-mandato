import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

test("produção integrada mantém a navegação autorizada", async ({ page }) => {
  const fixture = await persona(page, ["legislativo.proposicoes.read"], ["legislative.production", "budget.dashboard"]);
  await fixture.login("/producao-legislativa");

  await expect(page.getByRole("heading", { name: "Produção & tramitação legislativa" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Macroáreas" })).toBeVisible();
  await expect(page.locator("aside").getByRole("link", { name: "Produção Legislativa" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Consultar proposições" })).toBeVisible();
});

test("produção não aparece sem o destino autorizado", async ({ page }) => {
  const fixture = await persona(page, [], ["budget.dashboard"]);
  await fixture.login("/producao-legislativa");

  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tela em integração" })).toHaveCount(0);
});
