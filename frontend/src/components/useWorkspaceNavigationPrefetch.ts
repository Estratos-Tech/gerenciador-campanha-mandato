"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useMandato } from "./MandatoProvider";
import { selfProfileOptions, integrationHealthOptions } from "@/lib/cabinet-query-options";
import { teamMembersOptions, teamProfilesOptions } from "@/lib/team-query-options";
import { prepareInitialInfiniteRead, prepareInitialRead } from "./useInitialRead";
import { myResultOverviewOptions, myResultTerritoryOptions, nationalMeshOptions, territoryResultOptions } from "@/lib/political-query-options";
import { useIntentPrefetch } from "./useIntentPrefetch";
import { initialSummaryFilters } from "@/lib/budget-first-read";
import { budgetContextOptions, budgetDashboardOptions, budgetSummaryOptions } from "@/lib/budget-query-options";
import { initialDirectoryFilters, leaderDirectoryQuery, leadershipRead } from "@/lib/backend/political-directory";
import { initialNewsFilters, newsPublicationOptions, newsStateOptions } from "@/lib/news-query-options";
import { normalizeCallableError } from "@/lib/backend/callables";
import { legislativePageOptions, monitorSourcesOptions, researchHistoryOptions, researchSourcesOptions } from "./screens/legislative-research/legislative-query-options";

export function useWorkspaceNavigationPrefetch() {
  const { user, authReady, accessLoading, accessError, accessContext, navigationContext,
    fiscalYear, sessionRevoked, supportToken, snapshotTimestamp, hasPermission, hasDestination, leaderDirectoryReturn, refreshSessionContext } = useMandato();
  const client = useQueryClient();
  const tenant = accessContext?.workspace?.tenantId ?? "";
  const year = Number(fiscalYear);
  const eligible = authReady && !accessLoading && !accessError && !sessionRevoked && !supportToken &&
    !!user && accessContext?.uid === user.uid && !!tenant && navigationContext?.tenantId === tenant &&
    accessContext.capabilities.includes("workspace.enter");
  const selfAllowed = eligible && hasDestination("office.self") && hasPermission("gabinete.perfil.self.read");
  const integrationsAllowed = eligible && hasDestination("office.integrations") && hasPermission("gabinete.integracoes.read");
  const teamMembersAllowed = eligible && hasDestination("office.team") && hasPermission("gabinete.equipe.read");
  const teamProfilesAllowed = eligible && hasDestination("office.team") && hasPermission("gabinete.perfis.read");
  const myResultAllowed = eligible && hasDestination("political.myResult") && hasPermission("politica.resultados.meu.read");
  const territoryAllowed = eligible && hasDestination("political.territory") && hasPermission("politica.territorio.read");
  const budgetAllowed = eligible && hasPermission("orcamento.emendas.read");
  const dashboardAllowed = budgetAllowed && hasDestination("budget.dashboard");
  const consultationAllowed = budgetAllowed && hasDestination("budget.amendments");
  const directoryAllowed = eligible && hasDestination("political.leaders") && hasPermission(leadershipRead);
  const newsAllowed = eligible && hasDestination("political.officialNews") && hasPermission("politica.noticias.read");
  const researchAllowed = eligible && hasDestination("legislative.research") && hasPermission("legislativo.pesquisa.read");
  const draftsAllowed = eligible && hasDestination("legislative.drafts") && hasPermission("legislativo.proposicoes.read");
  const monitorsAllowed = eligible && hasDestination("legislative.monitors") && hasPermission("legislativo.monitores.manage");
  const scope = ["amendments", user?.uid, tenant, navigationContext?.policyRevision, navigationContext?.memberRevision];
  const key = JSON.stringify([scope, year, dashboardAllowed, consultationAllowed, directoryAllowed, newsAllowed, researchAllowed, monitorsAllowed, draftsAllowed, myResultAllowed, territoryAllowed, teamMembersAllowed, teamProfilesAllowed, selfAllowed, integrationsAllowed, snapshotTimestamp]);
  const current = useRef<string | null>(key);
  current.current = key;
  const intent = useIntentPrefetch(eligible);
  useEffect(() => {
    current.current = key;
    return () => {
      current.current = null;
      intent.cancel();
    };
  }, [key]);

  function handleDenied(error: unknown, queryKey: unknown[]) {
    if (current.current !== key) return;
    const failure = normalizeCallableError(error);
    if (["permission-denied", "unauthenticated"].includes(failure.code) || failure.reason === "POLICY_UNAVAILABLE") {
      void client.cancelQueries({ queryKey });
      client.removeQueries({ queryKey });
      void refreshSessionContext();
    }
  }

  function prepare(route: string) {
    if (route === "/meu-perfil") {
      if (!selfAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        void prepareInitialRead(client, selfProfileOptions()).catch(error => handleDenied(error, ["mandato-self"]));
      });
      return;
    }
    if (route === "/certificado-apis") {
      if (!integrationsAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        void import("./screens/FinanceAndOpsViews").catch(() => undefined);
        void prepareInitialRead(client, integrationHealthOptions(year || 2026))
          .catch(error => handleDenied(error, ["integration-health"]));
      });
      return;
    }
    if (route === "/gestao-acessos") {
      if (!teamMembersAllowed && !teamProfilesAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        if (teamMembersAllowed) void prepareInitialInfiniteRead(client, teamMembersOptions("all"))
          .catch(error => handleDenied(error, ["mandatoTeam"]));
        if (teamProfilesAllowed && teamMembersAllowed) void prepareInitialInfiniteRead(client, teamProfilesOptions("active"))
          .catch(error => handleDenied(error, ["mandatoTeam"]));
      });
      return;
    }
    if (route === "/meu-resultado") {
      if (!myResultAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        void import("./screens/ResultsAndMapViews").catch(() => undefined);
        void prepareInitialRead(client, myResultOverviewOptions(undefined, 1)).then(overview => {
          if (current.current !== key || overview?.state !== "linked" || !overview.binding) return;
          return prepareInitialRead(client, myResultTerritoryOptions(overview.binding, overview.revision, 1));
        }).catch(error => handleDenied(error, ["my-result"]));
      });
      return;
    }
    if (route === "/mapa-territorial") {
      if (!territoryAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        void import("./screens/ResultsAndMapViews").catch(() => undefined);
        void client.prefetchQuery(nationalMeshOptions());
        void prepareInitialRead(client, territoryResultOptions(user?.uid, tenant, navigationContext?.policyRevision, "", "", "current"))
          .catch(error => handleDenied(error, ["territory"]));
      });
      return;
    }
    if (route === "/diretorio-liderancas" || route === "/liderancas" || route === "/perfil-lideranca") {
      if (!directoryAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        const position = leaderDirectoryReturn.current?.position;
        void import("./screens/LeaderDirectoryViews").catch(() => undefined);
        void client.fetchQuery(leaderDirectoryQuery(snapshotTimestamp, position?.filters ?? initialDirectoryFilters,
          position?.cursors.at(-1) ?? null)).catch(error => handleDenied(error, ["leader-directory"]));
      });
      return;
    }
    if (route === "/comunicacao") {
      if (!newsAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        const newsScope = ["official-news", user?.uid, tenant];
        void import("./screens/OfficialNewsView").catch(() => undefined);
        void client.fetchQuery(newsPublicationOptions(newsScope, initialNewsFilters(), null))
          .catch(error => handleDenied(error, newsScope));
        void client.fetchQuery(newsStateOptions(newsScope))
          .catch(error => handleDenied(error, newsScope));
      });
      return;
    }
    if (route === "/pesquisa-legislativa") {
      if (!researchAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        const researchScope = ["legislative-research", user?.uid, tenant];
        void import("./screens/LegislativeResearchView").catch(() => undefined);
        void client.fetchQuery(researchSourcesOptions(researchScope, tenant))
          .catch(error => handleDenied(error, researchScope));
        void client.fetchQuery(researchHistoryOptions(researchScope))
          .catch(error => handleDenied(error, researchScope));
      });
      return;
    }
    if (route === "/cadastro-proposicao") {
      if (!draftsAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        const draftScope = ["legislative", user?.uid, tenant];
        void import("./screens/LegislativeDraftsView").catch(() => undefined);
        void client.fetchQuery(legislativePageOptions(user?.uid, tenant, "listDrafts", {}, 3))
          .catch(error => handleDenied(error, draftScope));
      });
      return;
    }
    if (route === "/monitoramento-legislativo") {
      if (!monitorsAllowed) return;
      intent.prepare(() => {
        if (current.current !== key) return;
        const monitorScope = ["legislative", user?.uid, tenant];
        void import("./screens/LegislativeOfficialViews").catch(() => undefined);
        void client.fetchQuery(monitorSourcesOptions(user?.uid, tenant))
          .catch(error => handleDenied(error, monitorScope));
        void client.fetchQuery(legislativePageOptions(user?.uid, tenant, "listMonitors", { enabled: true }))
          .catch(error => handleDenied(error, monitorScope));
      });
      return;
    }
    const dashboard = route === "/" || route === "/dashboard" || route === "/dashboard-executivo";
    if (dashboard ? !dashboardAllowed : route !== "/consulta-emendas" || !consultationAllowed) return;
    intent.prepare(() => {
      if (current.current !== key) return;
      // Load the route chunk while resolving the same context used by the destination.
      void (dashboard ? import("./screens/BudgetCoreViews") : import("./screens/AmendmentsConnectedViews")).catch(() => undefined);
      void client.fetchQuery(budgetContextOptions(scope, tenant)).then(context => {
        if (current.current !== key || !context.years.includes(year)) return;
        const dataScope = [...scope, context.identityKey];
        return dashboard
          ? client.prefetchQuery(budgetDashboardOptions(dataScope, tenant, year))
          : client.prefetchQuery(budgetSummaryOptions(dataScope, tenant, [year], initialSummaryFilters, 1));
      }).catch(() => undefined);
    });
  }
  return { prepare, cancel: intent.cancel };
}
