import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const site = "http://127.0.0.1:5191";
const evidence = resolve(process.cwd(), "../.local");
const localOrigins = new Set([site, "http://127.0.0.1:9187", "http://127.0.0.1:8287", "http://127.0.0.1:5087"]);
test.skip(process.env.PRIME_E2E_BASE_URL !== site, "Requer a prévia com Firebase emulado.");

test("AP02 abre o recibo após dupla entrega e resposta perdida", async ({ page }) => {
  const accounts = JSON.parse(readFileSync(resolve(evidence, "ap01-acessos-ficticios.json"), "utf8"));
  const account = accounts.users.find((user: { email: string }) => user.email === "operador.ap02@example.invalid");
  expect(account).toBeDefined();
  await page.route("**/*", route => localOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  await page.goto("/cadastro-lideranca");
  await page.getByRole("link", { name: "Voltar à entrada" }).click();
  await page.locator("input[type=email]").fill(account.email);
  await page.locator("input[type=password]").fill(account.password);
  await page.locator("form button[type=submit]").click();
  const nameField = page.getByLabel("Nome completo");
  await expect(nameField).toBeVisible({ timeout: 30_000 });
  const name = "Liderança fictícia AP02";
  await nameField.fill(name);
  await page.getByLabel("Cargo declarado").selectOption("councillor");
  await page.getByLabel("UF", { exact: true }).selectOption("SP");
  await page.getByLabel("Código IBGE (7 dígitos)").fill("3509502");
  await page.getByLabel("Município declarado").fill("Campinas");
  await page.getByLabel("Partido declarado").fill("AP02");
  await page.getByLabel("Telefone (opcional)").fill("(19) 0000-0000");
  await page.getByLabel("E-mail (opcional)").fill("ap02@example.invalid");

  for (const [screen, width, height] of [["desktop", 1440, 900], ["celular", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: resolve(evidence, `ap02-next-${screen}-claro.png`), fullPage: true });
    await page.getByRole("button", { name: "Alternar modo escuro" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: resolve(evidence, `ap02-next-${screen}-escuro.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "Ativar modo claro" }).click();
  }
  await page.getByRole("button", { name: "Revisar dados" }).click();
  await page.getByRole("button", { name: "Editar dados" }).click();
  await expect(nameField).toHaveValue(name);
  await expect(page.getByLabel("Município declarado")).toHaveValue("Campinas");
  await page.getByRole("button", { name: "Revisar dados" }).click();

  let resourceId = "";
  let deliveries = 0;
  await page.route("**/mandatoPolitical", async route => {
    if (route.request().method() !== "POST" || route.request().postDataJSON().data.action !== "createLeader") {
      return route.fallback();
    }
    deliveries++;
    const results = await Promise.all([route.fetch(), route.fetch()]);
    expect(results.every(result => result.ok())).toBe(true);
    const [first, second] = await Promise.all(results.map(result => result.json()));
    expect(first.result).toEqual(second.result);
    resourceId = first.result.resourceId;
    await route.fulfill({ status: 503, json: { error: { status: "UNAVAILABLE", message: "Resposta perdida no teste." } } });
  });
  await page.getByRole("button", { name: "Confirmar cadastro" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível confirmar o resultado" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Consultar recibo" }).click();
  expect(resourceId).toMatch(/^[a-f0-9]{64}$/);
  await expect(page).toHaveURL(`${site}/liderancas/${resourceId}`, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cadastro confirmado" })).toBeVisible();
  await expect(page.getByText("Campinas / SP")).toBeVisible();
  await expect(page.getByText("ap02@example.invalid")).toHaveCount(0);
  expect(deliveries).toBe(1);
});
