import type { AmendmentContext, AmendmentSearch, HousePosition as OfficialHousePosition } from "./backend/amendments";
import type { SummaryPage } from "@/components/screens/AmendmentsConnectedViews";

export const budgetFreshTime = 15 * 60_000;
export const firstBudgetYear = "2026";
export const initialSummaryFilters = {
  query: "", status: "all", program: "", organ: "", ufs: [], municipalities: [], onlyConflict: false, tracked: null,
};
export type BudgetFirstRead = {
  uid: string; tenant: string; policy: number; member: number; context: AmendmentContext; checkedAt: number;
} & ({ mode: "dashboard"; data: AmendmentSearch; housePosition?: OfficialHousePosition } | { mode: "consultation"; data: SummaryPage });
