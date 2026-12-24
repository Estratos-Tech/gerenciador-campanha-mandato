"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { useMandato } from "./MandatoProvider";
import { firstBudgetYear, initialSummaryFilters, type BudgetFirstRead } from "@/lib/budget-first-read";

const subscribe = () => () => {};
const format = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const metrics: Record<string, string> = { budget: "Dotação atual", indications: "Indicações", committed: "Empenhado", paid: "Pago" };
const coverage = { confirmed: "Confirmado", partial: "Parcial", unavailable: "Indisponível", conflict: "Em conflito" };

export function BudgetFirstPage({ first, children }: { first: BudgetFirstRead; children: ReactNode }) {
  const { user, authReady, accessLoading, accessError, accessContext, navigationContext, sessionRevoked, supportToken } = useMandato();
  const initialDocument = useSyncExternalStore(subscribe, () => false, () => true);
  const [opening, setOpening] = useState(initialDocument);
  const restoring = !authReady || (accessLoading && user?.uid === first.uid);
  useEffect(() => { if (!restoring) setOpening(false); }, [restoring]);
  const state = useMemo(() => {
    if (sessionRevoked || supportToken || user?.uid !== first.uid || accessContext?.workspace?.tenantId !== first.tenant ||
        navigationContext?.tenantId !== first.tenant || navigationContext.policyRevision !== first.policy ||
        navigationContext.memberRevision !== first.member || !navigationContext.effectivePermissionIds.includes("orcamento.emendas.read") ||
        !navigationContext.destinationIds.includes(first.mode === "dashboard" ? "budget.dashboard" : "budget.amendments")) return undefined;
    const seed = new QueryClient();
    const scope = ["amendments", first.uid, first.tenant, first.policy, first.member];
    const dataScope = [...scope, first.context.identityKey];
    const stamp = { updatedAt: first.checkedAt };
    seed.setQueryData([...scope, "context", "saved"], first.context, stamp);
    seed.setQueryData(first.mode === "dashboard" ? [...dataScope, "dashboard", Number(firstBudgetYear)] :
      [...dataScope, "summaries", firstBudgetYear, initialSummaryFilters, 1], first.data, stamp);
    if (first.mode === "dashboard" && first.housePosition) {
      seed.setQueryData([...dataScope, "housePosition", Number(firstBudgetYear)], first.housePosition, stamp);
    }
    const result = dehydrate(seed);
    seed.clear();
    return result;
  }, [first, user, accessContext, navigationContext, sessionRevoked, supportToken]);
  if (opening && restoring && !sessionRevoked && !accessError && !supportToken) return <main className="mx-auto max-w-6xl p-gutter-lg">
    <h1 className="text-title-lg">{first.mode === "dashboard" ? "Dashboard Executivo" : "Consulta de Emendas"} · {firstBudgetYear}</h1>
    {first.mode === "dashboard" ? first.data.cacheStatus === "miss" ? <p>Retrato indisponível para este exercício.</p> :
      <dl className="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">{first.data.executiveSummary.metrics.filter(m => metrics[m.key]).map(m =>
        <div key={m.key} className="rounded-lg border p-gutter-md"><dt>{metrics[m.key]}</dt><dd>{m.amount == null ? "Não informado" : format.format(m.amount)} · {coverage[m.coverage]}</dd></div>)}</dl> :
      <section><p>{first.data.snapshots.some(s => s.cacheStatus === "miss") ? "Retrato indisponível para este exercício." : `${first.data.matched} emendas individuais no recorte`}</p><ul>{first.data.rows.map(row =>
        <li key={row.code} className="rounded-lg border p-gutter-md"><strong>{row.code}</strong> · {row.beneficiary} · {row.status}</li>)}</ul></section>}
    {(first.mode === "dashboard" ? [first.data] : first.data.snapshots).map((snapshot, i) =>
      <p key={i} className="text-body-sm">{snapshot.generatedAt ? `Retrato de ${new Date(snapshot.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}
        {snapshot.partial ? " · Cobertura parcial" : ""}{snapshot.stale ? " · Atualização pendente" : ""}</p>)}
  </main>;
  return <HydrationBoundary state={state}>{children}</HydrationBoundary>;
}
