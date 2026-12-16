"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRegisterPageRefresh } from "@/components/PageRefreshProvider";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, FileText, RefreshCw, Search } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { amendmentErrorMessage, amendmentsCall, type AmendmentContext, type AmendmentDetails, type AmendmentRefreshProgress, type AmendmentSearch, type CollectiveDocuments, type CollectiveSnapshot } from "@/lib/backend/amendments";
import { money } from "@/lib/budgetDashboardData";

import { LegacyCardSkeleton } from "./LegacyCardSkeleton";
import { AmendmentConsultationCard, AmendmentConsultationTable, type ListedAmendment as Listed } from "./AmendmentConsultationResults";

type TrackingList = { items: { amendment: string }[]; unavailableYears: number[] };
const rpOptions = ["RP6", "RP3", "RP5", "RP7", "RP8", "RP9"];
type SummaryPage = { rows:Listed[]; total:number; matched:number; budget:number|null; page:number; ufs:string[]; municipalities:string[];
  organs:{key:string;name:string;year:number}[];snapshots:(Pick<AmendmentSearch,"generatedAt"|"partial"|"stale"|"cacheStatus"|"sources">&{year:number})[] };
const fromCollective = (row: CollectiveSnapshot["rows"][number], year: number): Listed => ({
  code: row.amendment, year, rp: row.type, status: row.normalizedRecord.status || "Situação não informada",
  beneficiary: row.beneficiary || "Beneficiário não informado", municipality: row.municipality, uf: row.uf,
  budget: null, indicated: row.indicated, committed: row.committed, paid: row.paid,
  program: "Vínculo coletivo", conflict: false, collective: true, source: row.source,
});
const label = (value: number | null) => value === null ? "Não informado" : money(value);
const inputClass = "rounded-md border border-light-outline-variant bg-light-surface px-3 py-2 text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-on-surface";
const buttonClass = "rounded-md border border-light-outline-variant bg-light-surface px-3 py-2 text-label-sm text-light-primary hover:bg-light-primary-container/30 disabled:opacity-50 dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-primary";

function useScope() {
  const { user, accessContext, navigationContext } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId ?? "";
  const scope = ["amendments", user?.uid, tenantId, navigationContext?.policyRevision, navigationContext?.memberRevision];
  const context = useQuery({ queryKey: [...scope, "context","saved"], enabled: Boolean(tenantId), staleTime: 5 * 60_000,
    queryFn: () => amendmentsCall<AmendmentContext>(tenantId, "context",{savedOnly:true}) });
  return { tenantId, scope, dataScope: [...scope, context.data?.identityKey], context };
}

export function ConsultaEmendasConnectedView() {
  const { fiscalYear, hasPermission, sessionRevoked, showToast } = useMandato();
  const { tenantId, scope, dataScope, context } = useScope();
  const queryClient = useQueryClient();
  const [selectedYears, setSelectedYears] = useState<number[]>([Number(fiscalYear)]);
  const [rp, setRp] = useState("RP6");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [selectedUfs, setSelectedUfs] = useState<string[]>([]);
  const [selectedMunicipalities, setSelectedMunicipalities] = useState<string[]>([]);
  const [program, setProgram] = useState("");
  const [organ, setOrgan] = useState("");
  const [onlyTracked, setOnlyTracked] = useState(false);
  const [onlyConflict, setOnlyConflict] = useState(false);
  const [view, setView] = useState<"cards" | "table">("cards");
  const [advanced, setAdvanced] = useState(true);
  const [page, setPage] = useState(1);
  const [expandedCodes, setExpandedCodes] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const [refreshStage, setRefreshStage] = useState<{ index: number; total: number; year: number } | null>(null);
  const refreshLock = useRef(false);
  useEffect(() => {
    setSelectedYears([Number(fiscalYear)]);
    setPage(1);
  }, [fiscalYear]);
  const refreshProgressKey = [...dataScope, "refreshProgress"];
  const refreshProgress = useQuery({ queryKey: refreshProgressKey, enabled: Boolean(tenantId && context.data),
    queryFn: () => amendmentsCall<AmendmentRefreshProgress>(tenantId, "refreshProgress"),
    refetchInterval: query => refreshing || query.state.data?.refreshing ? 1500 : false,
    refetchOnWindowFocus: true });
  const collectionActive = refreshing || refreshProgress.data?.refreshing === true;
  const previousCollection = useRef(false);
  useEffect(() => {
    if (previousCollection.current && !collectionActive) void queryClient.invalidateQueries({ queryKey: ["amendments"] });
    previousCollection.current = collectionActive;
  }, [collectionActive, queryClient, tenantId]);
  const allowed = Boolean(selectedYears.length && selectedYears.every(year => context.data?.years.includes(year)));
  const yearsKey=selectedYears.join(",");
  const collective = useQuery({ queryKey: [...dataScope, "collective-years", yearsKey], enabled: Boolean(tenantId && allowed && rp !== "RP6"), staleTime: 60 * 60_000,
    queryFn: () => Promise.all(selectedYears.map(year => amendmentsCall<CollectiveSnapshot>(tenantId, "collectiveSnapshot", { filter: { year } }))) });
  const tracking = useQuery({ queryKey: [...dataScope, "trackedList","references"], enabled: Boolean(tenantId && context.data), staleTime: 60_000,
    queryFn: () => amendmentsCall<TrackingList>(tenantId, "trackedList",{savedOnly:true}) });
  const trackedCodes = useMemo(() => new Set(tracking.data?.items.map(item => item.amendment) ?? []), [tracking.data]);
  const filters=useMemo(()=>({query,status,program,organ,ufs:selectedUfs,municipalities:selectedMunicipalities,
    onlyConflict,tracked:onlyTracked?[...trackedCodes]:null}),[query,status,program,organ,selectedUfs,selectedMunicipalities,onlyConflict,onlyTracked,trackedCodes]);
  const pageOptions=(n:number)=>({queryKey:[...dataScope,"summaries",yearsKey,filters,n],staleTime:15*60_000,
    queryFn:()=>amendmentsCall<SummaryPage>(tenantId,"searchSummaries",{years:selectedYears,page:n,filter:filters})});
  const individual=useQuery({...pageOptions(page),enabled:!!tenantId && allowed && rp==="RP6" && (!onlyTracked||tracking.isSuccess)});
  useEffect(()=>{
    if(!allowed || rp!=="RP6" || !individual.data || individual.data.page*20>=individual.data.matched)return;
    const connection=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
    if(connection?.saveData || connection?.effectiveType?.endsWith("2g"))return;
    const next=pageOptions(individual.data.page+1);
    const timer=window.setTimeout(()=>void queryClient.prefetchQuery(next),200);
    return ()=>window.clearTimeout(timer);
  },[allowed,rp,individual.data,queryClient,yearsKey,filters]);
  const rows = useMemo(() => rp === "RP6" ? individual.data?.rows ?? []
    : (collective.data ?? []).flatMap(snapshot => {
      const groups = new Map<string, CollectiveSnapshot["rows"]>();
      for (const item of snapshot.rows.filter(item => item.type === rp)) groups.set(item.amendment, [...(groups.get(item.amendment) ?? []), item]);
      return [...groups.values()].map(group => {
        const result = fromCollective(group[0], snapshot.year);
        result.partial = snapshot.partial;
        result.collectiveRecords = group.map(item => ({
          ...item.normalizedRecord, id:item.id, source:item.source, beneficiary:item.beneficiary,
          beneficiaryDocument:item.beneficiaryDocument || item.normalizedRecord.beneficiaryDocument,
          municipality:item.municipality, uf:item.uf, date:item.date, amount:null,
          status:item.normalizedRecord.status || "", detail:item.normalizedRecord.detail || "",
        }));
        if (group.length > 1) return { ...result, beneficiary: `${group.length} vínculos publicados`, indicated: null, committed: null, paid: null };
        return result;
      });
    }),
    [rp, individual.data, collective.data]);
  const organs = individual.data?.organs ?? [];
  const filtered = useMemo(() => rp==="RP6"?rows:rows.filter(row => {
    const text = [row.code, row.beneficiary, row.program, row.municipality, row.uf, ...(row.raw?.rows.map(record => `${record.beneficiaryDocument ?? ""} ${record.detail} ${record.beneficiary}`) ?? [])].join(" ").toLocaleLowerCase("pt-BR");
    return (!query.trim() || text.includes(query.trim().toLocaleLowerCase("pt-BR"))) &&
      (status === "all" || (status === "paid" ? row.paid !== null && row.paid > 0 :
        status === "committed" ? row.committed !== null && row.committed > 0 : row.status.toLocaleLowerCase("pt-BR").includes(status))) &&
      (!selectedUfs.length || selectedUfs.includes(row.uf)) &&
      (!selectedMunicipalities.length || selectedMunicipalities.includes(`${row.municipality} · ${row.uf}`)) &&
      (!program || row.program.toLocaleLowerCase("pt-BR").includes(program.trim().toLocaleLowerCase("pt-BR"))) &&
      !organ &&
      (!onlyTracked || trackedCodes.has(row.code)) && (!onlyConflict || row.conflict);
  }), [rp, rows, query, status, selectedUfs, selectedMunicipalities, program, organ, onlyTracked, onlyConflict, trackedCodes]);
  const loading=context.isPending || allowed && (rp==="RP6"?individual.isPending && !(onlyTracked&&tracking.isError):collective.isPending);
  const error=context.error ?? (rp==="RP6"?individual.error ?? (onlyTracked?tracking.error:null):collective.error);
  const snapshots=rp==="RP6"?individual.data?.snapshots:collective.data;
  const miss=snapshots?.some(s=>s.cacheStatus==="miss");
  const partial=snapshots?.some(s=>s.partial || ("stale" in s && s.stale));
  async function refreshSources() {
    if (refreshLock.current || collectionActive || !allowed) return;
    refreshLock.current = true;
    setRefreshing(true); setRefreshError("");
    queryClient.setQueryData<AmendmentRefreshProgress>(refreshProgressKey, { refreshing: true, progress: null });
    try {
      for (const [index, year] of selectedYears.entries()) {
        setRefreshStage({ index: index + 1, total: selectedYears.length, year });
        queryClient.setQueryData<AmendmentRefreshProgress>(refreshProgressKey, { refreshing: true, progress: null });
        await amendmentsCall(tenantId, "sync", { year });
      }
      await queryClient.invalidateQueries({ queryKey: ["amendments"] });
      const latest = await refreshProgress.refetch();
      if (latest.data?.refreshing) showToast("Coleta em andamento. Acompanhe as etapas nesta página.", "info");
      else if (latest.data?.progress?.status === "complete") showToast("Coleta concluída. Confira a cobertura das fontes no novo retrato.", "info");
    } catch (cause) { setRefreshError(cause instanceof Error ? cause.message : "Não foi possível atualizar as fontes."); }
    finally { refreshLock.current = false; setRefreshing(false); setRefreshStage(null); void refreshProgress.refetch(); }
  }
  const progress = refreshProgress.data?.progress;
  useRegisterPageRefresh({
    refresh: async () => {
      if (hasPermission("gabinete.integracoes.manage")) await refreshSources();
      else await queryClient.invalidateQueries({ queryKey: ["amendments"] });
    },
    busy: collectionActive,
    disabled: !allowed || loading,
    detail: progress?.status === "running"
      ? `Exercício ${progress.year ?? refreshStage?.year ?? fiscalYear} · ${progress.statusLabel || "Consultando fontes"} · ${progress.source}`
      : "Preparando atualização do retrato…",
    completed: progress?.status === "running" ? progress.completed : null,
    total: progress?.status === "running" ? progress.total : null,
  });
  async function toggleTracking(row: Listed) {
    try {
      await amendmentsCall(tenantId, "trackAmendment", { amendment: row.code, active: !trackedCodes.has(row.code) });
      await queryClient.invalidateQueries({ queryKey: [...dataScope, "trackedList"] });
      showToast("Acompanhamento atualizado.", "success");
    } catch (cause) { showToast(cause instanceof Error ? cause.message : "Não foi possível alterar o acompanhamento.", "warning"); }
  }

  const pageSize = 20;
  const count=rp==="RP6"?(individual.data?.matched??0):filtered.length;
  const total=rp==="RP6"?(individual.data?.total??0):rows.length;
  const pages=Math.max(1,Math.ceil(count/pageSize));
  const activePage=rp==="RP6"?individual.data?.page??page:Math.min(page,pages);
  const visibleRows=rp==="RP6"?filtered:filtered.slice((activePage-1)*pageSize,activePage*pageSize);
  const totalBudget=rp==="RP6"?individual.data?.budget??null:filtered.length && filtered.every(row=>row.budget!==null)?filtered.reduce((sum,row)=>sum+row.budget!,0):null;
  const activeFilters = Number(Boolean(query)) + selectedUfs.length + selectedMunicipalities.length + Number(Boolean(program)) + Number(Boolean(organ)) + Number(onlyTracked) + Number(onlyConflict) + Number(status !== "all");
  const ufs = rp==="RP6"?individual.data?.ufs??[]:[...new Set(rows.map(row => row.uf).filter(Boolean))].sort();
  const municipalities = rp==="RP6"?individual.data?.municipalities??[]:[...new Set(rows.filter(row => row.municipality).map(row => `${row.municipality} · ${row.uf}`))].sort();
  function clearFilters() {
    setQuery(""); setStatus("all"); setSelectedUfs([]); setSelectedMunicipalities([]);
    setProgram(""); setOrgan(""); setOnlyTracked(false); setOnlyConflict(false); setPage(1);
  }
  if (sessionRevoked || !hasPermission("orcamento.emendas.read") || ["permission-denied","unauthenticated"].includes((error as {code?:string})?.code ?? "")) {
    return <p role="alert">Acesso à consulta de emendas indisponível.</p>;
  }
  return <div className="flex flex-col gap-gutter-lg min-w-0" onChange={() => setPage(1)}>
    <div className="flex flex-wrap items-end justify-between gap-4"><PageHeader title="Emenda por emenda" description="Classificação e programa, valores da emenda, leitura contextual e propostas e beneficiários publicados nas fontes." /><GlassPanel className="flex max-w-full flex-wrap items-center gap-4 px-4 py-2.5"><div><span className="block text-label-sm uppercase text-light-outline dark:text-dark-outline">Total filtrado</span><strong className="font-headline text-title-md tabular-nums">{count} de {total} emendas</strong></div><div className="border-l border-light-outline-variant pl-4 dark:border-dark-outline-variant"><span className="block text-label-sm uppercase text-light-outline dark:text-dark-outline">Dotação selecionada</span><strong className="font-headline text-title-md tabular-nums text-light-primary dark:text-dark-primary">{totalBudget === null ? "Sem total confirmado" : money(totalBudget)}</strong></div></GlassPanel></div>
    <GlassPanel className="p-gutter-md flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 basis-64 flex-1"><span className="sr-only">Buscar emendas</span><Search className="absolute left-3 top-3 h-4 w-4 text-light-outline"/><input className={`${inputClass} w-full pl-9`} value={query} onChange={event => setQuery(event.target.value)} placeholder="Emenda, programa, proponente, CNPJ ou destinação…" /></label>
        <fieldset className="flex flex-wrap items-center gap-2 text-label-sm"><legend className="sr-only">Exercícios da consulta</legend><span>Exercícios</span>{(context.data?.years ?? selectedYears).map(year => <label key={year} className="flex items-center gap-1 rounded-full bg-light-surface-variant px-2 py-1 dark:bg-dark-surface-variant"><input type="checkbox" disabled={collectionActive} checked={selectedYears.includes(year)} onChange={event => setSelectedYears(current => event.target.checked ? [...current, year].sort((a, b) => b - a) : current.filter(item => item !== year))}/>{year}</label>)}</fieldset>
        <label className="text-label-sm">RP <select className={`${inputClass} ml-2`} value={rp} onChange={event => { setRp(event.target.value); setOrgan(""); setOnlyTracked(false); setOnlyConflict(false); }}>{rpOptions.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
        <label className="text-label-sm">Situação <select className={`${inputClass} ml-2`} value={status} onChange={event => setStatus(event.target.value)}><option value="all">Todas</option><option value="paid">Pago confirmado</option><option value="committed">Empenhado confirmado</option><option value="impedimento">Impedimento</option></select></label>
        <div className="flex gap-1" role="group" aria-label="Modo de exibição"><button type="button" className={buttonClass} aria-pressed={view === "cards"} onClick={() => { setView("cards"); setPage(1); }}>Cartões</button><button type="button" className={buttonClass} aria-pressed={view === "table"} onClick={() => { setView("table"); setPage(1); }}>Tabela (9 col.)</button></div>
      </div>
      <div className="flex flex-wrap items-center gap-3"><button type="button" className={buttonClass} aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>Filtros avançados ({activeFilters}) <ChevronDown className="inline h-4 w-4"/></button><button type="button" className={buttonClass} onClick={clearFilters}>Limpar filtros</button>{hasPermission("gabinete.integracoes.manage") && <button type="button" className={buttonClass} disabled={collectionActive || !allowed} onClick={() => void refreshSources()}><RefreshCw className={`mr-1 inline h-4 w-4 ${collectionActive ? "motion-safe:animate-spin" : ""}`}/>Atualizar fontes</button>}<span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{count} emendas no filtro</span></div>
      {collectionActive && <div role="status" aria-live="polite" className="rounded-lg border border-light-outline-variant bg-light-surface-variant/60 p-4 text-body-sm dark:border-dark-outline-variant dark:bg-dark-surface-variant/60">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>Coleta das fontes em andamento</strong><span className="tabular-nums text-label-sm">{refreshStage ? `Exercício ${refreshStage.index} de ${refreshStage.total} · ${refreshStage.year}` : refreshProgress.data?.progress?.year ? `Exercício ${refreshProgress.data.progress.year}` : "Gabinete"}</span></div>
        <p className="mt-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">{refreshProgress.data?.progress?.status === "running" ? `${refreshProgress.data.progress.statusLabel || "Consultando fontes"} · ${refreshProgress.data.progress.source}` : "Preparando coleta…"}</p>
        {refreshProgress.data?.progress?.status === "running" && <><div role="progressbar" aria-label="Etapas da coleta" aria-valuemin={0} aria-valuemax={refreshProgress.data.progress.total} aria-valuenow={refreshProgress.data.progress.completed} className="mt-3 h-2 overflow-hidden rounded-full bg-light-outline-variant dark:bg-dark-outline-variant"><div className="h-full rounded-full bg-light-primary transition-[width] duration-300 dark:bg-dark-primary" style={{ width: `${100 * refreshProgress.data.progress.completed / refreshProgress.data.progress.total}%` }}/></div><p className="mt-1 tabular-nums text-label-sm">{refreshProgress.data.progress.completed} de {refreshProgress.data.progress.total} etapas</p></>}
        {refreshProgress.isError && <p className="mt-2 text-light-error dark:text-dark-error">Progresso temporariamente indisponível. A coleta pode continuar em segundo plano.</p>}
      </div>}
      {advanced && <div className="grid gap-3 border-t border-light-outline-variant pt-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-dark-outline-variant">
        <fieldset className="rounded-md border border-light-outline-variant bg-light-surface-variant/40 p-3 dark:border-dark-outline-variant dark:bg-dark-surface-variant/40"><legend className="px-1 text-label-sm uppercase">Estados inteiros</legend><div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">{ufs.map(item => <label key={item} className="flex items-center gap-1 text-body-sm"><input type="checkbox" checked={selectedUfs.includes(item)} onChange={event => setSelectedUfs(current => event.target.checked ? [...current, item] : current.filter(value => value !== item))}/>{item}</label>)}{!ufs.length && <span className="text-label-sm">Sem UF publicada no retrato.</span>}</div></fieldset>
        <fieldset className="rounded-md border border-light-outline-variant bg-light-surface-variant/40 p-3 dark:border-dark-outline-variant dark:bg-dark-surface-variant/40"><legend className="px-1 text-label-sm uppercase">Municípios / UF</legend><div className="max-h-32 space-y-1 overflow-y-auto">{municipalities.map(item => <label key={item} className="flex items-center gap-1 text-body-sm"><input type="checkbox" checked={selectedMunicipalities.includes(item)} onChange={event => setSelectedMunicipalities(current => event.target.checked ? [...current, item] : current.filter(value => value !== item))}/>{item}</label>)}{!municipalities.length && <span className="text-label-sm">Sem município publicado no retrato.</span>}</div></fieldset>
        <label className="text-label-sm">Programa<input className={`${inputClass} mt-1 w-full`} value={program} onChange={event => setProgram(event.target.value)} placeholder="Código ou nome"/></label>
        <label className="text-label-sm">Órgão orçamentário<select className={`${inputClass} mt-1 w-full`} value={organ} onChange={event => setOrgan(event.target.value)}><option value="">Todos</option>{organs.map(item => <option key={item.key} value={item.key}>{item.year} · {item.name}</option>)}</select></label>
        <label className="flex items-center gap-2 text-label-sm"><input type="checkbox" checked={onlyTracked} disabled={rp !== "RP6" || tracking.isError} onChange={event => setOnlyTracked(event.target.checked)}/>Em acompanhamento</label>
        <label className="flex items-center gap-2 text-label-sm"><input type="checkbox" checked={onlyConflict} disabled={rp !== "RP6"} onChange={event => setOnlyConflict(event.target.checked)}/>Com conflito registrado</label>
      </div>}
      {refreshError && <p role="alert" className="text-light-error dark:text-dark-error">{refreshError}</p>}
    </GlassPanel>
    {loading && <div className="legacy-emendaments" data-loading-skeleton="amendments"><p role="status" className="sr-only">Carregando retrato das emendas…</p><LegacyCardSkeleton/><LegacyCardSkeleton compact/></div>}
    {error && <GlassPanel className="p-gutter-lg"><p role="alert">{amendmentErrorMessage(error)}</p></GlassPanel>}
    {!loading && !error && !allowed && <GlassPanel className="p-gutter-lg"><p role="status">{selectedYears.length ? "Exercício não autorizado para este gabinete." : "Selecione ao menos um exercício para consultar."}</p></GlassPanel>}
    {!loading && !error && allowed && <>
      {(miss || partial) && <GlassPanel className="flex items-start gap-3 p-4 text-body-sm" ><AlertTriangle className="h-5 w-5 shrink-0 text-light-tertiary dark:text-dark-tertiary"/><div><strong>{miss ? "Retrato ainda não coletado" : "Cobertura incompleta"}</strong><p>{miss ? "Nenhuma posição materializada para este exercício. A ausência não confirma zero emendas." : "A fonte está parcial ou desatualizada; valores ausentes não equivalem a zero."}</p></div></GlassPanel>}
      {rp !== "RP6" && <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">RP coletivo: valores institucionais não são cota exclusiva do parlamentar. O retrato pode ter cobertura parcial.</p>}
      <details className="rounded-lg bg-light-surface/75 p-4 text-body-sm shadow-soft-premium atomic-border dark:bg-dark-surface/75"><summary className="cursor-pointer font-semibold">Fontes, cobertura e horário do retrato</summary><div className="mt-3 flex flex-col gap-2">{(snapshots ?? []).map((snapshot, index) => <div key={`${snapshot.year ?? selectedYears[index]}:${index}`} className="rounded-md bg-light-surface-variant/50 p-3 dark:bg-dark-surface-variant/50"><strong>Exercício {snapshot.year ?? selectedYears[index]}</strong><p>Retrato: {"generatedAt" in snapshot && snapshot.generatedAt ? new Date(snapshot.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "checkedAt" in snapshot && snapshot.checkedAt ? new Date(snapshot.checkedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "não informado"}</p>{snapshot.sources.map(source => <p key={source.source}>{source.source}: {source.status} · {source.message}</p>)}</div>)}</div></details>
      {filtered.length === 0 && <GlassPanel className="p-gutter-lg text-center"><p>Nenhuma emenda corresponde ao filtro carregado.</p></GlassPanel>}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-headline text-title-md">{count} emendas na consulta</h2>{selectedUfs.map(item => <Badge key={item} tone="primary">{item}</Badge>)}{selectedMunicipalities.map(item => <Badge key={item} tone="primary">{item}</Badge>)}</div>{view === "cards" && <div className="flex flex-wrap gap-2"><button className={buttonClass} onClick={() => setExpandedCodes(new Set(visibleRows.map(row => row.code)))}>Expandir todas</button><button className={buttonClass} onClick={() => setExpandedCodes(new Set())}>Recolher todas</button></div>}</div>
      {view === "cards" && <section className="flex flex-col gap-3" aria-label="Emendas consultadas">{visibleRows.map(row => <AmendmentConsultationCard key={`${row.code}:${row.rp}`} row={row} expanded={expandedCodes.has(row.code)} onExpandedChange={open => setExpandedCodes(current => { const next = new Set(current); if (open) next.add(row.code); else next.delete(row.code); return next; })} tracked={trackedCodes.has(row.code)} canTrack={hasPermission("orcamento.registros.write")} trackingDisabled={tracking.isPending || tracking.isError} onTrack={() => void toggleTracking(row)}/>)}</section>}
      {view === "table" && filtered.length > 0 && <GlassPanel className="overflow-hidden"><AmendmentConsultationTable rows={visibleRows}/></GlassPanel>}
      {filtered.length > 0 && <nav aria-label="Paginação das emendas" className="flex flex-wrap items-center justify-between gap-3 text-label-sm"><span>Mostrando {(activePage - 1) * pageSize + 1}–{Math.min(activePage * pageSize, count)} de {count} emendas · Página {activePage} de {pages}</span><div className="flex gap-2"><button className={buttonClass} disabled={activePage <= 1} onClick={() => setPage(activePage - 1)}>Anterior</button><button className={buttonClass} disabled={activePage >= pages} onClick={() => setPage(activePage + 1)}>Próxima</button></div></nav>}

    </>}
  </div>;
}

export function DetalheEmendaConnectedView() {
  const params = useSearchParams();
  const code = params.get("codigo") ?? "";
  const collective = rpOptions.filter(item => item !== "RP6").includes(params.get("rp") ?? "");
  const year = Number(code.slice(0, 4));
  const valid = /^\d{12}$/.test(code);
  const { hasPermission, showToast } = useMandato();
  const { tenantId, dataScope, context } = useScope();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const pendingNote = useRef<{ id: string; text: string } | null>(null);
  const [documentPage, setDocumentPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const allowed = valid && Boolean(context.data?.years.includes(year));
  const details = useQuery({ queryKey: [...dataScope, "details", code], enabled: Boolean(tenantId && allowed && !collective), staleTime: 5 * 60_000,
    queryFn: () => amendmentsCall<AmendmentDetails>(tenantId, "savedDetail", { filter: { year }, amendment: code }) });
  const documents = useQuery({ queryKey: [...dataScope, "collectiveDocuments", code, documentPage], enabled: Boolean(tenantId && allowed && collective), staleTime: 5 * 60_000,
    queryFn: () => amendmentsCall<CollectiveDocuments>(tenantId, "collectiveDocuments", { filter: { year, page: documentPage }, amendment: code }) });
  const tracked = useQuery({ queryKey: [...dataScope, "dossierTracking", code], enabled: Boolean(tenantId && allowed && !collective), staleTime: 60_000,
    queryFn: () => amendmentsCall<Record<string, unknown>>(tenantId, "dossierTracking", { amendment: code }) });
  const financialValue = (key: string) => details.data?.financial.metrics[key]?.coverage === "confirmed"
    ? details.data.financial.metrics[key].amount : null;
  async function saveNote() {
    if (!note.trim()) return;
    setSaving(true); setSaveError("");
    try {
      const operation = pendingNote.current?.text === note.trim() ? pendingNote.current : { id: crypto.randomUUID(), text: note.trim() };
      pendingNote.current = operation;
      await amendmentsCall(tenantId, "addTrackedNote", { amendment: code, text: operation.text, noteId: operation.id });
      pendingNote.current = null;
      setNote(""); await queryClient.invalidateQueries({ queryKey: [...dataScope, "dossierTracking", code] });
      showToast("Anotação registrada no acompanhamento.", "success");
    } catch (cause) { setSaveError(cause instanceof Error ? cause.message : "Não foi possível registrar a anotação."); }
    finally { setSaving(false); }
  }
  return <div className="flex flex-col gap-gutter-lg"><PageHeader eyebrow="Dossiê de emenda" title={valid ? `Emenda ${code}` : "Emenda não identificada"} description="Execução, fontes e registros do gabinete no exercício autorizado." />
    <Link href="/consulta-emendas" className="text-label-sm text-light-primary underline dark:text-dark-primary">← Voltar à consulta</Link>
    {!valid && <GlassPanel className="p-gutter-lg"><p role="alert">Informe um código oficial de 12 dígitos na consulta.</p></GlassPanel>}
    {valid && context.isPending && <GlassPanel className="p-gutter-lg"><p role="status">Conferindo o exercício autorizado…</p></GlassPanel>}
    {valid && context.isError && <GlassPanel className="p-gutter-lg"><p role="alert">{amendmentErrorMessage(context.error)}</p></GlassPanel>}
    {valid && !context.isPending && !context.isError && !allowed && <GlassPanel className="p-gutter-lg"><p role="alert">Emenda fora dos exercícios autorizados para este gabinete.</p></GlassPanel>}
    {allowed && collective && documents.isPending && <GlassPanel className="p-gutter-lg"><p role="status">Carregando documentos coletivos…</p></GlassPanel>}
    {allowed && collective && documents.isError && <GlassPanel className="p-gutter-lg"><p role="alert">{amendmentErrorMessage(documents.error)}</p></GlassPanel>}
    {allowed && collective && documents.data && <GlassPanel className="p-gutter-lg"><h2 className="font-headline text-title-md">Documentos da emenda coletiva</h2><p className="mt-2 text-body-sm">Vínculo institucional; nenhum valor representa cota pessoal do parlamentar ou crédito bancário.</p><div className="mt-4 flex flex-col gap-2">{documents.data.documents.map(item => <p key={item.document} className="rounded-md bg-light-surface-variant/50 p-3 font-mono text-body-sm dark:bg-dark-surface-variant/50">{item.document} · {item.phase || "Fase não informada"} · {item.date || "Data não informada"}</p>)}{documents.data.documents.length === 0 && <p>Nenhum documento publicado nesta página.</p>}</div><div className="mt-3 flex items-center gap-3 text-label-sm"><button type="button" className={buttonClass} disabled={documentPage <= 1} onClick={() => setDocumentPage(page => page - 1)}>Anterior</button><span>Página {documents.data.page}</span><button type="button" className={buttonClass} disabled={!documents.data.hasMore} onClick={() => setDocumentPage(page => page + 1)}>Próxima</button></div></GlassPanel>}
    {allowed && !collective && details.isPending && <GlassPanel className="p-gutter-lg"><p role="status">Carregando evidências da emenda…</p></GlassPanel>}
    {allowed && !collective && details.isError && <GlassPanel className="p-gutter-lg"><p role="alert">{amendmentErrorMessage(details.error)}</p><button type="button" className={buttonClass} onClick={() => void details.refetch()}>Tentar novamente</button></GlassPanel>}
    {details.data && <><div className="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">{[["Dotação LOA", financialValue("budget")], ["Indicado", financialValue("indications")], ["Empenhado", financialValue("committed")], ["Pago", financialValue("paid")]].map(([name, value]) => <GlassPanel key={String(name)} className="p-gutter-md"><span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">{name}</span><p className="mt-2 font-display text-headline-md tabular-nums">{label(value as number | null)}</p></GlassPanel>)}</div>
      <div className="grid gap-gutter-md lg:grid-cols-2"><GlassPanel className="p-gutter-lg"><h2 className="font-headline text-title-md">Registros das fontes</h2><div className="mt-4 flex flex-col gap-3">{details.data?.rows.map(item => <article key={`${item.source}:${item.id}`} className="rounded-md bg-light-surface-variant/50 p-3 text-body-sm dark:bg-dark-surface-variant/50"><div className="flex flex-wrap justify-between gap-2"><strong>{item.source}</strong><span>{item.date || "Data não informada"}</span></div><p>{item.status}</p><p>{item.detail}</p><p className="tabular-nums">Valor do registro: {label(item.amount)}</p></article>)}{details.data?.rows.length === 0 && <p>Nenhum registro individual disponível nesta consulta.</p>}</div></GlassPanel>
        <GlassPanel className="p-gutter-lg"><h2 className="font-headline text-title-md">Cobertura e proveniência</h2><div className="mt-4 flex flex-col gap-3 text-body-sm">{details.data?.sources.map(item => <p key={item.source}><strong>{item.source}</strong> · {item.status}<br/>{item.message}</p>)}{details.data?.provenance?.map(item => <p key={item.payloadHash} className="break-all"><FileText className="mr-1 inline h-4 w-4"/>{item.source} · SHA-256 {item.payloadHash}</p>)}</div></GlassPanel></div>
      {hasPermission("orcamento.registros.write") && <GlassPanel className="p-gutter-lg"><h2 className="font-headline text-title-md">Anotação interna</h2><p className="mt-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">A anotação fica no acompanhamento do gabinete e não altera registros oficiais.</p><textarea className={`${inputClass} mt-3 w-full`} rows={3} value={note} onChange={event => setNote(event.target.value)} aria-label="Nova anotação"/><div className="mt-3 flex items-center gap-3"><button type="button" className="rounded-md prime-gradient px-4 py-2 text-label-sm text-light-on-primary disabled:opacity-50" disabled={saving || !note.trim() || (tracked.data?.tracking as { active?: boolean } | undefined)?.active !== true} onClick={() => void saveNote()}>{saving ? "Salvando…" : "Registrar anotação"}</button>{tracked.isPending && <span className="text-label-sm">Carregando acompanhamento…</span>}</div>{tracked.data && (tracked.data.tracking as { active?: boolean } | undefined)?.active !== true && <p className="mt-2 text-label-sm">Ative o acompanhamento da emenda na consulta antes de registrar uma anotação.</p>}{saveError && <p role="alert" className="mt-2 text-light-error dark:text-dark-error">{saveError}</p>}</GlassPanel>}
    </>}
  </div>;
}
