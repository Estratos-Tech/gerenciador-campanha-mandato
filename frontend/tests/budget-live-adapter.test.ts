import test from "node:test";
import assert from "node:assert/strict";
import { adaptBudgetSearch, adaptHousePosition } from "../src/lib/budgetLiveAdapter";
import type { AmendmentSearch } from "../src/lib/backend/amendments";

test("o dashboard não promove subtotal parcial, série ausente ou saldo derivado a fato confirmado", () => {
  const search: AmendmentSearch = {
    rows: [], page: 1, total: 1, hasMore: false, cacheStatus: "partial", generatedAt: null,
    partial: true, stale: false, sources: [],
    executiveSummary: {
      amendments: 1, scopeComplete: false,
      metrics: [{ key: "paid", amount: null, knownAmount: 100, coverage: "partial",
        contributions: [{ amendment: "202641200018", amount: 100, coverage: "confirmed" }] }],
      bands: { counts: { conflict: 0, paid: 0, committed_unpaid: 0, budget_uncommitted: 0, unconfirmed: 1 },
        assignments: [{ amendment: "202641200018", band: "unconfirmed" }] },
      ministries: { organs: [{ key: "2026:36000", year: 2026, code: "36000", name: "Ministério da Saúde",
        amendments: 1, metrics: [{ key: "paid", amount: null, knownAmount: 100, coverage: "partial" }],
        contributions: [{ amendment: "202641200018" }] }] },
      municipalTerritory: { municipalities: [] },
      extensions: { ministerialAxes: { options: [{ key: "2026:36000", code: "36000", name: "Ministério da Saúde" }] },
        budgetStageProgress: { stages: [] },
        temporalExecution: { series: [{ key: "mandate", status: "unavailable", reason: "MONTHLY_HISTORY_NOT_MATERIALIZED",
          points: [{ month: 1, ratePercent: null }] }] },
        attentionIndications: { eligible: 0, items: [] } },
    },
  };
  const data = adaptBudgetSearch(2026, search);
  assert.equal(data.generatedAt, null);
  assert.equal(data.executiveSummary.metrics.find(item => item.key === "paid")?.amount, null);
  assert.equal(data.executiveSummary.metrics.find(item => item.key === "paid")?.knownAmount, 100);
  assert.equal(data.executiveSummary.bands.committedAwaitingPayment.amount, null);
  assert.equal(data.executiveSummary.extensions.temporalExecution.available, false);
  assert.deepEqual(data.executiveSummary.ministries.organs[0].amendmentCodes, ["202641200018"]);
  const partialPosition = adaptHousePosition(2026, { year: 2026, status: "available", coverage: "partial", rank: 4,
    totalDeputies: 513, paidPercentage: 20, houseAveragePercentage: 30, stateAveragePercentage: 25,
    committedAwaitingPayment: 100, scenario: { rank: 2 }, message: "Parcial", sourcePublishedAt: null });
  assert.equal(partialPosition.status, "partial");
  assert.equal(partialPosition.rank, 4);
  assert.equal(partialPosition.scenario, null);
});
