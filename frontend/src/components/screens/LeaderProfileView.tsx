"use client";
import { SpatialButton, SpatialDialog, SpatialPhotoUploadButton, SpatialTabs, SpatialToggleButton } from "@/design-system";

import { attendanceHistoryQuery, attendanceLabels } from "@/lib/backend/political-reception";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, Wallet, History, ArrowLeft, Download, Trash2, NotebookPen, PencilLine, ImagePlus, FileText, ClipboardList } from "lucide-react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { LeaderCreationReceipt } from "@/components/screens/LeaderRegistrationView";
import { sourceName } from "@/lib/amendment-consultation";
import { LeaderProposalCardActions } from "./LeaderProposalCardActions";
import { brl, LeaderContacts, LeaderGallery, LeaderPhoto, preparePhoto, useRelationship } from "./LeaderRelationship";
import { LeaderProposalPicker } from "./LeaderProposalPicker";
import { AvatarInitials, GlassPanel } from "@/components/ui/SpatialPrimitives";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { SpatialPagination } from "@/components/ui/SpatialPagination";
import { generateOperationId, normalizeCallableError } from "@/lib/backend/callables";
import { directoryError, leaderProfileQuery, leadershipRead, offices } from "@/lib/backend/political-directory";
import { leadershipWrite } from "@/lib/backend/leader-registration";
import {
  leaderEntriesQuery, readProfileVersions, submitProfileOperation,
  type ProfileEntry, type ProfileOperation, type ProfileRequest, type RecordTab,
} from "@/lib/backend/leader-profile";
import { LeaderProfileEditor, demandLabels, profileButton, profileControl, profileMuted, profilePrimary, visitLabels, type EditorKind } from "./LeaderProfileEditor";

const tabs = [
  ["timeline", "Feed / Linha do Tempo"],
  ["notes", "Notas"],
  ["demands", "Demandas"],
  ["proposals", "Propostas Orçamentárias"],
  ["photos", "Fotos Junto"],
  ["events", "Eventos & Compromissos"],
] as const;
type VisibleTab = typeof tabs[number][0];
const panel = "flex min-w-0 flex-col gap-3 rounded-lg bg-light-surface dark:bg-dark-surface p-gutter-md shadow-soft-premium atomic-border";
const action = "inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-label-sm bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary disabled:opacity-50 hover:enabled:opacity-90";
const chip = "inline-flex items-center gap-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant px-2.5 py-1 text-label-sm disabled:opacity-60 hover:enabled:underline";
const pagination = "atomic-border rounded-lg bg-light-surface px-gutter-md py-3 shadow-soft-premium dark:bg-dark-surface";
const singular = { notes: "Anotação", visits: "Visita", demands: "Demanda", events: "Evento", amendments: "Emenda", proposals: "Proposta" };
const editors = { notes: "note", visits: "visit", demands: "demand", events: "event", amendments: "unlink", proposals: "unlink" } as const;
const statuses: Record<string, string> = { ...visitLabels, ...demandLabels };
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const dateLabel = (value: string | null | undefined) => {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  return Number.isFinite(Date.parse(value)) ? dateTime.format(new Date(value)) : null;
};
const entryChronology = (entry: ProfileEntry) =>
  entry.fields?.date ?? entry.fields?.dueOn ?? entry.target?.startsAt ?? entry.updatedAt ?? entry.createdAt ?? "";

function useRead<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ load: () => Promise<T>; attempt: number; value: { data: T } | { error: unknown } }>();
  useEffect(() => {
    let current = true;
    queueMicrotask(() => {
      if (!current) return;
      void load().then(
        data => { if (current) setResult({ load, attempt, value: { data } }); },
        error => { if (current) setResult({ load, attempt, value: { error } }); },
      );
    });
    return () => { current = false; };
  }, [load, attempt]);
  return { value: result?.load === load && result.attempt === attempt ? result.value : undefined, retry: () => setAttempt(n => n + 1) };
}

function ReadNotice({ error, retry, profile = false }: { error?: unknown; retry: () => void; profile?: boolean }) {
  if (!error) return <LoadingIndicator compact={!profile}>{profile ? "Carregando perfil…" : "Carregando registros…"}</LoadingIndicator>;
  const issue = normalizeCallableError(error);
  const message = profile ? directoryError(error, true).message
    : issue.code === "permission-denied" ? "Seu perfil não tem permissão para esta consulta."
    : issue.code === "failed-precondition" ? "A consulta está indisponível neste ambiente."
    : "Não foi possível carregar estes registros.";
  return <GlassPanel className="p-gutter-md">
    <p role="alert">{message}</p>
    {issue.code !== "permission-denied" && <SpatialButton variant="outline" type="button" className={`${profileButton} mt-3`} onClick={retry}>Tentar novamente</SpatialButton>}
  </GlassPanel>;
}

function entryName(entry: ProfileEntry, tab: RecordTab) {
  return entry.fields?.subject ?? entry.target?.title ?? (
    entry.targetState === "unavailable" ? `${singular[tab]} · Alvo indisponível`
      : entry.targetState === "unlinked" ? tab === "proposals" ? "Proposta indisponível" : `${singular[tab]} · Vínculo removido` : singular[tab]
  );
}

function ProposalUnlinkedBadge({entry}: {entry: ProfileEntry}) {
  if (entry.kind !== "proposal" || entry.active !== false) return null;
  return <span className="inline-flex w-fit items-center gap-1 rounded-full bg-light-tertiary-container px-2 py-0.5 text-label-sm font-semibold text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container">
    Desvinculada
  </span>;
}

function HistoryVersions({ leaderId, tab, entry }: { leaderId: string; tab: Exclude<RecordTab, "notes">; entry: ProfileEntry }) {
  const [cursors, setCursors] = useState<(number | null)[]>([null]);
  const cursor = cursors.at(-1) ?? null;
  const load = useCallback(() => readProfileVersions(leaderId, tab, entry.id, cursor), [leaderId, tab, entry.id, cursor]);
  const { value, retry } = useRead(load);
  if (!value || "error" in value) return <ReadNotice error={value && "error" in value ? value.error : undefined} retry={retry} />;
  return <div className="mt-3 grid gap-3 border-t border-light-outline-variant pt-3 dark:border-dark-outline-variant">
    <h4 className="font-semibold text-body-sm">Versões do registro</h4>
    {value.data.items.length === 0 && <p className={profileMuted}>Nenhuma versão disponível.</p>}
    <ol className="grid gap-2">
      {value.data.items.map(version => <li key={version.revision} className="grid gap-1 rounded-lg atomic-border p-3">
        <p className="font-semibold text-body-sm">Revisão {version.revision}
          {version.active !== undefined && ` · ${version.active ? "Vínculo ativo" : "Vínculo removido"}`}
          {version.fields && ` · ${statuses[version.fields.status] ?? version.fields.status}`}</p>
        {version.updatedAt && <p className={`text-body-sm ${profileMuted}`}>{dateLabel(version.updatedAt)}</p>}
        {version.fields && <>
          <p className="break-words text-body-sm">{version.fields.subject}</p>
          <p className={`whitespace-pre-wrap break-words text-body-sm ${profileMuted}`}>{version.fields.body}</p>
          {version.fields.resolution && <p className="whitespace-pre-wrap break-words text-body-sm">{version.fields.resolution}</p>}
        </>}
        <p className={`text-label-sm ${profileMuted}`}>Declaração do gabinete</p>
      </li>)}
    </ol>
    <div className="flex flex-wrap gap-2">
      {cursors.length > 1 && <SpatialButton variant="outline" type="button" className={profileButton} onClick={() => setCursors(old => old.slice(0, -1))}>Versões mais recentes</SpatialButton>}
      {value.data.next !== null && <SpatialButton variant="outline" type="button" className={profileButton} onClick={() => setCursors(old => [...old, value.data.next])}>Versões anteriores</SpatialButton>}
    </div>
  </div>;
}

type EditEntry = (kind:EditorKind, entry:ProfileEntry)=>void;

function NoteActions({entry, onEdit}:{entry:ProfileEntry;onEdit:EditEntry}) {
  return <div className="flex flex-wrap items-center gap-2">
    <SpatialButton variant="outline" type="button" className={chip} onClick={()=>onEdit("note",entry)}><PencilLine size={15}/>Editar</SpatialButton>
    <SpatialButton variant="destructive" type="button" className="inline-flex items-center gap-1 rounded bg-light-error-container/70 px-2.5 py-1.5 text-label-sm text-light-on-error-container dark:bg-dark-error-container/60 dark:text-dark-on-error-container" onClick={()=>onEdit("removeNote",entry)}><Trash2 size={15}/>Remover anotação</SpatialButton>
  </div>;
}

function ProposalCard({ leaderId, entry, canEdit, onEdit }: {
  leaderId: string; entry: ProfileEntry; canEdit: boolean; onEdit: EditEntry;
}) {
  const [opened, setOpened] = useState(false);
  const proposal = entry.target?.proposal;
  const date = dateLabel(entry.updatedAt ?? entry.createdAt);
  const title = proposal ? "Proposta Orçamentária " + proposal.number : entryName(entry, "proposals");
  const versions = <SpatialButton variant="outline" type="button" className={chip + " px-3 py-1.5"} aria-expanded={opened}
    onClick={() => setOpened(!opened)}><History size={16}/>{opened ? "Ocultar versões" : "Ver versões"}</SpatialButton>;
  const unlink = canEdit && entry.active ? () => onEdit("unlink", entry) : undefined;
  return <article className={panel} aria-label={title}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className={"grid size-9 shrink-0 place-items-center rounded " + (entry.active
          ? "bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container"
          : "bg-light-tertiary-container text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container")}>
          <Wallet size={20}/>
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-words text-label-lg">{title}</h3>
            <ProposalUnlinkedBadge entry={entry}/>
          </div>
          <p className={profileMuted + " text-label-sm"}>Declaração do gabinete · Revisão {entry.revision}
            {proposal && " • Fonte: " + sourceName(proposal.source)}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 font-mono text-mono-sm tabular-nums">
        {date && <span className={profileMuted + " rounded bg-light-surface-variant px-2 py-0.5 dark:bg-dark-surface-variant"}>{date}</span>}
        {entry.amounts?.registered != null && <span className="font-semibold text-light-primary dark:text-dark-primary">{brl.format(entry.amounts.registered)}</span>}
      </div>
    </div>
    {proposal ? <>
      {(proposal.object || proposal.beneficiary) && <p className={profileMuted + " break-words text-body-sm"}>
        {[proposal.object, proposal.beneficiary && "Proponente: " + proposal.beneficiary].filter(Boolean).join(" • ")}
      </p>}
      <LeaderProposalCardActions proposal={proposal} unlink={unlink} versions={versions}/>
    </> : <>
      <p className={profileMuted + " text-body-sm"}>Os detalhes da proposta estão indisponíveis. O histórico do vínculo permanece acessível.</p>
      <div className="flex gap-2">{versions}{unlink && <SpatialButton variant="outline" className={chip} onClick={unlink}>Desvincular</SpatialButton>}</div>
    </>}
    {opened && <HistoryVersions leaderId={leaderId} tab="proposals" entry={entry}/>}
  </article>;
}

function EntryList({ leaderId, tab, active, history, canEdit, onEdit }: {
  leaderId: string; tab: RecordTab; active: boolean; history: boolean; canEdit: boolean;
  onEdit: (kind: EditorKind, entry: ProfileEntry) => void;
}) {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [opened, setOpened] = useState<string>();
  const cursor = cursors.at(-1) ?? null;
  const query = useQuery(leaderEntriesQuery(leaderId, tab, cursor, active));
  const value = query.isError ? { error: query.error } : query.data ? { data: query.data } : undefined;
  const retry = () => void query.refetch();
  if (!value || "error" in value) return <ReadNotice error={value && "error" in value ? value.error : undefined} retry={retry} />;
  return <div className="grid gap-3">
    {value.data.items.length === 0 && <GlassPanel className="p-gutter-md"><p className={profileMuted}>Nenhum registro neste recorte.</p></GlassPanel>}
    {value.data.items.map(entry => tab === "proposals" ? <ProposalCard key={entry.id} leaderId={leaderId} entry={entry} canEdit={canEdit} onEdit={onEdit}/> : <article key={entry.id} className="min-w-0" aria-label={entryName(entry, tab)}>
      <GlassPanel className="grid min-w-0 gap-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words font-headline text-title-md">{entryName(entry, tab)}</h3>
          <p className={`text-label-sm ${profileMuted}`}>
            Declaração do gabinete · Revisão {entry.revision}
            {entry.fields && ` · ${statuses[entry.fields.status] ?? entry.fields.status}`}
          </p>
        </div>
        {canEdit && !history && (entry.fields || entry.active) && <SpatialButton variant="outline" className={profileButton} type="button"
          onClick={() => onEdit(entry.fields ? editors[tab] : "unlink", entry)}>{entry.fields ? "Editar registro" : "Desvincular"}</SpatialButton>}
      </div>
      {entry.targetState === "unavailable" && <p className={profileMuted}>Os detalhes do alvo estão indisponíveis. As versões autorizadas do vínculo permanecem no histórico.</p>}
      {(entry.createdAt || entry.fields?.date || entry.fields?.dueOn || entry.target?.startsAt) && <p className={`text-body-sm ${profileMuted}`}>
        {dateLabel(entry.updatedAt ?? entry.createdAt ?? entry.fields?.date ?? entry.fields?.dueOn ?? entry.target?.startsAt)}
      </p>}
      {(entry.body || entry.fields?.body) && <p className="whitespace-pre-wrap break-words text-body-sm">{entry.body ?? entry.fields?.body}</p>}
      {entry.hasPhoto && <LeaderPhoto leaderId={leaderId} noteId={entry.id}/>}
      {canEdit && tab === "notes" && <NoteActions entry={entry} onEdit={onEdit}/>}
      {entry.fields?.date && <p className="text-body-sm">Data da visita · {dateLabel(entry.fields.date)}</p>}
      {entry.fields?.resolution && <p className="whitespace-pre-wrap break-words text-body-sm">Resolução · {entry.fields.resolution}</p>}
      {tab !== "notes" && <>
        <SpatialButton variant="outline" type="button" className={`${profileButton} justify-self-start`} aria-expanded={opened === entry.id}
          onClick={() => setOpened(opened === entry.id ? undefined : entry.id)}>{opened === entry.id ? "Ocultar versões" : "Ver versões"}</SpatialButton>
        {opened === entry.id && <HistoryVersions leaderId={leaderId} tab={tab} entry={entry} />}
      </>}
      </GlassPanel>
    </article>)}
    <SpatialPagination className={pagination}
      label="Páginas do perfil da liderança"
      page={cursors.length}
      onPageChange={nextPage => {
        setOpened(undefined);
        if (nextPage < cursors.length) setCursors(old => old.slice(0, -1));
        else if (value.data.next !== null) setCursors(old => [...old, value.data.next]);
      }}
      previousDisabled={cursors.length <= 1}
      nextDisabled={value.data.next === null}
      previousLabel="Página anterior"
      nextLabel="Próxima página"
    />
  </div>;
}

function Timeline({ leaderId, events, amendments, canEdit, onEdit }: { leaderId: string; events: boolean; amendments: boolean; canEdit:boolean; onEdit:EditEntry }) {
  type FeedSource = RecordTab | "unlinkedProposals";
  const [pages,setPages] = useState<Partial<Record<FeedSource,string>>[]>([{}]);
  const cursor = pages.at(-1)!;
  const sources: FeedSource[] = ["notes", "visits", "demands"];
  if (events) sources.push("events");
  if (amendments) sources.push("proposals", "unlinkedProposals");
  // Each active filter has its own Firestore cursor, even when both render as proposals.
  const tabFor = (source: FeedSource): RecordTab => source === "unlinkedProposals" ? "proposals" : source;
  const results = useQueries({ queries: sources.map(source =>
    leaderEntriesQuery(leaderId, tabFor(source), cursor[source] ?? null, source !== "unlinkedProposals")) });
  const merged = results.flatMap((result, index) => result.isError ? [] : (result.data?.items ?? []).map(entry => ({
    entry, source: sources[index], kind: tabFor(sources[index]),
    date: entryChronology(entry),
  }))).sort((a, b) => {
    const difference = (Date.parse(b.date ?? "") || 0) - (Date.parse(a.date ?? "") || 0);
    return difference || (a.entry.id < b.entry.id ? 1 : -1);
  });
  const rows = merged.slice(0,15);
  const next = {...cursor};
  for (const {source,entry} of rows) next[source] = entry.id;
  const hasMore = merged.length > rows.length || results.some(result => result.data?.next);
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-label-sm">
      <span className={profileMuted + " font-semibold uppercase"}>Linha do Tempo • <span className="hidden sm:inline">Ordenada por data </span>decrescente</span>
      <span className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary"><ArrowDown size={15}/>Mais recentes<span className="hidden sm:inline"> primeiro</span></span>
    </div>
    {results.map((result, i) => result.isError && <div key={sources[i]} className="text-body-sm">
      {sources[i] === "unlinkedProposals" ? "Propostas desvinculadas" : singular[tabFor(sources[i])]}<ReadNotice error={result.error} retry={() => void result.refetch()} />
    </div>)}
    {results.some(result => result.isPending) && <LoadingIndicator compact>Carregando linha do tempo…</LoadingIndicator>}
    {results.every(result => result.isSuccess) && !rows.length && <p className={panel}>Nenhum registro neste recorte.</p>}
    {rows.map(({ entry, kind, date }) => kind === "proposals" ? <ProposalCard key={kind + ":" + entry.id} leaderId={leaderId} entry={entry} canEdit={canEdit} onEdit={onEdit}/> : <article className={panel} key={kind + ":" + entry.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container"><NotebookPen size={18}/></span>
        <div className="min-w-0">
          <h3 className="break-words text-label-lg">{entryName(entry, kind)}</h3>
          <p className={profileMuted + " text-label-sm"}>{[dateLabel(date) ?? "Data indisponível", singular[kind], "Declaração do gabinete", entry.fields && statuses[entry.fields.status]].filter(Boolean).join(" • ")}</p>
        </div>
      </div>
      </div>
      <p className={profileMuted + " whitespace-pre-wrap break-words text-body-sm"}>{entry.body ?? entry.fields?.body ?? (kind === "events" ? "O vínculo com um evento não comprova presença." : "O vínculo não comprova execução financeira.")}</p>
      {entry.hasPhoto && <LeaderPhoto leaderId={leaderId} noteId={entry.id}/>}
      {kind === "notes" && canEdit && <NoteActions entry={entry} onEdit={onEdit}/>}
    </article>)}
    <SpatialPagination className={pagination} label="Páginas do Feed" page={pages.length} nextDisabled={!hasMore || results.some(r=>r.isPending)}
      onPageChange={page=>setPages(page<pages.length ? pages.slice(0,-1) : [...pages,next])}/>
  </>;
}

function ReceptionHistory({leaderId, embedded = false}:{leaderId:string; embedded?: boolean}) {
  const [cursors,setCursors]=useState<(string|null)[]>([null]);
  const query=useQuery(attendanceHistoryQuery(leaderId,cursors.at(-1) ?? null));
  const next=query.data?.nextAfterId;
  return <section className={embedded ? "grid gap-3" : panel} aria-label="Histórico da recepção">
    <div className="flex flex-wrap items-center justify-between gap-2">
      {!embedded && <h2 className="font-headline text-title-md">Histórico da recepção</h2>}
      <span className="rounded-full px-2 py-0.5 bg-light-primary-container dark:bg-dark-primary-container text-label-sm">Permissão ativa</span>
    </div>
    {query.isError ? <p role="alert">Histórico indisponível. <SpatialButton variant="outline" onClick={()=>void query.refetch()}>Tentar novamente</SpatialButton></p>
      : query.isPending ? <LoadingIndicator compact>Carregando histórico…</LoadingIndicator>
      : !query.data.items.length ? <p className="text-body-sm">Nenhuma movimentação nesta página.</p>
      : query.data.items.map(item=><article key={item.id} className="p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-label-sm">{item.fromState==="withdrawn"&&item.toState==="waiting"?"Reinserção":attendanceLabels[item.toState]}</strong>
          <time dateTime={item.createdAt} className="font-mono text-mono-sm tabular-nums">{dateLabel(item.createdAt)}</time>
        </div>
        {item.reason&&<p className="break-words text-body-sm">{item.reason}</p>}
      </article>)}
    {(next||cursors.length>1)&&<SpatialPagination label="Histórico da recepção" page={cursors.length} pending={query.isFetching} nextDisabled={!next||query.isError}
      onPageChange={n=>setCursors(n<cursors.length?cursors.slice(0,-1):next?[...cursors,next]:cursors)}/>}
  </section>;
}

export function PerfilLiderancaView({ leaderId }: { leaderId: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const { leaderDirectoryReturn, leaderRegistration, hasPermission, sessionRevoked, markSessionRevoked } = useMandato();
  const [tab, setTab] = useState<VisibleTab>("timeline");
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setSlot(document.getElementById("leader-context")); }, []);
  const [active, setActive] = useState(true);
  const [photo,setPhoto] = useState("");
  const [preparing,setPreparing] = useState(false);
  const [photoError,setPhotoError] = useState("");
  const [photoComposerOpen, setPhotoComposerOpen] = useState(false);
  const [proposalComposerOpen, setProposalComposerOpen] = useState(false);
  const [receptionHistoryOpen, setReceptionHistoryOpen] = useState(false);
  const [editor, setEditor] = useState<{ kind: EditorKind; entry?: ProfileEntry }>();
  const [pending, setPending] = useState<ProfileOperation>();
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const alive = useRef(false);
  const running = useRef(false);

  const options = leaderProfileQuery(leaderId);
  const allowed = !sessionRevoked && hasPermission(leadershipRead);
  const profile = useQuery({ ...options, enabled: allowed });
  const leader = allowed && !profile.isError ? profile.data : undefined;
  const retry = () => void profile.refetch();
  useQuery({ ...leaderEntriesQuery(leaderId, "notes", null, true), enabled: allowed && tab === "timeline" });
  useEffect(() => {
    if (profile.error && ["permission-denied", "unauthenticated"].includes(normalizeCallableError(profile.error).code)) {
      markSessionRevoked();
    }
  }, [profile.error, markSessionRevoked]);
  const receipt = leaderRegistration.current.receipt;
  const canWrite = hasPermission(leadershipWrite);
  const events = hasPermission("politica.eventos.read");
  const amendments = hasPermission("orcamento.emendas.read");
  const canSee = (section: RecordTab) => section === "events" ? events : section === "proposals" ? amendments : true;

  useEffect(() => {
    alive.current = true;
    window.scrollTo({ top: 0, behavior: "instant" });
    return () => { alive.current = false; };
  }, [leaderId]);

  const relationship = useRelationship(leaderId, !!leader, amendments, events);

  async function send(request?: ProfileRequest, mode: "send" | "inspect" | "repeat" = "send") {
    if (running.current || !leader || !canWrite) return;
    let operation = pending;
    if (mode === "send") {
      if (pending || !request) return;
      operation = { callable: request.callable, action: {
        ...request.action, action: String(request.action.action), leaderId, expectedRevision: leader.revision, operationId: generateOperationId(),
      } };
      if (operation.action.action === "saveVisit" && !operation.action.visitId) operation.action.visitId = generateOperationId();
      if (operation.action.action === "saveDemand" && !operation.action.demandId) operation.action.demandId = generateOperationId();
    }
    if (!operation || mode === "repeat" && !repeat) return;
    running.current = true;
    setBusy(true);
    setIssue("");
    setRepeat(false);
    try {
      const confirmed = await submitProfileOperation(operation, mode === "inspect");
      if (confirmed) {
        void client.invalidateQueries({ queryKey: ["leader-directory"] });
        await client.cancelQueries({ queryKey: ["leader-profile", leaderId] });
        void client.invalidateQueries({ queryKey: ["leader-profile", leaderId], refetchType: "none" });
      }
      if (!alive.current) return;
      if (!confirmed) {
        setRepeat(true);
        setIssue("O recibo ainda não está disponível. Consulte novamente ou reenvie a mesma alteração.");
        return;
      }
      if (operation.action.action === "addLeaderNote") { setPhoto(""); setPhotoError(""); }
      setPending(undefined);
      setEditor(undefined);
      setPhotoComposerOpen(false);
      setProposalComposerOpen(false);
      setEpoch(n => n + 1);
      client.setQueryData(options.queryKey, { ...leader, revision: operation.action.expectedRevision + 1 });
      void client.invalidateQueries({ queryKey: ["leader-profile", leaderId, "entries"] });
      try {
        await client.fetchQuery({ ...options, staleTime: 0 });
      } catch {
        if (alive.current) setIssue("A gravação foi confirmada. Atualize a página para recarregar o perfil.");
      }
    } catch (error) {
      if (!alive.current) return;
      const failure = normalizeCallableError(error);
      if (mode !== "send" || failure.isUncertain || failure.reason === "IDEMPOTENCY_CONFLICT") {
        setPending(operation);
        setIssue("Não foi possível confirmar a alteração. Consulte o recibo antes de reenviar.");
      } else if (failure.code === "aborted") {
        setIssue("O perfil foi atualizado por outra operação. Confira os dados antes de salvar novamente.");
        try {
          await client.fetchQuery({ ...options, staleTime: 0 });
          void client.invalidateQueries({ queryKey: ["leader-profile", leaderId, "entries"] });
          if (alive.current) setEpoch(n => n + 1);
        } catch { if (alive.current) setIssue("Não foi possível atualizar a revisão. O rascunho continua aberto."); }
      } else {
        setIssue(failure.code === "already-exists" ? "Uma das propostas já está vinculada. Revise a seleção. Nenhum vínculo novo foi salvo." : failure.code === "permission-denied" ? "Você não tem permissão para esta alteração."
          : failure.code === "not-found" ? "A referência está indisponível no seu escopo."
          : "A alteração foi recusada. Confira os campos e a disponibilidade do serviço.");
      }
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  }

  function prefetchTab(next: VisibleTab) {
    const recordTab = next === "timeline" || next === "photos" ? null : next;
    if (!allowed || !leader || !recordTab || !canSee(recordTab)) return;
    void client.prefetchQuery(leaderEntriesQuery(leaderId, recordTab, null, true));
  }

  function selectTab(next: VisibleTab) {
    if (tabs.some(([key]) => key === next)) setTab(next as VisibleTab);
    setActive(true);
  }

  async function selectPhoto(file: File) {
    selectTab("timeline");
    setPreparing(true);
    setPhotoError("");
    setPhoto("");
    try {
      setPhoto(await preparePhoto(file));
    } catch (error) {
      setPhotoError(error instanceof Error && !(error instanceof DOMException) ? error.message : "Foto inválida.");
    } finally {
      setPreparing(false);
    }
  }

  const section: RecordTab = tab === "timeline" || tab === "photos" ? "notes" : tab;
  const locked = preparing || busy || Boolean(pending) || Boolean(editor);
  const startEditor = (kind: EditorKind, entry?: ProfileEntry) => {
    if (!pending && !busy) { setIssue(""); setEditor({ kind, entry }); }
  };
  const publishProposal = (items: Array<{ id: string; amendment: string }>) => {
    setProposalComposerOpen(false);
    void send({ callable: "mandatoPoliticalRelations", action: {
      action: "linkProposals", proposals: items.map(({ id, amendment }) => ({ id, amendment })),
    } });
  };
  const proposalButton = amendments && canWrite && leader?.active && <SpatialButton variant="outline" size="sm" type="button" disabled={locked || !leader.active} onClick={() => setProposalComposerOpen(true)}><FileText size={15} aria-hidden="true" />Vincular proposta</SpatialButton>;
  const notice = issue && <GlassPanel className="grid gap-2 p-4">
        <p role="alert">{issue}</p>
        {pending && <div className="flex flex-wrap gap-2">
          <SpatialButton variant="primary" type="button" className={profilePrimary} disabled={busy} onClick={() => void send(undefined, "inspect")}>Consultar recibo</SpatialButton>
          {repeat && <SpatialButton variant="outline" type="button" className={profileButton} disabled={busy} onClick={() => void send(undefined, "repeat")}>Reenviar a mesma alteração</SpatialButton>}
        </div>}
      </GlassPanel>;
  return <div className="flex min-w-0 flex-col gap-2 sm:gap-gutter-md">
    {slot && createPortal(<>
      <nav className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5" aria-label="Histórico de navegação">
        <SpatialButton variant="ghost" type="button" aria-label="Voltar ao Diretório" className="inline-flex shrink-0 items-center gap-1 text-label-sm text-light-primary dark:text-dark-primary hover:underline" onClick={() => {
          if (leaderDirectoryReturn.current?.leaderId === leaderId) router.back();
          else router.push("/diretorio-liderancas");
        }}><ArrowLeft size={18} /><span className="hidden sm:inline">Voltar ao Diretório</span></SpatialButton>
        <span aria-hidden="true" className="hidden sm:inline">•</span><span className="shrink-0 text-label-sm sm:text-label-lg">Atuação Política</span>
        <span aria-hidden="true">•</span><span className={profileMuted + " truncate text-label-sm sm:text-body-sm"}>{leader?.name ?? "Perfil da Liderança"}</span>
      </nav>
      <SpatialButton variant="outline" type="button" className={action + " shadow-soft-btn"} disabled title="Exportação ainda indisponível"><Download size={16}/><span className="hidden sm:inline">Exportar Dossiê</span> PDF</SpatialButton>
    </>, slot)}
    {receipt?.resourceId === leaderId && canWrite && <LeaderCreationReceipt receipt={receipt} />}
    {!leader ? <ReadNotice error={profile.error ?? undefined} retry={retry} profile /> : <>
      {process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.startsWith("demo-") && <span className="w-fit rounded-full bg-light-tertiary-container px-2.5 py-0.5 text-label-sm text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container">TEST • Dados sintéticos</span>}
      <section className={panel + " max-sm:p-3.5 sm:gap-gutter-md"}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 max-w-full items-start gap-3 sm:gap-4 max-sm:[&>:first-child]:size-11 max-sm:gap-2.5">
            <AvatarInitials name={leader.name} size="xl" />
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="break-words font-headline text-title-md max-sm:leading-[1.25] sm:text-headline-lg">{leader.name}</h1>
                <span className="rounded-full bg-light-secondary-container px-2.5 py-0.5 text-label-sm text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container">Vínculo declarado · {leader.active ? "Ativo" : "Inativo"}</span>
                {leader.intakeReviewRequired && <span className="rounded-full px-2.5 py-0.5 text-label-sm bg-light-tertiary-container text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container">Captação retirada · Revisão necessária</span>}
              </div>
              <p className={profileMuted + " text-body-md break-words"}>{[leader.officeDeclared && offices[leader.officeDeclared], leader.partyDeclared, [leader.municipalityNameDeclared, leader.uf].filter(Boolean).join(" / "), "Organização indisponível"].filter(Boolean).join(" • ")}</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className={chip}>Temas indisponíveis</span>
                {canWrite && <SpatialButton variant="outline" type="button" className={chip} disabled={locked} onClick={() => startEditor("identity")}>Editar dados</SpatialButton>}
                <span className={profileMuted + " text-mono-sm font-mono"}>{leader.municipalityCodeDeclared && "IBGE " + leader.municipalityCodeDeclared + " · "}Rev. {leader.revision}</span>
              </div>
              {canWrite && leader.contactsAvailable && <LeaderContacts leaderId={leader.id}/>}
            </div>
          </div>
          {(canWrite || (hasPermission("politica.recepcao.history.read") && !sessionRevoked)) && <div className="flex shrink-0 flex-col items-stretch gap-2">
            {canWrite && <SpatialButton variant="primary" size="sm" type="button" disabled={locked || !leader.active} onClick={() => startEditor("visit")}><PencilLine size={15}/>Registrar Atendimento</SpatialButton>}
            {hasPermission("politica.recepcao.history.read") && !sessionRevoked && <SpatialButton variant="outline" size="sm" type="button" disabled={locked} onClick={() => setReceptionHistoryOpen(true)}>Histórico da recepção</SpatialButton>}
          </div>}
        </div>
        <div className="grid grid-cols-2 gap-2 border-t border-light-outline-variant pt-2 sm:gap-3 sm:pt-3 dark:border-dark-outline-variant md:grid-cols-4" aria-label="Métricas do perfil">
          {relationship.metrics.map(([label,value],index) => <div key={label} className="flex min-w-0 flex-col rounded bg-light-surface-variant/50 p-2.5 sm:p-3 dark:bg-dark-surface-variant/50">
            <span className={profileMuted + " text-label-sm uppercase max-sm:text-[10px] max-sm:leading-tight"}>{label}</span>
            <span className={"break-words font-headline text-headline-md tabular-nums max-sm:text-[15px] max-sm:leading-tight " + (!index?"text-light-primary dark:text-dark-primary":index===3?"text-light-on-tertiary-container dark:text-dark-on-tertiary-container":"")}>{value}</span>
            {!index && relationship.count != null && <span className={profileMuted + " text-label-sm"}>{relationship.count} {relationship.count===1?"proposta vinculada":"propostas vinculadas"}</span>}
          </div>)}
        </div>
        <SpatialTabs label="Abas do perfil" value={tab} idPrefix="ap03"
          items={tabs.map(([key, label]) => ({ value: key, label: `${label}${relationship.counts[key] != null ? ` (${relationship.counts[key]})` : ""}` }))}
          onChange={next => { selectTab(next); prefetchTab(next); }} />
      </section>

      {!editor && notice}
      {editor && canWrite && <LeaderProfileEditor key={`${editor.kind}:${editor.entry?.id ?? "new"}`} leader={leader} kind={editor.kind}
        entry={editor.entry} notice={notice} busy={busy} locked={Boolean(pending)} cancel={() => { setEditor(undefined); setIssue(""); }} submit={request => void send(request)} />}
      {photoComposerOpen && canWrite && <SpatialDialog open onClose={() => { if (!busy) { setPhotoComposerOpen(false); setPhoto(""); setPhotoError(""); } }} title="Publicar foto"
        description={`${leader.name} · Foto Junto`} size="sm" closeOnBackdrop={false} busy={busy}
        footer={<div className="flex justify-end gap-2">
          <SpatialButton variant="outline" type="button" disabled={busy} className={profileButton} onClick={() => { setPhotoComposerOpen(false); setPhoto(""); setPhotoError(""); }}>Cancelar</SpatialButton>
          <SpatialButton variant="primary" type="button" disabled={busy || !photo} loading={busy} loadingText="Publicando…" className={profilePrimary}
            onClick={() => void send({ callable: "mandatoPolitical", action: { action: "addLeaderNote", body: "", photo } })}>Publicar foto</SpatialButton>
        </div>}>
        <div className="grid gap-3 p-gutter-lg">
          <SpatialPhotoUploadButton size="md" label="Selecionar foto" help={preparing ? "Preparando…" : "JPEG, PNG ou WebP até 12 MB"} maxBytes={12 * 1024 * 1024} onSelect={file => void selectPhoto(file)} disabled={locked || !leader.active} />
          {photo && <img alt="Prévia da foto" className="mx-auto size-40 rounded-lg object-cover" src={`data:image/jpeg;base64,${photo}`} />}
          {photoError && <p role="alert" className="text-body-sm">{photoError}</p>}
        </div>
      </SpatialDialog>}
      {proposalComposerOpen && canWrite && amendments && <LeaderProposalPicker leaderId={leaderId} disabled={busy || Boolean(pending)} cancel={() => setProposalComposerOpen(false)} save={items => publishProposal(items)} />}
      {receptionHistoryOpen && hasPermission("politica.recepcao.history.read") && !sessionRevoked && <SpatialDialog open onClose={() => setReceptionHistoryOpen(false)} title="Histórico da recepção"
        description={leader.name} size="lg" closeOnBackdrop>
        <div className="p-gutter-lg"><ReceptionHistory key={leader.id} leaderId={leader.id} embedded /></div>
      </SpatialDialog>}

      <section id={`ap03-panel-${tab}`} role="tabpanel" aria-labelledby={`ap03-tab-${tab}`} className="grid min-w-0 grid-cols-1 items-start gap-2 sm:gap-gutter-md lg:grid-cols-12">
        <div className={tab === "timeline" ? "flex min-w-0 flex-col gap-2 sm:gap-gutter-md lg:col-span-8" : "grid min-w-0 gap-gutter-md lg:col-span-12"}>
          {tab === "timeline" && canWrite && <section className={panel} aria-label="Publicar no histórico">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-headline text-title-md">Publicar no histórico</h2>
                <p className={profileMuted + " text-body-sm"}>Adicione uma atualização ao relacionamento desta liderança.</p>
              </div>
              <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Tipos de publicação">
                <SpatialButton variant="outline" size="sm" type="button" disabled={locked || !leader.active} onClick={() => setPhotoComposerOpen(true)}><ImagePlus size={15} aria-hidden="true" />Foto</SpatialButton>
                {amendments && <SpatialButton variant="outline" size="sm" type="button" disabled={locked || !leader.active} onClick={() => setProposalComposerOpen(true)}><FileText size={15} aria-hidden="true" />Proposta</SpatialButton>}
                <SpatialButton variant="outline" size="sm" type="button" disabled={locked || !leader.active} onClick={() => startEditor("demand")}><ClipboardList size={15} aria-hidden="true" />Demanda</SpatialButton>
                <SpatialButton variant="outline" size="sm" type="button" disabled={locked || !leader.active} onClick={() => startEditor("note")}><NotebookPen size={15} aria-hidden="true" />Anotação</SpatialButton>
              </div>
            </div>
          </section>}
          {tab === "photos" ? <>
            {canWrite && <SpatialPhotoUploadButton size="md" label="Anexar foto" help={preparing ? "Preparando…" : "JPEG, PNG ou WebP até 12 MB"} maxBytes={12 * 1024 * 1024} onSelect={file => void selectPhoto(file)} disabled={locked || !leader.active} />}
            <LeaderGallery key={epoch} leaderId={leaderId}/>
          </> : tab === "timeline" ?
            <Timeline key={epoch} leaderId={leader.id} events={events} amendments={amendments} canEdit={canWrite && !locked} onEdit={startEditor} /> :
            canSee(section) ? <>
              {(section === "events" || section === "proposals") && <>
                <div className="flex flex-wrap items-center gap-2">
                  <SpatialToggleButton className={chip} pressed={active} onPressedChange={() => setActive(true)}>Vínculos ativos</SpatialToggleButton>
                  <SpatialToggleButton className={chip} pressed={!active} onPressedChange={() => setActive(false)}>Desvinculados</SpatialToggleButton>
                  {section === "proposals" ? proposalButton : canWrite && <SpatialButton variant="outline" className={action} disabled={locked || !leader.active} onClick={() => startEditor("event")}>Vincular evento</SpatialButton>}
                </div>
                <p className={profileMuted + " text-body-sm"}>{section === "events" ? "O vínculo com um evento não comprova presença." : "O vínculo é uma declaração do gabinete e não comprova execução financeira."}</p>
              </>}
              <EntryList key={`${section}:${active}:${epoch}`} leaderId={leader.id} tab={section} active={active}
                history={(section === "proposals" || section === "events") && !active} canEdit={canWrite && !locked} onEdit={startEditor} />
            </> : <p className={panel}>Seu perfil não tem permissão para consultar {section === "proposals" ? "propostas" : "eventos"}.</p>}
        </div>
        {tab === "timeline" && <aside className="contents lg:col-span-4 lg:grid lg:min-w-0 lg:gap-gutter-md">
          <div className={panel + " max-lg:order-first max-sm:p-3.5"}>
            <h2 className="font-headline text-title-md">Resumo de Relacionamento</h2>
            <dl className="grid gap-1.5 text-body-sm sm:gap-2">
              {relationship.summary.map(([label,value],index) => <div key={label} className="flex items-center justify-between gap-2">
                <dt className={profileMuted}>{label}</dt><dd className={"text-right font-medium tabular-nums " + (index===1?"text-light-secondary dark:text-dark-secondary":"")}>{value}</dd>
              </div>)}
            </dl>
          </div>
        </aside>}
      </section>
    </>}
  </div>;
}
