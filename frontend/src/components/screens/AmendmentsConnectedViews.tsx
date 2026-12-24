"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { budgetSummaryOptions } from "@/lib/budget-query-options";

import { useEffect, useMemo, useRef, useState } from "react";
import type {SourceHealthData} from "@/components/OfficialSourceHealth";
import { useRegisterPageRefresh } from "@/components/PageRefreshProvider";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, FileText, RefreshCw, Search, SlidersHorizontal, X, LayoutGrid, List } from "lucide-react";
import { CheckboxDropdown } from "@/components/ui/DropdownPanel";
import { useAmendmentScope } from "@/components/useAmendmentScope";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { SpatialPagination } from "@/components/ui/SpatialPagination";
import { amendmentErrorMessage, amendmentsCall, isTemporaryAmendmentError, savedDetailQuery, type AmendmentDetails, type AmendmentRefreshProgress, type AmendmentSearch, type AmendmentRow, type CollectiveDocuments, type CollectiveSnapshot } from "@/lib/backend/amendments";
import { money } from "@/lib/budgetDashboardData";
import { isDisplayedAmendmentSource } from "@/lib/amendment-consultation";
import { BudgetPdfExportDialog } from "./BudgetPdfExportDialog";
import { legacyAmendment } from "@/lib/legacy-amendments/adapter";
import { prototypeAmendment } from "@/lib/legacy-amendments/amendment-prototype-model";
import { projectAmendmentReportTable } from "@/lib/legacy-amendments/amendment-report-table-model";

import { AmendmentConsultationCard, AmendmentConsultationTable, type ListedAmendment as Listed } from "./AmendmentConsultationResults";

type TrackingList = { items: { amendment: string }[]; unavailableYears: number[] };
type PortalDocumentDetail = { document:string; beneficiary:string; beneficiaryDocument:string; phase:string; date:string; amount:number|null; sourcePublishedAt?:string; finalBeneficiariesStatus:string; finalBeneficiariesMessage?:string; finalBeneficiaries:{id:string;name:string;document:string;amount:number|null;municipality:string;uf:string}[] };
const rpOptions = ["RP6", "RP3", "RP5", "RP7", "RP8", "RP9"];
export type SummaryPage = { rows:Listed[]; total:number; matched:number; budget:number|null; page:number; ufs:string[]; municipalities:string[];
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
const filterInputClass =
  "min-w-0 rounded-sm border border-light-outline-variant bg-light-surface-variant/60 px-3 py-2 text-body-sm text-light-on-surface placeholder:text-light-outline focus-visible:border-light-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:border-dark-outline-variant dark:bg-dark-surface-variant dark:text-dark-on-surface dark:placeholder:text-dark-outline dark:focus-visible:outline-dark-primary";
const filterChipClass =
  "inline-flex min-h-7 items-center gap-1.5 rounded-sm border px-2 py-1 text-label-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-light-primary dark:has-[:focus-visible]:outline-dark-primary";
const filterChip = (selected: boolean) =>
  filterChipClass +
  (selected
    ? " border-light-primary/20 bg-light-primary-container text-light-on-primary-container dark:border-dark-primary/20 dark:bg-dark-primary-container dark:text-dark-on-primary-container"
    : " border-light-outline-variant bg-light-surface text-light-on-surface-variant dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-on-surface-variant");

export function ConsultaEmendasConnectedView() {
  const { fiscalYear, hasPermission, sessionRevoked, showToast } = useMandato();
  const { tenantId, scope, dataScope, context } = useAmendmentScope();
  const queryClient = useQueryClient();
  const [selectedYears, setSelectedYears] = useState<number[]>([Number(fiscalYear)]);
  const [rp, setRp] = useState("RP6");
  const [query, setQuery] = useState("");
  const [searchText, setSearchText] = useState({ query: "", program: "" });
  const [status, setStatus] = useState("all");
  const [selectedUfs, setSelectedUfs] = useState<string[]>([]);
  const [selectedMunicipalities, setSelectedMunicipalities] = useState<string[]>([]);
  const [program, setProgram] = useState("");
  const [organ, setOrgan] = useState("");
  useEffect(() => {
    if (!query && !program) { setSearchText({query: "", program: ""}); return; }
    const timer = window.setTimeout(() => setSearchText({query, program}), 300);
    return () => window.clearTimeout(timer);
  }, [query, program]);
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
  const [trackingWrites, setTrackingWrites] = useState<Set<string>>(new Set());
  const trackingLocks = useRef(new Set<string>());
  const [trackingErrors, setTrackingErrors] = useState<Record<string,string>>({});
  const trackingScope = JSON.stringify(dataScope);
  const currentTrackingScope = useRef(trackingScope);
  currentTrackingScope.current = trackingScope;
  useEffect(() => { currentTrackingScope.current = trackingScope; return () => { currentTrackingScope.current = ""; }; }, [trackingScope]);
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
  const trackingKey = [...dataScope, "trackedList", "references"];
  const tracking = useQuery({ queryKey: trackingKey, enabled: Boolean(tenantId && context.data), staleTime: 60_000,
    queryFn: () => amendmentsCall<TrackingList>(tenantId, "trackedList",{savedOnly:true}) });
  const trackedCodes = useMemo(() => new Set(tracking.data?.items.map(item => item.amendment) ?? []), [tracking.data]);
  const filters=useMemo(()=>({query:searchText.query,status,program:searchText.program,organ,ufs:selectedUfs,municipalities:selectedMunicipalities,
    onlyConflict,tracked:onlyTracked?[...trackedCodes]:null}),[searchText,status,organ,selectedUfs,selectedMunicipalities,onlyConflict,onlyTracked,trackedCodes]);
  const pageOptions = (n: number) => budgetSummaryOptions(dataScope, tenantId, selectedYears, filters, n);
  const individual=useQuery({...pageOptions(page),enabled:!!tenantId && allowed && rp==="RP6" && query===searchText.query && program===searchText.program && (!onlyTracked||tracking.isSuccess)});
  useEffect(()=>{
    if(!allowed || rp!=="RP6" || !individual.data || query!==searchText.query || program!==searchText.program || individual.data.page*20>=individual.data.matched)return;
    const connection=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
    if(connection?.saveData || connection?.effectiveType?.endsWith("2g"))return;
    const next=pageOptions(individual.data.page+1);
    const timer=window.setTimeout(()=>void queryClient.prefetchQuery(next),200);
    return ()=>window.clearTimeout(timer);
  },[allowed,rp,individual.data,queryClient,yearsKey,filters,query,program,searchText]);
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
  const keepPortrait=Boolean((rp==="RP6"?individual.data:collective.data) && isTemporaryAmendmentError(error));
  const revalidating=rp==="RP6"?individual.isFetching && !!individual.data:collective.isFetching && !!collective.data;
  const snapshots=rp==="RP6"?individual.data?.snapshots:collective.data;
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
  const sourceHealth=useMemo<SourceHealthData|null>(()=>allowed?{
    snapshots:snapshots??[],loading,refreshing:collectionActive,error:!!error,
  }:null,[allowed,snapshots,loading,collectionActive,error]);
  useRegisterPageRefresh({
    sourceHealth,
    refresh: async () => {
      if (hasPermission("gabinete.integracoes.manage")) await refreshSources();
      else await queryClient.invalidateQueries({ queryKey: ["amendments"] });
    },
    busy: collectionActive,
    disabled: !allowed || loading,
    detail: refreshProgress.isError
      ? "Progresso temporariamente indisponível. A coleta pode continuar em segundo plano."
      : progress?.status === "running"
      ? `Exercício ${progress.year ?? refreshStage?.year ?? fiscalYear} · ${progress.statusLabel || "Consultando fontes"} · ${progress.source}`
      : "Preparando atualização do retrato…",
    completed: progress?.status === "running" ? progress.completed : null,
    total: progress?.status === "running" ? progress.total : null,
  });
  async function toggleTracking(row: Listed) {
    const lock = `${trackingScope}:${row.code}`;
    if (trackingLocks.current.has(lock) || tracking.isPending || tracking.isError) return;
    trackingLocks.current.add(lock);
    setTrackingErrors(current => {const next = {...current}; delete next[lock]; return next;});
    setTrackingWrites(current => new Set(current).add(lock));
    const active = !trackedCodes.has(row.code);
    try {
      const receipt = await amendmentsCall<{amendment:string;active:boolean;revision:number}>(tenantId, "trackAmendment", {amendment:row.code, active});
      if (currentTrackingScope.current !== trackingScope) return;
      if (!receipt || receipt.amendment !== row.code || receipt.active !== active || !Number.isSafeInteger(receipt.revision) || receipt.revision < 0)
        throw new Error("O serviço não confirmou a alteração do acompanhamento. Recarregue antes de tentar novamente.");
      await queryClient.cancelQueries({queryKey:trackingKey, exact:true});
      if (currentTrackingScope.current !== trackingScope) return;
      queryClient.setQueryData<TrackingList>(trackingKey, current => ({
        items: [...(current?.items ?? []).filter(item => item.amendment !== row.code), ...(receipt.active ? [{amendment:row.code}] : [])],
        unavailableYears: current?.unavailableYears ?? [],
      }));
      // Refresh other tracking surfaces on their next visit; the committed receipt updates this button now.
      void queryClient.invalidateQueries({queryKey:["amendmentTracking", tenantId]});
      void queryClient.invalidateQueries({queryKey:[...dataScope,"dossierTracking",row.code]});
      void queryClient.invalidateQueries({queryKey:trackingKey, exact:true, refetchType:"none"});
      showToast(receipt.active ? "Emenda adicionada ao acompanhamento." : "Emenda removida do acompanhamento.", "success");
    } catch (cause) {
      if (currentTrackingScope.current === trackingScope)
        setTrackingErrors(current => ({...current,[lock]:cause instanceof Error ? cause.message : "Não foi possível alterar o acompanhamento."}));
    } finally {
      trackingLocks.current.delete(lock);
      setTrackingWrites(current => { const next = new Set(current); next.delete(lock); return next; });
    }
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
  async function loadAmendmentTables() {
    if (!tenantId) throw new Error("Gabinete não identificado para exportação.");
    return Promise.all(visibleRows.map(async row => {
      const detail = row.collective ? null : await queryClient.fetchQuery(savedDetailQuery(tenantId, row.year, row.code, row.revision));
      const raw = detail?.row || row.raw || {
        amendment: row.code,
        rows: row.collectiveRecords || [],
        essential: { year: row.year, rp: row.rp, beneficiaries: [], totalPaid: null },
        paid: row.paid,
        committed: row.committed,
        paymentStatus: row.status,
        conflicts: [],
      };
      const projected = projectAmendmentReportTable(prototypeAmendment(legacyAmendment(raw)), row.code);
      return { code: row.code, headings: projected.headings, rows: projected.rows.map(item => item.cells) };
    }));
  }
  if (sessionRevoked || !hasPermission("orcamento.emendas.read") || ["permission-denied","unauthenticated"].includes((error as {code?:string})?.code ?? "")) {
    return <p role="alert">Acesso à consulta de emendas indisponível.</p>;
  }
  return <div className="flex flex-col gap-gutter-lg min-w-0" onChange={() => setPage(1)}>
    <div className="flex flex-wrap items-end justify-between gap-4"><PageHeader title="Consulta & Filtros de Emendas" description="Rastreamento de propostas, empenhos e ordens bancárias nas fontes oficiais." actions={<BudgetPdfExportDialog showTrigger={false} year={selectedYears[0] ?? Number(fiscalYear)} rows={visibleRows} loadAmendmentTables={loadAmendmentTables} disabled={!hasPermission("orcamento.relatorios.export")} filterSummary={`${rp} · ${count} emenda(s) filtrada(s)${status !== "all" ? ` · ${status}` : ""}${selectedUfs.length ? ` · ${selectedUfs.join(", ")}` : ""}`} />} /><GlassPanel className="flex max-w-full flex-wrap items-center gap-4 px-4 py-2.5"><div><span className="block text-label-sm uppercase text-light-outline dark:text-dark-outline">Total filtrado</span><strong className="font-headline text-title-md tabular-nums">{count} de {total} emendas</strong></div><div className="border-l border-light-outline-variant pl-4 dark:border-dark-outline-variant"><span className="block text-label-sm uppercase text-light-outline dark:text-dark-outline">Dotação selecionada</span><strong className="font-headline text-title-md tabular-nums text-light-primary dark:text-dark-primary">{totalBudget === null ? "Sem total confirmado" : money(totalBudget)}</strong></div></GlassPanel></div>
    <GlassPanel className="p-gutter-md flex flex-col gap-4">
      <div
        className="flex flex-wrap items-center gap-3"
        role="search"
        aria-label="Consulta e filtros de emendas"
      >
        <label className="relative min-w-0 basis-64 flex-1">
          <span className="sr-only">Buscar emendas</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline dark:text-dark-outline"
          />
          <input
            type="text"
            className={filterInputClass + " w-full pl-9"}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Emenda, programa, proponente, CNPJ ou destinação…"
          />
        </label>
        <select
          aria-label="RP"
          className={filterInputClass}
          value={rp}
          onChange={(event) => {
            setRp(event.target.value);
            setOrgan("");
            setOnlyTracked(false);
            setOnlyConflict(false);
          }}
        >
          {rpOptions.map((item) => (
            <option key={item} value={item}>
              {item === "RP6"
                ? "RP6 (Individual)"
                : item === "RP7"
                  ? "RP7 (Bancada)"
                  : item === "RP8"
                    ? "RP8 (Comissão)"
                    : item === "RP9"
                      ? "RP9 (Relator / Legado)"
                      : item}
            </option>
          ))}
        </select>
        <select
          aria-label="Situação"
          className={filterInputClass}
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="all">Situação · Todas</option>
          <option value="paid">Pago confirmado</option>
          <option value="committed">Empenhado confirmado</option>
          <option value="impedimento">Impedimento</option>
        </select>
        <div
          className="inline-flex max-w-full shrink-0 gap-1 rounded-sm border border-light-outline-variant bg-light-surface-variant p-1 dark:border-dark-outline-variant dark:bg-dark-surface-variant"
          role="group"
          aria-label="Modo de exibição"
        >
          {(["cards", "table"] as const).map((mode) => (
            <SpatialButton variant="primary"
              key={mode}
              type="button"
              aria-pressed={view === mode}
              onClick={() => {
                setView(mode);
                setPage(1);
              }}
              className={
                "inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-label-sm " +
                (view === mode
                  ? "bg-light-surface text-light-primary shadow-soft-btn dark:bg-dark-surface dark:text-dark-primary"
                  : "text-light-on-surface-variant hover:text-light-on-surface dark:text-dark-on-surface-variant dark:hover:text-dark-on-surface")
              }
            >
              {mode === "cards" ? (
                <LayoutGrid aria-hidden="true" size={14} />
              ) : (
                <List aria-hidden="true" size={14} />
              )}
              {mode === "cards" ? "Cartões" : "Tabela (9 col.)"}
            </SpatialButton>
          ))}
        </div>
        <SpatialButton variant="primary"
          type="button"
          className="inline-flex items-center gap-1.5 rounded-sm bg-light-primary-container px-3 py-2 text-label-sm text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container"
          aria-expanded={advanced}
          aria-controls="amendment-advanced-filters"
          aria-label={`Filtros avançados (${activeFilters})`}
          onClick={() => setAdvanced(!advanced)}
        >
          <SlidersHorizontal aria-hidden="true" size={16} />
          Avançado ({activeFilters})
          <ChevronDown aria-hidden="true" size={16} className={advanced ? "rotate-180" : ""} />
        </SpatialButton>
        <SpatialButton variant="outline"
          type="button"
          className="inline-flex items-center gap-1 rounded-sm px-2.5 py-2 text-label-sm text-light-outline hover:text-light-on-surface dark:text-dark-outline dark:hover:text-dark-on-surface"
          aria-label="Limpar filtros"
          onClick={clearFilters}
        >
          <X aria-hidden="true" size={16} />
          Limpar
        </SpatialButton>
      </div>
      {advanced && (
        <div
          id="amendment-advanced-filters"
          className="space-y-3 border-t border-light-outline-variant pt-3 dark:border-dark-outline-variant"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <CheckboxDropdown label="Exercícios" selected={selectedYears.map(String)} disabled={collectionActive}>
              <legend className="sr-only">Exercícios da consulta</legend>

              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                {(context.data?.years ?? selectedYears).map((year) => (
                  <label key={year} className={filterChip(selectedYears.includes(year))}>
                    <input
                      type="checkbox"
                      disabled={collectionActive}
                      checked={selectedYears.includes(year)}
                      onChange={(event) =>
                        setSelectedYears((current) =>
                          event.target.checked
                            ? [...current, year].sort((a, b) => b - a)
                            : current.filter((item) => item !== year),
                        )
                      }
                    />
                    {year}
                  </label>
                ))}
              </div>
            </CheckboxDropdown>
            <CheckboxDropdown label="Estados" selected={selectedUfs} searchable>
              <legend className="sr-only">Estados inteiros</legend>

              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                {ufs.map((item) => (
                  <label key={item} className={filterChip(selectedUfs.includes(item))}>
                    <input
                      type="checkbox"
                      checked={selectedUfs.includes(item)}
                      onChange={(event) =>
                        setSelectedUfs((current) =>
                          event.target.checked ? [...current, item] : current.filter((value) => value !== item),
                        )
                      }
                    />
                    {item}
                  </label>
                ))}
                {!ufs.length && (
                  <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Sem UF publicada no retrato.
                  </span>
                )}
              </div>
            </CheckboxDropdown>
            <CheckboxDropdown label="Municípios" selected={selectedMunicipalities} searchable>
              <legend className="sr-only">Municípios / UF</legend>

              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                {municipalities.map((item) => (
                  <label key={item} className={filterChip(selectedMunicipalities.includes(item))}>
                    <input
                      type="checkbox"
                      checked={selectedMunicipalities.includes(item)}
                      onChange={(event) =>
                        setSelectedMunicipalities((current) =>
                          event.target.checked ? [...current, item] : current.filter((value) => value !== item),
                        )
                      }
                    />
                    {item}
                  </label>
                ))}
                {!municipalities.length && (
                  <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Sem município publicado no retrato.
                  </span>
                )}
              </div>
            </CheckboxDropdown>
            <CheckboxDropdown label="Controles" selected={[...(onlyTracked?["Em acompanhamento"]:[]),...(onlyConflict?["Com conflito"]:[])]}>
              <legend className="sr-only">Acompanhamento e situações</legend>

              <div className="flex flex-wrap gap-1.5">
                <label className={filterChip(onlyTracked)}>
                  <input
                    type="checkbox"
                    checked={onlyTracked}
                    disabled={rp !== "RP6" || tracking.isError}
                    onChange={(event) => setOnlyTracked(event.target.checked)}
                  />
                  Em acompanhamento
                </label>
                <label className={filterChip(onlyConflict)}>
                  <input
                    type="checkbox"
                    checked={onlyConflict}
                    disabled={rp !== "RP6"}
                    onChange={(event) => setOnlyConflict(event.target.checked)}
                  />
                  Com conflito registrado
                </label>
              </div>
            </CheckboxDropdown>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-label-sm">
              Programa
              <input
                className={filterInputClass + " mt-1 w-full"}
                value={program}
                onChange={(event) => setProgram(event.target.value)}
                placeholder="Código ou nome"
              />
            </label>
            <label className="text-label-sm">
              Órgão orçamentário
              <select
                className={filterInputClass + " mt-1 w-full"}
                value={organ}
                onChange={(event) => setOrgan(event.target.value)}
              >
                <option value="">Todos</option>
                {organs.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.year} · {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 text-label-sm">
        <span role="status" className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {count} emendas no filtro
        </span>
        {hasPermission("gabinete.integracoes.manage") && (
          <SpatialButton variant="outline"
            type="button"
            className={buttonClass}
            disabled={collectionActive || !allowed}
            onClick={() => void refreshSources()}
          >
            <RefreshCw
              aria-hidden="true"
              className={`mr-1 inline h-4 w-4 ${collectionActive ? "motion-safe:animate-spin" : ""}`}
            />
            Atualizar fontes
          </SpatialButton>
        )}
      </div>
      {refreshError && (
        <p role="alert" className="text-light-error dark:text-dark-error">
          {refreshError}
        </p>
      )}
    </GlassPanel>
    {tracking.isError && !onlyTracked && <GlassPanel className="p-gutter-md"><p role="alert">Não foi possível consultar o acompanhamento.</p><SpatialButton variant="outline" className={buttonClass+" mt-2"} onClick={() => void tracking.refetch()}>Tentar consultar acompanhamento</SpatialButton></GlassPanel>}
    {loading && <LoadingIndicator>Carregando retrato das emendas…</LoadingIndicator>}
    {revalidating && <LoadingIndicator compact>Revalidando retrato salvo…</LoadingIndicator>}
    {error && <GlassPanel className="p-gutter-lg"><p role="alert">{amendmentErrorMessage(error)}{keepPortrait && " O retrato salvo foi preservado com sua data de atualização."}</p><SpatialButton variant="outline" className={buttonClass+" mt-2"} onClick={() => { void context.refetch(); if(rp==="RP6")void individual.refetch();else void collective.refetch(); }}>Tentar novamente</SpatialButton></GlassPanel>}
    {!loading && !error && !allowed && <GlassPanel className="p-gutter-lg"><p role="status">{selectedYears.length ? "Exercício não autorizado para este gabinete." : "Selecione ao menos um exercício para consultar."}</p></GlassPanel>}
    {!loading && (!error || keepPortrait) && allowed && <>
      {rp !== "RP6" && <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">RP coletivo: valores institucionais não são cota exclusiva do parlamentar. O retrato pode ter cobertura parcial.</p>}
      {filtered.length === 0 && <GlassPanel className="p-gutter-lg text-center"><p>Nenhuma emenda corresponde ao filtro carregado.</p></GlassPanel>}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-headline text-title-md">{count} emendas na consulta</h2>{selectedUfs.map(item => <Badge key={item} tone="primary">{item}</Badge>)}{selectedMunicipalities.map(item => <Badge key={item} tone="primary">{item}</Badge>)}</div>{view === "cards" && <div className="flex flex-wrap gap-2"><SpatialButton variant="outline" className={buttonClass} onClick={() => setExpandedCodes(new Set(visibleRows.map(row => row.code)))}>Expandir todas</SpatialButton><SpatialButton variant="outline" className={buttonClass} onClick={() => setExpandedCodes(new Set())}>Recolher todas</SpatialButton></div>}</div>
      {view === "cards" && <section className="flex flex-col gap-3" aria-label="Emendas consultadas">{visibleRows.map(row => <AmendmentConsultationCard key={`${row.code}:${row.rp}`} row={row} expanded={expandedCodes.has(row.code)} onExpandedChange={open => setExpandedCodes(current => { const next = new Set(current); if (open) next.add(row.code); else next.delete(row.code); return next; })} tracked={trackedCodes.has(row.code)} canTrack={hasPermission("orcamento.registros.write")} trackingDisabled={tracking.isPending || tracking.isError} trackingUnavailable={tracking.isError} trackingSaving={trackingWrites.has(`${trackingScope}:${row.code}`)} trackingError={trackingErrors[`${trackingScope}:${row.code}`]} onTrack={() => void toggleTracking(row)}/>)}</section>}
      {view === "table" && filtered.length > 0 && <GlassPanel className="overflow-hidden"><AmendmentConsultationTable rows={visibleRows}/></GlassPanel>}
      {filtered.length > 0 && <SpatialPagination
        label="Paginação das emendas"
        page={activePage}
        pages={pages}
        total={count}
        onPageChange={setPage}
        summary={`Mostrando ${(activePage - 1) * pageSize + 1}–${Math.min(activePage * pageSize, count)} de ${count} emendas · Página ${activePage} de ${pages}`}
      />}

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
  const { tenantId, dataScope, context } = useAmendmentScope();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const pendingNote = useRef<{ id: string; text: string } | null>(null);
  const [documentPage, setDocumentPage] = useState(1);
  const [selectedDocument, setSelectedDocument] = useState<string | null>(null);
  const [cardExpanded, setCardExpanded] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const allowed = valid && Boolean(context.data?.years.includes(year));
  const details = useQuery({ queryKey: [...dataScope, "details", code], enabled: Boolean(tenantId && allowed && !collective), staleTime: 5 * 60_000,
    queryFn: () => amendmentsCall<AmendmentDetails & { row: AmendmentRow; revision: string }>(tenantId, "savedDetail", { filter: { year }, amendment: code }) });
  const collectivePortrait = useQuery({ queryKey: [...dataScope, "collective-detail", year, code], enabled: Boolean(tenantId && allowed && collective), staleTime: 5 * 60_000,
    queryFn: () => amendmentsCall<CollectiveSnapshot>(tenantId, "collectiveSnapshot", { filter: { year } }) });
  const documents = useQuery({ queryKey: [...dataScope, "collectiveDocuments", code, documentPage], enabled: Boolean(tenantId && allowed && collective), staleTime: 5 * 60_000,
    queryFn: () => amendmentsCall<CollectiveDocuments>(tenantId, "collectiveDocuments", { filter: { year, page: documentPage }, amendment: code }) });
  const selectedDocumentDetail = useQuery({ queryKey: [...dataScope, "portalDocument", year, code, selectedDocument, collective ? documentPage : 0], enabled: Boolean(tenantId && allowed && selectedDocument), staleTime: 5 * 60_000,
    queryFn: () => amendmentsCall<PortalDocumentDetail>(tenantId, collective ? "collectiveExecutionDocument" : "executionDocument", { filter: { year, page: documentPage }, amendment: code, document: selectedDocument }) });
  const tracked = useQuery({ queryKey: [...dataScope, "dossierTracking", code], enabled: Boolean(tenantId && allowed && !collective), staleTime: 60_000,
    queryFn: () => amendmentsCall<Record<string, unknown>>(tenantId, "dossierTracking", { amendment: code }) });
  const cardRow = useMemo<Listed | null>(() => {
    if (collective) {
      const records = collectivePortrait.data?.rows.filter(item => item.amendment === code) ?? [];
      if (!records.length) return null;
      const result = fromCollective(records[0], year);
      result.partial = collectivePortrait.data?.partial;
      result.collectiveRecords = records.map(item => ({
        ...item.normalizedRecord,
        id: item.id,
        source: item.source,
        beneficiary: item.beneficiary,
        beneficiaryDocument: item.beneficiaryDocument || item.normalizedRecord.beneficiaryDocument,
        municipality: item.municipality,
        uf: item.uf,
        date: item.date,
        amount: null,
        status: item.normalizedRecord.status || "",
        detail: item.normalizedRecord.detail || "",
      }));
      if (records.length > 1) result.beneficiary = `${records.length} vínculos publicados`;
      return result;
    }
    const row = details.data?.row;
    if (!row) return null;
    const firstRecord = row.rows[0];
    const program = row.programIdentities?.map(item => item.name || item.code).filter(Boolean).join(" / ") || firstRecord?.budgetProgramName || "Programa não informado";
    return {
      code: row.amendment,
      year: row.essential.year,
      rp: row.essential.rp || "RP não informado",
      status: row.paymentStatus || "Situação não informada",
      beneficiary: row.essential.beneficiaries[0] || firstRecord?.beneficiary || "Beneficiário não informado",
      municipality: firstRecord?.municipality || "",
      uf: firstRecord?.uf || "",
      budget: row.financial?.metrics.budget?.amount ?? null,
      indicated: row.financial?.metrics.indications?.amount ?? null,
      committed: row.committed,
      paid: row.paid,
      program,
      conflict: row.conflicts.length > 0,
      collective: false,
      source: firstRecord?.source || "Retrato materializado",
      revision: details.data.revision,
      partial: details.data.sources.some(item => item.status !== "success" && item.status !== "ok"),
      raw: row,
    };
  }, [collective, collectivePortrait.data, code, details.data, year]);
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
    {valid && context.isPending && <GlassPanel className="p-gutter-lg"><LoadingIndicator>Conferindo o exercício autorizado…</LoadingIndicator></GlassPanel>}
    {valid && context.isError && <GlassPanel className="p-gutter-lg"><p role="alert">{amendmentErrorMessage(context.error)}</p></GlassPanel>}
    {valid && !context.isPending && !context.isError && !allowed && <GlassPanel className="p-gutter-lg"><p role="alert">Emenda fora dos exercícios autorizados para este gabinete.</p></GlassPanel>}
    {allowed && collective && documents.isPending && <GlassPanel className="p-gutter-lg"><LoadingIndicator>Carregando documentos coletivos…</LoadingIndicator></GlassPanel>}
    {allowed && collective && documents.isError && <GlassPanel className="p-gutter-lg"><p role="alert">{amendmentErrorMessage(documents.error)}</p></GlassPanel>}
    {allowed && collective && documents.data && <GlassPanel className="p-gutter-lg"><h2 className="font-headline text-title-md">Documentos da emenda coletiva</h2><p className="mt-2 text-body-sm">Vínculo institucional; nenhum valor representa cota pessoal do parlamentar ou crédito bancário.</p><div className="mt-4 flex flex-col gap-2">{documents.data.documents.map(item => <div key={item.document} className="rounded-md bg-light-surface-variant/50 p-3 text-body-sm dark:bg-dark-surface-variant/50"><p className="font-mono">{item.document} · {item.phase || "Fase não informada"} · {item.date || "Data não informada"}</p><SpatialButton variant="ghost" type="button" className="mt-2 font-semibold text-light-primary underline dark:text-dark-primary" onClick={() => setSelectedDocument(item.document)}>Ver detalhes do documento</SpatialButton></div>)}{documents.data.documents.length === 0 && <p>Nenhum documento publicado nesta página.</p>}</div><SpatialPagination label="Paginação dos documentos" page={documents.data.page} onPageChange={nextPage => { setSelectedDocument(null); setDocumentPage(nextPage); }} previousDisabled={documentPage <= 1} nextDisabled={!documents.data.hasMore} className="mt-3" /></GlassPanel>}
    {allowed && !collective && details.isPending && <GlassPanel className="p-gutter-lg"><LoadingIndicator>Carregando evidências da emenda…</LoadingIndicator></GlassPanel>}
    {allowed && !collective && details.isError && <GlassPanel className="p-gutter-lg"><p role="alert">{amendmentErrorMessage(details.error)}</p><SpatialButton variant="outline" type="button" className={buttonClass} onClick={() => void details.refetch()}>Tentar novamente</SpatialButton></GlassPanel>}
    {cardRow && <section aria-label={`Card da emenda ${code}`}>
      <AmendmentConsultationCard
        row={cardRow}
        expanded={cardExpanded}
        onExpandedChange={setCardExpanded}
        tracked={(tracked.data?.tracking as { active?: boolean } | undefined)?.active === true}
        canTrack={false}
        trackingDisabled={false}
        trackingUnavailable={false}
        onTrack={() => undefined}
      />
    </section>}
    {details.data && <>
      <div className="grid gap-gutter-md lg:grid-cols-2"><GlassPanel className="p-gutter-lg"><h2 className="font-headline text-title-md">Registros das fontes</h2><div className="mt-4 flex flex-col gap-3">{details.data?.rows.map(item => <article key={`${item.source}:${item.id}`} className="rounded-md bg-light-surface-variant/50 p-3 text-body-sm dark:bg-dark-surface-variant/50"><div className="flex flex-wrap justify-between gap-2"><strong>{item.source}</strong><span>{item.date || "Data não informada"}</span></div><p>{item.status}</p><p>{item.detail}</p><p className="tabular-nums">Valor do registro: {label(item.amount)}</p>{item.source === "transparencia" && item.documentCode && <SpatialButton variant="ghost" type="button" className="mt-2 font-semibold text-light-primary underline dark:text-dark-primary" onClick={() => setSelectedDocument(item.documentCode!)}>Ver detalhes do documento</SpatialButton>}</article>)}{details.data?.rows.length === 0 && <p>Nenhum registro individual disponível nesta consulta.</p>}</div></GlassPanel>
        <GlassPanel className="p-gutter-lg"><h2 className="font-headline text-title-md">Cobertura e proveniência</h2><div className="mt-4 flex flex-col gap-3 text-body-sm">{details.data?.sources.filter(item => isDisplayedAmendmentSource(item.source)).map(item => <p key={item.source}><strong>{item.source}</strong> · {item.status}<br/>{item.message}</p>)}{details.data?.provenance?.map(item => <p key={item.payloadHash} className="break-all"><FileText className="mr-1 inline h-4 w-4"/>{item.source} · SHA-256 {item.payloadHash}</p>)}</div></GlassPanel></div>
      {hasPermission("orcamento.registros.write") && <GlassPanel className="p-gutter-lg"><h2 className="font-headline text-title-md">Anotação interna</h2><p className="mt-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">A anotação fica no acompanhamento do gabinete e não altera registros oficiais.</p><textarea className={`${inputClass} mt-3 w-full`} rows={3} value={note} onChange={event => setNote(event.target.value)} aria-label="Nova anotação"/><div className="mt-3 flex items-center gap-3"><SpatialButton variant="primary" type="button" className="rounded-md prime-gradient px-4 py-2 text-label-sm text-light-on-primary disabled:opacity-50" disabled={saving || !note.trim() || (tracked.data?.tracking as { active?: boolean } | undefined)?.active !== true} onClick={() => void saveNote()}>{saving ? "Salvando…" : "Registrar anotação"}</SpatialButton>{tracked.isPending && <LoadingIndicator compact>Carregando acompanhamento…</LoadingIndicator>}</div>{tracked.data && (tracked.data.tracking as { active?: boolean } | undefined)?.active !== true && <p className="mt-2 text-label-sm">Ative o acompanhamento da emenda na consulta antes de registrar uma anotação.</p>}{saveError && <p role="alert" className="mt-2 text-light-error dark:text-dark-error">{saveError}</p>}</GlassPanel>}
    </>}
    {selectedDocument && allowed && <GlassPanel className="p-gutter-lg" aria-live="polite"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-headline text-title-md">Documento {selectedDocument}</h2><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Detalhe consultado sob demanda no Portal da Transparência.</p></div><SpatialButton variant="outline" type="button" className={buttonClass} onClick={() => setSelectedDocument(null)}>Fechar</SpatialButton></div>
      {selectedDocumentDetail.isPending && <div className="mt-3"><LoadingIndicator>Consultando documento…</LoadingIndicator></div>}
      {selectedDocumentDetail.isError && <p role="alert" className="mt-3 text-body-sm">{amendmentErrorMessage(selectedDocumentDetail.error)} <SpatialButton variant="ghost" type="button" className="underline" onClick={() => void selectedDocumentDetail.refetch()}>Tentar novamente</SpatialButton></p>}
      {selectedDocumentDetail.data && <div className="mt-3 space-y-3 text-body-sm"><p><strong>Favorecido da execução:</strong> {selectedDocumentDetail.data.beneficiary || "Não informado"}{selectedDocumentDetail.data.beneficiaryDocument ? ` · ${selectedDocumentDetail.data.beneficiaryDocument}` : ""}</p><p><strong>Fase e data:</strong> {selectedDocumentDetail.data.phase || "Não informada"} · {selectedDocumentDetail.data.date || "Não informada"}</p><p className="tabular-nums"><strong>Valor documental:</strong> {label(selectedDocumentDetail.data.amount)}</p><p><strong>Cobertura:</strong> {selectedDocumentDetail.data.finalBeneficiariesStatus === "complete" ? "API consultada; favorecidos finais publicados abaixo." : selectedDocumentDetail.data.finalBeneficiariesStatus === "not-applicable" ? "O favorecido informado não é intermediário." : selectedDocumentDetail.data.finalBeneficiariesStatus === "not-queried" ? "Somente CSV público; chave da API não configurada." : "API parcial ou indisponível; dado público preservado."}</p>{selectedDocumentDetail.data.finalBeneficiariesMessage && <p>{selectedDocumentDetail.data.finalBeneficiariesMessage}</p>}{selectedDocumentDetail.data.sourcePublishedAt && <p>CSV publicado em {selectedDocumentDetail.data.sourcePublishedAt}</p>}{selectedDocumentDetail.data.finalBeneficiaries.length > 0 && <div><h3 className="font-semibold">Favorecidos finais</h3><ul className="mt-2 space-y-2">{selectedDocumentDetail.data.finalBeneficiaries.map(person => <li key={person.id} className="rounded-md bg-light-surface-variant/50 p-3 dark:bg-dark-surface-variant/50">{person.name || "Nome não informado"} · {person.document || "Documento não informado"} · {person.municipality || "Município não informado"}/{person.uf || "UF não informada"} · <span className="tabular-nums">{label(person.amount)}</span></li>)}</ul></div>}<p className="text-light-on-surface-variant dark:text-dark-on-surface-variant">O valor do documento não é parcela exclusiva da emenda e não confirma crédito bancário.</p></div>}
    </GlassPanel>}
  </div>;
}
