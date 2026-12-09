import houseValues from "./mandato-house-data.json";
import type { HousePosition } from "../../lib/mandato-house-design";
import values from "./mandato-budget-data.json";
import type { BudgetResponse, BudgetSource, BudgetSummary } from "../../lib/mandato-budget-design";
export function createBudgetFixture(scenario = "") {
  let reads = 0;
  const source: BudgetSource = {
    async housePosition(input) {
      await new Promise(resolve => setTimeout(resolve, scenario === "house-slow" && input.year === 2026 ? 800 : 60));
      if (scenario === "house-error") throw new Error("synthetic-private-provider-detail");
      if (scenario === "house-denied") throw { reason: "ACTION_FORBIDDEN" };
      const variant = input.year !== 2026 ? "historical" : scenario === "house-unavailable" || scenario === "partial" || scenario === "empty" ? "unavailable" : scenario === "house-zero" ? "zero" : scenario === "house-over100" ? "over100" : scenario === "house-tie" ? "tie" : "complete";
      const value = structuredClone((houseValues as unknown as Record<string, HousePosition>)[variant]);
      if (scenario === "house-malformed") value.rank = 0;
      if (scenario === "house-bad-provenance") value.provenance!.archive.url = "https://example.invalid/private";
      return value;
    },
    async unifiedSearch(input) {
    reads++;
    await new Promise(resolve => setTimeout(resolve, scenario === "year-race" && input.filter.year === 2026 ? 800 : scenario === "slow" ? 500 : 60));
    if (["AUTH_REQUIRED", "ACTION_FORBIDDEN", "read-error"].includes(scenario)) throw { reason: scenario };
    const kind = ["partial", "empty", "over100", "negative"].includes(scenario) ? scenario : "complete";
    const executiveSummary = structuredClone((values as unknown as Record<string, BudgetSummary>)[`${input.filter.year}:${kind}`]);
    if (scenario === "malformed") executiveSummary.bands.counts.paid++;
    return { executiveSummary, generatedAt: scenario === "empty" ? null : Date.UTC(input.filter.year, 10, 20, 14), partial: kind === "partial" || kind === "empty", stale: scenario === "stale" } satisfies BudgetResponse;
  } };
  return { source, currentYear: 2026, metrics: () => ({ reads }) };
}
