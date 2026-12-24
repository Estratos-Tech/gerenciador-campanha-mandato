"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Sun,
} from "lucide-react";
import {DeploymentAccounts} from '@/components/integration/DeploymentAccounts';
import {EmailDeliveryPanel} from '@/components/integration/EmailDeliveryPanel';
import { useMandato } from "@/components/MandatoProvider";
import { InvitationEmailDelivery, useInvitationEmailDelivery } from "@/components/integration/InvitationEmailDelivery";
import { firebaseEnvironment } from "@/lib/firebase";
import { permissionPages } from "@/lib/permission-pages";
import {
  BackendCallableError,
  callCallable,
  generateOperationId,
  mapReasonToPtBr,
} from "@/lib/backend/callables";
import { formatCpfInput, isValidCpf } from "@/lib/firebaseSchemas";
import { Badge, GlassPanel, Modal, PageHeader } from "@/components/ui/SpatialPrimitives";
import { ProjectIamPanel } from "./ProjectIamPanel";

function validCapability(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

type SuperadminTab = "implantacoes" | "planos" | "faturamento" | "suporte" | "iam" | "emails";
type IamCandidate = { uid?: string; email: string; role: string; state: string; revocationRevision?: string | null };
type IamDirectoryStatus = "idle" | "loading" | "owner" | "restricted" | "unsupported" | "error";

const iamDirectoryMessage: Record<Exclude<IamDirectoryStatus, "owner">, string> = {
  idle: "Aguardando verificação do acesso da conta.",
  loading: "Verificando o acesso à gestão do projeto…",
  restricted: "A gestão de acessos está disponível para proprietários do projeto.",
  unsupported: "A edição de acessos pelo console depende de uma atualização do backend deste ambiente.",
  error: "Não foi possível verificar o acesso à gestão do projeto. Use Listar candidatos IAM para tentar novamente.",
};

interface PermissionCatalogItem {
  id: string;
  areaId: string;
  label: string;
}

interface BillingPlanDto {
  id: string;
  name: string;
  description?: string;
  monthlyAmountCents: number;
  permissionIds: string[];
  status: "active" | "archived";
  revision: number;
}

interface DeploymentSummaryDto {
  tenantId: string;
  revision: number;
  status: "onboarding" | "active" | "paused" | "cancelled";
  identity?: {
    source?: "camara" | "senado";
    id?: string;
    name?: string;
    uf?: string;
    party?: string;
  };
  planId: string;
  planRevision: number;
  planName: string;
  monthlyAmountCents: number;
  dueDay: number;
  activatedAt: string | null;
  administratorLinked: boolean;
  invitation: {
    revision: number;
    state: "pending" | "accepted" | "revoked" | "expired";
    expiresAt: string;
  };
}

interface DeploymentDetailDto {
  version: 1;
  tenantId: string;
  revision: number;
  status: "onboarding" | "active" | "paused" | "cancelled";
  identity: {
    source: "camara" | "senado";
    id: string;
    name: string;
    uf: string;
    party: string;
    cpf: string | null;
    email: string | null;
  };
  baseYear: number;
  sourceMode: "public" | "authenticated" | "both";
  dueDay: number;
  terms: Array<{
    effectiveCompetence: string;
    planId: string;
    planRevision: number;
    planName: string;
    monthlyAmountCents: number;
    permissionIds: string[];
    priceChangeReason?: string;
  }>;
  earlyAccess?: { planId: string; planRevision: number; effectiveCompetence: string; activatedAt: string } | null;
  capabilities?: string[];
  activatedAt: string | null;
  administratorUid: string | null;
  umbrella?: { headTenantId: string; status: string; revision: number; newDeployment?: boolean };
  negotiationReason: string | null;
  cancellationReason: string | null;
  invitation: {
    revision: number;
    state: "pending" | "accepted" | "revoked" | "expired";
    expiresAt: string;
    recipient: string | null;
  };
  requirements: Array<{ code: string; status: "ready" | "pending" }>;
}

interface OfficialIdentityItem {
  source: "camara" | "senado";
  id: string;
  name: string;
  uf: string;
  party: string;
}

interface InvoiceItemDto {
  id: string;
  tenantId: string;
  competence: string;
  revision: number;
  dueOn: string;
  planId: string;
  planRevision: number;
  planName: string;
  monthlyAmountCents: number;
  dueCents: number;
  paidCents: number;
  balanceCents: number;
  state: "pending" | "partial" | "paid" | "overdue";
}

interface InvoicesResultDto {
  version: 1;
  items: InvoiceItemDto[];
  totals: { dueCents: number; paidCents: number; balanceCents: number };
}

type InvoiceSearch =
  | { status: "idle" | "loading" }
  | { status: "error"; message: string }
  | { status: "success"; result: InvoicesResultDto };

interface InvoiceDetailDto {
  version: 1;
  invoice: InvoiceItemDto;
  entries: Array<{
    id: string;
    kind: "payment" | "reversal";
    amountCents: number;
    paidOn: string;
    observation: string;
    createdAt: string;
    reversesPaymentId?: string;
  }>;
}

interface PlanChangePreviewDto {
  version: 1;
  effectiveCompetence: string;
  umbrellaLossPolicyRequired?: boolean;
  removedPermissionIds: string[];
  affectedProfiles: Array<{ id: string; removedPermissionIds: string[] }>;
  affectedUsers: Array<{ uid: string; removedPermissionIds: string[] }>;
}

interface PendingOpState {
  operationId: string;
  actionLabel: string;
  actionKind?: string;
  tenantId?: string;
  recipient?: string;
  message: string;
  targetCallable: "mandatoPlatformBilling" | "mandatoPlatform";
  lastInspectUnknown?: boolean;
  retryPayload?: Record<string, unknown>;
}

function formatCents(cents: number | null | undefined): string {
  const safe = typeof cents === "number" && Number.isFinite(cents) ? cents : 0;
  return (safe / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function parseReaisToCents(input: string): number {
  const normalized = input.replace(/\./g, "").replace(",", ".").trim();
  const val = Number(normalized);
  if (!Number.isFinite(val) || val < 0) return -1;
  return Math.round(val * 100);
}

const billingMonthFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
});

function billingMonthStr(at = Date.now()): string {
  const parts = billingMonthFormat.formatToParts(at);
  return `${parts.find(part => part.type === "year")?.value}-${parts.find(part => part.type === "month")?.value}`;
}

function nextMonthStr(competence: string): string {
  const [year, month] = competence.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

function lastAgreementTerm(detail: DeploymentDetailDto) {
  return detail.terms.reduce<DeploymentDetailDto["terms"][number] | undefined>(
    (latest, term) => !latest || term.effectiveCompetence > latest.effectiveCompetence ? term : latest,
    undefined,
  );
}

const planScheduleConflict = "O servidor recusou esta competência. Atualize a implantação e confira as condições agendadas. Uma cobrança emitida nessa competência ou depois dela também pode impedir a troca.";

export function SuperadminConsolePanel({ initialTab }: { initialTab?: string }) {
  const {
    darkMode,
    toggleDarkMode,
    showToast,
    firebaseConfigured,
    user,
    authReady,
    accessLoading,
    accessContext,
    accessError,
    setSupportToken,
    supportToken,
    signInWithGoogle,
    refreshSessionContext,
    markSessionRevoked,
    logOut,
  } = useMandato();

  const resolvedInitialTab: SuperadminTab =
    initialTab === "emails" ? "emails" : initialTab === "planos"
      ? "planos"
      : initialTab === "faturamento"
        ? "faturamento"
        : initialTab === "suporte"
          ? "suporte"
          : initialTab === "iam"
            ? "iam"
            : "implantacoes";

  const [tab, setTab] = useState<SuperadminTab>(resolvedInitialTab);
  const [operationLoading, setLoading] = useState(false);
  const [coreCatalogLoading, setCoreCatalogLoading] = useState(false);
  const [deploymentListLoading, setDeploymentListLoading] = useState(false);
  const loading = operationLoading || coreCatalogLoading || deploymentListLoading;
  const coreCatalogGeneration = useRef(0);
  const deploymentListGeneration = useRef(0);
  const [catalogError, setCatalogError] = useState("");
  const catalogGeneration = useRef(0);
  const mutationInFlight = useRef(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [pendingRecovery, setPendingRecovery] = useState<PendingOpState | null>(null);

  useEffect(() => {
    if (
      initialTab === "planos" ||
      initialTab === "faturamento" ||
      initialTab === "emails" ||
      initialTab === "suporte" ||
      initialTab === "iam" ||
      initialTab === "implantacoes"
    ) {
      setTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (typeof window === "undefined" || initialTab) return;
    const qp = new URLSearchParams(window.location.search).get("tab");
    if (
      qp === "planos" ||
      qp === "faturamento" ||
      qp === "emails" ||
      qp === "suporte" ||
      qp === "iam" ||
      qp === "implantacoes"
    ) {
      setTab(qp);
    }
  }, [initialTab]);

  // Plans & Catalog
  const [permissions, setPermissions] = useState<PermissionCatalogItem[]>([]);
  const [plans, setPlans] = useState<BillingPlanDto[]>([]);

  // Deployments
  const [deployments, setDeployments] = useState<DeploymentSummaryDto[]>([]);
  const [deploymentFilter, setDeploymentFilter] = useState<string>("all");
  const deploymentFilterRef = useRef(deploymentFilter);
  deploymentFilterRef.current = deploymentFilter;
  const [selectedTenantId, setSelectedTenantId] = useState<string>("");
  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deploymentDetail, setDeploymentDetail] = useState<DeploymentDetailDto | null>(null);
  const [showCpf, setShowCpf] = useState(false);

  // Create deployment form
  const [identitySource, setIdentitySource] = useState<"camara" | "senado">("camara");
  const [catalogRows, setCatalogRows] = useState<OfficialIdentityItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedOfficialId, setSelectedOfficialId] = useState("");
  const [parlamentarCpf, setParlamentarCpf] = useState("");
  const [parlamentarEmail, setParlamentarEmail] = useState("");
  const [createPlanId, setCreatePlanId] = useState("");
  const [createBaseYear, setCreateBaseYear] = useState(2026);
  const [createRecipient, setCreateRecipient] = useState("");
  const [createDueDay, setCreateDueDay] = useState(10);
  const [useNegotiatedAmount, setUseNegotiatedAmount] = useState(false);
  const [negotiatedReais, setNegotiatedReais] = useState("0,00");
  const [negotiationReason, setNegotiationReason] = useState("");

  // In-memory invite link (never saved to localStorage)
  const [issuedInvite, setIssuedInvite] = useState<{
    tenantId: string;
    recipient: string;
    token: string;
    expiresAt: string;
  } | null>(null);

  const inviteEmailDelivery = useInvitationEmailDelivery(issuedInvite?.tenantId, issuedInvite?.token);

  // Deployment detail mutations
  const [cfgBaseYear, setCfgBaseYear] = useState(2026);
  const [cfgDueDay, setCfgDueDay] = useState(10);
  const [reissueRecipient, setReissueRecipient] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [umbrellaDetachReason,setUmbrellaDetachReason]=useState("");
  const [umbrellaDetachConfirm,setUmbrellaDetachConfirm]=useState<string|null>(null);
  const [confirmCancelTenantId, setConfirmCancelTenantId] = useState<string | null>(null);

  // Plan change preview & apply
  const [changePlanId, setChangePlanId] = useState("");
  const [changeCompetence, setChangeCompetence] = useState("");
  const [umbrellaLossPolicy, setUmbrellaLossPolicy] = useState<"suspend" | "detach">("suspend");
  const [planChangePreview, setPlanChangePreview] = useState<{
    impact: PlanChangePreviewDto;
    tenantId: string;
    agreementRevision: number;
    planId: string;
    planRevision: number;
  } | null>(null);
  const [planChangeError, setPlanChangeError] = useState("");
  const [planChangeLoading, setPlanChangeLoading] = useState(false);
  const [advancePlanConfirm, setAdvancePlanConfirm] = useState(false);
  const [advancePlanError, setAdvancePlanError] = useState("");

  // Plan editor
  const [editPlanId, setEditPlanId] = useState("");
  const [editPlanRevision, setEditPlanRevision] = useState<number | null>(null);
  const [editPlanName, setEditPlanName] = useState("");
  const [editPlanDesc, setEditPlanDesc] = useState("");
  const [editPlanReais, setEditPlanReais] = useState("2900,00");
  const [editPlanStatus, setEditPlanStatus] = useState<"active" | "archived">("active");
  const [editPlanPerms, setEditPlanPerms] = useState<string[]>([]);

  // Batch reprice
  const [repricePlanId, setRepricePlanId] = useState("");
  const [repriceTenantIds, setRepriceTenantIds] = useState<string[]>([]);
  const [repriceReason, setRepriceReason] = useState("");

  // Invoices
  const [fromCompetence, setFromCompetence] = useState(billingMonthStr);
  const [toCompetence, setToCompetence] = useState(billingMonthStr);
  const [invoiceStateFilter, setInvoiceStateFilter] = useState<string>("all");
  const [invoiceTenantFilter, setInvoiceTenantFilter] = useState<string>("");
  const [invoiceSearch, setInvoiceSearch] = useState<InvoiceSearch>({ status: "idle" });
  const invoiceSearchRequest = useRef(0);
  const invoiceResult = invoiceSearch.status === "success" ? invoiceSearch.result : null;
  const [genInvoiceTenantId, setGenInvoiceTenantId] = useState("");
  const [genInvoiceCompetence, setGenInvoiceCompetence] = useState("");
  const [genInvoiceError, setGenInvoiceError] = useState("");
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDetailDto | null>(null);
  const [paymentReais, setPaymentReais] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentObs, setPaymentObs] = useState("");
  const [reversalReasons, setReversalReasons] = useState<Record<string, string>>({});

  // C02 Legacy Platform & Support
  const [legacyTenants, setLegacyTenants] = useState<
    Array<{ id: string; displayName: string; status: string; revision: number | null }>
  >([]);
  const [legacyCursor, setLegacyCursor] = useState<string | null>(null);
  const [supportTenantId, setSupportTenantId] = useState("");
  const [supportPerms, setSupportPerms] = useState<PermissionCatalogItem[]>([]);
  const [selectedSupportPerms, setSelectedSupportPerms] = useState<string[]>([]);
  const [supportJustification, setSupportJustification] = useState("");
  const [supportExpiresMinutes, setSupportExpiresMinutes] = useState<15 | 30 | 60>(30);

  // IAM ADR-041
  const [iamCandidates, setIamCandidates] = useState<IamCandidate[]>([]);
  const [iamDirectory, setIamDirectory] = useState<{ uid: string; status: IamDirectoryStatus } | null>(null);
  const iamDirectoryRequest = useRef(0);
  const [candidateToRevoke, setCandidateToRevoke] = useState<IamCandidate | null>(null);
  const [revokingAdmin, setRevokingAdmin] = useState(false);
  const [iamMsg, setIamMsg] = useState<string | null>(null);
  const [iamSuccessMsg, setIamSuccessMsg] = useState<string | null>(null);
  const iamOperatorUid = user?.uid;
  const iamDirectoryStatus = iamDirectory && iamDirectory.uid === iamOperatorUid ? iamDirectory.status : "idle";
  const canManageProjectIam = iamDirectoryStatus === "owner";

  const loadIamCandidates = useCallback(async () => {
    if (!iamOperatorUid) return;
    const request = ++iamDirectoryRequest.current;
    setIamDirectory(previous => previous?.uid === iamOperatorUid && previous.status === "owner"
      ? previous : { uid: iamOperatorUid, status: "loading" });
    try {
      const result = await callCallable<
        { version: 1; action: "listCandidates" },
        { items: IamCandidate[]; canManageProjectIam?: boolean }
      >("mandatoPlatformIam", { version: 1, action: "listCandidates" });
      if (request !== iamDirectoryRequest.current) return;
      setIamCandidates(result.items || []);
      const status = result.canManageProjectIam === true ? "owner" : result.canManageProjectIam === false ? "restricted" : "unsupported";
      setIamDirectory({ uid: iamOperatorUid, status });
    } catch (err) {
      if (request !== iamDirectoryRequest.current) return;
      setIamCandidates([]);
      setIamDirectory({ uid: iamOperatorUid, status: "error" });
      const normalized = err instanceof BackendCallableError ? err : null;
      setIamMsg(mapReasonToPtBr(normalized?.reason, normalized?.message || "Não foi possível consultar os candidatos IAM."));
    }
  }, [iamOperatorUid]);

  async function revokeIamAdmin() {
    if (!candidateToRevoke?.uid || !candidateToRevoke.revocationRevision || revokingAdmin) return;
    setRevokingAdmin(true);
    setIamMsg(null);
    try {
      const receipt = await callCallable<Record<string, unknown>, { version: 1; status: string }>("mandatoPlatformIam", {
        version: 1,
        action: "revokeAdmin",
        targetUid: candidateToRevoke.uid,
        revision: candidateToRevoke.revocationRevision,
      });
      if (receipt?.version !== 1 || receipt.status !== "completed") throw new Error("A revogação não foi confirmada.");
      showToast("Acesso global revogado.", "success");
    } catch (err) {
      setIamMsg(err instanceof Error ? err.message : "Não foi possível confirmar a revogação.");
    } finally {
      setCandidateToRevoke(null);
      await loadIamCandidates();
      setRevokingAdmin(false);
    }
  }
  const [confirmActivateUid, setConfirmActivateUid] = useState<string | null>(null);

  const isPlatformAuthorized =
    Boolean(user && accessContext?.uid === user.uid && accessContext.platformAdmin &&
      accessContext.capabilities.includes("platform.enter"));

  useEffect(() => {
    if (!isPlatformAuthorized || tab !== "iam" || !firebaseEnvironment.iamAdminEnabled) return;
    setIamMsg(null);
    void loadIamCandidates();
    return () => { iamDirectoryRequest.current += 1; };
  }, [isPlatformAuthorized, loadIamCandidates, tab]);

  const runMutation = useCallback(
    async <TRes,>(
      targetCallable: "mandatoPlatformBilling" | "mandatoPlatform",
      actionLabel: string,
      buildPayload: (operationId: string) => Record<string, unknown>,
      existingOperationId?: string,
      recoveryMeta?: {
        actionKind?: string;
        tenantId?: string;
        recipient?: string;
        reportError?: (error: BackendCallableError) => void;
      },
    ): Promise<TRes | null> => {
      if (mutationInFlight.current || (pendingRecovery && !existingOperationId)) return null;
      const operationId = existingOperationId || generateOperationId();
      const payload = buildPayload(operationId);
      mutationInFlight.current = true;
      setStatusError(null);
      setPendingRecovery(null);
      setLoading(true);
      try {
        const res = await callCallable<Record<string, unknown>, TRes>(
          targetCallable,
          payload,
        );
        const receipt = res as { version?: number; status?: string; operationId?: string; resourceId?: string; revision?: number; token?: string; state?: string; supportToken?: string };
        if (payload.action === "createSupportSession") {
          if (!validCapability(receipt?.supportToken)) throw new Error("Recibo de suporte inválido.");
        } else if (payload.action === "revokeSupportSession") {
          if (receipt?.state !== "revoked") throw new Error("Recibo de revogação inválido.");
        } else if (receipt?.version !== 1 || receipt.status !== "completed" ||
            receipt.operationId !== operationId || typeof receipt.resourceId !== "string" ||
            !Number.isSafeInteger(receipt.revision) ||
            (receipt.token !== undefined && !validCapability(receipt.token))) {
          throw new Error("Recibo de operação inválido.");
        }
        return res;
      } catch (err) {
        const normalized =
          err instanceof BackendCallableError
            ? err
            : new BackendCallableError("unknown", "Falha inesperada na operação de plataforma.");
        const msg = mapReasonToPtBr(normalized.reason, normalized.message);
        if (recoveryMeta?.reportError && !normalized.isUncertain) recoveryMeta.reportError(normalized);
        else setStatusError(msg);
        if (normalized.isUncertain) {
          setPendingRecovery({
            operationId,
            actionLabel,
            actionKind: recoveryMeta?.actionKind || (typeof payload.action === "string" ? payload.action : undefined),
            tenantId: recoveryMeta?.tenantId || (typeof payload.tenantId === "string" ? payload.tenantId : undefined),
            recipient: recoveryMeta?.recipient,
            message: `${msg} Use "Consultar recibo" para confirmar se a operação foi concluída antes de gerar outra tentativa.`,
            targetCallable,
            retryPayload: payload,
          });
        }
        return null;
      } finally {
        mutationInFlight.current = false;
        setLoading(false);
      }
    },
    [pendingRecovery],
  );

  const reportCoreReadError = useCallback((err: unknown) => {
    const normalized = err instanceof BackendCallableError
      ? err
      : new BackendCallableError("unknown", "Erro ao carregar dados do console Superadmin.");
    setStatusError(mapReasonToPtBr(normalized.reason, normalized.message));
    if (normalized.code === "permission-denied" || normalized.code === "unauthenticated") {
      coreCatalogGeneration.current += 1;
      deploymentListGeneration.current += 1;
      setPermissions([]);
      setPlans([]);
      setDeployments([]);
      setCoreCatalogLoading(false);
      setDeploymentListLoading(false);
      markSessionRevoked();
    }
  }, [markSessionRevoked]);

  const loadCoreCatalog = useCallback(async () => {
    if (!isPlatformAuthorized) return;
    const generation = ++coreCatalogGeneration.current;
    setCoreCatalogLoading(true);
    setStatusError(null);
    const permitted = () => generation === coreCatalogGeneration.current;
    const onError = (err: unknown) => { if (permitted()) reportCoreReadError(err); };
    await Promise.all([
      callCallable<{ version: 1; action: "listPermissionCatalog" }, { items: PermissionCatalogItem[] }>(
        "mandatoPlatformBilling", { version: 1, action: "listPermissionCatalog" },
      ).then(res => { if (permitted()) setPermissions(res.items || []); }).catch(onError),
      callCallable<{ version: 1; action: "listPlans" }, { items: BillingPlanDto[] }>(
        "mandatoPlatformBilling", { version: 1, action: "listPlans" },
      ).then(res => {
        if (!permitted()) return;
        const items = res.items || [];
        setPlans(items);
        setCreatePlanId(previous => previous || items.find(plan => plan.status === "active")?.id || "");
      }).catch(onError),
    ]);
    if (permitted()) setCoreCatalogLoading(false);
  }, [isPlatformAuthorized, reportCoreReadError]);

  const loadDeploymentList = useCallback(async () => {
    if (!isPlatformAuthorized) return;
    const generation = ++deploymentListGeneration.current;
    const filter = deploymentFilterRef.current;
    setDeploymentListLoading(true);
    setStatusError(null);
    try {
      const res = await callCallable<Record<string, unknown>, { items: DeploymentSummaryDto[] }>(
        "mandatoPlatformBilling", {
          version: 1, action: "listDeployments",
          ...(filter !== "all" ? { status: filter } : {}),
        },
      );
      if (generation === deploymentListGeneration.current && filter === deploymentFilterRef.current) setDeployments(res.items || []);
    } catch (err) {
      if (generation === deploymentListGeneration.current) reportCoreReadError(err);
    } finally {
      if (generation === deploymentListGeneration.current) setDeploymentListLoading(false);
    }
  }, [isPlatformAuthorized, reportCoreReadError]);

  const loadCoreData = useCallback(async () => {
    await Promise.all([loadCoreCatalog(), loadDeploymentList()]);
  }, [loadCoreCatalog, loadDeploymentList]);

  useEffect(() => {
    if (isPlatformAuthorized) void loadCoreCatalog();
    return () => { coreCatalogGeneration.current += 1; };
  }, [isPlatformAuthorized, loadCoreCatalog]);

  useEffect(() => {
    if (isPlatformAuthorized) void loadDeploymentList();
    return () => { deploymentListGeneration.current += 1; };
  }, [deploymentFilter, isPlatformAuthorized, loadDeploymentList]);

  const loadOfficialCatalog = useCallback(
    async (source: "camara" | "senado") => {
      if (!isPlatformAuthorized) return;
      const generation = ++catalogGeneration.current;
      setCatalogLoading(true);
      setCatalogError("");
      setCatalogRows([]);
      setSelectedOfficialId("");
      try {
        const res = await callCallable<
          { version: 1; action: "listIdentityCatalog"; source: "camara" | "senado" },
          { items: OfficialIdentityItem[] }
        >("mandatoPlatform", {
          version: 1,
          action: "listIdentityCatalog",
          source,
        });
        if (!Array.isArray(res?.items)) throw new Error("Catálogo incompatível.");
        if (generation === catalogGeneration.current) setCatalogRows(res.items);
      } catch {
        if (generation === catalogGeneration.current) setCatalogError("Catálogo oficial indisponível.");
      } finally {
        if (generation === catalogGeneration.current) setCatalogLoading(false);
      }
    },
    [isPlatformAuthorized],
  );

  useEffect(() => {
    if (isPlatformAuthorized && tab === "implantacoes") {
      void loadOfficialCatalog(identitySource);
    }
  }, [identitySource, isPlatformAuthorized, loadOfficialCatalog, tab]);

  const loadLegacyTenants = useCallback(
    async (cursor?: string | null) => {
      setLoading(true);
      setStatusError(null);
      try {
        const res = await callCallable<
          Record<string, unknown>,
          {
            items: Array<{ id: string; displayName: string; status: string; revision: number | null }>;
            nextCursor: string | null;
          }
        >("mandatoPlatform", {
          version: 1,
          action: "listTenants",
          pageSize: 20,
          ...(cursor ? { cursor } : {}),
        });
        setLegacyTenants(res.items || []);
        setLegacyCursor(res.nextCursor || null);
      } catch (err) {
        const normalized =
          err instanceof BackendCallableError
            ? err
            : new BackendCallableError("unknown", "Erro ao listar gabinetes na plataforma.");
        setStatusError(mapReasonToPtBr(normalized.reason, normalized.message));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (isPlatformAuthorized && tab === "suporte" && legacyTenants.length === 0) {
      void loadLegacyTenants();
    }
  }, [isPlatformAuthorized, legacyTenants.length, loadLegacyTenants, tab]);

  const loadDeploymentDetail = useCallback(async (tenantId: string, openModal = false) => {
    setSelectedTenantId(tenantId);
    if (openModal) {
      setManageModalOpen(true);
    }
    setDeploymentDetail((prev) => (prev?.tenantId === tenantId ? prev : null));
    setPlanChangePreview(null);
    setPlanChangeError("");
    setAdvancePlanConfirm(false);
    setAdvancePlanError("");
    setChangePlanId("");
    setChangeCompetence("");
    setShowCpf(false);
    setConfirmCancelTenantId(null);
    setDetailLoading(true);
    setLoading(true);
    setStatusError(null);
    try {
      const detail = await callCallable<
        { version: 1; action: "getDeployment"; tenantId: string },
        DeploymentDetailDto
      >("mandatoPlatformBilling", {
        version: 1,
        action: "getDeployment",
        tenantId,
      });
      setDeploymentDetail(detail);
      const lastCompetence = lastAgreementTerm(detail)?.effectiveCompetence ?? "";
      const current = billingMonthStr();
      setChangeCompetence(nextMonthStr(lastCompetence > current ? lastCompetence : current));
      setCfgBaseYear(detail.baseYear ?? 2026);
      setCfgDueDay(detail.dueDay ?? 10);
      setReissueRecipient(detail.invitation?.recipient || "");
    } catch (err) {
      const normalized =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Erro ao carregar implantação.");
      setStatusError(mapReasonToPtBr(normalized.reason, normalized.message));
    } finally {
      setDetailLoading(false);
      setLoading(false);
    }
  }, []);

  const latestTerm = deploymentDetail ? lastAgreementTerm(deploymentDetail) : undefined;
  const currentCompetence = billingMonthStr();
  const currentTerm = deploymentDetail?.terms.filter(term => term.effectiveCompetence <= currentCompetence)
    .sort((left, right) => right.effectiveCompetence.localeCompare(left.effectiveCompetence))[0];
  const nextTerm = deploymentDetail?.terms.filter(term => term.effectiveCompetence > currentCompetence)
    .sort((left, right) => left.effectiveCompetence.localeCompare(right.effectiveCompetence))[0];
  const advanceAdded = nextTerm?.permissionIds.filter(permission => !currentTerm?.permissionIds.includes(permission)) ?? [];
  const advanceSupported = deploymentDetail?.capabilities?.includes("advancePlanAccess") === true;
  const advanceAvailable = Boolean(advanceSupported && currentTerm && nextTerm && advanceAdded.length &&
    currentTerm.permissionIds.every(permission => nextTerm.permissionIds.includes(permission)) &&
    deploymentDetail?.earlyAccess?.effectiveCompetence !== nextTerm.effectiveCompetence);
  const lastCompetence = latestTerm?.effectiveCompetence ?? "";
  const minPlanCompetence = nextMonthStr(lastCompetence > currentCompetence ? lastCompetence : currentCompetence);
  const eligiblePlans = plans.filter(plan => plan.status === "active" && plan.id !== latestTerm?.planId);
  const targetPlan = eligiblePlans.find(plan => plan.id === changePlanId);
  const validPlanCompetence = /^\d{4}-(0[1-9]|1[0-2])$/.test(changeCompetence) &&
    changeCompetence >= minPlanCompetence && changeCompetence <= "2100-12";

  async function previewPlanChange() {
    if (!deploymentDetail || !targetPlan || !validPlanCompetence || planChangeLoading) return;
    setPlanChangeError("");
    setPlanChangePreview(null);
    setPlanChangeLoading(true);
    try {
      const preview = await callCallable<Record<string, unknown>, PlanChangePreviewDto>(
        "mandatoPlatformBilling",
        {
          version: 1,
          action: "previewPlanChange",
          tenantId: deploymentDetail.tenantId,
          planId: targetPlan.id,
          planRevision: targetPlan.revision,
          effectiveCompetence: changeCompetence,
        },
      );
      if (preview?.version !== 1 || preview.effectiveCompetence !== changeCompetence ||
        !Array.isArray(preview.removedPermissionIds) || !Array.isArray(preview.affectedProfiles) ||
        !Array.isArray(preview.affectedUsers)) throw new Error("Prévia incompatível com a troca solicitada.");
      setPlanChangePreview({
        impact: preview,
        tenantId: deploymentDetail.tenantId,
        agreementRevision: deploymentDetail.revision,
        planId: targetPlan.id,
        planRevision: targetPlan.revision,
      });
    } catch (error) {
      const reason = error instanceof BackendCallableError ? error.reason : null;
      setPlanChangeError(reason === "SCHEDULE_CONFLICT"
        ? planScheduleConflict
        : mapReasonToPtBr(reason, "Não foi possível consultar a prévia da troca de plano."));
    } finally {
      setPlanChangeLoading(false);
    }
  }

  const handleInspectRecovery = useCallback(async () => {
    if (!pendingRecovery) return;
    setLoading(true);
    setStatusError(null);
    try {
      const res = await callCallable<Record<string, unknown>, Record<string, unknown>>(
        pendingRecovery.targetCallable,
        {
          version: 1,
          action: "inspectOperation",
          operationId: pendingRecovery.operationId,
        },
      );
      if (res?.version !== 1 || res.operationId !== pendingRecovery.operationId ||
          (res.status !== "completed" && res.status !== "unknown")) {
        throw new Error("Recibo incompatível com a operação.");
      }
      if (res.status === "completed") {
        if (typeof res.resourceId !== "string" || !Number.isSafeInteger(res.revision)) {
          throw new Error("Recibo incompleto.");
        }
        const resourceId = res.resourceId;
        const isInviteEmit =
          pendingRecovery.actionKind === "createDeployment" ||
          pendingRecovery.actionKind === "reissueAdministratorInvitation";
        if (validCapability(res.token) && resourceId) {
          setIssuedInvite({
            tenantId: resourceId,
            recipient: pendingRecovery.recipient || createRecipient || reissueRecipient || "",
            token: res.token,
            expiresAt: String(res.expiresAt ?? ""),
          });
        } else if (isInviteEmit && resourceId) {
          showToast(
            `Implantação/convite ${resourceId} confirmado no servidor. Por segurança, o recibo não guarda o token; use "Reemitir convite" para obter um novo link.`,
            "warning",
          );
        } else {
          showToast(
            `Recibo confirmado no servidor (${pendingRecovery.actionLabel}): revisão ${String(res.revision ?? "—")}.`,
            "success",
          );
        }
        setPendingRecovery(null);
        if (pendingRecovery.targetCallable === "mandatoPlatformBilling") {
          await loadCoreData();
          if (
            resourceId &&
            [
              "createDeployment",
              "configureDeployment",
              "activateDeployment",
              "reissueAdministratorInvitation",
              "cancelDeployment",
              "changePlan",
            ].includes(pendingRecovery.actionKind || "")
          ) {
            await loadDeploymentDetail(resourceId);
          } else if (
            resourceId &&
            ["recordPayment", "reversePayment"].includes(pendingRecovery.actionKind || "")
          ) {
            const invDetail = await callCallable<
              { version: 1; action: "getInvoice"; invoiceId: string },
              InvoiceDetailDto
            >("mandatoPlatformBilling", {
              version: 1,
              action: "getInvoice",
              invoiceId: resourceId,
            });
            setSelectedInvoice(invDetail);
          }
        } else if (pendingRecovery.targetCallable === "mandatoPlatform") {
          await loadLegacyTenants();
        }
      } else {
        setPendingRecovery((prev) =>
          prev
            ? {
                ...prev,
                lastInspectUnknown: true,
                message:
                  "Recibo retornou status 'unknown': o servidor não registrou esta operação. Você pode repetir com o mesmo identificador ou descartar o alerta.",
              }
            : null,
        );
        showToast(
          "A operação não foi registrada no servidor (status: unknown). Repetir com o mesmo UUID é seguro.",
          "warning",
        );
      }
    } catch (err) {
      const normalized =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao consultar recibo.");
      setStatusError(mapReasonToPtBr(normalized.reason, normalized.message));
    } finally {
      setLoading(false);
    }
  }, [createRecipient, loadCoreData, loadDeploymentDetail, loadLegacyTenants, pendingRecovery, reissueRecipient, showToast]);

  const handleRetryPendingOperation = useCallback(async () => {
    if (!pendingRecovery?.retryPayload || !pendingRecovery.lastInspectUnknown) return;
    const saved = pendingRecovery;
    const res = await runMutation<Record<string, unknown>>(
      saved.targetCallable,
      saved.actionLabel,
      () => saved.retryPayload!,
      saved.operationId,
      {
        actionKind: saved.actionKind,
        tenantId: saved.tenantId,
        recipient: saved.recipient,
      },
    );
    if (res) {
      showToast(`Operação "${saved.actionLabel}" concluída na repetição idempotente.`, "success");
      if (validCapability(res.token) && res.resourceId) {
        setIssuedInvite({
          tenantId: String(res.resourceId),
          recipient: saved.recipient || createRecipient || reissueRecipient || "",
          token: res.token,
          expiresAt: String(res.expiresAt ?? ""),
        });
      }
      if (!validCapability(res.token) && ["createDeployment", "reissueAdministratorInvitation"].includes(saved.actionKind || "")) {
        showToast('Implantação confirmada. Use "Reemitir convite" para obter um novo link.', "warning");
      }
      if (saved.targetCallable === "mandatoPlatformBilling") {
        await loadCoreData();
        const tid = typeof res.resourceId === "string" ? res.resourceId : saved.tenantId;
        if (
          tid &&
          [
            "createDeployment",
            "configureDeployment",
            "activateDeployment",
            "reissueAdministratorInvitation",
            "cancelDeployment",
            "changePlan",
          ].includes(saved.actionKind || "")
        ) {
          await loadDeploymentDetail(tid);
        }
      } else {
        await loadLegacyTenants();
      }
    }
  }, [createRecipient, loadCoreData, loadDeploymentDetail, loadLegacyTenants, pendingRecovery, reissueRecipient, runMutation, showToast]);

  const filteredCatalogRows = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list = q
      ? catalogRows.filter(
          (row) =>
            row.name.toLowerCase().includes(q) ||
            row.uf.toLowerCase().includes(q) ||
            row.party.toLowerCase().includes(q) ||
            row.id.includes(q),
        )
      : catalogRows;
    return list.slice(0, 60);
  }, [catalogRows, catalogSearch]);

  const selectedPlanObj = useMemo(
    () => plans.find((p) => p.id === createPlanId && p.status === "active") ?? null,
    [createPlanId, plans],
  );

  const inviteActivationUrl = useMemo(() => {
    if (!issuedInvite) return "";
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const params = new URLSearchParams();
    params.set("convite", issuedInvite.token);
    if (issuedInvite.recipient) params.set("email", issuedInvite.recipient);
    const umbrella = deploymentDetail?.tenantId === issuedInvite.tenantId && deploymentDetail.umbrella?.newDeployment;
    if (umbrella) params.set("tipo","new");
    return `${origin}/${umbrella ? "ativar-guarda-chuva" : "ativar-mandato"}#${params.toString()}`;
  }, [issuedInvite,deploymentDetail]);

  const [deploymentReview, setDeploymentReview] = useState<{
    name: string;
    plan: string;
    monthlyAmount: number;
    payload: {
      version: 1;
      action: "createDeployment";
      identity: { source: "camara" | "senado"; id: string; cpf: string; email: string };
      planId: string;
      planRevision: number;
      baseYear: number;
      sourceMode: string;
      recipient: string;
      dueDay: number;
      negotiatedAmountCents?: number;
      negotiationReason?: string;
    };
  } | null>(null);


  function handleCreateDeployment(e: React.FormEvent) {
    e.preventDefault();
    const official = catalogRows.find(row => row.id === selectedOfficialId);
    if (!official) return setStatusError("Selecione o parlamentar no catálogo oficial da Câmara ou Senado.");
    if (!isValidCpf(parlamentarCpf)) return setStatusError("Informe um CPF válido do parlamentar.");
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(parlamentarEmail.trim())) return setStatusError("Informe um e-mail válido do parlamentar.");
    if (!selectedPlanObj) return setStatusError("Selecione um plano ativo antes de implantar o gabinete.");
    const recipient = createRecipient.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      return setStatusError("Informe um e-mail válido para o administrador destinatário do convite.");
    }
    const negotiatedAmountCents = useNegotiatedAmount ? parseReaisToCents(negotiatedReais) : undefined;
    if (useNegotiatedAmount && ((negotiatedAmountCents ?? -1) < 0 || !negotiationReason.trim())) {
      return setStatusError("Informe a mensalidade negociada e a justificativa.");
    }
    setStatusError(null);
    setDeploymentReview({
      name: official.name,
      plan: selectedPlanObj.name,
      monthlyAmount: negotiatedAmountCents ?? selectedPlanObj.monthlyAmountCents,
      payload: {
        version: 1,
        action: "createDeployment",
        identity: { source: identitySource, id: official.id, cpf: parlamentarCpf.replace(/\D/g, ""), email: parlamentarEmail.trim().toLowerCase() },
        planId: selectedPlanObj.id,
        planRevision: selectedPlanObj.revision,
        baseYear: createBaseYear,
        sourceMode: "both",
        recipient,
        dueDay: createDueDay,
        ...(negotiatedAmountCents !== undefined ? { negotiatedAmountCents, negotiationReason: negotiationReason.trim() } : {}),
      },
    });
  }

  async function confirmDeployment() {
    if (!deploymentReview || loading || pendingRecovery) return;
    const { payload } = deploymentReview;
    setDeploymentReview(null);
    const res = await runMutation<{ resourceId: string; expiresAt: string; token?: string }>(
      "mandatoPlatformBilling", "Criar implantação",
      operationId => ({ ...payload, operationId }),
      undefined, { actionKind: "createDeployment", recipient: payload.recipient },
    );

    if (!res) return;
    if (validCapability(res.token)) {
      setIssuedInvite({ tenantId: res.resourceId, recipient: payload.recipient, token: res.token, expiresAt: res.expiresAt });
      showToast("Implantação confirmada. Copie o link de ativação.", "success");
    } else {
      showToast('Implantação confirmada. Use "Reemitir convite" para obter um novo link.', "warning");
    }
    await loadCoreData();
    await loadDeploymentDetail(res.resourceId);
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    const amountCents = parseReaisToCents(editPlanReais);
    if (amountCents < 0) {
      setStatusError("Mensalidade inválida.");
      return;
    }
    const cleanPlanId = editPlanId.trim();
    if (!cleanPlanId) {
      setStatusError("Informe o identificador técnico do plano (ex.: plano-prime).");
      return;
    }
    const res = await runMutation<{ resourceId: string; revision: number }>(
      "mandatoPlatformBilling",
      "Salvar plano",
      (operationId) => ({
        version: 1,
        action: "savePlan",
        operationId,
        planId: cleanPlanId,
        expectedRevision: editPlanRevision,
        status: editPlanStatus,
        plan: {
          name: editPlanName.trim(),
          description: editPlanDesc.trim(),
          monthlyAmountCents: amountCents,
          permissionIds: editPlanPerms,
        },
      }),
    );
    if (res) {
      showToast(`Plano ${res.resourceId} salvo (revisão ${res.revision}).`, "success");
      setEditPlanRevision(res.revision);
      await loadCoreData();
    }
  }

  const invoiceDeployment = deployments.find(deployment => deployment.tenantId === genInvoiceTenantId);
  const activatedAt = invoiceDeployment?.activatedAt ? Date.parse(invoiceDeployment.activatedAt) : NaN;
  const firstInvoiceCompetence = Number.isFinite(activatedAt) ? nextMonthStr(billingMonthStr(activatedAt)) : "";
  const invoiceWindowOpen = Boolean(firstInvoiceCompetence && firstInvoiceCompetence <= currentCompetence);
  const invoiceCompetenceAllowed = invoiceWindowOpen &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(genInvoiceCompetence) &&
    genInvoiceCompetence >= firstInvoiceCompetence && genInvoiceCompetence <= currentCompetence;

  async function generateInvoice() {
    if (!invoiceDeployment || !invoiceCompetenceAllowed || loading || pendingRecovery) return;
    setGenInvoiceError("");
    const res = await runMutation<{ resourceId: string }>(
      "mandatoPlatformBilling",
      "Gerar fatura",
      (operationId) => ({
        version: 1,
        action: "generateInvoice",
        operationId,
        tenantId: invoiceDeployment.tenantId,
        competence: genInvoiceCompetence,
      }),
      undefined,
      { reportError: error => setGenInvoiceError(error.reason === "INVOICE_NOT_ELIGIBLE"
        ? "O servidor recusou a emissão para este gabinete e competência. Atualize os gabinetes e confira a ativação e o limite de faturamento em caso de cancelamento."
        : mapReasonToPtBr(error.reason, error.message)) },
    );
    if (res) {
      showToast(`Fatura ${res.resourceId} gerada.`, "success");
      await handleSearchInvoices();
    }
  }

  async function handleSearchInvoices() {
    const request = ++invoiceSearchRequest.current;
    const validMonth = /^(20\d\d|2100)-(0[1-9]|1[0-2])$/;
    if (!validMonth.test(fromCompetence) || !validMonth.test(toCompetence)) {
      setInvoiceSearch({ status: "error", message: "Informe as competências inicial e final no formato AAAA-MM." });
      return;
    }
    if (fromCompetence > toCompetence) {
      setInvoiceSearch({ status: "error", message: "A competência final deve ser igual ou posterior à inicial." });
      return;
    }
    const firstMonthAfterRange = `${Number(fromCompetence.slice(0, 4)) + 1}${fromCompetence.slice(4)}`;
    if (toCompetence >= firstMonthAfterRange) {
      setInvoiceSearch({ status: "error", message: "Selecione um intervalo de até 12 competências." });
      return;
    }
    setInvoiceSearch({ status: "loading" });
    try {
      const result = await callCallable<Record<string, unknown>, InvoicesResultDto>("mandatoPlatformBilling", {
        version: 1,
        action: "listInvoices",
        fromCompetence,
        toCompetence,
        ...(invoiceTenantFilter.trim() ? { tenantId: invoiceTenantFilter.trim() } : {}),
        ...(invoiceStateFilter !== "all" ? { state: invoiceStateFilter } : {}),
      });
      if (request !== invoiceSearchRequest.current) return;
      if (result?.version !== 1 || !Array.isArray(result.items) || !result.totals ||
          ![result.totals.dueCents, result.totals.paidCents, result.totals.balanceCents].every(Number.isSafeInteger)) {
        setInvoiceSearch({ status: "error", message: "O servidor devolveu uma resposta inválida. Tente buscar novamente." });
        return;
      }
      setInvoiceSearch({ status: "success", result });
    } catch (err) {
      if (request !== invoiceSearchRequest.current) return;
      const fallback = "Não foi possível consultar as faturas. Tente novamente.";
      const message = err instanceof BackendCallableError && !err.isUncertain
        ? mapReasonToPtBr(err.reason, fallback)
        : fallback;
      setInvoiceSearch({ status: "error", message });
    }
  }

  async function loadSupportPermissionsForTenant(tenantId: string) {
    setSupportTenantId(tenantId);
    setLoading(true);
    setStatusError(null);
    try {
      const res = await callCallable<
        { version: 1; action: "listSupportPermissions"; tenantId: string },
        { items: PermissionCatalogItem[] }
      >("mandatoPlatform", {
        version: 1,
        action: "listSupportPermissions",
        tenantId,
      });
      setSupportPerms(res.items || []);
      setSelectedSupportPerms((res.items || []).map((i) => i.id));
    } catch (err) {
      const normalized =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Erro ao consultar permissões delegáveis de suporte.");
      setStatusError(mapReasonToPtBr(normalized.reason, normalized.message));
    } finally {
      setLoading(false);
    }
  }

  const permissionsByPage = useMemo(() => {
    const areas = new Map<string, Map<string, PermissionCatalogItem[]>>();
    for (const item of permissions) {
      const destination = permissionPages.find(([prefix]) => item.id.startsWith(prefix))?.[1]
        ?? `Outras permissões · ${item.areaId}`;
      const [macro, page] = destination.split(" · ");
      const pages = areas.get(macro) ?? new Map<string, PermissionCatalogItem[]>();
      pages.set(page, [...(pages.get(page) ?? []), item]);
      areas.set(macro, pages);
    }
    return [...areas];
  }, [permissions]);

  function togglePlanPermissions(items: PermissionCatalogItem[]) {
    const ids = new Set(items.map(item => item.id));
    setEditPlanPerms(previous => items.every(item => previous.includes(item.id))
      ? previous.filter(id => !ids.has(id))
      : [...new Set([...previous, ...ids])]);
  }

  // Access gate views
  if (!authReady || accessLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <GlassPanel className="max-w-md w-full p-8 flex flex-col items-center text-center gap-3">
          <LoadingIndicator>Validando acesso ao Console da Plataforma…</LoadingIndicator>
        </GlassPanel>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <GlassPanel className="max-w-lg w-full p-8 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded prime-gradient text-light-on-primary flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </span>
            <div>
              <h1 className="font-headline text-headline-md">Console Superadmin</h1>
              <p className="text-body-sm text-light-on-surface-variant">
                Autenticação institucional obrigatória para operar implantações da plataforma.
              </p>
            </div>
          </div>
          {!firebaseConfigured && (
            <div className="p-3 rounded bg-light-error-container text-light-on-error-container text-body-sm">
              Firebase Web SDK não configurado neste ambiente. Configure <code>.env.local</code> ou ative os emuladores.
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Link
              href="/entrar"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
            >
              <LogIn className="w-4 h-4" />
              <span>Entrar com E-mail e Senha (/entrar)</span>
            </Link>
            {firebaseConfigured && (
              <SpatialButton variant="outline"
                type="button"
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-surface-variant border border-light-outline-variant text-label-sm"
              >
                <KeyRound className="w-4 h-4" />
                <span>Entrar com Google</span>
              </SpatialButton>
            )}
          </div>
        </GlassPanel>
      </div>
    );
  }

  if (!isPlatformAuthorized) {
    const isTransient = Boolean(accessError?.isUncertain);
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <GlassPanel className="max-w-lg w-full p-8 flex flex-col gap-4">
          <div className="flex items-center gap-3 text-light-error dark:text-dark-error">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <h1 className="font-headline text-headline-md">
              {isTransient
                ? "Verificação de Plataforma Temporariamente Indisponível"
                : "Acesso Negado ao Console Superadmin"}
            </h1>
          </div>
          <p className="text-body-sm text-light-on-surface-variant">
            {isTransient
              ? "Não foi possível confirmar o acesso em getMandatoAccess devido a indisponibilidade de rede ou serviço. O console permanece fechado até nova confirmação."
              : (
                <>
                  A conta autenticada (<code>{user.email}</code>) não recebeu autorização de administrador de plataforma em{" "}
                  <code>getMandatoAccess</code>.
                </>
              )}
          </p>
          {accessError && (
            <p className="text-body-sm text-light-error dark:text-dark-error">
              Motivo: {accessError.message} {accessError.reason ? `(${accessError.reason})` : ""}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <SpatialButton variant="primary"
              type="button"
              onClick={() => void refreshSessionContext()}
              className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
            >
              Revalidar acesso
            </SpatialButton>
            {accessContext?.capabilities.includes("workspace.enter") && (
              <Link
                href="/dashboard"
                className="px-4 py-2 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
              >
                Ir para o Gabinete
              </Link>
            )}
            <Link
              href="/entrar"
              className="px-4 py-2 rounded bg-light-surface border border-light-outline-variant text-label-sm"
            >
              Trocar conta (/entrar)
            </Link>
            <SpatialButton variant="outline"
              type="button"
              onClick={() => void logOut()}
              className="px-4 py-2 rounded text-light-error text-label-sm"
            >
              Sair
            </SpatialButton>
          </div>
        </GlassPanel>
      </div>
    );
  }

  return (
    <div className="flex flex-col frosted-screen-container">
      <header className="sticky top-0 z-30 min-h-16 bg-light-surface/90 dark:bg-dark-surface/90 backdrop-blur-md border-b border-light-outline-variant dark:border-dark-outline-variant px-4 sm:px-gutter-lg py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded prime-gradient text-light-on-primary flex items-center justify-center shadow-soft-btn">
            <Shield className="w-5 h-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-headline text-title-md">Mandato Prime · Superadmin</span>
            </div>
            <span className="text-label-sm text-light-outline">
              {user.email} · platform.enter ativo
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {accessContext?.workspace && (
            <Link
              href="/dashboard"
              className="px-3 py-1.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm whitespace-nowrap"
            >
              Abrir Gabinete
            </Link>
          )}
          <SpatialButton variant="outline"
            type="button"
            onClick={() => void refreshSessionContext()}
            className="px-3 py-1.5 rounded border border-light-outline-variant text-label-sm whitespace-nowrap"
          >
            Revalidar acesso
          </SpatialButton>
          <SpatialButton variant="outline"
            type="button"
            onClick={toggleDarkMode}
            aria-label="Alternar tema"
            className="w-9 h-9 rounded border border-light-outline-variant flex items-center justify-center"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </SpatialButton>
          <SpatialButton variant="outline"
            type="button"
            onClick={() => void logOut()}
            aria-label="Encerrar sessão"
            className="w-9 h-9 rounded border border-light-outline-variant flex items-center justify-center text-light-error"
          >
            <LogOut className="w-4 h-4" />
          </SpatialButton>
        </div>
      </header>

      <main className="max-w-7xl w-full min-w-0 mx-auto flex-1 p-4 sm:p-gutter-lg flex flex-col gap-gutter-lg">
        <PageHeader
          eyebrow="Administração da Plataforma"
          title="Console da Plataforma · Implantações, Planos, Faturas e Suporte"
          description="Gerencie implantações de gabinetes com identidade oficial e CPF do parlamentar, emita convites exclusivos, administre planos e registre pagamentos."
          actions={
            <div className="inline-flex flex-wrap p-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant">
              {(
                [
                  { id: "implantacoes", label: "Implantações" },
                  { id: "planos", label: "Planos" },
                  { id: "faturamento", label: "Faturas" },
                  { id: "suporte", label: "Suporte" },
                  { id: "emails", label: "E-mails" },
                  ...(firebaseEnvironment.iamAdminEnabled
                    ? [{ id: "iam", label: "IAM" } as const]
                    : []),
                ] as const
              ).map((t) => (
                <SpatialButton variant="primary"
                  key={t.id}
                  type="button"
                  aria-pressed={tab === t.id}
                  onClick={() => {
                    setTab(t.id);
                    if (t.id === "suporte" && legacyTenants.length === 0) {
                      void loadLegacyTenants();
                    }
                  }}
                  className={
                    tab === t.id
                      ? "px-3 py-1.5 rounded-sm prime-gradient text-light-on-primary shadow-soft-btn text-label-sm whitespace-nowrap"
                      : "px-3 py-1.5 rounded-sm text-label-sm text-light-on-surface-variant whitespace-nowrap"
                  }
                >
                  {t.label}
                </SpatialButton>
              ))}
            </div>
          }
        />

        {statusError && !manageModalOpen && (
          <div
            role="alert"
            className="p-4 rounded-md bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-body-sm flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold">Falha na operação</p>
              <p>{statusError}</p>
            </div>
          </div>
        )}

        {pendingRecovery && (
          <div className="p-4 rounded-md bg-light-tertiary-container/60 dark:bg-dark-tertiary-container/50 atomic-border flex flex-wrap items-center justify-between gap-3">
            <div className="text-body-sm flex-1 min-w-[260px]">
              <p className="font-semibold">
                Resultado incerto para: {pendingRecovery.actionLabel}
              </p>
              <p className="text-light-on-surface-variant">
                {pendingRecovery.message} (<code>operationId: {pendingRecovery.operationId}</code>)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SpatialButton variant="primary"
                type="button"
                disabled={loading}
                onClick={() => void handleInspectRecovery()}
                className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn whitespace-nowrap"
              >
                Consultar recibo (inspectOperation)
              </SpatialButton>
              {pendingRecovery.lastInspectUnknown && pendingRecovery.retryPayload && (
                <SpatialButton variant="outline"
                  type="button"
                  disabled={loading}
                  onClick={() => void handleRetryPendingOperation()}
                  className="px-3.5 py-2 rounded bg-light-surface border border-light-outline-variant text-label-sm whitespace-nowrap"
                >
                  Repetir operação com segurança
                </SpatialButton>
              )}
              <SpatialButton variant="ghost"
                type="button"
                disabled={loading}
                onClick={() => setPendingRecovery(null)}
                className="px-2.5 py-2 rounded text-label-sm text-light-outline hover:underline"
              >
                Dispensar
              </SpatialButton>
            </div>
          </div>
        )}

        {issuedInvite && (
          <GlassPanel className="p-gutter-md flex flex-col gap-2 bg-light-secondary-container/35 dark:bg-dark-secondary-container/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-light-secondary dark:text-dark-secondary font-semibold text-body-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>
                  Convite único de implantação emitido para {issuedInvite.tenantId}
                </span>
              </div>
              <SpatialButton variant="ghost"
                type="button"
                onClick={() => setIssuedInvite(null)}
                className="text-label-sm text-light-outline hover:underline"
              >
                Ocultar da tela
              </SpatialButton>
            </div>
            <p className="text-body-sm text-light-on-surface-variant">
              Destinatário: <strong>{issuedInvite.recipient}</strong> · Validade:{" "}
              <span className="tabular-nums">
                {issuedInvite.expiresAt
                  ? new Date(issuedInvite.expiresAt).toLocaleString("pt-BR")
                  : "7 dias"}
              </span>
              . O token é exibido apenas nesta sessão e não fica gravado no navegador.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteActivationUrl}
                aria-label="Link exclusivo de ativação"
                className="flex-1 min-w-0 px-3 py-2 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant font-mono text-[12px]"
              />
              <SpatialButton variant="primary"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(inviteActivationUrl);
                    showToast("Link de ativação copiado para envio.", "success");
                  } catch {
                    showToast("Selecione o link e copie manualmente.", "warning");
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded prime-gradient text-light-on-primary text-label-sm whitespace-nowrap"
              >
                <Copy className="w-4 h-4" />
                <span>Copiar link de ativação</span>
              </SpatialButton>
              <a
                href={inviteActivationUrl}
                className="inline-flex items-center px-3.5 py-2 rounded bg-light-primary-container text-light-on-primary-container text-label-sm"
              >
                Abrir convite nesta aba
              </a>
            </div>
            {!manageModalOpen && <InvitationEmailDelivery delivery={inviteEmailDelivery} />}
          </GlassPanel>
        )}

        {deploymentReview && (
          <Modal open onClose={() => setDeploymentReview(null)} title="Revisar implantação">
            <div className="flex flex-col gap-4">
              <p className="break-words">{deploymentReview.name} · {deploymentReview.plan} · {formatCents(deploymentReview.monthlyAmount)}/mês</p>
              <p className="break-all">E-mail do parlamentar: {deploymentReview.payload.identity.email}</p>
              <p className="break-all">Destinatário: {deploymentReview.payload.recipient}</p>
              <p>Exercício {deploymentReview.payload.baseYear} · Vencimento no dia {deploymentReview.payload.dueDay}</p>
              <p>Fontes públicas e autenticadas</p>
              <div className="flex flex-wrap gap-2">
                <SpatialButton variant="primary" type="button" className="rounded prime-gradient text-light-on-primary px-4 py-2" onClick={() => void confirmDeployment()}>
                  Confirmar implantação e emitir convite
                </SpatialButton>
                <SpatialButton variant="outline" type="button" className="rounded bg-light-surface-variant px-4 py-2" onClick={() => setDeploymentReview(null)}>
                  Voltar aos dados
                </SpatialButton>
              </div>
            </div>
          </Modal>
        )}

        {/* TAB 1: IMPLANTAÇÕES */}
        {tab === "implantacoes" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
            {/* Nova Implantação */}
            <GlassPanel className="lg:col-span-5 min-w-0 p-gutter-lg flex flex-col gap-4">
              <div>
                <h2 className="font-headline text-title-md">
                  Nova Implantação de Gabinete
                </h2>
                <p className="text-body-sm text-light-on-surface-variant">
                  Selecione o parlamentar oficial, informe o CPF e o e-mail do parlamentar, defina o plano e emita o convite do administrador inicial.
                </p>
              </div>

              <form onSubmit={handleCreateDeployment} className="flex flex-col gap-3">
                <div className="flex gap-2">
                  {(["camara", "senado"] as const).map((src) => (
                    <SpatialButton variant="primary"
                      key={src}
                      type="button"
                      onClick={() => {
                        if (src === identitySource) return;
                        setCatalogRows([]);
                        setIdentitySource(src);
                        setSelectedOfficialId("");
                      }}
                      className={`flex-1 py-2 rounded text-label-sm border ${
                        identitySource === src
                          ? "bg-light-primary-container dark:bg-dark-primary-container border-light-primary text-light-on-primary-container dark:text-dark-on-primary-container"
                          : "bg-light-surface dark:bg-dark-surface-variant border-light-outline-variant"
                      }`}
                    >
                      {src === "camara" ? "Câmara dos Deputados" : "Senado Federal"}
                    </SpatialButton>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-outline" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Filtrar parlamentar por nome, UF, partido ou ID..."
                    className="w-full pl-9 pr-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm" aria-label="Filtrar parlamentar por nome, UF, partido ou ID..."
                  />
                </div>

                <select
                  aria-label="Parlamentar oficial"
                  disabled={catalogLoading || Boolean(catalogError)}
                  value={selectedOfficialId}
                  onChange={(e) => setSelectedOfficialId(e.target.value)}
                  required
                  className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
                >
                  <option value="">
                    {catalogLoading
                      ? "Carregando catálogo oficial..."
                      : `Selecione o parlamentar (${catalogRows.length} disponíveis)`}
                  </option>
                  {filteredCatalogRows.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name} ({row.party || "S/P"}/{row.uf.toUpperCase()}) — ID {row.id}
                    </option>
                  ))}
                </select>

                {catalogError && (
                  <div role="alert">
                    <p>{catalogError}</p>
                    <SpatialButton variant="ghost" type="button" onClick={() => void loadOfficialCatalog(identitySource)} className="underline">Recarregar catálogo</SpatialButton>
                  </div>
                )}
                <div className="flex flex-col gap-1">
                  <label htmlFor="deployment-parliamentarian-email" className="text-label-sm text-light-outline">E-mail do parlamentar *</label>
                  <input id="deployment-parliamentarian-email" type="email" required maxLength={254} value={parlamentarEmail} onChange={e=>setParlamentarEmail(e.target.value)} className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm" />
                  <p className="text-body-sm text-light-on-surface-variant">Contato do parlamentar. O convite será enviado ao administrador inicial informado abaixo.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="deployment-cpf" className="text-label-sm text-light-outline">
                      CPF do Parlamentar *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      id="deployment-cpf"
                      value={parlamentarCpf}
                      onChange={(e) => setParlamentarCpf(formatCpfInput(e.target.value))}
                      placeholder="000.000.000-00"
                      maxLength={14}
                      className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-label-sm text-light-outline">
                      E-mail do Administrador *
                    </label>
                    <input
                      type="email"
                      required
                      aria-label="E-mail do administrador inicial"
                      value={createRecipient}
                      onChange={(e) => setCreateRecipient(e.target.value)}
                      placeholder="admin@gabinete.leg.br"
                      className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-label-sm text-light-outline">Plano *</label>
                  <select
                    aria-label="Plano ativo"
                    value={createPlanId}
                    onChange={(e) => setCreatePlanId(e.target.value)}
                    required
                    className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
                  >
                    <option value="">Selecione um plano ativo</option>
                    {plans
                      .filter((p) => p.status === "active")
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (rev. {p.revision}) · {formatCents(p.monthlyAmountCents)}/mês
                        </option>
                      ))}
                  </select>
                  {plans.filter((p) => p.status === "active").length === 0 && (
                    <div className="flex items-center justify-between gap-2 p-2 rounded bg-light-tertiary-container/40 text-[12px]">
                      <span>Nenhum plano ativo cadastrado para implantação.</span>
                      <SpatialButton variant="ghost"
                        type="button"
                        onClick={() => setTab("planos")}
                        className="text-light-primary font-semibold hover:underline shrink-0"
                      >
                        Criar plano na aba Planos →
                      </SpatialButton>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-label-sm text-light-outline">Ano Base</label>
                    <input
                      type="number"
                      min={2000}
                      max={2100}
                      value={createBaseYear}
                      onChange={(e) => setCreateBaseYear(Number(e.target.value))}
                      className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm tabular-nums" aria-label="Ano Base"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-label-sm text-light-outline">Vencimento</label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={createDueDay}
                      onChange={(e) => setCreateDueDay(Number(e.target.value))}
                      className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm tabular-nums" aria-label="Vencimento"
                    />
                  </div>
                </div>
                <p className="text-body-sm text-light-on-surface-variant">Fontes públicas e autenticadas incluídas em todas as implantações.</p>

                <label className="flex items-center gap-2 text-body-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useNegotiatedAmount}
                    onChange={(e) => setUseNegotiatedAmount(e.target.checked)}
                    className="w-4 h-4"
                  />
                  <span>Aplicar mensalidade negociada nesta implantação</span>
                </label>

                {useNegotiatedAmount && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={negotiatedReais}
                      onChange={(e) => setNegotiatedReais(e.target.value)}
                      placeholder="Ex.: 1900,00"
                      className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm font-mono tabular-nums" aria-label="Ex.: 1900,00"
                    />
                    <input
                      type="text"
                      value={negotiationReason}
                      onChange={(e) => setNegotiationReason(e.target.value)}
                      placeholder="Justificativa do acordo"
                      className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm" aria-label="Justificativa do acordo"
                    />
                  </div>
                )}

                <SpatialButton variant="primary"
                  type="submit"
                  disabled={loading || Boolean(pendingRecovery) || catalogLoading || !selectedPlanObj || !selectedOfficialId}
                  className="px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn disabled:opacity-50"
                >
                  {loading ? "Processando..." : "Revisar implantação"}
                </SpatialButton>
              </form>
            </GlassPanel>

            {/* Lista + Detalhe */}
            <div className="lg:col-span-7 min-w-0 flex flex-col gap-gutter-md">
              <GlassPanel className="p-gutter-lg flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-headline text-title-md">Implantações Registradas</h2>
                  <div className="flex items-center gap-2">
                    <select
                      value={deploymentFilter}
                      onChange={(e) => { setDeployments([]); setDeploymentFilter(e.target.value); }}
                      className="px-2.5 py-1.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant text-label-sm"
                    >
                      <option value="all">Todos os status</option>
                      <option value="onboarding">Em onboarding</option>
                      <option value="active">Ativo</option>
                      <option value="paused">Pausado</option>
                      <option value="cancelled">Cancelado</option>
                    </select>
                    <SpatialButton variant="outline"
                      type="button"
                      onClick={() => void loadCoreData()}
                      className="px-3 py-1.5 rounded bg-light-surface-variant text-label-sm"
                    >
                      Atualizar
                    </SpatialButton>
                  </div>
                </div>

                {deploymentListLoading && deployments.length === 0 ? (
                  <LoadingIndicator>Carregando implantações…</LoadingIndicator>
                ) : deployments.length === 0 ? (
                  <p className="text-body-sm text-light-outline py-4">
                    Nenhuma implantação encontrada para este filtro.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-body-sm">
                      <thead>
                        <tr className="border-b border-light-outline-variant text-label-sm text-light-outline">
                          <th className="py-2 pr-3">Gabinete / Parlamentar</th>
                          <th className="py-2 pr-3">Plano</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 pr-3">Convite</th>
                          <th className="py-2 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant/60">
                        {deployments.map((d) => (
                          <tr
                            key={d.tenantId}
                            className={
                              selectedTenantId === d.tenantId
                                ? "bg-light-primary-container/25 dark:bg-dark-primary-container/20"
                                : ""
                            }
                          >
                            <td className="py-2.5 pr-3">
                              <div className="font-medium">
                                {d.identity?.name || d.tenantId}
                              </div>
                              <div className="font-mono text-[11px] text-light-outline">
                                {d.tenantId} · rev. {d.revision}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 tabular-nums">
                              <div>{d.planName}</div>
                              <div className="text-[11px] text-light-outline">
                                {formatCents(d.monthlyAmountCents)} · dia {d.dueDay}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3">
                              <Badge
                                tone={
                                  d.status === "active"
                                    ? "secondary"
                                    : d.status === "cancelled"
                                      ? "error"
                                      : "tertiary"
                                }
                              >
                                {d.status}
                              </Badge>
                            </td>
                            <td className="py-2.5 pr-3 text-[12px]">
                              {d.invitation?.state ?? "Indisponível"}
                            </td>
                            <td className="py-2.5 text-right">
                              <SpatialButton variant="primary"
                                type="button"
                                onClick={() => void loadDeploymentDetail(d.tenantId, true)}
                                className="px-2.5 py-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm hover:bg-light-primary-container hover:text-light-on-primary-container transition-colors"
                              >
                                Gerenciar
                              </SpatialButton>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </GlassPanel>

              <Modal
                open={manageModalOpen}
                onClose={() => {
                  setManageModalOpen(false);
                  setConfirmCancelTenantId(null);
                }}
                title={
                  deploymentDetail?.identity?.name
                    ? `Gerenciar Implantação · ${deploymentDetail.identity.name}`
                    : `Gerenciar Implantação · ${selectedTenantId}`
                }
                subtitle={
                  deploymentDetail
                    ? `${deploymentDetail.tenantId} · rev. ${deploymentDetail.revision}`
                    : "Carregando configurações e detalhes do gabinete..."
                }
                maxWidth="max-w-3xl"
              >
                {statusError && <p role="alert" className="text-body-sm text-light-error dark:text-dark-error">{statusError}</p>}
                {pendingRecovery && <div role="status" className="flex flex-wrap items-center gap-3 text-body-sm">
                  <p>Resultado incerto. Consulte o recibo antes de repetir a operação.</p>
                  <SpatialButton variant="outline" type="button" disabled={loading} onClick={() => { setManageModalOpen(false); void handleInspectRecovery(); }}>Consultar recibo (inspectOperation)</SpatialButton>
                </div>}
                {manageModalOpen && selectedTenantId && <DeploymentAccounts key={selectedTenantId} tenantId={selectedTenantId} />}
                {detailLoading && !deploymentDetail ? (
                  <LoadingIndicator>Carregando configurações do gabinete…</LoadingIndicator>
                ) : deploymentDetail ? (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-3">
                      <div>
                        <p className="text-body-sm text-light-on-surface-variant">
                          {(deploymentDetail?.identity?.source ?? "camara").toUpperCase()} {deploymentDetail?.identity?.id ?? ""} ·{" "}
                          {deploymentDetail?.identity?.party ?? ""}/{deploymentDetail?.identity?.uf?.toUpperCase() ?? ""} ·{" "}
                          CPF:{" "}
                          <span className="font-mono tabular-nums">
                            {showCpf
                              ? deploymentDetail?.identity?.cpf || "Indisponível"
                              : "•••.•••.•••-••"}
                          </span>{" "}
                          <SpatialButton variant="ghost"
                            type="button"
                            onClick={() => setShowCpf((v) => !v)}
                            className="text-light-primary hover:underline text-label-sm ml-1"
                          >
                            {showCpf ? "Ocultar CPF" : "Revelar CPF"}
                          </SpatialButton>
                        </p>
                      </div>
                      <Badge
                        tone={
                          deploymentDetail.status === "active"
                            ? "secondary"
                            : deploymentDetail.status === "cancelled"
                              ? "error"
                              : "tertiary"
                        }
                      >
                        {deploymentDetail.status} · rev. {deploymentDetail.revision}
                      </Badge>
                    </div>

                    <p className="text-body-sm break-all">E-mail do parlamentar: {deploymentDetail.identity.email || "Não informado nesta implantação"}</p>

                    {/* Checklist requisitos */}
                    <div className="flex flex-wrap gap-3 text-body-sm">
                      {(deploymentDetail.requirements ?? []).map((req) => (
                        <div key={req.code} className="text-[12px]">
                          <span>{req.code}: </span>
                          <strong
                            className={
                              req.status === "ready"
                                ? "text-light-secondary dark:text-dark-secondary"
                                : "text-light-tertiary dark:text-dark-tertiary"
                            }
                          >
                            {req.status}
                          </strong>
                        </div>
                      ))}
                    </div>

                    {/* Configurar e Ativar */}
                    {deploymentDetail.status === "onboarding" && (
                      <div className="p-3.5 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 atomic-border flex flex-col gap-3">
                        <span className="text-label-sm font-semibold">
                          Configuração Técnica & Ativação (Revisão {deploymentDetail.revision})
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <label className="text-[11px] text-light-outline">Ano Base</label>
                            <input
                              type="number"
                              value={cfgBaseYear}
                              onChange={(e) => setCfgBaseYear(Number(e.target.value))}
                              className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm tabular-nums" aria-label="Ano Base"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label className="text-[11px] text-light-outline">Dia de Vencimento</label>
                            <input
                              type="number"
                              min={1}
                              max={31}
                              value={cfgDueDay}
                              onChange={(e) => setCfgDueDay(Number(e.target.value))}
                              className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm tabular-nums" aria-label="Dia de Vencimento"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <SpatialButton variant="outline"
                            type="button"
                            disabled={loading}
                            onClick={async () => {
                              const res = await runMutation<{ revision: number }>(
                                "mandatoPlatformBilling",
                                "Configurar implantação",
                                (operationId) => ({
                                  version: 1,
                                  action: "configureDeployment",
                                  operationId,
                                  tenantId: deploymentDetail.tenantId,
                                  expectedRevision: deploymentDetail.revision,
                                  baseYear: cfgBaseYear,
                                  sourceMode: "both",
                                  dueDay: cfgDueDay,
                                }),
                              );
                              if (res) {
                                showToast("Configuração atualizada.", "success");
                                await loadCoreData();
                                await loadDeploymentDetail(deploymentDetail.tenantId);
                              }
                            }}
                            className="px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                          >
                            Salvar configuração
                          </SpatialButton>
                          <SpatialButton variant="primary"
                            type="button"
                            disabled={loading}
                            onClick={async () => {
                              const res = await runMutation<{ revision: number }>(
                                "mandatoPlatformBilling",
                                "Ativar implantação",
                                (operationId) => ({
                                  version: 1,
                                  action: "activateDeployment",
                                  operationId,
                                  tenantId: deploymentDetail.tenantId,
                                  expectedRevision: deploymentDetail.revision,
                                }),
                                undefined,
                                { actionKind: "activateDeployment", tenantId: deploymentDetail.tenantId },
                              );
                              if (res) {
                                showToast("Gabinete ativado!", "success");
                                await loadCoreData();
                                await loadDeploymentDetail(deploymentDetail.tenantId);
                              }
                            }}
                            className="px-3 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm"
                          >
                            Ativar gabinete agora
                          </SpatialButton>
                        </div>
                      </div>
                    )}

                    {/* Reemitir convite se ainda não houver administrador */}
                    {deploymentDetail.status !== "cancelled" &&
                      !deploymentDetail.administratorUid &&
                      deploymentDetail.invitation?.state !== "accepted" && (
                        <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant">
                          <span className="text-label-sm font-semibold">Convite do Administrador Inicial</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="email"
                              value={reissueRecipient}
                              onChange={(e) => setReissueRecipient(e.target.value)}
                              placeholder="E-mail para reemissão do convite"
                              className="flex-1 min-w-[200px] px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="E-mail para reemissão do convite"
                            />
                            <SpatialButton variant="primary"
                              type="button"
                              disabled={loading}
                              onClick={async () => {
                                const targetEmail = reissueRecipient.trim().toLowerCase();
                                if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
                                  setStatusError("Informe um e-mail válido para reemissão do convite.");
                                  return;
                                }
                                const res = await runMutation<{
                                  resourceId: string;
                                  expiresAt: string;
                                  token?: string;
                                }>(
                                  "mandatoPlatformBilling",
                                  "Reemitir convite",
                                  (operationId) => ({
                                    version: 1,
                                    action: "reissueAdministratorInvitation",
                                    operationId,
                                    tenantId: deploymentDetail.tenantId,
                                    expectedRevision: deploymentDetail.revision,
                                    recipient: targetEmail,
                                  }),
                                  undefined,
                                  {
                                    actionKind: "reissueAdministratorInvitation",
                                    tenantId: deploymentDetail.tenantId,
                                    recipient: targetEmail,
                                  },
                                );
                                if (res?.token) {
                                  setIssuedInvite({
                                    tenantId: deploymentDetail.tenantId,
                                    recipient: targetEmail,
                                    token: res.token,
                                    expiresAt: res.expiresAt,
                                  });
                                  showToast("Novo convite emitido.", "success");
                                  await loadCoreData();
                                  await loadDeploymentDetail(deploymentDetail.tenantId);
                                }
                              }}
                              className="px-3 py-1.5 rounded bg-light-primary-container text-light-on-primary-container text-label-sm"
                            >
                              Reemitir convite
                            </SpatialButton>
                          </div>
                          <InvitationEmailDelivery delivery={inviteEmailDelivery}
                            available={issuedInvite?.tenantId === deploymentDetail.tenantId} />
                          {issuedInvite && issuedInvite.tenantId === deploymentDetail.tenantId && (
                            <div className="p-2.5 rounded bg-light-secondary-container/40 atomic-border flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                readOnly
                                value={inviteActivationUrl}
                                aria-label="Novo link de ativação emitido"
                                className="flex-1 min-w-[180px] px-2.5 py-1 rounded bg-light-surface border border-light-outline-variant font-mono text-[11px]"
                              />
                              <SpatialButton variant="primary"
                                type="button"
                                onClick={async () => {
                                  await navigator.clipboard.writeText(inviteActivationUrl);
                                  showToast("Link de ativação copiado.", "success");
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded prime-gradient text-light-on-primary text-label-sm"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copiar link</span>
                              </SpatialButton>
                            </div>
                          )}
                        </div>
                      )}

                    {/* Alterar plano com prévia */}
                    {deploymentDetail.status !== "cancelled" && (
                      <section aria-labelledby="plan-change-heading" className="pt-3 border-t border-light-outline-variant flex flex-col gap-2">
                        <h3 id="plan-change-heading" className="text-label-sm font-semibold">
                          Alterar Plano para Competência Futura
                        </h3>
                        <p className="text-body-sm">
                          Primeira competência possível pelo cronograma: <strong>{minPlanCompetence}</strong>.
                          {latestTerm && <> Plano da última condição registrada: <strong>{latestTerm.planName}</strong> ({lastCompetence}).</>}
                        </p>
                        <p className="text-body-sm">Para alterar somente o valor do mesmo plano, use o reajuste na aba Planos.</p>
                        <div className="flex flex-wrap gap-2">
                          <select
                            aria-label="Novo plano"
                            value={changePlanId}
                            disabled={planChangeLoading}
                            onChange={(e) => {
                              setChangePlanId(e.target.value);
                              setPlanChangePreview(null);
                              setPlanChangeError("");
                            }}
                            className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                          >
                            <option value="">Selecionar novo plano...</option>
                            {eligiblePlans.map(plan => (
                              <option key={plan.id} value={plan.id}>
                                {plan.name} · {formatCents(plan.monthlyAmountCents)}
                              </option>
                            ))}
                          </select>
                          <input
                            aria-label="Competência da troca"
                            type="month"
                            min={minPlanCompetence}
                            max="2100-12"
                            disabled={planChangeLoading}
                            value={changeCompetence}
                            onChange={(e) => {
                              setChangeCompetence(e.target.value);
                              setPlanChangePreview(null);
                              setPlanChangeError("");
                            }}
                            className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm tabular-nums"
                          />
                          <SpatialButton variant="outline"
                            type="button"
                            disabled={!targetPlan || !validPlanCompetence || loading || planChangeLoading || Boolean(pendingRecovery)}
                            onClick={() => void previewPlanChange()}
                            className="px-3 py-1.5 rounded bg-light-surface-variant text-label-sm disabled:opacity-50"
                          >
                            {planChangeLoading ? "Consultando impacto…" : "Pré-visualizar impacto"}
                          </SpatialButton>
                        </div>
                        {!eligiblePlans.length && <p className="text-body-sm">Cadastre ou ative outro plano para agendar a troca.</p>}
                        {changeCompetence && !validPlanCompetence && (
                          <p role="alert" className="text-body-sm">Selecione uma competência a partir de {minPlanCompetence}.</p>
                        )}
                        {planChangeError && (
                          <div role="alert" className="text-body-sm">
                            <p>{planChangeError}</p>
                            <SpatialButton variant="ghost"
                              type="button"
                              className="underline"
                              disabled={loading || planChangeLoading}
                              onClick={() => void loadDeploymentDetail(deploymentDetail.tenantId)}
                            >
                              Atualizar dados da implantação
                            </SpatialButton>
                          </div>
                        )}
                        {planChangePreview && targetPlan && validPlanCompetence &&
                          planChangePreview.tenantId === deploymentDetail.tenantId &&
                          planChangePreview.agreementRevision === deploymentDetail.revision &&
                          planChangePreview.planId === targetPlan.id &&
                          planChangePreview.planRevision === targetPlan.revision &&
                          planChangePreview.impact.effectiveCompetence === changeCompetence && (
                          <div className="p-3 rounded bg-light-tertiary-container/40 text-body-sm flex flex-col gap-2">
                            <p>
                              Competência efetiva: <strong>{planChangePreview.impact.effectiveCompetence}</strong> ·
                              Permissões removidas: <strong>{planChangePreview.impact.removedPermissionIds.length}</strong> ·
                              Perfis afetados: <strong>{planChangePreview.impact.affectedProfiles.length}</strong> ·
                              Usuários afetados: <strong>{planChangePreview.impact.affectedUsers.length}</strong>
                            </p>
                            {planChangePreview.impact.umbrellaLossPolicyRequired && <fieldset className="rounded border border-light-outline-variant dark:border-dark-outline-variant p-3 grid gap-3"><legend className="font-semibold px-1">Perda da funcionalidade Guarda-Chuva</legend><label className="flex gap-2 items-start"><input type="radio" name="umbrellaLossPolicy" checked={umbrellaLossPolicy === "suspend"} onChange={() => setUmbrellaLossPolicy("suspend")}/><span><strong>Suspender mantendo vínculos</strong><small className="block">O acesso delegado é suspenso. Os vínculos permanecem para eventual retomada.</small></span></label><label className="flex gap-2 items-start"><input type="radio" name="umbrellaLossPolicy" checked={umbrellaLossPolicy === "detach"} onChange={() => setUmbrellaLossPolicy("detach")}/><span><strong>Desvincular automaticamente</strong><small className="block">Encerra vínculos na competência selecionada. Um novo aceite será necessário.</small></span></label></fieldset>}
                            <SpatialButton variant="primary"
                              type="button"
                              disabled={loading || Boolean(pendingRecovery)}
                              onClick={async () => {
                                const effectiveCompetence = planChangePreview.impact.effectiveCompetence;
                                const lossPolicy = planChangePreview.impact.umbrellaLossPolicyRequired ? umbrellaLossPolicy : undefined;
                                setPlanChangePreview(null);
                                setPlanChangeError("");
                                const res = await runMutation<{ revision: number }>(
                                  "mandatoPlatformBilling",
                                  "Confirmar troca de plano",
                                  (operationId) => ({
                                    version: 1,
                                    action: "changePlan",
                                    operationId,
                                    tenantId: deploymentDetail.tenantId,
                                    expectedRevision: deploymentDetail.revision,
                                    planId: targetPlan.id,
                                    planRevision: targetPlan.revision,
                                    effectiveCompetence,
                                    ...(lossPolicy ? { umbrellaLossPolicy: lossPolicy } : {}),
                                  }),
                                  undefined,
                                  { reportError: error => setPlanChangeError(error.reason === "SCHEDULE_CONFLICT"
                                    ? planScheduleConflict
                                    : mapReasonToPtBr(error.reason, error.message)) },
                                );
                                if (res) {
                                  showToast("Troca de plano agendada.", "success");
                                  await loadDeploymentDetail(deploymentDetail.tenantId);
                                }
                              }}
                              className="self-start px-3 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm"
                            >
                              Confirmar alteração de plano
                            </SpatialButton>
                          </div>
                        )}
                      </section>
                    )}

                    {deploymentDetail.status === "active" && nextTerm && (
                      <section aria-labelledby="plan-access-heading" className="pt-3 border-t border-light-outline-variant flex flex-col gap-3">
                        <h3 id="plan-access-heading" className="text-label-sm font-semibold">Acesso antecipado ao plano agendado</h3>
                        <div className="rounded-lg bg-light-surface-variant/60 p-4 text-body-sm dark:bg-dark-surface-variant/60">
                          <p><strong>{nextTerm.planName}</strong> está agendado para a competência {nextTerm.effectiveCompetence}.</p>
                          <p className="mt-1">Antecipar libera o teto de permissões agora. O valor, a competência da cobrança e o vencimento no dia {deploymentDetail.dueDay} permanecem como estão.</p>
                          <p className="mt-1">As novas ações só ficam disponíveis para membros com um perfil ativo que as contenha.</p>
                          {deploymentDetail.earlyAccess?.effectiveCompetence === nextTerm.effectiveCompetence ?
                            <p className="mt-2 font-semibold text-light-secondary dark:text-dark-secondary">Acesso antecipado ativado em {new Date(deploymentDetail.earlyAccess.activatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.</p> :
                            <p className="mt-2 tabular-nums">{advanceAdded.length} {advanceAdded.length === 1 ? "ação adicional" : "ações adicionais"} no teto do plano.</p>}
                        </div>
                        {!advanceSupported && <p role="status" className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">A antecipação estará disponível após a atualização do serviço de planos.</p>}
                        {advanceSupported && !advanceAvailable && deploymentDetail.earlyAccess?.effectiveCompetence !== nextTerm.effectiveCompetence &&
                          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">A antecipação está disponível somente quando o plano futuro acrescenta ações sem retirar as atuais.</p>}
                        {advanceAvailable && !advancePlanConfirm && <SpatialButton variant="outline" type="button" disabled={loading || Boolean(pendingRecovery)}
                          onClick={() => { setAdvancePlanError(""); setAdvancePlanConfirm(true); }}
                          className="self-start rounded bg-light-surface-variant px-3 py-2 text-label-sm disabled:opacity-50 dark:bg-dark-surface-variant">Antecipar acesso</SpatialButton>}
                        {advanceAvailable && advancePlanConfirm && <div className="flex flex-col gap-2 rounded-lg border border-light-tertiary/40 bg-light-tertiary-container/30 p-4 text-body-sm dark:border-dark-tertiary/40 dark:bg-dark-tertiary-container/20">
                          <p>Confirme a liberação antecipada de {advanceAdded.length} {advanceAdded.length === 1 ? "ação" : "ações"} do plano <strong>{nextTerm.planName}</strong>. A cobrança continuará no cronograma já registrado.</p>
                          <div className="flex flex-wrap gap-2"><SpatialButton variant="primary" type="button" disabled={loading || Boolean(pendingRecovery)}
                            onClick={async () => {
                              setAdvancePlanConfirm(false);
                              setAdvancePlanError("");
                              const res = await runMutation<{ revision: number }>("mandatoPlatformBilling", "Antecipar acesso ao plano",
                                operationId => ({ version: 1, action: "advancePlanAccess", operationId,
                                  tenantId: deploymentDetail.tenantId, expectedRevision: deploymentDetail.revision,
                                  planId: nextTerm.planId, planRevision: nextTerm.planRevision,
                                  effectiveCompetence: nextTerm.effectiveCompetence }), undefined,
                                { reportError: error => setAdvancePlanError(mapReasonToPtBr(error.reason, error.message)) });
                              if (res) { showToast("Acesso antecipado ativado. A cobrança segue o cronograma original.", "success");
                                await loadDeploymentDetail(deploymentDetail.tenantId); }
                            }} className="rounded prime-gradient px-3 py-2 text-label-sm text-light-on-primary disabled:opacity-50">Confirmar antecipação</SpatialButton>
                            <SpatialButton variant="outline" type="button" disabled={loading} onClick={() => setAdvancePlanConfirm(false)}
                              className="rounded bg-light-surface px-3 py-2 text-label-sm dark:bg-dark-surface">Cancelar</SpatialButton></div>
                        </div>}
                        {advancePlanError && <p role="alert" className="text-body-sm text-light-error dark:text-dark-error">{advancePlanError}</p>}
                      </section>
                    )}
                    {deploymentDetail.umbrella && deploymentDetail.umbrella.status !== "detached" && <section className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant grid gap-2"><strong>Guarda-Chuva Parlamentar</strong><p className="text-body-sm">Gabinete administrador: {deploymentDetail.umbrella.headTenantId} · vínculo {deploymentDetail.umbrella.status}</p><label className="text-body-sm">Motivo da desvinculação<input value={umbrellaDetachReason} maxLength={500} onChange={e=>{setUmbrellaDetachReason(e.target.value);setUmbrellaDetachConfirm(null);}} className="w-full px-3 py-2 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant"/></label><p className="text-body-sm">A desvinculação revoga a administração delegada. Cobranças futuras retornam ao gabinete membro.</p><div className="flex gap-2"><SpatialButton variant="destructive" type="button" disabled={!umbrellaDetachReason.trim()||loading} className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container" onClick={async()=>{if(umbrellaDetachConfirm!==deploymentDetail.tenantId){setUmbrellaDetachConfirm(deploymentDetail.tenantId);return;}const result=await runMutation<{revision:number}>("mandatoPlatformBilling","Desvincular gabinete",operationId=>({version:1,action:"detachUmbrellaMember",operationId,tenantId:deploymentDetail.tenantId,expectedLinkRevision:deploymentDetail.umbrella!.revision,reason:umbrellaDetachReason.trim()}));if(result){setUmbrellaDetachReason("");setUmbrellaDetachConfirm(null);await loadCoreData();await loadDeploymentDetail(deploymentDetail.tenantId);}}}>{umbrellaDetachConfirm===deploymentDetail.tenantId?"Confirmar desvinculação":"Desvincular gabinete"}</SpatialButton>{umbrellaDetachConfirm===deploymentDetail.tenantId&&<SpatialButton variant="outline" type="button" onClick={()=>setUmbrellaDetachConfirm(null)}>Voltar</SpatialButton>}</div></section>}

                    {/* Cancelar implantação */}
                    {deploymentDetail.status !== "cancelled" && (
                      <div className="pt-3 border-t border-light-outline-variant flex flex-col gap-2">
                        <span className="text-label-sm font-semibold text-light-error">
                          Cancelamento da Implantação
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={cancelReason}
                            onChange={(e) => {
                              setCancelReason(e.target.value);
                              setConfirmCancelTenantId(null);
                            }}
                            placeholder="Motivo do cancelamento da implantação..."
                            className="flex-1 min-w-[200px] px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Motivo do cancelamento da implantação..."
                          />
                          {confirmCancelTenantId !== deploymentDetail.tenantId ? (
                            <SpatialButton variant="destructive"
                              type="button"
                              disabled={!cancelReason.trim() || loading}
                              onClick={() => setConfirmCancelTenantId(deploymentDetail.tenantId)}
                              className="px-3 py-1.5 rounded bg-light-error-container text-light-on-error-container text-label-sm disabled:opacity-50"
                            >
                              Solicitar cancelamento
                            </SpatialButton>
                          ) : (
                            <div className="flex items-center gap-2">
                              <SpatialButton variant="destructive"
                                type="button"
                                disabled={!cancelReason.trim() || loading}
                                onClick={async () => {
                                  const res = await runMutation<{ revision: number }>(
                                    "mandatoPlatformBilling",
                                    "Cancelar implantação",
                                    (operationId) => ({
                                      version: 1,
                                      action: "cancelDeployment",
                                      operationId,
                                      tenantId: deploymentDetail.tenantId,
                                      expectedRevision: deploymentDetail.revision,
                                      reason: cancelReason.trim(),
                                    }),
                                    undefined,
                                    { actionKind: "cancelDeployment", tenantId: deploymentDetail.tenantId },
                                  );
                                  if (res) {
                                    showToast("Implantação cancelada.", "warning");
                                    setCancelReason("");
                                    setConfirmCancelTenantId(null);
                                    await loadCoreData();
                                    await loadDeploymentDetail(deploymentDetail.tenantId);
                                  }
                                }}
                                className="px-3 py-1.5 rounded bg-light-error text-light-on-error text-label-sm disabled:opacity-50"
                              >
                                Confirmar cancelamento definitivo
                              </SpatialButton>
                              <SpatialButton variant="outline"
                                type="button"
                                onClick={() => setConfirmCancelTenantId(null)}
                                className="px-2.5 py-1.5 rounded border border-light-outline-variant text-label-sm"
                              >
                                Voltar
                              </SpatialButton>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-body-sm text-light-outline py-6 text-center">
                    Não foi possível carregar os detalhes desta implantação.
                  </p>
                )}
              </Modal>
            </div>
          </div>
        )}

        {/* TAB 2: PLANOS */}
        {tab === "planos" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
            <GlassPanel className="lg:col-span-5 p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-title-md">Planos Cadastrados</h2>
                <SpatialButton variant="primary"
                  type="button"
                  onClick={() => {
                    setEditPlanId("");
                    setEditPlanRevision(null);
                    setEditPlanName("");
                    setEditPlanDesc("");
                    setEditPlanReais("2900,00");
                    setEditPlanStatus("active");
                    setEditPlanPerms([]);
                  }}
                  className="px-2.5 py-1 rounded bg-light-primary-container text-light-on-primary-container text-label-sm"
                >
                  + Novo Plano
                </SpatialButton>
              </div>
              <div className="flex flex-col gap-2">
                {plans.map((p) => {
                  const selected = editPlanRevision !== null && editPlanId === p.id;

                  return (
                    <SpatialButton variant="primary"
                      key={p.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setEditPlanId(p.id);
                        setEditPlanRevision(p.revision);
                        setEditPlanName(p.name);
                        setEditPlanDesc(p.description || "");
                        setEditPlanReais((p.monthlyAmountCents / 100).toFixed(2).replace(".", ","));
                        setEditPlanStatus(p.status);
                        setEditPlanPerms(p.permissionIds || []);
                      }}
                      className={`p-3 rounded-md atomic-border text-left hover:border-light-primary flex items-center justify-between gap-2 ${selected
                        ? "bg-light-primary-container dark:bg-dark-primary-container ring-1 ring-light-primary dark:ring-dark-primary"
                        : "bg-light-surface-variant/50 dark:bg-dark-surface-variant/50"
                      }`}
                    >
                      <div>
                        <div className="font-medium">
                          {p.name} <span className="font-mono text-[11px] text-light-outline">({p.id})</span>
                        </div>
                        <div className="text-[12px] text-light-on-surface-variant tabular-nums">
                          {formatCents(p.monthlyAmountCents)} · rev. {p.revision} · {p.permissionIds.length} permissões
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {selected && (
                          <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-light-primary dark:text-dark-primary" />
                        )}
                        <Badge tone={p.status === "active" ? "secondary" : "error"}>
                          {p.status}
                        </Badge>
                      </div>
                    </SpatialButton>
                  );
                })}
              </div>

              {/* Reajuste em lote */}
              <div className="pt-4 mt-2 border-t border-light-outline-variant flex flex-col gap-2 opacity-75">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-title-md">Reajustar Gabinetes em Lote</h3>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-light-surface-variant text-light-on-surface-variant">Desativado</span>
                </div>
                <select
                  disabled
                  value={repricePlanId}
                  onChange={(e) => {
                    setRepricePlanId(e.target.value);
                    setRepriceTenantIds(
                      deployments
                        .filter((d) => d.planId === e.target.value && d.activatedAt && d.status !== "cancelled")
                        .map((d) => d.tenantId),
                    );
                  }}
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm opacity-60 cursor-not-allowed"
                >
                  <option value="">Selecionar plano ativo...</option>
                  {plans
                    .filter((p) => p.status === "active")
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (rev. {p.revision}) · {formatCents(p.monthlyAmountCents)}
                      </option>
                    ))}
                </select>
                {repricePlanId && (
                  <div className="flex flex-col gap-1 max-h-36 overflow-y-auto p-2 rounded bg-light-surface-variant/40 atomic-border text-[12px]">
                    {deployments
                      .filter((d) => d.planId === repricePlanId && d.activatedAt && d.status !== "cancelled")
                      .map((d) => (
                        <label key={d.tenantId} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled
                            checked={repriceTenantIds.includes(d.tenantId)}
                            onChange={(e) =>
                              setRepriceTenantIds((prev) =>
                                e.target.checked
                                  ? [...prev, d.tenantId]
                                  : prev.filter((x) => x !== d.tenantId),
                              )
                            }
                          />
                          <span>
                            {d.identity?.name || d.tenantId} (<code className="text-[11px]">{d.tenantId}</code>)
                          </span>
                        </label>
                      ))}
                    {deployments.filter(
                      (d) => d.planId === repricePlanId && d.activatedAt && d.status !== "cancelled",
                    ).length === 0 && (
                      <span className="text-light-outline">
                        Nenhum gabinete ativo vinculado a este plano.
                      </span>
                    )}
                  </div>
                )}
                <input
                  type="text"
                  disabled
                  value={repriceReason}
                  onChange={(e) => setRepriceReason(e.target.value)}
                  placeholder="Motivo do reajuste (obrigatório)"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm opacity-60 cursor-not-allowed" aria-label="Motivo do reajuste (obrigatório)"
                />
                <SpatialButton variant="outline"
                  type="button"
                  disabled={true}
                  onClick={async () => {
                    const p = plans.find((x) => x.id === repricePlanId);
                    if (!p) return;
                    const expectedRevisions: Record<string, number> = {};
                    for (const tid of repriceTenantIds) {
                      const dep = deployments.find((d) => d.tenantId === tid);
                      if (dep) expectedRevisions[tid] = dep.revision;
                    }
                    const res = await runMutation<{ items: Array<{ tenantId: string }> }>(
                      "mandatoPlatformBilling",
                      "Reajustar gabinetes",
                      (operationId) => ({
                        version: 1,
                        action: "repriceCabinets",
                        operationId,
                        planId: p.id,
                        planRevision: p.revision,
                        tenantIds: Object.keys(expectedRevisions),
                        expectedRevisions,
                        reason: repriceReason.trim(),
                      }),
                    );
                    if (res) {
                      showToast(`Reajuste aplicado em ${res.items?.length ?? 0} gabinete(s).`, "success");
                      setRepriceReason("");
                      await loadCoreData();
                    }
                  }}
                  className="px-3 py-2 rounded bg-light-surface-variant text-light-on-surface-variant text-label-sm opacity-50 cursor-not-allowed"
                >
                  Aplicar preço atual ({repriceTenantIds.length} selecionados)
                </SpatialButton>
              </div>
            </GlassPanel>

            <GlassPanel className="lg:col-span-7 p-gutter-lg flex flex-col gap-4">
              <h2 className="font-headline text-title-md">
                {editPlanRevision ? `Editar Plano (${editPlanId} · rev. ${editPlanRevision})` : "Criar Novo Plano"}
              </h2>
              <form onSubmit={handleSavePlan} className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    disabled={editPlanRevision !== null}
                    value={editPlanId}
                    onChange={(e) => setEditPlanId(e.target.value)}
                    placeholder="ID do plano (ex.: prime)"
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm font-mono" aria-label="ID do plano (ex.: prime)"
                  />
                  <input
                    type="text"
                    required
                    value={editPlanName}
                    onChange={(e) => setEditPlanName(e.target.value)}
                    placeholder="Nome comercial"
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Nome comercial"
                  />
                  <input
                    type="text"
                    required
                    value={editPlanReais}
                    onChange={(e) => setEditPlanReais(e.target.value)}
                    placeholder="Valor R$/mês (ex.: 2900,00)"
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm font-mono tabular-nums" aria-label="Valor R$/mês (ex.: 2900,00)"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editPlanDesc}
                    onChange={(e) => setEditPlanDesc(e.target.value)}
                    placeholder="Descrição do plano"
                    className="flex-1 px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Descrição do plano"
                  />
                  <select
                    value={editPlanStatus}
                    onChange={(e) => setEditPlanStatus(e.target.value as "active" | "archived")}
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                  >
                    <option value="active">active</option>
                    <option value="archived">archived</option>
                  </select>
                </div>

                <div className="flex flex-col gap-2 max-h-[360px] overflow-y-auto pr-1 border-t border-light-outline-variant pt-3">
                  <span className="text-label-sm font-semibold">
                    Permissões incluídas no plano ({editPlanPerms.length} selecionadas)
                  </span>
                  {permissionsByPage.map(([macro, pages]) => {
                    const areaItems = [...pages.values()].flat();
                    return <details key={macro} className="group border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-2 font-semibold text-body-sm focus-visible:outline-2 focus-visible:outline-light-primary">
                        <span>{macro}</span>
                        <span className="flex items-center gap-3 tabular-nums">
                          {areaItems.filter(item => editPlanPerms.includes(item.id)).length}/{areaItems.length}
                          <input type="checkbox" aria-label={`Selecionar permissões de ${macro}`}
                            className="h-4 w-4 accent-light-primary"
                            checked={areaItems.every(item => editPlanPerms.includes(item.id))}
                            ref={input => { if (input) input.indeterminate = areaItems.some(item => editPlanPerms.includes(item.id)) && !areaItems.every(item => editPlanPerms.includes(item.id)); }}
                            onClick={event => event.stopPropagation()}
                            onKeyDown={event => event.stopPropagation()}
                            onChange={() => togglePlanPermissions(areaItems)} />
                          <span aria-hidden="true" className="text-light-outline group-open:rotate-180">⌄</span>
                        </span>
                      </summary>
                      <div className="divide-y divide-light-outline-variant/60 pl-3 dark:divide-dark-outline-variant/60">
                        {[...pages].map(([page, items]) => <details key={page} className="group/page">
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-2 text-body-sm hover:bg-light-primary-container/30 focus-visible:outline-2 focus-visible:outline-light-primary dark:hover:bg-dark-primary-container/30">
                            <span>{page}</span>
                            <span className="flex items-center gap-3 tabular-nums">
                              {items.filter(item => editPlanPerms.includes(item.id)).length}/{items.length}
                              <input type="checkbox" aria-label={`Selecionar permissões de ${macro} · ${page}`}
                                className="h-4 w-4 accent-light-primary"
                                checked={items.every(item => editPlanPerms.includes(item.id))}
                                ref={input => { if (input) input.indeterminate = items.some(item => editPlanPerms.includes(item.id)) && !items.every(item => editPlanPerms.includes(item.id)); }}
                                onClick={event => event.stopPropagation()}
                                onKeyDown={event => event.stopPropagation()}
                                onChange={() => togglePlanPermissions(items)} />
                              <span aria-hidden="true" className="text-light-outline group-open/page:rotate-180">⌄</span>
                            </span>
                          </summary>
                          <div className="space-y-2 pb-3 pl-2">
                            {items.map(perm => <label key={perm.id} className="flex items-start gap-2 text-body-sm">
                              <input type="checkbox" className="mt-0.5 accent-light-primary" checked={editPlanPerms.includes(perm.id)}
                                onChange={event => setEditPlanPerms(previous => event.target.checked
                                  ? [...new Set([...previous, perm.id])]
                                  : previous.filter(id => id !== perm.id))} />
                              <span>{perm.label}</span>
                            </label>)}
                          </div>
                        </details>)}
                      </div>
                    </details>;
                  })}
                </div>

                <SpatialButton variant="primary"
                  type="submit"
                  disabled={loading}
                  className="self-end px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                >
                  Salvar Plano (savePlan)
                </SpatialButton>
              </form>
            </GlassPanel>
          </div>
        )}

        {/* TAB 3: FATURAS */}
        {tab === "faturamento" && (
          <div className="flex flex-col gap-gutter-md">
            <GlassPanel className="p-gutter-lg flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-title-md">
                    Faturamento da Plataforma
                  </h2>
                  <p className="text-body-sm text-light-on-surface-variant">
                    Baixa manual de mensalidades pela equipe da plataforma (não executa cobrança nem liquidação bancária automática e é separada do financeiro interno do gabinete).
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-light-outline-variant">
                <form
                  aria-label="Filtros de faturas"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleSearchInvoices();
                  }}
                  onChange={() => setInvoiceSearch({ status: "idle" })}
                  className="flex flex-wrap items-end gap-2"
                >
                  <div>
                    <label htmlFor="invoice-from-competence" className="text-label-sm text-light-outline block">De</label>
                    <input
                      id="invoice-from-competence"
                      type="month"
                      disabled={invoiceSearch.status === "loading"}
                      value={fromCompetence}
                      onChange={(e) => setFromCompetence(e.target.value)}
                      className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="invoice-to-competence" className="text-label-sm text-light-outline block">Até</label>
                    <input
                      id="invoice-to-competence"
                      type="month"
                      disabled={invoiceSearch.status === "loading"}
                      value={toCompetence}
                      onChange={(e) => setToCompetence(e.target.value)}
                      className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="invoice-state" className="text-label-sm text-light-outline block">Estado</label>
                    <select
                      id="invoice-state"
                      disabled={invoiceSearch.status === "loading"}
                      value={invoiceStateFilter}
                      onChange={(e) => setInvoiceStateFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                    >
                      <option value="all">Todos</option>
                      <option value="pending">pending</option>
                      <option value="partial">partial</option>
                      <option value="paid">paid</option>
                      <option value="overdue">overdue</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    aria-label="Gabinete para consulta"
                    disabled={invoiceSearch.status === "loading"}
                    value={invoiceTenantFilter}
                    onChange={(e) => setInvoiceTenantFilter(e.target.value)}
                    placeholder="tenantId (opcional)"
                    className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                  />
                  <SpatialButton variant="primary"
                    type="submit"
                    disabled={invoiceSearch.status === "loading"}
                    className="px-3.5 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm disabled:opacity-50"
                  >
                    {invoiceSearch.status === "loading" ? "Buscando faturas…" : "Buscar faturas"}
                  </SpatialButton>
                </form>

                <section aria-label="Emissão de fatura" className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <select
                      aria-label="Gabinete para emissão"
                      value={genInvoiceTenantId}
                      onChange={(e) => {
                        setGenInvoiceTenantId(e.target.value);
                        setGenInvoiceCompetence(billingMonthStr());
                        setGenInvoiceError("");
                      }}
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                    >
                      <option value="">Gerar fatura para gabinete...</option>
                      {deployments.map(deployment => (
                        <option key={deployment.tenantId} value={deployment.tenantId}>
                          {deployment.identity?.name || deployment.tenantId} ({deployment.tenantId})
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label="Competência da fatura"
                      type="month"
                      min={firstInvoiceCompetence || undefined}
                      max={currentCompetence}
                      disabled={!invoiceWindowOpen}
                      value={invoiceWindowOpen ? genInvoiceCompetence : ""}
                      onChange={(e) => {
                        setGenInvoiceCompetence(e.target.value);
                        setGenInvoiceError("");
                      }}
                      className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm tabular-nums disabled:opacity-50"
                    />
                    <SpatialButton variant="primary"
                      type="button"
                      disabled={!invoiceCompetenceAllowed || loading || Boolean(pendingRecovery)}
                      onClick={() => void generateInvoice()}
                      className="px-3.5 py-1.5 rounded bg-light-primary-container text-light-on-primary-container text-label-sm disabled:opacity-50"
                    >
                      Gerar fatura
                    </SpatialButton>
                  </div>
                  {invoiceDeployment && (
                    <div className="text-body-sm text-light-on-surface-variant">
                      {!firstInvoiceCompetence ? (
                        <p>O gabinete precisa estar ativado para iniciar o faturamento.</p>
                      ) : !invoiceWindowOpen ? (
                        <p>A primeira fatura poderá ser emitida quando começar a competência <strong>{firstInvoiceCompetence}</strong>.</p>
                      ) : (
                        <>
                          <p>Primeira competência: <strong>{firstInvoiceCompetence}</strong> · Limite do mês atual: <strong>{currentCompetence}</strong>.</p>
                          {!invoiceCompetenceAllowed && <p role="alert">Selecione uma competência dentro desse intervalo.</p>}
                          {invoiceDeployment.status === "cancelled" && <p>Para gabinete cancelado, o servidor limita a emissão ao mês do cancelamento.</p>}
                        </>
                      )}
                    </div>
                  )}
                  {genInvoiceError && (
                    <div role="alert" className="text-body-sm">
                      <p>{genInvoiceError}</p>
                      <SpatialButton variant="ghost"
                        type="button"
                        className="underline"
                        disabled={loading}
                        onClick={() => {
                          setGenInvoiceError("");
                          void loadCoreData();
                        }}
                      >
                        Atualizar gabinetes
                      </SpatialButton>
                    </div>
                  )}
                </section>
              </div>

              <div
                className={invoiceResult || invoiceSearch.status === "loading" ? "text-body-sm text-light-on-surface-variant" : "sr-only"}
              >
                {invoiceSearch.status === "loading" && <LoadingIndicator>Consultando faturas…</LoadingIndicator>}
                {invoiceResult && (invoiceResult.items.length === 0
                  ? "Nenhuma fatura encontrada para o período e os filtros selecionados."
                  : invoiceResult.items.length === 1
                    ? "1 fatura encontrada."
                    : `${invoiceResult.items.length} faturas encontradas.`)}
              </div>
              {invoiceSearch.status === "error" && (
                <p role="alert" className="text-body-sm text-light-error dark:text-dark-error">{invoiceSearch.message}</p>
              )}

              {invoiceResult && invoiceResult.items.length > 0 && (
                <>
                  <div className="grid grid-cols-3 gap-3 pt-2 text-body-sm tabular-nums">
                    <div>Total cobrado: <strong>{formatCents(invoiceResult.totals.dueCents)}</strong></div>
                    <div>Total pago: <strong>{formatCents(invoiceResult.totals.paidCents)}</strong></div>
                    <div>Saldo em aberto: <strong>{formatCents(invoiceResult.totals.balanceCents)}</strong></div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-body-sm">
                      <thead>
                        <tr className="border-b border-light-outline-variant text-label-sm text-light-outline">
                          <th className="py-2 pr-3">Gabinete</th>
                          <th className="py-2 pr-3">Competência</th>
                          <th className="py-2 pr-3">Vencimento</th>
                          <th className="py-2 pr-3 text-right">Devido</th>
                          <th className="py-2 pr-3 text-right">Saldo</th>
                          <th className="py-2 pr-3">Estado</th>
                          <th className="py-2 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant/60">
                        {invoiceResult.items.map((inv) => (
                          <tr key={inv.id}>
                            <td className="py-2 pr-3 font-mono text-[12px]">{inv.tenantId}</td>
                            <td className="py-2 pr-3 tabular-nums">{inv.competence}</td>
                            <td className="py-2 pr-3 tabular-nums">{inv.dueOn}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{formatCents(inv.dueCents)}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{formatCents(inv.balanceCents)}</td>
                            <td className="py-2 pr-3">
                              <Badge tone={inv.state === "paid" ? "secondary" : inv.state === "overdue" ? "error" : "tertiary"}>
                                {inv.state}
                              </Badge>
                            </td>
                            <td className="py-2 text-right">
                              <SpatialButton variant="outline"
                                type="button"
                                onClick={async () => {
                                  try {
                                    const detail = await callCallable<
                                      { version: 1; action: "getInvoice"; invoiceId: string },
                                      InvoiceDetailDto
                                    >("mandatoPlatformBilling", {
                                      version: 1,
                                      action: "getInvoice",
                                      invoiceId: inv.id,
                                    });
                                    setSelectedInvoice(detail);
                                    setPaymentReais((detail.invoice.balanceCents / 100).toFixed(2).replace(".", ","));
                                  } catch (err) {
                                    const n = err instanceof BackendCallableError ? err : new BackendCallableError("unknown", "Erro.");
                                    setStatusError(mapReasonToPtBr(n.reason, n.message));
                                  }
                                }}
                                className="px-2.5 py-1 rounded bg-light-surface-variant text-label-sm"
                              >
                                Abrir fatura
                              </SpatialButton>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </GlassPanel>

            {selectedInvoice && (
              <GlassPanel className="p-gutter-lg flex flex-col gap-3">
                <h3 className="font-headline text-title-md">
                  Fatura {selectedInvoice.invoice.tenantId} · {selectedInvoice.invoice.competence} (rev. {selectedInvoice.invoice.revision})
                </h3>
                {selectedInvoice.invoice.balanceCents > 0 && (
                  <div className="flex flex-wrap items-end gap-2">
                    <input
                      type="text"
                      value={paymentReais}
                      onChange={(e) => setPaymentReais(e.target.value)}
                      placeholder="Valor R$"
                      className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm tabular-nums" aria-label="Valor R$"
                    />
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm tabular-nums"
                    />
                    <input
                      type="text"
                      value={paymentObs}
                      onChange={(e) => setPaymentObs(e.target.value)}
                      placeholder="Observação do pagamento manual"
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Observação do pagamento manual"
                    />
                    <SpatialButton variant="primary"
                      type="button"
                      disabled={loading}
                      onClick={async () => {
                        const amountCents = parseReaisToCents(paymentReais);
                        if (amountCents <= 0) {
                          setStatusError("Informe um valor positivo para pagamento.");
                          return;
                        }
                        const res = await runMutation<{ revision: number }>(
                          "mandatoPlatformBilling",
                          "Registrar pagamento",
                          (operationId) => ({
                            version: 1,
                            action: "recordPayment",
                            operationId,
                            invoiceId: selectedInvoice.invoice.id,
                            expectedRevision: selectedInvoice.invoice.revision,
                            amountCents,
                            paidOn: paymentDate,
                            observation: paymentObs.trim(),
                          }),
                        );
                        if (res) {
                          showToast("Pagamento registrado.", "success");
                          const detail = await callCallable<
                            { version: 1; action: "getInvoice"; invoiceId: string },
                            InvoiceDetailDto
                          >("mandatoPlatformBilling", {
                            version: 1,
                            action: "getInvoice",
                            invoiceId: selectedInvoice.invoice.id,
                          });
                          setSelectedInvoice(detail);
                          await handleSearchInvoices();
                        }
                      }}
                      className="px-3.5 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm"
                    >
                      Registrar pagamento manual
                    </SpatialButton>
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant">
                  <span className="text-label-sm text-light-outline">Lançamentos</span>
                  {selectedInvoice.entries.map((entry) => {
                    const alreadyReversed = selectedInvoice.entries.some(
                      (other) => other.reversesPaymentId === entry.id,
                    );
                    const rowReason = reversalReasons[entry.id] ?? "";
                    return (
                      <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 text-body-sm py-1.5 border-b border-light-outline-variant/40">
                        <div>
                          <strong>{entry.kind === "payment" ? "Pagamento" : "Estorno"}</strong> ·{" "}
                          <span className="tabular-nums">{formatCents(entry.amountCents)}</span> · em {entry.paidOn}
                          {entry.observation ? ` · ${entry.observation}` : ""}
                        </div>
                        {entry.kind === "payment" && (
                          alreadyReversed ? (
                            <Badge tone="neutral">Estornado</Badge>
                          ) : (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={rowReason}
                                onChange={(e) =>
                                  setReversalReasons((prev) => ({
                                    ...prev,
                                    [entry.id]: e.target.value,
                                  }))
                                }
                                placeholder="Motivo do estorno"
                                className="px-2 py-1 rounded bg-light-surface border border-light-outline-variant text-[12px]" aria-label="Motivo do estorno"
                              />
                              <SpatialButton variant="destructive"
                                type="button"
                                disabled={!rowReason.trim() || loading}
                                onClick={async () => {
                                  const res = await runMutation<{ revision: number }>(
                                    "mandatoPlatformBilling",
                                    "Estornar pagamento",
                                    (operationId) => ({
                                      version: 1,
                                      action: "reversePayment",
                                      operationId,
                                      invoiceId: selectedInvoice.invoice.id,
                                      expectedRevision: selectedInvoice.invoice.revision,
                                      paymentId: entry.id,
                                      reason: rowReason.trim(),
                                    }),
                                    undefined,
                                    { actionKind: "reversePayment", tenantId: selectedInvoice.invoice.id },
                                  );
                                  if (res) {
                                    showToast("Estorno lançado.", "warning");
                                    setReversalReasons((prev) => ({ ...prev, [entry.id]: "" }));
                                    const detail = await callCallable<
                                      { version: 1; action: "getInvoice"; invoiceId: string },
                                      InvoiceDetailDto
                                    >("mandatoPlatformBilling", {
                                      version: 1,
                                      action: "getInvoice",
                                      invoiceId: selectedInvoice.invoice.id,
                                    });
                                    setSelectedInvoice(detail);
                                    setPaymentReais(
                                      (detail.invoice.balanceCents / 100).toFixed(2).replace(".", ","),
                                    );
                                    await handleSearchInvoices();
                                  }
                                }}
                                className="px-2.5 py-1 rounded bg-light-error text-light-on-error text-[12px] disabled:opacity-50"
                              >
                                Estornar
                              </SpatialButton>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </GlassPanel>
            )}
          </div>
        )}

        {/* TAB 4: SUPORTE C02 */}
        {tab === "suporte" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
            <GlassPanel className="lg:col-span-6 p-gutter-lg flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-title-md">Gabinetes na Plataforma (mandatoPlatform)</h2>
                <div className="flex items-center gap-2">
                  {legacyCursor && (
                    <SpatialButton variant="primary"
                      type="button"
                      onClick={() => void loadLegacyTenants(legacyCursor)}
                      className="px-3 py-1.5 rounded bg-light-primary-container text-light-on-primary-container text-label-sm"
                    >
                      Próxima página
                    </SpatialButton>
                  )}
                  <SpatialButton variant="outline"
                    type="button"
                    onClick={() => void loadLegacyTenants(null)}
                    className="px-3 py-1.5 rounded bg-light-surface-variant text-label-sm"
                  >
                    Atualizar início
                  </SpatialButton>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {legacyTenants.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-md bg-light-surface-variant/40 atomic-border flex flex-wrap items-center justify-between gap-2 text-body-sm"
                  >
                    <div>
                      <div className="font-medium">{t.displayName}</div>
                      <div className="font-mono text-[11px] text-light-outline">
                        {t.id} · status: {t.status} · rev: {t.revision ?? "null"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {t.status === "active" && (
                        <SpatialButton variant="primary"
                          type="button"
                          onClick={() => void loadSupportPermissionsForTenant(t.id)}
                          className="px-2.5 py-1 rounded bg-light-primary-container text-light-on-primary-container text-label-sm"
                        >
                          Suporte Técnico
                        </SpatialButton>
                      )}
                      {(t.status === "active" || t.status === "paused") && (
                        <SpatialButton variant="outline"
                          type="button"
                          disabled={loading}
                          onClick={async () => {
                            const nextStatus = t.status === "active" ? "paused" : "active";
                            const res = await runMutation<{ revision: number }>(
                              "mandatoPlatform",
                              "Alterar status do gabinete",
                              (operationId) => ({
                                version: 1,
                                action: "setTenantStatus",
                                operationId,
                                tenantId: t.id,
                                status: nextStatus,
                                expectedRevision: t.revision,
                              }),
                            );
                            if (res) {
                              showToast(`Status de ${t.id} alterado para ${nextStatus}.`, "success");
                              await loadLegacyTenants(null);
                            }
                          }}
                          className="px-2.5 py-1 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                        >
                          {t.status === "active" ? "Pausar" : "Reativar"}
                        </SpatialButton>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </GlassPanel>

            <GlassPanel className="lg:col-span-6 p-gutter-lg flex flex-col gap-3">
              <h2 className="font-headline text-title-md">
                Sessão Temporária de Suporte (somente leitura)
              </h2>
              {!supportTenantId ? (
                <p className="text-body-sm text-light-on-surface-variant">
                  Selecione um gabinete ativo na lista ao lado para listar permissões de suporte delegáveis e abrir uma sessão auditada.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  <p className="text-body-sm">
                    Gabinete selecionado: <strong className="font-mono">{supportTenantId}</strong>
                  </p>
                  <div className="flex flex-col gap-1">
                    {supportPerms.map((sp) => (
                      <label key={sp.id} className="flex items-center gap-2 text-body-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedSupportPerms.includes(sp.id)}
                          onChange={(e) =>
                            setSelectedSupportPerms((prev) =>
                              e.target.checked
                                ? [...prev, sp.id]
                                : prev.filter((x) => x !== sp.id),
                            )
                          }
                        />
                        <span>
                          {sp.label} (<code className="text-[11px]">{sp.id}</code>)
                        </span>
                      </label>
                    ))}
                  </div>
                  <textarea
                    value={supportJustification}
                    onChange={(e) => setSupportJustification(e.target.value)}
                    placeholder="Justificativa do atendimento (mínimo 20 caracteres)..."
                    rows={3}
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Justificativa do atendimento (mínimo 20 caracteres)..."
                  />
                  <div className="flex items-center gap-2">
                    <select
                      value={supportExpiresMinutes}
                      onChange={(e) =>
                        setSupportExpiresMinutes(Number(e.target.value) as 15 | 30 | 60)
                      }
                      className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                    >
                      <option value={15}>15 minutos</option>
                      <option value={30}>30 minutos</option>
                      <option value={60}>60 minutos</option>
                    </select>
                    <SpatialButton variant="primary"
                      type="button"
                      disabled={
                        supportJustification.trim().length < 20 ||
                        selectedSupportPerms.length === 0 ||
                        loading
                      }
                      onClick={async () => {
                        const res = await runMutation<{
                          supportToken: string;
                          expiresAt: string;
                        }>("mandatoPlatform", "Criar sessão de suporte", (operationId) => ({
                          version: 1,
                          action: "createSupportSession",
                          operationId,
                          tenantId: supportTenantId,
                          permissionIds: selectedSupportPerms,
                          justification: supportJustification.trim(),
                          expiresInMinutes: supportExpiresMinutes,
                        }));
                        if (res) {
                          setSupportToken(res.supportToken, res.expiresAt);
                          showToast("Sessão de suporte temporária criada.", "success");
                        }
                      }}
                      className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm disabled:opacity-50"
                    >
                      Abrir sessão de suporte
                    </SpatialButton>
                  </div>

                  {supportToken && (
                    <div className="p-3 rounded bg-light-secondary-container/40 text-body-sm flex flex-col gap-2">
                      <p>
                        Sessão de suporte ativa em memória. O acesso termina ao expirar ou revogar a sessão.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Link
                          href="/gestao-acessos"
                          className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary text-label-sm"
                        >
                          Consultar equipe em modo suporte
                        </Link>
                        <SpatialButton variant="outline"
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(supportToken);
                            showToast("Token de suporte copiado em memória.", "info");
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar token</span>
                        </SpatialButton>
                        <SpatialButton variant="destructive"
                          type="button"
                          onClick={async () => {
                            const res = await runMutation<{ state: string }>(
                              "mandatoPlatform",
                              "Revogar sessão de suporte",
                              (operationId) => ({
                                version: 1,
                                action: "revokeSupportSession",
                                operationId,
                                supportToken,
                              }),
                            );
                            if (res) {
                              setSupportToken(null);
                              showToast("Sessão de suporte revogada.", "info");
                            }
                          }}
                          className="px-3 py-1.5 rounded bg-light-error text-light-on-error text-label-sm"
                        >
                          Revogar sessão agora
                        </SpatialButton>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </GlassPanel>
          </div>
        )}

        {/* TAB 5: IAM */}
        {tab === "iam" && !firebaseEnvironment.iamAdminEnabled && (
          <GlassPanel className="p-gutter-lg flex flex-col gap-2">
            <h2 className="font-headline text-title-md">
              Administração IAM desabilitada neste build
            </h2>
            <p className="text-body-sm text-light-on-surface-variant">
              Defina <code>NEXT_PUBLIC_ENABLE_IAM_ADMIN=true</code> no ambiente de build para habilitar o painel <code>mandatoPlatformIam</code>.
            </p>
          </GlassPanel>
        )}

        {tab === "iam" && firebaseEnvironment.iamAdminEnabled && (
          <GlassPanel className="p-gutter-lg flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-title-md">
                  Administração IAM da Plataforma
                </h2>
                <p className="text-body-sm text-light-on-surface-variant">
                  Operações exigem conta com e-mail verificado no IAM (<code>roles/owner</code> ou <code>roles/firebase.admin</code>) e <code>MANDATO_PLATFORM_IAM_ENABLED</code> habilitada.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <SpatialButton variant="outline"
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setIamMsg(null);
                    setIamSuccessMsg(null);
                    try {
                      const res = await callCallable<
                        { version: 1; action: "bootstrap" },
                        { uid: string; status: string }
                      >("mandatoPlatformIam", { version: 1, action: "bootstrap" });
                      setIamSuccessMsg(`Bootstrap IAM confirmado para UID ${res.uid}.`);
                      showToast("Bootstrap IAM confirmado.", "success");
                    } catch (err) {
                      const n =
                        err instanceof BackendCallableError
                          ? err
                          : new BackendCallableError("unknown", "Erro.");
                      setIamMsg(mapReasonToPtBr(n.reason, n.message));
                    }
                  }}
                  className="px-3.5 py-2 rounded bg-light-surface-variant text-label-sm"
                >
                  Confirmar Bootstrap Owner
                </SpatialButton>
                <SpatialButton variant="primary"
                  type="button"
                  disabled={loading || iamDirectoryStatus === "loading"}
                  onClick={async () => {
                    setIamMsg(null);
                    setIamSuccessMsg(null);
                    setIamCandidates([]);
                    setConfirmActivateUid(null);
                    await loadIamCandidates();
                  }}
                  className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
                >
                  Listar candidatos IAM
                </SpatialButton>
              </div>
            </div>

            {iamMsg && <p role="alert" className="text-body-sm text-light-error">{iamMsg}</p>}
            {iamSuccessMsg && (
              <p className="text-body-sm text-light-secondary font-medium">{iamSuccessMsg}</p>
            )}

            {iamCandidates.length > 0 && (canManageProjectIam || iamDirectoryStatus === "restricted" || iamDirectoryStatus === "unsupported") && (
              <div className="flex flex-col gap-2">
                {iamCandidates.map((c) => (
                  <div key={c.email} className="p-3 rounded atomic-border flex flex-wrap items-center justify-between gap-2 text-body-sm">
                    <div>
                      <strong>{c.email}</strong> · {c.role} · estado: <code>{c.state === "cabinet_bound" ? "Vinculado a gabinete" : c.state}</code>
                    </div>
                    {c.uid && c.state === "eligible" && (
                      confirmActivateUid === c.uid ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] text-light-on-surface-variant">
                            Confirmar grant global?
                          </span>
                          <SpatialButton variant="primary"
                            type="button"
                            onClick={async () => {
                              setIamMsg(null);
                              try {
                                await callCallable("mandatoPlatformIam", {
                                  version: 1,
                                  action: "activate",
                                  targetUid: c.uid,
                                });
                                setConfirmActivateUid(null);
                                showToast(`Grant IAM ativado para ${c.email}.`, "success");
                                await loadIamCandidates();
                              } catch (err) {
                                const n = err instanceof BackendCallableError ? err : new BackendCallableError("unknown", "Erro.");
                                setIamMsg(mapReasonToPtBr(n.reason, n.message));
                              }
                            }}
                            className="px-3 py-1 rounded prime-gradient text-light-on-primary text-label-sm"
                          >
                            Confirmar ativação
                          </SpatialButton>
                          <SpatialButton variant="outline"
                            type="button"
                            onClick={() => setConfirmActivateUid(null)}
                            className="px-2.5 py-1 rounded border border-light-outline-variant text-label-sm"
                          >
                            Cancelar
                          </SpatialButton>
                        </div>
                      ) : (
                        <SpatialButton variant="primary"
                          type="button"
                          onClick={() => setConfirmActivateUid(c.uid!)}
                          className="px-3 py-1 rounded bg-light-primary-container text-light-on-primary-container text-label-sm"
                        >
                          Ativar grant IAM
                        </SpatialButton>
                      )
                    )}
                    {canManageProjectIam && c.revocationRevision && (
                      <SpatialButton variant="destructive"
                        type="button"
                        onClick={() => setCandidateToRevoke(c)}
                        disabled={revokingAdmin}
                        className="px-3 py-1 rounded bg-light-error-container text-light-on-error-container text-label-sm"
                      >
                        Revogar acesso ao Mandato
                      </SpatialButton>
                    )}
                  </div>
                ))}
              </div>
            )}

            {candidateToRevoke && (
              <Modal open title="Revogar acesso global ao Mandato" onClose={() => { if (!revokingAdmin) setCandidateToRevoke(null); }}>
                <div className="flex flex-col gap-3 text-body-sm">
                  <p>A conta <strong>{candidateToRevoke.email}</strong> perderá a administração global do Mandato. Os papéis do Google Cloud continuam sob a política do projeto.</p>
                  <SpatialButton variant="destructive"
                    type="button"
                    disabled={revokingAdmin}
                    onClick={() => void revokeIamAdmin()}
                    className="self-start px-3 py-2 rounded bg-light-error-container text-light-on-error-container"
                  >
                    Confirmar revogação
                  </SpatialButton>
                </div>
              </Modal>
            )}

            {canManageProjectIam ? <ProjectIamPanel onUpdated={loadIamCandidates} /> : (
              <section aria-labelledby="iam-project-access-heading" className="rounded atomic-border p-4">
                <h3 id="iam-project-access-heading" className="font-headline text-title-md">Acessos do projeto Google Cloud</h3>
                <p role="status" className="mt-1 text-body-sm text-light-on-surface-variant">{iamDirectoryMessage[iamDirectoryStatus]}</p>
              </section>
            )}

          </GlassPanel>
        )}
        {tab === "emails" && <EmailDeliveryPanel cabinets={Array.from(new Map([
          ...deployments.map(d=>({id:d.tenantId,name:d.identity?.name||d.tenantId})),
          ...legacyTenants.map(d=>({id:d.id,name:d.displayName}))
        ].map(d=>[d.id,d])).values())} />}
      </main>
    </div>
  );
}
