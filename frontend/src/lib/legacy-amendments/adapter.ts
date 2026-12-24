import type { AmendmentRow } from "../backend/amendments";
import type { Row, Unified } from "./amendments-types";
import type { AmendmentFinancialProjection } from "./amendment-financial-summary";
import type { AmendmentProgramIdentity } from "./amendment-program";

/** Completes optional fields of old snapshots without changing published facts. */
export function legacyAmendment(row: AmendmentRow): Unified {
  const keys = [
    "budget",
    "indications",
    "proposals",
    "committed",
    "paidInYear",
    "remainsPaid",
    "paid",
    "withoutCommitment",
    "withoutIndication",
    "excessIndication",
    "indicatedNotCommitted",
  ];
  const financial =
    row.financial &&
    ({
      amendment: row.amendment,
      paidIncludesRemains: true,
      reconciliationAlert: null,
      sourceCoverage: [],
      ...row.financial,
      metrics: Object.fromEntries(
        keys.map((key) => {
          const metric = row.financial!.metrics[key];
          return [
            key,
            {
              formula: "Método não preservado neste retrato.",
              included: [],
              excluded: [],
              ...metric,
              amount: metric?.amount ?? null,
              coverage: metric?.coverage || "unavailable",
            },
          ];
        }),
      ),
    } as AmendmentFinancialProjection);
  return {
    ...row,
    id: row.amendment,
    settled: null,
    financial,
    essential: { budgetUnits: [], ...row.essential },
    rows: row.rows.map((r) => ({ ...r, amendment: row.amendment, payment: false, ...r })) as Row[],
    programIdentities: row.programIdentities as AmendmentProgramIdentity[],
  };
}
