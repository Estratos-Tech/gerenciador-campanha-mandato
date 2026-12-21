"use client";

import { useQuery } from "@tanstack/react-query";
import { useMandato } from "./MandatoProvider";
import { budgetContextOptions } from "@/lib/budget-query-options";

/** Dashboard, consultation and saved details share one authorized, memory-only context. */
export function useAmendmentScope() {
  const { user, accessContext, navigationContext } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId ?? "";
  const scope = [
    "amendments",
    user?.uid,
    tenantId,
    navigationContext?.policyRevision,
    navigationContext?.memberRevision,
  ];
  const context = useQuery({
    ...budgetContextOptions(scope, tenantId),
    enabled: Boolean(tenantId),
  });
  return {
    tenantId,
    scope,
    dataScope: [...scope, context.data?.identityKey],
    context,
  };
}
