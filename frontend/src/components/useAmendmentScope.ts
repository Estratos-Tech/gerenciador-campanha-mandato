"use client";

import { useQuery } from "@tanstack/react-query";
import { useMandato } from "./MandatoProvider";
import {
  amendmentsCall,
  type AmendmentContext,
} from "@/lib/backend/amendments";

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
    queryKey: [...scope, "context", "saved"],
    enabled: Boolean(tenantId),
    staleTime: 5 * 60_000,
    queryFn: () =>
      amendmentsCall<AmendmentContext>(tenantId, "context", {
        savedOnly: true,
      }),
  });
  return {
    tenantId,
    scope,
    dataScope: [...scope, context.data?.identityKey],
    context,
  };
}
