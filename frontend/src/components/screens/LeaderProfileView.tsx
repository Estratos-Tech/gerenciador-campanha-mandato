"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, CalendarDays, ClipboardList, Handshake, History, ImageIcon, Newspaper, NotebookPen } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { LeaderCreationReceipt } from "@/components/screens/LeaderRegistrationView";
import { LeaderAmendmentsDetail } from "@/components/screens/LeaderAmendmentsDetail";
import { AvatarInitials, GlassPanel } from "@/components/ui/SpatialPrimitives";
import { generateOperationId, normalizeCallableError } from "@/lib/backend/callables";
import { directoryError, leaderProfileQuery, leadershipRead, offices } from "@/lib/backend/political-directory";
import { leadershipWrite } from "@/lib/backend/leader-registration";
import {
  readLeaderContacts, leaderEntriesQuery, readProfileVersions, submitProfileOperation,
  type ProfileEntry, type ProfileOperation, type ProfileRequest, type ProfileTab, type RecordTab,
} from "@/lib/backend/leader-profile";
import { LeaderProfileEditor, demandLabels, profileButton, profileControl, profileMuted, profilePrimary, visitLabels, type EditorKind } from "./LeaderProfileEditor";

const tabs = [
  ["notes", "Notas", NotebookPen], ["visits", "Visitas", CalendarDays], ["demands", "Demandas", ClipboardList],
  ["events", "Eventos", Handshake], ["amendments", "Emendas", Newspaper],
  ["history", "Histórico", History], ["photos", "Fotos", ImageIcon],
] as const;
const labels = Object.fromEntries(tabs.map(([id, label]) => [id, label])) as Record<ProfileTab, string>;
const singular = { notes: "Anotação", visits: "Visita", demands: "Demanda", events: "Evento", amendments: "Emenda" };
const editors = { notes: "note", visits: "visit", demands: "demand", events: "event", amendments: "amendment" } as const;
const addLabels = { notes: "Nova anotação", visits: "Registrar visita", demands: "Abrir demanda", events: "Vincular evento", amendments: "Vincular emenda" };
const statuses: Record<string, string> = { ...visitLabels, ...demandLabels };
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const dateLabel = (value: string | null | undefined) => {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  return Number.isFinite(Date.parse(value)) ? dateTime.format(new Date(value)) : null;
};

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
  if (!error) return <p role="status" className={profileMuted}>Carregando…</p>;
  const issue = normalizeCallableError(error);
  const message = profile ? directoryError(error, true).message
    : issue.code === "permission-denied" ? "Seu perfil não tem permissão para esta consulta."
    : issue.code === "failed-precondition" ? "A consulta está indisponível neste ambiente."
    : "Não foi possível carregar estes registros.";
  return <GlassPanel className="p-gutter-md">
    <p role="alert">{message}</p>
    {issue.code !== "permission-denied" && <button type="button" className={`${profileButton} mt-3`} onClick={retry}>Tentar novamente</button>}
  </GlassPanel>;
}

function entryName(entry: ProfileEntry, tab: RecordTab) {
  return entry.fields?.subject ?? entry.target?.title ?? (
    entry.targetState === "unavailable" ? `${singular[tab]} · Alvo indisponível`
      : entry.targetState === "unlinked" ? `${singular[tab]} · Vínculo removido` : singular[tab]
  );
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
      {cursors.length > 1 && <button type="button" className={profileButton} onClick={() => setCursors(old => old.slice(0, -1))}>Versões mais recentes</button>}
      {value.data.next !== null && <button type="button" className={profileButton} onClick={() => setCursors(old => [...old, value.data.next])}>Versões anteriores</button>}
    </div>
  </div>;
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
    {value.data.items.map(entry => <article key={entry.id} className="min-w-0" aria-label={entryName(entry, tab)}>
      <GlassPanel className="grid min-w-0 gap-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words font-headline text-title-md">{entryName(entry, tab)}</h3>
          <p className={`text-label-sm ${profileMuted}`}>
            Declaração do gabinete · Revisão {entry.revision}
            {entry.fields && ` · ${statuses[entry.fields.status] ?? entry.fields.status}`}
          </p>
        </div>
        {canEdit && !history && (entry.fields || entry.active) && <button className={profileButton} type="button"
          onClick={() => onEdit(entry.fields ? editors[tab] : "unlink", entry)}>{entry.fields ? "Editar registro" : "Desvincular"}</button>}
      </div>
      {entry.targetState === "unavailable" && <p className={profileMuted}>Os detalhes do alvo estão indisponíveis. As versões autorizadas do vínculo permanecem no histórico.</p>}
      {(entry.createdAt || entry.fields?.date || entry.fields?.dueOn || entry.target?.startsAt) && <p className={`text-body-sm ${profileMuted}`}>
        {dateLabel(entry.fields?.date ?? entry.fields?.dueOn ?? entry.target?.startsAt ?? entry.createdAt)}
      </p>}
      {(entry.body || entry.fields?.body) && <p className="whitespace-pre-wrap break-words text-body-sm">{entry.body ?? entry.fields?.body}</p>}
      {entry.fields?.resolution && <p className="whitespace-pre-wrap break-words text-body-sm">Resolução · {entry.fields.resolution}</p>}
      {tab !== "notes" && <>
        <button type="button" className={`${profileButton} justify-self-start`} aria-expanded={opened === entry.id}
          onClick={() => setOpened(opened === entry.id ? undefined : entry.id)}>{opened === entry.id ? "Ocultar versões" : "Ver versões"}</button>
        {opened === entry.id && <HistoryVersions leaderId={leaderId} tab={tab} entry={entry} />}
      </>}
      </GlassPanel>
    </article>)}
    <div className="flex flex-wrap gap-2">
      {cursors.length > 1 && <button type="button" className={profileButton} onClick={() => { setOpened(undefined); setCursors(old => old.slice(0, -1)); }}>Página anterior</button>}
      {value.data.next !== null && <button type="button" className={profileButton} onClick={() => { setOpened(undefined); setCursors(old => [...old, value.data.next]); }}>Próxima página</button>}
    </div>
  </div>;
}

export function PerfilLiderancaView({ leaderId }: { leaderId: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const { leaderDirectoryReturn, leaderRegistration, hasPermission, sessionRevoked, markSessionRevoked } = useMandato();
  const [tab, setTab] = useState<ProfileTab>("notes");
  const [historyTab, setHistoryTab] = useState<RecordTab>("notes");
  const [active, setActive] = useState(true);
  const [contacts, setContacts] = useState<Awaited<ReturnType<typeof readLeaderContacts>>>();
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState(false);
  const [editor, setEditor] = useState<{ kind: EditorKind; entry?: ProfileEntry }>();
  const [pending, setPending] = useState<ProfileOperation>();
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const alive = useRef(false);
  const running = useRef(false);
  const contactRun = useRef(0);
  const options = leaderProfileQuery(leaderId);
  const allowed = !sessionRevoked && hasPermission(leadershipRead);
  const profile = useQuery({ ...options, enabled: allowed });
  const leader = allowed && !profile.isError ? profile.data : undefined;
  const retry = () => void profile.refetch();
  useQuery({ ...leaderEntriesQuery(leaderId, "notes", null, true), enabled: allowed && tab === "notes" });
  useEffect(() => {
    if (profile.error && ["permission-denied", "unauthenticated"].includes(normalizeCallableError(profile.error).code)) {
      markSessionRevoked();
    }
  }, [profile.error, markSessionRevoked]);
  const receipt = leaderRegistration.current.receipt;
  const canWrite = hasPermission(leadershipWrite);
  const events = hasPermission("politica.eventos.read");
  const amendments = hasPermission("orcamento.emendas.read");
  const canSee = (section: RecordTab) => section === "events" ? events : section === "amendments" ? amendments : true;

  useEffect(() => {
    alive.current = true;
    window.scrollTo({ top: 0, behavior: "instant" });
    return () => { alive.current = false; contactRun.current++; };
  }, [leaderId]);

  async function toggleContacts() {
    if (!canWrite || !leader?.contactsAvailable || contactBusy) return;
    setContactError(false);
    if (contacts) { setContacts(undefined); return; }
    const request = ++contactRun.current;
    setContactBusy(true);
    try {
      const data = await readLeaderContacts(leaderId);
      if (contactRun.current === request) setContacts(data);
    } catch {
      if (contactRun.current === request) setContactError(true);
    } finally {
      if (contactRun.current === request) setContactBusy(false);
    }
  }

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
      setPending(undefined);
      setEditor(undefined);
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
        setIssue(failure.code === "permission-denied" ? "Você não tem permissão para esta alteração."
          : failure.code === "not-found" ? "A referência está indisponível no seu escopo."
          : "A alteração foi recusada. Confira os campos e a disponibilidade do serviço.");
      }
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  }

  function prefetchTab(next: ProfileTab) {
    if (!allowed || !leader || next === "history" || next === "photos" || !canSee(next)) return;
    void client.prefetchQuery(leaderEntriesQuery(leaderId, next, null, true));
  }

  function selectTab(next: ProfileTab) {
    setTab(next);
    setActive(true);
  }

  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const length = tabs.length;
    const next = event.key === "ArrowRight" ? (index + 1) % length
      : event.key === "ArrowLeft" ? (index + length - 1) % length
      : event.key === "Home" ? 0 : event.key === "End" ? length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    selectTab(tabs[next][0]);
    document.getElementById(`ap03-tab-${tabs[next][0]}`)?.focus();
  }

  const section = tab === "history" ? historyTab : tab;
  const startEditor = (kind: EditorKind, entry?: ProfileEntry) => {
    if (!pending && !busy) { setIssue(""); setEditor({ kind, entry }); }
  };
  return <div className="flex min-w-0 flex-col gap-gutter-lg">
    <button type="button" className={`${profileButton} self-start`} onClick={() => {
      if (leaderDirectoryReturn.current?.leaderId === leaderId) router.back();
      else router.push("/diretorio-liderancas");
    }}><ArrowLeft size={16} aria-hidden="true" /> Voltar ao diretório</button>
    {receipt?.resourceId === leaderId && canWrite && <LeaderCreationReceipt receipt={receipt} />}
    {!leader ? <ReadNotice error={profile.error ?? undefined} retry={retry} profile /> : <>
      <GlassPanel className="grid gap-4 p-gutter-md">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <AvatarInitials name={leader.name} size="lg" />
            <div className="min-w-0">
              <p className={`text-label-sm ${profileMuted}`}>Perfil da liderança · {leader.active ? "Ativa" : "Inativa"}</p>
              <h1 className="break-words font-headline text-headline-lg">{leader.name}</h1>
              <p className={`text-body-sm ${profileMuted}`}>Declaração do gabinete · Revisão {leader.revision}</p>
            </div>
          </div>
          {canWrite && <div className="flex flex-wrap gap-2">
            {leader.contactsAvailable && <button type="button" className={profileButton} disabled={contactBusy} onClick={() => void toggleContacts()}>
              {contacts ? "Ocultar contatos" : contactBusy ? "Consultando…" : "Consultar contatos"}
            </button>}
            <button type="button" className={profilePrimary} disabled={busy || Boolean(pending)} onClick={() => startEditor("identity")}>Editar dados</button>
          </div>}
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Cargo declarado", leader.officeDeclared ? offices[leader.officeDeclared] : "Não informado"],
            ["Partido declarado", leader.partyDeclared ?? "Não informado"],
            ["Localidade declarada", [leader.municipalityNameDeclared, leader.uf].filter(Boolean).join(" / ") || "Não informada"],
            ["Código IBGE", leader.municipalityCodeDeclared ?? "Não informado"],
          ].map(([label, content]) => <div key={label} className="min-w-0"><dt className={`text-label-sm ${profileMuted}`}>{label}</dt><dd className="break-words text-body-sm">{content}</dd></div>)}
        </dl>
        {canWrite && contactError && <p role="alert">Não foi possível consultar os contatos.</p>}
        {canWrite && contacts && <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-lg atomic-border p-3" aria-label="Contatos declarados">
          <p className="break-all text-body-sm">Telefone · {contacts.phone ?? "Não informado"}</p>
          <p className="break-all text-body-sm">E-mail · {contacts.email ?? "Não informado"}</p>
        </div>}
      </GlassPanel>

      {issue && <GlassPanel className="grid gap-2 p-4">
        <p role="alert">{issue}</p>
        {pending && <div className="flex flex-wrap gap-2">
          <button type="button" className={profilePrimary} disabled={busy} onClick={() => void send(undefined, "inspect")}>Consultar recibo</button>
          {repeat && <button type="button" className={profileButton} disabled={busy} onClick={() => void send(undefined, "repeat")}>Reenviar a mesma alteração</button>}
        </div>}
      </GlassPanel>}
      {editor && canWrite && <LeaderProfileEditor key={`${editor.kind}:${editor.entry?.id ?? "new"}`} leader={leader} kind={editor.kind}
        entry={editor.entry} busy={busy} locked={Boolean(pending)} cancel={() => { setEditor(undefined); setIssue(""); }} submit={request => void send(request)} />}

      <GlassPanel className="p-2">
        <div role="tablist" aria-label="Seções do perfil" className="flex flex-wrap gap-1">
          {tabs.map(([key, label, Icon], index) => <button type="button" role="tab" key={key} id={`ap03-tab-${key}`}
            aria-selected={tab === key} aria-controls="ap03-panel" tabIndex={tab === key ? 0 : -1}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-label-sm focus-visible:outline-2 ${tab === key
              ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container" : profileMuted}`}
            onClick={() => selectTab(key)} onKeyDown={event => navigateTabs(event, index)} onMouseEnter={() => prefetchTab(key)} onFocus={() => prefetchTab(key)}><Icon size={16} aria-hidden="true" />{label}</button>)}
        </div>
      </GlassPanel>
      <section id="ap03-panel" role="tabpanel" aria-labelledby={`ap03-tab-${tab}`} className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-headline text-title-md">{labels[tab]}</h2>
          {tab !== "photos" && tab !== "history" && canWrite && canSee(tab) &&
            <button type="button" className={profilePrimary} disabled={busy || Boolean(pending) || !leader.active}
              onClick={() => startEditor(editors[tab])}>{addLabels[tab]}</button>}
        </div>
        {tab === "photos" ? <GlassPanel className="p-gutter-md">
          <p>Acervo da liderança em integração.</p><p className={profileMuted}>A consulta depende de um contrato para vincular fotos autorizadas ao perfil.</p>
        </GlassPanel> : <>
          {tab === "history" && <>
            <GlassPanel className="grid gap-3 p-4">
              <label className="grid max-w-sm gap-1 text-label-sm" htmlFor="ap03-history-kind">Categoria do histórico
                <select id="ap03-history-kind" className={profileControl} value={historyTab} onChange={event => { setHistoryTab(event.target.value as RecordTab); setActive(true); }}>
                  {tabs.filter(([key]) => key !== "history" && key !== "photos").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <p className={`text-body-sm ${profileMuted}`}>Retiradas e recolocações da recepção aguardam a integração do histórico de atendimento.</p>
            </GlassPanel>
            {canSee(historyTab) && (historyTab === "events" || historyTab === "amendments") &&
              <div role="group" aria-label="Situação do vínculo" className="flex flex-wrap gap-2">
                <button type="button" className={profileButton} aria-pressed={active} onClick={() => setActive(true)}>Vínculos ativos</button>
                <button type="button" className={profileButton} aria-pressed={!active} onClick={() => setActive(false)}>Desvinculados</button>
              </div>}
          </>}
          {section === "amendments" && canSee(section) && <p className={profileMuted}>O vínculo é uma declaração do gabinete e não comprova execução financeira.</p>}
          {section === "events" && canSee(section) && <p className={profileMuted}>O vínculo com um evento não comprova presença.</p>}
          {section !== "photos" && (canSee(section)
            ? <EntryList key={`${tab}:${section}:${active}:${epoch}`} leaderId={leader.id} tab={section} active={active}
                history={tab === "history"} canEdit={canWrite} onEdit={startEditor} />
            : <GlassPanel className="p-gutter-md"><p>Seu perfil não tem permissão para consultar {labels[section].toLowerCase()}.</p></GlassPanel>)}
          {tab === "amendments" && amendments && <LeaderAmendmentsDetail leaderId={leader.id} />}
        </>}
      </section>
    </>}
  </div>;
}
