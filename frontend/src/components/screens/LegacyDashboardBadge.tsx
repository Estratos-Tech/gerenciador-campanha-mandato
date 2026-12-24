import type { ReactNode } from "react";
import "./LegacyDashboardStatus.css";

export type LegacyDashboardTone =
  "primary" | "violet" | "success" | "warning" | "critical" | "neutral";

export function LegacyDashboardBadge({
  tone,
  children,
}: {
  tone: LegacyDashboardTone;
  children: ReactNode;
}) {
  return (
    <span className="legacy-dashboard-badge" data-tone={tone}>
      {children}
    </span>
  );
}
