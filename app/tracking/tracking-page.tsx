import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardList, Columns3, GripVertical, MessageSquare, UserRound, List, LoaderCircle, RefreshCw, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ConsoleTemplate } from "@/components/prime/console-template";
import { usePrimeTheme } from "@/components/prime/use-prime-theme";
import { useStageDrag } from "@/components/prime/use-stage-drag";
import { useDialogOrigin } from "@/components/prime/use-dialog-origin";
import { releaseControlSpring, releaseKeyboardSpring } from "@/components/prime/motion";
import { displaySourceDate } from "@/lib/mandato-integrations-design";
import { trackingStages, stageNames, priorityNames, revision, trackingFailure, trackingTitle, validTrackingPage, validTrackingSummary, validNotesPage, validHistoryPage,
  type NoteChange, type TrackingNote, type TrackingScope, type TrackingSource, type TrackingPage, type TrackingSummary, type TrackingItem, type TrackingMutation, type NotesPage, type HistoryPage, type PlanningFields, type TrackingStage } from "@/lib/mandato-tracking-design";
import "./tracking.css";

export function TrackingPageDesign({ source, scope, navigationPaths, onNavigate }: { source: TrackingSource; scope: TrackingScope; navigationPaths?: readonly string[]; onNavigate?: (path: string) => void }) {
  const { theme, changeTheme } = usePrimeTheme();
  const allowed = !!scope.uid && !!scope.tenantId && !!scope.identityKey && scope.canRead === true &&
    Array.isArray(scope.years) && scope.years.length > 0 && new Set(scope.years).size === scope.years.length &&
    scope.years.every((year) => Number.isInteger(year) && year >= 2009 && year <= new Date().getUTCFullYear() + 1);
  return <ConsoleTemplate area="tracking" theme={theme} onThemeChange={changeTheme} navigationPaths={allowed ? navigationPaths ?? ["/emendas/acompanhamento"] : []} onNavigate={onNavigate}>
    {allowed ? <TrackingContent key={`${scope.uid}:${scope.tenantId}:${scope.identityKey}:${scope.canManage}:${scope.years.join(",")}`} source={source} scope={scope} theme={theme} /> :
      <section className="mp-console-panel mp-console-empty"><ShieldCheck /><h1>Acompanhamento indisponível</h1><p>É necessário acesso autorizado ao gabinete e a pelo menos um exercício com autoria confirmada.</p></section>}
  </ConsoleTemplate>;
}

type Tab = "planning" | "stage" | "notes" | "history" | "end";
function TrackingContent({ source, scope, theme }: { source: TrackingSource; scope: TrackingScope; theme: "light" | "dark" }) {
  const [year, setYear] = useState(scope.years[0]);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const [page, setPage] = useState<TrackingPage | null>(null), [summary, setSummary] = useState<TrackingSummary | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [denied, setDenied] = useState(false), [refresh, setRefresh] = useState(0), [filter, setFilter] = useState("");
  const preferenceKey = `mp-tracking-view:${scope.uid}:${scope.tenantId}`;
  const [view, setView] = useState<"kanban" | "list">(() => { try { return localStorage.getItem(preferenceKey) === "list" ? "list" : "kanban"; } catch { return "kanban"; } });
  const [selected, setSelected] = useState<TrackingItem | null>(null), [tab, setTab] = useState<Tab>("planning"), [closing, setClosing] = useState(false);
  const [fields, setFields] = useState<PlanningFields>({ priority: "normal", ownerLabel: "", nextReviewDate: null });
  const [stage, setStage] = useState<TrackingStage>("queue");
  const [busy, setBusy] = useState(false), [panelError, setPanelError] = useState("");
  const [operation, setOperation] = useState<TrackingMutation | null>(null), [needsRefresh, setNeedsRefresh] = useState(false);
  const [notes, setNotes] = useState<NotesPage | null>(null), [history, setHistory] = useState<HistoryPage | null>(null);
  const [detailLoading, setDetailLoading] = useState(false), [noteText, setNoteText] = useState(""), [pendingNote, setPendingNote] = useState<{ id: string; text: string } | null>(null);
  const [editingNote, setEditingNote] = useState<TrackingNote | null>(null), [editText, setEditText] = useState("");
  const [deletingNote, setDeletingNote] = useState<string | null>(null), [pendingChange, setPendingChange] = useState<NoteChange | null>(null), [noteConflict, setNoteConflict] = useState(false);
  const alive = useRef(true), generation = useRef(0), detailGeneration = useRef(0), lock = useRef(false);
  const title = useRef<HTMLHeadingElement>(null), { trigger, popupRef } = useDialogOrigin();
  const reloadAfterClose = useRef(false);
  const after = cursors.at(-1);
  useEffect(() => { alive.current = true; return () => { alive.current = false; ++generation.current; ++detailGeneration.current; }; }, []);
  function fail(value: unknown) {
    const failure = trackingFailure(value);
    if (failure.denied) { setDenied(true); setPage(null); setSummary(null); setSelected(null); setNotes(null); setHistory(null); setNoteText(""); setPendingNote(null); setPendingChange(null); setEditingNote(null); setEditText(""); setDeletingNote(null); setOperation(null); ++detailGeneration.current; }
    return failure;
  }
  useEffect(() => {
    const request = ++generation.current;
    setLoading(true); setError(""); setPage(null); setSummary(null);
    Promise.all([source.trackedPage({ action: "trackedPage", year, ...(after ? { after } : {}) }), source.trackedSummary({ action: "trackedSummary", year })]).then(([next, totals]) => {
      if (!alive.current || request !== generation.current) return;
      if (!validTrackingPage(next, year, after) || !validTrackingSummary(totals, year) || next.items.length > totals.total) throw { reason: "DEPENDENCY_UNAVAILABLE" };
      setPage(next); setSummary(totals); setNeedsRefresh(false);
    }).catch((value) => { if (alive.current && request === generation.current) setError(fail(value).message); })
      .finally(() => { if (alive.current && request === generation.current) setLoading(false); });
  }, [year, after, refresh, source]);
  useEffect(() => { if (selected && !closing) title.current?.focus(); }, [selected, closing]);
  function reload() { setCursors([undefined]); setRefresh((value) => value + 1); }
  function changeView(next: "kanban" | "list") { setView(next); try { localStorage.setItem(preferenceKey, next); } catch { /* optional visual preference */ } }
  function open(item: TrackingItem, element: HTMLElement) {
    if (lock.current || operation || needsRefresh) return;
    trigger.current = element; reloadAfterClose.current = false; setSelected(item); setTab("planning"); setClosing(false); setPanelError("");
    setFields({ priority: item.priority, ownerLabel: item.ownerLabel, nextReviewDate: item.nextReviewDate }); setStage(item.stage);
    setNotes(null); setHistory(null); setNoteText(""); setPendingNote(null); setPendingChange(null); setEditingNote(null); setEditText(""); setDeletingNote(null); setNoteConflict(false);
  }
  function close() { if (!lock.current && !pendingNote && !pendingChange) { ++detailGeneration.current; setClosing(true); } }
  async function loadDetails(kind: "notes" | "history", more = false) {
    if (!selected || detailLoading || closing) return;
    const request = ++detailGeneration.current; setDetailLoading(true); setPanelError("");
    try {
      if (kind === "notes") {
        const result = await source.trackedNotes({ action: "trackedNotes", amendment: selected.amendment, ...(more && notes?.next ? { after: notes.next } : {}) });
        if (!alive.current || request !== detailGeneration.current) return;
        if (!validNotesPage(result)) throw { reason: "DEPENDENCY_UNAVAILABLE" };
        setNoteConflict(false); setNotes({ notes: more ? [...(notes?.notes ?? []), ...result.notes] : result.notes, next: result.next });
      } else {
        const result = await source.trackedHistory({ action: "trackedHistory", amendment: selected.amendment, ...(more && history?.next ? { after: history.next } : {}) });
        if (!alive.current || request !== detailGeneration.current) return;
        if (!validHistoryPage(result)) throw { reason: "DEPENDENCY_UNAVAILABLE" };
        setHistory({ entries: more ? [...(history?.entries ?? []), ...result.entries] : result.entries, next: result.next });
      }
    } catch (value) { if (alive.current && request === detailGeneration.current) setPanelError(fail(value).message); }
    finally { if (alive.current && request === detailGeneration.current) setDetailLoading(false); }
  }
  function selectTab(next: Tab) { if (busy || pendingNote || pendingChange || detailLoading) return; setTab(next); setPanelError(""); if (next === "notes" || next === "history") void loadDetails(next); }
  async function mutate(kind: "planning" | "stage" | "end") {
    if (!selected || !scope.canManage || lock.current || operation || needsRefresh) return;
    const base = { amendment: selected.amendment, operationId: crypto.randomUUID(), expectedRevision: selected.revision };
    const input: TrackingMutation = kind === "planning" ? { ...base, action: "updateTrackedAmendment", fields: { ...fields, ownerLabel: fields.ownerLabel.trim() } } : kind === "stage" ? { ...base, action: "moveTrackedAmendment", stage } : { ...base, action: "trackAmendment", active: false };
    lock.current = true; setBusy(true); setOperation(input); setPanelError("");
    const request = generation.current;
    let leaving = false;
    try {
      const result = await source.mutate(input);
      if (!alive.current || request !== generation.current) return;
      if (result.amendment !== input.amendment || !revision(result.revision) || result.revision < input.expectedRevision ||
        input.action === "moveTrackedAmendment" && result.stage !== input.stage || input.action === "trackAmendment" && result.active !== false || input.action === "updateTrackedAmendment" && (result.priority !== input.fields.priority || result.ownerLabel !== input.fields.ownerLabel || result.nextReviewDate !== input.fields.nextReviewDate)) throw { reason: "UNKNOWN" };
      setOperation(null); setNotice("Alteração interna confirmada. A listagem foi reiniciada; a evidência financeira não foi alterada.");
      reloadAfterClose.current = true; leaving = true; setClosing(true);
    } catch (value) {
      if (!alive.current || request !== generation.current) return;
      const failure = fail(value); setPanelError(failure.message);
      if (failure.reason === "UNKNOWN") { leaving = true; setError(failure.message); setClosing(true); }
      else { setOperation(null); if (["REVISION_CONFLICT", "SCOPE_UNAVAILABLE", "REVISION_UNAVAILABLE", "IDEMPOTENCY_CONFLICT"].includes(failure.reason)) { setNeedsRefresh(true); setError(failure.message); leaving = true; setClosing(true); } }
    } finally { if (alive.current && request === generation.current) { lock.current = false; if (!leaving) setBusy(false); } }
  }
  async function inspect() {
    if (!operation || lock.current) return;
    lock.current = true; setBusy(true);
    const request = generation.current;
    try {
      const result = await source.trackedOperation({ action: "trackedOperation", amendment: operation.amendment, operationId: operation.operationId });
      if (!alive.current || request !== generation.current) return;
      if (result.version !== 1 || result.amendment !== operation.amendment || result.operationId !== operation.operationId || !["completed", "unknown"].includes(result.status)) throw { reason: "UNKNOWN" };
      if (result.status === "completed" && revision(result.revision) && result.revision >= operation.expectedRevision && result.completedAt && Number.isFinite(Date.parse(result.completedAt))) { setOperation(null); setError(""); setNotice("Recibo encontrado: a operação original foi concluída. O estado atual será consultado."); reload(); }
      else setError("Ainda não há recibo que confirme esta operação. Nenhuma gravação foi repetida.");
    } catch (value) { if (alive.current && request === generation.current) setError(fail(value).message); }
    finally { if (alive.current) { lock.current = false; setBusy(false); } }
  }
  async function addNote() {
    if (!selected || !scope.canManage || lock.current || !noteText.trim() && !pendingNote) return;
    const note = pendingNote ?? { id: crypto.randomUUID(), text: noteText.trim() };
    lock.current = true; setBusy(true); setPanelError(""); setPendingNote(note);
    const request = detailGeneration.current;
    try {
      const result = await source.addTrackedNote({ action: "addTrackedNote", amendment: selected.amendment, text: note.text, noteId: note.id });
      if (!alive.current || request !== detailGeneration.current) return;
      if (result.id !== note.id) throw { reason: "UNKNOWN" };
      reloadAfterClose.current = true; setPendingNote(null); setNoteText(""); setPanelError("");
      const latest = await source.trackedNotes({ action: "trackedNotes", amendment: selected.amendment });
      if (alive.current && request === detailGeneration.current) { if (!validNotesPage(latest)) throw { reason: "DEPENDENCY_UNAVAILABLE" }; setNotes(latest); }
    } catch (value) { if (alive.current && request === detailGeneration.current) { const failure = fail(value); setPanelError(failure.message); if (!["UNKNOWN", "DEPENDENCY_UNAVAILABLE"].includes(failure.reason)) setPendingNote(null); } }
    finally { if (alive.current) { lock.current = false; setBusy(false); } }
  }
  async function changeNote(note: TrackingNote, remove: boolean) {
    if (!selected || !scope.canManage || lock.current || noteConflict) return;
    const input: NoteChange = pendingChange ?? { action: remove ? "deleteTrackedNote" : "updateTrackedNote", amendment: selected.amendment, noteId: note.id, expectedRevision: note.revision ?? 0, operationId: crypto.randomUUID(), ...(remove ? {} : { text: editText.trim() }) };
    if (input.action === "updateTrackedNote" && !input.text) return;
    lock.current = true; setBusy(true); setPanelError(""); setPendingChange(input);
    const request = detailGeneration.current;
    try {
      const result = await source.changeTrackedNote(input);
      if (!alive.current || request !== detailGeneration.current) return;
      if (result.id !== input.noteId || result.revision !== input.expectedRevision + 1 || result.deleted !== (input.action === "deleteTrackedNote")) throw { reason: "UNKNOWN" };
      setPendingChange(null); setEditingNote(null); setEditText(""); setDeletingNote(null); reloadAfterClose.current = true;
      const latest = await source.trackedNotes({ action: "trackedNotes", amendment: selected.amendment });
      if (!alive.current || request !== detailGeneration.current) return;
      if (!validNotesPage(latest)) throw { reason: "DEPENDENCY_UNAVAILABLE" };
      setNotes(latest);
    } catch (value) {
      if (!alive.current || request !== detailGeneration.current) return;
      const failure = fail(value); setPanelError(failure.message);
      if (!["UNKNOWN", "DEPENDENCY_UNAVAILABLE"].includes(failure.reason)) {
        setPendingChange(null);
        if (["REVISION_CONFLICT", "NOTE_UNAVAILABLE", "IDEMPOTENCY_CONFLICT"].includes(failure.reason)) setNoteConflict(true);
      }
    } finally { if (alive.current) { lock.current = false; setBusy(false); } }
  }
  const visible = page?.items.filter((item) => `${item.amendment} ${trackingTitle(item)} ${item.ownerLabel}`.toLocaleLowerCase("pt-BR").includes(filter.toLocaleLowerCase("pt-BR"))) ?? [];
  return <>
    <section className="mp-console-intro mp-console-panel mp-console-hero mp-tracking-hero"><div><p className="mp-eyebrow">Emendas · Acompanhamento</p><h1>Cada providência, <span>no seu tempo.</span></h1><p>Planejamento da equipe com o contexto oficial preservado.</p></div></section>
    <div className="mp-tracking-toolbar"><div className="mp-tracking-year-actions"><label className="mp-console-field">Exercício<select aria-label="Exercício" value={year} disabled={busy || !!selected || !!operation} onChange={(event) => { setCursors([undefined]); setYear(Number(event.target.value)); setFilter(""); }}>{scope.years.map((value) => <option key={value}>{value}</option>)}</select></label>
      <Button className="mp-console-secondary mp-tracking-refresh" aria-label="Atualizar acompanhamento" title="Atualizar acompanhamento" disabled={loading || busy || !!selected || denied} onClick={reload}><RefreshCw /><span>Atualizar acompanhamento</span></Button></div>
      <div className="mp-tracking-view" role="group" aria-label="Visualização do acompanhamento"><Button aria-pressed={view === "kanban"} onClick={() => changeView("kanban")}><Columns3 />Kanban</Button><Button aria-pressed={view === "list"} onClick={() => changeView("list")}><List />Lista</Button></div></div>
    {notice && <p role="status" className="mp-success-note"><CheckCircle2 />{notice}</p>}
    {error && <p role="alert" className="mp-console-error">{error}</p>}
    {operation && !selected && <section className="mp-console-panel mp-tracking-pending"><h2>Operação aguardando confirmação</h2><p>A referência pertence à solicitação original. Consultar não repete a gravação.</p><code>{operation.operationId}</code><Button className="mp-console-secondary" disabled={busy} onClick={() => void inspect()}>Consultar recibo</Button></section>}
    {needsRefresh && <p className="mp-field-hint">Atualize o acompanhamento antes de iniciar outra alteração.</p>}
    {loading ? <p role="status" className="mp-inline-progress"><LoaderCircle className="mp-spinner" />Carregando acompanhamento…</p> : page && summary && !denied && <>
      
      <section className="mp-tracking-context mp-console-panel"><ClipboardList /><p>Etapas da equipe não representam execução financeira.</p></section>
      <label className="mp-console-field mp-tracking-search">Filtrar nesta página<Input aria-label="Filtrar nesta página" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Código, programa ou responsável" /></label>
      {page.items.length === 0 ? <section className="mp-console-panel mp-console-empty"><ClipboardList /><h2>Nenhum acompanhamento nesta página</h2><p>O acompanhamento começa nas emendas marcadas no dashboard. Ausência nesta lista não comprova ausência de emendas ou de execução.</p></section> : visible.length === 0 ? <p className="mp-field-hint">Nenhum resultado nesta página para o filtro informado.</p> :
        <div className={view === "kanban" ? "mp-tracking-board" : "mp-tracking-list"}>{(view === "kanban" ? trackingStages : [null]).map((column) => <section className="mp-tracking-column" key={column ?? "list"} aria-label={column ? `Etapa ${stageNames[column]}` : "Lista de acompanhamentos"} data-tracking-stage={column ?? undefined}>
          {column && <header><h2>{stageNames[column]}</h2><span>{visible.filter((item) => item.stage === column).length} nesta página</span></header>}
          {visible.filter((item) => !column || item.stage === column).map((item) => <TrackingCard key={item.amendment} item={item} disabled={busy || !!operation || needsRefresh} onOpen={(element) => open(item, element)} draggable={view === "kanban" && scope.canManage} onDrop={(target, element) => { open(item, element); setTab("stage"); setStage(target ?? item.stage); }} />)}
        </section>)}</div>}
      <nav className="mp-console-pagination" aria-label="Páginas de acompanhamento"><span>Página {cursors.length} · {page.items.length} exibidos · {summary.total} no exercício</span><div><Button className="mp-console-icon" aria-label="Página anterior" disabled={cursors.length < 2 || busy || !!operation} onClick={() => setCursors((items) => items.slice(0, -1))}><ArrowLeft /></Button><Button className="mp-console-icon" aria-label="Próxima página" disabled={!page.next || busy || !!operation} onClick={() => setCursors((items) => [...items, page.next!])}><ArrowRight /></Button></div></nav>
    </>}
    {!loading && error && !denied && <Button className="mp-console-secondary" disabled={busy || !!selected} onClick={reload}>Reiniciar listagem</Button>}
    <Dialog open={!!selected && !closing} onOpenChange={(open) => { if (!open) close(); }} onOpenChangeComplete={(open) => { if (!open && closing) { setSelected(null); setClosing(false); setBusy(false); setNotes(null); setHistory(null); setNoteText(""); setPendingNote(null); setPendingChange(null); setEditingNote(null); setEditText(""); setDeletingNote(null); setNoteConflict(false); setDetailLoading(false); if (reloadAfterClose.current && !operation) { reloadAfterClose.current = false; reload(); } } }}>
      <DialogContent ref={popupRef} showCloseButton={false} overlayClassName="mp-console-backdrop" className="mp-theme mp-console-surface mp-console-dialog" data-mp-theme={theme} onPointerUpCapture={releaseControlSpring} onKeyUpCapture={releaseKeyboardSpring}>
        <header className="mp-console-dialog-header"><ClipboardList /><DialogClose disabled={busy || !!pendingNote || !!pendingChange} render={<Button className="mp-console-icon" aria-label="Fechar acompanhamento" />}><X /></DialogClose></header>
        <p className="mp-eyebrow">Planejamento interno</p><DialogTitle ref={title} tabIndex={-1} className="mp-console-dialog-title">Emenda {selected?.amendment}</DialogTitle><DialogDescription className="mp-dialog-description">As alterações abaixo não modificam a situação financeira nem as fontes oficiais.</DialogDescription>
        <div className="mp-status-filters mp-tracking-tabs" role="group" aria-label="Seções do acompanhamento">{(["planning", "stage", "notes", "history", ...(scope.canManage ? ["end"] : [])] as Tab[]).map((value) => <button key={value} aria-pressed={tab === value} disabled={busy || !!pendingNote || !!pendingChange || detailLoading} onClick={() => selectTab(value)}>{{ planning: "Planejamento", stage: "Etapa", notes: "Anotações", history: "Histórico", end: "Encerrar" }[value]}</button>)}</div>
        <div className="mp-dialog-body">{selected && <section className="mp-tracking-official"><h2>{trackingTitle(selected)}</h2><dl className="mp-console-dl"><div><dt>Situação financeira publicada</dt><dd>{selected.row?.paymentStatus || "Retrato oficial indisponível"}</dd></div></dl>{selected.row?.partial && <p className="mp-field-hint">Cobertura parcial do retrato</p>}</section>}{panelError && <p role="alert" className="mp-console-error">{panelError}</p>}
          {busy ? <p role="status" className="mp-inline-progress"><LoaderCircle className="mp-spinner" />Confirmando operação…</p> : tab === "planning" ? <form className="mp-console-form" onSubmit={(event) => { event.preventDefault(); void mutate("planning"); }}>
            <label className="mp-console-field">Prioridade<select aria-label="Prioridade" disabled={!scope.canManage} value={fields.priority} onChange={(event) => setFields({ ...fields, priority: event.target.value as PlanningFields["priority"] })}>{Object.entries(priorityNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="mp-console-field">Responsável informado<Input aria-label="Responsável informado" maxLength={100} disabled={!scope.canManage} value={fields.ownerLabel} onChange={(event) => setFields({ ...fields, ownerLabel: event.target.value })} /></label>
            <label className="mp-console-field">Próxima revisão<Input aria-label="Próxima revisão" type="date" disabled={!scope.canManage} value={fields.nextReviewDate ?? ""} onChange={(event) => setFields({ ...fields, nextReviewDate: event.target.value || null })} /></label>
            {scope.canManage ? <Button className="mp-console-primary" type="submit">Salvar planejamento</Button> : <p className="mp-field-hint">Acesso somente de leitura.</p>}
          </form> : tab === "stage" ? <div className="mp-console-form"><label className="mp-console-field">Etapa da equipe<select aria-label="Etapa da equipe" disabled={!scope.canManage} value={stage} onChange={(event) => setStage(event.target.value as TrackingStage)}>{trackingStages.map((value) => <option value={value} key={value}>{stageNames[value]}</option>)}</select></label><p className="mp-field-hint">Esta etapa descreve a revisão interna e não é uma etapa financeira.</p>{scope.canManage && <Button className="mp-console-primary" onClick={() => void mutate("stage")}>Confirmar etapa</Button>}</div> : tab === "end" ? <><p className="mp-review-note">Encerrar retira a emenda da lista ativa e preserva as anotações e o histórico. A emenda oficial não será excluída.</p><Button className="mp-console-danger" onClick={() => void mutate("end")}>Confirmar encerramento</Button></> : <>
            {detailLoading && <p role="status" className="mp-inline-progress"><LoaderCircle className="mp-spinner" />Carregando registros internos…</p>}
            {tab === "notes" ? <><section className="mp-tracking-notes" aria-label="Anotações da emenda"><h2>Anotações</h2><div className="mp-tracking-records">{notes?.notes.map((note) => <article key={note.id} aria-label={`Anotação ${note.id}`}>
              {note.deleted ? <p className="mp-field-hint">Anotação excluída.</p> : editingNote?.id === note.id ? <label className="mp-console-field">Editar anotação<textarea aria-label="Editar anotação" maxLength={2000} value={editText} disabled={!!pendingChange} onChange={(event) => setEditText(event.target.value)} /></label> : <p>{note.text}</p>}
              <small>{note.authorName} · {displaySourceDate(note.createdAt)} · Brasília</small>
              {note.updatedAt && <small className="mp-note-update">{note.deleted ? "Excluída" : "Editada"} por {note.updatedByName || note.authorName} · {displaySourceDate(note.updatedAt)}</small>}
              {scope.canManage && !note.deleted && <div className="mp-note-actions">{editingNote?.id === note.id ? <><Button className="mp-console-secondary" disabled={!!pendingChange || noteConflict || !editText.trim()} onClick={() => void changeNote(note, false)}>Salvar anotação</Button><Button className="mp-console-secondary" disabled={!!pendingChange} onClick={() => { setEditingNote(null); setEditText(""); }}>Cancelar edição</Button></> : deletingNote === note.id ? <div className="mp-note-delete-confirm" role="group" aria-label="Confirmar exclusão da anotação"><p>Excluir esta anotação? O conteúdo sairá da lista de leitura; a auditoria será preservada.</p><Button className="mp-console-danger" disabled={!!pendingChange || noteConflict} onClick={() => void changeNote(note, true)}>Confirmar exclusão</Button><Button className="mp-console-secondary" disabled={!!pendingChange} onClick={() => setDeletingNote(null)}>Cancelar exclusão</Button></div> : <><Button className="mp-console-secondary" disabled={!!pendingChange || !!pendingNote || noteConflict || detailLoading} onClick={() => { setEditingNote(note); setEditText(note.text); setDeletingNote(null); }}>Editar</Button><Button className="mp-console-secondary" disabled={!!pendingChange || !!pendingNote || noteConflict || detailLoading} onClick={() => { setDeletingNote(note.id); setEditingNote(null); }}>Excluir</Button></>}</div>}
            </article>)}{notes?.notes.length === 0 && <p>Nenhuma anotação registrada.</p>}</div>
            {pendingChange && <div role="status" className="mp-review-note"><p>Resultado ainda não confirmado. A confirmação usa a mesma operação para evitar duplicação.</p><Button className="mp-console-secondary" onClick={() => { const note = notes?.notes.find((value) => value.id === pendingChange.noteId); if (note) void changeNote(note, pendingChange.action === "deleteTrackedNote"); }}>Confirmar a mesma alteração</Button></div>}
            {noteConflict && <Button className="mp-console-secondary" disabled={detailLoading} onClick={() => { setEditingNote(null); setDeletingNote(null); void loadDetails("notes"); }}>Recarregar anotações</Button>}
            {notes?.next && <Button className="mp-console-secondary" disabled={detailLoading} onClick={() => void loadDetails("notes", true)}>Mais anotações</Button>}
              {scope.canManage && !editingNote && !deletingNote && !pendingChange && !noteConflict && <form className="mp-console-form" onSubmit={(event) => { event.preventDefault(); void addNote(); }}><label className="mp-console-field">Nova anotação<textarea aria-label="Nova anotação" required maxLength={2000} disabled={!!pendingNote} value={noteText} onChange={(event) => setNoteText(event.target.value)} /></label><p className="mp-field-hint">Anotações podem ser editadas ou excluídas pela equipe autorizada. Cada alteração preserva a auditoria e não altera o planejamento.</p><Button className="mp-console-primary" type="submit">{pendingNote ? "Confirmar a mesma anotação" : "Adicionar anotação"}</Button>{pendingNote && <p className="mp-field-hint">O resultado ainda precisa ser confirmado. A repetição usa o mesmo ID e texto para evitar duplicação.</p>}</form>}</section></> : <><h2 className="mp-tracking-section-title">Linha do tempo de alterações</h2><div className="mp-tracking-records mp-tracking-timeline">{history?.entries.map((entry) => <article key={entry.revision}><p>{{ stage: "Mudança de etapa interna", planning: "Alteração de planejamento", tracking: "Mudança do acompanhamento" }[entry.kind]}</p><small>Revisão {entry.revision} · {entry.actorName} · {displaySourceDate(entry.changedAt)}</small><details><summary>Ver antes e depois</summary><dl className="mp-console-dl"><div><dt>Antes</dt><dd>{describeHistory(entry.kind, entry.before)}</dd></div><div><dt>Depois</dt><dd>{describeHistory(entry.kind, entry.after)}</dd></div></dl></details></article>)}{history?.entries.length === 0 && <p>Nenhum evento disponível. Revisões antigas podem não ter histórico registrado.</p>}</div>{history?.next && <Button className="mp-console-secondary" disabled={detailLoading} onClick={() => void loadDetails("history", true)}>Mais histórico</Button>}</>}
            {panelError && <Button className="mp-console-secondary" disabled={detailLoading || !!pendingNote} onClick={() => void loadDetails(tab === "notes" ? "notes" : "history")}>Tentar ler novamente</Button>}
          </>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

function TrackingCard({ item, disabled, onOpen, draggable, onDrop }: { item: TrackingItem; disabled: boolean; onOpen: (element: HTMLElement) => void; draggable: boolean; onDrop: (stage: TrackingStage | null, element: HTMLElement) => void }) {
  const drag = useStageDrag(onDrop, disabled || !draggable);
  return <article className="mp-console-panel mp-tracking-card" aria-label={`Emenda ${item.amendment}`} onClick={(event) => { if (!disabled && !(event.target as HTMLElement).closest("button")) onOpen(event.currentTarget); }}>
    <div className="mp-tracking-card-heading"><span className={`mp-tracking-priority mp-priority-${item.priority}`}>{priorityNames[item.priority]}</span>
      {draggable && <button className="mp-stage-drag" type="button" aria-label={`Arrastar emenda ${item.amendment} para outra etapa`} title="Arraste para escolher uma etapa; a alteração exige confirmação" disabled={disabled} {...drag} onClick={(event) => { if (event.detail === 0) onDrop(null, event.currentTarget); }}><GripVertical aria-hidden="true" /></button>}
    </div>
    <Button className="mp-tracking-open" aria-label={`Abrir acompanhamento ${item.amendment}`} disabled={disabled} onClick={(event) => onOpen(event.currentTarget)}><h3>Emenda {item.amendment}</h3></Button>
    <div className="mp-tracking-card-footer"><span className="mp-tracking-owner" title={item.ownerLabel || "Sem responsável"}><UserRound aria-hidden="true" /><span>{item.ownerLabel || "Sem responsável"}</span></span>
      {item.noteCount > 0 && <span className="mp-tracking-note-count" aria-label={`${item.noteCount} anotações`}><MessageSquare aria-hidden="true" />{item.noteCount}</span>}
    </div>
  </article>;
}

function describeHistory(kind: string, value: unknown): string {
  if (!value || typeof value !== "object") return "Sem registro anterior";
  const fields = value as Record<string, unknown>;
  const stage = typeof fields.stage === "string" && Object.hasOwn(stageNames, fields.stage) ? stageNames[fields.stage as TrackingStage] : "Etapa não informada";
  if (kind === "stage") return stage;
  if (kind === "tracking") return `${fields.active === true ? "Ativo" : "Encerrado"} · ${stage}`;
  const priority = typeof fields.priority === "string" && Object.hasOwn(priorityNames, fields.priority) ? priorityNames[fields.priority as PlanningFields["priority"]] : "Prioridade não informada";
  return `${priority} · Responsável: ${typeof fields.ownerLabel === "string" && fields.ownerLabel || "não definido"} · Revisão: ${typeof fields.nextReviewDate === "string" ? displaySourceDate(fields.nextReviewDate) : "não definida"}`;
}
