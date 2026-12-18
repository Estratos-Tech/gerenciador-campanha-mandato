import type { AmendmentSearch, BudgetSummary, HousePosition as OfficialPosition, Coverage } from "./backend/amendments";
import type { BudgetResponse, HousePosition, BandKey, BudgetMetric } from "./budgetDashboardData";

const metricKeys = ["budget", "indications", "committed", "paid"] as const;
const bands: BandKey[] = ["conflict", "paid", "committed_unpaid", "budget_uncommitted", "unconfirmed"];
const safeCoverage = (value: string): Coverage =>
  value === "confirmed" || value === "partial" || value === "conflict" ? value : "unavailable";
const safeNumber = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value) ? value : null;
const known = (metric: { amount: number | null; knownAmount?: number | null } | undefined) =>
  safeNumber(metric?.amount ?? metric?.knownAmount);

export function adaptBudgetSearch(year: number, search: AmendmentSearch): BudgetResponse {
  const source: BudgetSummary = search.executiveSummary;
  const organByAmendment = new Map<string, BudgetSummary["ministries"]["organs"][number]>();
  for (const organ of source.ministries.organs) {
    for (const item of organ.contributions) if (!organByAmendment.has(item.amendment)) organByAmendment.set(item.amendment, organ);
  }
  // The C05 aggregate covers the whole server filter even when this response has one page.
  // No title or locality is inferred from a payment or a beneficiary.
  const metrics: BudgetMetric[] = metricKeys.map(key => {
    const metric = source.metrics.find(item => item.key === key);
    return {
      key, amount: safeNumber(metric?.amount), knownAmount: safeNumber(metric?.knownAmount),
      coverage: safeCoverage(metric?.coverage ?? "unavailable"),
      contributions: (metric?.contributions ?? []).map(item => ({
        amendment: item.amendment,
        organKey: organByAmendment.get(item.amendment)?.key ?? "unclassified",
        organName: organByAmendment.get(item.amendment)?.name ?? "Órgão não classificado",
        title: `Emenda ${item.amendment}`, municipality: "", uf: "",
        amount: safeNumber(item.amount), coverage: safeCoverage(item.coverage),
      })),
    };
  });
  const contribution = (key: string, amendment: string) => metrics.find(metric => metric.key === key)
    ?.contributions.find(item => item.amendment === amendment)?.amount ?? null;
  const assignments = source.bands.assignments.map(item => {
    const organ = organByAmendment.get(item.amendment);
    return {
      amendment: item.amendment, title: `Emenda ${item.amendment}`,
      organKey: organ?.key ?? "unclassified", organName: organ?.name ?? "Órgão não classificado",
      organShortName: organ?.name ?? "Não classificado", municipality: "", uf: "",
      band: bands.includes(item.band as BandKey) ? item.band as BandKey : "unconfirmed" as BandKey,
      coverage: "unavailable" as Coverage,
      budget: contribution("budget", item.amendment), committed: contribution("committed", item.amendment),
      paid: contribution("paid", item.amendment),
    };
  });
  const temporalSeries = source.extensions.temporalExecution.series;
  const temporalAvailable = temporalSeries.some(series => series.status === "available" && series.points.some(point => point.ratePercent !== null));
  const observedPoints = source.extensions.observedExecution?.points ?? [];
  const useObserved = !temporalAvailable && observedPoints.length > 0;
  const comparable = source.extensions.comparableExecution;
  const months = Array.from({ length: 12 }, (_, index) => index + 1);
  return {
    year, generatedAt: search.generatedAt, partial: search.partial, stale: search.stale,
    executiveSummary: {
      amendments: source.amendments, scopeComplete: source.scopeComplete, metrics,
      bands: {
        counts: Object.fromEntries(bands.map(band => [band, source.bands.counts[band] ?? 0])) as Record<BandKey, number>,
        assignments,
        committedAwaitingPayment: {
          amount: null,
          coverage: "unavailable",
        },
      },
      ministries: { organs: source.ministries.organs.map(organ => ({
        year: organ.year, code: organ.code, key: organ.key, name: organ.name, shortName: organ.name,
        amendmentCount: organ.amendments, amendmentCodes: organ.contributions.map(item => item.amendment),
        metrics: metricKeys.map(key => {
          const item = organ.metrics.find(metric => metric.key === key);
          return { key, amount: safeNumber(item?.amount), knownAmount: safeNumber(item?.knownAmount), coverage: safeCoverage(item?.coverage ?? "unavailable") };
        }),
      })) },
      municipalTerritory: { municipalities: source.municipalTerritory.municipalities.map(place => ({
        uf: place.uf, municipality: place.municipality, paidPct: 0, committedPct: 0, analysisPct: 0,
        metrics: metricKeys.filter(key => key !== "budget").map(key => {
          const item = place.metrics.find(metric => metric.key === key);
          return { key, amount: safeNumber(item?.amount), knownAmount: safeNumber(item?.knownAmount), coverage: safeCoverage(item?.coverage ?? "unavailable") };
        }),
      })) },
      extensions: {
        ministerialAxes: { options: source.extensions.ministerialAxes.options.map(option => ({ ...option, shortName: option.name })) },
        retention: comparable ? {
          ratePercent: safeNumber(comparable.retention.ratePercent), comparableAmendments: comparable.retention.amendments.length,
          totalAmendments: comparable.retention.total, partial: comparable.retention.coverage !== "confirmed",
        } : undefined,
        budgetStageProgress: { stages: (comparable ? comparable.stages : source.extensions.budgetStageProgress.stages).map(stage => ({
          key: stage.key as (typeof metricKeys)[number], coverage: safeCoverage(stage.coverage),
          ratePercent: safeNumber(stage.ratePercent), reason: stage.ratePercent !== null ? "CALCULATED" as const : "UNAVAILABLE" as const,
          numerator: "numerator" in stage ? safeNumber(stage.numerator) : undefined,
          denominator: "denominator" in stage ? safeNumber(stage.denominator) : undefined,
          comparableAmendments: "amendments" in stage ? stage.amendments.length : undefined,
          totalAmendments: "total" in stage ? stage.total : undefined,
          partial: stage.coverage !== "confirmed", label: stage.key,
        })) },
        temporalExecution: { available: temporalAvailable || useObserved, observed: useObserved,
          excludedMonths: source.extensions.observedExecution?.excludedMonths ?? [],
          reason: temporalAvailable ? "MONTHLY_HISTORY_MATERIALIZED" : "MONTHLY_HISTORY_NOT_MATERIALIZED",
          series: months.map(month => {
            const observation = observedPoints.find(point => point.month === month);
            return {
              month: ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"][month - 1],
              mandato: useObserved ? safeNumber(observation?.ratePercent) : safeNumber(temporalSeries.find(item => item.key === "mandate")?.points.find(point => point.month === month)?.ratePercent),
              bancada: safeNumber(temporalSeries.find(item => item.key === "caucus")?.points.find(point => point.month === month)?.ratePercent),
              camara: safeNumber(temporalSeries.find(item => item.key === "chamber")?.points.find(point => point.month === month)?.ratePercent),
              observedAt: useObserved ? observation?.observedAt : undefined,
              comparableAmendments: useObserved ? observation?.amendments : undefined,
            };
          }),
        },
        attentionIndications: { eligible: source.extensions.attentionIndications.eligible,
          items: source.extensions.attentionIndications.items.map(item => ({
            ...item, title: `Emenda ${item.amendment}`,
            organName: organByAmendment.get(item.amendment)?.name ?? "Órgão não classificado",
          })),
        },
      },
    },
  };
}

export function adaptHousePosition(year: number, position: OfficialPosition | undefined): HousePosition {
  return {
    year, status: position?.status === "available" && position.coverage === "confirmed" ? "available" : position?.status === "available" && position.coverage === "partial" ? "partial" : "unavailable",
    message: position?.message,
    sourcePublishedAt: position?.sourcePublishedAt,
    houseAveragePaid: position?.houseAveragePaid ?? null,
    stateAveragePaid: position?.stateAveragePaid ?? null,
    rank: position?.rank ?? 0, totalDeputies: position?.totalDeputies ?? 0,
    paidPercentage: position?.paidPercentage ?? null,
    houseAveragePercentage: position?.houseAveragePercentage ?? null,
    stateAveragePercentage: position?.stateAveragePercentage ?? null,
    committedAwaitingPayment: position?.committedAwaitingPayment ?? 0,
    scenario: position?.status === "available" && (position.coverage === "confirmed" || position.coverage === "partial") && position.scenario && position.rank !== null ? {
      rank: position.scenario.rank, gain: position.rank - position.scenario.rank,
    } : null,
  };
}
