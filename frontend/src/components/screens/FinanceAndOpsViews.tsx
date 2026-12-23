"use client";
import { SpatialButton } from "@/design-system";

import { AlertCenter } from "../AlertCenter";

import React, { useCallback, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useInitialRead } from "@/components/useInitialRead";
import { integrationHealthOptions, type IntegrationHealthItemDto } from "@/lib/cabinet-query-options";
import Link from "next/link";
import {
  Receipt,
  AlertTriangle,
  BellRing,
  Wallet,
  CreditCard,
  ReceiptText,
  ShieldCheck,
  RefreshCw,
  Plus,
  CheckCircle2,
  FileCheck,
  KeyRound,
  Lock,
} from "lucide-react";
import { formatBRL } from "@/lib/mockData";
import { useMandato } from "@/components/MandatoProvider";
import {
  BACKEND_CONTRACT_STATUS,
  BackendCallableError,
  callCallable,
  mapReasonToPtBr,
} from "@/lib/backend/callables";
import { Badge, CursorCard, GlassPanel, Modal, PageHeader } from "@/components/ui/SpatialPrimitives";

export function EmpenhosOrdensView() {
  const { showToast } = useMandato();
  const docs = [
    { doc: "2026NE800412", tipo: "Nota de Empenho", emenda: "EM-2026-0412", favorecido: "Santa Casa de Campinas", data: "19/08/2026", valor: 1200000, status: "Emitido" },
    { doc: "2026OB801195", tipo: "Ordem Bancária", emenda: "EM-2026-0412", favorecido: "Santa Casa de Campinas", data: "04/11/2026", valor: 600000, status: "Creditado" },
    { doc: "2026NE800588", tipo: "Nota de Empenho", emenda: "EM-2026-0388", favorecido: "Pref. Mun. de Sorocaba", data: "02/09/2026", valor: 950000, status: "Emitido" },
    { doc: "2026OB801340", tipo: "Ordem Bancária", emenda: "EM-2026-0351", favorecido: "Pref. Mun. de Guarulhos", data: "18/11/2026", valor: 1850000, status: "Creditado" },
  ];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Execução SIAFI / Tesouro"
        title="Empenhos e Ordens Bancárias"
        description="Rastreabilidade de Notas de Empenho (NE) e Ordens Bancárias (OB) vinculadas às emendas do mandato."
      />
      <GlassPanel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-body-sm">
            <thead>
              <tr className="bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm uppercase text-light-outline">
                <th className="px-4 py-3">Documento SIAFI</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Emenda</th>
                <th className="px-4 py-3">Favorecido</th>
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3 text-right">Valor</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
              {docs.map((d) => (
                <tr key={d.doc} className="hover:bg-light-surface-variant/30">
                  <td className="px-4 py-3 font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                    <SpatialButton variant="ghost"
                      type="button"
                      onClick={() => showToast(`Espelho SIAFI ${d.doc} aberto.`, "info")}
                      className="hover:underline"
                    >
                      {d.doc}
                    </SpatialButton>
                  </td>
                  <td className="px-4 py-3">{d.tipo}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm">{d.emenda}</td>
                  <td className="px-4 py-3">{d.favorecido}</td>
                  <td className="px-4 py-3 tabular-nums">{d.data}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatBRL(d.valor)}</td>
                  <td className="px-4 py-3 text-right">
                    <Badge tone={d.status === "Creditado" ? "secondary" : "primary"}>{d.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassPanel>
    </div>
  );
}

export function RegistrosManuaisView() {
  const { showToast } = useMandato();
  const [registros, setRegistros] = useState([
    { id: 1, emenda: "EM-2026-0412", autor: "Lucas Andrade", data: "06/12/2026", nota: "Secretaria de Saúde de Campinas confirmou envio de certidão negativa atualizada no Transferegov." },
    { id: 2, emenda: "EM-2026-0419", autor: "Marina Costa", data: "05/12/2026", nota: "Reunião com diretoria técnica do Hospital Regional para adequação de cotação de tomógrafo." },
  ]);
  const [emenda, setEmenda] = useState("EM-2026-0388");
  const [nota, setNota] = useState("");

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!nota.trim()) return;
    setRegistros((prev) => [
      { id: Date.now(), emenda, autor: "Dep. Elena Vance", data: "07/12/2026", nota: nota.trim() },
      ...prev,
    ]);
    setNota("");
    showToast("Registro manual adicionado com segregação de fonte.", "success");
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Camada Interna do Gabinete"
        title="Registros Manuais de Acompanhamento"
        description="Notas operacionais da assessoria parlamentar, mantidas em camada separada dos registros oficiais do SIOP e SIAFI."
      />
      <GlassPanel className="p-gutter-lg">
        <form onSubmit={handleAdd} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={emenda}
              onChange={(e) => setEmenda(e.target.value)}
              className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm font-mono"
            >
              <option>EM-2026-0412</option>
              <option>EM-2026-0419</option>
              <option>EM-2026-0388</option>
              <option>EM-2026-0327</option>
            </select>
            <input
              type="text"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Descreva a diligência, protocolo ou contato realizado..."
              className="sm:col-span-2 px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm" aria-label="Descreva a diligência, protocolo ou contato realizado..."
            />
            <SpatialButton variant="primary"
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
            >
              <Plus className="w-4 h-4" />
              Registrar Nota
            </SpatialButton>
          </div>
        </form>
      </GlassPanel>

      <div className="flex flex-col gap-3">
        {registros.map((r) => (
          <CursorCard key={r.id} className="p-gutter-md flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary font-semibold">
                  {r.emenda}
                </span>
                <Badge tone="neutral">Nota Interna</Badge>
              </div>
              <span className="text-label-sm text-light-outline tabular-nums">
                {r.autor} • {r.data}
              </span>
            </div>
            <p className="text-body-sm">{r.nota}</p>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}

export function AlertasExecucaoView() {
  return <AlertCenter only="amendments" />;
}

function FinanceC02GateCard({ title, route }: { title: string; route: string }) {
  return (
    <GlassPanel className="p-gutter-lg flex flex-col gap-3 border-l-4 border-l-light-tertiary">
      <div className="flex items-center gap-2 text-light-tertiary">
        <Lock className="w-5 h-5 shrink-0" />
        <h2 className="font-headline text-title-md">
          {title} — Indisponível neste modo de gabinete
        </h2>
      </div>
      <p className="text-body-sm text-light-on-surface-variant">
        {BACKEND_CONTRACT_STATUS.mandatoFinanceExported
          ? "Operações financeiras do gabinete habilitadas."
          : "O módulo financeiro do gabinete ainda não está habilitado nesta versão do servidor."}{" "}
        A rota <code>{route}</code> não expõe lançamentos simulados até a liberação oficial do serviço.
      </p>
      <div className="flex flex-wrap gap-2 pt-1">
        <Link
          href="/superadmin-console"
          className="px-3.5 py-2 rounded bg-light-surface-variant text-label-sm"
        >
          Faturamento SaaS de Planos (Superadmin)
        </Link>
        <Link
          href="/dashboard"
          className="px-3.5 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
        >
          Voltar ao Orçamento / Emendas
        </Link>
      </div>
    </GlassPanel>
  );
}

export function FinanceiroView() {
  const { accessContext, showToast } = useMandato();
  const isV2OrMandate =
    accessContext?.workspace?.authorizationMode === "c02-v2" ||
    accessContext?.workspace?.systemMode === "mandate";
  const tenantId = accessContext?.workspace?.tenantId || "";

  const [contractId, setContractId] = useState("");
  const [duplicateId, setDuplicateId] = useState("");
  const [decision, setDecision] = useState<"dismissed" | "merged">("dismissed");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Financeiro do Gabinete & Conciliação"
        title="Financeiro do Gabinete"
        description="Conciliação de contratos e revisão de duplicidades (campanhas legadas) e módulo financeiro do gabinete."
        actions={
          <div className="flex gap-2">
            <Link href="/pagamentos" className="px-3.5 py-2 rounded bg-light-surface dark:bg-dark-surface-variant atomic-border text-label-sm">
              Pagamentos BB Pix
            </Link>
            <Link href="/reembolsos" className="px-3.5 py-2 rounded bg-light-surface dark:bg-dark-surface-variant atomic-border text-label-sm">
              Reembolsos
            </Link>
          </div>
        }
      />

      {isV2OrMandate ? (
        <FinanceC02GateCard title="Financeiro Interno do Gabinete" route="/financeiro" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
          <GlassPanel className="p-gutter-lg flex flex-col gap-3">
            <h2 className="font-headline text-title-md">
              Conciliar Contrato Assinado (syncCompletedContractToFinance)
            </h2>
            <input
              type="text"
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              placeholder="contractId"
              className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm" aria-label="contractId"
            />
            <SpatialButton variant="primary"
              type="button"
              disabled={busy || !contractId.trim()}
              onClick={async () => {
                setBusy(true);
                setResultMsg(null);
                try {
                  const res = await callCallable("syncCompletedContractToFinance", {
                    tenantId,
                    contractId: contractId.trim(),
                  });
                  setResultMsg(JSON.stringify(res));
                  showToast("Conciliação executada.", "success");
                } catch (err) {
                  const n = err instanceof BackendCallableError ? err : new BackendCallableError("unknown", "Erro.");
                  setResultMsg(mapReasonToPtBr(n.reason, n.message));
                } finally {
                  setBusy(false);
                }
              }}
              className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm self-start disabled:opacity-50"
            >
              Sincronizar Contrato
            </SpatialButton>
          </GlassPanel>

          <GlassPanel className="p-gutter-lg flex flex-col gap-3">
            <h2 className="font-headline text-title-md">
              Revisar Duplicidade Financeira (reviewFinanceDuplicate)
            </h2>
            <input
              type="text"
              value={duplicateId}
              onChange={(e) => setDuplicateId(e.target.value)}
              placeholder="expenseId / duplicateId"
              className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm" aria-label="expenseId / duplicateId"
            />
            <select
              value={decision}
              onChange={(e) => setDecision(e.target.value as "dismissed" | "merged")}
              className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
            >
              <option value="dismissed">Descartar duplicidade</option>
              <option value="merged">Confirmar vínculo / consolidar</option>
            </select>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Observação da revisão"
              className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm" aria-label="Observação da revisão"
            />
            <SpatialButton variant="primary"
              type="button"
              disabled={busy || !duplicateId.trim()}
              onClick={async () => {
                setBusy(true);
                setResultMsg(null);
                try {
                  const res = await callCallable("reviewFinanceDuplicate", {
                    tenantId,
                    duplicateId: duplicateId.trim(),
                    decision,
                    note: note.trim(),
                  });
                  setResultMsg(JSON.stringify(res));
                  showToast("Revisão registrada.", "success");
                } catch (err) {
                  const n = err instanceof BackendCallableError ? err : new BackendCallableError("unknown", "Erro.");
                  setResultMsg(mapReasonToPtBr(n.reason, n.message));
                } finally {
                  setBusy(false);
                }
              }}
              className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm self-start disabled:opacity-50"
            >
              Registrar Revisão
            </SpatialButton>
          </GlassPanel>

          {resultMsg && (
            <GlassPanel className="lg:col-span-2 p-4 font-mono text-mono-sm">
              {resultMsg}
            </GlassPanel>
          )}
        </div>
      )}
    </div>
  );
}

export function PagamentosView({ initialMode }: { initialMode?: string }) {
  const { accessContext, showToast } = useMandato();
  const isV2OrMandate =
    accessContext?.workspace?.authorizationMode === "c02-v2" ||
    accessContext?.workspace?.systemMode === "mandate";
  const tenantId = accessContext?.workspace?.tenantId || "";

  const [env, setEnv] = useState<"sandbox" | "production">("sandbox");
  const [bankSummary, setBankSummary] = useState<Record<string, unknown> | null>(null);
  const [batches, setBatches] = useState<Array<{ id: string; status?: string; bankStateLabel?: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadBankData = useCallback(async () => {
    if (isV2OrMandate || !tenantId) return;
    setBusy(true);
    setErr(null);
    try {
      const [cfgRes, listRes] = await Promise.all([
        callCallable<Record<string, unknown>, Record<string, unknown>>(
          "manageBbBankSettings",
          { tenantId, action: "settingsGet", environment: env },
        ),
        callCallable<
          Record<string, unknown>,
          { batches?: Array<{ id: string; status?: string; bankStateLabel?: string }> }
        >("manageBbPixSandbox", { tenantId, action: "list", environment: env }),
      ]);
      setBankSummary(cfgRes);
      setBatches(listRes.batches || []);
    } catch (e) {
      const n = e instanceof BackendCallableError ? e : new BackendCallableError("unknown", "Erro BB.");
      setErr(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setBusy(false);
    }
  }, [env, isV2OrMandate, tenantId]);

  useEffect(() => {
    void loadBankData();
  }, [loadBankData]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Tesouraria & Banco do Brasil"
        title={
          initialMode === "bank-settings"
            ? "Configurações Bancárias (BB Pix)"
            : "Pagamentos e Lotes BB Pix"
        }
        description="Integração Banco do Brasil disponível apenas em campanhas legadas."
      />

      {isV2OrMandate ? (
        <FinanceC02GateCard title="Pagamentos & Remessas BB" route="/pagamentos" />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={env}
              onChange={(e) => setEnv(e.target.value as "sandbox" | "production")}
              className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
            >
              <option value="sandbox">Ambiente Sandbox BB</option>
              <option value="production">Ambiente Produção BB</option>
            </select>
            <SpatialButton variant="primary"
              type="button"
              onClick={() => void loadBankData()}
              disabled={busy}
              className="px-3.5 py-2 rounded prime-gradient text-light-on-primary text-label-sm"
            >
              {busy ? "Consultando..." : "Atualizar BB"}
            </SpatialButton>
            <SpatialButton variant="outline"
              type="button"
              onClick={async () => {
                try {
                  const res = await callCallable("manageBbPixSandbox", {
                    tenantId,
                    action: "testConnection",
                    environment: env,
                  });
                  showToast("Teste de conexão BB concluído.", "success");
                  setBankSummary((prev) => ({ ...(prev ?? {}), lastTest: res }));
                } catch (e) {
                  const n = e instanceof BackendCallableError ? e : new BackendCallableError("unknown", "Falha teste BB.");
                  setErr(mapReasonToPtBr(n.reason, n.message));
                }
              }}
              className="px-3.5 py-2 rounded bg-light-surface-variant text-label-sm"
            >
              Testar Conexão BB
            </SpatialButton>
          </div>

          {err && (
            <div role="alert" className="p-3 rounded bg-light-error-container text-light-on-error-container text-body-sm">
              {err}
            </div>
          )}

          {bankSummary && (
            <GlassPanel className="p-4">
              <h2 className="font-headline text-title-md mb-2">Resumo de Configuração BB ({env})</h2>
              <pre className="text-[12px] font-mono whitespace-pre-wrap break-all">
                {JSON.stringify(bankSummary, null, 2)}
              </pre>
            </GlassPanel>
          )}

          <GlassPanel className="p-4 flex flex-col gap-2">
            <h2 className="font-headline text-title-md">Lotes Pix ({batches.length})</h2>
            {batches.length === 0 ? (
              <p className="text-body-sm text-light-outline">Nenhum lote retornado para este ambiente.</p>
            ) : (
              batches.map((b) => (
                <div key={b.id} className="p-3 rounded atomic-border flex items-center justify-between text-body-sm">
                  <span className="font-mono">{b.id}</span>
                  <Badge tone="neutral">{b.bankStateLabel || b.status || "—"}</Badge>
                </div>
              ))
            )}
          </GlassPanel>
        </div>
      )}
    </div>
  );
}

export function ReembolsosView() {
  const { accessContext } = useMandato();
  const isV2OrMandate =
    accessContext?.workspace?.authorizationMode === "c02-v2" ||
    accessContext?.workspace?.systemMode === "mandate";

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Reembolsos e Notas"
        title="Reembolsos & Notas Fiscais"
        description="Conferência de despesas de campanha legada e módulo financeiro do gabinete."
      />
      {isV2OrMandate ? (
        <FinanceC02GateCard title="Reembolsos CEAP / Gabinete" route="/reembolsos" />
      ) : (
        <GlassPanel className="p-gutter-lg text-body-sm text-light-on-surface-variant">
          Em campanhas legadas, os reembolsos e despesas seguem a coleção legada de prestação de contas (sem nova Callable dedicada no contrato v1/v2). Utilize <Link href="/financeiro" className="text-light-primary underline">/financeiro</Link> para revisão de duplicidades e conciliação de contratos.
        </GlassPanel>
      )}
    </div>
  );
}

const SOURCE_LABELS: Record<IntegrationHealthItemDto["source"], string> = {
  transparencia: "Portal da Transparência (CGU)",
  transferegov: "Transferegov",
  parcerias: "Parcerias / CEBAS",
  siop_graphql: "SIOP GraphQL (Autenticado)",
  siop_soap: "SIOP SOAP (Descontinuado)",
};

const CREDENTIAL_LABELS: Record<string, string> = {
  configured: "Configurado",
  not_configured: "Não configurado",
  unavailable: "Indisponível",
  unknown: "Desconhecido",
  not_required: "Dispensado (Público)",
  not_supported: "Não suportado",
};

const ATTEMPT_STATUS_LABELS: Record<string, string> = {
  ok: "Confirmado",
  partial: "Parcial",
  error: "Erro na fonte",
  unavailable: "Fonte indisponível",
  not_linked: "Sem vínculo oficial",
  provider_error: "Erro no provedor",
  credential_unavailable: "Credencial indisponível",
  provider_rejected: "Credencial recusada",
  rate_limited: "Limite de consultas da API atingido",
  provider_unavailable: "API indisponível",
  not_configured: "Sem acesso nesta execução",
};

export function CertificadoApisView() {
  const { user, accessContext, navigationContext } = useMandato();
  return <PersonalSiopSettings key={`${user?.uid}:${accessContext?.workspace?.tenantId}:${navigationContext?.policyRevision}:${navigationContext?.memberRevision}`} />;
}

function PersonalSiopSettings() {
  const { fiscalYear, hasPermission, showToast, markSessionRevoked } = useMandato();
  const [year, setYear] = useState<number>(Number(fiscalYear) || 2026);
  const client = useQueryClient();
  const health = useInitialRead(integrationHealthOptions(year));
  const [operationLoading, setLoading] = useState(false);
  const loading = operationLoading || health.isFetching;
  const [sources, setSources] = useState<IntegrationHealthItemDto[]>(health.data?.sources ?? []);
  const [graphqlRevision, setGraphqlRevision] = useState<string | null>(health.data?.graphqlRevision ?? null);
  const [healthLoaded, setHealthLoaded] = useState(Boolean(health.data));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // SIOP GraphQL credentials form
  const [method, setMethod] = useState<"token" | "login" | "clear">("token");
  const [siopToken, setSiopToken] = useState("");
  const [siopCpf, setSiopCpf] = useState("");
  const [siopPassword, setSiopPassword] = useState("");
  const [testResult, setTestResult] = useState<{
    status: string;
    checkedAt: string;
  } | null>(null);
  const [portalKey, setPortalKey] = useState("");
  const [portalApi, setPortalApi] = useState<{ credential: string; revision: string | null }>(health.data?.portalApi ?? { credential: "unknown", revision: null });
  const [portalTest, setPortalTest] = useState<{ status: string; checkedAt: string } | null>(null);

  const canManage = hasPermission("gabinete.integracoes.manage");

  useEffect(() => {
    if (health.error) {
      const error = health.error instanceof BackendCallableError ? health.error : new BackendCallableError("unknown", "Falha ao consultar saúde das integrações.");
      setErrorMsg(mapReasonToPtBr(error.reason, error.message));
      if (["permission-denied", "unauthenticated"].includes(error.code) || error.reason === "ACTION_FORBIDDEN") markSessionRevoked();
      return;
    }
    const res = health.data;
    if (!res) {
      setSources([]);
      setHealthLoaded(false);
      setGraphqlRevision(null);
      setPortalApi({ credential: "unknown", revision: null });
      return;
    }
    setErrorMsg(null);
    setSources(res.sources || []);
    setHealthLoaded(true);
    setGraphqlRevision(res.graphqlRevision ?? null);
    setPortalApi(res.portalApi || { credential: "unknown", revision: null });
    if (!res.graphqlRevision) setMethod(prev => prev === "clear" ? "token" : prev);
  }, [health.data, health.error, year, markSessionRevoked]);

  async function loadHealth() {
    await client.invalidateQueries({ queryKey: ["integration-health"], refetchType: "none" });
    await health.refetch();
  }

  async function handleSaveCredentials(e: React.FormEvent) {
    e.preventDefault();
    if (method === "clear" && !graphqlRevision) {
      setErrorMsg("A limpeza de credencial só está disponível quando o modo autenticado estiver ativo.");
      return;
    }
    if (method === "token" && siopToken.trim().length < 20) {
      setErrorMsg("Informe um token SIOP válido (mínimo de 20 caracteres).");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const credential =
        method === "clear"
          ? { method: "clear" }
          : method === "token"
            ? { method: "token", token: siopToken.trim() }
            : { method: "login", cpf: siopCpf.trim(), password: siopPassword };

      const res = await callCallable<
        Record<string, unknown>,
        { revision: string; credential: string }
      >("mandatoIntegrations", {
        version: 1,
        action: "saveCredentials",
        source: "siop_graphql",
        year,
        revision: graphqlRevision,
        activateEnriched: method !== "clear",
        credential,
      });
      if (!res?.revision || !["configured", "not_configured"].includes(res.credential)) throw new BackendCallableError("unknown", "Não foi possível confirmar a gravação da credencial.");
      setGraphqlRevision(res.revision);
      setTestResult(null);
      setSiopCpf("");
      setSiopToken("");
      setSiopPassword("");
      showToast(
        res.credential === "configured" ? "Credencial SIOP salva para sua conta. Atualize o retrato no Dashboard para consultar as emendas com seu acesso." : "Credencial SIOP removida da sua conta.",
        "success",
      );
      await loadHealth();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao salvar credenciais.");
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleTestConnection() {
    if (!graphqlRevision) {
      setErrorMsg("Ative e salve o modo autenticado antes de testar a conexão SIOP GraphQL.");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await callCallable<
        Record<string, unknown>,
        { status: string; checkedAt: string }
      >("mandatoIntegrations", {
        version: 1,
        action: "testConnection",
        source: "siop_graphql",
        year,
        revision: graphqlRevision,
      });
      setTestResult({ status: res.status, checkedAt: res.checkedAt });
      showToast(
        `Teste SIOP GraphQL: ${ATTEMPT_STATUS_LABELS[res.status] || res.status}.`,
        res.status === "ok" ? "success" : "warning",
      );
      await loadHealth();
    } catch (err) {
      const n =
        err instanceof BackendCallableError
          ? err
          : new BackendCallableError("unknown", "Falha ao testar conexão.");
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleSavePortal(e: React.FormEvent, clear = false) {
    e.preventDefault();
    if (!clear && portalKey.trim().length < 20) { setErrorMsg("Informe a chave da API do Portal da Transparência."); return; }
    setLoading(true); setErrorMsg(null);
    try {
      const res = await callCallable<Record<string, unknown>, { revision: string; credential: string }>("mandatoIntegrations", {
        version: 1, action: "savePortalKey", source: "transparencia_api", year,
        revision: portalApi.revision,
        credential: clear ? { method: "clear" } : { method: "token", token: portalKey.trim() },
      });
      if (!res.revision || !["configured", "not_configured"].includes(res.credential)) throw new BackendCallableError("unknown", "Não foi possível confirmar a chave do Portal.");
      setPortalKey(""); setPortalTest(null);
      setPortalApi({ credential: res.credential, revision: res.revision });
      showToast(clear ? "Chave do Portal removida do gabinete." : "Chave do Portal salva para o gabinete. Teste a conexão para conferir o acesso.", "success");
      await loadHealth();
    } catch (err) {
      const n = err instanceof BackendCallableError ? err : new BackendCallableError("unknown", "Falha ao salvar a chave do Portal.");
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally { setLoading(false); }
  }

  async function handleTestPortal() {
    if (!portalApi.revision || portalApi.credential !== "configured") return;
    setLoading(true); setErrorMsg(null);
    try {
      const res = await callCallable<Record<string, unknown>, { status: string; checkedAt: string }>("mandatoIntegrations", {
        version: 1, action: "testPortalConnection", source: "transparencia_api", year, revision: portalApi.revision,
      });
      setPortalTest({ status: res.status, checkedAt: res.checkedAt });
      showToast(`Teste do Portal da Transparência: ${ATTEMPT_STATUS_LABELS[res.status] || res.status}.`, res.status === "ok" ? "success" : "warning");
    } catch (err) {
      const n = err instanceof BackendCallableError ? err : new BackendCallableError("unknown", "Falha ao testar o Portal.");
      setErrorMsg(mapReasonToPtBr(n.reason, n.message));
    } finally { setLoading(false); }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Integrações Oficiais"
        title="Saúde das Fontes Oficiais e APIs"
        description="Consulte a situação da credencial, última tentativa de coleta e último snapshot íntegro por fonte oficial."
        actions={
          <div className="flex items-center gap-2">
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              disabled={loading}
              aria-label="Exercício da saúde das fontes"
              className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
            >
              {[2026, 2025, 2024, 2023].map((y) => (
                <option key={y} value={y}>
                  Exercício {y}
                </option>
              ))}
            </select>
            <SpatialButton variant="primary"
              type="button"
              onClick={() => void loadHealth()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span>Atualizar Saúde</span>
            </SpatialButton>
          </div>
        }
      />

      {errorMsg && (
        <div role="alert" className="p-3 rounded bg-light-error-container text-light-on-error-container text-body-sm">
          {errorMsg}
        </div>
      )}

      {/* 5 Sources Health Cards (credential, lastAttempt, lastGoodSnapshot kept strictly separate) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
        {sources.map((item) => (
          <GlassPanel key={item.source} className="p-gutter-md flex flex-col gap-2.5 text-body-sm">
            <div className="flex items-start justify-between gap-2">
              <span className="font-headline text-title-md">
                {SOURCE_LABELS[item.source] || item.source}
              </span>
              <Badge
                tone={
                  item.credential === "not_supported"
                    ? "error"
                    : item.credential === "configured" || item.credential === "not_required"
                      ? "secondary"
                      : "tertiary"
                }
              >
                {CREDENTIAL_LABELS[item.credential] || item.credential}
              </Badge>
            </div>
            <div className="p-2.5 rounded bg-light-surface-variant/40 text-[12px] flex flex-col gap-1">
              <div>
                <strong>Última tentativa:</strong>{" "}
                {item.lastAttempt
                  ? `${item.source === "siop_graphql" && item.lastAttempt.status === "not_linked" ? "Sem coleta autenticada nesta execução" : ATTEMPT_STATUS_LABELS[item.lastAttempt.status] || item.lastAttempt.status} em ${new Date(
                      item.lastAttempt.checkedAt,
                    ).toLocaleString("pt-BR")}`
                  : "Sem registro para este exercício"}
              </div>
              <div>
                <strong>Último snapshot íntegro:</strong>{" "}
                {item.lastGoodSnapshot
                  ? `coletado em ${new Date(item.lastGoodSnapshot.successAt).toLocaleString("pt-BR")}${
                      item.lastGoodSnapshot.sourcePublishedAt
                        ? ` (publicado na fonte: ${item.lastGoodSnapshot.sourcePublishedAt})`
                        : ""
                    }`
                  : "Nenhum snapshot confirmado"}
              </div>
            </div>
          </GlassPanel>
        ))}
      </div>

      <GlassPanel className="p-gutter-md bg-light-surface-variant/30 text-[12px] text-light-on-surface-variant">
        <strong>Escopo de verificação:</strong> este painel monitora a saúde da coleta oficial e os acessos autenticados do SIOP GraphQL e da API do Portal. Ele não substitui nem atesta a validade de Certificado Digital A1 no navegador.
      </GlassPanel>

      {canManage && <GlassPanel className="p-gutter-lg flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-md">Portal da Transparência · API</h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Chave compartilhada neste gabinete. O dashboard continua usando os arquivos CSV oficiais; a API complementa detalhes de documentos consultados.</p>
          </div>
          <SpatialButton variant="primary" type="button" disabled={loading || portalApi.credential !== "configured" || !portalApi.revision} onClick={() => void handleTestPortal()} className="px-4 py-2 rounded bg-light-primary-container text-light-on-primary-container text-label-sm disabled:opacity-50">Testar conexão do Portal</SpatialButton>
        </div>
        <div role="status" className="rounded-md atomic-border bg-light-surface-variant/50 p-3 text-body-sm dark:bg-dark-surface-variant/50">
          <strong>{!healthLoaded ? "Consultando a chave do gabinete…" : portalApi.credential === "configured" ? "Chave do Portal salva para este gabinete" : portalApi.credential === "not_configured" ? "Nenhuma chave do Portal cadastrada" : "Não foi possível confirmar a chave do Portal"}</strong>
          <p className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">A chave salva não é exibida novamente. O campo vazio serve para substituí-la.</p>
          {portalTest && <p className="mt-2">Último teste nesta sessão: <strong>{ATTEMPT_STATUS_LABELS[portalTest.status] || portalTest.status}</strong> em {new Date(portalTest.checkedAt).toLocaleString("pt-BR")}</p>}
          {portalTest?.status === "provider_rejected" && <p className="mt-2 text-light-error dark:text-dark-error">A API recusou esta chave. Confira se ela está ativa ou solicite uma nova no <a className="underline" href="https://portaldatransparencia.gov.br/api-de-dados/cadastrar-email" target="_blank" rel="noopener noreferrer">cadastro oficial do Portal</a>; depois substitua a chave aqui.</p>}
          {portalTest?.status === "rate_limited" && <p className="mt-2">Aguarde a liberação da chave pelo Portal antes de testar novamente. O dashboard continua usando os CSVs públicos.</p>}
        </div>
        <form onSubmit={(e) => void handleSavePortal(e)} className="flex flex-col gap-3">
          <label htmlFor="portal-api-key" className="text-label-sm font-semibold">Chave da API do Portal da Transparência</label>
          <input id="portal-api-key" type="password" required minLength={20} value={portalKey} disabled={loading} autoComplete="new-password" onChange={(e) => setPortalKey(e.target.value)} placeholder="Cole a chave fornecida pelo Portal" className="min-w-0 rounded-md border border-light-outline-variant bg-light-surface px-3 py-2 font-mono text-mono-sm focus-visible:outline-2 focus-visible:outline-light-primary dark:border-dark-outline-variant dark:bg-dark-surface dark:focus-visible:outline-dark-primary" />
          <div className="flex flex-wrap gap-2">
            <SpatialButton variant="primary" type="submit" disabled={loading || portalKey.trim().length < 20} className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm disabled:opacity-50">Salvar chave do Portal</SpatialButton>
            <SpatialButton variant="outline" type="button" disabled={loading || portalApi.credential !== "configured"} onClick={(e) => void handleSavePortal(e, true)} className="px-4 py-2 rounded bg-light-surface-variant text-light-error text-label-sm disabled:opacity-50 dark:bg-dark-surface-variant dark:text-dark-error">Remover chave</SpatialButton>
          </div>
        </form>
      </GlassPanel>}

      {/* SIOP GraphQL Credentials & Connection Test */}
      {canManage && (
        <GlassPanel className="p-gutter-lg flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-title-md">
                Minha credencial SIOP GraphQL
              </h2>
              <p className="text-body-sm text-light-on-surface-variant">
                O acesso SIOP fica vinculado à sua conta neste gabinete. Cada membro com permissão de integração cadastra o próprio acesso.
              </p>
              <p className="text-body-sm text-light-on-surface-variant">
                Intervalo mínimo de 60 segundos entre testes de conexão.
              </p>
            </div>
            <SpatialButton variant="primary"
              type="button"
              disabled={loading || !graphqlRevision}
              onClick={() => void handleTestConnection()}
              className="px-4 py-2 rounded bg-light-primary-container text-light-on-primary-container text-label-sm disabled:opacity-50"
            >
              Testar Conexão SIOP GraphQL
            </SpatialButton>
          </div>

          <div role="status" className="rounded-md atomic-border bg-light-surface-variant/50 p-3 text-body-sm dark:bg-dark-surface-variant/50">
            <strong>{!healthLoaded ? "Consultando a credencial desta conta…" : sources.find(item => item.source === "siop_graphql")?.credential === "configured" ? "Credencial SIOP salva nesta conta" : sources.find(item => item.source === "siop_graphql")?.credential === "not_configured" ? "Esta conta ainda não possui credencial SIOP configurada" : "Não foi possível confirmar a credencial desta conta"}</strong>
            <p className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">Senha e token salvos não são exibidos novamente. Os campos vazios servem para substituir a credencial; não indicam perda do cadastro.</p>
            <p className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">A coleta agendada usa fontes públicas. A atualização manual das emendas usa o acesso SIOP da conta logada.</p>
            {hasPermission("orcamento.emendas.read") && <Link href="/dashboard" className="mt-2 inline-block font-semibold text-light-primary underline dark:text-dark-primary">Atualizar emendas no Dashboard</Link>}
          </div>

          {testResult && (
            <div className="p-3 rounded bg-light-secondary-container/30 text-body-sm">
              Resultado do teste ao vivo:{" "}
              <strong>{ATTEMPT_STATUS_LABELS[testResult.status] || testResult.status}</strong> em{" "}
              {new Date(testResult.checkedAt).toLocaleString("pt-BR")}
            </div>
          )}

          <form onSubmit={(e) => void handleSaveCredentials(e)} className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-3 items-center">
              <select
                value={method}
                disabled={loading}
                aria-label="Método de acesso SIOP"
                onChange={(e) => setMethod(e.target.value as "token" | "login" | "clear")}
                className="w-full min-w-0 max-w-full sm:w-auto px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
              >
                <option value="token">Informar Token SIOP</option>
                <option value="login">Informar CPF + Senha SIOP</option>
                <option value="clear" disabled={!graphqlRevision}>
                  Limpar credencial protegida {!graphqlRevision ? "(requer modo autenticado)" : ""}
                </option>
              </select>
            </div>

            {method === "token" && (
              <input
                type="password"
                required
                minLength={20}
                value={siopToken}
                disabled={loading}
                aria-label="Novo token SIOP"
                autoComplete="new-password"
                onChange={(e) => setSiopToken(e.target.value)}
                placeholder="Cole o token SIOP GraphQL (mínimo 20 caracteres)"
                className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm"
              />
            )}

            {method === "login" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={siopCpf}
                  disabled={loading}
                  aria-label="CPF do SIOP"
                  autoComplete="off"
                  onChange={(e) => setSiopCpf(e.target.value)}
                  placeholder="CPF (apenas dígitos ou formatado)"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-body-sm"
                />
                <input
                  type="password"
                  required
                  value={siopPassword}
                  disabled={loading}
                  aria-label="Nova senha SIOP"
                  autoComplete="new-password"
                  onChange={(e) => setSiopPassword(e.target.value)}
                  placeholder="Senha SIOP"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant text-body-sm"
                />
              </div>
            )}

            <SpatialButton variant="primary"
              type="submit"
              disabled={loading || (method === "clear" && !graphqlRevision)}
              className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm self-start disabled:opacity-50"
            >
              Salvar Configuração Protegida
            </SpatialButton>
          </form>
        </GlassPanel>
      )}
    </div>
  );
}
