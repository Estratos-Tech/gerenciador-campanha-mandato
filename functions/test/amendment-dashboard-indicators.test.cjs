const { test } = require("node:test");
const assert = require("node:assert/strict");
const { projectMandatoBudgetSummary } = require("../lib/mandato-budget-summary");
const { compactDashboard } = require("../lib/amendment-dashboard");
const {
  comparableDashboardPair,
  comparableDashboardExecution,
  dashboardObservation,
  mergeDashboardObservations,
  enrichDashboard,
} = require("../lib/amendment-dashboard-indicators");
const metric = (amount, coverage = "confirmed") => ({ amount, coverage });
const row = (id, metrics) => ({
  amendment: `20264360${String(id).padStart(4, "0")}`,
  financial: { amendment: `20264360${String(id).padStart(4, "0")}`, metrics },
});
const summary = (rows, complete = false) =>
  compactDashboard(projectMandatoBudgetSummary({ year: 2026, authorCode: "4360" }, rows, complete));
const base = () =>
  summary([
    row(1, { budget: metric(100), paid: metric(20), committed: metric(50) }),
    row(2, { budget: metric(300), paid: metric(60), committed: metric(150) }),
  ]);

test("funil e retenção usam o mesmo conjunto confirmado apesar da cobertura global parcial", () => {
  const original = base(),
    result = comparableDashboardExecution(original);
  assert.equal(original.metrics.find((item) => item.key === "paid").amount, null);
  assert.equal(original.metrics.find((item) => item.key === "paid").knownAmount, 80);
  assert.equal(result.stages.find((item) => item.key === "paid").ratePercent, 20);
  assert.equal(result.stages.find((item) => item.key === "paid").coverage, "partial");
  assert.equal(result.retention.ratePercent, 60);
  assert.equal(result.retention.amendments.length, 2);
  assert.deepEqual(original, base());
});
test("bases diferentes, conflitos e valores desconhecidos não viram zero ou percentual do subtotal errado", () => {
  const s = summary([
    row(1, { budget: metric(100), paid: metric(20) }),
    row(2, { budget: metric(900), paid: metric(null, "unavailable") }),
    row(3, { budget: metric(null, "conflict"), paid: metric(80) }),
  ]);
  const paid = comparableDashboardPair(s, "budget", "paid");
  assert.equal(paid.ratePercent, 20);
  assert.equal(paid.numerator, 20);
  assert.equal(paid.denominator, 100);
  assert.deepEqual(paid.amendments, ["202643600001"]);
  assert.equal(comparableDashboardExecution(s).retention.ratePercent, null);
  for (const amount of [0, -100])
    assert.equal(
      comparableDashboardPair(
        summary([row(1, { budget: metric(amount), paid: metric(0) })]),
        "budget",
        "paid",
      ).ratePercent,
      null,
    );
  assert.equal(
    comparableDashboardPair(
      summary([row(1, { budget: metric(100), paid: metric(0) })]),
      "budget",
      "paid",
    ).ratePercent,
    0,
  );
  assert.equal(
    comparableDashboardPair(
      summary([row(1, { budget: metric(100), paid: metric(150) })]),
      "budget",
      "paid",
    ).ratePercent,
    150,
  );
  assert.equal(
    comparableDashboardExecution(summary([row(1, { committed: metric(100), paid: metric(120) })]))
      .retention.ratePercent,
    0,
  );
});
test("observações conservam datas reais, centavos e lacunas; não reconstroem exercícios passados", () => {
  const s = base();
  const jan = dashboardObservation(s, Date.parse("2026-01-31T12:00:00Z"), "jan");
  const mar = dashboardObservation(s, Date.parse("2026-03-10T12:00:00Z"), "mar");
  const older = dashboardObservation(s, Date.parse("2026-03-01T12:00:00Z"), "old");
  assert.deepEqual(mergeDashboardObservations([mar, jan], older, 2026), [jan, mar]);
  assert.equal(dashboardObservation(s, Date.parse("2027-01-01T12:00:00Z"), "future"), null);
  assert.equal(
    dashboardObservation(s, Date.parse("2026-01-01T01:00:00Z"), "local-year-2025"),
    null,
  );
  const result = enrichDashboard(s, mar.observedAt, "mar", [jan]);
  assert.deepEqual(
    result.extensions.observedExecution.points.map((item) => item.month),
    [1, 3],
  );
  assert.equal(result.extensions.observedExecution.points[0].ratePercent, 20);
  assert.equal(s.extensions.temporalExecution.series[0].status, "unavailable");
  assert.equal(result.extensions.temporalExecution.series[0].status, "unavailable");
  assert.deepEqual(
    mergeDashboardObservations(
      [{}, { ...jan, ratePercent: 99 }, { ...jan, year: 2025 }],
      null,
      2026,
    ),
    [],
  );
});
test("séries isolam mudanças do conjunto de emendas e mantêm a última observação quando não há base nova", () => {
  const s = base(),
    jan = dashboardObservation(s, Date.parse("2026-01-30T12:00:00Z"), "jan");
  const changed = summary([row(1, { budget: metric(100), paid: metric(30) })]);
  const result = enrichDashboard(changed, Date.parse("2026-03-10T12:00:00Z"), "mar", [jan]);
  assert.deepEqual(
    result.extensions.observedExecution.points.map((item) => item.month),
    [3],
  );
  assert.deepEqual(result.extensions.observedExecution.excludedMonths, [1]);
  assert.deepEqual(mergeDashboardObservations([jan], null, 2026), [jan]);
});
