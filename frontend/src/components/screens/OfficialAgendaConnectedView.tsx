"use client";
import {
  SpatialAlert,
  SpatialBadge,
  SpatialButton,
  SpatialEmptyState,
  SpatialField,
  SpatialInput,
  SpatialKanbanCard,
  SpatialPanel,
  SpatialSegmented,
  SpatialTextarea,
} from "@/design-system";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { SpatialPagination } from "@/components/ui/SpatialPagination";
import {
  BackendCallableError,
  generateOperationId,
} from "@/lib/backend/callables";
import {
  getOfficialCommitment,
  getPublicAgenda,
  listOfficialAgenda,
  saveOfficialCommitment,
  type AgendaFields,
  type AgendaItem,
  type AgendaOperation,
  type PublicSource,
} from "@/lib/backend/official-agenda";
import {
  displayDate,
  operationButton as button,
  operationError,
  operationMuted as muted,
  operationPrimary as primary,
  OperationFeedback,
} from "./PoliticalOperationsPrimitives";

const sources: Record<PublicSource, string> = {
  camara: "Câmara dos Deputados",
  senado: "Senado Federal",
  stf: "Supremo Tribunal Federal",
};
const day = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
const addDays = (value: string, n: number) =>
  new Date(Date.parse(value + "T12:00:00.000Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
function range(selected: string, period: string) {
  if (period === "week") {
    const weekday = new Date(selected + "T12:00:00Z").getUTCDay(),
      start = addDays(selected, -((weekday + 6) % 7));
    return { start, end: addDays(start, 6) };
  }
  if (period === "month") {
    const start = selected.slice(0, 7) + "-01",
      date = new Date(start + "T12:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + 1);
    return { start, end: addDays(date.toISOString().slice(0, 10), -1) };
  }
  return { start: selected, end: selected };
}
function wall(iso: string | null) {
  if (!iso) return "";
  const p = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
  return p.replace(" ", "T");
}
function instant(value: string) {
  let candidate = Date.parse(value + ":00.000Z");
  if (!Number.isFinite(candidate)) throw Error("Horário inválido.");
  const intended = candidate;
  for (let i = 0; i < 4; i++) {
    const observed = Date.parse(
      wall(new Date(candidate).toISOString()) + ":00.000Z",
    );
    const delta = intended - observed;
    if (!delta) return new Date(candidate).toISOString();
    candidate += delta;
  }
  throw Error("Horário local inválido.");
}
const empty = (selected: string): AgendaFields => ({
  title: "",
  address: "",
  startsAt: instant(selected + "T09:00"),
  endsAt: null,
  allDay: false,
  calendarType: "ulissis",
  status: "scheduled",
  churchCommunityId: null,
  churchType: null,
  churchName: null,
  churchAddress: null,
  churchRegion: null,
  notes: null,
  needsFilmmaker: false,
  needsCoverageTeam: false,
});

export function OfficialAgendaConnectedView() {
  const { hasPermission } = useMandato();
  if (!hasPermission("politica.agenda.read"))
    return (
      <SpatialPanel className="p-gutter-lg" role="region" aria-labelledby="agenda-access-title">
        <h1 className="font-headline text-headline-md">
          <span id="agenda-access-title">Sem acesso à Agenda Oficial</span>
        </h1>
        <p className={muted}>
          Seu perfil não tem autorização para consultar compromissos oficiais.
        </p>
      </SpatialPanel>
    );
  return <OfficialAgendaContent />;
}
function OfficialAgendaContent() {
  const { hasPermission, markSessionRevoked } = useMandato(),
    canWrite = hasPermission("politica.agenda.write"),
    client = useQueryClient();
  const today = day(new Date());
  const [selected, setSelected] = useState(today),
    [period, setPeriod] = useState("day"),
    [cursors, setCursors] = useState<(string | null)[]>([null]);
  const window = range(selected, period),
    cursor = cursors.at(-1)!;
  const list = useQuery({
    queryKey: ["official-agenda", window.start, window.end, cursor],
    queryFn: () => listOfficialAgenda(window.start, window.end, cursor),
    staleTime: 30_000,
  });
  const sourceIds = Object.keys(sources) as PublicSource[],
    days = period === "day" ? 1 : 7;
  const publicPages = useQueries({
    queries: sourceIds.map((source) => ({
      queryKey: ["official-public-agenda", source, selected, days],
      queryFn: () => getPublicAgenda(source, selected, days),
      staleTime: 60_000,
    })),
  });
  const [editing, setEditing] = useState<AgendaItem | null>(null),
    [draft, setDraft] = useState<AgendaFields | null>(null),
    [starts, setStarts] = useState(""),
    [ends, setEnds] = useState(""),
    [busy, setBusy] = useState(false),
    [loadingDetail, setLoadingDetail] = useState(false),
    [error, setError] = useState(""),
    [feedback, setFeedback] = useState(""),
    [conflict, setConflict] = useState(false),
    [pending, setPending] = useState<AgendaOperation | null>(null);
  const working = useRef(false),
    detailRequest = useRef(0);
  useEffect(() => {
    for (const error of [list.error, ...publicPages.map((q) => q.error)])
      if (
        error instanceof BackendCallableError &&
        ["permission-denied", "unauthenticated"].includes(error.code)
      )
        markSessionRevoked();
  }, [list.error, publicPages, markSessionRevoked]);
  function selectDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    setSelected(value);
    setCursors([null]);
  }
  async function edit(id: string) {
    if (busy || pending) return;
    const request = ++detailRequest.current;
    setLoadingDetail(true);
    setError("");
    try {
      const item = await getOfficialCommitment(id);
      if (request !== detailRequest.current) return;
      setEditing(item);
      setDraft(item);
      setStarts(wall(item.startsAt));
      setEnds(wall(item.endsAt));
      setConflict(false);
      setFeedback("");
    } catch (err) {
      if (request === detailRequest.current) setError(operationError(err));
    } finally {
      if (request === detailRequest.current) setLoadingDetail(false);
    }
  }
  function newDraft() {
    if (pending || busy) return;
    ++detailRequest.current;
    setLoadingDetail(false);
    setEditing(null);
    setDraft(empty(selected));
    setStarts(selected + "T09:00");
    setEnds("");
    setConflict(false);
    setError("");
    setFeedback("");
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || working.current || conflict) return;
    let fields: AgendaFields;
    try {
      fields = {
        ...draft,
        title: draft.title.trim(),
        address: draft.address.trim(),
        startsAt: instant(starts),
        endsAt: ends ? instant(ends) : null,
      };
      if (
        !fields.title ||
        !fields.address ||
        (fields.endsAt && fields.endsAt <= fields.startsAt)
      ) {
        setError(
          "Informe título, local e um horário final posterior ao início.",
        );
        return;
      }
    } catch {
      setError("Confira a data e o horário em America/Sao_Paulo.");
      return;
    }
    const command = pending ?? {
      operationId: generateOperationId(),
      ...(editing ? { id: editing.id } : {}),
      expectedRevision: editing?.revision ?? null,
      fields,
    };
    working.current = true;
    setBusy(true);
    setError("");
    setPending(command);
    try {
      const id = await saveOfficialCommitment(command);
      setPending(null);
      setEditing({ ...command.fields, id, revision: "" });
      setFeedback("Compromisso salvo. Carregando a revisão confirmada…");
      await client.invalidateQueries({ queryKey: ["official-agenda"] });
      const saved = await getOfficialCommitment(id);
      setEditing(saved);
      setDraft(saved);
      setStarts(wall(saved.startsAt));
      setEnds(wall(saved.endsAt));
    } catch (err) {
      setError(operationError(err));
      if (!(err instanceof BackendCallableError && err.isUncertain)) {
        setPending(null);
        if (err instanceof BackendCallableError && err.code === "aborted")
          setConflict(true);
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function rebase() {
    if (!editing || busy) return;
    setBusy(true);
    setError("");
    try {
      const latest = await getOfficialCommitment(editing.id);
      setEditing(latest);
      setConflict(false);
      setFeedback(
        "Revisão atualizada. Seu rascunho foi mantido; confira as alterações antes de salvar.",
      );
    } catch (err) {
      setError(operationError(err));
    } finally {
      setBusy(false);
    }
  }
  const rowCount = list.isError ? 0 : (list.data?.items.length ?? 0);
  return (
    <div className="flex flex-col gap-gutter-md min-w-0">
      <SpatialPanel className="p-gutter-md flex flex-col gap-4" aria-labelledby="official-agenda-title">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h1 id="official-agenda-title" className="font-headline text-title-md sm:text-headline-lg">
              Agenda Oficial & Fontes Públicas
            </h1>
            <p className={"text-body-sm tabular-nums " + muted}>
              Exibindo período: {window.start.split("-").reverse().join("/")} a{" "}
              {window.end.split("-").reverse().join("/")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SpatialSegmented
              label="Período da agenda"
              value={period}
              options={[
                { value: "day", label: "Hoje" },
                { value: "week", label: "Esta Semana" },
                { value: "month", label: "Mês" },
              ]}
              onChange={(value) => {
                setPeriod(value);
                setCursors([null]);
              }}
            />
            {canWrite && (
              <SpatialButton variant="primary"
                className={primary}
                disabled={busy || !!pending}
                onClick={newDraft}
              >
                Novo compromisso
              </SpatialButton>
            )}
          </div>
        </div>
        <div className="flex flex-wrap justify-between items-center gap-2">
          <label className="order-last text-label-sm">
            <span className="sr-only">Dia selecionado</span>
            <SpatialInput
              type="date"
              className="text-label-sm"
              value={selected}
              onChange={(e) => selectDate(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 7 }, (_, i) => addDays(selected, i - 3)).map(
              (d) => (
                <SpatialButton variant={selected === d ? "primary" : "outline"}
                  key={d}
                  className={
                    "rounded px-2.5 py-1 text-label-sm font-semibold " +
                    (selected === d
                      ? "bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary"
                      : "bg-light-surface-variant dark:bg-dark-surface-variant")
                  }
                  aria-pressed={selected === d}
                  onClick={() => {
                    selectDate(d);
                    setPeriod("day");
                  }}
                >
                  {d.slice(8)}/{d.slice(5, 7)}
                </SpatialButton>
              ),
            )}
          </div>
          {selected !== today && (
            <SpatialButton variant="outline"
              className={button}
              onClick={() => {
                selectDate(today);
                setPeriod("day");
              }}
            >
              Retornar para Hoje
            </SpatialButton>
          )}
        </div>
      </SpatialPanel>
      <section
        className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md"
        aria-labelledby="public-sources-title"
      >
        <h2 id="public-sources-title" className="sr-only">Fontes públicas</h2>
        {sourceIds.map((source, index) => {
          const q = publicPages[index],
            data = q.isError ? undefined : q.data;
          return (
            <SpatialPanel key={source} className="px-gutter-md py-2 self-start">
              <details open={q.isError || Boolean(data?.warnings.length)}>
                <summary className="flex min-h-7 items-center justify-between gap-2 cursor-pointer">
                  <span className="font-headline text-label-lg">
                    {sources[source]}
                  </span>
                  <SpatialBadge
                    tone={
                      q.isError
                        ? "neutral"
                        : data?.coverage === "complete"
                          ? "secondary"
                          : "primary"
                    }
                  >
                    {q.isPending
                      ? "Carregando"
                      : q.isError
                        ? "Indisponível"
                        : data?.coverage === "partial"
                          ? "Cobertura parcial"
                          : "Cobertura completa"}
                  </SpatialBadge>
                </summary>
                <div className="pt-2 flex flex-col gap-2">
                  <p className={"text-body-sm " + muted}>
                    Origem: {sources[source]} ·{" "}
                    {days === 1
                      ? "Dia selecionado"
                      : "7 dias a partir do dia selecionado"}
                  </p>
                  {data && (
                    <>
                      <p className={"text-label-sm tabular-nums " + muted}>
                        Consultado em {displayDate(data.checkedAt)}
                      </p>
                      {data.warnings.map((warning, i) => (
                        <p key={i} className={"text-body-sm " + muted}>
                          {warning}
                        </p>
                      ))}
                    </>
                  )}
                  {q.isPending && <LoadingIndicator compact>Consultando {sources[source]}…</LoadingIndicator>}
                  {q.isError && (
                    <>
                      <OperationFeedback
                        message="A fonte não respondeu. A cobertura está indisponível."
                        error
                      />
                      <SpatialButton variant="outline"
                        className={button}
                        onClick={() => void q.refetch()}
                      >
                        Tentar novamente · {source}
                      </SpatialButton>
                    </>
                  )}
                </div>
              </details>
            </SpatialPanel>
          );
        })}
      </section>
      {period === "month" && (
        <p className={"text-body-sm " + muted}>
          O mês se aplica aos compromissos do gabinete. Cada fonte pública cobre
          os próximos 7 dias a partir do dia selecionado.
        </p>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md items-start">
        <SpatialPanel className="xl:col-span-7 p-gutter-md flex flex-col gap-3" aria-labelledby="agenda-items-title">
          <div className="flex justify-between gap-3">
            <h2 id="agenda-items-title" className="font-headline text-title-md">
              Compromissos & Programação Oficial
            </h2>
            <span className={"text-label-sm " + muted}>
              {rowCount} compromissos nesta página
            </span>
          </div>
          <h3 className="font-headline text-title-md">
            Compromissos do gabinete
          </h3>
          {list.isPending ? (
            <LoadingIndicator compact>Carregando compromissos…</LoadingIndicator>
          ) : list.isError ? (
            <>
              <OperationFeedback error message={operationError(list.error)} />
              <SpatialButton variant="outline" className={button} onClick={() => void list.refetch()}>
                Recarregar agenda
              </SpatialButton>
            </>
          ) : (
            <>
              {list.data.coverage === "partial" && (
                <p className={"text-body-sm " + muted}>
                  Cobertura parcial: registros antigos sem indexação de datas
                  podem estar ausentes.
                </p>
              )}
              {!list.data.items.length && (
                <SpatialEmptyState
                  title="Nenhum compromisso neste período"
                  description="Não há compromissos do gabinete no recorte selecionado."
                />
              )}
              {list.data.items.map((item) => (
                <SpatialKanbanCard
                  key={item.id}
                  reference={item.id}
                  title={item.title}
                  status={
                    <>
                      <SpatialBadge tone="primary">Gabinete</SpatialBadge>
                      <span>{item.status === "scheduled" ? "Agendado" : item.status === "completed" ? "Concluído" : "Cancelado"}</span>
                    </>
                  }
                  note={<div className="flex flex-col gap-1">
                    <span className="tabular-nums">{displayDate(item.startsAt)}{item.endsAt ? " até " + displayDate(item.endsAt) : ""}</span>
                    <span>{item.address}</span>
                  </div>}
                  actions={
                    <SpatialButton variant="outline"
                      className={button + " self-start"}
                      disabled={busy || !!pending || loadingDetail}
                      onClick={() => void edit(item.id)}
                    >
                      {canWrite ? "Editar compromisso" : "Ver compromisso"}
                    </SpatialButton>
                  }
                >
                </SpatialKanbanCard>
              ))}
              <SpatialPagination
                label="Páginas de compromissos"
                page={cursors.length}
                summary={`${rowCount} compromissos nesta página`}
                previousDisabled={cursors.length === 1}
                nextDisabled={!list.data.nextCursor}
                onPageChange={(page) => setCursors((current) => page < current.length ? current.slice(0, -1) : [...current, list.data.nextCursor!])}
              />
            </>
          )}
          {sourceIds.map((source, index) => {
            const q = publicPages[index];
            return (
              <section
                key={source}
                className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant"
              >
                <h3 className="font-headline text-title-md">
                  {sources[source]}
                </h3>
                {!q.isPending && !q.isError && !q.data?.rows.length && (
                  <p className={"text-body-sm " + muted}>
                    Nenhum item retornado pela fonte nesta janela.
                  </p>
                )}
                {!q.isError &&
                  q.data?.rows.map((row, i) => (
                    <article
                      key={row.id ?? i}
                      className="p-3 rounded atomic-border flex flex-col gap-1"
                    >
                      <h4 className="font-headline text-title-md">
                        {row.title ?? "Título indisponível"}
                      </h4>
                      <p className={"text-body-sm " + muted}>
                        {displayDate(row.start)} ·{" "}
                        {row.place ?? "Local indisponível"}
                      </p>
                      <p className={"text-label-sm " + muted}>
                        Origem: {row.source ?? sources[source]}
                      </p>
                      {row.url && (
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-body-sm underline text-light-primary dark:text-dark-primary"
                        >
                          Abrir fonte oficial
                        </a>
                      )}
                    </article>
                  ))}
              </section>
            );
          })}
        </SpatialPanel>
        <SpatialPanel className="xl:col-span-5 p-gutter-md flex flex-col gap-3" aria-labelledby="commitment-editor-title">
          <h2 id="commitment-editor-title" className="font-headline text-title-md">
            {draft
              ? editing
                ? canWrite
                  ? "Editar compromisso"
                  : "Detalhe do compromisso"
                : "Novo compromisso"
              : "Compromisso do gabinete"}
          </h2>
          {loadingDetail ? (
            <LoadingIndicator compact>Carregando detalhe…</LoadingIndicator>
          ) : draft ? (
            <form className="flex flex-col gap-3" onSubmit={save}>
              {conflict && (
                <SpatialAlert
                  tone="error"
                  title="Conflito de revisão"
                  action={<SpatialButton variant="outline" type="button" className={button} disabled={busy} onClick={() => void rebase()}>Recarregar revisão (mantendo rascunho)</SpatialButton>}
                >Conflito de revisão detectado. Seu rascunho foi conservado. Confira as alterações antes de salvar.</SpatialAlert>
              )}
              <fieldset
                disabled={!canWrite || busy || !!pending}
                className="flex flex-col gap-3"
              >
                <SpatialField label="Título">
                  {({ id }) => <SpatialInput id={id} required maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}
                </SpatialField>
                <SpatialField label="Local">
                  {({ id }) => <SpatialInput id={id} required maxLength={500} value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />}
                </SpatialField>
                <SpatialField label="Início">
                  {({ id }) => <SpatialInput id={id} required type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} />}
                </SpatialField>
                <SpatialField label="Fim">
                  {({ id }) => <SpatialInput id={id} type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />}
                </SpatialField>
                <p className={"text-body-sm " + muted}>
                  Horários em America/Sao_Paulo.
                </p>
                <SpatialField label="Notas">
                  {({ id }) => <SpatialTextarea id={id} maxLength={2000} rows={3} value={draft.notes ?? ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value.trim() ? e.target.value : null })} />}
                </SpatialField>
              </fieldset>
              {canWrite && editing?.revision === "" && (
                <SpatialButton variant="outline"
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() => void rebase()}
                >
                  Carregar revisão confirmada
                </SpatialButton>
              )}
              {canWrite && (
                <SpatialButton variant="primary"
                  type="submit"
                  className={primary}
                  disabled={busy || conflict || editing?.revision === ""}
                >
                  {busy
                    ? "Aguardando confirmação…"
                    : pending
                      ? "Repetir mesma operação"
                      : "Salvar compromisso"}
                </SpatialButton>
              )}
            </form>
          ) : (
            <p className={"text-body-sm " + muted}>
              Selecione um compromisso para ver os detalhes
              {canWrite ? " ou crie um novo" : ""}.
            </p>
          )}
          <OperationFeedback error message={error} />
          <OperationFeedback message={feedback} />
        </SpatialPanel>
      </div>
    </div>
  );
}
