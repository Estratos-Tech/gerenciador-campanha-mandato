import { callCallable, normalizeCallableError } from "@/lib/backend/callables";
import { legislative, type ServerPage, type Draft } from "./legislative-client";
import { requestResearch } from "./research-api";
import { propositionDetailRequest } from "./legislative-tracking-contract.js";
import type { LegislativeTrackingResult } from "./legislative-tracking-types";
import { officialSourcesRequest } from "./official-source-contract.js";
import type { OfficialSourceOption } from "./OfficialSourceMultiselect";

export type Monitor = {
  proposition?: { house: 'camara' | 'senado'; id: string } | null;
  id: string;
  topic: string;
  enabled: boolean;
  revision: number;
  whatsappContactIds: string[];
  sourceIds?: string[] | null;
  terms?: string[] | null;
  lookbackDays?: number | null;
  lastRunAt?: string;
  lastSources?: Array<{ source: string; status: string; message?: string }>;
  schedule?: { state: string; nextRunAt: string | null; jobStatus: string | null };
};

type ResearchHistory = { history: { id: string; topic: string; author?: string; checkedAt: string; analyzed: boolean }[] };

export function researchSourcesOptions(scope: readonly unknown[], tenantId: string | undefined) {
  return {
    queryKey: [...scope, "sources"],
    queryFn: (): Promise<{ details: OfficialSourceOption[] }> => requestResearch(officialSourcesRequest(tenantId)),
    staleTime: 300_000,
  };
}

export function researchHistoryOptions(scope: readonly unknown[]) {
  return {
    queryKey: [...scope, "history"],
    queryFn: async () => {
      const result = await callCallable<object, ResearchHistory>("mandatoLegislativeResearch", { version: 1, action: "history" });
      if (!result || !Array.isArray(result.history)) throw new Error("Resposta do histórico de pesquisas inválida. Tente novamente.");
      return result;
    },
    staleTime: 30_000,
  };
}

export function legislativePageOptions<T>(
  uid: string | undefined, tenantId: string | undefined, action: string,
  extra: Record<string, unknown> = {}, pageSize = 10, cursor?: string,
) {
  return {
    queryKey: ["legislative", uid, tenantId, action, extra, pageSize, cursor],
    queryFn: () => legislative<ServerPage<T>>(action, { ...extra, limit: pageSize, ...(cursor ? { afterId: cursor } : {}) }),
    staleTime: 30_000,
  };
}

export function monitorSourcesOptions(uid: string | undefined, tenantId: string | undefined) {
  return {
    queryKey: ["legislative", uid, tenantId, "sources"],
    queryFn: () => legislative<{ details: Array<{ id: string; label: string; uf?: string }> }>("listMonitorSources"),
    staleTime: 300_000,
  };
}

export function monitorDetailOptions(uid: string | undefined, tenantId: string, monitorId: string) {
  return {
    queryKey: ["legislative", uid, tenantId, "monitorDetail", monitorId],
    queryFn: async () => {
      const monitor = await legislative<Monitor>("getMonitor", { monitorId });
      if (!monitor || monitor.id !== monitorId || !Number.isSafeInteger(monitor.revision))
        throw new Error("Detalhes do monitor incompatíveis. Tente novamente.");
      return monitor;
    },
    staleTime: 10_000,
    gcTime: 60_000,
  };
}

export function draftDetailOptions(uid: string | undefined, tenantId: string | undefined, draftId: string) {
  return {
    queryKey: ["legislative", uid, tenantId, "draftDetail", draftId],
    queryFn: async () => {
      const draft = await legislative<Draft>("getDraft", { draftId });
      if (!draft || draft.id !== draftId || !Number.isSafeInteger(draft.revision) || typeof draft.body !== "string")
        throw new Error("Detalhes da minuta incompatíveis. Tente novamente.");
      return draft;
    },
    staleTime: 10_000,
    gcTime: 60_000,
  };
}

export type TrackingTarget = { house: "camara" | "senado"; id: string };

export function propositionDetailOptions(uid: string | undefined, tenantId: string | undefined, target: TrackingTarget) {
  return {
    queryKey: ["legislative-tracking", uid, tenantId, target.house, target.id],
    queryFn: async (): Promise<LegislativeTrackingResult> => {
      const data: LegislativeTrackingResult = await requestResearch(propositionDetailRequest(tenantId, target));
      if (!data?.proposition || data.proposition.id !== target.id || data.proposition.house !== target.house ||
          !Array.isArray(data.movements) || !Array.isArray(data.evidence)) throw Error("Resposta de tramitação inválida.");
      return data;
    },
    staleTime: 30_000,
    gcTime: 60_000,
    retryOnMount: false,
  };
}

export function legislativeAccessDenied(error: unknown) {
  if (!error) return false;
  const failure = normalizeCallableError(error);
  return ["permission-denied", "unauthenticated"].includes(failure.code) || failure.reason === "POLICY_UNAVAILABLE";
}
