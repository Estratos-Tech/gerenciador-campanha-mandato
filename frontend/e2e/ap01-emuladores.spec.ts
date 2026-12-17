import { expect as playwrightExpect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const origin = "http://127.0.0.1:5191";
const localOrigins = new Set([origin, "http://127.0.0.1:9187", "http://127.0.0.1:8287", "http://127.0.0.1:5087"]);
const evidence = resolve(process.cwd(), "../.local");
const expect = playwrightExpect.configure({ timeout: 15_000 });
test.skip(process.env.PRIME_E2E_BASE_URL !== origin, "Requer a prévia AP01 com Firebase emulado.");

async function login(page: Page, userIndex = 0) {
  const fixture = JSON.parse(readFileSync(resolve(evidence, "ap01-acessos-ficticios.json"), "utf8"));
  await page.route("**/*", route => localOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  await page.goto("/diretorio-liderancas");
  await page.getByRole("link", { name: "Voltar à entrada" }).click();
  await page.locator("input[type=email]").fill(fixture.users[userIndex].email);
  await page.locator("input[type=password]").fill(fixture.users[userIndex].password);
  const authorizedNavigation = page.waitForResponse(response =>
    response.url().endsWith("/mandatoTeam") && response.request().method() === "POST" && response.ok());
  await page.locator("form button[type=submit]").click();
  const navigation = await (await authorizedNavigation).json();
  expect(navigation.result.destinationIds.includes("political.leaders")).toBe(userIndex === 0);
  await expect(page).toHaveURL(`${origin}/diretorio-liderancas`, { timeout: 20_000 });
}

test("AP01 integra Next.js e Firebase emulados com cursores, perfis e temas", async ({ page }) => {
  const requestBodies: Record<string, unknown>[] = [];
  const replies: Promise<Record<string, unknown>>[] = [];
  page.on("response", response => {
    if (!response.url().endsWith("/mandatoPolitical") || response.request().method() !== "POST") return;
    requestBodies.push(response.request().postDataJSON().data);
    if (response.ok()) replies.push(response.json());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await expect(page.getByRole("heading", { name: "Diretório de Lideranças" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(2024|2025|2026)$/ })).toHaveCount(0);
  await page.getByLabel("Partido", { exact: true }).fill("teste");
  await page.getByLabel("UF", { exact: true }).selectOption("SP");
  const firstWindow = page.waitForResponse(response =>
    response.url().endsWith("/mandatoPolitical") && response.request().method() === "POST" &&
    response.request().postDataJSON().data.partyDeclared === "TESTE");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  const firstPage = await (await firstWindow).json();
  expect(firstPage.result).toMatchObject({ items: [], scanned: 100, nextAfterId: expect.any(String) });
  await expect(page.getByText("Nenhuma correspondência nesta janela de consulta.")).toBeVisible();
  await expect(page.getByText("100 registros examinados nesta janela")).toBeVisible();
  await page.screenshot({ path: resolve(evidence, "ap01-remix-janela-vazia.png"), fullPage: true });
  await page.getByRole("button", { name: "Próxima página" }).click();
  const a = page.getByRole("link", { name: /Alex Fictício.*São Paulo/ });
  const b = page.getByRole("link", { name: /Alex Fictício.*Campinas/ });
  await expect(b).toBeVisible();
  await expect(page.getByRole("link", { name: /Alex Fictício/ })).toHaveCount(2);
  await expect(page.getByText("5500000000000")).toHaveCount(0);
  await expect(a).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(page.getByRole("button", { name: "Aplicar filtros" })).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.screenshot({ path: resolve(evidence, "ap01-remix-desktop-claro.png"), fullPage: true });
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await expect(page.getByRole("table", { name: "Lideranças nesta página" })).toBeVisible();
  await page.getByRole("button", { name: "Alternar modo escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(a).toHaveCSS("color", "rgb(9, 22, 46)");
  await expect(page.getByRole("button", { name: "Aplicar filtros" })).toHaveCSS("color", "rgb(9, 22, 46)");
  await page.screenshot({ path: resolve(evidence, "ap01-remix-desktop-escuro.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: resolve(evidence, "ap01-remix-celular-escuro.png"), fullPage: true });
  const tableRegion = page.getByRole("region", { name: "Área da lista de lideranças" });
  expect(await tableRegion.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Cartões", exact: true }).click();
  await page.getByRole("button", { name: "Ativar modo claro" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.screenshot({ path: resolve(evidence, "ap01-remix-celular-claro.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Limpar filtros" }).click({ trial: true });
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await a.click();
  await expect(page).toHaveURL(/\/liderancas\/ap01-z-homonimo-a$/);
  await expect(page.getByText("São Paulo / SP")).toBeVisible();
  await page.goBack();
  await b.scrollIntoViewIfNeeded();
  const tableScroll = await tableRegion.evaluate(element => element.scrollLeft);
  expect(tableScroll).toBeGreaterThan(0);
  await b.click();
  await expect(page).toHaveURL(/\/liderancas\/ap01-z-homonimo-b$/);
  await expect(page.getByText("Campinas / SP")).toBeVisible();
  await page.getByRole("button", { name: "Voltar ao diretório" }).click();
  await expect(b).toBeFocused();
  await expect.poll(() => tableRegion.evaluate(element => element.scrollLeft)).toBe(tableScroll);
  await expect(page.getByText("Página 2")).toBeVisible();
  await expect(page.getByLabel("Partido")).toHaveValue("TESTE");
  for (const leaderId of ["ap01-z-outra-raiz", "ap01-z-outro-gabinete"]) {
    await page.goto(`/liderancas/${leaderId}`);
    await expect(page.getByText("Liderança não encontrada no seu escopo de acesso.")).toBeVisible();
    await expect(page.getByText("Santos / SP")).toHaveCount(0);
  }
  const json = JSON.stringify(await Promise.all(replies));
  expect(json).not.toMatch(/"phone"|"email"|5500000000000|ap01-z-outra-raiz|ap01-z-outro-gabinete/);
  expect(requestBodies.some(body => body.action === "listLeaders" && body.afterId)).toBe(true);
  expect(requestBodies.every(body => !("tenantId" in body) && !("rootLeaderId" in body))).toBe(true);
});

test("AP01 bloqueia usuário do mesmo gabinete sem permissão de leitura", async ({ page }) => {
  let politicalRequests = 0;
  page.on("request", request => { if (request.url().endsWith("/mandatoPolitical")) politicalRequests++; });
  await login(page, 1);
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  await page.goto("/liderancas/ap01-z-homonimo-a");
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  expect(politicalRequests).toBe(0);
});
