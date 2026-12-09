import values from '../../tests/fixtures/mandato-budget-data.json';
import houseValues from '../../tests/fixtures/mandato-house-data.json';
import type { BudgetResponse, BudgetSource, BudgetSummary } from '../../lib/mandato-budget-design';
import type { HousePosition } from '../../lib/mandato-house-design';

/** Synthetic C05 fixture for the isolated Stitch TEST preview only. */
export function createStitchTestBudgetSource(): BudgetSource {
  return {
    async unifiedSearch({ filter }) {
      const executiveSummary = structuredClone((values as unknown as Record<string, BudgetSummary>)[`${filter.year}:complete`]);
      const contributions = (key: string) => executiveSummary.metrics.find(metric => metric.key === key)?.contributions ?? [];
      const excess = new Map(contributions('excessIndication').map(item => [item.amendment, item]));
      const gap = new Map(contributions('indicatedNotCommitted').map(item => [item.amendment, item]));
      const attention = [...excess].flatMap(([amendment, excessItem]) => {
        const gapItem = gap.get(amendment);
        const excessAmount = excessItem.coverage === 'confirmed' ? excessItem.amount : null;
        const gapAmount = gapItem?.coverage === 'confirmed' ? gapItem.amount : null;
        const priority = Math.max(excessAmount ?? 0, gapAmount ?? 0);
        return priority > 0 ? [{ amendment, priority,
          excessIndication: { amount: excessAmount, coverage: excessItem.coverage },
          indicatedNotCommitted: { amount: gapAmount, coverage: gapItem?.coverage ?? 'unavailable' as const } }] : [];
      }).sort((a, b) => b.priority - a.priority || a.amendment.localeCompare(b.amendment));
      const points = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, paid: null, budget: null, ratePercent: null, coverage: 'unavailable' as const }));
      const budgetAmount = executiveSummary.metrics.find(metric => metric.key === 'budget')?.amount ?? null;
      const budgetCoverage = executiveSummary.metrics.find(metric => metric.key === 'budget')?.coverage ?? 'unavailable';
      executiveSummary.extensions = {
        version: 2,
        attentionIndications: { version: 1, basis: 'MAX_CONFIRMED_INDIVIDUAL_BALANCE', limit: 5, eligible: attention.length, items: attention.slice(0, 5) },
        ministerialAxes: { version: 1, basis: 'SIOP_BUDGET_ORGAN', options: executiveSummary.ministries.organs.map(({ key, year, code, name }) => ({ key, year: year!, code: code!, name: name! })), unclassifiedAmendments: executiveSummary.ministries.unclassifiedAmendments },
        budgetStageProgress: { version: 1, basis: 'DOTATION', stages: ['budget', 'indications', 'committed', 'paid'].map(key => {
          const value = executiveSummary.metrics.find(metric => metric.key === key);
          const reason = !value || executiveSummary.amendments === 0 ? 'NO_COMPARABLE_AMENDMENTS' : value.coverage === 'conflict' || budgetCoverage === 'conflict' ? 'CONFLICT' : value.coverage !== 'confirmed' || budgetCoverage !== 'confirmed' || value.amount === null || budgetAmount === null ? 'INCOMPLETE_COVERAGE' : budgetAmount <= 0 ? 'NO_POSITIVE_BASE' : 'CALCULATED';
          return { key, coverage: value?.coverage ?? 'unavailable', ratePercent: reason === 'CALCULATED' ? Number((value!.amount! / budgetAmount! * 100).toFixed(2)) : null, reason };
        }) },
        temporalExecution: { version: 1, year: filter.year, basis: 'CUMULATIVE_PAID_OVER_MONTHLY_DOTATION', series: [
          { key: 'mandate', status: 'unavailable', reason: 'MONTHLY_HISTORY_NOT_MATERIALIZED', points },
          { key: 'caucus', status: 'unavailable', reason: 'COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED', points: [] },
          { key: 'chamber', status: 'unavailable', reason: 'COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED', points: [] },
        ] },
      };
      return { executiveSummary, generatedAt: Date.UTC(filter.year, 10, 20, 14), partial: false, stale: false } satisfies BudgetResponse;
    },
    async housePosition({ year }) {
      const catalog = houseValues as unknown as Record<string, HousePosition>;
      return structuredClone(catalog[year === 2026 ? 'complete' : 'historical']);
    },
  };
}
