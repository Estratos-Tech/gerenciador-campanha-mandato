"use client";
import { SpatialButton, SpatialKanbanCard, SpatialLinkButton, SpatialTabs, SpatialToggleButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { updatePassword } from "firebase/auth";
import { useRouter, useSearchParams } from "next/navigation";
import { selfProfileOptions } from "@/lib/cabinet-query-options";
import { useInitialRead, useInitialInfiniteRead } from "@/components/useInitialRead";
import { useIntentPrefetch } from "@/components/useIntentPrefetch";
import { teamMembersOptions, teamProfilesOptions, teamAssignableOptions, teamCatalogOptions, teamProfileOptions,
  type TeamMemberDto, type TeamProfileDto, type PermissionCatalogItemDto } from "@/lib/team-query-options";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Archive,
  Copy,
  KeyRound,
  Landmark,
  Layers,
  Lock,
  LogOut,
  MailCheck,
  Moon,
  RefreshCw,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { ShellScenario, useMandato } from "@/components/MandatoProvider";
import { getFirebaseServices } from "@/lib/firebase";
import { permissionPages } from "@/lib/permission-pages";
import { requiredAccountName } from "@/lib/account-name";
import dynamic from "next/dynamic";
import {
  BackendCallableError,
  callCallable,
  generateOperationId,
  mapFirebaseAuthErrorToPtBr,
  mapReasonToPtBr,
} from "@/lib/backend/callables";
import {
  AvatarInitials,
  Badge,
  CursorCard,
  GlassPanel,
  Modal,
  PageHeader,
} from "@/components/ui/SpatialPrimitives";

function GroupCheckbox({ label, items, selected = [], onChange }: {
  label: string;
  items: PermissionCatalogItemDto[];
  selected?: string[];
  onChange: (id: string, checked: boolean) => void;
}) {
  const available = items.filter(item => item.delegable);
  const checkedCount = available.filter(item => selected.includes(item.id)).length;
  const allChecked = available.length > 0 && checkedCount === available.length;
  return <input
    type="checkbox"
    aria-label={`Selecionar permissões de ${label}`}
    title={`Selecionar ou desmarcar permissões de ${label}`}
    className="h-4 w-4 shrink-0 accent-light-primary disabled:cursor-not-allowed"
    checked={allChecked}
    disabled={!available.length}
    ref={input => { if (input) input.indeterminate = checkedCount > 0 && !allChecked; }}
    onClick={event => event.stopPropagation()}
    onKeyDown={event => event.stopPropagation()}
    onChange={() => available.forEach(item => onChange(item.id, !allChecked))}
  />;
}


function PermissionGroups({ items, selected, onChange }: {
  items: PermissionCatalogItemDto[];
  selected?: string[];
  onChange?: (id: string, checked: boolean) => void;
}) {
  const groups = new Map<string, Map<string, PermissionCatalogItemDto[]>>();
  for (const item of items) {
    const destination = permissionPages.find(([prefix]) => item.id.startsWith(prefix))?.[1]
      ?? `Outras permissões · ${item.areaId || item.id.split(".")[0]}`;
    const [macro, page] = destination.split(" · ");
    const pages = groups.get(macro) ?? new Map<string, PermissionCatalogItemDto[]>();
    pages.set(page, [...(pages.get(page) ?? []), item]);
    groups.set(macro, pages);
  }
  if (!items.length) return <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Nenhuma permissão disponível.</p>;
  return (
    <div className="flex flex-col gap-2">
      {[...groups].map(([macro, pages]) => {
        const areaPermissions = [...pages.values()].flat();
        return <details key={macro} className="group rounded-md border border-light-outline-variant bg-light-surface/75 dark:border-dark-outline-variant dark:bg-dark-surface-variant/60">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-label-sm focus-visible:outline-2 focus-visible:outline-light-primary">
            <span>{macro}</span>
            <span className="flex items-center gap-2 tabular-nums">
              {onChange ? `${areaPermissions.filter(item => selected?.includes(item.id)).length}/` : ""}{areaPermissions.length}
              {onChange && <GroupCheckbox label={macro} items={areaPermissions} selected={selected} onChange={onChange} />}
              <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" />
            </span>
          </summary>
          <div className="divide-y divide-light-outline-variant border-t border-light-outline-variant px-2 dark:divide-dark-outline-variant dark:border-dark-outline-variant">
            {[...pages].map(([page, permissions]) => <details key={page} className="group/page">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-label-sm hover:bg-light-primary-container/40 focus-visible:outline-2 focus-visible:outline-light-primary dark:hover:bg-dark-primary-container/30">
                <span>{page}</span>
                <span className="flex items-center gap-2 tabular-nums">
                  {onChange ? `${permissions.filter(item => selected?.includes(item.id)).length}/` : ""}{permissions.length}
                  {onChange && <GroupCheckbox label={`${macro} · ${page}`} items={permissions} selected={selected} onChange={onChange} />}
                  <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open/page:rotate-180" />
                </span>
              </summary>
              <div className="flex flex-col gap-2 px-3 pb-3 pt-1">
                {permissions.map(item => onChange ? (
                  <label key={item.id} className={`flex items-start gap-2 text-body-sm ${item.delegable ? "cursor-pointer text-light-on-surface dark:text-dark-on-surface" : "cursor-not-allowed text-light-on-surface-variant dark:text-dark-on-surface-variant"}`}>
                    <input type="checkbox" className="mt-1 accent-light-primary disabled:cursor-not-allowed" checked={selected?.includes(item.id) || false}
                      disabled={!item.delegable} onChange={event => onChange(item.id, event.target.checked)} />
                    <span><span className="block">{item.label}</span><span className="block font-mono text-[11px]">{item.id}</span>{!item.delegable && <span className="block text-label-sm">Indisponível para delegação neste gabinete ou plano.</span>}</span>
                  </label>
                ) : <p key={item.id} className="text-body-sm text-light-on-surface dark:text-dark-on-surface">{item.label}</p>)}
              </div>
            </details>)}
          </div>
        </details>;
      })}
    </div>
  );
}

interface SessionInvitationRecord {
  invitationId: string;
  recipientMasked: string;
  profileIds: string[];
  revision: number;
  state: "pending" | "accepted" | "revoked" | "expired";
  expiresAt: string;
  token?: string;
}

function accessDenied(error: unknown) {
  return error instanceof BackendCallableError && (
    error.code === "permission-denied" || error.code === "unauthenticated" || error.reason === "ACTION_FORBIDDEN"
  );
}

function maskEmail(email: string): string {
  const [local, domain] = email.trim().split("@");
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

// O aceite muda o escopo de autorização e remonta a tela. O recibo visual
// pertence apenas à identidade Firebase atual e ao link aberto neste documento.
const acceptedTeamInvites = new WeakMap<import("firebase/auth").User, string>();

export function GestaoAcessosView({ invitationOnly = false, umbrellaContext }: { invitationOnly?: boolean; umbrellaContext?: { token: string; permissionIds: string[] } } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteTeamTokenParam = searchParams.get("conviteEquipe");

  const {
    user,
    authReady,
    accessContext,
    navigationContext,
    supportToken,
    hasPermission: hasOwnPermission,
    signInWithEmail,
    signInWithGoogle,
    registerWithEmail,
    sendVerification,
    reloadCurrentUser,
    refreshSessionContext,
    markSessionRevoked,
    logOut,
    showToast,
  } = useMandato();

  const [tab, setTab] = useState<"membros" | "perfis" | "convites">(
    inviteTeamTokenParam ? "convites" : "membros",
  );
  const [loading, setLoading] = useState(false);
  const [actionError, setErrorMsg] = useState<string | null>(null);
  const [mutationRevision, setPolicyRevision] = useState(0);
  const [memberActiveFilter, setMemberActiveFilter] = useState<"all" | "active" | "inactive">("all");
  const [profileStatusFilter, setProfileStatusFilter] = useState<"all" | "active" | "archived">("active");

  // Assign profiles modal
  const [editingMember, setEditingMember] = useState<TeamMemberDto | null>(null);
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([]);

  // Create/Edit custom profile modal
  const [profileToArchive, setProfileToArchive] = useState<TeamProfileDto | null>(null);
  const [viewProfile, setViewProfile] = useState<TeamProfileDto | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<TeamProfileDto | null>(null);
  const [profileName, setProfileName] = useState("");
  const [profilePermIds, setProfilePermIds] = useState<string[]>([]);

  // Team Invitation Creation
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteProfileIds, setInviteProfileIds] = useState<string[]>([]);
  const [inviteDays, setInviteDays] = useState<number>(3);
  const [sessionInvites, setSessionInvites] = useState<SessionInvitationRecord[]>([]);
  const [inspectInviteId, setInspectInviteId] = useState("");
  const [inspectedInvite, setInspectedInvite] = useState<SessionInvitationRecord | null>(null);

  // Team Invitation Acceptance state (?conviteEquipe=...)
  const [acceptTokenInput, setAcceptTokenInput] = useState(inviteTeamTokenParam || "");
  const [acceptCreatingPassword, setAcceptCreatingPassword] = useState(false);
  const [acceptEmail, setAcceptEmail] = useState("");
  const [acceptFirstName, setAcceptFirstName] = useState("");
  const [acceptLastName, setAcceptLastName] = useState("");
  const [acceptPassword, setAcceptPassword] = useState("");
  const [acceptConfirmPassword, setAcceptConfirmPassword] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);
  const [teamInviteAccepted, setTeamInviteAccepted] = useState(false);
  const [pendingTeamOp, setPendingTeamOp] = useState<{
    kind: "team" | "membership";
    operationId: string;
    label: string;
  } | null>(null);

  useEffect(() => {
    setTeamInviteAccepted(Boolean(user && inviteTeamTokenParam && acceptedTeamInvites.get(user) === inviteTeamTokenParam));
    if (inviteTeamTokenParam) {
      setAcceptTokenInput(inviteTeamTokenParam);
      setTab("convites");
    }
  }, [inviteTeamTokenParam, user]);

  const hasPermission = (permission: string) => umbrellaContext ? umbrellaContext.permissionIds.includes(permission) : hasOwnPermission(permission);
  const scopedCallable = useCallback(<TReq, TRes,>(name: string, payload: TReq): Promise<TRes> => {
    if (!umbrellaContext) return callCallable<TReq,TRes>(name, payload);
    if (name !== "mandatoTeam" && name !== "mandatoMembership") return Promise.reject(new BackendCallableError("failed-precondition", "Operação não disponível neste contexto delegado."));
    return callCallable<TReq & { umbrellaToken: string },TRes>(name, { ...payload, umbrellaToken: umbrellaContext.token });
  }, [umbrellaContext]);
  const effectiveSupportToken = invitationOnly || umbrellaContext ? undefined : supportToken || undefined;
  const isV2 = !invitationOnly && accessContext?.workspace?.authorizationMode === "c02-v2";
  const isLegacyWorkspace = Boolean(accessContext?.workspace) && !isV2;
  const canReadMembers = Boolean(effectiveSupportToken) || (!invitationOnly && hasPermission("gabinete.equipe.read"));
  const canReadProfiles = Boolean(effectiveSupportToken) || (!invitationOnly && hasPermission("gabinete.perfis.read"));
  const canAssign = !invitationOnly && !effectiveSupportToken && hasPermission("gabinete.perfis.assign");
  const canInvite = !effectiveSupportToken && hasPermission("gabinete.equipe.invite") && canAssign;
  const canToggleActive =
    !effectiveSupportToken &&
    (hasPermission("gabinete.equipe.update") || hasPermission("gabinete.equipe.deactivate"));
  const canManageProfiles =
    !effectiveSupportToken &&
    (hasPermission("gabinete.perfis.create") ||
      hasPermission("gabinete.perfis.update") ||
      hasPermission("gabinete.perfis.archive"));

  const queryClient = useQueryClient();
  const enabled = Boolean(user && (isV2 || effectiveSupportToken));
  const support = umbrellaContext ? { umbrellaToken: umbrellaContext.token } : effectiveSupportToken ? { supportToken: effectiveSupportToken } : {};
  const membersQuery = useInitialInfiniteRead({
    ...teamMembersOptions(memberActiveFilter, support),
    enabled: enabled && canReadMembers && tab === "membros",
  });
  // A tabela de membros também apresenta os nomes dos perfis atribuídos.
  const profilesQuery = useInitialInfiniteRead({
    ...teamProfilesOptions(profileStatusFilter, support),
    enabled: enabled && canReadProfiles && (tab === "perfis" || (tab === "membros" && canReadMembers)),
  });
  const assignments = useQuery({
    ...teamAssignableOptions(support),
    enabled: enabled && canAssign && Boolean(editingMember || inviteModalOpen),
    staleTime: effectiveSupportToken ? 0 : 15_000,
  });
  const catalog = useQuery({
    ...teamCatalogOptions(support),
    enabled: enabled && canReadProfiles && Boolean(viewProfile || profileModalOpen),
    staleTime: effectiveSupportToken ? 0 : 15_000,
  });
  const intent = useIntentPrefetch(enabled && !effectiveSupportToken && !invitationOnly);
  function prepareAssignable() {
    if (canAssign) intent.prepare(() => void queryClient.prefetchQuery(teamAssignableOptions(support)));
  }
  function prepareCatalog() {
    if (canReadProfiles) intent.prepare(() => void queryClient.prefetchQuery(teamCatalogOptions(support)));
  }
  function prepareProfile(profile: TeamProfileDto) {
    if (!canReadProfiles) return;
    intent.prepare(() => {
      const options = teamProfileOptions(profile.id, support);
      const cached = queryClient.getQueryData<TeamProfileDto>(options.queryKey);
      void queryClient.prefetchQuery({ ...options, staleTime: cached && cached.revision !== profile.revision ? 0 : options.staleTime });
      void queryClient.prefetchQuery(teamCatalogOptions(support));
    });
  }
  async function readProfile(profile: TeamProfileDto) {
    const options = teamProfileOptions(profile.id, support);
    const cached = queryClient.getQueryData<TeamProfileDto>(options.queryKey);
    if (canReadProfiles) void queryClient.prefetchQuery(teamCatalogOptions(support));
    return queryClient.fetchQuery({ ...options, staleTime: effectiveSupportToken || (cached && cached.revision !== profile.revision) ? 0 : options.staleTime });
  }
  const queries = [membersQuery, profilesQuery, assignments, catalog];
  const denied = queries.some(q => accessDenied(q.error));
  useEffect(() => {
    if (denied && !effectiveSupportToken && !umbrellaContext) markSessionRevoked();
  }, [denied, effectiveSupportToken, markSessionRevoked]);

  const readError = queries.find(q => q.isEnabled && q.error)?.error;
  const errorMsg = actionError || (readError instanceof BackendCallableError
    ? mapReasonToPtBr(readError.reason, readError.message) : readError?.message);
  const members = accessDenied(membersQuery.error) ? [] : membersQuery.data?.pages.flatMap(p => p.items) ?? [];
  const profiles = accessDenied(profilesQuery.error) ? [] : profilesQuery.data?.pages.flatMap(p => p.items) ?? [];
  const canManageSelf = membersQuery.data?.pages[0].canManageSelf === true;
  const assignableProfiles = assignments.isError ? [] : assignments.data ?? [];
  const permCatalog = catalog.isError ? [] : catalog.data ?? [];
  const policyRevision = Math.max(navigationContext?.policyRevision ?? 1, mutationRevision,
    ...[...(membersQuery.data?.pages ?? []), ...(profilesQuery.data?.pages ?? [])].map(page => page.policyRevision ?? 0));
  const loadTeamData = () => {
    setErrorMsg(null);
    return queryClient.invalidateQueries({ queryKey: ["mandatoTeam"] });
  };
  async function loadMore(query: typeof membersQuery | typeof profilesQuery) {
    if (query.isFetching) return;
    const result = await query.fetchNextPage();
    if (result.error instanceof BackendCallableError && result.error.reason === "REVISION_CONFLICT") {
      await query.refetch();
    }
  }
  const refreshing = queries.some(query => query.isFetching);

  const inviteTeamUrl = (token: string) => {
    if (typeof window === "undefined") return `?conviteEquipe=${token}`;
    return `${window.location.origin}/gestao-acessos?conviteEquipe=${encodeURIComponent(token)}`;
  };

  async function handleInspectPendingOperation() {
    if (!pendingTeamOp) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      if (pendingTeamOp.kind === "team") {
        const res = await scopedCallable<Record<string, unknown>, { status: string; revision?: number }>(
          "mandatoTeam",
          { version: 2, action: "inspectOperation", operationId: pendingTeamOp.operationId },
        );
        showToast(`Operação (${pendingTeamOp.label}): status ${res.status}.`, "info");
      } else {
        const res = await scopedCallable<Record<string, unknown>, { status: string; revision?: number }>(
          "mandatoMembership",
          {
            version: 2,
            action: "inspectMembershipOperation",
            operationId: pendingTeamOp.operationId,
          },
        );
        showToast(`Convite/Membro (${pendingTeamOp.label}): status ${res.status}.`, "info");
      }
      setPendingTeamOp(null);
      await loadTeamData();
      if (!umbrellaContext) await refreshSessionContext();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Não foi possível consultar recibo.");
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleAssignProfilesSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMember || selectedProfileIds.length === 0) return;
    const operationId = generateOperationId();
    setLoading(true);
    setErrorMsg(null);
    try {
      await scopedCallable("mandatoTeam", {
        version: 2,
        action: "assignProfiles",
        uid: editingMember.uid,
        profileIds: [...selectedProfileIds].sort(),
        operationId,
        expectedPolicyRevision: policyRevision,
        expectedRevision: editingMember.revision,
      });
      const memberLabel = editingMember.displayName || editingMember.name || "Membro";
      setEditingMember(null);
      showToast(`Perfis de ${memberLabel} atualizados.`, "success");
      if (editingMember.uid === user?.uid) {
        await refreshSessionContext();
        return;
      }
      await loadTeamData();
      if (!umbrellaContext) await refreshSessionContext();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao atribuir perfis.");
      if (n.isUncertain) {
        setPendingTeamOp({ kind: "team", operationId, label: "Atribuir perfis" });
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleMemberActive(m: TeamMemberDto) {
    if (m.uid === user?.uid && m.active &&
        !window.confirm("Desativar seu próprio acesso ao gabinete? Você precisará de outro gestor para reativá-lo."))
      return;
    const operationId = generateOperationId();
    setLoading(true);
    setErrorMsg(null);
    try {
      await scopedCallable("mandatoMembership", {
        version: 2,
        action: "setMemberActive",
        uid: m.uid,
        active: !m.active,
        expectedRevision: m.revision,
        expectedPolicyRevision: policyRevision,
        operationId,
      });
      const memberLabel = m.displayName || m.name || "Membro";
      showToast(
        `${memberLabel} foi ${m.active ? "desativado(a)" : "reativado(a)"} no gabinete.`,
        "success",
      );
      if (m.uid === user?.uid) {
        markSessionRevoked("ACTION_FORBIDDEN");
        return;
      }
      await loadTeamData();
      if (!umbrellaContext) await refreshSessionContext();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao alterar estado do membro.");
      if (n.isUncertain) {
        setPendingTeamOp({ kind: "membership", operationId, label: "Alterar status membro" });
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateTeamInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim() || inviteProfileIds.length === 0) {
      setErrorMsg("Informe o e-mail do destinatário e pelo menos um perfil delegável.");
      return;
    }
    const operationId = generateOperationId();
    const expiresAt = new Date(Date.now() + inviteDays * 86400000).toISOString();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await scopedCallable<
        Record<string, unknown>,
        { resourceId: string; revision: number; policyRevision: number; token?: string }
      >("mandatoMembership", {
        version: 2,
        action: "createInvitation",
        recipient: inviteEmail.trim().toLowerCase(),
        profileIds: [...inviteProfileIds].sort(),
        expiresAt,
        operationId,
        expectedPolicyRevision: policyRevision,
      });
      setSessionInvites((prev) => [
        {
          invitationId: res.resourceId,
          recipientMasked: maskEmail(inviteEmail),
          profileIds: [...inviteProfileIds].sort(),
          revision: res.revision,
          state: "pending",
          expiresAt,
          token: res.token,
        },
        ...prev,
      ]);
      setPolicyRevision(res.policyRevision);
      setInviteModalOpen(false);
      setInviteEmail("");
      setInviteProfileIds([]);
      setTab("convites");
      showToast("Convite de equipe emitido! Copie e envie o link ao assessor.", "success");
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao emitir convite de equipe.");
      if (n.isUncertain) {
        setPendingTeamOp({ kind: "membership", operationId, label: "Emitir convite equipe" });
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleReissueTeamInvite(inv: SessionInvitationRecord) {
    const operationId = generateOperationId();
    const expiresAt = new Date(Date.now() + 3 * 86400000).toISOString();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await scopedCallable<
        Record<string, unknown>,
        { resourceId: string; revision: number; policyRevision: number; token?: string }
      >("mandatoMembership", {
        version: 2,
        action: "reissueInvitation",
        invitationId: inv.invitationId,
        expectedRevision: inv.revision,
        expiresAt,
        operationId,
        expectedPolicyRevision: policyRevision,
      });
      setPolicyRevision(res.policyRevision);
      const updatedRecord: SessionInvitationRecord = {
        ...inv,
        revision: res.revision,
        expiresAt,
        state: "pending",
        token: res.token,
      };
      setSessionInvites((prev) => {
        const exists = prev.some((item) => item.invitationId === inv.invitationId);
        return exists
          ? prev.map((item) => (item.invitationId === inv.invitationId ? updatedRecord : item))
          : [updatedRecord, ...prev];
      });
      if (inspectedInvite?.invitationId === inv.invitationId) {
        setInspectedInvite(updatedRecord);
      }
      showToast("Convite de equipe reemitido com novo link.", "success");
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Erro ao reemitir convite.");
      if (n.isUncertain) {
        setPendingTeamOp({ kind: "membership", operationId, label: "Reemitir convite equipe" });
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleRevokeTeamInvite(inv: SessionInvitationRecord) {
    const operationId = generateOperationId();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await scopedCallable<
        Record<string, unknown>,
        { resourceId: string; revision: number; policyRevision: number }
      >("mandatoMembership", {
        version: 2,
        action: "revokeInvitation",
        invitationId: inv.invitationId,
        expectedRevision: inv.revision,
        operationId,
        expectedPolicyRevision: policyRevision,
      });
      setPolicyRevision(res.policyRevision);
      setSessionInvites((prev) =>
        prev.map((item) =>
          item.invitationId === inv.invitationId
            ? { ...item, revision: res.revision, state: "revoked", token: undefined }
            : item,
        ),
      );
      if (inspectedInvite?.invitationId === inv.invitationId) {
        setInspectedInvite({ ...inv, revision: res.revision, state: "revoked", token: undefined });
      }
      showToast("Convite de equipe revogado.", "info");
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Erro ao revogar convite.");
      if (n.isUncertain) {
        setPendingTeamOp({ kind: "membership", operationId, label: "Revogar convite equipe" });
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleAcceptTeamInvite() {
    const cleanToken = acceptTokenInput.trim();
    if (!cleanToken) {
      setErrorMsg("Abra o link completo de convite recebido do administrador do gabinete.");
      return;
    }
    const operationId = generateOperationId();
    setLoading(true);
    setErrorMsg(null);
    try {
      // Auth can restore a User with fresh display data while the cached ID token
      // still carries the previous email/email_verified claims. The callable
      // validates the identity from that token, so refresh it before accepting.
      if (user) await user.getIdToken(true);
      await scopedCallable("mandatoMembership", {
        version: 2,
        action: "acceptInvitation",
        token: cleanToken,
        operationId,
      });
      if (user && inviteTeamTokenParam === cleanToken) acceptedTeamInvites.set(user, cleanToken);
      setTeamInviteAccepted(true);
      showToast("Convite de equipe aceito! Carregando seu acesso ao gabinete...", "success");
      if (!umbrellaContext) await refreshSessionContext();
      await loadTeamData();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao aceitar convite de equipe.");
      if (n.isUncertain) {
        setPendingTeamOp({ kind: "membership", operationId, label: "Aceitar convite equipe" });
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveCustomProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profileName.trim() || profilePermIds.length === 0) {
      setErrorMsg("Informe o nome do perfil e selecione ao menos uma permissão.");
      return;
    }
    const operationId = generateOperationId();
    setLoading(true);
    setErrorMsg(null);
    try {
      if (editingProfile) {
        await scopedCallable("mandatoTeam", {
          version: 2,
          action: "updateProfile",
          profileId: editingProfile.id,
          name: profileName.trim(),
          permissionIds: [...profilePermIds].sort(),
          operationId,
          expectedPolicyRevision: policyRevision,
          expectedRevision: editingProfile.revision,
        });
        showToast("Perfil customizado atualizado.", "success");
      } else {
        await scopedCallable("mandatoTeam", {
          version: 2,
          action: "createProfile",
          name: profileName.trim(),
          permissionIds: [...profilePermIds].sort(),
          operationId,
          expectedPolicyRevision: policyRevision,
        });
        showToast("Novo perfil criado com sucesso.", "success");
      }
      setProfileModalOpen(false);
      setEditingProfile(null);
      setProfileName("");
      setProfilePermIds([]);
      await loadTeamData();
      if (!umbrellaContext) await refreshSessionContext();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Erro ao salvar perfil.");
      if (n.isUncertain) {
        setPendingTeamOp({ kind: "team", operationId, label: "Salvar perfil" });
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleArchiveProfile(p: TeamProfileDto) {
    const operationId = generateOperationId();
    setLoading(true);
    setErrorMsg(null);
    try {
      await scopedCallable("mandatoTeam", {
        version: 2,
        action: "archiveProfile",
        profileId: p.id,
        operationId,
        expectedPolicyRevision: policyRevision,
        expectedRevision: p.revision,
      });
      showToast(`Perfil ${p.name} arquivado.`, "info");
      setProfileToArchive(null);
      await loadTeamData();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Não foi possível arquivar o perfil.");
      if (n.isUncertain) {
        setPendingTeamOp({ kind: "team", operationId, label: "Arquivar perfil" });
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  if (denied && !effectiveSupportToken && !invitationOnly) return null;

  return (
    <div className="flex flex-col gap-gutter-lg">
      {!invitationOnly && <PageHeader
        eyebrow={`Governança do Gabinete · Política rev. ${policyRevision}`}
        title="Gestão de Equipe, Perfis e Convites"
        description="Gerencie assessores do gabinete, perfis por permissão e convites de equipe (distintos dos convites de implantação inicial)."
        actions={
          <div className="flex flex-wrap gap-2">
            {canInvite && (
              <SpatialButton variant="primary"
                type="button"
                onClick={() => setInviteModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn" onFocus={prepareAssignable} onBlur={intent.cancel} onMouseEnter={prepareAssignable} onMouseLeave={intent.cancel}
              >
                <UserPlus className="w-4 h-4" />
                <span>Convidar Assessor</span>
              </SpatialButton>
            )}
          </div>
        }
      />}

      {effectiveSupportToken && (
        <div
          role="status"
          className="p-3.5 rounded-md bg-light-tertiary-container/50 dark:bg-dark-tertiary-container/40 atomic-border text-body-sm flex items-center justify-between gap-2"
        >
          <span>
            <strong>Modo Suporte ativo (somente leitura):</strong> consultando membros via{" "}
            <code>supportToken</code> auditado. Alterações de equipe ficam desabilitadas.
          </span>
          <Badge tone="tertiary">Leitura Auditada</Badge>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-md bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-body-sm flex flex-wrap items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          {pendingTeamOp && (
            <SpatialButton variant="outline"
              type="button"
              onClick={() => void handleInspectPendingOperation()}
              className="px-3 py-1 rounded bg-light-surface dark:bg-dark-surface text-label-sm"
            >
              Consultar recibo ({pendingTeamOp.operationId.slice(0, 8)})
            </SpatialButton>
          )}
        </div>
      )}

      {isLegacyWorkspace && !effectiveSupportToken && !inviteTeamTokenParam && (
        <div className="p-4 rounded-md bg-light-tertiary-container/40 dark:bg-dark-tertiary-container/40 atomic-border text-body-sm text-light-on-surface dark:text-dark-on-surface">
          Este gabinete ainda opera no modo legado e não possui a gestão granular de equipe e perfis habilitada.
        </div>
      )}

      {/* Navigation Tabs: seleção exclusiva de uma área, não ação primária. */}
      {(isV2 || Boolean(effectiveSupportToken)) && (
        <SpatialTabs
          label="Seções da gestão de acessos"
          value={tab}
          idPrefix="gestao"
          onChange={nextTab => setTab(nextTab as "membros" | "perfis" | "convites")}
          items={[
            { value: "membros", label: `Membros (${membersQuery.data && !membersQuery.isError ? members.length : "—"})` },
            { value: "perfis", label: `Perfis (${profilesQuery.data && !profilesQuery.isError ? profiles.length : "—"})` },
            { value: "convites", label: "Convites de Equipe" },
          ] as const}
        />
      )}

      {/* TAB 1: MEMBERS */}
      {tab === "membros" && (isV2 || Boolean(effectiveSupportToken)) && (
        <GlassPanel id="gestao-panel-membros" role="tabpanel" aria-labelledby="gestao-tab-membros" tabIndex={0} className="overflow-hidden flex flex-col">
          {canReadMembers && (
            <div className="p-3.5 border-b border-light-outline-variant/60 flex flex-wrap items-center justify-between gap-2">
              {/* Filtro exclusivo: aria-pressed comunica o estado sem depender da cor. */}
              <div className="inline-flex p-0.5 rounded bg-light-surface-variant/70 dark:bg-dark-surface-variant/70">
                {(
                  [
                    { id: "all", label: "Todos" },
                    { id: "active", label: "Ativos" },
                    { id: "inactive", label: "Inativos" },
                  ] as const
                ).map((f) => (
                  <SpatialToggleButton
                    key={f.id}
                    type="button"
                    pressed={memberActiveFilter === f.id}
                    onPressedChange={() => setMemberActiveFilter(f.id)}
                    variant="outline"
                    size="sm"
                  >
                    {f.label}
                  </SpatialToggleButton>
                ))}
              </div>
              <span className="text-[12px] text-light-outline dark:text-dark-outline">
                {membersQuery.data && !membersQuery.isError && `Exibindo ${members.length} membro(s)`}
              </span>
            </div>
          )}
          {!canReadMembers ? (
            <div className="p-6 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Seu perfil atual não possui permissão para consultar membros ou você está aceitando um convite de equipe na aba{" "}
              <strong>Convites de Equipe</strong>.
            </div>
          ) : membersQuery.isPending ? <LoadingIndicator>Carregando membros do gabinete…</LoadingIndicator> : (membersQuery.isError && (!membersQuery.data || accessDenied(membersQuery.error))) ? null : members.length === 0 ? (
            <div className="p-6 text-body-sm text-light-outline dark:text-dark-outline">
              Nenhum membro encontrado para o filtro selecionado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-body-sm md:min-w-[760px]">
                <caption className="sr-only">Membros do gabinete, perfis atribuídos, revisão, status e ações disponíveis</caption>
                <thead className="max-md:hidden">
                  <tr className="bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm uppercase text-light-outline">
                    <th scope="col" className="px-4 py-3 dark:text-dark-outline">Membro</th>
                    <th scope="col" className="px-4 py-3 dark:text-dark-outline">Perfis Atribuídos</th>
                    <th scope="col" className="px-4 py-3 dark:text-dark-outline">Revisão</th>
                    <th scope="col" className="px-4 py-3 dark:text-dark-outline">Status</th>
                    <th scope="col" className="px-4 py-3 text-right dark:text-dark-outline">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
                  {members.map((m) => {
                    const isSelf = m.uid === user?.uid;
                    const memberName = m.displayName || m.name || "Membro";
                    const memberEmail = m.email || (isSelf ? user?.email : undefined);
                    return (
                      <tr key={m.uid}>
                        <td className="w-[42%] px-3 py-3 align-top md:w-auto md:px-4 md:py-3">
                          <div className="flex items-center gap-2.5">
                            <AvatarInitials name={memberName} size="sm" />
                            <div className="min-w-0">
                              <span className="font-medium block">
                                {memberName} {isSelf ? "(Você)" : ""}
                              </span>
                              {memberEmail && <span className="block truncate text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">{memberEmail}</span>}
                              <span className="font-mono text-[11px] text-light-outline dark:text-dark-outline">{m.uid}</span>
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-4 py-3 md:table-cell">
                          <div className="flex flex-wrap gap-1">
                            {m.profileIds.map((pid) => (
                              <Badge key={pid} tone={pid === "gestor_gabinete" ? "primary" : "neutral"}>
                                {profiles.find((p) => p.id === pid)?.name ?? pid}
                              </Badge>
                            ))}
                          </div>
                        </td>
                        <td className="hidden px-4 py-3 font-mono text-mono-sm tabular-nums md:table-cell">rev. {m.revision}</td>
                        <td className="hidden px-4 py-3 md:table-cell">
                          <Badge tone={m.active ? "secondary" : "error"}>
                            {m.active ? "Ativo" : "Inativo"}
                          </Badge>
                        </td>
                        <td className="hidden px-4 py-3 text-right md:table-cell">
                          <div className="inline-flex gap-1.5 whitespace-nowrap">
                            {canAssign && (!isSelf || canManageSelf) && m.active && (
                              <SpatialButton variant="secondary"
                                type="button"
                                size="sm"
                                onFocus={prepareAssignable} onBlur={intent.cancel} onMouseEnter={prepareAssignable} onMouseLeave={intent.cancel}
                                onClick={() => {
                                  intent.cancel();
                                  setEditingMember(m);
                                  setSelectedProfileIds(m.profileIds);
                                }}
                                className="px-2.5 py-1 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm"
                              >
                                Alterar Perfis
                              </SpatialButton>
                            )}
                            {canToggleActive && (!isSelf || canManageSelf) && (
                              <SpatialButton variant={m.active ? "destructive" : "secondary"}
                                type="button"
                                disabled={loading}
                                onClick={() => void handleToggleMemberActive(m)}
                                className="px-2.5 py-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
                              >
                                {m.active ? "Desativar" : "Reativar"}
                              </SpatialButton>
                            )}
                          </div>
                        </td>
                        <td colSpan={4} className="px-3 py-3 align-top md:hidden">
                          <div className="flex min-w-0 flex-col gap-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap gap-1">
                                {m.profileIds.map((pid) => (
                                  <Badge key={pid} tone={pid === "gestor_gabinete" ? "primary" : "neutral"}>
                                    {profiles.find((p) => p.id === pid)?.name ?? pid}
                                  </Badge>
                                ))}
                              </div>
                              <Badge tone={m.active ? "secondary" : "error"}>{m.active ? "Ativo" : "Inativo"}</Badge>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">rev. {m.revision}</span>
                              <div className="flex flex-wrap justify-end gap-1.5">
                                  {canAssign && (!isSelf || canManageSelf) && m.active && (
                                    <SpatialButton variant="secondary" type="button" size="sm" onClick={() => { setEditingMember(m); setSelectedProfileIds(m.profileIds); }} className="whitespace-nowrap rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm">
                                      Alterar perfis
                                    </SpatialButton>
                                  )}
                                  {canToggleActive && (!isSelf || canManageSelf) && (
                                    <SpatialButton variant={m.active ? "destructive" : "secondary"} type="button" size="sm" disabled={loading} onClick={() => void handleToggleMemberActive(m)} className="whitespace-nowrap rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm">
                                      {m.active ? "Desativar" : "Reativar"}
                                    </SpatialButton>
                                  )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {membersQuery.hasNextPage && (
                <div className="p-3 border-t border-light-outline-variant/60 flex justify-center">
                  <SpatialButton variant="outline"
                    type="button"
                    disabled={membersQuery.isFetching}
                    onClick={() => void loadMore(membersQuery)}
                    className="px-4 py-2 rounded bg-light-surface-variant text-label-sm"
                  >
                    {membersQuery.isFetchingNextPage ? "Carregando..." : "Carregar mais membros"}
                  </SpatialButton>
                </div>
              )}
            </div>
          )}
        </GlassPanel>
      )}

      {/* TAB 2: RBAC PROFILES */}
      {tab === "perfis" && (isV2 || Boolean(effectiveSupportToken)) && (
        <GlassPanel id="gestao-panel-perfis" role="tabpanel" aria-labelledby="gestao-tab-perfis" tabIndex={0} className="p-gutter-lg flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-title-md">Perfis do Gabinete</h2>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Perfis de sistema são protegidos e não podem ser editados. Perfis customizados respeitam a delegação máxima do seu usuário e o plano do gabinete.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 rounded bg-light-surface-variant/70 dark:bg-dark-surface-variant/70">
                {(
                  [
                    { id: "all", label: "Todos" },
                    { id: "active", label: "Ativos" },
                    { id: "archived", label: "Arquivados" },
                  ] as const
                ).map((f) => (
                  <SpatialToggleButton
                    key={f.id}
                    type="button"
                    pressed={profileStatusFilter === f.id}
                    onPressedChange={() => setProfileStatusFilter(f.id)}
                    variant="outline"
                    size="sm"
                  >
                    {f.label}
                  </SpatialToggleButton>
                ))}
              </div>
              {canManageProfiles && hasPermission("gabinete.perfis.create") && (
                <SpatialButton variant="primary"
                  type="button"
                  onFocus={prepareCatalog} onBlur={intent.cancel} onMouseEnter={prepareCatalog} onMouseLeave={intent.cancel}
                  onClick={() => {
                    intent.cancel();
                    setEditingProfile(null);
                    setProfileName("");
                    setProfilePermIds([]);
                    setProfileModalOpen(true);
                  }}
                  className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                >
                  Novo Perfil Customizado
                </SpatialButton>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {profilesQuery.isLoading && <div className="col-span-full"><LoadingIndicator>Carregando perfis do gabinete…</LoadingIndicator></div>}
            {profiles.map((p) => (
              <SpatialKanbanCard
                key={p.id}
                reference={`${p.id} · rev. ${p.revision}`}
                title={p.name}
                status={
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={p.kind === "system" ? "primary" : "secondary"}>
                      {p.kind === "system" ? "Sistema" : "Custom"}
                    </Badge>
                    <Badge tone={p.status === "active" ? "secondary" : "neutral"}>
                      {p.status === "active" ? "Ativo" : "Arquivado"}
                    </Badge>
                  </div>
                }
                actions={p.status === "active" && canManageProfiles ? (
                  <div className="flex flex-wrap gap-2 pt-2">
                    {hasPermission("gabinete.perfis.update") && (
                      <SpatialButton variant="outline"
                        type="button"
                        size="sm"
                        onFocus={() => prepareProfile(p)} onBlur={intent.cancel} onMouseEnter={() => prepareProfile(p)} onMouseLeave={intent.cancel}
                        onClick={async () => {
                          intent.cancel();
                          try {
                            const detail = await readProfile(p);
                            setEditingProfile(detail);
                            setProfileName(detail.name);
                            setProfilePermIds(detail.permissionIds || []);
                            setProfileModalOpen(true);
                          } catch (err) {
                            const n =
                              err instanceof BackendCallableError
                                ? err
                                : new BackendCallableError("unknown", "Erro.");
                            if (accessDenied(n) && !effectiveSupportToken) markSessionRevoked();
                            setErrorMsg(mapReasonToPtBr(n.reason, n.message));
                          }
                        }}
                        className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm"
                      >
                        Editar
                      </SpatialButton>
                    )}
                    {hasPermission("gabinete.perfis.archive") && (
                      <SpatialButton variant="destructive"
                        type="button"
                        size="sm"
                        onClick={() => { setErrorMsg(null); setProfileToArchive(p); }}
                        disabled={loading || p.id === "gestor_gabinete"}
                        title={p.id === "gestor_gabinete" ? "O perfil de gestor é necessário para manter a administração do gabinete." : undefined}
                        className="inline-flex items-center gap-1.5 rounded border border-light-error/30 text-light-error dark:text-dark-error text-label-sm hover:bg-light-error-container/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-error disabled:opacity-50"
                      >
                        <Archive className="h-4 w-4" aria-hidden="true" /> Arquivar
                      </SpatialButton>
                    )}
                  </div>
                ) : undefined}
              />
            ))}
          </div>
          {profilesQuery.hasNextPage && (
            <div className="flex justify-center pt-2">
              <SpatialButton variant="outline"
                type="button"
                disabled={profilesQuery.isFetching}
                onClick={() => void loadMore(profilesQuery)}
                className="px-4 py-2 rounded bg-light-surface-variant text-label-sm"
              >
                {profilesQuery.isFetchingNextPage ? "Carregando..." : "Carregar mais perfis"}
              </SpatialButton>
            </div>
          )}
        </GlassPanel>
      )}

      {/* TAB 3: TEAM INVITATIONS & ACCEPTANCE */}
      {(tab === "convites" || Boolean(inviteTeamTokenParam && !isV2 && !effectiveSupportToken)) && (
        <div
          id="gestao-panel-convites"
          role="tabpanel"
          aria-labelledby="gestao-tab-convites"
          tabIndex={0}
          className={`grid grid-cols-1 ${
            isV2 || canReadMembers ? "lg:grid-cols-12" : "max-w-xl"
          } gap-gutter-lg`}
        >
          {/* Accept Team Invitation Card */}
          <GlassPanel className={`${isV2 || canReadMembers ? "lg:col-span-6" : ""} p-gutter-lg flex flex-col gap-4`}>
            <div>
              <Badge tone="primary">Convite de Equipe</Badge>
              <h2 className="font-headline text-title-md mt-2">
                Aceitar Convite de Assessor / Membro
              </h2>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                Este aceite vincula sua conta ao gabinete. Exige e-mail verificado idêntico ao destinatário do convite.
              </p>
            </div>

            <div
              className={`p-3 rounded atomic-border text-body-sm ${
                acceptTokenInput
                  ? "bg-light-secondary-container/30 text-light-on-surface"
                  : "bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 text-light-on-surface-variant dark:text-dark-on-surface-variant"
              }`}
            >
              {acceptTokenInput
                ? "Convite de equipe detectado automaticamente pelo link."
                : "Abra o link completo de convite de equipe enviado pelo administrador do gabinete."}
            </div>

            {teamInviteAccepted ? (
              <div className="p-4 rounded-md bg-light-secondary-container/35 atomic-border flex flex-col gap-3 text-body-sm">
                <div className="flex items-center gap-2 font-semibold text-light-secondary">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Convite aceito e vínculo ativado no gabinete!</span>
                </div>
                <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Suas permissões já foram carregadas. Acesse o sistema para visualizar as páginas liberadas ao seu perfil.
                </p>
                <div className="flex flex-wrap gap-2">
                  <SpatialButton variant="primary"
                    type="button"
                    disabled={loading || !navigationContext}
                    onClick={() => router.push(navigationContext?.destinationIds.includes("budget.dashboard") ? "/dashboard" : "/app-shell")}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                  >
                    <span>Abrir Gabinete</span>
                    <ArrowRight className="w-4 h-4" />
                  </SpatialButton>
                  <SpatialLinkButton href="/meu-perfil" variant="outline" size="md">
                    Meu Perfil
                  </SpatialLinkButton>
                </div>
              </div>
            ) : !authReady ? (
              <p className="text-body-sm text-light-outline">Verificando sessão...</p>
            ) : !user ? (
              <div className="p-3.5 rounded-md bg-light-surface-variant/50 atomic-border flex flex-col gap-3">
                <SpatialButton variant="outline"
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface border border-light-outline-variant text-label-sm shadow-soft-btn"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Entrar com Google</span>
                </SpatialButton>
                <div className="flex items-center gap-2 text-[11px] text-light-outline">
                  <span className="h-px flex-1 bg-light-outline-variant" />
                  <span>ou com e-mail e senha</span>
                  <span className="h-px flex-1 bg-light-outline-variant" />
                </div>
                {acceptCreatingPassword ? (
                  <div className="flex flex-col gap-2.5">
                    <input
                      type="email"
                      value={acceptEmail}
                      onChange={(e) => setAcceptEmail(e.target.value)}
                      placeholder="E-mail convidado"
                      className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input type="text" required value={acceptFirstName} onChange={(e) => setAcceptFirstName(e.target.value)} placeholder="Nome" autoComplete="given-name" className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" />
                      <input type="text" required value={acceptLastName} onChange={(e) => setAcceptLastName(e.target.value)} placeholder="Sobrenome" autoComplete="family-name" className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="password"
                        value={acceptPassword}
                        onChange={(e) => setAcceptPassword(e.target.value)}
                        placeholder="Criar senha (mín. 6 caracteres)"
                        className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                      />
                      <input
                        type="password"
                        value={acceptConfirmPassword}
                        onChange={(e) => setAcceptConfirmPassword(e.target.value)}
                        placeholder="Confirmar senha"
                        className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Confirmar senha"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <SpatialButton variant="primary"
                        type="button"
                        onClick={async () => {
                          setErrorMsg(null);
                          if (!acceptEmail.trim() || acceptPassword.length < 6) {
                            setErrorMsg("Informe um e-mail válido e senha com no mínimo 6 caracteres.");
                            return;
                          }
                          const displayName = requiredAccountName(acceptFirstName, acceptLastName);
                          if (!displayName) {
                            setErrorMsg("Informe nome e sobrenome para criar a conta.");
                            return;
                          }
                          if (acceptPassword !== acceptConfirmPassword) {
                            setErrorMsg("A confirmação da senha não confere.");
                            return;
                          }
                          try {
                            await registerWithEmail(acceptEmail, acceptPassword, { displayName });
                            setVerificationSent(true);
                            showToast("Conta criada e e-mail de verificação enviado! Confirme no seu e-mail e revalide.", "info");
                          } catch (err) {
                            if ((err as {code?:string})?.code === 'auth/email-already-in-use') {
                              setAcceptCreatingPassword(false);setAcceptPassword('');setAcceptConfirmPassword('');
                            }
                            setErrorMsg(mapFirebaseAuthErrorToPtBr(err));
                          }
                        }}
                        className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
                      >
                        Criar Senha e Verificar E-mail
                      </SpatialButton>
                      <SpatialButton variant="ghost"
                        type="button"
                        onClick={() => {
                          setAcceptCreatingPassword(false);
                          setErrorMsg(null);
                        }}
                        className="text-label-sm text-light-outline hover:underline"
                      >
                        Voltar para entrar com e-mail e senha
                      </SpatialButton>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    <input
                      type="email"
                      value={acceptEmail}
                      onChange={(e) => setAcceptEmail(e.target.value)}
                      placeholder="E-mail convidado"
                      className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                    />
                    <input
                      type="password"
                      value={acceptPassword}
                      onChange={(e) => setAcceptPassword(e.target.value)}
                      placeholder="Senha"
                      className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <SpatialButton variant="primary"
                        type="button"
                        onClick={async () => {
                          setErrorMsg(null);
                          try {
                            await signInWithEmail(acceptEmail, acceptPassword);
                          } catch (err) {
                            setErrorMsg(mapFirebaseAuthErrorToPtBr(err));
                          }
                        }}
                        className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
                      >
                        Entrar com E-mail e Senha
                      </SpatialButton>
                      <SpatialButton variant="ghost"
                        type="button"
                        onClick={() => {
                          setAcceptCreatingPassword(true);
                          setErrorMsg(null);
                        }}
                        className="text-label-sm text-light-primary hover:underline"
                      >
                        Primeiro acesso? Criar senha
                      </SpatialButton>
                    </div>
                  </div>
                )}
              </div>
            ) : !user.emailVerified ? (
              <div className="p-3.5 rounded-md bg-light-tertiary-container/40 atomic-border flex flex-col gap-2 text-body-sm">
                <p>
                  Conta <strong>{user.email}</strong> conectada, mas ainda sem e-mail verificado.
                  {verificationSent ? " Verifique sua caixa de entrada e retorne por este link." : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  <SpatialButton variant="outline"
                    type="button"
                    onClick={async () => {
                      await sendVerification();
                      setVerificationSent(true);
                      showToast("Link de verificação reenviado com retorno ao convite.", "info");
                    }}
                    className="px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                  >
                    Enviar / Reenviar Verificação
                  </SpatialButton>
                  <SpatialButton variant="primary"
                    type="button"
                    onClick={async () => {
                      const refreshed = await reloadCurrentUser();
                      if (refreshed?.emailVerified) {
                        showToast("E-mail verificado com sucesso!", "success");
                      } else {
                        showToast("Ainda aguardando confirmação do link de e-mail.", "warning");
                      }
                    }}
                    className="px-3 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm"
                  >
                    Já verifiquei meu e-mail (Revalidar)
                  </SpatialButton>
                  <Link href="/entrar" className="self-center px-3 py-1.5 text-label-sm underline">
                    Continuar com a conta conectada
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="p-3 rounded bg-light-secondary-container/30 text-body-sm flex items-center justify-between gap-2">
                  <span>
                    Autenticado como <strong>{user.email}</strong> (e-mail verificado ✓).
                  </span>
                  <SpatialButton variant="ghost"
                    type="button"
                    onClick={() => void logOut()}
                    className="text-label-sm text-light-error hover:underline shrink-0"
                  >
                    Trocar conta
                  </SpatialButton>
                </div>
                <SpatialButton variant="primary"
                  type="button"
                  disabled={loading || !acceptTokenInput.trim()}
                  onClick={() => void handleAcceptTeamInvite()}
                  loading={loading}
                  loadingText="Vinculando…"
                  className="px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn disabled:opacity-50"
                >
                  Confirmar entrada no gabinete
                </SpatialButton>
              </div>
            )}
          </GlassPanel>

          {/* Issued Invitations in Memory + Lookup by ID */}
          {(isV2 || canReadMembers) && (
            <GlassPanel className="lg:col-span-6 p-gutter-lg flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-title-md">
                  Convites Emitidos na Sessão
                </h2>
                {canInvite && (
                  <SpatialButton variant="primary"
                    type="button"
                    onFocus={prepareAssignable} onBlur={intent.cancel} onMouseEnter={prepareAssignable} onMouseLeave={intent.cancel}
                onClick={() => { intent.cancel(); setInviteModalOpen(true); }}
                    className="px-3 py-1.5 rounded bg-light-primary-container text-light-on-primary-container text-label-sm"
                  >
                    + Novo Convite
                  </SpatialButton>
                )}
              </div>

              {sessionInvites.length === 0 ? (
                <p className="text-body-sm text-light-outline">
                  Links de convite recém-criados ficam disponíveis apenas durante esta sessão por segurança. Você também pode consultar um convite pelo ID abaixo.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {sessionInvites.map((inv) => (
                    <div
                      key={inv.invitationId}
                      className="p-3 rounded-md bg-light-surface-variant/40 atomic-border flex flex-col gap-2 text-body-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <strong>{inv.recipientMasked}</strong> · perfis: {inv.profileIds.join(", ")}
                          <div className="font-mono text-[11px] text-light-outline">
                            ID: {inv.invitationId} · rev. {inv.revision}
                          </div>
                        </div>
                        <Badge
                          tone={
                            inv.state === "accepted"
                              ? "secondary"
                              : inv.state === "revoked" || inv.state === "expired"
                                ? "error"
                                : "tertiary"
                          }
                        >
                          {inv.state === "pending"
                            ? "Pendente"
                            : inv.state === "accepted"
                              ? "Aceito"
                              : inv.state === "revoked"
                                ? "Revogado"
                                : "Expirado"}
                        </Badge>
                      </div>
                      {inv.token && inv.state === "pending" && (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            readOnly
                            aria-label="Link do convite de equipe"
                            value={inviteTeamUrl(inv.token)}
                            className="flex-1 px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant font-mono text-[11px]"
                          />
                          <SpatialButton variant="outline"
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(inviteTeamUrl(inv.token!));
                                showToast("Link de convite de equipe copiado.", "info");
                              } catch {
                                showToast("Selecione o link do convite e copie manualmente.", "warning");
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copiar</span>
                          </SpatialButton>
                        </div>
                      )}
                      {canInvite && inv.state === "pending" && (
                        <div className="flex gap-2">
                          <SpatialButton variant="outline"
                            type="button"
                            onClick={() => void handleReissueTeamInvite(inv)}
                            className="px-2.5 py-1 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                          >
                            Reemitir
                          </SpatialButton>
                <SpatialButton variant="destructive"
                            type="button"
                            onClick={() => void handleRevokeTeamInvite(inv)}
                            className="px-2.5 py-1 rounded text-light-error text-label-sm"
                          >
                            Revogar
                          </SpatialButton>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {canReadMembers && (
                <div className="pt-3 border-t border-light-outline-variant flex flex-col gap-2">
                  <label className="text-label-sm text-light-outline">
                    Consultar status por ID do Convite
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={inspectInviteId}
                      onChange={(e) => setInspectInviteId(e.target.value)}
                      placeholder="ID do convite"
                      className="flex-1 px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm" aria-label="ID do convite"
                    />
                    <SpatialButton variant="outline"
                      type="button"
                      onClick={async () => {
                        if (!inspectInviteId.trim()) return;
                        try {
                          const res = await scopedCallable<
                            Record<string, unknown>,
                            {
                              invitationId: string;
                              revision: number;
                              profileIds: string[];
                              state: "pending" | "accepted" | "revoked" | "expired";
                              expiresAt: string;
                            }
                          >("mandatoMembership", {
                            version: 2,
                            action: "getInvitation",
                            invitationId: inspectInviteId.trim(),
                          });
                          setInspectedInvite({
                            ...res,
                            recipientMasked: "(oculto no servidor)",
                          });
                        } catch (err) {
                          const n =
                            err instanceof BackendCallableError
                              ? err
                              : new BackendCallableError("unknown", "Erro ao consultar convite.");
                          setErrorMsg(mapReasonToPtBr(n.reason, n.message));
                        }
                      }}
                      className="px-3 py-1.5 rounded bg-light-surface-variant text-label-sm"
                    >
                      Consultar
                    </SpatialButton>
                  </div>
                  {inspectedInvite && (
                    <div className="p-3 rounded bg-light-surface-variant/50 text-[12px] flex flex-col gap-2">
                      <div className="font-mono">
                        {inspectedInvite.invitationId} · status: {inspectedInvite.state} · rev.{" "}
                        {inspectedInvite.revision} · expira em:{" "}
                        {new Date(inspectedInvite.expiresAt).toLocaleString("pt-BR")}
                      </div>
                      {canInvite && inspectedInvite.state === "pending" && (
                        <div className="flex gap-2">
                          <SpatialButton variant="outline"
                            type="button"
                            onClick={() => void handleReissueTeamInvite(inspectedInvite)}
                            className="px-2.5 py-1 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                          >
                            Reemitir novo link
                          </SpatialButton>
                          <SpatialButton variant="destructive"
                            type="button"
                            onClick={() => void handleRevokeTeamInvite(inspectedInvite)}
                            className="px-2.5 py-1 rounded text-light-error text-label-sm"
                          >
                            Revogar
                          </SpatialButton>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </GlassPanel>
          )}
        </div>
      )}

      {/* Modal: Assign Profiles */}
      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={`Perfis de ${editingMember?.displayName || editingMember?.name || ""}`}
      >
        <form onSubmit={(e) => void handleAssignProfilesSubmit(e)} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto">
            {assignments.isLoading && <LoadingIndicator>Carregando vínculos de acesso…</LoadingIndicator>}
            {assignableProfiles.map((p) => {
              const checked = selectedProfileIds.includes(p.id);
              return (
                <label key={p.id} className="flex items-center gap-2 text-body-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setSelectedProfileIds((prev) =>
                        e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id),
                      )
                    }
                  />
                  <span>
                    {p.name} (<code className="text-[11px]">{p.id}</code>)
                  </span>
                </label>
              );
            })}
          </div>
          <SpatialButton variant="primary"
            type="submit"
            disabled={loading || !assignments.isSuccess || selectedProfileIds.length === 0}
            className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
          >
            Salvar Atribuição
          </SpatialButton>
        </form>
      </Modal>

      {/* Modal: Create Team Invitation */}
      <Modal
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title="Convidar Assessor para a Equipe"
      >
        <form onSubmit={(e) => void handleCreateTeamInvite(e)} className="flex flex-col gap-3">
          <input
            type="email"
            required
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="E-mail institucional do assessor"
            className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="E-mail institucional do assessor"
          />
          <div className="flex flex-col gap-1">
            <label className="text-label-sm text-light-outline">Validade (dias, máximo 7)</label>
            <input
              type="number"
              min={1}
              max={7}
              value={inviteDays}
              onChange={(e) => setInviteDays(Math.max(1, Math.min(7, Number(e.target.value) || 3)))}
              className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Validade (dias, máximo 7)"
            />
          </div>
          <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
            <span className="text-label-sm text-light-outline">Perfis delegáveis</span>
            {assignments.isLoading && <LoadingIndicator>Carregando vínculos de acesso…</LoadingIndicator>}
            {assignableProfiles.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-body-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={inviteProfileIds.includes(p.id)}
                  onChange={(e) =>
                    setInviteProfileIds((prev) =>
                      e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id),
                    )
                  }
                />
                <span>{p.name}</span>
              </label>
            ))}
          </div>
          <SpatialButton variant="primary"
            type="submit"
            disabled={loading || !assignments.isSuccess}
            className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
          >
            Emitir Convite de Equipe
          </SpatialButton>
        </form>
      </Modal>

      <Modal open={Boolean(profileToArchive)} onClose={() => !loading && setProfileToArchive(null)} title="Arquivar perfil">
        <div className="flex flex-col gap-4">
          <p className="text-body-sm text-light-on-surface dark:text-dark-on-surface">Arquivar <strong>{profileToArchive?.name}</strong>? O perfil deixará de estar disponível para atribuição.</p>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Remova os vínculos ativos e os convites pendentes antes de arquivar.</p>
          {errorMsg && <p role="alert" className="rounded bg-light-error-container dark:bg-dark-error-container p-3 text-body-sm text-light-on-error-container dark:text-dark-on-error-container">{errorMsg}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <SpatialButton variant="outline" type="button" disabled={loading} onClick={() => setProfileToArchive(null)} className="rounded border border-light-outline-variant px-4 py-2 text-label-sm">Cancelar</SpatialButton>
            <SpatialButton variant="destructive" type="button" disabled={loading} loading={loading} loadingText="Arquivando…" onClick={() => profileToArchive && void handleArchiveProfile(profileToArchive)} className="rounded bg-light-error px-4 py-2 text-white text-label-sm disabled:opacity-50">Arquivar perfil</SpatialButton>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(viewProfile)} onClose={() => setViewProfile(null)} title={`Permissões de ${viewProfile?.name || ""}`}>
        {catalog.isLoading ? <LoadingIndicator>Carregando catálogo de permissões…</LoadingIndicator> : <PermissionGroups items={(viewProfile?.permissionIds || []).map(id =>
          permCatalog.find(item => item.id === id) || { id, areaId: id.split(".")[0], label: id, delegable: false }
        )} />}
      </Modal>

      {/* Modal: Custom Profile */}
      <Modal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        title={editingProfile ? `Editar ${editingProfile.name}` : "Novo Perfil RBAC"}
      >
        <form onSubmit={(e) => void handleSaveCustomProfile(e)} className="flex flex-col gap-3">
          <input
            type="text"
            required
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            placeholder="Nome do perfil (ex.: Assessoria de Emendas)"
            className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Nome do perfil (ex.: Assessoria de Emendas)"
          />
          {permCatalog.some(item => item.delegable) && (
            <SpatialToggleButton
              type="button"
              disabled={loading}
              pressed={permCatalog.filter(item => item.delegable).every(item => profilePermIds.includes(item.id))}
              onPressedChange={(pressed) => {
                const available = permCatalog.filter(item => item.delegable).map(item => item.id);
                setProfilePermIds(prev => pressed
                  ? [...new Set([...prev, ...available])]
                  : prev.filter(id => !available.includes(id)));
              }}
              variant="outline"
              size="sm"
              className="self-start"
            >
              {permCatalog.filter(item => item.delegable).every(item => profilePermIds.includes(item.id))
                ? "Desmarcar todas as permissões"
                : "Selecionar todas as permissões"}
            </SpatialToggleButton>
          )}
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">As ações sem delegação aparecem desabilitadas. O plano e a autoridade do gestor determinam quais podem ser selecionadas.</p>
          <div className="h-[min(28rem,50dvh)] overflow-y-auto flex flex-col gap-1.5 rounded-md border border-light-outline-variant p-2.5 dark:border-dark-outline-variant">
            {catalog.isLoading ? <LoadingIndicator>Carregando catálogo de permissões…</LoadingIndicator> : catalog.isError ? <div role="alert" className="text-body-sm text-light-error dark:text-dark-error">Não foi possível consultar o catálogo de permissões. <SpatialButton variant="ghost" type="button" onClick={() => void catalog.refetch()} className="underline">Tentar novamente</SpatialButton></div> : <PermissionGroups items={permCatalog} selected={profilePermIds}
              onChange={(id, checked) => setProfilePermIds(prev => checked ? [...prev, id] : prev.filter(value => value !== id))} />}
          </div>
          <SpatialButton variant="primary"
            type="submit"
            disabled={loading || (canReadProfiles && !catalog.isSuccess)}
            className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
          >
            {editingProfile ? "Salvar Alterações" : "Criar Perfil"}
          </SpatialButton>
        </form>
      </Modal>
    </div>
  );
}

export function MeuPerfilView() {
  const {
    user,
    darkMode,
    setDarkMode,
    accessContext,
    hasDestination,
    hasPermission,
    sendVerification,
    reloadCurrentUser,
    showToast,
    markSessionRevoked,
  } = useMandato();

  const canReadSelf = hasDestination("office.self") && hasPermission("gabinete.perfil.self.read");
  const client = useQueryClient();
  const selfQuery = useInitialRead({ ...selfProfileOptions(), enabled: Boolean(user && canReadSelf) });
  const initial = canReadSelf ? selfQuery.data : undefined;
  const loading = selfQuery.isFetching;
  const canUpdateSelf = hasPermission("gabinete.perfil.self.update");
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState(initial?.displayName ?? "");
  const [theme, setTheme] = useState<"light" | "dark" | "system">(initial?.preferences.theme ?? "system");
  const [density, setDensity] = useState<"comfortable" | "compact">(initial?.preferences.density ?? "comfortable");
  const [reduceMotion, setReduceMotion] = useState(initial?.preferences.reduceMotion ?? false);
  const [revision, setRevision] = useState<number>(initial?.revision ?? 0);
  const [provenance, setProvenance] = useState<string>(initial?.provenance ?? "PROFILE_RECORD");
  const [updatedAt, setUpdatedAt] = useState<string | null>(initial?.updatedAt ?? null);
  const [pendingOpId, setPendingOpId] = useState<string | null>(null);

  useEffect(() => {
    if (selfQuery.error) {
      const error = selfQuery.error instanceof BackendCallableError ? selfQuery.error : new BackendCallableError("unknown", "Erro ao carregar perfil próprio.");
      setErrorMsg(mapReasonToPtBr(error.reason, error.message));
      if (accessDenied(error)) markSessionRevoked();
      return;
    }
    const res = selfQuery.data;
    if (!res || !canReadSelf) return;
    setDisplayName(res.displayName);
    setTheme(res.preferences.theme);
    setDensity(res.preferences.density);
    setReduceMotion(res.preferences.reduceMotion);
    setRevision(res.revision);
    setUpdatedAt(res.updatedAt);
    setProvenance(res.provenance);
    setErrorMsg(null);
  }, [selfQuery.data, selfQuery.error, canReadSelf, markSessionRevoked]);

  async function loadSelf() {
    await client.invalidateQueries({ queryKey: selfProfileOptions().queryKey, refetchType: "none" });
    await selfQuery.refetch();
  }

  async function handleSaveSelf(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) {
      setErrorMsg("Informe um nome de exibição válido.");
      return;
    }
    const operationId = generateOperationId();
    setSaving(true);
    setErrorMsg(null);
    setPendingOpId(null);
    try {
      const res = await callCallable<
        Record<string, unknown>,
        { revision: number; status: string }
      >("mandatoSelf", {
        version: 1,
        action: "update",
        operationId,
        expectedRevision: revision,
        displayName: displayName.trim(),
        preferences: { theme, density, reduceMotion },
      });
      setRevision(res.revision);
      if (theme === "dark") setDarkMode(true);
      if (theme === "light") setDarkMode(false);
      showToast("Preferências e nome de exibição salvos.", "success");
      await loadSelf();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao atualizar perfil.");
      if (n.isUncertain) setPendingOpId(operationId);
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Conta & Preferências"
        title="Meu Perfil"
        description="Gerencie seu nome de exibição e preferências visuais no gabinete sem alterar cargos nem permissões."
      />

      <GlassPanel className="p-gutter-lg flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-md">E-mail da conta</h2>
            <p className="text-body-sm text-light-on-surface-variant">{user?.email || "E-mail indisponível"}</p>
          </div>
          <Badge tone={user?.emailVerified ? "secondary" : "tertiary"}>
            {user?.emailVerified ? "Confirmado" : "Confirmação pendente"}
          </Badge>
        </div>
        {!user?.emailVerified && (
          <div className="flex flex-wrap gap-2">
            <SpatialButton variant="primary" type="button" disabled={verificationBusy} onClick={async () => {
              setVerificationBusy(true); setVerificationError(null);
              try { await sendVerification(); showToast("Solicitação de confirmação registrada. Confira sua caixa de entrada.", "info"); }
              catch (error) { setVerificationError(mapFirebaseAuthErrorToPtBr(error)); }
              finally { setVerificationBusy(false); }
            }} className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm disabled:opacity-50">
              Enviar confirmação
            </SpatialButton>
            <SpatialButton variant="outline" type="button" disabled={verificationBusy} onClick={async () => {
              setVerificationBusy(true); setVerificationError(null);
              try {
                const refreshed = await reloadCurrentUser();
                showToast(refreshed?.emailVerified ? "E-mail confirmado." : "A confirmação ainda está pendente.", refreshed?.emailVerified ? "success" : "info");
              } catch (error) { setVerificationError(mapFirebaseAuthErrorToPtBr(error)); }
              finally { setVerificationBusy(false); }
            }} className="px-4 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-label-sm disabled:opacity-50">
              Já confirmei · Atualizar
            </SpatialButton>
          </div>
        )}
        {verificationError && <p role="alert" className="text-body-sm text-light-error">{verificationError}</p>}
      </GlassPanel>

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded bg-light-error-container text-light-on-error-container text-body-sm flex items-center justify-between gap-2"
        >
          <span>{errorMsg}</span>
          {pendingOpId && (
            <SpatialButton variant="outline"
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  const res = await callCallable<Record<string, unknown>, { status: string }>(
                    "mandatoSelf",
                    { version: 1, action: "inspectOperation", operationId: pendingOpId },
                  );
                  showToast(
                    res.status === "completed"
                      ? "Atualização confirmada pelo servidor."
                      : "Nenhuma gravação anterior encontrada; tente salvar novamente.",
                    "info",
                  );
                  setPendingOpId(null);
                  await loadSelf();
                } catch (err) {
                  const n =
                    err instanceof BackendCallableError
                      ? err
                      : new BackendCallableError("unknown", "Não foi possível verificar recibo.");
                  setErrorMsg(mapReasonToPtBr(n.reason, n.message));
                } finally {
                  setSaving(false);
                }
              }}
              className="px-3 py-1 rounded bg-light-surface text-label-sm"
            >
              Verificar recibo
            </SpatialButton>
          )}
        </div>
      )}

      {canReadSelf && !accessDenied(selfQuery.error) ? <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">
        <CursorCard className="lg:col-span-4 p-gutter-lg flex flex-col items-center text-center gap-3">
          <AvatarInitials name={displayName || user?.email || "Membro"} size="xl" tone="primary" />
          <h2 className="font-headline text-headline-md">{displayName || "—"}</h2>
          <p className="text-body-sm text-light-on-surface-variant">{user?.email}</p>
          <Badge tone="secondary">
            Gabinete: {accessContext?.workspace?.tenantId ?? "—"} · rev. {revision}
          </Badge>
          <span className="text-[11px] text-light-outline">
            Origem: {provenance === "SELF_DECLARED_DISPLAY" ? "Editado por você" : "Cadastro do gabinete"}
            {updatedAt ? ` · Atualizado em ${new Date(updatedAt).toLocaleString("pt-BR")}` : ""}
          </span>
        </CursorCard>

        <GlassPanel className="lg:col-span-8 p-gutter-lg flex flex-col gap-4">
          <form onSubmit={(e) => void handleSaveSelf(e)} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-label-sm text-light-outline">Nome de Exibição *</label>
              <input aria-label="Nome de Exibição *"
                type="text"
                required
                maxLength={200}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={loading}
                className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-label-sm text-light-outline">Tema</label>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as "light" | "dark" | "system")}
                  className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm" aria-label="Tema"
                >
                  <option value="system">Seguir sistema</option>
                  <option value="light">Claro (Glacial Slate)</option>
                  <option value="dark">Escuro (Deep Space)</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-label-sm text-light-outline">Densidade</label>
                <select
                  value={density}
                  onChange={(e) => setDensity(e.target.value as "comfortable" | "compact")}
                  className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm" aria-label="Densidade"
                >
                  <option value="comfortable">Confortável</option>
                  <option value="compact">Compacta</option>
                </select>
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 cursor-pointer">
              <div>
                <p className="font-medium text-body-sm">Reduzir Animações</p>
                <p className="text-[12px] text-light-outline">
                  Diminui transições visuais no navegador para maior conforto.
                </p>
              </div>
              <input
                type="checkbox"
                checked={reduceMotion}
                onChange={(e) => setReduceMotion(e.target.checked)}
                className="w-4 h-4 accent-light-primary"
              />
            </label>

            <div className="flex items-center justify-between pt-2">
              <SpatialButton variant="outline"
                type="button"
                onClick={() => setDarkMode(!darkMode)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-surface atomic-border text-label-sm"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>Prévia imediata</span>
              </SpatialButton>
              <SpatialButton variant="primary"
                type="submit"
                disabled={saving || loading || !canUpdateSelf}
                className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn disabled:opacity-50"
              >
                {saving ? "Salvando..." : "Salvar Alterações"}
              </SpatialButton>
            </div>
          </form>
        </GlassPanel>
      </div> : <p className="text-body-sm text-light-on-surface-variant">As preferências de perfil não estão incluídas neste plano. A confirmação do e-mail permanece disponível acima.</p>}
    </div>
  );
}

export function AiMandatoCoachView() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([
    {
      role: "assistant",
      text: "Bem-vinda ao AI Mandato Coach. Utilize a geração estruturada (mandatoCoach) ou envie um briefing guiado.",
    },
  ]);

  async function askCoach(promptText: string) {
    if (!promptText.trim() || loading) return;
    setMessages((prev) => [...prev, { role: "user", text: promptText }]);
    setInput("");
    setLoading(true);
    try {
      const res = await callCallable<
        Record<string, unknown>,
        {
          mode?: string;
          summary?: string;
          sections?: Array<{ title: string; body: string }>;
          citations?: Array<{ label?: string; source?: string }>;
        }
      >("mandatoCoach", {
        version: 1,
        action: "generate",
        years: [new Date().getUTCFullYear()],
        focus: promptText.trim(),
        operationId: generateOperationId(),
      });
      const textParts = [
        res.summary || "",
        ...(res.sections || []).map((s) => `${s.title}:\n${s.body}`),
      ]
        .filter(Boolean)
        .join("\n\n");
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: textParts || `Briefing concluído (modo: ${res.mode ?? "padrão"}).`,
        },
      ]);
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha no AI Mandato Coach.");
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: mapReasonToPtBr(n.reason, n.message) },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Copiloto Estratégico"
        title="AI Mandato Coach"
        description="Geração de briefings guiados via assistente estratégico."
      />
      <GlassPanel className="p-gutter-lg flex flex-col gap-4">
        <div className="flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-1">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`p-3.5 rounded-md text-body-sm whitespace-pre-wrap ${
                m.role === "user"
                  ? "ml-auto max-w-xl prime-gradient text-light-on-primary"
                  : "mr-auto max-w-2xl bg-light-surface-variant/70 dark:bg-dark-surface-variant/70 atomic-border"
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askCoach(input);
          }}
          className="flex gap-2 pt-2 border-t border-light-outline-variant"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Descreva o foco do briefing..."
            className="flex-1 px-3 py-2.5 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-body-sm" aria-label="Descreva o foco do briefing..."
          />
          <SpatialButton variant="primary"
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{loading ? "Gerando..." : "Gerar Briefing"}</span>
          </SpatialButton>
        </form>
      </GlassPanel>
    </div>
  );
}

export function AppShellC02View() {
  const { scenario, setScenario, accessContext, navigationContext, refreshSessionContext } =
    useMandato();

  const scenarios: { id: ShellScenario; label: string; desc: string }[] = [
    {
      id: "real",
      label: "Contexto Real (Servidor)",
      desc: "Aplica estritamente os destinos e permissões efetivas retornados pelo servidor.",
    },
    {
      id: "carregando",
      label: "Resolução Inicial",
      desc: "Simula estado de espera enquanto o servidor resolve o vínculo de acesso.",
    },
    {
      id: "revogado",
      label: "Acesso Revogado",
      desc: "Simula sessão revogada com remoção imediata dos dados privados.",
    },
    {
      id: "expirada",
      label: "Sessão Expirada",
      desc: "Simula bloqueio de sessão expirada com botão de reentrada.",
    },
    {
      id: "sem_paginas",
      label: "Sem Páginas",
      desc: "Simula usuário autenticado sem destinos liberados na projeção.",
    },
  ];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Shell & Projeção de Permissões"
        title="Diagnóstico do App Shell e Contexto Real"
        description="Compare o estado real do servidor com as restrições de segurança e permissões ativas."
        actions={
          <SpatialButton variant="primary"
            type="button"
            onClick={() => void refreshSessionContext()}
            className="px-3.5 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
          >
            Revalidar no Servidor
          </SpatialButton>
        }
      />

      <GlassPanel className="p-gutter-lg flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {scenarios.map((sc) => (
            <SpatialButton variant="primary"
              key={sc.id}
              type="button"
              onClick={() => setScenario(sc.id)}
              className={
                scenario === sc.id
                  ? "px-3 py-1.5 rounded-full prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                  : "px-3 py-1.5 rounded-full bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm"
              }
            >
              {sc.label}
            </SpatialButton>
          ))}
        </div>

        <p className="text-body-sm text-light-on-surface-variant">
          {scenarios.find((s) => s.id === scenario)?.desc}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-4 rounded bg-light-surface-variant/60 atomic-border">
            <span className="text-label-sm uppercase text-light-outline">
              Capacidades do Usuário
            </span>
            <p className="font-mono text-mono-sm mt-1">
              {accessContext?.capabilities.join(", ") || "nenhuma"}
            </p>
          </div>
          <div className="p-4 rounded bg-light-surface-variant/60 atomic-border">
            <span className="text-label-sm uppercase text-light-outline">
              Destinos Liberados ({navigationContext?.destinationIds.length ?? 0})
            </span>
            <p className="font-mono text-[11px] mt-1 break-all">
              {navigationContext?.destinationIds.join(", ") || "não aplicável / vazio"}
            </p>
          </div>
          <div className="p-4 rounded bg-light-surface-variant/60 atomic-border">
            <span className="text-label-sm uppercase text-light-outline">
              Revisão de Política / Membro
            </span>
            <p className="font-mono text-mono-sm mt-1">
              policyRevision: {navigationContext?.policyRevision ?? "—"} · memberRevision:{" "}
              {navigationContext?.memberRevision ?? "—"}
            </p>
          </div>
        </div>
      </GlassPanel>
    </div>
  );
}

export function LoginMandatoView() {
  const router = useRouter();
  const {
    firebaseConfigured,
    user,
    authReady,
    accessLoading,
    accessContext,
    navigationContext,
    accessError,
    darkMode,
    toggleDarkMode,
    signInWithGoogle,
    signInWithEmail,
    refreshSessionContext,
    ensureSessionContext,
    logOut,
    showToast,
  } = useMandato();

  // Preserve browser autofill and typing before hydration.
  const emailInput = React.useRef<HTMLInputElement>(null);
  const passwordInput = React.useRef<HTMLInputElement>(null);
  const [signingIn, setSigningIn] = useState(false);
  const canSignIn = authReady && !accessLoading && !user && firebaseConfigured && !signingIn;
  const [resuming, setResuming] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [enterAfterSignIn, setEnterAfterSignIn] = useState(false);
  const entryRoute = navigationContext?.destinationIds.includes("budget.dashboard") ? "/dashboard"
    : navigationContext?.destinationIds.includes("office.team") ? "/gestao-acessos"
    : "/meu-perfil";
  const destinationAfterSignIn = () => {
    const destination = new URLSearchParams(window.location.search).get("destino");
    const grant = destination === "cadastro-lideranca" ? "politica.liderancas.write" : "politica.liderancas.read";
    return (destination === "diretorio-liderancas" || destination === "cadastro-lideranca") &&
      navigationContext?.destinationIds.includes("political.leaders") &&
      navigationContext.effectivePermissionIds.includes(grant)
      ? `/${destination}` : entryRoute;
  };

  useEffect(() => {
    if (!enterAfterSignIn || !navigationContext ||
        accessContext?.workspace?.tenantId !== navigationContext.tenantId) return;
    setEnterAfterSignIn(false);
    router.push(destinationAfterSignIn());
  }, [enterAfterSignIn, navigationContext, accessContext, entryRoute, router]);

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!canSignIn) return;
    setErrorMsg("");
    setSigningIn(true);
    try {
      const signed = await signInWithEmail(emailInput.current!.value, passwordInput.current!.value);
      if (signed) {
        const ctx = await ensureSessionContext();
        if (ctx?.platformAdmin && ctx.capabilities.includes("platform.enter")) {
          router.push("/superadmin-console");
        } else if (ctx?.capabilities.includes("workspace.enter")) {
          if (ctx.workspace?.authorizationMode === "c02-v2") setEnterAfterSignIn(true);
          else router.push("/dashboard");
        }
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthErrorToPtBr(err));
    } finally {
      setSigningIn(false);
    }
  }

  async function handleGoogleLogin() {
    if (!canSignIn) return;
    setErrorMsg("");
    setSigningIn(true);
    try {
      const signed = await signInWithGoogle();
      if (signed) {
        const ctx = await ensureSessionContext();
        if (ctx?.platformAdmin && ctx.capabilities.includes("platform.enter")) {
          router.push("/superadmin-console");
        } else if (ctx?.capabilities.includes("workspace.enter")) {
          if (ctx.workspace?.authorizationMode === "c02-v2") setEnterAfterSignIn(true);
          else router.push("/dashboard");
        }
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthErrorToPtBr(err));
    } finally {
      setSigningIn(false);
    }
  }

  async function handleResumeActivation() {
    setResuming(true);
    setErrorMsg("");
    try {
      const res = await callCallable<
        { version: 1; action: "resume"; operationId: string },
        { tenantStatus: string; resourceId: string }
      >("mandatoDeploymentActivation", {
        version: 1,
        action: "resume",
        operationId: generateOperationId(),
      });
      showToast(`Gabinete ${res.resourceId} retomado (${res.tenantStatus === "active" ? "ativo" : "em configuração inicial"}).`, "success");
      await refreshSessionContext();
      if (res.tenantStatus === "active") {
        router.push("/dashboard");
      } else {
        router.push("/ativar-mandato");
      }
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao retomar ativação.");
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setResuming(false);
    }
  }

  return (
    <div className="min-h-screen p-4 sm:p-8 flex items-center justify-center">
      <div className="w-full frosted-screen-container !min-h-0 p-gutter-xl flex flex-col gap-6" style={{ maxInlineSize: 720 }}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded prime-gradient text-light-on-primary flex items-center justify-center shadow-soft-btn">
              <Landmark className="w-5 h-5" />
            </span>
            <div>
              <h1 className="font-headline text-headline-md leading-none">
                Gerenciador de Campanha e Mandato
              </h1>
              <span className="text-label-sm text-light-outline">
                Entrada Institucional
              </span>
            </div>
          </div>
          <SpatialButton variant="outline"
            type="button"
            onClick={toggleDarkMode}
            aria-label={darkMode ? "Ativar modo claro" : "Alternar modo escuro"}
            className="w-9 h-9 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant flex items-center justify-center"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </SpatialButton>
        </div>

        {!firebaseConfigured && (
          <div className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-body-sm">
            Configuração de autenticação do ambiente pendente. Verifique as variáveis de conexão do projeto.
          </div>
        )}

        {user && (!authReady || accessLoading) ? (
          <LoadingIndicator>Verificando seu vínculo e acesso ao gabinete…</LoadingIndicator>
        ) : user ? (
          <div className="flex flex-col gap-4">
            <div className="p-4 rounded-md bg-light-secondary-container/30 atomic-border flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AvatarInitials
                  name={user.displayName || user.email || "Usuário"}
                  size="md"
                  tone="primary"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-body-sm truncate">
                    {user.displayName || "Conta Autenticada"}
                  </p>
                  <p className="text-[12px] text-light-outline truncate">{user.email}</p>
                </div>
              </div>
              <Badge tone={user.emailVerified ? "secondary" : "tertiary"}>
                {user.emailVerified ? "E-mail verificado" : "E-mail com confirmação pendente"}
              </Badge>
            </div>

            {accessContext?.workspace && accessContext.capabilities.includes("workspace.enter") && !accessError ? (
              <div className="p-4 rounded-md bg-light-surface-variant/50 atomic-border flex flex-col gap-3">
                <span className="text-label-sm uppercase text-light-primary">
                  Acesso Autorizado
                </span>
                <p className="text-body-sm">
                  Gabinete: <strong className="font-mono">{accessContext.workspace.tenantId}</strong>{" "}
                  · modo: {accessContext.workspace.authorizationMode === "c02-v2" ? "Mandato" : accessContext.workspace.systemMode}
                </p>
                <SpatialButton variant="primary"
                  type="button"
                  onClick={() => router.push(destinationAfterSignIn())}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                >
                  <span>Entrar no Gabinete</span>
                  <ArrowRight className="w-4 h-4" />
                </SpatialButton>
              </div>
            ) : accessContext?.platformAdmin && accessContext.capabilities.includes("platform.enter") && !accessError ? (
              <div className="p-4 rounded-md bg-light-primary-container/30 atomic-border flex flex-col gap-3">
                <div className="flex items-center gap-2 text-light-primary dark:text-dark-primary">
                  <Shield className="w-4 h-4 shrink-0" />
                  <span className="font-semibold text-body-sm">
                    Acesso de Plataforma Autorizado (Superadmin)
                  </span>
                </div>
                <p className="text-body-sm text-light-on-surface-variant">
                  Sua conta possui autorização administrativa global, sem gabinete operacional vinculado.
                </p>
                <Link
                  href="/superadmin-console"
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                >
                  <Shield className="w-4 h-4" />
                  <span>Abrir Console Superadmin</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ) : (
              <div className="p-4 rounded-md bg-light-tertiary-container/40 atomic-border flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="font-semibold text-body-sm">
                    {accessError?.isUncertain
                      ? "Verificação de acesso temporariamente indisponível"
                      : accessError?.reason === "PROFILE_UNAVAILABLE"
                        ? "Conta sem vínculo ativo com gabinete"
                        : accessError?.reason === "PROFILE_UNSUPPORTED"
                          ? "Acesso não liberado para esta conta"
                        : accessError?.reason === "TENANT_UNAVAILABLE"
                          ? "Ativação do Gabinete em Configuração Inicial"
                          : accessError?.reason === "TENANT_UNBOUND"
                            ? "Conta sem vínculo de gabinete"
                            : "Vínculo de gabinete pendente"}
                  </span>
                </div>
                <p className="text-body-sm text-light-on-surface-variant">
                  {accessError?.reason === "PROFILE_UNAVAILABLE"
                    ? "A conta foi autenticada, mas ainda não possui acesso ativo a um gabinete. Se você criou a senha pelo convite, abra novamente o link completo e conclua a etapa “Aceitar Convite e Ativar Gabinete” com esta mesma conta. Se já aceitou, solicite ao Superadmin a conferência do vínculo. A confirmação do e-mail pode ser feita depois."
                    : accessError?.message ||
                      "Use o convite recebido para ativar seu mandato ou retome uma ativação já aceita."}
                </p>
                {accessError?.source && <details className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <summary className="cursor-pointer">Detalhes para suporte</summary>
                  <p className="mt-2">Consulta: {accessError.source === "navigation" ? "permissões de navegação (mandatoTeam)" : "acesso da conta (getMandatoAccess)"}. Código: <span className="font-mono">{accessError.code}</span>.{accessError.reason && <> Motivo: <span className="font-mono">{accessError.reason}</span>.</>}</p>
                </details>}
                <div className="flex flex-wrap gap-2">
                  <SpatialButton variant="outline"
                    type="button"
                    onClick={() => void refreshSessionContext()}
                    className="px-3.5 py-2 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                  >
                    Tentar novamente
                  </SpatialButton>
                  {(accessError?.reason === "TENANT_UNAVAILABLE" || accessError?.reason === "TENANT_UNBOUND") && (
                      <Link
                        href="/ativar-mandato"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
                      >
                        <span>Ir para Ativação</span>
                      </Link>
                    )}
                  {accessError?.reason === "TENANT_UNAVAILABLE" && (
                    <SpatialButton variant="outline"
                      type="button"
                      disabled={resuming}
                      onClick={() => void handleResumeActivation()}
                      className="px-3.5 py-2 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                    >
                      {resuming ? "Retomando..." : "Retomar Ativação"}
                    </SpatialButton>
                  )}
                </div>
              </div>
            )}

            {accessContext?.platformAdmin &&
              accessContext.capabilities.includes("platform.enter") &&
              accessContext?.workspace && (
                <Link
                  href="/superadmin-console"
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded bg-light-error-container/75 text-light-on-error-container text-label-sm"
                >
                  <Shield className="w-4 h-4" />
                  <span>Abrir Console Superadmin</span>
                </Link>
              )}

            {errorMsg && (
              <div role="alert" className="p-3 rounded bg-light-error-container text-light-on-error-container text-body-sm">
                {errorMsg}
              </div>
            )}

            <SpatialButton variant="outline"
              type="button"
              onClick={() => void logOut()}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded bg-light-surface-variant text-label-sm"
            >
              <LogOut className="w-4 h-4" />
              <span>Encerrar Sessão</span>
            </SpatialButton>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {errorMsg && (
              <div role="alert" className="p-3 rounded bg-light-error-container text-light-on-error-container text-body-sm">
                {errorMsg}
              </div>
            )}

            <SpatialButton variant="outline"
              type="button"
              disabled={!canSignIn}
              onClick={() => void handleGoogleLogin()}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-label-lg shadow-soft-btn disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              <span>Entrar com Google</span>
            </SpatialButton>

            <div className="flex items-center gap-2 text-label-sm text-light-outline">
              <span className="h-px flex-1 bg-light-outline-variant" />
              <span>ou entre com e-mail e senha</span>
              <span className="h-px flex-1 bg-light-outline-variant" />
            </div>

            <form onSubmit={(e) => void handleEmailLogin(e)} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-label-sm text-light-outline">E-mail institucional</label>
                <input
                  type="email"
                  required
                  aria-label="E-mail institucional" ref={emailInput}
                  autoComplete="username"
                  placeholder="nome@gabinete.leg.br"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-label-sm text-light-outline">Senha</label>
                <input
                  type="password"
                  required
                  aria-label="Senha" ref={passwordInput}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                />
              </div>
              <SpatialButton variant="primary"
                type="submit"
                disabled={signingIn || !firebaseConfigured}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded prime-gradient text-light-on-primary text-label-lg shadow-soft-btn disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                <span>{signingIn ? "Entrando..." : "Entrar com E-mail e Senha"}</span>
              </SpatialButton>
            </form>
          </div>
        )}

        <div className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-end gap-2 text-label-sm">
          <Link href="/gestao-acessos" className="text-light-outline hover:underline">
            Convite de equipe →
          </Link>
        </div>
      </div>
    </div>
  );
}

interface OnboardingStateDto {
  tenantId: string;
  status: "onboarding" | "active" | string;
  revision: number;
  step: string;
  data: {
    identity: { source: string; id: string; name: string; uf: string } | null;
    baseYear: number | null;
    sourceMode: "public" | "authenticated" | "both" | null;
  };
  requirements: Array<{ code: string; status: "ready" | "pending" }>;
}

const ONBOARDING_REQUIREMENT_LABELS: Record<string, string> = {
  official_identity: "Identidade parlamentar oficial",
  exercise: "Exercício base do mandato",
  integration_preferences: "Modo de integração inicial",
  initial_manager: "Administrador inicial vinculado",
};

export function OnboardingMandatoView() {
  const router = useRouter();
  const {
    firebaseConfigured,
    user,
    authReady,
    accessContext,
    signInWithEmail,
    signInWithGoogle,
    registerWithEmail,
    refreshSessionContext,
    logOut,
    showToast,
  } = useMandato();

  // Hash fragment parameters: #convite=<token>&email=<recipient>
  const [inviteToken, setInviteToken] = useState("");
  const [inviteEmailHint, setInviteEmailHint] = useState("");
  const [inviteCheckedOnMount, setInviteCheckedOnMount] = useState(false);
  const [inspectState, setInspectState] = useState<"idle" | "checking" | "available" | "unavailable" | "error">("idle");
  const [inviteChannel, setInviteChannel] = useState<"deployment" | "legacy">("deployment");
  const [inspectedRecipient, setInspectedRecipient] = useState<string | null>(null);

  // Auth branch for accepting deployment invitation (Google or email/password; optional first-access password setup)
  const [creatingPassword, setCreatingPassword] = useState(true);
  const [authEmail, setAuthEmail] = useState("");
  const [authFirstName, setAuthFirstName] = useState("");
  const [authLastName, setAuthLastName] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  // Accept / Onboarding runtime state
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingAcceptOpId, setPendingAcceptOpId] = useState<string | null>(null);
  const [acceptUncertain, setAcceptUncertain] = useState(false);
  const [acceptedResult, setAcceptedResult] = useState<{
    resourceId: string;
    revision: number;
    tenantStatus: string;
  } | null>(null);

  // Onboarding review state
  const [onboarding, setOnboarding] = useState<OnboardingStateDto | null>(null);
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [onboardingSaveOpId, setOnboardingSaveOpId] = useState<string | null>(null);
  const [onboardingCompleteOpId, setOnboardingCompleteOpId] = useState<string | null>(null);
  const [onboardingUncertain, setOnboardingUncertain] = useState(false);
  const [baseYear, setBaseYear] = useState<number>(2026);
  const [sourceMode, setSourceMode] = useState<"public" | "authenticated" | "both">("public");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const rawHash = window.location.hash.replace(/^#/, "");
    const hashParams = new URLSearchParams(rawHash);
    const searchParams = new URLSearchParams(window.location.search);
    const token = hashParams.get("convite") || searchParams.get("convite") || "";
    const recipient = hashParams.get("email") || "";
    if (token) setInviteToken(token);
    if (recipient) {
      setInviteEmailHint(recipient);
      setAuthEmail(recipient);
    }
    setInviteCheckedOnMount(true);
  }, []);

  const inspectDeploymentInvite = useCallback(async (token: string, recipientHint?: string) => {
    if (!token.trim()) return;
    setInspectState("checking");
    setInspectedRecipient(null);
    setErrorMsg(null);
    const payload = {
      version: 1,
      action: "inspect",
      token: token.trim(),
      ...(recipientHint?.trim() ? { recipient: recipientHint.trim().toLowerCase() } : {}),
    };
    try {
      const res = await callCallable<
        Record<string, unknown>,
        { version: 1; state: "available" | "unavailable"; recipient: string | null }
      >("mandatoDeploymentActivation", payload);
      if (res?.version === 1 && res.state === "available") {
        setInviteChannel("deployment");
        setInspectState("available");
        setInspectedRecipient(res.recipient ?? null);
        setAuthEmail(res.recipient ?? "");
        return;
      }

      if (res?.version !== 1 || res.state !== "unavailable") throw new Error("Resposta de convite incompatível.");

      // Legacy accepts the token only, without the C10 recipient field.
      const legacyRes = await callCallable<
        Record<string, unknown>,
        { kind?: "activation"; version?: 1; state: "available" | "unavailable"; recipient?: string | null }
      >("mandatoActivation", { version: 1, action: "inspect", token: token.trim() });
      const validLegacyResponse = legacyRes.kind === "activation" || legacyRes.version === 1;
      if (validLegacyResponse && legacyRes.state === "available") {
        setInviteChannel("legacy");
        setInspectState("available");
        setInspectedRecipient(legacyRes.recipient ?? null);
        if (legacyRes.recipient) {
          setAuthEmail((prev) => prev || legacyRes.recipient!);
        }
        return;
      }
      if (!validLegacyResponse || legacyRes.state !== "unavailable") throw new Error("Resposta de convite incompatível.");

      setInspectState("unavailable");
      setInspectedRecipient(null);
    } catch (err) {
      setInspectState("error");
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Não foi possível consultar o convite. Tente validar novamente.");
      setErrorMsg(n.code === "unauthenticated"
        ? "Não foi possível consultar o convite com a sessão atual. Atualize a página ou troque a conta e tente novamente."
        : mapReasonToPtBr(n.reason, n.message));
    }
  }, []);

  useEffect(() => {
    if (inviteToken) {
      void inspectDeploymentInvite(inviteToken, inviteEmailHint);
    }
  }, [inspectDeploymentInvite, inviteEmailHint, inviteToken]);

  const loadOnboardingStatus = useCallback(async () => {
    if (!user) return;
    setOnboardingLoading(true);
    try {
      const res = await callCallable<
        { version: 1; action: "get" },
        OnboardingStateDto
      >("mandatoOnboarding", { version: 1, action: "get" });
      setOnboarding(res);
      setOnboardingUncertain(false);
      if (res.data.baseYear) setBaseYear(res.data.baseYear);
      if (res.data.sourceMode) setSourceMode(res.data.sourceMode);
    } catch {
      // May not have an onboarding binding yet before accepting invite
    } finally {
      setOnboardingLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void loadOnboardingStatus();
    } else {
      setOnboarding(null);
    }
  }, [acceptedResult, accessContext?.workspace, loadOnboardingStatus, user]);

  useEffect(() => {
    setChangingPassword(false);
    setNewPassword("");
    setConfirmNewPassword("");
  }, [user?.uid]);

  async function handleSetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!user || busy) return;
    if (newPassword.length < 6 || newPassword !== confirmNewPassword) {
      setErrorMsg("Informe uma senha com pelo menos 6 caracteres e confirme-a corretamente.");
      return;
    }
    const currentUser = getFirebaseServices().auth?.currentUser;
    if (!currentUser || currentUser.uid !== user.uid) {
      setErrorMsg("A sessão mudou. Entre novamente na sua conta antes de definir a senha.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await updatePassword(currentUser, newPassword);
      setChangingPassword(false);
      setNewPassword("");
      setConfirmNewPassword("");
      showToast("Senha definida para a conta conectada.", "success");
    } catch (err) {
      setErrorMsg((err as { code?: string })?.code === "auth/requires-recent-login"
        ? "Por segurança, entre novamente na sua conta antes de definir a senha."
        : mapFirebaseAuthErrorToPtBr(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateNewAccount(e: React.FormEvent) {
    e.preventDefault();
    if (inspectState !== "available") {
      setErrorMsg("Valide o convite antes de criar a senha.");
      return;
    }
    if (!authEmail.trim() || authPassword.length < 6) {
      setErrorMsg("Informe um e-mail válido e senha com no mínimo 6 caracteres.");
      return;
    }
    const displayName = requiredAccountName(authFirstName, authLastName);
    if (!displayName) {
      setErrorMsg("Informe nome e sobrenome para criar a conta.");
      return;
    }
    if (authPassword !== authConfirmPassword) {
      setErrorMsg("A confirmação da senha não confere.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await registerWithEmail(authEmail.trim(), authPassword, { sendVerification: false, displayName });
      showToast("Senha criada. Agora aceite o convite para entrar no gabinete.", "success");
    } catch (err) {
      if ((err as {code?:string})?.code === 'auth/email-already-in-use') {
        setCreatingPassword(false);setAuthPassword('');setAuthConfirmPassword('');
      }
      setErrorMsg(mapFirebaseAuthErrorToPtBr(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleExistingEmailSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await signInWithEmail(authEmail.trim(), authPassword);
      showToast("Autenticação concluída.", "success");
    } catch (err) {
      setErrorMsg(mapFirebaseAuthErrorToPtBr(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleOnboardingSignIn() {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthErrorToPtBr(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleAcceptDeploymentInvitation() {
    if (!inviteToken.trim()) {
      setErrorMsg("Link de convite ausente ou inválido.");
      return;
    }
    const operationId = pendingAcceptOpId || generateOperationId();
    setPendingAcceptOpId(operationId);
    setBusy(true);
    setErrorMsg(null);
    setAcceptUncertain(false);
    try {
      const callableName =
        inviteChannel === "legacy" ? "mandatoActivation" : "mandatoDeploymentActivation";
      const res = await callCallable<
        { version: 1; action: "accept"; token: string; operationId: string },
        { resourceId: string; revision: number; tenantStatus: string; status: string }
      >(callableName, {
        version: 1,
        action: "accept",
        token: inviteToken.trim(),
        operationId,
      });
      setPendingAcceptOpId(null);
      setAcceptedResult({
        resourceId: res.resourceId,
        revision: res.revision,
        tenantStatus: res.tenantStatus,
      });
      await refreshSessionContext();
      await loadOnboardingStatus();
      if (res.tenantStatus === "active") router.replace("/dashboard");
      showToast(
        res.tenantStatus === "active"
          ? `Gabinete ${res.resourceId} ativado com sucesso!`
          : `Convite aceito! Conclua a configuração inicial do gabinete ${res.resourceId}.`,
        "success",
      );
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao aceitar convite de implantação.");
      if (n.isUncertain) {
        setAcceptUncertain(true);
      } else {
        setPendingAcceptOpId(null);
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setBusy(false);
    }
  }

  async function handleResumeDeploymentActivation() {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await callCallable<
        Record<string, unknown>,
        { tenantStatus?: string; resourceId?: string }
      >("mandatoDeploymentActivation", {
        version: 1,
        action: "resume",
        operationId: generateOperationId(),
      });
      setAcceptUncertain(false);
      setPendingAcceptOpId(null);
      await refreshSessionContext();
      await loadOnboardingStatus();
      if (res.tenantStatus) {
        setAcceptedResult({
          resourceId: res.resourceId || "",
          revision: 1,
          tenantStatus: res.tenantStatus,
        });
      }
      showToast("Estado de ativação atualizado.", "success");
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Não foi possível retomar a ativação.");
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveOnboardingStep(stepName: "exercise" | "integration") {
    if (!onboarding) return;
    const operationId = onboardingSaveOpId || generateOperationId();
    setOnboardingSaveOpId(operationId);
    setBusy(true);
    setErrorMsg(null);
    setOnboardingUncertain(false);
    try {
      await callCallable("mandatoOnboarding", {
        version: 1,
        action: "save",
        operationId,
        expectedRevision: onboarding.revision,
        step: stepName,
        data: stepName === "exercise" ? { baseYear } : { sourceMode },
      });
      setOnboardingSaveOpId(null);
      showToast("Configuração salva no servidor.", "success");
      await loadOnboardingStatus();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao salvar configuração inicial.");
      if (n.isUncertain) {
        setOnboardingUncertain(true);
      } else {
        setOnboardingSaveOpId(null);
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteOnboarding() {
    if (!onboarding) return;
    const operationId = onboardingCompleteOpId || generateOperationId();
    setOnboardingCompleteOpId(operationId);
    setBusy(true);
    setErrorMsg(null);
    setOnboardingUncertain(false);
    try {
      await callCallable("mandatoOnboarding", {
        version: 1,
        action: "complete",
        operationId,
        expectedRevision: onboarding.revision,
      });
      setOnboardingCompleteOpId(null);
      await refreshSessionContext();
      await loadOnboardingStatus();
      showToast("Configuração inicial concluída e gabinete ativo!", "success");
      router.push("/dashboard");
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Não foi possível ativar o gabinete.");
      if (n.isUncertain) {
        setOnboardingUncertain(true);
      } else {
        setOnboardingCompleteOpId(null);
      }
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setBusy(false);
    }
  }

  const showInviteStep = Boolean(inviteToken) || (!onboarding && !accessContext?.workspace && !acceptedResult);
  const allOnboardingReady =
    Boolean(onboarding?.requirements?.length) &&
    onboarding!.requirements.every((r) => r.status === "ready");
  const currentTenantStatus = onboarding?.status ?? acceptedResult?.tenantStatus ?? null;

  return (
    <div className="min-h-screen p-4 sm:p-8 flex items-center justify-center">
      <div className="w-full max-w-2xl frosted-screen-container !min-h-0 p-gutter-xl flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone="primary">Ativação do Gabinete</Badge>
          <div className="flex items-center gap-3 text-label-sm">
            <Link href="/entrar" className="text-light-outline hover:underline">
              Ir para Login
            </Link>
            {accessContext?.workspace && (
              <Link href="/dashboard" className="text-light-primary hover:underline">
                Abrir Gabinete
              </Link>
            )}
          </div>
        </div>

        <div>
          <h1 className="font-headline text-headline-lg">
            Ativar Implantação do Gabinete
          </h1>
          <p className="text-body-sm text-light-on-surface-variant mt-1">
            O convite é validado automaticamente ao abrir o link. Entre com sua conta Google ou e-mail institucional autorizado para concluir a ativação.
          </p>
        </div>

        {!firebaseConfigured && (
          <div className="p-3 rounded bg-light-error-container text-light-on-error-container text-body-sm">
            Configuração de autenticação do ambiente pendente antes de executar a ativação real.
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded bg-light-error-container text-light-on-error-container text-body-sm flex flex-wrap items-center justify-between gap-2"
          >
            <span>{errorMsg}</span>
            <div className="flex flex-wrap gap-2">
              {acceptUncertain && inviteChannel === "deployment" && (
                <SpatialButton variant="outline"
                  type="button"
                  disabled={busy}
                  onClick={() => void handleResumeDeploymentActivation()}
                  className="px-3 py-1 rounded bg-light-surface text-label-sm disabled:opacity-50"
                >
                  Tentar retomar ativação
                </SpatialButton>
              )}
              {onboardingUncertain && (
                <SpatialButton variant="outline"
                  type="button"
                  disabled={busy || onboardingLoading}
                  onClick={() => void loadOnboardingStatus()}
                  className="px-3 py-1 rounded bg-light-surface text-label-sm disabled:opacity-50"
                >
                  Consultar estado atual
                </SpatialButton>
              )}
            </div>
          </div>
        )}

        {/* Step 1: Automatic Invite Status (hidden when resuming active/onboarding workspace without URL token) */}
        {showInviteStep && (
          <GlassPanel className="p-gutter-md flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-headline text-title-md">1. Convite de Ativação</span>
              <Badge
                tone={
                  inspectState === "available"
                    ? "secondary"
                    : inspectState === "unavailable" || (inviteCheckedOnMount && !inviteToken)
                      ? "error"
                      : "neutral"
                }
              >
                {inspectState === "available"
                  ? "Convite válido"
                  : inspectState === "error"
                    ? "Validação não concluída"
                  : inspectState === "unavailable"
                    ? "Indisponível / Expirado"
                    : !inviteCheckedOnMount || inspectState === "checking"
                      ? "Validando automaticamente..."
                      : "Link incompleto"}
              </Badge>
            </div>
            {!inviteCheckedOnMount || inspectState === "checking" ? (
              <LoadingIndicator>Validando convite recebido…</LoadingIndicator>
            ) : !inviteToken ? (
              <p className="text-body-sm text-light-error">
                Link de convite ausente ou incompleto. Abra o link completo enviado pelo administrador da plataforma.
              </p>
            ) : inspectState === "available" ? (
              <p className="text-body-sm text-light-on-surface-variant">
                Convite validado automaticamente
                {inspectedRecipient ? (
                  <>
                    {" "}
                    para <strong>{inspectedRecipient}</strong>.
                  </>
                ) : (
                  "."
                )}
              </p>
            ) : inspectState === "unavailable" ? (
              <p className="text-body-sm text-light-error">
                Este convite não está mais disponível, expirou ou já foi utilizado. Solicite a reemissão ao administrador da plataforma.
              </p>
            ) : (
              <div className="flex flex-col items-start gap-2 text-body-sm">
                <p>A consulta do convite falhou. Tente validar novamente após conferir o acesso ao serviço.</p>
                <SpatialButton variant="primary"
                  type="button"
                  onClick={() => void inspectDeploymentInvite(inviteToken, inviteEmailHint)}
                  className="px-3 py-2 rounded bg-light-primary-container text-light-on-primary-container"
                >
                  Validar convite novamente
                </SpatialButton>
              </div>
            )}
          </GlassPanel>
        )}

        {/* Step 2: Account Authentication (Google or Email/Password — no 'Já tenho conta') */}
        {!authReady ? (
          <div className="p-6 text-center text-body-sm text-light-outline">
            Verificando sessão Auth...
          </div>
        ) : !user ? (
          <GlassPanel className="p-gutter-lg flex flex-col gap-4">
            <h2 className="font-headline text-title-md">
              2. Identificação do Administrador
            </h2>

            <SpatialButton variant="outline"
              type="button"
              disabled={busy || !firebaseConfigured}
              onClick={() => void handleGoogleOnboardingSignIn()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant text-label-lg shadow-soft-btn disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              <span>Entrar com Google</span>
            </SpatialButton>

            <div className="flex items-center gap-2 text-label-sm text-light-outline">
              <span className="h-px flex-1 bg-light-outline-variant" />
              <span>ou crie uma senha</span>
              <span className="h-px flex-1 bg-light-outline-variant" />
            </div>

            {creatingPassword ? (
              <form onSubmit={(e) => void handleCreateNewAccount(e)} className="flex flex-col gap-3">
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  readOnly={inviteChannel === "deployment" && Boolean(inspectedRecipient)}
                  placeholder="E-mail autorizado no convite"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="E-mail autorizado no convite"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input type="text" required value={authFirstName} onChange={(e) => setAuthFirstName(e.target.value)} placeholder="Nome" autoComplete="given-name" className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" />
                  <input type="text" required value={authLastName} onChange={(e) => setAuthLastName(e.target.value)} placeholder="Sobrenome" autoComplete="family-name" className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Criar senha (mín. 6 caracteres)"
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Criar senha (mín. 6 caracteres)"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authConfirmPassword}
                    onChange={(e) => setAuthConfirmPassword(e.target.value)}
                    placeholder="Confirmar senha"
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Confirmar senha"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SpatialButton variant="primary"
                    type="submit"
                    disabled={busy || inspectState !== "available" || Boolean(inspectedRecipient && authEmail.toLowerCase() !== inspectedRecipient.toLowerCase())}
                    className="px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                  >
                    {busy ? "Criando conta..." : "Criar senha e continuar"}
                  </SpatialButton>
                  <SpatialButton variant="ghost"
                    type="button"
                    onClick={() => {
                      setCreatingPassword(false);
                      setErrorMsg(null);
                    }}
                    className="text-label-sm text-light-outline hover:underline"
                  >
                    Já tenho senha
                  </SpatialButton>
                </div>
              </form>
            ) : (
              <form onSubmit={(e) => void handleExistingEmailSignIn(e)} className="flex flex-col gap-3">
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  readOnly={inviteChannel === "deployment" && Boolean(inspectedRecipient)}
                  placeholder="E-mail institucional"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="E-mail institucional"
                />
                <input
                  type="password"
                  required
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Senha"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Senha"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SpatialButton variant="primary"
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                  >
                    {busy ? "Entrando..." : "Entrar com E-mail e Senha"}
                  </SpatialButton>
                  <SpatialButton variant="ghost"
                    type="button"
                    onClick={() => {
                      setCreatingPassword(true);
                      setErrorMsg(null);
                    }}
                    className="text-label-sm text-light-primary hover:underline"
                  >
                    Primeiro acesso? Criar senha
                  </SpatialButton>
                </div>
              </form>
            )}
          </GlassPanel>
        ) : (
          <GlassPanel className="p-gutter-lg flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-light-secondary" />
                <div>
                  <span className="font-semibold text-body-sm block">{user.email}</span>
                  <span className="text-[11px] text-light-outline">Conta conectada</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 text-label-sm">
                <SpatialButton variant="ghost" type="button" disabled={busy} onClick={async () => { await logOut(); await handleGoogleOnboardingSignIn(); }} className="text-light-primary hover:underline disabled:opacity-50">
                  Entrar com Google
                </SpatialButton>
                <SpatialButton variant="ghost" type="button" onClick={() => void logOut()} className="text-light-error hover:underline">
                  Trocar conta
                </SpatialButton>
              </div>
            </div>

            {inspectState === "available" && inspectedRecipient?.toLowerCase() === user.email?.toLowerCase() && (
              <div className="p-4 rounded bg-light-surface-variant/40 atomic-border flex flex-col gap-3 text-body-sm">
                <p>Se desejar entrar também com e-mail e senha, defina uma senha para esta conta.</p>
                {changingPassword ? (
                  <form onSubmit={(e) => void handleSetPassword(e)} className="flex flex-col gap-3">
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      aria-label="Nova senha"
                      placeholder="Nova senha (mín. 6 caracteres)"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      aria-label="Confirmar nova senha"
                      placeholder="Confirmar nova senha"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                    />
                    <div className="flex flex-wrap gap-2">
                      <SpatialButton variant="primary" type="submit" disabled={busy} className="px-3.5 py-2 rounded prime-gradient text-light-on-primary text-label-sm disabled:opacity-50">
                        {busy ? "Salvando senha..." : "Salvar nova senha"}
                      </SpatialButton>
                      <SpatialButton variant="outline" type="button" disabled={busy} onClick={() => { setChangingPassword(false); setNewPassword(""); setConfirmNewPassword(""); }} className="px-3.5 py-2 rounded bg-light-surface border border-light-outline-variant text-label-sm">
                        Cancelar
                      </SpatialButton>
                    </div>
                  </form>
                ) : (
                  <SpatialButton variant="outline" type="button" onClick={() => setChangingPassword(true)} className="self-start px-3.5 py-2 rounded bg-light-surface border border-light-outline-variant text-label-sm">
                    Definir nova senha
                  </SpatialButton>
                )}
              </div>
            )}

            {!acceptedResult && !accessContext?.workspace && !onboarding && inviteToken ? (
              <div className="flex flex-col gap-3">
                {inspectedRecipient &&
                  user.email &&
                  inspectedRecipient.toLowerCase() !== user.email.toLowerCase() && (
                    <div className="p-3 rounded bg-light-error-container text-light-on-error-container text-body-sm">
                      A conta conectada (<strong>{user.email}</strong>) difere do destinatário autorizado no convite (
                      <strong>{inspectedRecipient}</strong>). Troque para a conta correta antes de aceitar.
                    </div>
                  )}
                <SpatialButton variant="primary"
                  type="button"
                  disabled={busy || inspectState !== "available" || !inspectedRecipient || inspectedRecipient.toLowerCase() !== user.email?.toLowerCase()}
                  onClick={() => void handleAcceptDeploymentInvitation()}
                  className="px-5 py-3 rounded prime-gradient text-light-on-primary text-label-lg shadow-soft-btn disabled:opacity-50"
                >
                  {busy
                    ? "Vinculando administrador..."
                    : pendingAcceptOpId
                      ? "Tentar novamente aceitação"
                      : "3. Aceitar Convite e Ativar Gabinete"}
                </SpatialButton>
              </div>
            ) : null}

            {onboardingLoading && !onboarding && (
              <LoadingIndicator>Carregando progresso da ativação…</LoadingIndicator>
            )}

            {/* Post-accept / Onboarding Progress */}
            {(acceptedResult || onboarding) && (
              <div className="pt-3 border-t border-light-outline-variant flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-headline text-title-md">
                    Gabinete: {onboarding?.tenantId ?? acceptedResult?.resourceId}
                  </h2>
                  <Badge
                    tone={currentTenantStatus === "active" ? "secondary" : "tertiary"}
                  >
                    {currentTenantStatus === "active"
                      ? "Ativo"
                      : currentTenantStatus === "onboarding"
                        ? "Configuração inicial"
                        : currentTenantStatus || "Em processamento"}
                  </Badge>
                </div>

                {onboarding?.data.identity && (
                  <div className="p-3 rounded bg-light-surface-variant/50 atomic-border text-body-sm flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-label-sm uppercase text-light-outline block">
                        Identidade Oficial Vinculada
                      </span>
                      <strong>
                        {onboarding.data.identity.name} ({onboarding.data.identity.uf})
                      </strong>
                    </div>
                    <Badge tone="neutral">
                      {onboarding.data.identity.source.toUpperCase()} · #{onboarding.data.identity.id}
                    </Badge>
                  </div>
                )}

                {onboarding && onboarding.requirements.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {onboarding.requirements.map((req) => (
                      <div
                        key={req.code}
                        className="px-3 py-2 rounded bg-light-surface-variant/30 atomic-border flex items-center justify-between gap-2 text-[12px]"
                      >
                        <span>{ONBOARDING_REQUIREMENT_LABELS[req.code] || req.code}</span>
                        <Badge tone={req.status === "ready" ? "secondary" : "tertiary"}>
                          {req.status === "ready" ? "Pronto" : "Pendente"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}

                {onboarding && onboarding.status === "onboarding" && (
                  <div className="flex flex-col gap-3 p-3.5 rounded bg-light-surface-variant/40 atomic-border">
                    <p className="text-body-sm">
                      Confirme o exercício base e o modo inicial das integrações oficiais para liberar o acesso completo ao gabinete:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex gap-2">
                        <input
                          type="number"
                          min={2000}
                          max={2100}
                          value={baseYear}
                          onChange={(e) => setBaseYear(Number(e.target.value) || 2026)}
                          className="w-28 px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                        />
                        <SpatialButton variant="outline"
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveOnboardingStep("exercise")}
                          className="px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant text-label-sm disabled:opacity-50"
                        >
                          Salvar Exercício
                        </SpatialButton>
                      </div>
                      <div className="flex gap-2">
                        <select
                          value={sourceMode}
                          onChange={(e) =>
                            setSourceMode(e.target.value as "public" | "authenticated" | "both")
                          }
                          className="flex-1 px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                        >
                          <option value="public">Público</option>
                          <option value="authenticated">Autenticado (SIOP)</option>
                          <option value="both">Ambos (Público e Autenticado)</option>
                        </select>
                        <SpatialButton variant="outline"
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveOnboardingStep("integration")}
                          className="px-3 py-1.5 rounded bg-light-surface border border-light-outline-variant text-label-sm disabled:opacity-50"
                        >
                          Salvar Fonte
                        </SpatialButton>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <SpatialButton variant="primary"
                        type="button"
                        disabled={busy || !allOnboardingReady}
                        onClick={() => void handleCompleteOnboarding()}
                        className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm disabled:opacity-50"
                      >
                        {busy
                          ? "Concluindo..."
                          : onboardingCompleteOpId
                            ? "Tentar concluir novamente"
                            : "Concluir Ativação do Mandato"}
                      </SpatialButton>
                      {!allOnboardingReady && (
                        <span className="text-[12px] text-light-outline">
                          Salve os requisitos pendentes acima para habilitar a conclusão.
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {currentTenantStatus === "active" && (
                  <div className="flex flex-wrap gap-2">
                    <SpatialButton variant="primary"
                      type="button"
                      onClick={() => router.push("/dashboard")}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Abrir Dashboard Executivo</span>
                    </SpatialButton>
                    <Link
                      href="/gestao-acessos"
                      className="px-4 py-2.5 rounded bg-light-surface border border-light-outline-variant text-label-sm"
                    >
                      Gerir Equipe
                    </Link>
                  </div>
                )}
              </div>
            )}
          </GlassPanel>
        )}
      </div>
    </div>
  );
}

const SuperadminConsolePanel = dynamic(
  () => import("./SuperadminConsolePanel").then(module => module.SuperadminConsolePanel),
  { loading: () => <LoadingIndicator fullScreen>Carregando console…</LoadingIndicator> },
);

export function SuperadminConsoleView({ initialTab }: { initialTab?: string }) {
  return <SuperadminConsolePanel initialTab={initialTab} />;
}
