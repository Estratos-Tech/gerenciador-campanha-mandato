"use client";

import { useEffect, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShorthandSearchSession, isInvalidSearchCursor, type SearchContext } from "@/lib/shorthand-search-session";

type Source = "camara" | "senado";
type Note = {
  id: string;
  source: string;
  date: string;
  title: string;
  url: string;
  excerpt: string;
};
type NotesState = {
  parliamentarian: string;
  identity: string;
  window: { from: string; to: string };
  days: {
    source: Source;
    date: string;
    status: "ok" | "partial" | "error";
    message: string;
    checkedAt: string;
  }[];
  alerts: (Note & { noteId: string; count: number; read: boolean })[];
  unread: number;
  progress: { completed: number; total: number };
  syncing: boolean;
};
type SearchResult = {
  context: SearchContext;
  rows: (Note & { mentions: number })[];
  nextCursor: string | null;
  scanned: number;
  partial: boolean;
};
const sourceName = (source: string) =>
  source === "camara" ? "Câmara" : source === "senado" ? "Senado" : source;
function officialUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      ["camara.leg.br", "senado.leg.br", "senado.gov.br"].some(
        (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
      )
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}
function NoteLink({ note }: { note: Note }) {
  const url = officialUrl(note.url);
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {sourceName(note.source)} · {note.date}
      </p>
      {url ? (
        <a className="font-semibold underline" href={url} target="_blank" rel="noopener noreferrer">
          {note.title} (abrir fonte oficial)
        </a>
      ) : (
        <p className="font-semibold">{note.title}</p>
      )}
      <p className="mt-2 whitespace-pre-wrap text-sm">{note.excerpt}</p>
    </>
  );
}

export function ShorthandNotesView({ tenantId }: { tenantId: string }) {
  // A keyed session also isolates all local state when the tenant changes.
  return <NotesSession key={tenantId} tenantId={tenantId} />;
}
function NotesSession({ tenantId }: { tenantId: string }) {
  const [state, setState] = useState<NotesState | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<"all" | Source>("all");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const session = useRef(new ShorthandSearchSession()).current;
  const cancel = useRef(false);
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  async function request<T>(
    notesAction: "state" | "sync" | "search" | "read",
    extra: Record<string, unknown> = {},
  ) {
    const response = await httpsCallable<Record<string, unknown>, T>(
      functions,
      "createPerson",
      { timeout: 540000 },
    )({ action: "shorthandNotes", tenantId, notesAction, ...extra });
    return response.data;
  }
  function clearSearch() {
    setSearching(false);
    setResult(null);
    setSearchError("");
  }
  function invalidateSearch() {
    session.invalidateSearch();
    clearSearch();
  }
  function acceptState(ticket: NonNullable<ReturnType<typeof session.beginState>>, next: NotesState) {
    const accepted = session.acceptState(ticket, { tenantId, identity: next.identity, window: next.window });
    if (!accepted) return false;
    if (accepted.changed) {
      clearSearch();
      if (state) setSearchError("O parlamentar ou a janela mudou. Faça uma nova busca.");
    }
    setState(next);
    setError("");
    return true;
  }
  function finishState(ticket: NonNullable<ReturnType<typeof session.beginState>>) {
    const finished = session.finishState(ticket);
    if (!finished) return;
    setLoading(false);
    setSyncing(false);
    setCancelling(false);
    setReading(null);
    if (finished.refresh) void refreshRef.current();
  }
  async function refresh() {
    const ticket = session.beginState();
    if (!ticket) return;
    setLoading(true);
    try {
      acceptState(ticket, await request<NotesState>("state"));
    } catch {
      if (session.currentState(ticket))
        setError("Não foi possível atualizar a cobertura. Os dados exibidos podem estar desatualizados.");
    } finally {
      finishState(ticket);
    }
  }
  refreshRef.current = refresh;
  useEffect(() => {
    session.activate();
    setState(null);
    setError("");
    setLoading(false);
    setSyncing(false);
    setCancelling(false);
    setReading(null);
    clearSearch();
    void refreshRef.current();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshRef.current();
    }, 60_000);
    return () => {
      session.dispose();
      cancel.current = true;
      window.clearInterval(timer);
    };
  }, [session]);

  async function synchronize() {
    const ticket = session.beginState();
    if (!ticket) return;
    cancel.current = false;
    setSyncing(true);
    setCancelling(false);
    setError("");
    try {
      while (session.currentState(ticket) && !cancel.current) {
        const next = await request<NotesState>("sync");
        if (!acceptState(ticket, next)) break;
        if (next.progress.completed === next.progress.total) break;
      }
    } catch {
      if (session.currentState(ticket))
        setError("Sincronização interrompida por falha. A cobertura pode estar incompleta; tente novamente.");
    } finally {
      finishState(ticket);
    }
  }
  function recoverSearchContext(message: string) {
    session.requireRefresh();
    clearSearch();
    setSearchError(message);
    void refreshRef.current();
  }
  async function search(more = false) {
    const term = query.trim();
    if (!term || (more && !result?.nextCursor)) return;
    const ticket = session.beginSearch();
    if (!ticket) return;
    if (more && !session.matches(ticket, result?.context)) {
      session.finishSearch(ticket);
      return;
    }
    setSearching(true);
    setSearchError("");
    if (!more) setResult(null);
    try {
      const next = await request<SearchResult>("search", {
        query: term,
        source,
        ...(more ? { cursor: result!.nextCursor } : {}),
      });
      if (!session.currentSearch(ticket)) return;
      if (!session.matches(ticket, next.context)) {
        recoverSearchContext("O contexto da busca mudou. Atualizando cobertura; faça uma nova busca.");
        return;
      }
      setResult((previous) =>
        more && previous
          ? {
              ...next,
              rows: [
                ...previous.rows,
                ...next.rows.filter((row) => !previous.rows.some((old) => old.id === row.id)),
              ],
              scanned: previous.scanned + next.scanned,
              partial: previous.partial || next.partial,
            }
          : next,
      );
    } catch (error) {
      if (!session.currentSearch(ticket)) return;
      if (isInvalidSearchCursor(error)) {
        recoverSearchContext("A continuação da busca expirou ou mudou. Atualizando cobertura; faça uma nova busca.");
      } else {
        setSearchError("Não foi possível buscar. Tente novamente.");
      }
    } finally {
      if (session.finishSearch(ticket)) setSearching(false);
    }
  }
  async function markRead(id: string) {
    const ticket = session.beginState();
    if (!ticket) return;
    setReading(id);
    try {
      await request<{ ok: true }>("read", { id });
      if (session.currentState(ticket)) {
        acceptState(ticket, await request<NotesState>("state"));
      }
    } catch {
      if (session.currentState(ticket))
        setError("Não foi possível marcar o alerta como lido ou recarregar os dados.");
    } finally {
      finishState(ticket);
    }
  }

  const failures = state?.days.filter((day) => day.status !== "ok") || [];
  return (
    <section className="space-y-6">
      <header>
        <h2 className="text-2xl font-black">Notas taquigráficas</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Cobertura de 60 consultas: Câmara e Senado, nos 30 dias anteriores, excluindo hoje, no
          fuso de Brasília (America/Sao_Paulo). Cada chamada de sincronização consulta um par
          fonte/data.
        </p>
      </header>
      {error && (
        <p role="alert" className="rounded-xl border p-4 text-red-600">
          {error}
        </p>
      )}
      <div className="space-y-3 rounded-xl border p-4" aria-busy={loading || syncing}>
        {state ? (
          <>
            <p>
              Parlamentar cadastrado: <strong>{state.parliamentarian || "Não informado"}</strong>
            </p>
            <p>
              Janela: {state.window.from} a {state.window.to}
            </p>
            <p role="status">
              {state.progress.completed}/{state.progress.total} consultas processadas ·{" "}
              {state.days.filter((day) => day.status === "ok").length} com sucesso ·{" "}
              {failures.length} parciais ou com erro
              {state.syncing ? " · Servidor sinaliza sincronização em andamento" : ""}
            </p>
            <progress
              className="w-full"
              aria-label="Progresso da cobertura"
              value={state.progress.completed}
              max={state.progress.total || 60}
            />
            <p className="text-sm">
              Processar todas as consultas não garante cobertura completa quando há falhas ou
              resultados parciais.
            </p>
          </>
        ) : (
          <p role="status">{loading ? "Carregando cobertura…" : "Cobertura indisponível."}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={loading || syncing || reading !== null || !state}
            onClick={() => void synchronize()}
          >
            Iniciar sincronização
          </Button>
          <Button
            variant="outline"
            disabled={!syncing || cancelling}
            onClick={() => {
              cancel.current = true;
              setCancelling(true);
            }}
          >
            {cancelling ? "Cancelando após a chamada em curso…" : "Cancelar sincronização"}
          </Button>
          <Button
            variant="outline"
            disabled={loading || syncing || reading !== null}
            onClick={() => void refresh()}
          >
            Atualizar estado
          </Button>
        </div>
        {state && (
          <details>
            <summary className="cursor-pointer">
              Cobertura por fonte e data ({state.days.length})
            </summary>
            <ul className="mt-3 space-y-2 text-sm">
              {state.days.map((day) => (
                <li key={`${day.source}-${day.date}`}>
                  {sourceName(day.source)} · {day.date} ·{" "}
                  {day.status === "ok" ? "OK" : day.status === "partial" ? "Parcial" : "Erro"} ·{" "}
                  {day.message} · Verificado em: {day.checkedAt}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <section className="space-y-3">
        <h3 className="text-lg font-bold">Alertas do parlamentar</h3>
        <p className="text-sm">
          {state?.unread ?? "—"} não lidos ·{" "}
          {state?.alerts.reduce((sum, alert) => sum + alert.count, 0) ?? "—"} menções nos{" "}
          {state?.alerts.length ?? 0} alertas retornados. Total limitado aos alertas retornados pelo
          servidor, não ao acervo completo.
        </p>
        <p className="text-sm text-muted-foreground">
          Alertas pelo nome completo cadastrado, sem distinção de acentos ou maiúsculas. A contagem
          inclui identificações de oradores e não desambigua homônimos nem reconhece apelidos ou nomes
          abreviados. Confira a fonte oficial. São exibidos até 200 alertas recentes.
        </p>
        {state?.alerts.map((alert) => (
          <article key={alert.id} className="space-y-2 rounded-xl border p-4">
            <NoteLink note={alert} />
            <p>
              {alert.count} menções · {alert.read ? "Lido" : "Não lido"}
            </p>
            <Button
              variant="outline"
              disabled={alert.read || reading !== null || loading || syncing}
              aria-busy={reading === alert.id}
              onClick={() => void markRead(alert.id)}
            >
              {reading === alert.id ? "Salvando…" : "Marcar como lido"}
            </Button>
          </article>
        ))}
        {state && !state.alerts.length && (
          <p>
            Nenhum alerta retornado. Isso não comprova ausência de menções, especialmente com
            cobertura incompleta.
          </p>
        )}
      </section>
      <section className="space-y-3">
        <h3 className="text-lg font-bold">Buscar no acervo disponível</h3>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
        >
          <label className="grid gap-1" htmlFor="shorthand-query">
            Todas as palavras
            <Input
              id="shorthand-query"
              minLength={2}
              maxLength={150}
              required
              value={query}
              onChange={(event) => {
                invalidateSearch();
                setQuery(event.target.value);
              }}
            />
          </label>
          <label className="grid gap-1" htmlFor="shorthand-source">
            Fonte
            <select
              id="shorthand-source"
              className="h-10 rounded border bg-background px-3"
              value={source}
              onChange={(event) => {
                invalidateSearch();
                setSource(event.target.value as typeof source);
              }}
            >
              <option value="all">Todas</option>
              <option value="camara">Câmara</option>
              <option value="senado">Senado</option>
            </select>
          </label>
          <Button type="submit" disabled={!session.canSearch() || searching || !query.trim()} aria-busy={searching}>
            {searching ? "Buscando…" : "Buscar"}
          </Button>
        </form>
        <p className="text-sm text-muted-foreground">
          Busca sem distinção de acentos, exigindo todas as palavras (até 10). Documentos extensos
          são divididos em partes de até 150 mil caracteres; as palavras devem ocorrer na mesma parte.
          Cada página pode examinar apenas 300 partes; continue mesmo se uma página não trouxer resultados.
        </p>
        {searchError && <p role="alert">{searchError}</p>}
        {session.canSearch() && result && (
          <div className="space-y-3" aria-busy={searching}>
            <p role="status">
              {result.rows.length} resultados carregados · {result.scanned} notas examinadas nesta
              busca.{result.partial ? " Busca parcial: não há garantia de completude." : ""}
              {result.nextCursor
                ? " Há mais notas para examinar."
                : " Fim da paginação do acervo disponível; isso não garante cobertura integral das fontes."}
            </p>
            {!result.rows.length && <p>Nenhum resultado nesta etapa da busca.</p>}
            {result.rows.map((note) => (
              <article key={note.id} className="rounded-xl border p-4">
                <NoteLink note={note} />
                <p className="mt-2 text-sm">{note.mentions} menções</p>
              </article>
            ))}
            {result.nextCursor && (
              <Button variant="outline" disabled={!session.canSearch() || searching} onClick={() => void search(true)}>
                Continuar busca
              </Button>
            )}
          </div>
        )}
      </section>
    </section>
  );
}
