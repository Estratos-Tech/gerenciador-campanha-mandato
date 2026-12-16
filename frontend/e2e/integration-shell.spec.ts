import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

test("tela em integração mantém a navegação autorizada", async ({ page }) => {
  const fixture = await persona(page, [], ["legislative.production", "budget.dashboard"]);
  await fixture.login("/producao-legislativa");

  await expect(page.getByRole("heading", { name: "Tela em integração" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Macroáreas" })).toBeVisible();
  await expect(page.locator("aside").getByRole("link", { name: "Produção Legislativa" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir ao Dashboard" })).toBeVisible();
});

test("tela em integração não aparece sem o destino autorizado", async ({ page }) => {
  const fixture = await persona(page, [], ["budget.dashboard"]);
  await fixture.login("/producao-legislativa");

  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tela em integração" })).toHaveCount(0);
});
