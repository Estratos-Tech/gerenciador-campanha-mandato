import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";
const cnpj = "00000000000000";
const profile = (year: number) => ({ cnpj, year, company: null, companyStatus: "unavailable", companyMessage: "Cadastro sintético indisponível", scopeStatus: "materialized", scopePartial: false, scopeGeneratedAt: "2026-12-15T12:00:00Z", amendments: [{ amendment: `${year}00000001`, year, records: [{ id: "1", source: "siop", role: "indication", name: "Entidade sintética", proposalNumber: null, status: "Publicada", object: "Saúde sintética", municipality: "Município sintético", date: null, amount: null, amountLabel: null }] }] });

test("restaura link, filtra localmente e mantém fontes e valores ausentes nos dois temas", async ({ page }) => {
  const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.beneficiaries"], false, (name, q) => {
    if (name !== "manageAmendments") return;
    if (q.action === "context") return { result: { name: "Teste", years: [2026, 2025], identityKey: "synthetic" } };
    if (q.action === "beneficiaryProfile") return { result: profile(q.year) };
  });
  await fixture.login(`/beneficiarios-entidades?cnpj=${cnpj}&exercicio=2026,2025`);
  await expect(page.getByRole("heading", { name: "Entidade sintética", exact: true })).toBeVisible();
  expect(fixture.calls.filter(call => call.data.action === "beneficiaryProfile")).toHaveLength(2);
  await page.getByText("Emenda 202600000001", { exact: false }).click();
  await expect(page.getByRole("columnheader", { name: "Valor publicado" })).toBeVisible();
  await page.getByLabel("Buscar nos vínculos carregados").fill("inexistente");
  await expect(page.getByRole("heading", { name: "Nenhum vínculo corresponde aos filtros" })).toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  expect(fixture.calls.filter(call => call.data.action === "beneficiaryProfile")).toHaveLength(2);
  await page.screenshot({ path: "/tmp/beneficiaries-desktop.png", fullPage: true });
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Beneficiários e Entidades", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "/tmp/beneficiaries-mobile-dark.png", fullPage: true });
});

test("falha de um ano mantém somente os vínculos disponíveis com aviso", async ({ page }) => {
  const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.beneficiaries"], false, (name, q) => {
    if (name !== "manageAmendments") return;
    if (q.action === "context") return { result: { name: "Teste", years: [2026, 2025], identityKey: "synthetic" } };
    if (q.action === "beneficiaryProfile") return q.year === 2025 ? { error: { status: "UNAVAILABLE", message: "Falha sintética" } } : { result: profile(q.year) };
  });
  await fixture.login(`/beneficiarios-entidades?cnpj=${cnpj}&exercicio=2026,2025`);
  await expect(page.getByText("Consulta indisponível em 2025.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Entidade sintética", exact: true })).toBeVisible();
  await expect(page.getByText("Cobertura parcial", { exact: true })).toBeVisible();
});


test("negação de um exercício retira todos os resultados privados", async ({ page }) => {
  const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.beneficiaries"], false, (name, q) => {
    if (name !== "manageAmendments") return;
    if (q.action === "context") return { result: { name: "Teste", years: [2026, 2025], identityKey: "synthetic" } };
    if (q.action === "beneficiaryProfile") return q.year === 2025 ? { error: { status: "PERMISSION_DENIED", message: "Acesso revogado" } } : { result: profile(q.year) };
  });
  await fixture.login(`/beneficiarios-entidades?cnpj=${cnpj}&exercicio=2026,2025`);
  await expect(page.getByText(/Acesso indisponível/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Entidade sintética", exact: true })).toHaveCount(0);
});

test("sem permissão não consulta dados do beneficiário", async ({ page }) => {
  const fixture = await persona(page, [], ["office.team"]);
  await fixture.login(`/beneficiarios-entidades?cnpj=${cnpj}&exercicio=2026`);
  await expect(page.getByRole("heading", { name: /Acesso/ })).toBeVisible();
  expect(fixture.calls.filter(call => call.name === "manageAmendments")).toHaveLength(0);
});
