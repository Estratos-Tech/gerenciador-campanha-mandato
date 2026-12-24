import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const grant = "politica.liderancas.read";
const destination = "political.leaders";
const leader = (id: string, name: string, city = "São Paulo") => ({
  id, name, active: true, revision: 1, officeDeclared: "councillor",
  partyDeclared: "TESTE", uf: "SP", municipalityCodeDeclared: "3550308",
  municipalityNameDeclared: city, provenance: "CABINET_DECLARATION", updatedAt: null,
});
const itemA = leader("lider-a", "Alex Sintético");
const itemB = leader("lider-b", "Alex Sintético", "Cidade Sintética B");
const windowOf = (items: ReturnType<typeof leader>[], nextAfterId: string | null = null, scanned = items.length) => ({
  version: 1, items, nextAfterId, scanned, total: null, filterScope: "SCAN_WINDOW",
});

test("AP01 passa por janela vazia, abre homônimos pelo ID e restaura estado e rolagem", async ({ page }) => {
  await page.setViewportSize({ width: 1250, height: 660 });
  const fixtures = Array.from({ length: 14 }, (_, i) => leader(`outro-${i}`, `Alex Sintético ${i}`));
  const operator = await persona(page, [grant], [destination], false, (name, data) => {
    if (name !== "mandatoPolitical") return;
    if (data.action === "getLeader") {
      return { result: { ...([itemA, itemB].find(item => item.id === data.leaderId) ?? fixtures[0]), version: 1 } };
    }
    if (data.partyDeclared === "TESTE") {
      return { result: data.afterId === "cursor-oficial" ? windowOf([...fixtures, itemA, itemB]) : windowOf([], "cursor-oficial", 100) };
    }
    return { result: windowOf([itemA]) };
  });
  await operator.login("/liderancas");
  await page.getByRole("heading", { name: "Diretório de Lideranças" }).waitFor();
  await page.getByLabel("Partido").fill("teste");
  await page.getByLabel("UF", { exact: true }).selectOption("SP");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page.getByText("Nenhuma correspondência nesta janela de consulta.")).toBeVisible();
  await expect(page.getByText("100 registros examinados nesta janela")).toBeVisible();
  await page.getByRole("button", { name: "Próxima página" }).click();
  await expect(page.getByText("Abrir perfil", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  const table = page.getByRole("table", { name: "Lideranças nesta página" });
  await expect(table.getByRole("columnheader", { name: "Cargo e partido" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Situação" })).toBeVisible();
  await page.getByLabel("Buscar nesta página").fill("alex");
  const first = page.locator('a[href="/liderancas/lider-a"]');
  const second = page.locator('a[href="/liderancas/lider-b"]');
  await first.click();
  await expect(page).toHaveURL(/\/liderancas\/lider-a$/);
  await expect(page.getByRole("heading", { name: itemA.name })).toBeVisible();
  await page.goBack();
  await expect(first).toBeVisible();
  await second.scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  expect(scrollBefore).toBeGreaterThan(0);
  await second.click();
  await expect(page).toHaveURL(/\/liderancas\/lider-b$/);
  await expect(page.getByText("Cidade Sintética B / SP")).toBeVisible();
  await page.getByRole("button", { name: "Voltar ao diretório" }).click();
  await expect(page.getByLabel("Buscar nesta página")).toHaveValue("alex");
  await expect(page.getByLabel("Partido")).toHaveValue("TESTE");
  await expect(page.getByRole("button", { name: "Lista", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Página 2")).toBeVisible();
  await expect(second).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  await expect(page.getByRole("link", { name: "Nova liderança" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Modo recepção · Em integração" })).toHaveCount(0);
  expect(operator.calls.filter(({ data }) => data.action === "getLeader").map(({ data }) => data.leaderId)).toEqual(["lider-a", "lider-b"]);
  expect(operator.calls.some(({ data }) => data.afterId === "cursor-oficial" && data.uf === "SP" && data.partyDeclared === "TESTE")).toBe(true);
  await page.screenshot({ path: "/tmp/ap01-diretorio-desktop-claro.png", fullPage: true });
  await page.getByRole("button", { name: "Alternar modo escuro" }).click();
  await page.screenshot({ path: "/tmp/ap01-diretorio-desktop-escuro.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/tmp/ap01-diretorio-celular-escuro.png", fullPage: true });
  await page.getByRole("button", { name: "Ativar modo claro" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/tmp/ap01-diretorio-celular-claro.png", fullPage: true });
});

test("AP01 protege destino direto e rejeita projeção incompatível com contato", async ({ page, browser }) => {
  const denied = await persona(page, [], [destination]);
  await denied.login("/liderancas/lider-a");
  await expect(page.getByRole("heading", { name: "Acesso indisponível" })).toBeVisible();
  expect(denied.calls.some(({ name }) => name === "mandatoPolitical")).toBe(false);
  const untrusted = await browser.newPage({ baseURL: new URL(page.url()).origin });
  const fixture = await persona(untrusted, [grant], [destination], false, (name) => {
    const incompatible = { ...itemA, phone: "5500000000000" };
    if (name === "mandatoPolitical") return { result: windowOf([incompatible]) };
  });
  await fixture.login("/diretorio-liderancas");
  await expect(untrusted.getByRole("alert").filter({ hasText: "Resposta incompatível" })).toBeVisible();
  await expect(untrusted.getByText("5500000000000")).toHaveCount(0);
  await untrusted.close();
});

test("AP01 identifica ações em integração para os perfis autorizados", async ({ page }) => {
  const operator = await persona(page, [grant, "politica.liderancas.write", "politica.recepcao.read"],
    [destination, "political.reception"], false, (name) => {
      if (name === "mandatoPolitical") return { result: windowOf([itemA]) };
    });
  await operator.login("/diretorio-liderancas");
  await expect(page.getByRole("button", { name: "Modo recepção · Em integração" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Nova liderança" })).toHaveAttribute("href", "/cadastro-lideranca");
  await expect(page.getByRole("link", { name: /Abrir perfil de Alex Sintético/ })).toBeVisible();
  expect(operator.calls.filter(({ name }) => name === "mandatoPolitical").map(({ data }) => data.action)).toEqual(["listLeaders"]);
});
