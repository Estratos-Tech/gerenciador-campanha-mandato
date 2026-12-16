import { prototypeAmendment } from "./amendment-prototype-model";
import type { Unified } from "./amendments-types";

export function summarizeAmendment(row: Unified, now: Date) {
  const v = prototypeAmendment(row, [], now);
  const areas = [
    ...new Set(row.rows.map((r) => r.budgetUnit?.slice(0, 2)).filter(Boolean)),
  ];
  const sectors: Record<string, string> = {
    "36": "Saúde",
    "55": "Assistência social",
    "26": "Educação",
  };
  return {
    sector:
      areas.length === 1
        ? sectors[areas[0]!] || "Execução geral"
        : "Execução geral",
    modality: v.modality,
    deadlineLabel: v.deadlineLabel,
    linked: v.linked,
    identities: v.identities,
    actions: v.actions,
    units: v.units,
    metrics: v.metrics,
    proposal: { label: v.proposal.label },
    warningBadges: v.warningBadges,
    cardTone: v.cardTone,
    summary: v.summary,
    kicker: v.kicker,
    title: v.title,
    coverageCode: v.coverageCode,
    coverage: v.coverage,
    reconciliationAlert: row.financial?.reconciliationAlert ?? null,
  };
}
export type CardSummary = ReturnType<typeof summarizeAmendment>;
