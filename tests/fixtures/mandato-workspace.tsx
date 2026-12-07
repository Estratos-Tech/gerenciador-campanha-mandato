import { ContractWorkspace, workbenchDestinations } from "../../app/workbench/workspace";
import { hasGrant, scopeKey, type ContractSource, type WorkbenchScope } from "../../lib/mandato-workbench";
import { useSyncExternalStore } from "react";
import { LegislativeProductionDesign } from "../../app/legislative/production-page";
import type { LegislativeSource, LegislativeScope } from "../../lib/mandato-legislative-design";
import { BudgetPageDesign } from "../../app/budget/budget-page";
import type { BudgetSource, BudgetScope } from "../../lib/mandato-budget-design";
import { TrackingPageDesign } from "../../app/tracking/tracking-page";
import { IntegrationsPage } from "../../app/integrations/integrations-page";
import type { TrackingScope, TrackingSource } from "../../lib/mandato-tracking-design";
import type { IntegrationScope, IntegrationSource } from "../../lib/mandato-integrations-design";

function subscribe(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener("prime:navigate", notify);
  return () => { window.removeEventListener("popstate", notify); window.removeEventListener("prime:navigate", notify); };
}
// Only implemented synthetic workspace destinations. No platform administration grant.
export function WorkspacePreview({ trackingSource, trackingScope, integrationSource, integrationScope, budgetSource, budgetScope, legislativeSource, legislativeScope, contractSource, contractScope }: {
  contractSource?: ContractSource; contractScope?: WorkbenchScope;
  legislativeSource?: LegislativeSource; legislativeScope?: LegislativeScope;
  budgetSource?: BudgetSource; budgetScope?: BudgetScope;
  trackingSource: TrackingSource; trackingScope: TrackingScope; integrationSource: IntegrationSource; integrationScope: IntegrationScope;
}) {
  const path = useSyncExternalStore(subscribe, () => location.pathname);
  const navigationPaths = [
    ...(contractSource && contractScope ? workbenchDestinations.filter(d => hasGrant(contractScope,d.grant)).map(d => d.path) : []),
    ...(legislativeSource && legislativeScope?.permissions.includes("legislativo.proposicoes.read") ? ["/propostas"] : []),
    ...(budgetSource && budgetScope?.canRead ? ["/emendas"] : []),
    ...(trackingScope.canRead ? ["/emendas/acompanhamento"] : []),
    ...(integrationScope.canRead ? ["/integracoes"] : []),
  ];
  function onNavigate(next: string) {
    if (!navigationPaths.includes(next) && next !== "/inscricao") return;
    history.pushState(null, "", next);
    window.dispatchEvent(new Event("prime:navigate"));
    window.scrollTo(0, 0);
  }
  if (contractSource && contractScope && (workbenchDestinations.some(d => d.path === path) || path === "/inscricao")) return <ContractWorkspace key={scopeKey(contractScope)} path={path} source={contractSource} scope={contractScope} navigationPaths={navigationPaths} onNavigate={onNavigate} />;
  return path === "/propostas" && legislativeSource && legislativeScope ? <LegislativeProductionDesign source={legislativeSource} scope={legislativeScope} navigationPaths={navigationPaths} onNavigate={onNavigate} /> : path === "/emendas" && budgetSource && budgetScope ? <BudgetPageDesign source={budgetSource} scope={budgetScope} navigationPaths={navigationPaths} onNavigate={onNavigate} /> : path === "/integracoes"
    ? <IntegrationsPage source={integrationSource} scope={integrationScope} navigationPaths={navigationPaths} onNavigate={onNavigate} />
    : <TrackingPageDesign source={trackingSource} scope={trackingScope} navigationPaths={navigationPaths} onNavigate={onNavigate} />;
}
