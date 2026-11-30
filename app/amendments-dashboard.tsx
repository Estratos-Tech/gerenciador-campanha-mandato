import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {Link} from 'react-router-dom';
const AmendmentsDiagnostics=lazy(()=>import('./amendments-diagnostics'));
import { requestAmendments } from "./amendments-client";
import type { SearchResult, Unified, Settings, State } from "./amendments-types";
import { summarizeAmendments } from "./amendments-snapshot";
import { combineAmendmentYears, type CombinedSnapshot, type YearSnapshot } from "./amendments-multi-year";
import { amendmentCoverageMatrix, amendmentExecutionStages, amendmentTerritoryRanking, rankIndicationPressure } from "./amendments-dashboard-model";
import { AmendmentLimitSummary, AmendmentNumberLink } from "./amendment-number-link";
import {cachedAmendmentProposals,type AmendmentProposalCache} from "./use-amendment-proposals";
import { AmendmentResultCard } from "./amendment-result-card";
import { reportMoney, reportSources } from "./amendment-report-projection";
import { collectiveCards, type CollectiveSnapshot } from "./amendments-collective-projection";
import { AmendmentsSiopSettings, siopActivationLabel } from "./amendments-siop-settings";
import { AmendmentsTerritoryDetails } from "./amendments-map";
import { focusAfterTerritoryFilterChange,matchesAmendmentTerritory, hasTerritoryFilter, territoryFilterLabel, type AmendmentTerritoryFilter, type AmendmentTerritorySelection } from "./amendments-map-model";
import { AmendmentsInsightCharts,AmendmentsMunicipalityRanking } from "./amendments-insight-charts";
import { AmendmentsAlertsPage } from "./amendments-alerts-page";
import {buildAmendmentsPdfHtml,type AmendmentPdfOptions,type AmendmentPdfInput} from "./amendments-pdf-report";
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import { useAmendmentNotifications } from "./use-amendment-notifications";
import {useAmendmentTracking} from './use-amendment-tracking';
import { notificationCounts } from "@/lib/amendment-notifications-store";
import { DashboardDisclosure, dashboardSections, type DashboardSection } from "./amendments-dashboard-disclosure";
import { amendmentLimitId, amendmentLimits, amendmentsQueryLimitsHref, amendmentsQueryLimitsId } from "./amendments-query-limits";
import { fnasAwaitingCollection, fnasAwaitingCollectionMessage } from "./amendment-fnas-coverage";
import { AmendmentsDashboardBanner } from "./amendments-dashboard-layout";
import {
  cachedAmendmentsRead,
  clearAmendmentsCache,
  clearAmendmentsCachePrefix,
  peekAmendmentsCache,
  writeAmendmentsCache,
} from "./amendments-dashboard-cache";
import "./amendments-dashboard.css";

import {withDetailedProposals} from './amendment-prototype-model';
import {AmendmentsAdvancedFilters} from './amendments-advanced-filters';
import {applyAdvancedAmendmentFilters,advancedFilterLabels,advancedFiltersKey,stageAdvancedFilters,editableAdvancedFilters,cloneAdvancedFilters,amendmentTypes,type AdvancedFilterDraft,type AdvancedAmendmentFilters} from './amendments-advanced-filter-model';
import {readIndividualFilterYear,readCollectiveFilterYear,loadedAmendmentFilterSnapshot} from './amendments-filter-loader';
type Context = { name: string; years: number[]; identityKey:string };
type Snapshot = CombinedSnapshot & { scope: string };
type QueryLimit = { key: string; title: string; detail: string | string[] };
type HousePosition = {
  year: number;
  executionYear: number;
  currentExecution: boolean;
  status: "available" | "unavailable";
  coverage: "confirmed" | "unavailable";
  rank: number | null;
  totalDeputies: number | null;
  paidPercentage: number | null;
  houseAveragePercentage: number | null;
  stateAveragePercentage: number | null;
  state: string | null;
  committedAwaitingPayment: number | null;
  projectedRank: number | null;
  quota: number | null;
  sourcePublishedAt: string | null;
  checkedAt: string;
  message: string;
};

function queryLimitParts(detail: string): { label?: string; text: string } {
  const match = /^([^:]{2,48}):\s+(.+)$/.exec(detail);
  return match ? { label: match[1], text: match[2] } : { text: detail };
}
const tone = (color: string) => ({ "--tone": `var(--${color})` }) as CSSProperties;
const compactMoney = (value: number | null) =>
  value === null
    ? "Não informado"
    : new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL",
        notation: "compact",
        maximumFractionDigits: 2,
      }).format(value);
const stamp = (value: number | string | null | undefined) =>
  value ? new Date(value).toLocaleString("pt-BR") : "Não informado";
const percentage = (value: number | null) =>
  value === null ? "Não informado" : `${value.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const sourceState: Record<string, string> = {
  ok: "Coleta concluída",
  partial: "Parcial",
  error: "Falha na última coleta",
  unauthorized: "Recusa na tentativa registrada",
  not_configured: "Não ativado",
  not_connected: "Não conectado",
  never_checked: "Ainda não consultado",
  not_linked: "Sem vínculo",
  refreshing: "Em atualização",
  pending: "Pendente",
};
const dashboardIndicatorHelp: Record<string, { purpose: string; calculation: string }> = {
  budget: {
    purpose: "Mostra a dotação confirmada para as emendas dos exercícios selecionados.",
    calculation: "Soma da dotação confirmada de cada emenda, uma vez por classificação orçamentária.",
  },
  indications: {
    purpose: "Mostra as indicações nominais publicadas para beneficiários.",
    calculation: "Soma das indicações confirmadas por emenda e identidade do beneficiário.",
  },
  proposals: {
    purpose: "Mostra o valor atribuído a propostas vigentes identificadas no retrato.",
    calculation: "Soma dos valores confirmados de propostas vigentes por emenda, sem repetir etapas financeiras.",
  },
  committed: {
    purpose: "Mostra os recursos com empenho confirmado.",
    calculation: "Soma do valor empenhado consolidado e confirmado de cada emenda.",
  },
  paid: {
    purpose: "Mostra os pagamentos confirmados das emendas.",
    calculation: "Soma do pago no exercício e dos restos a pagar pagos, sem repetir registros financeiros.",
  },
};

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <span className={`loading-skeleton${className ? ` ${className}` : ""}`} aria-hidden="true" />
  );
}

function AmendmentCardSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <article className="amendment-card amendment-card-skeleton" aria-hidden="true">
      <div className="amendment-main">
        <div className="amendment-top">
          <div className="skeleton-copy">
            <Skeleton className="line eyebrow-line" />
            <Skeleton className="line title-line" />
            <Skeleton className="line meta-line" />
            <Skeleton className="line meta-line short" />
          </div>
          <div className="amendment-values">
            {Array.from({ length: compact ? 3 : 6 }, (_, index) => (
              <div className="amendment-value" key={index}>
                <Skeleton className="line metric-label-line" />
                <Skeleton className="line metric-value-line" />
              </div>
            ))}
          </div>
        </div>
        <Skeleton className="line narrative-line" />
        <Skeleton className="line narrative-line short" />
      </div>
      <div className="amendment-details skeleton-details">
        <Skeleton className="line detail-line" />
      </div>
    </article>
  );
}

export function AmendmentsDashboard({
  tenantId,
  defaultName,
  cacheUserId,
}: {
  tenantId: string;
  defaultName: string;
  cacheUserId?: string;
}) {
  const cacheOwner = cacheUserId || "preview";
  const notificationStore = useAmendmentNotifications(tenantId);
  const tracking=useAmendmentTracking(tenantId);
  const alertCounts = notificationStore.data ? notificationCounts(notificationStore.data) : null;
  const tenantCacheScope = [cacheOwner, tenantId] as const;
  const cachedContext = undefined as Context|undefined; // Revalidate ownership before reusing financial snapshots.
  const deepLink = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const requestedYear = Number(deepLink.get("exercicio"));
  const requestedYears = (deepLink.get("exercicios")||"").split(',').filter(value=>/^\d{4}$/.test(value)).map(Number);
  const requestedType = deepLink.get("tipo") || "RP6";
  const initialYears = cachedContext ? requestedYears.length ? [...new Set(requestedYears.filter(value=>cachedContext.years.includes(value)))].sort((a,b)=>b-a) : cachedContext.years.includes(requestedYear) && deepLink.has("exercicio") ? [requestedYear] : cachedContext.years.slice(0, 1) : [];
  const cachedSnapshots = initialYears.flatMap(year => {
    const value = peekAmendmentsCache<{rows:Unified[];result:SearchResult}>("snapshot", [...tenantCacheScope, cachedContext?.identityKey, year]);
    return value ? [{ year, ...value }] : [];
  });
  const cachedSnapshot = cachedSnapshots.length === initialYears.length ? combineAmendmentYears(initialYears,cachedSnapshots) : null;
  const cachedSettings = peekAmendmentsCache<State>("state", tenantCacheScope);
  const [sourceSettings, setSourceSettings] = useState<Settings | null | undefined>(
    cachedSettings?.settings,
  );
  const [selectedTypes,setSelectedTypes]=useState<string[]>(amendmentTypes.some(item=>item.value===requestedType)?[requestedType]:['RP6']);
  const type=selectedTypes.length===1?selectedTypes[0]:'all';
  const setType=(value:string)=>setSelectedTypes(value==='all'?amendmentTypes.map(item=>item.value):[value]);
  const
    [collectiveYears, setCollectiveYears] = useState<{year:number;data:CollectiveSnapshot}[]>([]),
    [collectiveBusy, setCollectiveBusy] = useState(false),
    [collectiveError, setCollectiveError] = useState("");
  const [context, setContext] = useState<Context | null>(cachedContext || null),
    [selectedYears, setSelectedYears] = useState<number[]>(initialYears);
  const year = selectedYears[0] ?? null;
  const yearsKey = selectedYears.join(',');
  const executionYear = new Date().getFullYear();
  const housePositionYear = selectedYears.includes(executionYear) ? executionYear : null;
  const cachedHousePosition = housePositionYear ? peekAmendmentsCache<HousePosition>("house-position", [...tenantCacheScope, housePositionYear]) : undefined;
  const [housePositionState,setHousePositionState]=useState<{year:number;data:HousePosition}|null>(cachedHousePosition&&housePositionYear?{year:housePositionYear,data:cachedHousePosition}:null);
  const [housePositionBusy,setHousePositionBusy]=useState(!!housePositionYear&&!cachedHousePosition);
  const [housePositionError,setHousePositionError]=useState("");
  const collective = useMemo<CollectiveSnapshot|null>(()=>{
    const active=collectiveYears.filter(item=>selectedYears.includes(item.year));
    return active.length?{
      rows:active.flatMap(item=>item.data.rows),
      partial:active.length!==selectedYears.length||active.some(item=>item.data.partial),
      sources:active.flatMap(item=>item.data.sources.map(source=>({...source,year:item.year,message:`Exercício ${item.year}: ${source.message}`}))),
      checkedAt:active.length===1?active[0].data.checkedAt:undefined,
    }:null;
  },[collectiveYears,yearsKey]);
  const [snapshotState, setSnapshot] = useState<Snapshot | null>(
      cachedSnapshot
        ? {
            ...cachedSnapshot,
            scope: JSON.stringify([tenantId, initialYears, 0]),
          }
        : null,
    ),
    [loading, setLoading] = useState(!cachedSnapshot),
    [error, setError] = useState("");
  const [revision, setRevision] = useState(0),
    [query, setQuery] = useState(() => {
      const value = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("emenda") || "";
      return /^\d{12}$/.test(value) ? value : "";
    }),
    [ministryFilter, setMinistryFilter] = useState<string[]>([]),
    [programFilter, setProgramFilter] = useState<string[]>([]),
    [filtersOpen, setFiltersOpen] = useState(false);
  const [badgeFilter,setBadgeFilter]=useState<string[]>([]);
  const [diagnosticSelection,setDiagnosticSelection]=useState<string|null>(null);
  const [territory, setTerritory] = useState<AmendmentTerritorySelection>({uf: "", municipality: ""});
  const [territoryFilter,setTerritoryFilter]=useState<AmendmentTerritoryFilter>({states:[],municipalities:[]});
  useEffect(() => {setTerritory({uf: "", municipality: ""});setTerritoryFilter({states:[],municipalities:[]});}, [cacheOwner, tenantId, context?.identityKey]);
  const [sourcesRefreshing, setSourcesRefreshing] = useState(false),
    [sourceRefreshMessage, setSourceRefreshMessage] = useState(""),
    [sourceRefreshError, setSourceRefreshError] = useState("");
  const [alertsTab, setAlertsTab] = useState<"amendments" | "programs">("amendments");
  const [pdfOpen,setPdfOpen]=useState(false);
  const [pdfPreview,setPdfPreview]=useState<string|null>(null);
  const [pdfReport,setPdfReport]=useState<AmendmentPdfInput|null>(null);
  const [pdfDownloading,setPdfDownloading]=useState(false);
  const [pdfReportScope,setPdfReportScope]=useState('');
  const pdfDownloadAbort=useRef<AbortController|null>(null);
  const stableOwnerScope=JSON.stringify([cacheOwner,tenantId,context?.identityKey||'']);
  const ownerScopeRef=useRef('');
  const previousOwnerScope=useRef({user:cacheOwner,tenant:tenantId,identity:context?.identityKey||''});
  const [pdfDownloadError,setPdfDownloadError]=useState("");
  const [pdfError,setPdfError]=useState("");
  const [pdfOptions,setPdfOptions]=useState<AmendmentPdfOptions>(()=>({
    theme:typeof document!=="undefined"&&document.documentElement.classList.contains("dark")?"dark":"light",
    indicators:true,charts:true,amendments:true,proposals:true,limits:true,
  }));
  const [openSection,setOpenSection]=useState<DashboardSection|null>(()=>{
    if(typeof window==="undefined")return "panorama";
    if(window.location.hash.startsWith("#amendments-limit"))return "limits";
    if(window.location.hash.startsWith("#amendments-alerts"))return "alerts";
    if(new URLSearchParams(window.location.search).has("emenda"))return "consultation";
    return "panorama";
  });
  const sectionNav=useRef<HTMLDetailsElement>(null);
  const [alertsRevision,setAlertsRevision]=useState(0);
  const [markingAllAlerts,setMarkingAllAlerts]=useState(false);
  const [markAllMessage,setMarkAllMessage]=useState("");
  const filters = useRef<HTMLDivElement>(null);
  const contextRequestScope=JSON.stringify([cacheOwner,tenantId,defaultName,revision]);
  const [validatedContextScope,setValidatedContextScope]=useState('');
  const contextReady=validatedContextScope===contextRequestScope;
  ownerScopeRef.current=contextReady?stableOwnerScope:'';

  const previousIdentity=useRef('');
  const identityKey=contextReady?context?.identityKey||'':'';
  const filterScope=useMemo(()=>({user:cacheOwner,tenant:tenantId,identity:identityKey}),[cacheOwner,tenantId,identityKey]);
  const scope = JSON.stringify([cacheOwner,tenantId, identityKey, selectedYears, revision]);
  const readScopeRef=useRef(scope);readScopeRef.current=scope;
  const snapshot = snapshotState?.scope === scope ? snapshotState : null;
  const proposalScope = JSON.stringify([
    tenantId,
    year,
    revision,
    snapshot?.result.contentHash,
    snapshot?.result.generatedAt,
  ]);
  const proposalCache = useMemo<AmendmentProposalCache>(
    () => ({ scope: [cacheOwner, tenantId, proposalScope] }),
    [cacheOwner, tenantId, proposalScope],
  );
  useEffect(() => {
    let active = true;
    clearAmendmentsCache("context",[cacheOwner,tenantId]);
    setValidatedContextScope('');
    void cachedAmendmentsRead("context", [cacheOwner, tenantId], async () => {
      const { data } = await requestAmendments<Context>(tenantId, "context");
      if(!data.identityKey)throw new Error("Não foi possível confirmar a identificação do parlamentar. Tente novamente.");
      return data;
    },{keep:data=>!!data.identityKey})
      .then((data) => {
        if (active) {
          const sameIdentity=previousIdentity.current===data.identityKey;
          previousIdentity.current=data.identityKey;setContext(data);setValidatedContextScope(contextRequestScope);
          if(sameIdentity)setSelectedYears(current=>current.filter(value=>data.years.includes(value)));
          else setSelectedYears(requestedYears.length?[...new Set(requestedYears.filter(value=>data.years.includes(value)))].sort((a,b)=>b-a):data.years.includes(requestedYear) && deepLink.has("exercicio") ? [requestedYear] : data.years.slice(0, 1));
          if (!data.years.length) {
            setError("Nenhum exercício autorizado disponível.");
            setLoading(false);
          }
        }
      })
      .catch((reason) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : "Não foi possível carregar os exercícios.",
          );
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [cacheOwner, tenantId, defaultName,revision]);
  useEffect(()=>{
    if(!context)return;
    const url=new URL(window.location.href);
    if(selectedYears.length===1){url.searchParams.set('exercicio',String(selectedYears[0]));url.searchParams.delete('exercicios');}
    else if(selectedYears.length){url.searchParams.set('exercicios',selectedYears.join(','));url.searchParams.delete('exercicio');}
    else{url.searchParams.delete('exercicio');url.searchParams.delete('exercicios');}
    if(url.href!==window.location.href)window.history.replaceState(window.history.state,'',url);
  },[context,yearsKey]);
  useEffect(() => {
    if (!selectedYears.length||!identityKey) {setSnapshot(null);setLoading(false);return;}
    let active = true;
    const immediateYears = selectedYears.flatMap(selectedYear => {
      const value = peekAmendmentsCache<{rows:Unified[];result:SearchResult}>("snapshot", [cacheOwner,tenantId,identityKey,selectedYear]);
      return value ? [{year:selectedYear,...value}] : [];
    });
    const immediate=immediateYears.length===selectedYears.length?combineAmendmentYears(selectedYears,immediateYears):null;
    setSnapshot(immediate ? { ...immediate, scope } : null);
    setLoading(!immediate);
    setError("");
    void Promise.allSettled(selectedYears.map(selectedYear=>readIndividualFilterYear(filterScope,selectedYear,async(action,extra)=>(await requestAmendments(tenantId,action,extra)).data))).then(results=>{
        if(!active)return;
        const valid:YearSnapshot[]=results.flatMap((result,index)=>result.status==='fulfilled'?[{year:selectedYears[index],...result.value}]:[]);
        const combined=combineAmendmentYears(selectedYears,valid);
        setSnapshot(combined?{...combined,scope}:null);
        if(!combined)setError("Nenhum retrato dos exercícios selecionados está disponível.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cacheOwner, tenantId, identityKey, yearsKey, revision]);
  useEffect(()=>{
    if(!housePositionYear){setHousePositionState(null);setHousePositionBusy(false);setHousePositionError("");return;}
    let active=true;
    const immediate=peekAmendmentsCache<HousePosition>("house-position",[cacheOwner,tenantId,housePositionYear]);
    if(immediate)setHousePositionState({year:housePositionYear,data:immediate});
    setHousePositionBusy(!immediate);setHousePositionError("");
    void cachedAmendmentsRead("house-position",[cacheOwner,tenantId,housePositionYear],async()=>{
      const {data}=await requestAmendments<HousePosition>(tenantId,"housePosition",{year:housePositionYear});
      return data;
    },{ttl:30*60*1000}).then(data=>{if(active)setHousePositionState({year:housePositionYear,data});}).catch(reason=>{
      if(active)setHousePositionError(reason instanceof Error?reason.message:"Comparação da Câmara indisponível.");
    }).finally(()=>{if(active)setHousePositionBusy(false);});
    return()=>{active=false;};
  },[cacheOwner,tenantId,housePositionYear,revision]);
  useEffect(() => {
    if (!selectedYears.length || !identityKey || !selectedTypes.some(value=>value!=="RP6")) {setCollectiveYears([]);return;}
    let active = true;
    const immediate=selectedYears.flatMap(selectedYear=>{
      const data=peekAmendmentsCache<CollectiveSnapshot>("collective",[cacheOwner,tenantId,identityKey,selectedYear,"full"]);
      return data?[{year:selectedYear,data}]:[];
    });
    setCollectiveYears(immediate);
    setCollectiveBusy(immediate.length!==selectedYears.length);
    setCollectiveError("");
    void Promise.allSettled(selectedYears.map(selectedYear=>readCollectiveFilterYear(filterScope,selectedYear,async(action,extra)=>(await requestAmendments(tenantId,action,extra)).data))).then(results=>{
        if(!active)return;
        setCollectiveYears(results.flatMap((result,index)=>result.status==='fulfilled'?[{year:selectedYears[index],data:result.value}]:[]));
        const failed=selectedYears.filter((_,index)=>results[index].status==='rejected');
        if(failed.length)setCollectiveError(`Consulta coletiva indisponível em ${failed.join(', ')}. Os vínculos dos demais exercícios permanecem visíveis.`);
      })
      .finally(() => {
        if (active) setCollectiveBusy(false);
      });
    return () => {
      active = false;
    };
  }, [cacheOwner, tenantId, identityKey, yearsKey, selectedTypes.join(','), revision]);
  async function refreshAllSources() {
    if (!selectedYears.length || sourcesRefreshing) return;
    setSourcesRefreshing(true);
    setSourceRefreshMessage("");
    setSourceRefreshError("");
    const failed:number[]=[],updated:number[]=[],failureMessages:string[]=[];
    for(const selectedYear of selectedYears){
      try{
        const {data}=await requestAmendments<State>(tenantId,"sync",{year:selectedYear});
        writeAmendmentsCache("state",[cacheOwner,tenantId],data);
        setSourceSettings(data.settings);
        updated.push(selectedYear);
        clearAmendmentsCache("snapshot",[cacheOwner,tenantId,identityKey,selectedYear]);
        clearAmendmentsCachePrefix("collective",[cacheOwner,tenantId,identityKey,selectedYear]);
        clearAmendmentsCachePrefix("collective-read",[cacheOwner,tenantId,identityKey,selectedYear]);
        clearAmendmentsCachePrefix("beneficiary-profile",[cacheOwner,tenantId,selectedYear]);
        clearAmendmentsCache("house-position",[cacheOwner,tenantId,selectedYear]);
      }catch(reason){failed.push(selectedYear);if(reason instanceof Error&&reason.message)failureMessages.push(`${selectedYear}: ${reason.message}`);}
    }
    if(updated.length){setRevision(value=>value+1);setSourceRefreshMessage(`Atualização solicitada para ${updated.join(', ')}. O FNS foi incluído sem cooldown de frescor; confira a cobertura publicada.`);}
    if(failed.length)setSourceRefreshError(`Não foi possível atualizar ${failed.join(', ')}. O último retrato permanece disponível.${failureMessages.length?` Motivo: ${failureMessages.join(' · ')}`:''}`);
    setSourcesRefreshing(false);
  }
  async function markAllAlertsRead(){
    if(markingAllAlerts)return;
    setMarkingAllAlerts(true);setMarkAllMessage("");
    try{
      const {data}=await requestAmendments<State>(tenantId,"readAll");
      notificationStore.accept(data);
      clearAmendmentsCachePrefix("notification-page",[cacheOwner,tenantId]);
      clearAmendmentsCachePrefix("program-alerts",[cacheOwner,tenantId]);
      setAlertsRevision(value=>value+1);
      setMarkAllMessage("Todos os alertas autorizados foram marcados como lidos.");
    }catch(reason){setMarkAllMessage(reason instanceof Error?reason.message:"Não foi possível marcar todos os alertas como lidos.");}
    finally{setMarkingAllAlerts(false);}
  }
  function openDashboardSection(section:DashboardSection){
    setOpenSection(section);
    sectionNav.current?.removeAttribute("open");
    requestAnimationFrame(()=>document.getElementById(`amendments-section-${section}`)?.scrollIntoView({block:"start",behavior:"smooth"}));
  }
  const ready = !!snapshot && !loading && !error && snapshot.result.cacheStatus !== "miss";
  const housePosition = housePositionYear && housePositionState?.year === housePositionYear ? housePositionState.data : null;
  const housePositionAvailable = housePosition?.status === "available" && housePosition.coverage === "confirmed";
  useEffect(() => {
    if (!ready || !window.location.hash.startsWith("#amendments-alerts")) return;
    setAlertsTab(window.location.hash.endsWith("programs") ? "programs" : "amendments");
    setOpenSection("alerts");
    const frame = requestAnimationFrame(() => document.getElementById("amendments-alerts")?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [ready]);
  useEffect(() => {
    const focus = (event: Event) => {
      const kind=(event as CustomEvent<{kind:"amendments"|"programs"}>).detail?.kind;
      if(kind!=="amendments"&&kind!=="programs")return;
      setAlertsTab(kind);
      setOpenSection("alerts");
      requestAnimationFrame(() => document.getElementById("amendments-alerts")?.scrollIntoView({block:"start"}));
    };
    window.addEventListener("amendments-alerts-navigate",focus);
    return () => window.removeEventListener("amendments-alerts-navigate",focus);
  }, []);
  useEffect(()=>{
    const focus=()=>{
      if(!window.location.hash.startsWith("#amendments-limit"))return;
      setOpenSection("limits");
      document.getElementById(window.location.hash.slice(1))?.querySelector("details")?.setAttribute("open","");
      requestAnimationFrame(()=>document.getElementById(window.location.hash.slice(1))?.scrollIntoView({block:"start"}));
    };
    window.addEventListener("hashchange",focus);
    return()=>window.removeEventListener("hashchange",focus);
  },[]);
  const listingReady =
    type === "RP6" ? ready : type === "all" ? ready || !!collective : !!collective;
  const metrics = useMemo(() => summarizeAmendments(snapshot?.rows || []), [snapshot]);
  const executionStages = useMemo(() => amendmentExecutionStages(snapshot?.rows || []), [snapshot]);
  const amendmentContexts = useMemo(() => new Map(amendmentCoverageMatrix(snapshot?.rows || []).map(item => [item.amendment, item])), [snapshot]);
  const territoryRanking = useMemo(() => amendmentTerritoryRanking(snapshot?.rows || []), [snapshot]);
  const pressureRanking = useMemo(() => rankIndicationPressure(snapshot?.rows || []), [snapshot]);
  const pressureMaximum = Math.max(...pressureRanking.items.flatMap(item=>[item.aboveBudget??0,item.notCommitted??0]),1);
  const stageEntries = [
    {key:"paid",label:"Com algum pagamento",color:"var(--success)",count:executionStages.counts.paid},
    {key:"committed",label:"Empenhada, sem pagamento",color:"var(--violet)",count:executionStages.counts.committed},
    {key:"budget",label:"Dotada, sem empenho",color:"var(--warning)",count:executionStages.counts.budget},
    {key:"zero",label:"Sem valor positivo nas etapas",color:"var(--primary-strong)",count:executionStages.counts.zero},
    {key:"unavailable",label:"Sem confirmação para classificar",color:"var(--line)",count:executionStages.counts.unavailable},
  ];
  let stagePosition=0;
  const stageGradient=executionStages.total?`conic-gradient(${stageEntries.map(entry=>{
    const start=stagePosition;
    stagePosition+=entry.count/executionStages.total*100;
    return `${entry.color} ${start}% ${stagePosition}%`;
  }).join(", ")})`:"var(--line)";
  const metric = (key: string) => metrics.find((item) => item.key === key)!;
  const consultationRows = useMemo(()=>[...(snapshot?.rows||[]),...(collective?selectedYears.flatMap(selectedYear=>collectiveCards(collective,selectedYear)):[])],[snapshot,collective,yearsKey]);
  const trackingFilter=useMemo(()=>({ready:tracking.ready,codes:new Set(tracking.ready?tracking.data?.items.map(item=>item.amendment)||[]:[]),unavailableYears:new Set(tracking.data?.unavailableYears||[]),message:tracking.error||(tracking.data?.unavailableYears?.length?`Acompanhamento indisponível nos exercícios ${tracking.data.unavailableYears.join(', ')}. Emendas desses anos sem classificação conhecida não equivalem a não acompanhadas.`:undefined)}),[tracking.ready,tracking.data,tracking.error]);
  const queryFilters:AdvancedAmendmentFilters=useMemo(()=>({years:selectedYears,types:selectedTypes,ministries:ministryFilter,programs:programFilter,badges:badgeFilter,search:query,territory:territoryFilter}),[yearsKey,selectedTypes,ministryFilter,programFilter,badgeFilter,query,territoryFilter]);
  const [filterDraft,setFilterDraft]=useState<AdvancedFilterDraft|null>(null);
  const editingFilters=editableAdvancedFilters(queryFilters,filterDraft,stableOwnerScope);
  const filtersDirty=advancedFiltersKey(editingFilters)!==advancedFiltersKey(queryFilters);
  const stageFilters=(next:AdvancedAmendmentFilters)=>setFilterDraft(stageAdvancedFilters(queryFilters,next,stableOwnerScope));
  const applyFilters=()=>{
    if(!contextReady||loading||collectiveBusy||!editingFilters.years.length||!editingFilters.types.length||editingFilters.years.some(value=>!context?.years.includes(value)))return;
    changeQueryFilters(cloneAdvancedFilters(editingFilters));setFilterDraft(null);
  };
  function changeQueryFilters(next:AdvancedAmendmentFilters){setSelectedYears(next.years);setSelectedTypes(next.types);setMinistryFilter(next.ministries);setProgramFilter(next.programs);setBadgeFilter(next.badges);setQuery(next.search);setTerritory(current=>focusAfterTerritoryFilterChange(territoryFilter,next.territory,current));setTerritoryFilter(next.territory);}
  const territorialOptions=useMemo(()=>applyAdvancedAmendmentFilters(consultationRows,queryFilters,trackingFilter,false).rows,[consultationRows,queryFilters,trackingFilter]);
  const queryResult=useMemo(()=>applyAdvancedAmendmentFilters(consultationRows,queryFilters,trackingFilter),[consultationRows,queryFilters,trackingFilter]);
  const visible=queryResult.rows;
  useEffect(()=>{
    const before=previousOwnerScope.current,next={user:cacheOwner,tenant:tenantId,identity:context?.identityKey||''};
    previousOwnerScope.current=next;
    if(before.user===next.user&&before.tenant===next.tenant&&(!before.identity||before.identity===next.identity))return;
    pdfDownloadAbort.current?.abort();setPdfOpen(false);setPdfPreview(null);setPdfReport(null);setPdfReportScope('');setPdfError('');setPdfDownloadError('');setPdfDownloading(false);setDiagnosticSelection(null);setFilterDraft(null);
    setMinistryFilter([]);setProgramFilter([]);setBadgeFilter([]);setQuery('');setSelectedTypes(['RP6']);
  },[cacheOwner,tenantId,context?.identityKey]);
  useEffect(()=>()=>{pdfDownloadAbort.current?.abort();},[]);
  const pdfData=useMemo(()=>loadedAmendmentFilterSnapshot(queryFilters,snapshot?.years||[],collectiveYears),[yearsKey,selectedTypes,snapshot,collectiveYears]);
  const pdfBusy=!contextReady||loading||collectiveBusy;
  const pdfFiltered=queryResult;
  const diagnosticAmendment=diagnosticSelection?territorialOptions.find(row=>row.amendment===diagnosticSelection):undefined;
  const diagnosticTerritory=diagnosticAmendment&&!matchesAmendmentTerritory(diagnosticAmendment,territory)?{uf:'',municipality:''}:territory;
  const diagnosticRows=diagnosticTerritory.uf?territorialOptions.filter(row=>matchesAmendmentTerritory(row,diagnosticTerritory)):visible;
  useEffect(() => {
    if (!listingReady || !/^\d{12}$/.test(query)) return;
    const frame = requestAnimationFrame(() => document.getElementById(`amendment-${query}`)?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [listingReady, query, visible]);
  const coverage = (key: string) =>
    ready ? `${metric(key).covered}/${metric(key).total} confirmadas` : "Cobertura indisponível";
  const sources = snapshot?.result.sources || [];
  const sourceIds = [
    ...new Set([
      "transparencia",
      "transferegov",
      "parcerias",
      "siop",
      "investsus-fns",
      ...sources.map((source) => source.source),
    ]),
  ];
  const collectiveMissingYears=selectedYears.filter(selectedYear=>!collectiveYears.some(item=>item.year===selectedYear&&item.data.cacheStatus!=='miss'));
  const dashboardLimits: QueryLimit[] = ready ? [
    {key:"amendments-limit-list-scope",title:"Escopo da consulta de emendas",detail:`A listagem apresenta ${visible.length} ${visible.length===1?"emenda":"emendas"} do recorte filtrado em cartões recolhíveis, sem paginação local. Os indicadores do panorama consideram todos os exercícios selecionados que têm retrato disponível, conforme a cobertura publicada.`},
    ...(housePositionYear?[{key:"amendments-limit-house-position",title:"Comparação da execução vigente na Câmara",detail:housePositionAvailable?[`A comparação usa somente a execução ${housePositionYear}, mesmo quando outros exercícios estão selecionados.`,`Classificação e médias consideram os autores RP6 identificados como deputados, com pagamentos do Portal da Transparência e a cota individual confirmada no retrato como denominador comum.`,`O cenário soma somente o empenhado ainda não pago dessa execução; não é previsão de pagamento.`]:housePositionError||"A comparação da Câmara ainda está sendo conciliada; nenhum número indisponível é tratado como zero."}]:[]),
    ...(snapshot?.missingYears.length?[{key:"amendments-limit-missing-years",title:"Exercícios sem retrato disponível",detail:`${snapshot.missingYears.join(', ')}: sem retrato completo nesta consulta. Os valores desses exercícios não entram nos totais e não equivalem a zero.`}]:[]),
    ...(type!=="RP6"&&collectiveMissingYears.length?[{key:"amendments-limit-collective-years",title:"Exercícios sem consulta coletiva",detail:`${collectiveMissingYears.join(', ')}: os vínculos coletivos desses exercícios estão indisponíveis. A ausência não significa que não existam vínculos.`}]:[]),
    ...(executionStages.classified<executionStages.total?[{key:"amendments-limit-execution-stages",title:"Classificação das etapas financeiras",detail:`${executionStages.classified}/${executionStages.total} emendas têm dotação, empenhado e pago confirmados. As demais permanecem sem classificação; a leitura do anel não comprova ausência de execução.`}]:[]),
    ...(pressureRanking.aboveBudgetCovered<pressureRanking.total||pressureRanking.notCommittedCovered<pressureRanking.total?[{key:"amendments-limit-indication-pressure",title:"Comparações das indicações",detail:[`Indicado acima da dotação: ${pressureRanking.aboveBudgetCovered}/${pressureRanking.total} emendas com cálculo confirmado.`,`Indicado ainda não empenhado: ${pressureRanking.notCommittedCovered}/${pressureRanking.total} emendas com cálculo confirmado.`,`Valores sem confirmação não entram no gráfico nem são tratados como zero.`]}]:[]),
    ...(territoryRanking.items.some(item=>(["budget","committed","paid"] as const).some(key=>item.metrics[key].confirmed<item.metrics[key].total))?[{key:"amendments-limit-territory-ranking",title:"Ranking territorial",detail:"O ranking usa parcelas municipais de indicação, empenho ou repasse calculadas pelo backend. Valores conhecidos podem ter cobertura parcial; parcelas sem vínculo seguro e fontes alternativas não são somadas. Pago publicado não confirma crédito em conta."}]:[]),
  ]:[];
  const queryLimits: QueryLimit[] = [...dashboardLimits,...visible.flatMap(row => {
    const limits=amendmentLimits({...row,financial:row.financial ? {...row.financial,sourceCoverage:row.financial.sourceCoverage || snapshot?.result.sources.filter(source=>source.year===row.essential.year) || []} : undefined});
    if(snapshot?.result.stale)limits.push("Retrato anterior preservado enquanto a atualização não é concluída.");
    return limits.length ? [{key:amendmentLimitId(row.amendment),title:`Emenda ${row.amendment}`,detail:limits}] : [];
  })];
  const activeQueryLimitCount = Math.max(0, queryLimits.length - (ready ? 1 : 0));
  useEffect(()=>{
    const id=window.location.hash.slice(1);
    if(!id.startsWith("amendments-limit-"))return;
    const frame=requestAnimationFrame(()=>document.getElementById(id)?.querySelector("details")?.setAttribute("open",""));
    return()=>cancelAnimationFrame(frame);
  },[ready,visible]);
  return (
    <div
      className="amendments-prototype"
      data-loaded={ready}
      aria-busy={loading || collectiveBusy || sourcesRefreshing || housePositionBusy}
      onClickCapture={event=>{
        const link=(event.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#amendments-query-limits"],a[href^="#amendments-limit"]');
        if(link){
          setOpenSection("limits");
          if(link.hash.startsWith("#amendments-limit-"))document.getElementById(link.hash.slice(1))?.querySelector("details")?.setAttribute("open","");
        }
      }}
    >
      <AmendmentsDashboardBanner
        titleId="hero-title"
        eyebrow="Dashboard estratégico"
        title="Inteligência de Emendas"
        description="Uma leitura conectada do orçamento à execução, com rastreabilidade das fontes e atenção às movimentações mais relevantes."
        status={<>
            <span className={`chip${ready ? " success" : ""}`}>
              {ready && <span className="pulse" />}
              {ready
                ? "Retrato armazenado"
                : loading
                  ? "Carregando retrato"
                  : "Retrato indisponível"}
            </span>
            <span className="chip" title={snapshot?.years.map(item=>`${item.year}: ${stamp(item.result.generatedAt)}`).join(' · ')||'Não informado'}>
              {ready
                ? selectedYears.length>1?`Coletas: ${snapshot?.years.length||0}/${selectedYears.length} exercícios`:`Coleta: ${snapshot?.result.generatedAt ? new Date(snapshot.result.generatedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Não informada"}`
                : "Atualização não informada"}
            </span>
            {ready && (snapshot?.result.partial || snapshot?.result.stale || !!snapshot?.missingYears.length) ? (
              <a className="chip warning query-limit-link" href={amendmentsQueryLimitsHref}>
                Cobertura parcial ou desatualizada
              </a>
            ) : (
              <span className="chip warning">
                {ready ? "Cobertura por indicador" : "Aguardando fontes"}
              </span>
            )}
            {tracking.data&&<Link className="chip amendments-tracking-chip" to="/emendas/acompanhamento">Em acompanhamento · {tracking.data.total} ↗</Link>}
          </>}
        visual={<NeuralMap />}
      />
        <div ref={filters}><AmendmentsAdvancedFilters value={editingFilters} onChange={stageFilters} onApply={applyFilters} dirty={filtersDirty} applying={!contextReady||loading||collectiveBusy} rows={consultationRows} years={context?.years||[]} tracking={trackingFilter} open={filtersOpen} onOpenChange={setFiltersOpen}/></div>
      <header className="topbar">
        <div className="filters">
          <button
            className="ghost-button source-refresh-button"
            type="button"
            disabled={!selectedYears.length || sourcesRefreshing}
            onClick={() => void refreshAllSources()}
          >
            {sourcesRefreshing ? "Atualizando fontes…" : "Atualizar todas as fontes"}
          </button>
          <button className="ghost-button" type="button" onClick={()=>{setPdfError("");setPdfOptions(current=>({...current,theme:document.documentElement.classList.contains("dark")?"dark":"light"}));setPdfOpen(true);}}>Exportar PDF</button>
          {import.meta.env.DEV&&<button className="ghost-button" type="button" onClick={()=>setDiagnosticSelection('')}>Diagnóstico de valores e fontes · dev</button>}
          {sourceRefreshMessage && (
            <span className="source-refresh-status" role="status">
              {sourceRefreshMessage}
            </span>
          )}
          {sourceRefreshError && (
            <span className="source-refresh-status error-state" role="alert">
              {sourceRefreshError}
            </span>
          )}
        </div>
      </header>
      {import.meta.env.DEV&&diagnosticSelection!==null&&<Suspense fallback={<p role="status">Abrindo diagnóstico…</p>}><AmendmentsDiagnostics key={`${tenantId}:${diagnosticSelection}:${diagnosticTerritory.uf}:${diagnosticTerritory.municipality}`} tenantId={tenantId} years={selectedYears} initialAmendment={diagnosticSelection} rows={diagnosticRows} territory={diagnosticTerritory} filterLabel={territoryFilterLabel(territoryFilter)} onClose={()=>setDiagnosticSelection(null)}/></Suspense>}
      <Dialog open={pdfOpen&&contextReady} onOpenChange={setPdfOpen}>
        <DialogContent className="amendments-pdf-dialog">
          <DialogHeader><DialogTitle>Relatório em PDF</DialogTitle><DialogDescription>O relatório usa os filtros atuais da consulta e inclui todas as emendas correspondentes.</DialogDescription></DialogHeader>
          <div className="amendments-pdf-scope"><strong>Filtros atuais da consulta</strong><span>Anos / exercícios: {selectedYears.join(', ')||'nenhum'} · Tipos: {selectedTypes.join(', ')||'nenhum'} · {territoryFilterLabel(territoryFilter)}</span><span>{loading||collectiveBusy||pdfBusy?'Lendo todas as páginas dos exercícios…':`${visible.length} emendas identificadas no recorte`}</span><span>Busca: {query.trim()||'todas'}</span>{advancedFilterLabels(queryFilters,consultationRows,trackingFilter).map(label=><span key={label}>{label}</span>)}<p>Para alterar o recorte, feche este modal e use os filtros no topo da página.</p>{[...(pdfData?.messages||[]),...queryResult.messages].map(message=><p role="status" key={message}>{message}</p>)}</div>
          <fieldset className="amendments-pdf-themes"><legend>Tema do relatório</legend><label><input type="radio" name="amendments-pdf-theme" checked={pdfOptions.theme==="light"} onChange={()=>setPdfOptions(current=>({...current,theme:"light"}))}/> Modo claro</label><label><input type="radio" name="amendments-pdf-theme" checked={pdfOptions.theme==="dark"} onChange={()=>setPdfOptions(current=>({...current,theme:"dark"}))}/> Modo escuro</label></fieldset>
          <fieldset className="amendments-pdf-sections"><legend>Incluir no relatório</legend>{([['indicators','Indicadores'],['charts','Situações das propostas'],['amendments','Emendas'],['proposals','Tabela de detalhamento'],['limits','Limites da consulta']] as const).map(([key,label])=><label key={key}><input type="checkbox" checked={pdfOptions[key]} disabled={key==='proposals'&&!pdfOptions.amendments} onChange={event=>setPdfOptions(current=>({...current,[key]:event.target.checked}))}/>{label}</label>)}</fieldset>
          <p className="amendments-pdf-help">O arquivo PDF usa o tema escolhido e pode ser baixado após conferir a prévia. O fundo faz parte do próprio arquivo, sem depender dos ajustes de impressão do navegador.</p>
          {pdfError&&<p role="alert" className="amendments-pdf-error">{pdfError}</p>}
          <div className="amendments-pdf-actions"><Button variant="outline" onClick={()=>setPdfOpen(false)}>Cancelar</Button><Button disabled={loading||collectiveBusy||pdfBusy||!identityKey||!queryFilters.years.length||!queryFilters.types.length||!pdfData?.usable||!(pdfOptions.indicators||pdfOptions.charts||pdfOptions.amendments||pdfOptions.limits)} onClick={()=>{
            try{
              if(!pdfData)return;
              const tableSources:NonNullable<AmendmentPdfInput['tableSources']>[number][]=[];
              const reportRows=pdfFiltered.rows.map(row=>{const details=cachedAmendmentProposals(row,proposalCache);if(!details)return row;tableSources.push({amendment:row.amendment,sources:details.sources||[]});return withDetailedProposals(row,details);});
              const reportInput:AmendmentPdfInput={name:context?.name||defaultName,year:queryFilters.years[0],years:queryFilters.years,positions:pdfData.positions,missingYears:pdfData.missingYears,type:queryFilters.types.join(', '),query:queryFilters.search,territoryFilter:queryFilters.territory,filterLabels:advancedFilterLabels(queryFilters,pdfData.rows,trackingFilter),filterWarnings:[...pdfData.messages,...pdfFiltered.messages],rows:reportRows,tableSources,sources:pdfData.sources,generatedAt:pdfData.generatedAt,partial:pdfData.partial||pdfFiltered.unknownCount>0,stale:pdfData.stale,options:pdfOptions};
              const html=buildAmendmentsPdfHtml(reportInput);setPdfReport(reportInput);setPdfReportScope(stableOwnerScope);setPdfDownloadError("");
              setPdfPreview(html);setPdfOpen(false);
            }catch(reason){setPdfError(reason instanceof Error?reason.message:"Não foi possível abrir o relatório.");}
          }}>Gerar PDF</Button></div>
        </DialogContent>
      </Dialog>
      <Dialog open={pdfPreview!==null&&contextReady&&pdfReportScope===stableOwnerScope} onOpenChange={open=>{if(!open)setPdfPreview(null);}}><DialogContent className="amendments-pdf-preview"><DialogHeader><DialogTitle>Prévia do relatório</DialogTitle><DialogDescription>Confira as emendas e os destinos do recorte antes de baixar o PDF. Os totais da emenda completa estão identificados separadamente.</DialogDescription></DialogHeader><iframe title="Relatório de emendas do recorte selecionado" srcDoc={pdfPreview||''} sandbox="allow-same-origin allow-modals"/>{pdfDownloadError&&<p role="alert" className="amendments-pdf-error">{pdfDownloadError}</p>}<div className="amendments-pdf-actions"><Button variant="outline" onClick={()=>setPdfPreview(null)}>Fechar</Button><Button disabled={!pdfReport||pdfDownloading||!contextReady||pdfReportScope!==stableOwnerScope} onClick={async()=>{if(!pdfReport||pdfReportScope!==stableOwnerScope)return;const reportScope=stableOwnerScope,controller=new AbortController();pdfDownloadAbort.current=controller;setPdfDownloading(true);setPdfDownloadError("");try{const {downloadAmendmentsPdf}=await import("./amendments-pdf-document");if(ownerScopeRef.current!==reportScope)controller.abort();await downloadAmendmentsPdf(pdfReport,{signal:controller.signal,canDownload:()=>ownerScopeRef.current===reportScope&&pdfDownloadAbort.current===controller});}catch{if(!controller.signal.aborted&&ownerScopeRef.current===reportScope)setPdfDownloadError("Não foi possível gerar ou baixar o PDF. Confira a conexão e tente novamente.");}finally{if(ownerScopeRef.current===reportScope&&pdfDownloadAbort.current===controller)setPdfDownloading(false);}}}>{pdfDownloading?"Gerando PDF…":"Baixar PDF"}</Button></div></DialogContent></Dialog>
      <nav className="amendments-section-map" aria-label="Mapa de navegação da página">
        <details ref={sectionNav}><summary><span className="section-map-symbol" aria-hidden="true">⌖</span><span className="section-map-label"><strong>Mapa da página</strong><small>{dashboardSections.find(item=>item.key===openSection)?.title||"Seções"}</small></span><span className="section-map-chevron" aria-hidden="true">⌄</span></summary>
          <div>{dashboardSections.map(item=><button type="button" key={item.key} aria-current={openSection===item.key?"location":undefined} onClick={()=>openDashboardSection(item.key)}>{item.title}</button>)}</div>
        </details>
      </nav>
      <p className="demo-note">
        {context?.name || defaultName} · {selectedYears.join(', ') || "…"} · Todas as emendas individuais armazenadas dos exercícios selecionados deste tenant. Valores coletivos não integram os indicadores pessoais.
      </p>
      <section className="panorama-static" data-section="panorama" id="amendments-section-panorama" aria-label="Panorama dos exercícios selecionados">
      {error && (
        <p role="alert" className="reference-note error-state">
          {error}
        </p>
      )}
      {snapshot?.result.cacheStatus === "miss" && (
        <p role="status" className="reference-note">
          Ainda não há coleta armazenada para os exercícios selecionados.
        </p>
      )}
      <section className="card panel house-position" aria-labelledby="house-position-title">
        <header className="house-position-head">
          <div>
            <p className="eyebrow">Posição na Casa · emendas individuais</p>
            <h2 id="house-position-title">Execução vigente na Câmara</h2>
          </div>
          <span className="house-position-scope">
            {housePositionYear
              ? selectedYears.length > 1
                ? `Execução ${housePositionYear} · isolada de ${selectedYears.length} exercícios selecionados`
                : `Execução ${housePositionYear}`
              : `Selecione a execução vigente (${executionYear})`}
          </span>
        </header>
        <div className="house-position-grid">
          {[
            {key:"rank",label:"Classificação na Câmara",value:housePositionAvailable&&housePosition.rank!==null?`${housePosition.rank}º`:null,detail:housePositionAvailable&&housePosition.totalDeputies!==null?`de ${housePosition.totalDeputies} parlamentares, em percentual pago.`:"Comparação indisponível."},
            {key:"paid",label:"Cota individual paga",value:housePositionAvailable?percentage(housePosition.paidPercentage):null,detail:"Percentual pago do parlamentar."},
            {key:"house",label:"Média da Casa",value:housePositionAvailable?percentage(housePosition.houseAveragePercentage):null,detail:"Referência para a Câmara dos Deputados."},
            {key:"state",label:`Média da bancada${housePositionAvailable&&housePosition.state?` de ${housePosition.state}`:""}`,value:housePositionAvailable?percentage(housePosition.stateAveragePercentage):null,detail:housePositionAvailable&&housePosition.state?`Referência para a bancada de ${housePosition.state}.`:"Referência para a bancada estadual."},
          ].map(item=><article className="house-position-metric" key={item.key}>
            <span>{item.label}</span>
            {housePositionBusy?<Skeleton className="line house-position-value-skeleton"/>:<strong className={!item.value?"unavailable":undefined}>{item.value||"Não informado"}</strong>}
            <p>{item.detail}</p>
          </article>)}
        </div>
        <article className="house-position-scenario">
          <div>
            <p className="eyebrow">Cenário do relatório</p>
            <h3>Empenhado, aguardando pagamento</h3>
          </div>
          {housePositionBusy?<><Skeleton className="line scenario-line"/><Skeleton className="line scenario-line short"/></>:housePositionAvailable&&housePosition.currentExecution&&housePosition.committedAwaitingPayment!==null&&housePosition.projectedRank!==null?(
            <p>Há <strong className="house-position-scenario-amount">{reportMoney(housePosition.committedAwaitingPayment)}</strong> empenhados aguardando pagamento. Se esse valor fosse pago, a posição indicada no relatório iria para <strong className="house-position-scenario-rank">{housePosition.projectedRank}º</strong>.</p>
          ):<p className="unavailable">{housePositionError||housePosition?.message||`O cenário é calculado somente para a execução vigente (${executionYear}).`}</p>}
        </article>
      </section>
      <section className="kpis" aria-label="Indicadores dos exercícios selecionados">
        {(["budget", "proposals", "committed", "paid"] as const).map((key, index) => {
          const item = metric(key);
          return (
          <div className="flow-step" key={item.key}>
          <article
            key={item.key}
            className="card kpi flow-kpi"
            style={tone(["primary", "primary", "success", "warning"][index])}
          >
            <div className="kpi-label">
              <span>{key === "proposals" ? "Propostas vigentes" : item.label}</span>
              <span title="Percentual não publicado">—</span>
            </div>
            {loading ? (
              <Skeleton className="line kpi-value-skeleton" />
            ) : (
              <p
                title={reportMoney(ready ? item.amount : null)}
                className={`kpi-value${!ready || item.amount === null ? " unavailable" : ""}`}
              >
                {ready ? compactMoney(item.amount) : "Não informado"}
              </p>
            )}
            <div className="kpi-foot">
              {loading ? (
                <Skeleton className="line foot-line" />
              ) : ready && item.covered < item.total ? (
                <a className="query-limit-link" href={amendmentsQueryLimitsHref}>
                  {coverage(item.key)}
                </a>
              ) : (
                <span>{coverage(item.key)}</span>
              )}
              <span
                className="spark unavailable"
                role="img"
                aria-label="Série histórica indisponível"
                title="Série histórica indisponível"
              />
            </div>
            <details className="kpi-explanation">
              <summary>Entenda o indicador</summary>
              <p><b>Para que serve:</b> {dashboardIndicatorHelp[item.key].purpose}</p>
              <p><b>Cálculo:</b> {dashboardIndicatorHelp[item.key].calculation} Somente emendas com valor confirmado entram no total; a cobertura aparece acima.</p>
            </details>
          </article>
          {index < 3 && <span className="flow-arrow" aria-hidden="true">→</span>}
          </div>
        );})}
      </section>
      <p className="flow-note">Dotação, proposta, empenho e pagamento são leituras independentes; os valores não devem ser somados entre etapas.</p>
      </section>
      <DashboardDisclosure section="analyses" title="Análises" subtitle="Situações, comparações, cobertura e ranking territorial" open={openSection==="analyses"} onToggle={()=>setOpenSection(current=>current==="analyses"?null:"analyses")}>
      <section className="insight-grid" aria-label="Gráficos de análise das emendas">
        <article className="card panel execution-stages" aria-labelledby="execution-stages-title">
          <header className="panel-head">
            <div>
              <p className="eyebrow">Retrato das emendas</p>
              <h2 id="execution-stages-title">Etapa financeira por emenda</h2>
              <p>Uma categoria por emenda · dotação, empenho e pago confirmados</p>
            </div>
            {ready&&executionStages.classified<executionStages.total?(
              <a className="coverage query-limit-link" href={amendmentsQueryLimitsHref}>{executionStages.classified}/{executionStages.total} classificadas</a>
            ):<span className="coverage">{ready?`${executionStages.classified}/${executionStages.total} classificadas`:"Cobertura indisponível"}</span>}
          </header>
          {loading?(
            <div className="chart-loading" role="status"><span className="sr-only">Carregando etapas financeiras…</span><Skeleton className="ring" /><div><Skeleton className="line" /><Skeleton className="line" /><Skeleton className="line" /></div></div>
          ):!ready||!executionStages.total?(
            <p className="chart-empty">Distribuição indisponível neste retrato.</p>
          ):(
            <div className="execution-stages-body">
              <div className="execution-ring" style={{background:stageGradient}} role="img" aria-label={stageEntries.map(entry=>`${entry.label}: ${entry.count}`).join("; ")}>
                <div><strong>{executionStages.classified}</strong><span>de {executionStages.total}<br />classificadas</span></div>
              </div>
              <ul className="execution-legend">{stageEntries.map(entry=>(
                <li key={entry.key}><span className="stage-dot" style={{background:entry.color}} aria-hidden="true" /><span>{entry.label}</span><strong>{entry.count}</strong></li>
              ))}</ul>
            </div>
          )}
          <p className="chart-method">Cada emenda entra na etapa mais avançada com valor positivo. A classificação exige as três métricas confirmadas; pago inclui restos pagos.</p>
        </article>
        <article className="card panel indication-pressure" aria-labelledby="indication-pressure-title">
          <header className="panel-head">
            <div>
              <p className="eyebrow">Leitura por emenda</p>
              <h2 id="indication-pressure-title">Indicações que pedem atenção</h2>
              <p>Comparações independentes · valores não devem ser somados</p>
            </div>
          </header>
          <div className="pressure-coverage">
            {[
              {label:"Acima da dotação",count:pressureRanking.aboveBudgetCovered},
              {label:"Ainda não empenhado",count:pressureRanking.notCommittedCovered},
            ].map(item=>ready&&item.count<pressureRanking.total?(
              <a key={item.label} className="query-limit-link" href={amendmentsQueryLimitsHref}>{item.label}: {item.count}/{pressureRanking.total}</a>
            ):<span key={item.label}>{item.label}: {ready?`${item.count}/${pressureRanking.total}`:"—"}</span>)}
          </div>
          {loading?(
            <div className="pressure-loading" role="status"><span className="sr-only">Carregando comparações de indicações…</span>{Array.from({length:3},(_,index)=><Skeleton key={index} className="line" />)}</div>
          ):!ready||(!pressureRanking.aboveBudgetCovered&&!pressureRanking.notCommittedCovered)?(
            <p className="chart-empty">Comparações indisponíveis neste retrato.</p>
          ):!pressureRanking.items.length?(
            <p className="chart-empty">Nenhum valor positivo entre as comparações confirmadas.</p>
          ):(
            <ol className="pressure-list">{pressureRanking.items.map(item=><li key={item.amendment}>
                <AmendmentNumberLink context={amendmentContexts.get(item.amendment)!} prefix="Emenda " onClick={()=>{setOpenSection("consultation");setType("RP6");setTerritory({uf: "", municipality: ""});setTerritoryFilter({states:[],municipalities:[]});setQuery(item.amendment);}} />
                {[
                  {key:"aboveBudget",label:"Acima da dotação",value:item.aboveBudget,tone:"danger"},
                  {key:"notCommitted",label:"Ainda não empenhado",value:item.notCommitted,tone:"violet"},
                ].map(line=><div className={`pressure-line ${line.tone}`} key={line.key}>
                  <span>{line.label}</span><strong>{line.value===null?"Não informado":reportMoney(line.value)}</strong>
                  <div className="pressure-track" aria-hidden="true"><span style={{width:`${line.value===null?0:line.value/pressureMaximum*100}%`}} /></div>
                </div>)}
              </li>)}</ol>
          )}
          {ready&&pressureRanking.positiveCount>pressureRanking.items.length&&<p className="chart-method">Mais {pressureRanking.positiveCount-pressureRanking.items.length} emendas com comparação positiva confirmada.</p>}
        </article>
      </section>
      <AmendmentsInsightCharts
        rows={snapshot?.rows || []}
        sources={snapshot?.result.sources || []}
        loading={loading}
        onSelectAmendment={(amendment) => {
          setType("RP6");
          setOpenSection("consultation");setTerritory({uf: "", municipality: ""});setTerritoryFilter({states:[],municipalities:[]});setQuery(amendment);
        }}
      />
      <AmendmentsMunicipalityRanking rows={snapshot?.rows||[]} loading={loading}/>
      </DashboardDisclosure>
      <DashboardDisclosure section="consultation" title="Consulta de emendas" subtitle="Detalhamento territorial e registros por emenda" open={openSection==="consultation"} onToggle={()=>setOpenSection(current=>current==="consultation"?null:"consultation")}>
      <section className="card consultation" aria-labelledby="consultation-title">
        <header className="consultation-head">
          <div>
            <p className="eyebrow">Consulta detalhada</p>
            <h2 id="consultation-title">Emenda por emenda</h2>
            <p>
              Classificação e programa, valores da emenda, leitura contextual e propostas e
              beneficiários publicados nas fontes.
            </p>
          </div>
          <span className="result-count">
            {loading ? (
              <Skeleton className="line result-count-line" />
            ) : listingReady ? (
              `${visible.length} emendas na consulta`
            ) : (
              "Aguardando retrato"
            )}
          </span>
        </header>
        {queryResult.messages.map(message=><p role="status" key={message}>{message}</p>)}
        <button type="button" className="ghost-button" disabled={loading||!selectedYears.length} onClick={()=>{clearAmendmentsCachePrefix('snapshot',[cacheOwner,tenantId]);clearAmendmentsCachePrefix('collective',[cacheOwner,tenantId]);clearAmendmentsCachePrefix('collective-read',[cacheOwner,tenantId]);setRevision(value=>value+1);}}>Atualizar retrato</button>
        {hasTerritoryFilter(territoryFilter)&&<p role="status">Filtro territorial: {territoryFilterLabel(territoryFilter)} · {visible.length} emendas <button type="button" className="ghost-button" onClick={()=>setTerritoryFilter({states:[],municipalities:[]})}>Limpar seleção territorial</button></p>}
        {selectedTypes.some(value=>value!=='RP6')&&<div><p>A consulta automática lê somente retratos já salvos. A ação abaixo consulta fontes externas coletivas.</p><button type="button" className="ghost-button" disabled={collectiveBusy||!identityKey||!selectedYears.length} onClick={async()=>{const requestScope=scope;setCollectiveBusy(true);setCollectiveError('');try{const values=await Promise.all(selectedYears.map(async selectedYear=>{const {data}=await requestAmendments<CollectiveSnapshot>(tenantId,'collectiveSearch',{filter:{year:selectedYear}});return {year:selectedYear,data};}));if(readScopeRef.current!==requestScope)return;for(const item of values)writeAmendmentsCache('collective',[cacheOwner,tenantId,identityKey,item.year,'full'],item.data);clearAmendmentsCachePrefix('collective-read',[cacheOwner,tenantId,identityKey]);setCollectiveYears(values);}catch{if(readScopeRef.current===requestScope)setCollectiveError('Consulta externa coletiva indisponível. O retrato anterior permanece identificado.');}finally{if(readScopeRef.current===requestScope)setCollectiveBusy(false);}}}>Consultar fontes coletivas</button></div>}
        <AmendmentsTerritoryDetails selection={territory} onSelectionChange={setTerritory} rows={territorialOptions} loading={loading || collectiveBusy} />
        {(loading || collectiveBusy) && (
          <p className="sr-only" role="status">
            {collectiveBusy
              ? "Lendo vínculos coletivos já salvos…"
              : "Carregando todas as páginas do exercício…"}
          </p>
        )}
        {loading && (
          <div className="amendment-skeleton-list" data-loading-skeleton="amendments">
            <AmendmentCardSkeleton />
            <AmendmentCardSkeleton compact />
          </div>
        )}
        {type !== "RP6" && (
          <p className="reference-note">
            Vínculos coletivos sem atribuição pessoal. Valores institucionais e observações por
            fonte ficam na expansão; não integram os indicadores RP6.
            {collective?.partial && (
              <>
                {" "}
                <a className="query-limit-link" href={amendmentsQueryLimitsHref}>
                  Consulta coletiva parcial.
                </a>
              </>
            )}
          </p>
        )}
        {collectiveError && type !== "RP6" && (
          <p role="alert" className="reference-note error-state">
            {collectiveError}
          </p>
        )}
        {type==='RP6'&&tracking.error&&<p className="reference-note error-state" role="alert">{tracking.error}</p>}
        {listingReady &&
          visible
            .map((row) => (
              <div key={`${proposalScope}:${row.amendment}`}>
              {import.meta.env.DEV&&row.essential.rp==='RP6'&&<button className="ghost-button" type="button" onClick={()=>{setDiagnosticSelection(row.amendment);window.scrollTo({top:0,behavior:'smooth'});}}>Rastrear valores da emenda {row.amendment} · dev</button>}
              <AmendmentResultCard
                row={row}
                initiallyExpanded={false}
                collapsible
                tenantId={row.essential.rp === "RP6" ? tenantId : undefined}
                proposalCache={proposalCache}
                tracked={tracking.data?.items.some(item=>item.amendment===row.amendment)}
                trackingReady={!!tracking.data}
                trackingBusy={tracking.mutating===row.amendment}
                onToggleTracking={row.essential.rp==='RP6'?()=>void tracking.setTracked(row.amendment,!tracking.data?.items.some(item=>item.amendment===row.amendment)).catch(()=>{}):undefined}
              /></div>
            ))}
        {!loading && collectiveBusy && <AmendmentCardSkeleton compact />}
        {listingReady &&
          !collectiveBusy &&
          (type === "RP6" || !collectiveError) &&
          !visible.length && (
            <p className="reference-note">
              {queryResult.unknownCount?'A classificação depende de acompanhamento indisponível. Nenhuma ausência foi confirmada.':collectiveMissingYears.length&&selectedTypes.some(value=>value!=='RP6')||snapshot?.missingYears.length?'Nenhuma emenda identificada nos retratos disponíveis para o recorte. Exercícios e fontes ausentes não equivalem a zero.':'Nenhuma emenda encontrada neste retrato para os filtros selecionados.'}
            </p>
          )}
      </section>
      </DashboardDisclosure>
      <DashboardDisclosure section="programs" title="Consulta de programas" subtitle="Programas disponíveis e seus prazos" open={openSection==="programs"} onToggle={()=>setOpenSection(current=>current==="programs"?null:"programs")}>
        <section className="card panel amendments-programs-panel" aria-label="Programas disponíveis">
          {openSection==="programs"&&<AmendmentsAlertsPage tenantId={tenantId} kind="programs" programView="programs" embedded cacheUserId={cacheOwner}/>}
        </section>
      </DashboardDisclosure>
      <DashboardDisclosure section="alerts" title="Alertas" subtitle="Movimentações e programas monitorados" meta={<span className="dashboard-alert-counts" aria-label="Alertas não lidos por origem">
        <span className="dashboard-alert-count source-amendments" data-alert-source="amendments" title={alertCounts?`${alertCounts.amendments} alertas de emendas não lidos ${alertCounts.global?"no escopo do tenant":"no retrato disponível"}`:"Contagem de alertas de emendas indisponível"}>Emendas <b>{alertCounts?alertCounts.amendments:"—"}</b></span>
        <span className="dashboard-alert-count source-programs" data-alert-source="programs" title={alertCounts?`${alertCounts.programs} alertas de programas não lidos ${alertCounts.global?"no escopo do tenant":"no retrato disponível"}`:"Contagem de alertas de programas indisponível"}>Programas <b>{alertCounts?alertCounts.programs:"—"}</b></span>
      </span>} open={openSection==="alerts"} onToggle={()=>setOpenSection(current=>current==="alerts"?null:"alerts")}>
      <section className="card panel amendments-alerts-panel" id="amendments-alerts" aria-labelledby="amendments-alerts-title">
        <header className="panel-head">
          <div><p className="eyebrow">Monitoramento</p><h2 id="amendments-alerts-title">Alertas</h2><p>Movimentações publicadas e alterações de programas do tenant.</p></div>
          <div className="amendments-alerts-actions"><button type="button" className="ghost-button" disabled={markingAllAlerts} onClick={()=>void markAllAlertsRead()}>{markingAllAlerts?"Marcando todos…":"Marcar todas como lidas"}</button><div className="amendments-alerts-tabs" role="tablist" aria-label="Tipo de alerta">
            <button type="button" role="tab" aria-selected={alertsTab==="amendments"} aria-controls="amendments-alerts-content" onClick={()=>{setAlertsTab("amendments");window.location.hash="amendments-alerts-amendments";}}>Emendas</button>
            <button type="button" role="tab" aria-selected={alertsTab==="programs"} aria-controls="amendments-alerts-content" onClick={()=>{setAlertsTab("programs");window.location.hash="amendments-alerts-programs";}}>Programas</button>
          </div>
          </div>
        </header>
        {markAllMessage&&<p className="amendments-alerts-feedback" role="status">{markAllMessage}</p>}
        <div id="amendments-alerts-content" role="tabpanel">
          <AmendmentsAlertsPage key={`${alertsTab}:${alertsRevision}`} tenantId={tenantId} kind={alertsTab} embedded programView={alertsTab==="programs"?"alerts":"all"} cacheUserId={cacheOwner} amendmentContexts={amendmentContexts} onSelectAmendment={(amendment,rp)=>{
            const targetYear=Number(amendment.slice(0,4));
            if(context?.years.includes(targetYear))setSelectedYears([targetYear]);
            setType(/^(RP3|RP5|RP7|RP8|RP9)$/.test(rp||"")?rp!:"RP6");
            setOpenSection("consultation");setTerritory({uf: "", municipality: ""});setTerritoryFilter({states:[],municipalities:[]});setQuery(amendment);
          }}/>
        </div>
      </section>
      </DashboardDisclosure>
      <DashboardDisclosure section="limits" title="Limites da consulta" subtitle="Cobertura parcial e regras de interpretação" open={openSection==="limits"} onToggle={()=>setOpenSection(current=>current==="limits"?null:"limits")}>
      <section
        className="card panel query-limits"
        id={amendmentsQueryLimitsId}
        tabIndex={-1}
        aria-labelledby="amendments-query-limits-title"
      >
        <header className="panel-head">
          <div>
            <p className="eyebrow">Cobertura e interpretação</p>
            <h2 id="amendments-query-limits-title">Limites da consulta</h2>
            <p>Restrições ativas do retrato e regras para leitura dos valores.</p>
          </div>
          <span className="coverage">
            {loading
              ? "Verificando"
              : ready
                ? `${activeQueryLimitCount} ${activeQueryLimitCount === 1 ? "limite ativo" : "limites ativos"} · 1 regra de escopo`
                : "Cobertura indisponível"}
          </span>
        </header>
        {loading ? (
          <div className="query-limits-skeleton" aria-hidden="true">
            <Skeleton className="line" />
            <Skeleton className="line" />
          </div>
        ) : queryLimits.length ? (
          <ul className="query-limit-list">
            {queryLimits.map((limit) => {
              const context = amendmentContexts.get(limit.title.replace(/^Emenda /, ""));
              return <li key={limit.key} id={limit.key} tabIndex={-1}>
                <details className="query-limit-disclosure">
                <AmendmentLimitSummary title={limit.title} context={context && amendmentLimitId(context.amendment) === limit.key ? context : undefined}/>
                <div className="query-limit-details">
                  {(Array.isArray(limit.detail) ? limit.detail : [limit.detail]).map((detail, index) => {
                    const { label, text } = queryLimitParts(detail);
                    return <p key={`${limit.key}-${index}`}>
                      {label && <b>{label}:</b>} {text}
                    </p>;
                  })}
                  {context && amendmentLimitId(context.amendment) === limit.key && <AmendmentNumberLink context={context} prefix="Abrir emenda " onClick={()=>{setOpenSection("consultation");setType("RP6");setTerritory({uf: "", municipality: ""});setTerritoryFilter({states:[],municipalities:[]});setQuery(context.amendment);}} />}
                </div>
                </details>
              </li>;
            })}
          </ul>
        ) : (
          <p className="query-limits-clear">
            Nenhum limite adicional foi informado pelas fontes neste retrato.
          </p>
        )}
      </section>
      </DashboardDisclosure>
      <DashboardDisclosure section="sources" title="Saúde das fontes" subtitle="Cobertura e atualização publicadas por fonte" open={openSection==="sources"} onToggle={()=>setOpenSection(current=>current==="sources"?null:"sources")}>
      <section className="card panel source-health-disclosure">
        <div className="source-list">
          {selectedYears.map(selectedYear=><div className="source-year-group" key={selectedYear}><h3>Exercício {selectedYear}</h3>{sourceIds.map((id) => {
            const source = sources.find((item) => item.source === id && item.year===selectedYear);
            const missingSnapshot=snapshot?.missingYears.includes(selectedYear);
            const activation = id === "siop" ? siopActivationLabel(sourceSettings, source?.status) : null;
            const fnasPending=source?fnasAwaitingCollection(id,source.status,selectedYear):false;
            const stateLabel=missingSnapshot?"Retrato indisponível":fnasPending?"Sem coleta neste retrato":source?sourceState[source.status]||"Não informado":"Não informado";
            return <div className="source-row" key={id} title={missingSnapshot?`Sem retrato completo do exercício ${selectedYear}`:source?`Último retrato: ${fnasPending?fnasAwaitingCollectionMessage:source.message} · Posição: ${stamp(source.sourcePublishedAt)} · Último sucesso: ${stamp(source.successAt)}`:"Fonte não informada no retrato"}>
              <span className="source-name">{reportSources[id] || id}</span>
              {loading?<Skeleton className="line source-state-line"/>:source?.status!=="ok"||activation?<a className="source-state partial query-limit-link" href={amendmentsQueryLimitsHref}>{missingSnapshot?stateLabel:activation||stateLabel}</a>:<span className="source-state">{stateLabel}</span>}
              <div className={loading?"loading-skeleton source-track-skeleton":"track unavailable"} title="Percentual de cobertura da fonte não publicado"/>
            </div>;
          })}</div>)}
        </div>
      </section>
      </DashboardDisclosure>
      <AmendmentsSiopSettings
        key={tenantId}
        tenantId={tenantId}
        cacheUserId={cacheUserId}
        onSettings={setSourceSettings}
        onChanged={() => {
          for(const selectedYear of selectedYears){
            clearAmendmentsCachePrefix("snapshot",[cacheOwner,tenantId]);
            clearAmendmentsCachePrefix("collective",[cacheOwner,tenantId]);clearAmendmentsCachePrefix("collective-read",[cacheOwner,tenantId]);
            clearAmendmentsCachePrefix("beneficiary-profile",[cacheOwner,tenantId,selectedYear]);
          }
          setRevision((value) => value + 1);
        }}
      />
    </div>
  );
}

function NeuralMap() {
  return (
    <svg className="neural-map" viewBox="0 0 650 300" aria-hidden="true">
      <defs>
        <linearGradient id="neural-line" x1="0" x2="1">
          <stop stopColor="#729afa" stopOpacity=".05" />
          <stop offset=".55" stopColor="#a6c5ff" stopOpacity=".55" />
          <stop offset="1" stopColor="#a78bfa" stopOpacity=".12" />
        </linearGradient>
      </defs>
      <path d="M77 247C190 226 190 90 303 92S427 226 585 151" />
      <path d="M75 104C189 118 229 202 345 177S455 54 599 83" />
      {[
        [148, 60, 212, 220],
        [148, 60, 355, 46],
        [212, 220, 430, 240],
        [355, 46, 510, 132],
        [345, 177, 510, 132],
        [510, 132, 585, 151],
      ].map(([x1, y1, x2, y2], i) => (
        <line key={i} {...{ x1, y1, x2, y2 }} />
      ))}
      {[
        [77, 247, 5],
        [75, 104, 4],
        [148, 60, 6],
        [212, 220, 5],
        [345, 177, 8],
        [303, 92, 5],
        [355, 46, 4],
        [430, 240, 5],
        [510, 132, 7],
        [585, 151, 4],
        [599, 83, 5],
      ].map(([cx, cy, r], i) => (
        <circle
          key={i}
          {...{ cx, cy, r }}
          className={i === 4 ? "core" : i % 2 ? "node-a" : "node-b"}
        />
      ))}
    </svg>
  );
}
