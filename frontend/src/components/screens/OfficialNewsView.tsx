"use client";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import {
  callCallable,
  generateOperationId,
  mapReasonToPtBr,
  normalizeCallableError,
} from "@/lib/backend/callables";

type Publication = {
  id: string;
  title: string;
  source: string;
  publisher: string;
  publishedAt: string;
  summary: string;
  evidence: string;
  url: string;
  read: boolean;
};
type Source = {
  source: string;
  status: string;
  baselineComplete: boolean;
  lastSuccessAt: string | null;
};
type Preferences = { emailOfficial: boolean; emailNews: boolean; revision: number };
type Delivery = {
  id: string;
  channel: string;
  outcome: string;
  createdAt: string;
  deliveryConfirmed: boolean;
};
type WebRow = Pick<Publication, "title" | "url" | "publisher" | "publishedAt">;
type Responses = {
  publicationPage: { events: Publication[]; nextCursor: string | null };
  state: { unread: number; sources: Source[] };
  preferences: { preferences: Preferences };
  deliveries: { channels: Record<string, string>; items: Delivery[] };
  searchLogs: { logs: { source: string; createdAt: string; status: string; attempts: number }[] };
  webNews: { rows: WebRow[]; checkedAt: string; scope: string };
  savePreferences: { preferences: Preferences };
  runNow: { queued: number };
  backfillPeriod: { queued: number };
  read: { read: boolean };
  readAll: { marked: number };
};
type Params = Record<string, string | number | boolean>;
const panel = "space-y-4 p-gutter-md sm:p-gutter-lg";
const button =
  "rounded-md border border-light-outline-variant bg-light-surface px-3 py-2 text-label-sm font-semibold hover:bg-light-surface-variant focus-visible:outline-2 disabled:opacity-50 dark:border-dark-outline-variant dark:bg-dark-surface dark:hover:bg-dark-surface-variant";
const field =
  "block w-full min-w-0 rounded-md border border-light-outline-variant bg-light-surface px-3 py-2 text-body-sm focus-visible:outline-2 dark:border-dark-outline-variant dark:bg-dark-surface";
const heading = "font-headline text-headline-md";
const muted = "text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant";
const labels: Record<string, string> = {
  camara: "Câmara dos Deputados",
  senado: "Senado Federal",
  stf: "STF",
  news: "Google Notícias",
  queued: "Na fila",
  running: "Em andamento",
  complete: "Concluída",
  partial: "Cobertura parcial",
  error: "Falha na fonte",
  cancelled: "Cancelada",
  unknown: "Resultado incerto",
  intent: "Envio previsto",
  blocked: "Bloqueado",
  accepted: "Aceito pelo provedor",
  failed: "Falha no envio",
  email: "E-mail",
  whatsapp: "WhatsApp",
};
const label = (value: string) => labels[value] ?? value;
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
function initialFilters() {
  const end = calendar.format(new Date());
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 29);
  return { start: start.toISOString().slice(0, 10), end, category: "", archive: false };
}
function date(value: string | null) {
  if (!value || Number.isNaN(Date.parse(value))) return "Data indisponível";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  return new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}
function publicationSourceUrl(row: Publication): string {
  if (row.source !== "camara") return row.url;
  let source: URL;
  try { source = new URL(row.url); } catch { return row.url; }
  if (source.protocol !== "https:") return row.url;
  if (source.hostname === "www.camara.leg.br" &&
      source.pathname.endsWith("/obterInteiroTeorDiscursosPlenario")) {
    const session = source.searchParams.get("codSessao");
    const speaker = source.searchParams.get("numOrador");
    const quarter = source.searchParams.get("numQuarto");
    const insertion = source.searchParams.get("numInsercao");
    if (/^\d+\.\d{4}$/.test(session ?? "") &&
        [speaker, quarter, insertion].every((value) => /^\d+$/.test(value ?? ""))) {
      const page = new URL("https://www.camara.leg.br/internet/SitaqWeb/TextoHTML.asp");
      page.search = new URLSearchParams({ etapa: "5", nuSessao: session!, nuQuarto: quarter!,
        nuOrador: speaker!, nuInsercao: insertion! }).toString();
      return page.href;
    }
  }
  if (source.hostname === "imagem.camara.gov.br" && source.pathname.toLowerCase() === "/dc_20b.asp" &&
      /^\d{4}-\d{2}-\d{2}$/.test(row.publishedAt)) {
    const speaker = row.title.split(" · ").at(-1)?.trim();
    if (speaker && speaker !== row.title) {
      const published = row.publishedAt.split("-").reverse().join("/");
      const search = new URL("https://www.camara.leg.br/internet/SitaqWeb/ResultadoPesquisaDiscursos.asp");
      search.search = new URLSearchParams({ BasePesq: "plenario", CampoOrdenacao: "dtSessao",
        PageSize: "50", TipoOrdenacao: "DESC", btnPesqAvan: "Pesquisar",
        dtInicio: published, dtFim: published, txOrador: speaker }).toString();
      return search.href;
    }
  }
  return row.url;
}
function SourceLink({ url }: { url: string }) {
  if (!/^https?:\/\//i.test(url)) return null;
  return (
    <a
      className="text-label-sm text-light-primary underline dark:text-dark-primary"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      Abrir fonte
    </a>
  );
}
function message(error: unknown) {
  const e = normalizeCallableError(error);
  return mapReasonToPtBr(e.reason, e.message);
}
function QueryStatus({ query }: { query: UseQueryResult<unknown> }) {
  if (query.isError)
    return (
      <div role="alert" className="space-y-2">
        <p>{message(query.error)}</p>
        <button className={button} onClick={() => void query.refetch()}>
          Tentar novamente
        </button>
      </div>
    );
  if (query.isFetching && !query.data)
    return (
      <LoadingIndicator>Carregando notícias e alertas oficiais…</LoadingIndicator>
    );
  return null;
}

function PreferenceForm({
  saved,
  writable,
  busy,
  submit,
}: {
  saved: Preferences;
  writable: boolean;
  busy: boolean;
  submit: (values: Params) => void;
}) {
  const [official, setOfficial] = useState(saved.emailOfficial);
  const [news, setNews] = useState(saved.emailNews);
  const operation = useRef({ fingerprint: "", id: "" });
  function save(event: FormEvent) {
    event.preventDefault();
    const fingerprint = JSON.stringify([official, news, saved.revision]);
    if (operation.current.fingerprint !== fingerprint)
      operation.current = { fingerprint, id: generateOperationId() };
    submit({
      emailOfficial: official,
      emailNews: news,
      expectedRevision: saved.revision,
      operationId: operation.current.id,
    });
  }
  return (
    <form onSubmit={save}>
      <fieldset disabled={!writable || busy} className="space-y-3">
        <legend className="mb-2 font-semibold">Receber por e-mail</legend>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={official}
            onChange={(e) => setOfficial(e.target.checked)}
          />
          Publicações oficiais
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={news} onChange={(e) => setNews(e.target.checked)} />
          Notícias na imprensa
        </label>
        {writable && (
          <button
            className={button}
            disabled={official === saved.emailOfficial && news === saved.emailNews}
          >
            Salvar assinatura
          </button>
        )}
      </fieldset>
    </form>
  );
}

export default function OfficialNewsView() {
  const { navigationContext, user, refreshSessionContext } = useMandato();
  const client = useQueryClient();
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [filters, setFilters] = useState(initialFilters);
  const [draft, setDraft] = useState(filters);
  const [cursors, setCursors] = useState<string[]>([]);
  const [section, setSection] = useState("Publicações");
  const [resultsMode, setResultsMode] = useState<"stored" | "web">("stored");
  const [webPage, setWebPage] = useState(0);
  const scope = ["official-news", user?.uid, navigationContext?.tenantId];
  const can = (action: string) =>
    Boolean(navigationContext?.effectivePermissionIds.includes("politica.noticias." + action));
  const authorized =
    !blocked &&
    can("read") &&
    Boolean(navigationContext?.destinationIds.includes("political.officialNews"));
  async function request<K extends keyof Responses>(
    action: K,
    params: Params = {},
  ): Promise<Responses[K]> {
    try {
      return await callCallable("mandatoNews", { version: 1, action, ...params });
    } catch (error) {
      const e = normalizeCallableError(error);
      if (
        e.code === "permission-denied" ||
        e.code === "unauthenticated" ||
        e.reason === "POLICY_UNAVAILABLE"
      ) {
        setBlocked(true);
        void client.cancelQueries({ queryKey: scope });
        client.removeQueries({ queryKey: scope });
        void refreshSessionContext();
      }
      throw error;
    }
  }
  const { start, end, category, archive } = filters;
  const cursor = cursors.at(-1);
  const publication = section === "Publicações";
  const webMode = resultsMode === "web" && can("web.read");
  const page = useQuery({
    queryKey: [...scope, "publicationPage", filters, cursor ?? null],
    queryFn: () =>
      request("publicationPage", {
        start,
        end,
        archive,
        ...(category && { category }),
        ...(cursor && { cursor }),
      }),
    enabled: authorized && publication && !webMode,
    staleTime: 30_000,
  });
  const state = useQuery({
    queryKey: [...scope, "state"],
    queryFn: () => request("state"),
    enabled: authorized && publication,
    staleTime: 30_000,
  });
  const prefs = useQuery({
    queryKey: [...scope, "preferences"],
    queryFn: () => request("preferences"),
    enabled: authorized && section === "Assinatura",
    staleTime: 30_000,
  });
  const deliveries = useQuery({
    queryKey: [...scope, "deliveries"],
    queryFn: () => request("deliveries"),
    enabled: authorized && section === "Entregas",
    staleTime: 30_000,
  });
  const logs = useQuery({
    queryKey: [...scope, "searchLogs"],
    queryFn: () => request("searchLogs"),
    enabled: authorized && can("diagnostics.read") && section === "Diagnóstico",
    staleTime: 30_000,
  });
  const web = useQuery({
    queryKey: [...scope, "webNews", start, end],
    queryFn: () => request("webNews", { start, end }),
    enabled: false,
  });
  async function mutate(
    action: "savePreferences" | "runNow" | "backfillPeriod" | "read" | "readAll",
    params: Params = {},
  ) {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    try {
      if (action === "savePreferences") {
        const result = await request(action, params);
        client.setQueryData([...scope, "preferences"], result);
        setFeedback("Assinatura salva.");
      } else if (action === "runNow" || action === "backfillPeriod") {
        const result = await request(action, params);
        setFeedback(`Trabalhos enfileirados: ${result.queued}.`);
        await client.invalidateQueries({ queryKey: [...scope, "searchLogs"] });
      } else {
        await request(action, params);
        setFeedback("Leitura registrada.");
      }
    } catch (error) {
      if (action === "savePreferences" && normalizeCallableError(error).code === "aborted") {
        await prefs.refetch();
        setFeedback("A assinatura mudou. Confira as preferências antes de salvar novamente.");
      } else setFeedback(message(error));
    } finally {
      if (action === "read" || action === "readAll") void client.invalidateQueries({queryKey:["alerts"]});
      if (action !== "savePreferences")
        await Promise.all(
          ["state", "publicationPage"].map((key) =>
            client.invalidateQueries({ queryKey: [...scope, key] }),
          ),
        );
      setBusy(false);
    }
  }

  if (!authorized)
    return (
      <GlassPanel className={panel}>
        <p role="alert">Acesso às notícias indisponível.</p>
      </GlassPanel>
    );
  const sections = [
    "Publicações",
    "Assinatura",
    "Entregas",
    ...(can("diagnostics.read") ? ["Diagnóstico"] : []),
  ];
  const nextCursor = page.data?.nextCursor;
  const webRangeValid = (Date.parse(end) - Date.parse(start)) / 86_400_000 < 32;
  const webRows = web.data?.rows ?? [];
  const webPageCount = Math.max(1, Math.ceil(webRows.length / 10));
  return (
    <div className="space-y-gutter-lg">
      <PageHeader
        eyebrow="Atuação Política"
        title="Notícias e Falas"
        description="Acompanhe notícias e publicações oficiais do parlamentar e gerencie os avisos por e-mail."
      />
      <nav aria-label="Seções de Comunicação" className="flex flex-wrap gap-2">
        {sections.map((name) => (
          <button
            key={name}
            className={
              section === name
                ? button + " ring-2 ring-light-primary dark:ring-dark-primary"
                : button
            }
            aria-pressed={section === name}
            onClick={() => {
              setSection(name);
              setFeedback("");
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      <p role="status" className="empty:hidden">
        {feedback}
      </p>
      {publication && (
        <div className="grid items-start gap-gutter-md xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
          <div className="min-w-0 space-y-gutter-md">
            <GlassPanel className={panel}>
              <h2 className={heading}>Publicações</h2>
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  setCursors([]);
                  setFilters(draft);
                  setResultsMode("stored");
                  setWebPage(0);
                  setFeedback("");
                }}
              >
                <label>
                  De
                  <input
                    type="date"
                    className={field}
                    required
                    max={draft.end}
                    value={draft.start}
                    onChange={(e) => setDraft({ ...draft, start: e.target.value })}
                  />
                </label>
                <label>
                  Até
                  <input
                    type="date"
                    className={field}
                    required
                    min={draft.start}
                    max={calendar.format(new Date())}
                    value={draft.end}
                    onChange={(e) => setDraft({ ...draft, end: e.target.value })}
                  />
                </label>
                <label>
                  Categoria
                  <select
                    className={field}
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  >
                    <option value="">Todas</option>
                    <option value="official">Oficiais</option>
                    <option value="news">Imprensa</option>
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.archive}
                    onChange={(e) => setDraft({ ...draft, archive: e.target.checked })}
                  />
                  Anteriores ao início
                </label>
                <button className={button}>Aplicar filtros</button>
              </form>
              {can("web.read") && (
                <div role="group" aria-label="Origem das publicações" className="flex flex-wrap items-center gap-2 border-b border-light-outline-variant pb-4 dark:border-dark-outline-variant">
                  <button
                    type="button"
                    className={resultsMode === "stored" ? button + " ring-2 ring-light-primary dark:ring-dark-primary" : button}
                    aria-pressed={resultsMode === "stored"}
                    onClick={() => setResultsMode("stored")}
                  >
                    Publicações registradas
                  </button>
                  <button
                    type="button"
                    className={resultsMode === "web" ? button + " ring-2 ring-light-primary dark:ring-dark-primary" : button}
                    aria-pressed={resultsMode === "web"}
                    disabled={!webRangeValid || web.isFetching}
                    onClick={() => {
                      setResultsMode("web");
                      setWebPage(0);
                      void web.refetch();
                    }}
                  >
                    {web.isFetching ? "Pesquisando…" : "Pesquisar na web"}
                  </button>
                  {!webRangeValid && <p className={muted}>Selecione até 32 dias para pesquisar na web.</p>}
                </div>
              )}
              {!webMode ? <>
              <QueryStatus query={page} />
              {page.data?.events.length === 0 && (
                <p>Nenhuma publicação registrada neste recorte.</p>
              )}
              {page.data?.events.map((row) => (
                <article
                  key={row.id}
                  className="space-y-2 border-t border-light-outline-variant py-3 dark:border-dark-outline-variant"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={row.read ? "neutral" : "primary"}>
                      {row.read ? "Lida" : "Não lida"}
                    </Badge>
                    <span className={muted}>
                      {row.publisher || label(row.source)} · {date(row.publishedAt)}
                    </span>
                  </div>
                  <h3 className="font-headline text-title-md">{row.title}</h3>
                  <p>{row.summary}</p>
                  {row.evidence && <p className={muted}>{row.evidence}</p>}
                  <div className="flex flex-wrap items-center gap-3">
                    <SourceLink url={publicationSourceUrl(row)} />
                    {!row.read && can("mark_read") && (
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => void mutate("read", { id: row.id })}
                      >
                        Marcar como lida
                      </button>
                    )}
                  </div>
                </article>
              ))}
              <nav aria-label="Paginação das publicações" className="flex flex-wrap items-center justify-between gap-3 border-t border-light-outline-variant pt-4 dark:border-dark-outline-variant">
                <p className={`${muted} tabular-nums`} aria-live="polite">
                  Página {cursors.length + 1} · até 20 publicações por página
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={button}
                    disabled={cursors.length === 0 || page.isFetching}
                    onClick={() => setCursors((current) => current.slice(0, -1))}
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    className={button}
                    disabled={!nextCursor || page.isFetching || page.isError}
                    onClick={() => {
                      if (nextCursor) setCursors((current) => [...current, nextCursor]);
                    }}
                  >
                    Próxima página
                  </button>
                </div>
              </nav>
              </> : <>
                <p className={muted}>Títulos do RSS entre {date(start)} e {date(end)}. A pesquisa usa apenas o período; categoria e histórico não se aplicam. O conteúdo das notícias não é lido.</p>
                <QueryStatus query={web} />
                {web.data && (
                  <>
                    <p className={muted}>{web.data.scope} · {date(web.data.checkedAt)}</p>
                    {webRows.length === 0 && <p>Nenhum título retornado pela fonte.</p>}
                    {webRows.slice(webPage * 10, (webPage + 1) * 10).map((row, index) => (
                      <article key={`${row.url}-${index}`} className="space-y-2 border-t border-light-outline-variant py-3 dark:border-dark-outline-variant">
                        <h3 className="font-headline text-title-md">{row.title}</h3>
                        <p className={muted}>{row.publisher} · {date(row.publishedAt)}</p>
                        <SourceLink url={row.url} />
                      </article>
                    ))}
                    {webRows.length > 10 && (
                      <nav aria-label="Paginação da pesquisa web" className="flex flex-wrap items-center justify-between gap-3 border-t border-light-outline-variant pt-4 dark:border-dark-outline-variant">
                        <p className={`${muted} tabular-nums`} aria-live="polite">Página {webPage + 1} de {webPageCount} · até 10 títulos por página</p>
                        <div className="flex items-center gap-2">
                          <button type="button" className={button} disabled={webPage === 0 || web.isFetching} onClick={() => setWebPage((current) => current - 1)}>Anterior</button>
                          <button type="button" className={button} disabled={webPage + 1 >= webPageCount || web.isFetching} onClick={() => setWebPage((current) => current + 1)}>Próxima página</button>
                        </div>
                      </nav>
                    )}
                  </>
                )}
              </>}
            </GlassPanel>
          </div>
          <aside className="space-y-gutter-md">
            <GlassPanel className={panel}>
              <h2 className={heading}>Cobertura das fontes</h2>
              <QueryStatus query={state} />
              {state.data && (
                <>
                  <p className="tabular-nums">{state.data.unread} publicações não lidas no total</p>
                  {can("mark_read") && state.data.unread > 0 && (
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() => void mutate("readAll")}
                    >
                      Marcar todas as publicações como lidas
                    </button>
                  )}
                  {["camara", "senado", "stf", "news"].map((id) => {
                    const source = state.data.sources.find((item) => item.source === id);
                    return (
                      <div key={id}>
                        <h3 className="font-semibold">{label(id)}</h3>
                        <p>{source ? label(source.status) : "Sem cobertura informada"}</p>
                        {source && (
                          <p className={muted}>
                            {source.baselineComplete
                              ? "Base inicial formada"
                              : "Base inicial incompleta"}
                            {source.lastSuccessAt &&
                              " · Último sucesso em " + date(source.lastSuccessAt)}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </GlassPanel>
            {can("collect") && (
              <GlassPanel className={panel}>
                <h2 className={heading}>Coleta de publicações</h2>
                <p className={muted}>
                  Período selecionado de {date(start)} a {date(end)}.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button className={button} disabled={busy} onClick={() => void mutate("runNow")}>
                    Coletar hoje
                  </button>
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() => void mutate("backfillPeriod", { start, end })}
                  >
                    Coletar período
                  </button>
                </div>
              </GlassPanel>
            )}
          </aside>
        </div>
      )}
      {section === "Assinatura" && (
        <GlassPanel className={panel}>
          <h2 className={heading}>Minha assinatura</h2>
          <QueryStatus query={prefs} />
          {prefs.data && !prefs.isError && (
            <PreferenceForm
              key={prefs.data.preferences.revision}
              saved={prefs.data.preferences}
              writable={can("preferences.write")}
              busy={busy}
              submit={(values) => void mutate("savePreferences", values)}
            />
          )}
        </GlassPanel>
      )}
      {section === "Entregas" && (
        <GlassPanel className={panel}>
          <h2 className={heading}>Minhas entregas recentes</h2>
          <QueryStatus query={deliveries} />
          {deliveries.data && (
            <>
              <p className={muted}>Até 30 registros recentes de e-mail e WhatsApp.</p>
              {Object.entries(deliveries.data.channels).map(([channel, status]) => (
                <p key={channel}>
                  {label(channel)} ·{" "}
                  {status === "available" ? "Histórico disponível" : "Histórico indisponível"}
                </p>
              ))}
              {!deliveries.data.items.length &&
                Object.values(deliveries.data.channels).includes("available") && (
                  <p>Nenhum registro recente nos canais consultados.</p>
                )}
              {deliveries.data.items.map((item) => (
                <article key={item.channel + item.id}>
                  <strong>{label(item.channel)}</strong> ·{" "}
                  {item.deliveryConfirmed ? "Entrega confirmada" : label(item.outcome)}
                  <p className={muted}>{date(item.createdAt)}</p>
                </article>
              ))}
            </>
          )}
        </GlassPanel>
      )}
      {section === "Diagnóstico" && can("diagnostics.read") && (
        <GlassPanel className={panel}>
          <h2 className={heading}>Coletas recentes</h2>
          <QueryStatus query={logs} />
          {logs.data?.logs.length === 0 && <p>Nenhuma coleta recente registrada.</p>}
          {logs.data?.logs.map((log, i) => (
            <article key={i}>
              <strong>{label(log.source)}</strong> · {label(log.status)}
              <p className={muted}>
                {date(log.createdAt)} · Tentativas: {log.attempts}
              </p>
            </article>
          ))}
        </GlassPanel>
      )}
    </div>
  );
}
