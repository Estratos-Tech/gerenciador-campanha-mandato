import type { ReportObservation } from "./amendment-report-projection";
import type { AmendmentProgramIdentity } from "./amendment-program";
import type { AmendmentFinancialProjection } from "./amendment-financial-summary";
export type Row = ReportObservation & { payment: boolean; rp?: string };
export type Unified = {
  id: string;
  amendment: string;
  rows: Row[];
  paymentStatus: string;
  paid: number | null;
  committed: number | null;
  settled: number | null;
  financial?: AmendmentFinancialProjection;
  programIdentities?: AmendmentProgramIdentity[];
  essential: {
    year: number;
    rp: string | null;
    budgetUnits: string[];
    beneficiaries: string[];
    [key: string]: unknown;
  };
  conflicts: { id: string; title?: string }[];
  budgetSituation?: { title: string; description: string };
  reallocations?: { requestId: string; date: string; destinations: string[] }[];
};
export type AmendmentDetails = { row?: Unified; rows: Row[]; financial?: AmendmentFinancialProjection };
