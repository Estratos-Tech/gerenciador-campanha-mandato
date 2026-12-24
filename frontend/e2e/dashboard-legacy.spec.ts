import { expect, test } from "@playwright/test";
import {
  legacyAttentionItems,
  legacyExecutionStages,
} from "../src/lib/legacy-dashboard";
import type { AmendmentSearch, Coverage } from "../src/lib/backend/amendments";
import { persona } from "./support/persona";

function snapshot(): AmendmentSearch {
  const codes = Array.from({ length: 6 }, (_, i) => `20264360000${i + 1}`);
  const values: Record<string, number[]> = {
    budget: [100, 100, 100, 0, 100, 100],
    committed: [90, 90, 0, 0, 90, 90],
    paid: [10, 0, 0, 0, 10, 0],
  };
  const metrics = Object.entries(values).map(([key, amounts]) => ({
    key,
    amount: null,
    knownAmount: null,
    coverage: "partial" as Coverage,
    contributions: amounts.map((amount, i) => ({
      amendment: codes[i],
      amount,
      coverage: (i === 4 && key === "budget"
        ? "partial"
        : i === 5 && key === "paid"
          ? "conflict"
          : "confirmed") as Coverage,
    })),
  }));
  return {
    rows: [],
    page: 1,
    total: 6,
    hasMore: true,
    generatedAt: 1,
    partial: true,
    stale: false,
    cacheStatus: "partial",
    sources: [
      { source: "siop", status: "ok", message: "Consulta concluída" },
      { source: "fnde", status: "not_connected", message: "FNDE sem integração" },
    ],
    executiveSummary: {
      amendments: 6,
      scopeComplete: true,
      metrics,
      bands: {
        counts: { paid: 6 },
        assignments: codes.map((amendment) => ({ amendment, band: "paid" })),
      },
      ministries: { organs: [] },
      municipalTerritory: { municipalities: [] },
      extensions: {
        ministerialAxes: { options: [] },
        budgetStageProgress: { stages: [] },
        temporalExecution: { series: [] },
        attentionIndications: {
          eligible: 1,
          items: [
            {
              amendment: codes[0],
              excessIndication: { amount: 0, coverage: "confirmed" },
              indicatedNotCommitted: { amount: 47573, coverage: "confirmed" },
            },
          ],
        },
      },
    },
  };
}

test("classificação legada considera três métricas confirmadas e o recorte completo", () => {
  const summary = snapshot().executiveSummary;
  expect(legacyExecutionStages(summary)).toEqual({
    counts: { paid: 1, committed: 1, budget: 1, zero: 1, unavailable: 2 },
    total: 6,
    classified: 4,
  });
  for (const amount of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
    const copy = structuredClone(summary);
    copy.metrics[0].contributions[0].amount = amount;
    expect(legacyExecutionStages(copy).counts.paid).toBe(0);
  }
  expect(
    legacyExecutionStages({
      amendments: 12,
      metrics: [],
      bands: { counts: {}, assignments: [] },
    }).counts.unavailable,
  ).toBe(12);
});

test("alertas legados não promovem parcial, zero ou negativo e ordenam pelo maior saldo", () => {
  const item = (
    amendment: string,
    amount: number,
    coverage: Coverage = "confirmed",
  ) => ({
    amendment,
    excessIndication: { amount, coverage },
    indicatedNotCommitted: { amount: 0, coverage: "confirmed" as Coverage },
  });
  expect(
    legacyAttentionItems([
      item("c", 100),
      item("a", 100),
      item("b", 200),
      item("parcial", 900, "partial"),
      item("zero", 0),
      item("negativo", -1),
      item("conflito", 900, "conflict"),
    ]).map((row) => row.amendment),
  ).toEqual(["b", "a", "c"]);
});

for (const width of [390, 1280]) {
  test(`Dashboard usa badges e cores Soft Premium em ambos os temas (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 950 });
    const fixture = await persona(
      page,
      ["orcamento.emendas.read"],
      ["budget.dashboard"],
      false,
      (name, data) =>
        name === "manageAmendments" && data.action === "savedDashboard"
          ? { result: snapshot() }
          : undefined,
    );
    await fixture.login("/dashboard");
    await expect(page.getByRole("region", { name: "Análises orçamentárias" }).getByText("Ver mapa", { exact: true })).toHaveCount(0);
    await page.getByText("Limites da Consulta & Regras de Interpretação").click();
    const health = page.getByText("Fontes e atualização", { exact: false }).first();
    await health.click();
    await expect(page.getByText("siop · ok", { exact: true })).toBeVisible();
    await expect(page.getByText(/fnde/i)).toHaveCount(0);
    await health.click();
    const panels = page
      .getByRole("region", { name: "Etapas financeiras e alertas" })
      .locator("section");
    const stages = panels.nth(0),
      alerts = panels.nth(1);
    await expect(
      stages.getByRole("heading", { name: "Etapa financeira por emenda" }),
    ).toBeVisible();
    await expect(stages.getByText("4/6 classificadas")).toBeVisible();
    await expect(stages.getByRole("img")).toHaveAttribute(
      "aria-label",
      /Com algum pagamento: 1; Empenhada, sem pagamento: 1; Dotada, sem empenho: 1; Sem valor positivo nas etapas: 1; Sem confirmação para classificar: 2/,
    );
    await expect(
      alerts.getByText("Acima da dotação:", { exact: false }),
    ).toHaveCount(0);
    const badge = alerts.locator(".legacy-dashboard-badge[data-legacy-tone=warning]");
    await expect(badge).toHaveText("Ainda não empenhado: R$ 47.573,00");
    for (const dark of [false, true]) {
      if (dark)
        await page
          .getByRole("button", { name: "Alternar modo escuro" })
          .click();
      await expect(badge).toHaveCSS(
        "color",
        dark ? "rgb(255, 216, 23)" : "rgb(120, 53, 15)",
      );
      const paid = stages
        .locator(".legacy-dashboard-dot[data-tone=success]")
        .last();
      await expect(paid).toHaveCSS(
        "background-color",
        dark ? "rgb(56, 214, 162)" : "rgb(4, 120, 87)",
      );
      await panels.first().scrollIntoViewIfNeeded();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `/tmp/dashboard-legacy-${dark ? "dark" : "light"}-${width}.png`,
      });
    }
    expect(
      fixture.calls.some(
        (call) =>
          call.name === "manageAmendments" &&
          ["sync", "proposals", "unifiedDetails"].includes(call.data.action),
      ),
    ).toBe(false);
    expect(
      fixture.calls.filter((call) => call.data.action === "savedDashboard"),
    ).toHaveLength(1);
  });
}
