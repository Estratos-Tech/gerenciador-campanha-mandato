import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const compiled = ts.transpileModule(await readFile(new URL("../lib/mandato-budget-design.ts", import.meta.url), "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { validBudgetResponse, money, budgetFailure } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const data = JSON.parse(await readFile(new URL("./fixtures/mandato-budget-data.json", import.meta.url), "utf8"));
const response = key => {
  const executiveSummary = structuredClone(data[key]), year = executiveSummary.year;
  const contributions = metricKey => executiveSummary.metrics.find(metric => metric.key === metricKey)?.contributions ?? [];
  const excess = new Map(contributions("excessIndication").map(item => [item.amendment, item]));
  const gap = new Map(contributions("indicatedNotCommitted").map(item => [item.amendment, item]));
  const attention = [...excess].flatMap(([amendment, item]) => {
    const gapItem = gap.get(amendment), excessAmount = item.coverage === "confirmed" ? item.amount : null;
    const gapAmount = gapItem?.coverage === "confirmed" ? gapItem.amount : null, priority = Math.max(excessAmount ?? 0, gapAmount ?? 0);
    return priority > 0 ? [{ amendment, priority, excessIndication: { amount: excessAmount, coverage: item.coverage }, indicatedNotCommitted: { amount: gapAmount, coverage: gapItem?.coverage ?? "unavailable" } }] : [];
  }).sort((a, b) => b.priority - a.priority || a.amendment.localeCompare(b.amendment));
  const budget = executiveSummary.metrics.find(item => item.key === "budget"), budgetAmount = budget?.amount ?? null;
  const budgetCoverage = budget?.coverage ?? "unavailable";
  executiveSummary.extensions = {
    version: 2,
    attentionIndications: { version: 1, basis: "MAX_CONFIRMED_INDIVIDUAL_BALANCE", limit: 5, eligible: attention.length, items: attention.slice(0, 5) },
    ministerialAxes: { version: 1, basis: "SIOP_BUDGET_ORGAN", options: executiveSummary.ministries.organs.map(({ key, year: organYear, code, name }) => ({ key, year: organYear, code, name })), unclassifiedAmendments: executiveSummary.ministries.unclassifiedAmendments },
    budgetStageProgress: { version: 1, basis: "DOTATION", stages: ["budget", "indications", "committed", "paid"].map(metricKey => {
      const value = executiveSummary.metrics.find(item => item.key === metricKey);
      const reason = !value || executiveSummary.amendments === 0 ? "NO_COMPARABLE_AMENDMENTS" : value.coverage === "conflict" || budgetCoverage === "conflict" ? "CONFLICT" : value.coverage !== "confirmed" || budgetCoverage !== "confirmed" || value.amount === null || budgetAmount === null ? "INCOMPLETE_COVERAGE" : budgetAmount <= 0 ? "NO_POSITIVE_BASE" : "CALCULATED";
      return { key: metricKey, coverage: value?.coverage ?? "unavailable", ratePercent: reason === "CALCULATED" ? Number((value.amount / budgetAmount * 100).toFixed(2)) : null, reason };
    }) },
    temporalExecution: { version: 1, year, basis: "CUMULATIVE_PAID_OVER_MONTHLY_DOTATION", series: [
      { key: "mandate", status: "unavailable", reason: "MONTHLY_HISTORY_NOT_MATERIALIZED", points: Array.from({ length: 12 }, (_, index) => ({ month: index + 1, paid: null, budget: null, ratePercent: null, coverage: "unavailable" })) },
      { key: "caucus", status: "unavailable", reason: "COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED", points: [] },
      { key: "chamber", status: "unavailable", reason: "COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED", points: [] },
    ] },
  };
  return { executiveSummary, generatedAt: Date.UTC(2026, 10, 20), partial: key.endsWith("partial") || key.endsWith("empty"), stale: false };
};
test("C05 accepts canonical complete, partial, empty, negative and >100% snapshots", () => {
  for (const key of Object.keys(data)) assert.equal(validBudgetResponse(response(key), Number(key.slice(0, 4))), true, key);
  assert.equal(money(null), "Não disponível"); assert.ok(money(0).includes("0,00")); assert.ok(money(-1).includes("-"));
  assert.ok(data["2026:over100"].funnel.comparisons.some(c => c.ratePercent > 100));
  assert.equal(data["2026:partial"].metrics.find(m => m.key === "paid").amount, null);
  assert.equal(data["2026:complete"].metrics.find(m => m.key === "settled").knownAmount, null);
});
test("C05 rejects ambiguous scope, inconsistent bands, unsupported versions and unsafe money", () => {
  for (const change of [r => r.executiveSummary.year--, r => r.executiveSummary.version++, r => r.executiveSummary.bands.counts.paid++, r => r.executiveSummary.bands.assignments[1].amendment = r.executiveSummary.bands.assignments[0].amendment,
    r => r.executiveSummary.metrics[0].amount = Number.MAX_SAFE_INTEGER, r => r.executiveSummary.metrics.splice(3, 1), r => r.executiveSummary.territory.states[0].metrics[0].amount = 50,
    r => r.executiveSummary.funnel.comparisons[0].denominator = 0, r => r.executiveSummary.funnel.stages[0].amount = 123,
    r => r.generatedAt = Infinity, r => r.executiveSummary.scopeComplete = false]) {
    const r = response("2026:complete"); change(r); assert.equal(validBudgetResponse(r, 2026), false);
  }
  assert.equal(budgetFailure({ code: "functions/permission-denied" }).denied, true);
  assert.equal(budgetFailure(new Error("private-provider-data")).message.includes("private-provider-data"), false);
});
