"use client";

import { callCallable, generateOperationId, normalizeCallableError } from "./callables";

export class AmendmentCallError extends Error {
  constructor(readonly action: string, readonly requestId: string, readonly code: string, readonly reason: string | null, message: string) {
    super(message);
    this.name = "AmendmentCallError";
  }
}

export function amendmentErrorMessage(error: unknown): string {
  if (!(error instanceof AmendmentCallError)) return error instanceof Error ? error.message : "Falha ao consultar Emendas.";
  const label = error.action === "context" ? "histórico autorizado" : error.action === "unifiedSearch" ? "retrato das emendas" : "dados de Emendas";
  const message = error.code === "internal" || error.code === "unknown" ? "O serviço retornou um erro interno." : error.message;
  return `Falha ao consultar ${label}. ${message} Código: ${error.code}. Referência: ${error.requestId}.`;
}

export type Coverage = "confirmed" | "partial" | "conflict" | "unavailable";
export type AmendmentMetric = { key: string; amount: number | null; knownAmount: number | null; coverage: Coverage; contributions: { amendment: string; amount: number | null; coverage: Coverage }[] };
export type AmendmentRow = {
  amendment: string;
  paymentStatus: string;
  paid: number | null;
  committed: number | null;
  essential: { year: number; rp: string | null; beneficiaries: string[]; totalPaid: number | null };
  rows: {
    id: string;
    source: string;
    beneficiary: string;
    status: string;
    date: string;
    amount: number | null;
    detail: string;
    municipality?: string;
    uf?: string;
    budgetUnit?: string;
    budgetUnitName?: string;
    actionCode?: string;
    actionName?: string;
    officialClassification?: boolean;
    budgetProgramName?: string;
    budgetProgramCode?: string;
    beneficiaryDocument?: string;
    beneficiaryRole?: string;
    objectStage?: string;
    workPlanStatus?: string;
    workPlanStatusDate?: string;
    documentCode?: string;
    bankOrderNumber?: string;
    bankOrderDate?: string;
    applicationMode?: string;
    proposalBankOrders?: { number: string;
    date: string;
    amount: number | null;
  }[]; documentAttribution?: string; committed?: number | null; paid?: number | null; proposalNumber?: string; proposalId?: string; instrumentId?: string; operationKind?: string; object?: string; payment?: boolean; dateKind?: string; beneficiaryAmount?: number | null; amendmentAttributedAmount?: number | null; proposalPublishedCommitted?: number | null; proposalPublishedPaid?: number | null }[];
  financial?: { metrics: Record<string, { amount: number | null; knownAmount?: number | null; coverage: Coverage }> };
  conflicts: { id: string; title?: string }[];
  programIdentities?: { key: string; name?: string; code: string; source?: string; sourceId?: string }[];
};
export type ComparableDashboardPair = {
  base: string; key: string; amendments: string[]; total: number; coverage: Coverage;
  numerator: number | null; denominator: number | null; ratePercent: number | null;
};
export type DashboardObservation = {
  month: number; observedAt: number; ratePercent: number; amendments: number; total: number;
  coverage: Coverage; budget: number; paid: number; revision: string;
};
export type BudgetSummary = {
  amendments: number; scopeComplete: boolean; metrics: AmendmentMetric[];
  bands: { counts: Record<string, number>; assignments: { amendment: string; band: string }[] };
  ministries: { organs: { key: string; year: number; code: string; name: string; amendments: number; metrics: { key: string; amount: number | null; knownAmount: number | null; coverage: Coverage }[]; contributions: { amendment: string }[] }[] };
  municipalTerritory: { municipalities: { uf: string; municipality: string; metrics: { key: string; amount: number | null; knownAmount: number | null; coverage: Coverage }[] }[] };
  extensions: {
    comparableExecution?: { stages: ComparableDashboardPair[]; retention: ComparableDashboardPair };
    observedExecution?: { basis: "OBSERVED_SAVED_SNAPSHOTS"; points: DashboardObservation[]; excludedMonths: number[] };
    ministerialAxes: { options: { key: string; code: string; name: string }[] };
    budgetStageProgress: { stages: { key: string; coverage: Coverage; ratePercent: number | null; reason: string }[] };
    temporalExecution: { series: { key: string; status: string; reason: string; points: { month: number; ratePercent: number | null }[] }[] };
    attentionIndications: { eligible: number; items: { amendment: string; excessIndication: { amount: number | null; coverage: Coverage }; indicatedNotCommitted: { amount: number | null; coverage: Coverage } }[] };
  };
};
export type AmendmentSearch = {
  revision?: string; readMode?: "materialized" | "compatibility" | "historical";
  rows: AmendmentRow[]; page: number; total: number; hasMore: boolean;
  executiveSummary: BudgetSummary; cacheStatus: "miss" | "fresh" | "stale" | "partial" | "refreshing";
  generatedAt: number | null; partial: boolean; stale: boolean; message?: string;
  sources: { source: string; status: string; message: string; sourcePublishedAt?: string | null }[];
};
export type AmendmentContext = { name: string; years: number[]; identityKey: string };
export type AmendmentRefreshProgress = {
  refreshing: boolean;
  progress: null | { status: "running" | "complete" | "error"; year: number | null; source: string;
    statusLabel: string; completed: number; total: number; updatedAt: string | null };
};
export type AmendmentDetails = { rows: AmendmentRow["rows"]; financial: { metrics: Record<string, { amount: number | null; coverage: Coverage }> }; sources: AmendmentSearch["sources"]; provenance?: { source: string; url: string; payloadHash: string }[] };
export type HousePosition = {
  houseAveragePaid?: number | null; stateAveragePaid?: number | null;
  year: number; status: "available" | "unavailable"; coverage: Coverage;
  rank: number | null; totalDeputies: number | null; paidPercentage: number | null;
  houseAveragePercentage: number | null; stateAveragePercentage: number | null;
  committedAwaitingPayment: number | null; scenario: { rank: number } | null;
  message: string; sourcePublishedAt: string | null;
};
export type CollectiveSnapshot = {
  year: number; cacheStatus: "miss" | "partial"; checkedAt: string | null; partial: boolean;
  rows: { id: string; amendment: string; type: string; beneficiary: string; municipality: string; uf: string;
    indicated: number | null; committed: number | null; paid: number | null; source: string; date: string;
    beneficiaryDocument?: string; normalizedRecord: Partial<AmendmentRow["rows"][number]> }[];
  sources: AmendmentSearch["sources"];
};
export type CollectiveDocuments = { amendment: string; year: number; page: number; hasMore: boolean; checkedAt: string;
  documents: { document: string; commitment: boolean; payment: boolean; phase: string; date: string; species: string }[] };

export async function amendmentsCall<T>(tenantId: string, action: string, extra: Record<string, unknown> = {}) {
  const clientRequestId = generateOperationId();
  try {
    return await callCallable<Record<string, unknown>, T>("manageAmendments", {
      ...extra, tenantId, action, clientRequestId,
    });
  } catch (cause) {
    const error = normalizeCallableError(cause);
    throw new AmendmentCallError(action, clientRequestId, error.code, error.reason, error.message);
  }
}

export const searchAmendments = (tenantId: string, year: number, page = 1) =>
  amendmentsCall<AmendmentSearch>(tenantId, "unifiedSearch", { filter: { year, page, programKey: "all" } });

export const savedDashboard = (tenantId: string, year: number) =>
  amendmentsCall<AmendmentSearch>(tenantId, "savedDashboard", { filter: { year } });

export function isTemporaryAmendmentError(error: unknown) {
  return ["unavailable", "deadline-exceeded", "resource-exhausted"].includes((error as {code?: string})?.code ?? "");
}

export function savedDetailQuery(tenantId: string, year: number, amendment: string, revision?: number|string) {
  return {
    queryKey: ["amendments", tenantId, "saved-detail", year, amendment, revision ?? "current"],
    staleTime: 15 * 60_000,
    retry: false as const,
    queryFn: async () => {
      const result = await amendmentsCall<AmendmentDetails & {row:AmendmentRow;revision:string}>(tenantId,"savedDetail",{
        amendment, filter:{year}, ...(revision == null ? {} : {revision}),
      });
      if (result.row?.amendment !== amendment || result.row.essential.year !== year ||
          (revision != null && result.revision !== revision)) throw Error("O retrato da emenda mudou. Atualize a consulta.");
      return result;
    },
  };
}
