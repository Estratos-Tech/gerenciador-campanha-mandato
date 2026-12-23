"use client";
import { SpatialButton } from "@/design-system";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { BackendCallableError } from "@/lib/backend/callables";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LayoutGrid, List, Search, SlidersHorizontal, ChevronDown, X } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { leadershipWrite } from "@/lib/backend/leader-registration";
import { AvatarInitials, GlassPanel } from "@/components/ui/SpatialPrimitives";
import { SpatialPagination } from "@/components/ui/SpatialPagination";
import { SpatialFilterBar, SpatialSelectField } from "@/components/ui/FormControls";
import {
  directoryError, initialDirectoryFilters, leaderDirectoryQuery, leaderProfileQuery, leadershipRead, offices, stateCodes,
  type DirectoryFilters, type DirectoryPosition, type Leader,
} from "@/lib/backend/political-directory";

import { leaderEntriesQuery } from "@/lib/backend/leader-profile";
import { ReceptionView } from "./PoliticalReceptionView";
import { listIntakeCaptures, type IntakeCapture } from "@/lib/backend/political-intake";
import { IntakeAcceptanceDialog } from './IntakeAcceptanceDialog';

const initialFilters = initialDirectoryFilters;
const initialPosition: DirectoryPosition = {
  draft: initialFilters, filters: initialFilters, cursors: [null], query: "", view: "grid",
};
const subdued = "text-light-on-surface-variant dark:text-dark-on-surface-variant";
const control = "w-full min-w-0 rounded px-3 py-2 atomic-border text-body-sm bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface dark:text-dark-on-surface focus-visible:outline-2 focus-visible:outline-offset-2";
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded px-3 py-2 text-label-sm atomic-border focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";
const primaryButton = `${button} bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-soft-btn`;
const selected = "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container";
const stateOptions = Object.keys(stateCodes).sort() as Array<keyof typeof stateCodes>;

const officeLabel = (leader: Leader) => leader.officeDeclared ? offices[leader.officeDeclared] : "Cargo não declarado";
const officeAndParty = (leader: Leader) => `${officeLabel(leader)} · ${leader.partyDeclared || "Sem partido declarado"}`;
const statusLabel = (leader: Leader) => leader.active ? "Ativa" : "Inativa";
const location = (leader: Leader) =>
  [leader.municipalityNameDeclared, leader.uf].filter(Boolean).join(" / ") || "Localidade não declarada";
const searchable = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
const profileHref = (id: string) => `/liderancas/${encodeURIComponent(id)}`;
type DirectoryEntry = Leader & { entryKind: "leader" | "capture"; capture?: IntakeCapture };
const captureEntry = (capture: IntakeCapture): DirectoryEntry => ({
  id: `capture:${capture.id}`, name: capture.name ?? "Cadastro retirado", active: capture.state === "received",
  officeDeclared: null, partyDeclared: null, uf: null, municipalityCodeDeclared: null, municipalityNameDeclared: null,
  entryKind: "capture", capture,
});

function FailureNotice({ failure, retry, restart }: {
  failure: ReturnType<typeof directoryError>;
  retry: () => void;
  restart?: () => void;
}) {
  return <GlassPanel className="p-gutter-md">
    <p role="alert">{failure.message}</p>
    {failure.restart && restart
      ? <SpatialButton variant="outline" className={`${button} mt-3`} onClick={restart}>Voltar à primeira página</SpatialButton>
      : failure.retry && <SpatialButton variant="outline" className={`${button} mt-3`} onClick={retry}>Tentar novamente</SpatialButton>}
  </GlassPanel>;
}

export function DiretorioLiderancasView({ initialReceptionOpen = false }: { initialReceptionOpen?: boolean }) {
  const router = useRouter();
  const { leaderDirectoryReturn, hasDestination, hasPermission, markSessionRevoked, snapshotTimestamp, sessionRevoked } = useMandato();
  const client = useQueryClient();
  const [restore] = useState(() => leaderDirectoryReturn.current);
  const [position, setPosition] = useState(() => restore?.position ?? initialPosition);
  const [expanded,setExpanded]=useState(false);
  const [receptionOpen, setReceptionOpen] = useState(initialReceptionOpen);
  const receptionTrigger = useRef<HTMLButtonElement>(null);
  const [filterError, setFilterError] = useState("");
  const [directoryType, setDirectoryType] = useState<"leadership" | "voter">("leadership");
  const [accepting, setAccepting] = useState<string | null>(null);
  const [pendingPages, setPendingPages] = useState<(string|null)[]>([null]);
  const resultRegion = useRef<HTMLDivElement>(null);
  const tableRegion = useRef<HTMLDivElement>(null);
  const { draft, filters, cursors, query, view } = position;
  const cursor = cursors.at(-1) ?? null;
  const filterCount = Object.keys(filters).filter(k=>filters[k as keyof DirectoryFilters]!==initialFilters[k as keyof DirectoryFilters]).length;
  const directory = useQuery({ ...leaderDirectoryQuery(snapshotTimestamp, filters, cursor), enabled: directoryType === "leadership" });
  const captures = useQuery({
    queryKey: ["directory-captures", snapshotTimestamp, directoryType, directoryType === 'voter' ? cursor : pendingPages.at(-1)],
    queryFn: () => listIntakeCaptures(directoryType === "voter" ? cursor : pendingPages.at(-1) ?? null, directoryType, undefined, directoryType === 'leadership'),
    enabled: !sessionRevoked && hasPermission(leadershipRead) && (directoryType === 'voter' || cursor === null), staleTime: 15_000,
  });
  useEffect(() => {
    if ([directory.error, captures.error].some(error => error instanceof BackendCallableError && ["permission-denied", "unauthenticated"].includes(error.code))) {
      markSessionRevoked();
    }
  }, [directory.error, captures.error, markSessionRevoked]);
  const data = directoryType === "leadership"
    ? directory.isError || !directory.data ? undefined : { ...directory.data, items: [...directory.data.items.map(item => ({ ...item, entryKind: "leader" as const })), ...(cursor === null ? captures.data?.items ?? [] : []).map(captureEntry)] }
    : captures.isError || !captures.data ? undefined : { items: captures.data.items.map(captureEntry), nextAfterId: captures.data.nextAfterId, scanned: captures.data.items.length };
  const ready = directoryType === "leadership" ? !directory.isPending && (cursor !== null || !captures.isPending) : !captures.isPending;
  const term = searchable(query.trim());
  const visible = data?.items.filter(leader => !term ||
    [leader.name, location(leader), officeLabel(leader), leader.partyDeclared ?? ""].some(field =>
      searchable(field).includes(term))) ?? [];
  const nextAfterId = directoryType === "leadership" ? directory.data?.nextAfterId ?? null : captures.data?.nextAfterId ?? null;
  const showReception = hasDestination("political.reception") && hasPermission("politica.recepcao.read");
  const showRegistration = hasPermission(leadershipWrite);
  const canReadProposals = hasPermission("orcamento.emendas.read");
  const proposalQueries = useQueries({
    queries: visible.filter(leader => leader.entryKind === "leader").map(leader => ({
      ...leaderEntriesQuery(leader.id, "proposals", null, true),
      enabled: view === "grid" && canReadProposals,
    })),
  });

  useEffect(() => setReceptionOpen(initialReceptionOpen), [initialReceptionOpen]);
  useEffect(() => {
    if (!receptionOpen) return;
    const onEscape = (event: KeyboardEvent) => { if (event.key === "Escape") closeReception(); };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [receptionOpen]);

  function closeReception() {
    setReceptionOpen(false);
    if (initialReceptionOpen) router.replace("/diretorio-liderancas");
    else receptionTrigger.current?.focus();
  }

  useEffect(() => {
    if (!restore || !ready || leaderDirectoryReturn.current !== restore) return;
    const frame = requestAnimationFrame(() => {
      leaderDirectoryReturn.current = null;
      const link = resultRegion.current?.querySelector<HTMLAnchorElement>(`[data-leader-id="${restore.leaderId}"]`);
      (link ?? resultRegion.current)?.focus({ preventScroll: true });
      if (tableRegion.current) tableRegion.current.scrollLeft = restore.tableScrollLeft;
      window.scrollTo({ top: restore.scrollY, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, restore, leaderDirectoryReturn]);

  function updateDraft<K extends keyof DirectoryFilters>(field: K, value: DirectoryFilters[K]) {
    setFilterError("");
    setPosition(previous => ({ ...previous, draft: { ...previous.draft, [field]: value } }));
  }

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    const partyDeclared = draft.partyDeclared.trim().toUpperCase();
    const municipalityCodeDeclared = draft.municipalityCodeDeclared.trim();
    if (partyDeclared && !/^[A-Z0-9.-]{1,20}$/.test(partyDeclared)) {
      setFilterError("Informe uma sigla de partido com até 20 letras, números, pontos ou hifens.");
      return;
    }
    if (municipalityCodeDeclared && (!/^\d{7}$/.test(municipalityCodeDeclared) ||
        draft.uf && !municipalityCodeDeclared.startsWith(stateCodes[draft.uf]))) {
      setFilterError("Informe um código IBGE com 7 dígitos correspondente à UF selecionada.");
      return;
    }
    const applied = { ...draft, partyDeclared, municipalityCodeDeclared };
    setPosition(previous => ({ ...previous, draft: applied, filters: applied, cursors: [null] }));
    setFilterError("");
  }

  function clearFilters() {
    setFilterError("");
    setPosition(previous => ({ ...initialPosition, view: previous.view }));
  }

  function nextPage() {
    if (nextAfterId) setPosition(previous => ({ ...previous, cursors: [...previous.cursors, nextAfterId] }));
  }

  function prefetchProfile(id: string) {
    if (sessionRevoked || !hasDestination("political.leaders") || !hasPermission(leadershipRead)) return;
    void client.prefetchQuery(leaderProfileQuery(id));
    void client.prefetchQuery(leaderEntriesQuery(id, "notes", null, true));
    void import("./LeaderProfileView").catch(() => undefined);
  }

  function profileLink(leader: Leader) {
    return <Link href={profileHref(leader.id)} data-leader-id={leader.id} prefetch={false} scroll={false}
      aria-label={`Abrir perfil de ${leader.name} — ${location(leader)}`}
      onFocus={() => prefetchProfile(leader.id)}
      onMouseEnter={() => prefetchProfile(leader.id)}
      onPointerDown={() => prefetchProfile(leader.id)}
      onNavigate={() => {
        leaderDirectoryReturn.current = {
          position, scrollY: window.scrollY, tableScrollLeft: tableRegion.current?.scrollLeft ?? 0, leaderId: leader.id,
        };
      }} className={`${primaryButton} shrink-0`}>Abrir perfil</Link>;
  }
  function captureAction(leader: DirectoryEntry) {
    const capture = leader.capture;
    if (capture?.category === 'leadership' && capture.state === 'received' && !capture.acceptedLeaderId && showRegistration && !sessionRevoked)
      return <SpatialButton variant="primary" type="button" className={primaryButton} onClick={() => setAccepting(capture.id)}>Concluir cadastro</SpatialButton>;
    return <span className={`text-label-sm ${subdued}`}>{capture?.state === 'withdrawn' ? 'Cadastro retirado' : capture?.category === 'voter' ? 'Eleitor' : 'Aguardando aceite'}</span>;
  }

  return <div className="flex min-w-0 flex-1 flex-col gap-2 sm:gap-gutter-lg">
    <div className="flex flex-wrap items-end justify-between gap-2 sm:gap-gutter-md">
      <div className="flex max-w-prose flex-col gap-1">
        {process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.startsWith("demo-") && <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-light-tertiary-container px-2.5 py-0.5 text-label-sm text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container">TEST • Dados sintéticos</span>}
        <h1 aria-label="Recepção e Carômetro" className="font-headline text-title-lg leading-tight sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">Recepção e Carômetro</h1>
        <p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Identifique lideranças por município, entidade ou vínculos autorizados com emendas, eventos e fotos junto ao parlamentar.</p>
      </div>
      {(showReception || showRegistration) && <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>a]:flex-1">
        {showReception && <SpatialButton variant="outline" ref={receptionTrigger} type="button" aria-expanded={receptionOpen} aria-controls="reception-sidebar" className={button} onClick={() => setReceptionOpen(true)}>Abrir fila da recepção</SpatialButton>}
        {showRegistration && <Link href="/cadastro-lideranca" className={primaryButton}>Nova liderança</Link>}
      </div>}
    </div>
    {showReception && receptionOpen && <div className="fixed inset-0 z-[80]" role="presentation">
      <SpatialButton variant="outline" type="button" aria-label="Fechar fila da recepção" className="absolute inset-0 bg-light-on-surface/35 dark:bg-dark-on-surface/25" onClick={closeReception} />
      <aside id="reception-sidebar" aria-label="Fila da recepção" className="absolute inset-y-0 right-0 flex w-full max-w-[34rem] flex-col overflow-y-auto border-l border-light-outline-variant bg-light-surface p-gutter-md shadow-soft-premium dark:border-dark-outline-variant dark:bg-dark-surface">
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-light-outline-variant pb-3 dark:border-dark-outline-variant">
          <h2 className="font-headline text-title-md">Fila da recepção</h2>
          <SpatialButton variant="outline" type="button" className={button} aria-label="Fechar painel da recepção" onClick={closeReception}><X size={18} aria-hidden="true" /></SpatialButton>
        </div>
        <ReceptionView compact />
      </aside>
    </div>}
    <SpatialFilterBar className="p-3 sm:p-gutter-md">
      <form onSubmit={applyFilters} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-56">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true"/><label className="sr-only" htmlFor="directory-page-search">Buscar nesta página</label>
            <input id="directory-page-search" className={control+" pl-10"} type="search" value={query} maxLength={100}
              placeholder="Buscar na página por nome, município, cargo ou partido" aria-describedby="directory-search-scope"
              onChange={event => setPosition(previous => ({ ...previous, query: event.target.value }))} />
          </div>
          <SpatialButton variant="outline" type="button" className={button} aria-expanded={expanded} aria-controls="directory-filters" onClick={()=>setExpanded(!expanded)}>
            <SlidersHorizontal size={16}/>Filtros{filterCount>0&&<span className="rounded-full bg-light-primary px-1.5 text-light-on-primary">{filterCount}</span>}<ChevronDown size={16} className={expanded?"rotate-180":""}/>
          </SpatialButton>
          <div role="group" aria-label="Visualização" className="inline-flex rounded p-0.5 bg-light-surface-variant dark:bg-dark-surface-variant atomic-border">
            <SpatialButton variant="outline" size="sm" type="button" className={`inline-flex gap-1 items-center px-2 py-1 text-label-sm rounded-sm ${view === "grid" ? "bg-light-surface dark:bg-dark-surface shadow-soft-btn" : ""}`} aria-pressed={view === "grid"}
              onClick={() => setPosition(previous => ({ ...previous, view: "grid" }))}><LayoutGrid size={14} aria-hidden="true" /> Carômetro</SpatialButton>
            <SpatialButton variant="outline" size="sm" type="button" className={`inline-flex gap-1 items-center px-2 py-1 text-label-sm rounded-sm ${view === "list" ? "bg-light-surface dark:bg-dark-surface shadow-soft-btn" : ""}`} aria-pressed={view === "list"}
              onClick={() => setPosition(previous => ({ ...previous, view: "list" }))}><List size={14} aria-hidden="true" /> Lista</SpatialButton>
          </div>
        </div>
        <p id="directory-search-scope" className="sr-only">
          A busca por texto se aplica aos resultados da página atual.
        </p>
        <div className="flex overflow-x-auto sm:flex-wrap items-center gap-2 border-t border-light-outline-variant pt-2 dark:border-dark-outline-variant" aria-label="Tipo de cadastro">
          {([['leadership', 'Lideranças'], ['voter', 'Eleitores']] as const).map(([value, label]) => <SpatialButton variant="outline" key={value} type="button" aria-pressed={directoryType === value}
            className={`shrink-0 rounded-full px-3 py-1 text-label-sm ${directoryType === value ? selected : "bg-light-surface-variant dark:bg-dark-surface-variant"}`}
            onClick={() => { setDirectoryType(value); setPendingPages([null]); setPosition(previous => ({ ...previous, cursors: [null] })); }}>{label}</SpatialButton>)}
        </div>
        {directoryType === "leadership" && <div className="flex overflow-x-auto sm:flex-wrap items-center gap-2 border-t border-light-outline-variant pt-2 dark:border-dark-outline-variant" aria-label="Filtros de vínculo">
          {[
            ["Todos", true], ["Com propostas", false], ["Com Fotos Junto", false],
            ["Presentes em Eventos", false], ["Demandas Abertas", false],
          ].map(([label, active]) => <SpatialButton variant="primary" key={String(label)} type="button" disabled={!active}
            title={active ? "Exibe todas as lideranças da janela atual" : "Filtro depende de projeção de vínculos autorizada"}
            className={`shrink-0 rounded-full px-3 py-1 text-label-sm tabular-nums ${active
              ? "bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container"
              : "bg-light-surface-variant text-light-on-surface-variant opacity-60 dark:bg-dark-surface-variant dark:text-dark-on-surface-variant"}`}>
            {label}
          </SpatialButton>)}
        </div>}
        <p className={`text-label-sm ${subdued}`}>Filtros de vínculo e métricas indisponíveis.</p>
        <div id="directory-filters" hidden={!expanded}>
        <div className="grid grid-cols-2 items-end gap-3 xl:grid-cols-5">
          <SpatialSelectField
            label="Cargo"
            value={draft.officeDeclared}
            options={[{ value: "", label: "Qualquer cargo" }, ...Object.entries(offices).map(([value, label]) => ({ value, label }))] as Array<{ value: DirectoryFilters["officeDeclared"]; label: string }>}
            onChange={value => updateDraft("officeDeclared", value)}
          />
          <label className="grid gap-1 text-label-sm">Partido
            <input className={control} value={draft.partyDeclared} maxLength={20} placeholder="Sigla"
              onChange={event => updateDraft("partyDeclared", event.target.value)} />
          </label>
          <SpatialSelectField
            label="UF"
            value={draft.uf}
            options={[{ value: "", label: "Todas" }, ...stateOptions.map(uf => ({ value: uf, label: uf }))] as Array<{ value: DirectoryFilters["uf"]; label: string }>}
            onChange={value => updateDraft("uf", value)}
          />
          <SpatialSelectField
            label="Situação"
            value={draft.active ? "active" : "inactive"}
            options={[{ value: "active", label: "Ativas" }, { value: "inactive", label: "Inativas" }]}
            onChange={value => updateDraft("active", value === "active")}
          />
          <label className="col-span-2 grid gap-1 text-label-sm xl:col-span-1">Município (código IBGE)
            <input className={control} value={draft.municipalityCodeDeclared} inputMode="numeric" maxLength={7}
              onChange={event => updateDraft("municipalityCodeDeclared", event.target.value)} />
          </label>
        </div>
        {filterError && <p role="alert">{filterError}</p>}
        <div className="flex flex-wrap gap-2 mt-3">
          <SpatialButton variant="primary" type="submit" className={primaryButton}>Aplicar filtros</SpatialButton>
          <SpatialButton variant="outline" type="button" className={button} onClick={clearFilters}>Limpar filtros</SpatialButton>
        </div>
        </div>
      </form>
    </SpatialFilterBar>

    <div ref={resultRegion} tabIndex={-1} aria-label="Resultados do diretório" aria-busy={!ready} className="flex flex-1 flex-col gap-3">
      {!ready && <p role="status" className={subdued}>Carregando lideranças…</p>}
      {directory.isError && <FailureNotice failure={directoryError(directory.error)} retry={() => void directory.refetch()}
        restart={() => { if (cursor) setPosition(previous => ({ ...previous, cursors: [null] })); else void directory.refetch(); }} />}
      {captures.isError && <FailureNotice failure={directoryError(captures.error)} retry={() => void captures.refetch()} restart={() => {setPendingPages([null]); setPosition(previous => ({...previous,cursors:[null]}));}} />}
      {data && <>
        {!visible.length && <GlassPanel className="flex flex-col items-center gap-3 p-gutter-md text-center">
          <h2 className="font-headline text-title-md">
            {nextAfterId ? "Nenhuma correspondência nesta janela de consulta." : "Nenhuma liderança encontrada nesta página."}
          </h2>
          <p className={`text-body-sm ${subdued}`}>
            {nextAfterId ? "Ainda há registros para consultar na próxima página." : "Ajuste os filtros ou o texto da busca."}
          </p>
        </GlassPanel>}
        {visible.length > 0 && view === "grid" && <ul className="grid grid-cols-1 gap-gutter-md md:grid-cols-2 lg:grid-cols-3">
          {visible.map((leader, index) => <li key={leader.id} className="min-w-0">
            <GlassPanel className="flex h-full flex-col justify-between gap-3 p-gutter-md">
              <div className="flex min-w-0 items-start gap-3">
                <AvatarInitials name={leader.name} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 title={leader.name} className="truncate font-headline text-title-md">{leader.name}</h2>
                    <span className={`rounded-full px-2 py-0.5 text-label-sm ${leader.entryKind === 'capture' && directoryType === 'leadership' ? 'bg-light-tertiary-container text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container' : leader.active?"bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container":selected}`}>{leader.entryKind === "capture" ? (leader.capture?.state === "withdrawn" ? "Retirado" : directoryType === 'voter' ? 'Recebido' : "Pendente de cadastro") : statusLabel(leader)}</span>
                  </div>
                  <p className={`break-words text-body-sm ${subdued}`}>{leader.entryKind === "capture" ? (directoryType === "voter" ? "Cadastro de eleitor · Link da assessoria" : "Liderança autodeclarada · Link da assessoria") : `${officeAndParty(leader)} · ${location(leader)}`}</p>
                  <p className={`mt-1 font-mono text-mono-sm ${subdued}`}>IBGE {leader.municipalityCodeDeclared || "—"}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 border-y border-light-outline-variant py-2 text-center dark:border-dark-outline-variant">
                {[
                  ["Propostas", canReadProposals
                    ? proposalQueries[index]?.data
                      ? `${proposalQueries[index].data.items.length}${proposalQueries[index].data.next ? "+" : ""}`
                      : "—"
                    : "—"],
                  ["Fotos", "—"],
                  ["Eventos", "—"],
                ].map(([label, value]) => <div key={label} className="flex flex-col gap-0.5">
                  <span className="text-label-lg text-light-outline dark:text-dark-outline">{value}</span>
                  <span className={`text-label-sm ${subdued}`}>{label}</span>
                </div>)}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className={`text-label-sm ${subdued}`}>Último contato —</p>
                {leader.entryKind === "leader" ? profileLink(leader) : captureAction(leader)}
              </div>
            </GlassPanel>
          </li>)}
        </ul>}
        {visible.length > 0 && view === "list" && <GlassPanel className="overflow-hidden">
          <p className={`px-4 py-2 text-body-sm md:hidden ${subdued}`}>Deslize a tabela para ver todas as colunas.</p>
          <div ref={tableRegion} className="overflow-x-auto" tabIndex={0} role="region" aria-label="Área da lista de lideranças">
            <table aria-label="Lideranças nesta página" className="w-full min-w-[38rem] text-left text-body-sm">
              <thead className={`bg-light-surface-variant dark:bg-dark-surface-variant ${subdued}`}>
                <tr>
                  {["Liderança", "Cargo e partido", "Município / UF", "Situação", "Ação"].map(column =>
                    <th key={column} scope="col" className="px-4 py-3 last:text-right">{column}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {visible.map(leader => <tr key={leader.id}>
                  <th scope="row" className="max-w-56 break-words px-4 py-3 font-semibold">{leader.name}</th>
                  <td className={`max-w-48 break-words px-4 py-3 ${subdued}`}>{leader.entryKind === "capture" ? (directoryType === "voter" ? "Eleitor · Link da assessoria" : "Liderança autodeclarada · Link da assessoria") : officeAndParty(leader)}</td>
                  <td className={`max-w-48 break-words px-4 py-3 ${subdued}`}>{location(leader)}</td>
                  <td className="px-4 py-3">{leader.entryKind === "capture" ? (leader.capture?.state === "withdrawn" ? "Retirado" : directoryType === 'voter' ? 'Recebido' : "Pendente de cadastro") : statusLabel(leader)}</td>
                  <td className="px-4 py-3 text-right">{leader.entryKind === "leader" ? profileLink(leader) : captureAction(leader)}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </GlassPanel>}
        {directoryType === 'leadership' && cursor === null && (pendingPages.length > 1 || captures.data?.nextAfterId) && <GlassPanel className="p-3"><SpatialPagination label="Cadastros pendentes" page={pendingPages.length} previousDisabled={pendingPages.length===1} nextDisabled={!captures.data?.nextAfterId} onPageChange={page => {if(page < pendingPages.length) setPendingPages(old=>old.slice(0,-1)); else if(captures.data?.nextAfterId) setPendingPages(old=>[...old,captures.data!.nextAfterId]);}} summary={<span>Cadastros pendentes · Página {pendingPages.length}</span>}/></GlassPanel>}
        <GlassPanel className="sticky bottom-2 z-10 mt-auto shadow-soft-premium">
          <SpatialPagination
            label="Páginas do diretório"
            page={cursors.length}
            onPageChange={nextPageNumber => {
              if (nextPageNumber < cursors.length) {
                setPosition(previous => ({ ...previous, cursors: previous.cursors.slice(0, -1) }));
              } else if (nextAfterId) {
                nextPage();
              }
            }}
            previousDisabled={cursors.length <= 1}
            nextDisabled={!nextAfterId}
            summary={<><span>Página {cursors.length}</span><span> · {visible.length} {visible.length === 1 ? "liderança exibida" : "lideranças exibidas"}</span><span> · {data.scanned} {data.scanned === 1 ? "registro examinado" : "registros examinados"} nesta janela</span></>}
            previousLabel="Página anterior"
            nextLabel="Próxima página"
            className="px-4 py-3"
          />
        </GlassPanel>
      </>}
    </div>
    {accepting && showRegistration && <IntakeAcceptanceDialog captureId={accepting} close={() => setAccepting(null)}/>}
  </div>;
}

