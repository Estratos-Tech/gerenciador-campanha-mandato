import { object, type Wire } from "../../lib/mandato-workbench";
import { money, coverageLabels } from "../../lib/mandato-budget-design";
/** Presentation only. Never derives a total, mixes stages or promotes a known subtotal. */
export function presentMetric(budget: unknown, key: string) {
  const metric =
    object(budget) && Array.isArray(budget.metrics)
      ? budget.metrics.find((v) => object(v) && v.key === key)
      : undefined;
  if (!object(metric)) return { value: "—", label: "Não disponível", coverage: "unavailable" };
  if (metric.coverage === "conflict")
    return { value: "—", label: "Em conflito", coverage: "conflict" };
  if (
    metric.coverage === "confirmed" &&
    typeof metric.amount === "number" &&
    Number.isFinite(metric.amount)
  )
    return { value: money(metric.amount), label: coverageLabels.confirmed, coverage: "confirmed" };
  if (
    metric.coverage === "partial" &&
    typeof metric.knownAmount === "number" &&
    Number.isFinite(metric.knownAmount)
  )
    return {
      value: money(metric.knownAmount),
      label: "Subtotal conhecido · parcial",
      coverage: "partial",
    };
  return {
    value: "—",
    label:
      metric.coverage === "partial" ? "Cobertura parcial · valor indisponível" : "Não disponível",
    coverage: metric.coverage === "partial" ? "partial" : "unavailable",
  };
}
export function briefBudget(facts: unknown): Wire {
  return object(facts) && object(facts.budget) ? facts.budget : {};
}
