import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

test("Dashboard coleta o ano da barra superior e acompanha o progresso até reler o retrato", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let collecting = false;
  const fixture = await persona(page, ["orcamento.emendas.read", "gabinete.integracoes.manage"], ["budget.dashboard"], false, async (name, data) => {
    if (name !== "manageAmendments") return;
    if (data.action === "context") return { result: { name: "Parlamentar de teste", years: [2025, 2026], identityKey: "dashboard-refresh" } };
    if (data.action === "sync") {
      collecting = true;
      await pending;
      collecting = false;
      return { result: {} };
    }
    if (data.action === "refreshProgress") return { result: { refreshing: collecting,
      progress: collecting ? { status: "running", year: 2025, source: "siop", statusLabel: "Consultando fontes", completed: 4, total: 10 } : null } };
  });
  await fixture.login("/dashboard");
  const refresh = page.getByRole("button", { name: "Atualizar", exact: true });
  await expect(refresh).toBeEnabled();
  await page.getByRole("combobox", {name:"Exercício do gabinete"}).selectOption("2025");
  await expect.poll(() => fixture.calls.some(call => call.data.action === "savedDashboard" && call.data.filter.year === 2025)).toBe(true);
  await expect(refresh).toBeEnabled();
  const searches = fixture.calls.filter(call => call.data.action === "savedDashboard").length;
  await refresh.click();
  await expect(page.getByRole("button", { name: "Atualizando…", exact: true })).toBeDisabled();
  await expect(page.getByRole("progressbar", { name: "Progresso da atualização do retrato" })).toHaveAttribute("value", "4");
  await expect(page.getByRole("combobox", {name:"Exercício do gabinete"})).toBeDisabled();
  expect(fixture.calls.filter(call => call.data.action === "sync").map(call => call.data.year)).toEqual([2025]);
  release();
  await expect(refresh).toBeEnabled();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "savedDashboard").length).toBeGreaterThan(searches);
});

test("Dashboard apresenta falha da coleta em vez de informar sucesso", async ({ page }) => {
  const fixture = await persona(page, ["orcamento.emendas.read", "gabinete.integracoes.manage"], ["budget.dashboard"], false, (name, data) => {
    if (name === "manageAmendments" && data.action === "sync") return { error: { status: "UNAVAILABLE", message: "Fonte temporariamente indisponível." } };
  });
  await fixture.login("/dashboard");
  const refresh = page.getByRole("button", { name: "Atualizar", exact: true });
  await expect(refresh).toBeEnabled();
  await refresh.click();
  await expect(page.getByRole("alert").filter({ hasText: "Fonte temporariamente indisponível" })).toBeVisible();
  await expect(refresh).toBeEnabled();
});

test("Dashboard distingue posição parcial e restringe a simulação aos deputados conciliados", async ({ page }) => {
  const fixture = await persona(page, ["orcamento.emendas.read"], ["budget.dashboard"], false, (name, data) => {
    if (name === "manageAmendments" && data.action === "housePosition") return { result: {
      year: 2026, status: "available", coverage: "partial", rank: 4, totalDeputies: 500,
      paidPercentage: null, houseAveragePercentage: null, stateAveragePercentage: null,
      houseAveragePaid: 10000, stateAveragePaid: 20000, committedAwaitingPayment: 1000,
      scenario: { rank: 2 }, message: "Comparação parcial", sourcePublishedAt: "2026-12-14T00:00:00Z",
    } };
  });
  await fixture.login("/dashboard");
  await expect(page.getByRole("heading", { name: "Posição entre deputados conciliados" })).toBeVisible();
  await expect(page.getByText("Cota Paga").locator("..").getByText("Sem cota confirmada")).toBeVisible();
  await expect(page.getByText("Universo parcial", { exact: true })).toBeVisible();
  await expect(page.getByText("R$ 10.000,00", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Posição simulada: 2º entre conciliados" })).toBeVisible();
  await expect(page.getByText(/entre os 500 deputados conciliados/)).toBeVisible();
  await page.getByText("Limites da Consulta & Regras de Interpretação").click();
  await expect(page.getByRole("region", { name: "Limites da consulta e interpretação" })).toContainText("Comparação parcial");
  await expect(page.getByRole("region", { name: "Limites da consulta e interpretação" })).toContainText("Valores conhecidos com cobertura parcial não fornecem um denominador confirmado.");
  await expect(page.getByText("Fontes e atualização", { exact: false })).toBeVisible();
});
