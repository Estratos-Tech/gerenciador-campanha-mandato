"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useMandato } from "./MandatoProvider";
import { PageRefreshProvider } from "./PageRefreshProvider";
import { BudgetPdfExportProvider } from "./BudgetPdfExportProvider";

function QueryScope({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 0, gcTime: 5 * 60_000, retry: false } } }));
  return <QueryClientProvider client={client}><PageRefreshProvider><BudgetPdfExportProvider>{children}</BudgetPdfExportProvider></PageRefreshProvider></QueryClientProvider>;
}

export function ScopedQueryProvider({ children }: { children: ReactNode }) {
  const { user, accessContext, navigationContext, sessionRevoked, supportToken } = useMandato();
  const scope = JSON.stringify([
    user?.uid,
    accessContext?.workspace?.tenantId,
    accessContext?.workspace?.authorizationMode,
    navigationContext?.policyRevision,
    navigationContext?.memberRevision,
    navigationContext?.destinationIds.slice().sort(),
    navigationContext?.effectivePermissionIds.slice().sort(),
    sessionRevoked,
    supportToken,
  ]);
  return <QueryScope key={scope}>{children}</QueryScope>;
}
