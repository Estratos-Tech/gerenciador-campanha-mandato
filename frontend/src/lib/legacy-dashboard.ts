import type { BudgetSummary, Coverage } from "./backend/amendments";

export const legacyStageDefinitions = [
  { key: "paid", label: "Com algum pagamento", tone: "success" },
  { key: "committed", label: "Empenhada, sem pagamento", tone: "violet" },
  { key: "budget", label: "Dotada, sem empenho", tone: "warning" },
  { key: "zero", label: "Sem valor positivo nas etapas", tone: "primary" },
  {
    key: "unavailable",
    label: "Sem confirmação para classificar",
    tone: "neutral",
  },
] as const;

/** Same precedence as the retired dashboard's amendmentExecutionStages.
 * Contributions describe the entire authorized scope, including later pages.
 */
export function legacyExecutionStages(
  summary: Pick<BudgetSummary, "amendments" | "metrics" | "bands">,
) {
  const keys = ["budget", "committed", "paid"] as const;
  const amounts = keys.map(
    (key) =>
      new Map(
        (
          summary.metrics.find((metric) => metric.key === key)?.contributions ??
          []
        ).map((item) => [
          item.amendment,
          item.coverage === "confirmed" &&
          typeof item.amount === "number" &&
          Number.isFinite(item.amount) &&
          item.amount >= 0
            ? item.amount
            : null,
        ]),
      ),
  );
  const codes = new Set([
    ...summary.bands.assignments.map((item) => item.amendment),
    ...amounts.flatMap((values) => [...values.keys()]),
  ]);
  const counts = { paid: 0, committed: 0, budget: 0, zero: 0, unavailable: 0 };
  for (const code of codes) {
    const [budget, committed, paid] = amounts.map(
      (values) => values.get(code) ?? null,
    );
    if (budget === null || committed === null || paid === null)
      counts.unavailable++;
    else if (paid > 0) counts.paid++;
    else if (committed > 0) counts.committed++;
    else if (budget > 0) counts.budget++;
    else counts.zero++;
  }
  const total = Math.max(summary.amendments, codes.size);
  counts.unavailable += total - codes.size;
  return { counts, total, classified: total - counts.unavailable };
}

export function legacyCoverageTone(coverage: Coverage | undefined) {
  return coverage === "confirmed"
    ? "success"
    : coverage === "conflict"
      ? "critical"
      : "neutral";
}

/** Independent comparisons, as in rankIndicationPressure; zero is not an alert. */
export function legacyAttentionItems<
  T extends {
    amendment: string;
    excessIndication: { amount: number | null; coverage: Coverage };
    indicatedNotCommitted: { amount: number | null; coverage: Coverage };
  },
>(items: T[]) {
  const confirmed = (metric: T["excessIndication"]) =>
    metric.coverage === "confirmed" &&
    typeof metric.amount === "number" &&
    Number.isFinite(metric.amount) &&
    metric.amount > 0
      ? metric.amount
      : null;
  return items
    .map((item) => ({
      ...item,
      aboveBudget: confirmed(item.excessIndication),
      notCommitted: confirmed(item.indicatedNotCommitted),
    }))
    .filter((item) => item.aboveBudget !== null || item.notCommitted !== null)
    .sort(
      (a, b) =>
        Math.max(b.aboveBudget ?? 0, b.notCommitted ?? 0) -
          Math.max(a.aboveBudget ?? 0, a.notCommitted ?? 0) ||
        a.amendment.localeCompare(b.amendment),
    );
}
