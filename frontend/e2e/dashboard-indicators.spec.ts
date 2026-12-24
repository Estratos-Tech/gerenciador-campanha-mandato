import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

function fixture() {
  const codes = ["202643600001", "202643600002", "202643600003"];
  const values: Record<string, (number | null)[]> = {
    budget: [100, 300, null],
    indications: [150, 450, null],
    committed: [50, 150, null],
    paid: [20, 60, 50],
  };
  const summary = {
    year: 2026,
    amendments: 3,
    scopeComplete: false,
    metrics: Object.entries(values).map(([key, amounts]) => ({
      key,
      amount: null,
      knownAmount: amounts.reduce<number>((sum, value) => sum + (value ?? 0), 0),
      coverage: "partial",
      contributions: amounts.map((amount, index) => ({
        amendment: codes[index],
        amount,
        coverage: amount === null ? "unavailable" : "confirmed",
      })),
    })),
    bands: {
      counts: { paid: 3 },
      assignments: codes.map((amendment) => ({ amendment, band: "paid" })),
    },
    ministries: {
      organs: [
        {
          key: "2026:36000",
          year: 2026,
          code: "36000",
          name: "Ministério da Saúde",
          amendments: 1,
          contributions: [{ amendment: codes[0] }],
          metrics: [
            { key: "budget", amount: null, knownAmount: 300, coverage: "partial" },
            { key: "paid", amount: null, knownAmount: null, coverage: "unavailable" },
          ],
        },
        {
          key: "2026:26000",
          year: 2026,
          code: "26000",
          name: "Ministério da Educação",
          amendments: 1,
          contributions: [{ amendment: codes[1] }],
          metrics: [
            { key: "budget", amount: null, knownAmount: 100, coverage: "partial" },
            { key: "paid", amount: null, knownAmount: null, coverage: "unavailable" },
          ],
        },
      ],
    },
    municipalTerritory: { municipalities: [] },
    extensions: {
      ministerialAxes: { options: [] },
      budgetStageProgress: { stages: [] },
      temporalExecution: { series: [] },
      attentionIndications: { eligible: 0, items: [] },
    },
  };
  const generatedAt = Date.parse("2026-03-10T12:00:00Z");
  const pair = (key: string, numerator: number, denominator: number, ratePercent: number) => ({
    base: "budget",
    key,
    numerator,
    denominator,
    ratePercent,
    amendments: codes.slice(0, 2),
    total: 3,
    coverage: "partial",
  });
  const indicators = {
    stages: [
      pair("budget", 400, 400, 100),
      pair("indications", 600, 400, 150),
      pair("committed", 200, 400, 50),
      pair("paid", 80, 400, 20),
    ],
    retention: { ...pair("paid", 80, 200, 60), base: "committed" },
  };
  return {
    rows: [],
    page: 1,
    total: 3,
    hasMore: false,
    generatedAt,
    partial: true,
    stale: false,
    cacheStatus: "partial",
    revision: "march",
    sources: [
      {
        source: "investsus-fns",
        status: "partial",
        message: "Consulta sintética com cobertura parcial.",
      },
    ],
    executiveSummary: {
      ...summary,
      extensions: {
        ...summary.extensions,
        comparableExecution: indicators,
        observedExecution: {
          basis: "OBSERVED_SAVED_SNAPSHOTS",
          excludedMonths: [],
          points: [
            {
              month: 1,
              observedAt: Date.parse("2026-01-10T12:00:00Z"),
              ratePercent: 15,
              amendments: 2,
              total: 3,
              coverage: "partial",
              budget: 400,
              paid: 60,
              revision: "january",
            },
            {
              month: 3,
              observedAt: generatedAt,
              ratePercent: 20,
              amendments: 2,
              total: 3,
              coverage: "partial",
              budget: 400,
              paid: 80,
              revision: "march",
            },
          ],
        },
      },
    },
  };
}

for (const mobile of [false, true])
  test(`indicadores aproveitam evidência parcial sem fabricar totais ou meses (${mobile ? "celular escuro" : "desktop claro"})`, async ({
    page,
  }) => {
    await page.setViewportSize(
      mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
    );
    await page.addInitScript(
      (theme) => localStorage.setItem("mp-theme", theme),
      mobile ? "dark" : "light",
    );
    const portrait = fixture();
    const p = await persona(
      page,
      ["orcamento.emendas.read"],
      ["budget.dashboard"],
      false,
      (name, data) => {
        if (name !== "manageAmendments") return;
        if (data.action === "savedDashboard") return { result: portrait };
        if (data.action === "housePosition")
          return {
            result: {
              year: 2026,
              status: "available",
              coverage: "partial",
              rank: 473,
              totalDeputies: 492,
              paidPercentage: 34.6,
              committedAwaitingPayment: 100,
              scenario: { rank: 200 },
              houseAveragePaid: 10,
              stateAveragePaid: 20,
              message: "Universo parcial sintético",
            },
          };
      },
    );
    await p.login("/dashboard");
    const section = (heading: string) =>
      page
        .locator("section")
        .filter({ has: page.getByRole("heading", { name: heading, exact: true }) });
    const funnel = section("Funil Orçamentário");
    await expect(funnel.getByText("Retenção: 60,0%", { exact: true })).toBeVisible();
    await expect(funnel.getByText("R$ 130,00", { exact: true })).toBeVisible();
    await expect(funnel.getByText(/20,0%.*R\$\s*80,00.*R\$\s*400,00/)).toBeVisible();
    await expect(funnel.getByText(/2\/3 emendas/).first()).toBeVisible();
    await expect(funnel.getByText(/recorte comparável/).first()).toBeVisible();
    const organs = section("Distribuição por Órgão");
    await expect(organs.getByText(/Dotação \(LOA\).*parcelas conhecidas/)).toBeVisible();
    await expect(organs.getByText("(75,0%)", { exact: true })).toBeVisible();
    await expect(organs.getByText("(25,0%)", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Posição simulada: 200º entre conciliados" }),
    ).toBeVisible();
    await expect(page.getByText(/entre os 492 deputados conciliados/)).toBeVisible();
    const temporal = section("Execução Temporal (2026)");
    await expect(temporal.getByText(/Retratos observados/)).toBeVisible();
    await expect(temporal.locator("circle[data-month]")).toHaveCount(2);
    await expect(temporal.locator('circle[data-month="2"]')).toHaveCount(0);
    const path = await temporal.locator('path[data-series="mandato"]').getAttribute("d");
    expect(path).not.toContain("L");
    expect(path?.match(/M/g)).toHaveLength(2);
    await expect(temporal.getByText(/não representa o fechamento oficial do mês/)).toBeVisible();
    await page.screenshot({
      path: `/tmp/dashboard-indicators-${mobile ? "mobile-dark" : "desktop-light"}.png`,
      fullPage: true,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.reload();
    await expect(
      section("Funil Orçamentário").getByText("Retenção: 60,0%", { exact: true }),
    ).toBeVisible();
    expect(p.calls.some((call) => ["sync", "refresh", "run"].includes(call.data.action))).toBe(
      false,
    );
  });
