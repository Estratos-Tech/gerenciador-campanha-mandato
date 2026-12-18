const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  encodeDashboard,
  decodeDashboard,
  compactDashboard,
} = require("../lib/amendment-dashboard");
const {
  projectMandatoBudgetSummary,
} = require("../lib/mandato-budget-summary");

test("resumo materializado mantém C05, valores nulos e parcelas conhecidas", () => {
  const metric = (amount, coverage) => ({
    amount,
    coverage,
    formula: "Sintética",
    included: [],
    excluded: [],
  });
  const summary = compactDashboard(
    projectMandatoBudgetSummary(
      { year: 2026, authorCode: "4360" },
      [
        {
          amendment: "202643600009",
          financial: {
            amendment: "202643600009",
            metrics: {
              budget: metric(100, "confirmed"),
              paid: metric(null, "conflict"),
            },
          },
        },
      ],
      false,
    ),
  );
  const encoded = encodeDashboard(summary);
  assert.deepEqual(decodeDashboard(encoded.parts, encoded.hash), summary);
  assert.equal(
    summary.metrics.find((metric) => metric.key === "budget").amount,
    null,
  );
  assert.equal(
    summary.metrics.find((metric) => metric.key === "budget").knownAmount,
    100,
  );
  assert.equal(
    summary.metrics.find((metric) => metric.key === "paid").coverage,
    "conflict",
  );
  assert.equal(summary.funnel, undefined);
});

test("resumo corrompido ou parte ausente não é aceito como retrato", () => {
  const summary = compactDashboard(
    projectMandatoBudgetSummary({ year: 2026, authorCode: "4360" }, [], false),
  );
  const encoded = encodeDashboard(summary);
  assert.throws(() => decodeDashboard([], encoded.hash));
  assert.throws(() => decodeDashboard([encoded.parts[0] + "a"], encoded.hash));
});

test("resumo maior é dividido em partes limitadas e rejeita ordem divergente", () => {
  const { randomBytes } = require("node:crypto");
  const summary = compactDashboard(
    projectMandatoBudgetSummary({ year: 2026, authorCode: "4360" }, [], false),
  );
  summary.fixturePadding = randomBytes(600_000).toString("base64");
  const encoded = encodeDashboard(summary);
  assert.ok(encoded.parts.length > 1);
  assert.ok(encoded.parts.every((part) => part.length <= 350000));
  assert.deepEqual(decodeDashboard(encoded.parts, encoded.hash), summary);
  assert.throws(() =>
    decodeDashboard([...encoded.parts].reverse(), encoded.hash),
  );
});
