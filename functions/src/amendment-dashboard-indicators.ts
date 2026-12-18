import { createHash } from "node:crypto";
import type { SavedDashboardSummary } from "./amendment-dashboard";

type Summary = Pick<SavedDashboardSummary, "metrics" | "amendments" | "scopeComplete" | "year">;
type MetricKey = "budget" | "indications" | "committed" | "paid";
const cents = (value: number) => {
  const amount = Math.round(value * 100);
  if (!Number.isFinite(value) || !Number.isSafeInteger(amount))
    throw Error("Base comparável acima da precisão segura.");
  return amount;
};

/** Compare only the same, individually confirmed amendments; never divide unrelated subtotals. */
export function comparableDashboardPair(summary: Summary, base: MetricKey, key: MetricKey) {
  const denominator = new Map(
    summary.metrics
      .find((metric) => metric.key === base)
      ?.contributions.map((item) => [item.amendment, item]) ?? [],
  );
  const amendments: string[] = [];
  let numerator = 0,
    total = 0;
  for (const item of summary.metrics.find((metric) => metric.key === key)?.contributions ?? []) {
    const other = denominator.get(item.amendment);
    if (
      item.coverage !== "confirmed" ||
      other?.coverage !== "confirmed" ||
      item.amount === null ||
      other.amount === null
    )
      continue;
    numerator += cents(item.amount);
    total += cents(other.amount);
    if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(total))
      throw Error("Base comparável acima da precisão segura.");
    amendments.push(item.amendment);
  }
  amendments.sort();
  const coverage = !amendments.length
    ? ("unavailable" as const)
    : summary.scopeComplete && amendments.length === summary.amendments
      ? ("confirmed" as const)
      : ("partial" as const);
  return {
    base,
    key,
    amendments,
    total: summary.amendments,
    coverage,
    numerator: amendments.length ? numerator / 100 : null,
    denominator: amendments.length ? total / 100 : null,
    ratePercent:
      amendments.length && total > 0 ? Number(((numerator / total) * 100).toFixed(2)) : null,
  };
}
export function comparableDashboardExecution(summary: Summary) {
  const payment = comparableDashboardPair(summary, "committed", "paid");
  return {
    version: 1 as const,
    basis: "MATCHED_CONFIRMED_AMENDMENTS" as const,
    stages: (["budget", "indications", "committed", "paid"] as const).map((key) =>
      comparableDashboardPair(summary, "budget", key),
    ),
    retention: {
      ...payment,
      ratePercent:
        payment.ratePercent === null
          ? null
          : Number(
              (
                (Math.max(0, payment.denominator! - payment.numerator!) / payment.denominator!) *
                100
              ).toFixed(2),
            ),
    },
  };
}

export type DashboardObservation = {
  year: number;
  month: number;
  observedAt: number;
  revision: string;
  cohortHash: string;
  amendments: number;
  total: number;
  budget: number;
  paid: number;
  ratePercent: number;
  coverage: "confirmed" | "partial";
};
export function dashboardObservation(
  summary: Summary,
  observedAt: number,
  revision: string,
): DashboardObservation | null {
  if (
    !Number.isFinite(observedAt) ||
    observedAt <= 0 ||
    !Number.isFinite(new Date(observedAt).getTime()) ||
    !revision
  )
    return null;
  const date = new Date(observedAt);
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = Number(local.find((item) => item.type === "year")?.value),
    month = Number(local.find((item) => item.type === "month")?.value);
  // A fresh read of an old exercise cannot manufacture its historical monthly positions.
  if (year !== summary.year) return null;
  const pair = comparableDashboardPair(summary, "budget", "paid");
  if (pair.ratePercent === null || pair.coverage === "unavailable") return null;
  return {
    year,
    month,
    observedAt,
    revision,
    cohortHash: createHash("sha256").update(JSON.stringify(pair.amendments)).digest("hex"),
    amendments: pair.amendments.length,
    total: pair.total,
    budget: pair.denominator!,
    paid: pair.numerator!,
    ratePercent: pair.ratePercent,
    coverage: pair.coverage,
  };
}
function validObservation(value: unknown, year: number): value is DashboardObservation {
  if (!value || typeof value !== "object") return false;
  const item = value as DashboardObservation;
  if (
    item.year !== year ||
    !Number.isInteger(item.month) ||
    item.month < 1 ||
    item.month > 12 ||
    !/^[a-f0-9]{64}$/.test(item.cohortHash) ||
    !Number.isInteger(item.amendments) ||
    item.amendments <= 0 ||
    !Number.isInteger(item.total) ||
    item.total < item.amendments ||
    typeof item.revision !== "string" ||
    !item.revision ||
    !["confirmed", "partial"].includes(item.coverage) ||
    !Number.isFinite(item.observedAt) ||
    item.observedAt <= 0 ||
    !Number.isFinite(new Date(item.observedAt).getTime()) ||
    !Number.isFinite(item.budget) ||
    item.budget <= 0 ||
    !Number.isFinite(item.paid) ||
    !Number.isFinite(item.ratePercent)
  )
    return false;
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(item.observedAt));
  return (
    Number(local.find((p) => p.type === "year")?.value) === year &&
    Number(local.find((p) => p.type === "month")?.value) === item.month &&
    Math.abs(item.ratePercent - Number(((item.paid / item.budget) * 100).toFixed(2))) < 0.001
  );
}
/** At most one actual observation per month; published atomically with the saved revision. */
export function mergeDashboardObservations(
  previous: unknown,
  current: DashboardObservation | null,
  year: number,
) {
  const byMonth = new Map<number, DashboardObservation>();
  for (const point of [
    ...(Array.isArray(previous) ? previous : []),
    ...(current ? [current] : []),
  ]) {
    if (
      validObservation(point, year) &&
      (!byMonth.has(point.month) || byMonth.get(point.month)!.observedAt <= point.observedAt)
    )
      byMonth.set(point.month, point);
  }
  return [...byMonth.values()].sort((a, b) => a.month - b.month);
}
export function enrichDashboard<T extends SavedDashboardSummary>(
  summary: T,
  observedAt: number,
  revision: string,
  previous: unknown = [],
) {
  const current = dashboardObservation(summary, observedAt, revision);
  const observations = mergeDashboardObservations(previous, current, summary.year);
  // Different amendment cohorts remain isolated instead of producing a misleading curve.
  const cohort = current?.cohortHash ?? observations.at(-1)?.cohortHash;
  const points = observations.filter((point) => point.cohortHash === cohort);
  return {
    ...summary,
    extensions: {
      ...summary.extensions,
      comparableExecution: comparableDashboardExecution(summary),
      observedExecution: {
        version: 1 as const,
        basis: "OBSERVED_SAVED_SNAPSHOTS" as const,
        points,
        excludedMonths: observations
          .filter((point) => point.cohortHash !== cohort)
          .map((point) => point.month),
      },
    },
  };
}
