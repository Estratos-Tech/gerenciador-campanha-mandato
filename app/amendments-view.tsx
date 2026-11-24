"use client";
import { AmendmentsDashboard } from "./amendments-dashboard";
export { AmendmentResultCard } from "./amendment-result-card";

/** The existing authenticated shell supplies the authorized tenant. */
export function AmendmentsView({
  tenantId,
  defaultName,
  cacheUserId,
}: {
  tenantId: string;
  defaultName: string;
  defaultAuthorCode?: string;
  cacheUserId?: string;
}) {
  return (
    <AmendmentsDashboard
      key={`${cacheUserId || "preview"}:${tenantId}`}
      tenantId={tenantId}
      defaultName={defaultName}
      cacheUserId={cacheUserId}
    />
  );
}
