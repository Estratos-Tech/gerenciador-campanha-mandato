import type { SummaryPage } from "@/components/screens/AmendmentsConnectedViews";
import { amendmentsCall, savedDashboard, type AmendmentContext } from "./backend/amendments";
import { budgetFreshTime } from "./budget-first-read";

export function budgetContextOptions(scope: unknown[], tenantId: string) {
  return {
    queryKey: [...scope, "context", "saved"],
    staleTime: 5 * 60_000,
    queryFn: () => amendmentsCall<AmendmentContext>(tenantId, "context", { savedOnly: true }),
  };
}

export function budgetDashboardOptions(dataScope: unknown[], tenantId: string, year: number) {
  return {
    queryKey: [...dataScope, "dashboard", year],
    staleTime: budgetFreshTime,
    gcTime: budgetFreshTime,
    queryFn: () => savedDashboard(tenantId, year),
  };
}

export function budgetSummaryOptions(dataScope: unknown[], tenantId: string, years: number[], filters: object, page: number) {
  return {
    queryKey: [...dataScope, "summaries", years.join(","), filters, page],
    staleTime: budgetFreshTime,
    gcTime: budgetFreshTime,
    queryFn: () => amendmentsCall<SummaryPage>(tenantId, "searchSummaries", { years, page, filter: filters }),
  };
}
