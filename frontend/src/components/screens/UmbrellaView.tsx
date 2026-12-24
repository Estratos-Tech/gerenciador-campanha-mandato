"use client";
import { SpatialButton } from "@/design-system";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { callCallable, generateOperationId } from "@/lib/backend/callables";
import { useMandato } from "@/components/MandatoProvider";
import { requiredAccountName } from "@/lib/account-name";
import { Badge, GlassPanel, Modal, type BadgeTone } from "@/components/ui/SpatialPrimitives";
import {
  Mail,
  Search,
  UserPlus,
  ArrowLeftRight,
  Landmark,
  Lock,
  ShieldCheck,
  Sun,
  Moon,
} from "lucide-react";
import { GestaoAcessosView } from "./CabinetAndSystemViews";

type Payer = "head" | "member";
type Member = {
  tenantId: string;
  name: string;
  uf: string | null;
  status: "active" | "pending" | "suspended" | "detached";
  revision: number;
  agreementRevision: number;
  newDeployment: boolean;
  planName: string | null;
  monthlyAmountCents: number | null;
  payer: Payer;
  nextPayer?: Payer;
  invitationExpiresAt?: string | null;
};
type Plan = { id: string; revision: number; name: string; monthlyAmountCents: number };
type Candidate = {
  tenantId?: string;
  name: string;
  source: string;
  officialId: string;
  uf: string;
};
type Invoice = {
  id: string;
  tenantId: string;
  competence: string;
  dueCents: number;
  paidCents: number;
  balanceCents: number;
  payerTenantId: string;
  state: string;
  dueOn?: string;
};
type Context = {
  tenantId: string;
  contextToken: string;
  expiresAt: string;
  permissionIds: string[];
};
const money = (value: number | null) =>
  value === null
    ? "—"
    : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value / 100);
const label = (payer: Payer) => (payer === "head" ? "Gabinete administrador" : "Gabinete membro");
const status = {
  active: "Ativo",
  pending: "Pendente",
  suspended: "Suspenso",
  detached: "Desvinculado",
};
const call = <T,>(action: string, data: Record<string, unknown> = {}) =>
  callCallable<Record<string, unknown>, T>("mandatoUmbrella", { version: 1, action, ...data });
const btn =
  "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-label-sm shadow-soft-btn disabled:opacity-60";
const primary =
  "inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary shadow-soft-btn text-label-sm disabled:opacity-60";
const sheetAction =
  "px-2.5 py-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm disabled:opacity-60";
const dangerAction =
  "px-2.5 py-1 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-label-sm disabled:opacity-60";
const memberTone: Record<Member["status"], BadgeTone> = {
  active: "secondary",
  pending: "tertiary",
  suspended: "tertiary",
  detached: "neutral",
};
const invoiceStatus: Record<string, { label: string; tone: BadgeTone }> = {
  paid: { label: "Paga", tone: "secondary" },
  pending: { label: "Pendente", tone: "tertiary" },
  partial: { label: "Parcial", tone: "tertiary" },
  overdue: { label: "Vencida", tone: "error" },
};
function expiredInvitation(member: Member) {
  return (
    member.status === "pending" &&
    !!member.invitationExpiresAt &&
    Date.parse(member.invitationExpiresAt) <= Date.now()
  );
}
function FilterChip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <SpatialButton variant="primary"
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`px-3 py-1 rounded-full text-label-sm whitespace-nowrap ${active ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container" : "bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"}`}
    >
      {children}
    </SpatialButton>
  );
}
function Kpi({
  title,
  value,
  children,
}: {
  title: string;
  value: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <GlassPanel className="p-gutter-md min-w-0 flex flex-col justify-between gap-2">
      <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
        {title}
      </span>
      <div className="flex flex-wrap items-baseline justify-between gap-1.5">
        <span className="font-headline text-headline-lg tabular-nums">{value}</span>
        {children}
      </div>
    </GlassPanel>
  );
}
const field =
  "w-full px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface";
function inviteLink(token: string, kind: "new" | "existing") {
  return `${window.location.origin}/ativar-guarda-chuva#${new URLSearchParams({ convite: token, tipo: kind })}`;
}

export function UmbrellaView() {
  const router = useRouter();
  const { snapshotTimestamp } = useMandato();
  const tabParam = useSearchParams().get("aba");
  const tab =
    tabParam === "convites" ? "Convites" : tabParam === "cobrancas" ? "Cobranças" : "Gabinetes";
  function setTab(value: "Gabinetes" | "Convites" | "Cobranças") {
    router.push(
      `/guarda-chuva?aba=${value === "Convites" ? "convites" : value === "Cobranças" ? "cobrancas" : "gabinetes"}`,
    );
  }
  const [members, setMembers] = useState<Member[]>([]),
    [plans, setPlans] = useState<Plan[]>([]),
    [invoices, setInvoices] = useState<Invoice[]>([]);
  const [head, setHead] = useState(""),
    [query, setQuery] = useState(""),
    [ufFilter, setUfFilter] = useState(""),
    [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all"),
    [inviteFilter, setInviteFilter] = useState<"all" | "pending" | "accepted" | "expired">("all"),
    [loading, setLoading] = useState(true),
    [readFailed, setReadFailed] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"invite" | "payer" | "detach" | "reissue" | null>(null),
    [selected, setSelected] = useState<Member | null>(null),
    [payer, setPayer] = useState<Payer>("member"),
    [reason, setReason] = useState("");
  const [kind, setKind] = useState<"existing" | "new">("existing"),
    [source, setSource] = useState("camara"),
    [candidateQuery, setCandidateQuery] = useState(""),
    [candidates, setCandidates] = useState<Candidate[]>([]),
    [candidate, setCandidate] = useState<Candidate | null>(null),
    [planId, setPlanId] = useState(""),
    [recipient, setRecipient] = useState(""),
    [cpf, setCpf] = useState(""),
    [parliamentarianEmail, setParliamentarianEmail] = useState(""),
    [baseYear, setBaseYear] = useState(2026),
    [link, setLink] = useState("");
  const mutationReceipt = useRef<{ key: string; operationId: string } | null>(null);
  const [context, setContext] = useState<Context | null>(null);
  const contextTokenRef = useRef<string | null>(null);
  const readVersion = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      readVersion.current++;
      const token = contextTokenRef.current;
      contextTokenRef.current = null;
      if (token) void call("exitMember", { contextToken: token }).catch(() => {});
    };
  }, []);
  const teamContext = useMemo(
    () =>
      context ? { token: context.contextToken, permissionIds: context.permissionIds } : undefined,
    [context],
  );
  const load = useCallback(async () => {
    const version = ++readVersion.current;
    setLoading(true);
    setError("");
    try {
      const [a, b, c] = await Promise.all([
        call<{ headTenantId: string; items: Member[] }>("listMembers"),
        call<{ items: Plan[] }>("listPlans"),
        call<{ items: Invoice[] }>("listBilling"),
      ]);
      if (version !== readVersion.current) return;
      setReadFailed(false);
      setHead(a.headTenantId);
      setMembers(a.items);
      setPlans(b.items);
      setInvoices(c.items);
    } catch (e) {
      if (version !== readVersion.current) return;
      const token = contextTokenRef.current;
      contextTokenRef.current = null;
      setContext(null);
      if (token) void call("exitMember", { contextToken: token }).catch(() => {});
      setReadFailed(true);
      setMembers([]);
      setPlans([]);
      setInvoices([]);
      setError(e instanceof Error ? e.message : "Não foi possível consultar o guarda-chuva.");
    } finally {
      if (version === readVersion.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, snapshotTimestamp]);
  useEffect(() => {
    if (!context) return;
    const timer = setTimeout(
      () => {
        contextTokenRef.current = null;
        setContext(null);
        setError("O contexto delegado expirou.");
      },
      Math.max(0, Date.parse(context.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [context]);
  const mutate = async (action: string, data: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      const key = JSON.stringify([action, data]);
      const operationId =
        mutationReceipt.current?.key === key
          ? mutationReceipt.current.operationId
          : generateOperationId();
      mutationReceipt.current = { key, operationId };
      const result = await call<{ invitationToken?: string; token?: string }>(action, {
        operationId,
        ...data,
      });
      mutationReceipt.current = null;
      const token = result.invitationToken ?? result.token;
      if (token) setLink(inviteLink(token, kind));
      else setMode(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operação indisponível.");
    } finally {
      setBusy(false);
    }
  };
  function open(value: typeof mode, member?: Member) {
    setMode(value);
    setSelected(member ?? null);
    setPayer(member?.nextPayer ?? member?.payer ?? "member");
    setLink("");
    setReason("");
    setRecipient("");
    setCandidate(null);
    setCandidates([]);
    setKind(member?.newDeployment ? "new" : "existing");
  }
  async function searchCandidates() {
    setBusy(true);
    setError("");
    try {
      const result = await call<{ items: Candidate[] }>(
        kind === "existing" ? "listCandidates" : "listOfficialCandidates",
        { source, query: candidateQuery },
      );
      setCandidates(result.items);
      setCandidate(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pesquisa indisponível.");
    } finally {
      setBusy(false);
    }
  }
  async function enter(member: Member) {
    setBusy(true);
    setError("");
    let grant: Context | undefined;
    try {
      grant = await call<Context>("enterMember", { memberTenantId: member.tenantId });
      if (!mounted.current) {
        await call("exitMember", { contextToken: grant.contextToken });
        return;
      }
      contextTokenRef.current = grant.contextToken;
      setContext(grant);
    } catch (e) {
      if (grant) await call("exitMember", { contextToken: grant.contextToken }).catch(() => {});
      setError(e instanceof Error ? e.message : "Contexto indisponível.");
    } finally {
      setBusy(false);
    }
  }
  async function leave() {
    const token = contextTokenRef.current;
    contextTokenRef.current = null;
    setContext(null);
    if (token)
      try {
        await call("exitMember", { contextToken: token });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Não foi possível confirmar a revogação.");
      }
  }
  const activeMembers = members.filter((member) => member.status === "active");
  const pendingMembers = members.filter(
    (member) => member.status === "pending" && !expiredInvitation(member),
  );
  const expiredMembers = members.filter(expiredInvitation);
  const suspendedMembers = members.filter((member) => member.status === "suspended");
  const centralMembers = members.filter(
    (member) => member.status !== "pending" && member.payer === "head",
  );
  const centralInvoices = invoices.filter((invoice) => invoice.payerTenantId === head);
  const total = centralInvoices.reduce((sum, invoice) => sum + invoice.balanceCents, 0);
  const monthly = centralMembers.some((member) => member.monthlyAmountCents === null)
    ? null
    : centralMembers.reduce((sum, member) => sum + (member.monthlyAmountCents ?? 0), 0);
  const ufOptions = [
    ...new Set(members.flatMap((member) => (member.uf ? [member.uf.toUpperCase()] : []))),
  ].sort();
  const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
  const matchesQuery = (member: Member) =>
    `${member.name} ${member.planName ?? ""} ${member.uf ?? ""}`
      .toLocaleLowerCase("pt-BR")
      .includes(normalizedQuery);
  const visible = members.filter(
    (member) =>
      matchesQuery(member) &&
      (!ufFilter || member.uf?.toUpperCase() === ufFilter) &&
      (statusFilter === "all" || member.status === statusFilter),
  );
  const acceptedMembers = members.filter(
    (member) => member.status === "active" || member.status === "suspended",
  );
  const invitationRows =
    inviteFilter === "pending"
      ? pendingMembers
      : inviteFilter === "accepted"
        ? acceptedMembers
        : inviteFilter === "expired"
          ? expiredMembers
          : [...pendingMembers, ...acceptedMembers, ...expiredMembers];
  const visibleInvoices = invoices;
  const nextPayerMembers = members.filter(
    (member) =>
      (member.status === "active" || member.status === "suspended") &&
      (member.nextPayer ?? member.payer) === "head",
  );
  const billingCompetence = invoices[0]?.competence;
  function memberActions(member: Member) {
    return (
      <div className="flex flex-wrap justify-start lg:justify-end gap-1.5 lg:flex-nowrap">
        {member.status === "active" && (
          <>
            <SpatialButton variant="primary"
              className="px-3 py-1 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn disabled:opacity-60 grow w-full lg:w-auto lg:grow-0"
              disabled={busy}
              onClick={() => void enter(member)}
            >
              Administrar<span className="lg:hidden"> gabinete</span>
            </SpatialButton>
            <SpatialButton variant="outline" className={sheetAction} disabled={busy} onClick={() => open("payer", member)}>
              Pagador
            </SpatialButton>
          </>
        )}
        {member.status === "pending" && (
          <SpatialButton variant="outline" className={sheetAction} disabled={busy} onClick={() => open("reissue", member)}>
            Reemitir convite
          </SpatialButton>
        )}
        {member.status === "suspended" && (
          <SpatialButton variant="outline"
            className={sheetAction}
            disabled={busy}
            onClick={() =>
              void mutate("resumeMember", {
                memberTenantId: member.tenantId,
                expectedRevision: member.revision,
              })
            }
          >
            Retomar
          </SpatialButton>
        )}
        {member.status !== "detached" && (
          <SpatialButton variant="destructive" className={dangerAction} disabled={busy} onClick={() => open("detach", member)}>
            {member.status === "pending" ? "Revogar" : "Desvincular"}
          </SpatialButton>
        )}
      </div>
    );
  }
  function submit() {
    if (mode === "invite" && candidate) {
      if (kind === "existing" && candidate.tenantId)
        void mutate("inviteExisting", { memberTenantId: candidate.tenantId, payer });
      else {
        const plan = plans.find((p) => p.id === planId);
        if (plan)
          void mutate("inviteNew", {
            identity: {
              source: candidate.source,
              id: candidate.officialId,
              cpf,
              email: parliamentarianEmail,
            },
            planId: plan.id,
            planRevision: plan.revision,
            baseYear,
            recipient,
            payer,
          });
      }
    } else if (selected) {
      const base = { memberTenantId: selected.tenantId, expectedRevision: selected.revision };
      if (mode === "payer") void mutate("changePayer", { ...base, payer });
      if (mode === "detach")
        void mutate(selected.status === "pending" ? "revokeInvitation" : "detachMember", {
          ...base,
          ...(selected.status === "pending" ? {} : { reason }),
        });
      if (mode === "reissue")
        void mutate("reissueInvitation", {
          ...base,
          ...(selected.newDeployment
            ? { kind: "new", expectedAgreementRevision: selected.agreementRevision, recipient }
            : {}),
        });
    }
  }
  return (
    <div className="min-w-0 flex flex-col gap-gutter-md px-0 lg:p-gutter-lg">
      {context ? (
        <GlassPanel className="p-gutter-md">
          <header className="flex flex-wrap justify-between items-center gap-2 p-3 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container">
            <strong>
              Administrando{" "}
              {members.find((m) => m.tenantId === context.tenantId)?.name ?? context.tenantId}
            </strong>
            <SpatialButton variant="outline" className={btn} onClick={() => void leave()}>
              Voltar ao meu gabinete
            </SpatialButton>
          </header>
          <p className="text-body-sm my-3">
            Contexto delegado de equipe e perfis. As demais operações aguardam adaptação do
            contexto.
          </p>
          <GestaoAcessosView key={context.contextToken} umbrellaContext={teamContext} />
        </GlassPanel>
      ) : (
        <>
          <header className="flex items-center lg:flex-wrap lg:items-end justify-between gap-2 lg:gap-gutter-md">
            <div className="flex flex-col gap-1 max-w-2xl">
              <p className="text-label-sm uppercase font-semibold text-light-primary dark:text-dark-primary">
                <span className="lg:hidden">Guarda-Chuva C12</span>
                <span className="hidden lg:inline">
                  Guarda-Chuva Parlamentar •{" "}
                  {tab === "Gabinetes"
                    ? "Gabinete administrador"
                    : tab === "Convites"
                      ? "Fluxo de Vinculação"
                      : "Faturamento Consolidado"}
                </span>
              </p>
              <h1 className="font-headline text-headline-lg">
                {tab === "Gabinetes" ? (
                  <>
                    <span className="lg:hidden">Gabinetes</span>
                    <span className="hidden lg:inline">Gabinetes Vinculados</span>
                  </>
                ) : tab === "Convites" ? (
                  "Convites e Estados"
                ) : (
                  "Cobranças e Competências"
                )}
              </h1>
              <p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant hidden sm:block">
                {tab === "Gabinetes"
                  ? "Administre gabinetes membros conforme o plano de cada mandato após aceite explícito. Dados, equipe e faturamento permanecem isolados por gabinete."
                  : tab === "Convites"
                    ? "Acompanhe convites enviados a gabinetes existentes ou novos (preço de tabela). O vínculo administrativo só é liberado após aceite explícito."
                    : "Acompanhe faturas centralizadas no Gabinete administrador e alterações de responsável pagador. Toda mudança de cobrança entra em vigor na próxima competência."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {tab === "Gabinetes" && (
                <div className="hidden lg:block">
                  <SpatialButton variant="outline" className={btn} onClick={() => setTab("Convites")}>
                    <Mail size={16} />
                    Gerenciar Convites ({loading || readFailed ? "—" : pendingMembers.length})
                  </SpatialButton>
                </div>
              )}
              {tab !== "Cobranças" && (
                <SpatialButton variant="primary"
                  className={`${primary} umbrella-invite-button`}
                  onClick={() => open("invite")}
                  disabled={busy || loading || readFailed}
                >
                  <UserPlus size={16} />
                  <span className="hidden lg:inline">
                    {tab === "Convites" ? "Novo Convite" : "Convidar gabinete"}
                  </span>
                  <span className="lg:hidden">Convidar</span>
                </SpatialButton>
              )}
              {tab === "Cobranças" && (
                <SpatialButton variant="primary"
                  className={primary}
                  disabled={loading || readFailed || !activeMembers.length}
                  onClick={() => open("payer")}
                >
                  <ArrowLeftRight size={16} />
                  Alterar Responsável Pagador
                </SpatialButton>
              )}
            </div>
          </header>
          {error && (
            <GlassPanel className="p-gutter-md flex flex-wrap items-center justify-between gap-3">
              <p role="alert">{error}</p>
              <SpatialButton variant="outline" className={btn} onClick={() => void load()}>
                Atualizar
              </SpatialButton>
            </GlassPanel>
          )}
          {loading || readFailed ? (
            <GlassPanel className="p-gutter-md">
              <p role="status">
                {loading
                  ? "Consultando gabinetes…"
                  : "Não foi possível carregar os dados do Guarda-Chuva."}
              </p>
            </GlassPanel>
          ) : (
            <>
              {tab === "Gabinetes" && (
                <>
                  <section
                    aria-label="Indicadores do Guarda-Chuva"
                    className="hidden sm:grid grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch"
                  >
                    <Kpi title="Gabinetes Ativos" value={activeMembers.length}>
                      <Badge tone="secondary">Aceite ativo</Badge>
                    </Kpi>
                    <Kpi title="Convites Pendentes" value={pendingMembers.length}>
                      <Badge tone="tertiary">Aguardando aceite</Badge>
                    </Kpi>
                    <Kpi title="Total Centralizado / Mês" value={money(monthly)}>
                      <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {centralMembers.length} gabinetes com pagamento centralizado
                      </span>
                    </Kpi>
                    <Kpi title="Saldo em Aberto" value={money(total)} />
                  </section>
                  <section
                    aria-label="Indicadores do Guarda-Chuva"
                    className="grid grid-cols-2 gap-2 sm:hidden"
                  >
                    <GlassPanel className="p-3 min-w-0">
                      <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Ativos / Pend.
                      </span>
                      <p className="font-headline text-headline-md tabular-nums mt-0.5">
                        {activeMembers.length} ativos • {pendingMembers.length} pend.
                      </p>
                    </GlassPanel>
                    <GlassPanel className="p-3 min-w-0">
                      <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Centralizado
                      </span>
                      <p className="font-headline text-headline-md tabular-nums mt-0.5">
                        {money(monthly)}/mês
                      </p>
                    </GlassPanel>
                  </section>
                </>
              )}
              <nav
                className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden"
                aria-label="Guarda-Chuva"
              >
                <FilterChip active={tab === "Gabinetes"} onClick={() => setTab("Gabinetes")}>
                  Gabinetes ({members.length})
                </FilterChip>
                <FilterChip active={tab === "Convites"} onClick={() => setTab("Convites")}>
                  Convites ({pendingMembers.length})
                </FilterChip>
                <FilterChip active={tab === "Cobranças"} onClick={() => setTab("Cobranças")}>
                  Cobranças
                </FilterChip>
              </nav>
              {tab === "Gabinetes" && (
                <>
                  <GlassPanel className="p-gutter-md flex flex-wrap items-center justify-between gap-3">
                    <div
                      className="flex flex-wrap items-center gap-2"
                      aria-label="Filtros de gabinetes"
                    >
                      <FilterChip
                        active={statusFilter === "all"}
                        onClick={() => setStatusFilter("all")}
                      >
                        Todos ({members.length})
                      </FilterChip>
                      <FilterChip
                        active={statusFilter === "active"}
                        onClick={() => setStatusFilter("active")}
                      >
                        Ativos ({activeMembers.length})
                      </FilterChip>
                      <FilterChip
                        active={statusFilter === "suspended"}
                        onClick={() => setStatusFilter("suspended")}
                      >
                        Suspensos ({suspendedMembers.length})
                      </FilterChip>
                      <select
                        aria-label="Filtrar por UF"
                        className="px-2.5 py-1 rounded bg-light-background dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-label-sm"
                        value={ufFilter}
                        onChange={(event) => setUfFilter(event.target.value)}
                      >
                        <option value="">Todas UFs</option>
                        {ufOptions.map((uf) => (
                          <option key={uf}>{uf}</option>
                        ))}
                      </select>
                    </div>
                    <label className="relative flex-1 min-w-0 sm:min-w-[240px] sm:max-w-xs">
                      <Search
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      />
                      <input
                        aria-label="Buscar parlamentar"
                        type="search"
                        placeholder="Buscar parlamentar ou plano..."
                        className="w-full pl-9 pr-3 py-1.5 rounded bg-light-background dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                    </label>
                  </GlassPanel>
                  <section
                    aria-label="Lista de gabinetes vinculados"
                    className="umbrella-member-list"
                  >
                    <table className="block lg:table w-full text-left border-collapse text-body-sm">
                      <thead className="hidden lg:table-header-group">
                        <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {[
                            "Parlamentar / Gabinete",
                            "UF",
                            "Situação",
                            "Plano",
                            "Mensalidade",
                            "Responsável Pagamento",
                            "Ações",
                          ].map((value) => (
                            <th key={value} className="py-3 px-3 text-left last:text-right">
                              {value}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="flex flex-col gap-2.5 lg:table-row-group lg:divide-y lg:divide-light-outline-variant/60 lg:dark:divide-dark-outline-variant/60">
                        {visible.map((member) => (
                          <tr
                            key={member.tenantId}
                            className="umbrella-member-row grid grid-cols-2 gap-2 rounded-lg bg-light-surface/90 dark:bg-dark-surface/90 p-3 shadow-soft-premium atomic-border lg:table-row lg:p-0"
                          >
                            <td className="col-start-1 row-start-1 lg:py-3 lg:px-3">
                              <span className="font-headline lg:font-body text-title-md lg:text-body-sm font-semibold">
                                {member.name}
                              </span>
                            </td>
                            <td className="font-mono text-mono-sm text-light-outline dark:text-dark-outline col-start-1 row-start-2 lg:py-3 lg:px-3">
                              {member.uf?.toUpperCase() ?? "—"}
                            </td>
                            <td className="col-start-2 row-start-1 text-right lg:text-left lg:py-3 lg:px-3">
                              <Badge
                                tone={
                                  expiredInvitation(member) ? "error" : memberTone[member.status]
                                }
                              >
                                {expiredInvitation(member) ? "Expirado" : status[member.status]}
                              </Badge>
                            </td>
                            <td className="col-start-2 row-start-2 text-right lg:text-left lg:py-3 lg:px-3">
                              {member.planName ?? "—"}
                            </td>
                            <td className="font-mono tabular-nums lg:py-3 lg:px-3">
                              {money(member.monthlyAmountCents)}
                              <span className="lg:hidden">/mês</span>
                            </td>
                            <td className="text-right lg:text-left lg:py-3 lg:px-3 text-label-sm">
                              <span
                                className={`px-2 py-0.5 rounded ${member.payer === "head" ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container" : "bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"}`}
                              >
                                <span className="lg:hidden">Pagador: </span>
                                {member.payer === "head" ? "Administrador" : "Próprio gabinete"}
                              </span>
                              {member.nextPayer && member.nextPayer !== member.payer && (
                                <small className="block mt-1">
                                  Próxima: {label(member.nextPayer)}
                                </small>
                              )}
                            </td>
                            <td className="col-span-2 lg:py-3 lg:px-3 lg:text-right">
                              {memberActions(member)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!visible.length && (
                      <p className="p-gutter-md text-body-sm">Nenhum gabinete encontrado.</p>
                    )}
                    <div className="px-gutter-md py-3 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant lg:border-t lg:border-light-outline-variant lg:dark:border-dark-outline-variant">
                      Exibindo {visible.length} de {members.length} gabinetes
                    </div>
                  </section>
                </>
              )}
              {tab === "Convites" && (
                <>
                  <section
                    aria-label="Filtros de convites"
                    className="flex flex-wrap items-center gap-2"
                  >
                    <FilterChip
                      active={inviteFilter === "all"}
                      onClick={() => setInviteFilter("all")}
                    >
                      Todos (
                      {pendingMembers.length + acceptedMembers.length + expiredMembers.length})
                    </FilterChip>
                    <FilterChip
                      active={inviteFilter === "pending"}
                      onClick={() => setInviteFilter("pending")}
                    >
                      Pendente ({pendingMembers.length})
                    </FilterChip>
                    <FilterChip
                      active={inviteFilter === "accepted"}
                      onClick={() => setInviteFilter("accepted")}
                    >
                      Aceito ({acceptedMembers.length})
                    </FilterChip>
                    <FilterChip
                      active={inviteFilter === "expired"}
                      onClick={() => setInviteFilter("expired")}
                    >
                      Expirado ({expiredMembers.length})
                    </FilterChip>
                  </section>
                  <section aria-label="Convites e estados" className="flex flex-col gap-3">
                    {invitationRows.map((member) => (
                      <GlassPanel
                        key={member.tenantId}
                        className="p-gutter-md flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              tone={
                                expiredInvitation(member)
                                  ? "error"
                                  : member.status === "pending"
                                    ? "tertiary"
                                    : "secondary"
                              }
                            >
                              {expiredInvitation(member)
                                ? "Expirado"
                                : member.status === "pending"
                                  ? "Pendente"
                                  : "Aceito"}
                            </Badge>
                            <Badge>
                              {member.newDeployment
                                ? "Novo gabinete • Preço de tabela"
                                : "Gabinete existente"}
                            </Badge>
                            {member.status === "pending" && member.invitationExpiresAt && (
                              <span className="text-label-sm text-light-outline dark:text-dark-outline">
                                {expiredInvitation(member) ? "Expirou em" : "Expira em"}{" "}
                                {new Date(member.invitationExpiresAt).toLocaleDateString("pt-BR", {
                                  timeZone: "America/Sao_Paulo",
                                })}
                              </span>
                            )}
                          </div>
                          <h2 className="font-headline text-title-md">
                            {member.name}
                            {member.uf ? ` (${member.uf})` : ""}
                          </h2>
                          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Plano {member.planName ?? "indisponível"} (
                            {money(member.monthlyAmountCents)}/mês) • Pagador: {label(member.payer)}
                            {member.status === "suspended" ? " • Vínculo suspenso" : ""}
                          </p>
                        </div>
                        {member.status === "active" ? (
                          <SpatialButton variant="primary"
                            className={primary}
                            disabled={busy}
                            onClick={() => void enter(member)}
                          >
                            Administrar
                          </SpatialButton>
                        ) : (
                          memberActions(member)
                        )}
                      </GlassPanel>
                    ))}
                    {!invitationRows.length && (
                      <GlassPanel className="p-gutter-md text-body-sm">
                        Nenhum convite neste filtro.
                      </GlassPanel>
                    )}
                  </section>
                </>
              )}
              {tab === "Cobranças" && (
                <>
                  <section
                    aria-label="Indicadores de cobranças"
                    className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md"
                  >
                    <Kpi
                      title={`Fatura Centralizada${billingCompetence ? ` • ${billingCompetence}` : ""}`}
                      value={money(
                        centralInvoices.reduce((sum, invoice) => sum + invoice.dueCents, 0),
                      )}
                    >
                      <span className="text-label-sm text-light-outline dark:text-dark-outline">
                        {centralInvoices.length} faturas centralizadas
                      </span>
                    </Kpi>
                    <Kpi title="Saldo em Aberto" value={money(total)}>
                      <span className="text-label-sm text-light-outline dark:text-dark-outline">
                        {centralInvoices.filter((invoice) => invoice.balanceCents > 0).length}{" "}
                        faturas em aberto
                      </span>
                    </Kpi>
                    <Kpi
                      title="Próxima Competência"
                      value={money(
                        nextPayerMembers.some((member) => member.monthlyAmountCents === null)
                          ? null
                          : nextPayerMembers.reduce(
                              (sum, member) => sum + (member.monthlyAmountCents ?? 0),
                              0,
                            ),
                      )}
                    >
                      <span className="text-label-sm text-light-outline dark:text-dark-outline">
                        Estimativa dos planos vigentes
                      </span>
                    </Kpi>
                  </section>
                  <GlassPanel className="overflow-x-auto min-w-0">
                    <table className="w-full min-w-[680px] text-left border-collapse text-body-sm">
                      <thead>
                        <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {[
                            "Competência",
                            "Gabinete / Plano",
                            "Responsável Pagamento",
                            "Valor",
                            "Saldo",
                            "Situação",
                            "Ação",
                          ].map((value) => (
                            <th className="py-3 px-3" key={value}>
                              {value}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
                        {visibleInvoices.map((invoice) => {
                          const member = members.find((item) => item.tenantId === invoice.tenantId);
                          const state = invoiceStatus[invoice.state];
                          return (
                            <tr key={invoice.id}>
                              <td className="py-3 px-3 font-mono">{invoice.competence}</td>
                              <td className="py-3 px-3">
                                {member?.name ?? invoice.tenantId}
                                {member?.planName ? ` • ${member.planName}` : ""}
                              </td>
                              <td className="py-3 px-3">
                                {label(invoice.payerTenantId === head ? "head" : "member")}
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums">
                                {money(invoice.dueCents)}
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums">
                                {money(invoice.balanceCents)}
                              </td>
                              <td className="py-3 px-3">
                                <Badge tone={state?.tone ?? "neutral"}>
                                  {state?.label ?? "Indisponível"}
                                </Badge>
                              </td>
                              <td className="py-3 px-3">
                                {member?.status === "active" && (
                                  <SpatialButton variant="outline"
                                    className={sheetAction}
                                    disabled={busy}
                                    onClick={() => open("payer", member)}
                                  >
                                    Alterar pagador
                                  </SpatialButton>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {!visibleInvoices.length && (
                      <p className="p-gutter-md text-body-sm">
                        Nenhuma cobrança nesta competência.
                      </p>
                    )}
                  </GlassPanel>
                </>
              )}
            </>
          )}
        </>
      )}
      {mode && (
        <Modal
          open
          maxWidth={mode === "invite" ? "max-w-xl" : "max-w-lg"}
          subtitle={selected?.name}
          title={
            mode === "invite"
              ? "Convidar gabinete"
              : mode === "payer"
                ? "Alterar Responsável Pagador"
                : mode === "reissue"
                  ? "Reemitir convite"
                  : selected?.status === "pending"
                    ? "Revogar convite"
                    : "Desvincular Gabinete Membro"
          }
          onClose={() => setMode(null)}
        >
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {link ? (
              <>
                <label>
                  Link do convite
                  <input
                    className={field}
                    readOnly
                    value={link}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <SpatialButton variant="outline"
                  className={btn}
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(link)}
                >
                  Copiar link
                </SpatialButton>
                <p>Validade de sete dias.</p>
              </>
            ) : mode === "invite" ? (
              <>
                <div className="flex gap-2">
                  <SpatialButton variant="primary"
                    type="button"
                    className={kind === "existing" ? primary : btn}
                    onClick={() => {
                      setKind("existing");
                      setCandidate(null);
                      setCandidates([]);
                    }}
                  >
                    Gabinete existente
                  </SpatialButton>
                  <SpatialButton variant="primary"
                    type="button"
                    className={kind === "new" ? primary : btn}
                    onClick={() => {
                      setKind("new");
                      setCandidate(null);
                      setCandidates([]);
                    }}
                  >
                    Novo gabinete
                  </SpatialButton>
                </div>
                <label>
                  Casa legislativa
                  <select
                    className={field}
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                  >
                    <option value="camara">Câmara</option>
                    <option value="senado">Senado</option>
                  </select>
                </label>
                <label>
                  Buscar parlamentar
                  <input
                    className={field}
                    value={candidateQuery}
                    onChange={(e) => setCandidateQuery(e.target.value)}
                  />
                </label>
                <SpatialButton variant="outline"
                  type="button"
                  className={btn}
                  disabled={candidateQuery.trim().length < 2 || busy}
                  onClick={() => void searchCandidates()}
                >
                  Pesquisar
                </SpatialButton>
                <div className="grid gap-2">
                  {candidates.map((item) => (
                    <label
                      key={`${item.source}:${item.officialId}`}
                      className="flex gap-2 items-center"
                    >
                      <input
                        type="radio"
                        checked={candidate === item}
                        onChange={() => setCandidate(item)}
                      />
                      {item.name} ({item.uf})
                    </label>
                  ))}
                </div>
                {kind === "new" && (
                  <>
                    <label>
                      Plano
                      <select
                        className={field}
                        value={planId}
                        onChange={(e) => setPlanId(e.target.value)}
                        required
                      >
                        <option value="">Selecionar</option>
                        {plans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} · {money(p.monthlyAmountCents)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      CPF do parlamentar
                      <input
                        className={field}
                        value={cpf}
                        onChange={(e) => setCpf(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      E-mail do parlamentar
                      <input
                        type="email"
                        className={field}
                        value={parliamentarianEmail}
                        onChange={(e) => setParliamentarianEmail(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      E-mail do administrador
                      <input
                        type="email"
                        className={field}
                        value={recipient}
                        onChange={(e) => setRecipient(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      Ano-base
                      <input
                        type="number"
                        className={field}
                        value={baseYear}
                        min={2000}
                        max={2100}
                        onChange={(e) => setBaseYear(Number(e.target.value))}
                        required
                      />
                    </label>
                  </>
                )}
                <label>
                  Responsável
                  <select
                    className={field}
                    value={payer}
                    onChange={(e) => setPayer(e.target.value as Payer)}
                  >
                    <option value="member">Gabinete membro</option>
                    <option value="head">Gabinete administrador</option>
                  </select>
                </label>
              </>
            ) : mode === "payer" ? (
              <>
                <label className="flex flex-col gap-1 text-body-sm">
                  Gabinete membro
                  <select
                    className={field}
                    value={selected?.tenantId ?? ""}
                    onChange={(event) => {
                      const member = activeMembers.find(
                        (item) => item.tenantId === event.target.value,
                      );
                      setSelected(member ?? null);
                      setPayer(member?.nextPayer ?? member?.payer ?? "member");
                    }}
                    required
                  >
                    <option value="">Selecionar gabinete</option>
                    {activeMembers.map((member) => (
                      <option value={member.tenantId} key={member.tenantId}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                </label>
                {selected && (
                  <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-light-surface-variant dark:bg-dark-surface-variant p-3 text-body-sm">
                    <span>
                      Plano vigente: <strong>{selected.planName ?? "Indisponível"}</strong>
                    </span>
                    <strong>{money(selected.monthlyAmountCents)}/mês</strong>
                  </div>
                )}
                <fieldset className="flex flex-col gap-2" disabled={!selected}>
                  <legend className="text-label-sm font-semibold">Responsável financeiro</legend>
                  {(["head", "member"] as Payer[]).map((option) => (
                    <label
                      key={option}
                      className={`flex items-start gap-3 p-3 rounded-lg border bg-light-surface/80 dark:bg-dark-surface-variant/70 cursor-pointer ${payer === option ? "border-light-primary dark:border-dark-primary ring-1 ring-light-primary dark:ring-dark-primary" : "border-light-outline-variant dark:border-dark-outline-variant"}`}
                    >
                      <input
                        type="radio"
                        name="responsavel-pagador"
                        checked={payer === option}
                        onChange={() => setPayer(option)}
                        className="mt-1 accent-light-primary dark:accent-dark-primary"
                      />
                      <span className="flex flex-col gap-1 text-body-sm">
                        <strong>{label(option)}</strong>
                        <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {selected?.payer === option
                            ? "Responsável atual"
                            : option === "head"
                              ? "Centralizado no gabinete administrador"
                              : "Fatura emitida diretamente para o gabinete membro"}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <p className="p-3 rounded-lg bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container text-body-sm">
                  <strong>Regra de competência:</strong> a mudança de pagador passa a valer na
                  próxima competência ainda não emitida. As faturas já emitidas preservam o
                  responsável original.
                </p>
              </>
            ) : mode === "reissue" ? (
              selected?.newDeployment ? (
                <label>
                  Destinatário do convite
                  <input
                    type="email"
                    className={field}
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    required
                  />
                </label>
              ) : (
                <p>O link anterior será invalidado.</p>
              )
            ) : (
              <>
                <div className="p-3 rounded-lg bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-body-sm">
                  <strong>
                    {selected?.status === "pending"
                      ? "Revogação de convite"
                      : "Impacto da Desvinculação"}
                  </strong>
                  <ul className="list-disc pl-5 mt-2 space-y-1">
                    <li>
                      {selected?.status === "pending"
                        ? "O link de convite perde a validade."
                        : "O acesso administrativo é revogado imediatamente."}
                    </li>
                    <li>
                      Dados, equipe e histórico do gabinete permanecem preservados e isolados.
                    </li>
                    <li>As cobranças futuras retornam ao membro.</li>
                  </ul>
                </div>
                {selected?.status !== "pending" && (
                  <label>
                    Motivo
                    <textarea
                      className={field}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      required
                      maxLength={500}
                    />
                  </label>
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <SpatialButton variant="outline" type="button" className={btn} onClick={() => setMode(null)}>
                {link ? "Concluir" : "Cancelar"}
              </SpatialButton>
              {!link && (
                <SpatialButton variant="primary"
                  className={
                    mode === "detach"
                      ? "inline-flex items-center justify-center px-4 py-2 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error text-label-sm shadow-soft-btn disabled:opacity-60"
                      : primary
                  }
                  type="submit"
                  disabled={
                    busy || (mode === "invite" && !candidate) || (mode === "payer" && !selected)
                  }
                >
                  {mode === "payer"
                    ? "Agendar mudança"
                    : mode === "detach" && selected?.status !== "pending"
                      ? "Confirmar desvinculação"
                      : "Confirmar"}
                </SpatialButton>
              )}
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function UmbrellaInvitationView() {
  const {
    user,
    authReady,
    darkMode,
    toggleDarkMode,
    signInWithEmail,
    signInWithGoogle,
    registerWithEmail,
    reloadCurrentUser,
    refreshSessionContext,
  } = useMandato();
  const [fragment, setFragment] = useState<{ token: string; kind: "new" | "existing" } | null>(
    null,
  );
  const token = fragment?.token ?? "",
    kind = fragment?.kind ?? "existing";
  const acceptOperation = useRef(generateOperationId());
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    setFragment({
      token: params.get("convite") ?? "",
      kind: params.get("tipo") === "new" ? "new" : "existing",
    });
  }, []);
  const [info, setInfo] = useState<{
      state: string;
      headName?: string;
      memberName?: string;
      payer?: Payer;
      recipient?: string;
      expiresAt?: string;
      planName?: string | null;
      monthlyAmountCents?: number | null;
    } | null>(null),
    [error, setError] = useState(""),
    [email, setEmail] = useState(""),
    [firstName, setFirstName] = useState(""),
    [lastName, setLastName] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [consent, setConsent] = useState(false);
  useEffect(() => {
    if (!fragment) return;
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      setInfo({ state: "unavailable" });
      return;
    }
    void call<typeof info>("inspectInvitation", { token, ...(kind === "new" ? { kind } : {}) })
      .then((value) => {
        setInfo(value);
        if (value?.recipient) setEmail(value.recipient);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Convite indisponível."));
  }, [token, kind, fragment]);
  async function authenticate(create: boolean) {
    setBusy(true);
    setError("");
    try {
      if (create) {
        const displayName = requiredAccountName(firstName, lastName);
        if (!displayName) {
          setError("Informe nome e sobrenome para criar a conta.");
          return;
        }
        await registerWithEmail(email, password, { sendVerification: false, displayName });
      }
      else await signInWithEmail(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Autenticação indisponível.");
    } finally {
      setBusy(false);
    }
  }
  async function accept() {
    if (!consent) return;
    setBusy(true);
    setError("");
    try {
      const current = await reloadCurrentUser();
      if (!current) throw new Error("Entre na sua conta antes de aceitar.");
      await call("acceptInvitation", {
        token,
        operationId: acceptOperation.current,
        ...(kind === "new" ? { kind } : {}),
      });
      setDone(true);
      await refreshSessionContext();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível aceitar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col frosted-screen-container umbrella-stitch-shell">
      <header className="h-16 bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-xl border-b border-light-outline-variant/80 dark:border-dark-outline-variant/80 px-gutter-lg flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded prime-gradient text-light-on-primary flex items-center justify-center shadow-soft-btn">
            <Landmark size={18} />
          </span>
          <div className="flex flex-col gap-0.5">
            <span className="font-headline text-title-md leading-none">Mandato Prime</span>
            <span className="font-label text-label-sm text-light-outline dark:text-dark-outline leading-none">
              Aceite de Vinculação • C12
            </span>
          </div>
        </div>
        <SpatialButton variant="outline"
          type="button"
          onClick={toggleDarkMode}
          aria-label={darkMode ? "Ativar modo claro" : "Alternar modo escuro"}
          className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant"
        >
          {darkMode ? <Sun size={16} /> : <Moon size={16} />}
        </SpatialButton>
      </header>
      <main className="flex-1 flex items-center justify-center p-gutter-md sm:p-gutter-lg">
        <GlassPanel className="w-full max-w-2xl p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge tone="primary">
              <Mail size={15} />
              Convite Oficial • C12
            </Badge>
            {info?.state === "available" && info.expiresAt && (
              <Badge tone="tertiary">
                Expira em{" "}
                {new Date(info.expiresAt).toLocaleDateString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })}
              </Badge>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg">
              Convite para Guarda-Chuva Parlamentar
            </h1>
            <p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              O gabinete administrador abaixo convidou o seu mandato para vinculação administrativa.
              Leia as regras de isolamento antes de aceitar.
            </p>
          </div>
          {error && (
            <p
              role="alert"
              className="p-3 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container"
            >
              {error}
            </p>
          )}
          {done ? (
            <>
              <p>Vínculo aceito.</p>
              <a className={btn} href="/dashboard">
                Entrar no gabinete
              </a>
            </>
          ) : !info ? (
            <p role="status">
              {error ? "Não foi possível consultar o convite." : "Consultando convite…"}
            </p>
          ) : info.state !== "available" ? (
            <p>
              Convite indisponível ou expirado. Solicite um novo link ao gabinete administrador.
            </p>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              <section
                aria-label="Resumo da vinculação"
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-lg bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 border border-light-outline-variant dark:border-dark-outline-variant text-body-sm"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                    Gabinete administrador
                  </span>
                  <strong>{info.headName}</strong>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                    Gabinete Convidado (Membro)
                  </span>
                  <strong>{info.memberName}</strong>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                    Plano do Gabinete Membro
                  </span>
                  <strong>
                    {info.planName ?? "Indisponível"}
                    {info.monthlyAmountCents != null
                      ? ` • ${money(info.monthlyAmountCents)}/mês`
                      : ""}
                  </strong>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                    Responsável pelo Pagamento
                  </span>
                  <strong className="text-light-primary dark:text-dark-primary">
                    {info.payer ? label(info.payer) : "Indisponível"}
                  </strong>
                </div>
              </section>
              <section className="flex flex-col gap-2.5">
                <h2 className="font-headline text-title-md uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Garantias e Limites do Vínculo
                </h2>
                <ul className="flex flex-col gap-2 text-body-sm">
                  <li className="flex items-start gap-2">
                    <Lock
                      size={18}
                      className="text-light-secondary dark:text-dark-secondary shrink-0"
                    />
                    <span>
                      <strong>Dados isolados:</strong> os dados operacionais, equipe e finanças
                      permanecem vinculados ao seu gabinete.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ShieldCheck
                      size={18}
                      className="text-light-primary dark:text-dark-primary shrink-0"
                    />
                    <span>
                      <strong>Respeito ao plano:</strong> o gabinete administrador recebe acesso
                      administrativo aos recursos contratados, sujeito aos limites e controles do
                      seu gabinete.
                    </span>
                  </li>
                </ul>
              </section>
              {!authReady ? (
                <p>Carregando identidade…</p>
              ) : user ? (
                <>
                  <p>{user.email}</p>
                  <label className="p-3.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/30 dark:bg-dark-surface-variant/30 flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(event) => setConsent(event.target.checked)}
                      className="mt-0.5 accent-light-primary dark:accent-dark-primary"
                    />
                    <span className="text-body-sm">
                      Confirmo que sou responsável autorizado pelo gabinete convidado e aceito o
                      vínculo administrativo sob as regras acima.
                    </span>
                  </label>
                  <div className="flex flex-wrap justify-end gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <a href="/entrar" className={btn}>
                      Sair sem aceitar
                    </a>
                    <SpatialButton variant="primary"
                      className={primary}
                      disabled={busy || !consent}
                      onClick={() => void accept()}
                    >
                      Aceitar convite
                    </SpatialButton>
                  </div>
                </>
              ) : (
                <>
                  <label>
                    E-mail
                    <input
                      className={field}
                      type="email"
                      value={email}
                      readOnly={Boolean(info.recipient)}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  {kind === "new" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label>Nome<input required className={field} type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" /></label>
                      <label>Sobrenome<input required className={field} type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" /></label>
                    </div>
                  )}
                  <label>
                    Senha
                    <input
                      className={field}
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                  <SpatialButton variant="primary"
                    className={primary}
                    disabled={busy || !email || !password}
                    onClick={() => void authenticate(false)}
                  >
                    Entrar
                  </SpatialButton>
                  <SpatialButton variant="outline"
                    className={btn}
                    disabled={busy}
                    onClick={() =>
                      void signInWithGoogle().catch((e) =>
                        setError(e instanceof Error ? e.message : "Autenticação indisponível."),
                      )
                    }
                  >
                    Entrar com Google
                  </SpatialButton>
                  {kind === "new" && (
                    <SpatialButton variant="outline"
                      className={btn}
                      disabled={busy || !email || !password}
                      onClick={() => void authenticate(true)}
                    >
                      Criar conta
                    </SpatialButton>
                  )}
                </>
              )}
            </div>
          )}
        </GlassPanel>
      </main>
    </div>
  );
}
