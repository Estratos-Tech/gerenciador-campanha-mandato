"use client";
import { SpatialButton } from "@/design-system";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel } from "@/components/ui/SpatialPrimitives";
import {
  BackendCallableError,
  generateOperationId,
} from "@/lib/backend/callables";
import {
  attendanceHistoryQuery,
  attendanceLabels,
  receptionLeaders,
  receptionQueueQuery,
  saveReception,
  type Attendance,
  type AttendanceState,
  type ReceptionOperation,
} from "@/lib/backend/political-reception";
import {
  displayDate,
  operationButton as button,
  operationControl as control,
  operationError,
  operationMuted as muted,
  operationPrimary as primary,
  OperationFeedback,
  OperationsDialog,
} from "./PoliticalOperationsPrimitives";

export function ReceptionView({ compact = false }: { compact?: boolean }) {
  const { hasPermission } = useMandato();
  if (!hasPermission("politica.recepcao.read"))
    return (
      <GlassPanel className="p-gutter-lg">
        <h1 className="font-headline text-headline-md">
          Acesso restrito ao Modo Recepção
        </h1>
        <p className={muted}>
          Seu usuário não possui permissão para consultar a fila.
        </p>
      </GlassPanel>
    );
  return <ReceptionContent compact={compact} />;
}
function ReceptionContent({ compact }: { compact: boolean }) {
  const { hasPermission, markSessionRevoked } = useMandato(),
    client = useQueryClient();
  const create = hasPermission("politica.atendimentos.create"),
    manage = hasPermission("politica.recepcao.manage"),
    historyAccess = hasPermission("politica.recepcao.history.read");
  const [cursors, setCursors] = useState<(string | null)[]>([null]),
    [leaderCursors, setLeaderCursors] = useState<(string | null)[]>([null]),
    [selected, setSelected] = useState(""),
    [kind, setKind] = useState<Attendance["kind"]>("visit"),
    [filter, setFilter] = useState<AttendanceState | "all">("all");
  const queue = useQuery(receptionQueueQuery(cursors.at(-1)!));
  const leaders = useQuery({
    queryKey: ["reception-leaders", leaderCursors.at(-1)],
    queryFn: () => receptionLeaders(leaderCursors.at(-1)!),
    staleTime: 30_000,
    enabled: create,
  });
  const [dialog, setDialog] = useState<Attendance | null>(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [feedback, setFeedback] = useState(""),
    [pending, setPending] = useState<ReceptionOperation | null>(null);
  const working = useRef(false);
  useEffect(() => {
    for (const error of [queue.error, leaders.error])
      if (
        error instanceof BackendCallableError &&
        ["permission-denied", "unauthenticated"].includes(error.code)
      )
        markSessionRevoked();
  }, [queue.error, leaders.error, markSessionRevoked]);
  async function run(operation: ReceptionOperation) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    setFeedback("");
    const command = pending ?? operation;
    setPending(command);
    try {
      await saveReception(command);
      setPending(null);
      setDialog(null);
      setReason("");
      setFeedback(
        command.action === "createAttendance"
          ? "Atendimento registrado na fila."
          : "Estado do atendimento atualizado.",
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: ["reception-queue"] }),
        client.invalidateQueries({
          queryKey: ["reception-history", command.leaderId],
        }),
      ]);
    } catch (err) {
      setError(operationError(err));
      if (!(err instanceof BackendCallableError && err.isUncertain)) {
        setPending(null);
        if (err instanceof BackendCallableError && err.code === "aborted")
          await client.invalidateQueries({ queryKey: ["reception-queue"] });
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  function register(e: FormEvent) {
    e.preventDefault();
    if (selected)
      void run({
        action: "createAttendance",
        leaderId: selected,
        kind,
        operationId: generateOperationId(),
      });
  }
  function transition(
    item: Attendance,
    state: AttendanceState,
    withdrawal?: string,
  ) {
    void run({
      action: "transitionAttendance",
      leaderId: item.leaderId,
      attendanceId: item.id,
      expectedRevision: item.revision,
      state,
      operationId: generateOperationId(),
      ...(withdrawal ? { reason: withdrawal } : {}),
    });
  }
  const rows = queue.isError
    ? []
    : (queue.data?.items ?? []).filter(
        (i) => filter === "all" || i.state === filter,
      );
  return (
    <div className={compact ? "w-full min-w-0 flex flex-col gap-gutter-md" : "w-full max-w-6xl mx-auto flex flex-col gap-gutter-lg"}>
      <div className={compact ? "flex flex-col gap-gutter-md" : "grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start"}>
        <div className={compact ? "flex flex-col gap-gutter-md" : "lg:col-span-5 flex flex-col gap-gutter-md"}>
          <GlassPanel className="p-gutter-md">
            <form className="flex flex-col gap-3" onSubmit={register}>
              <h1 className="font-headline text-title-md">
                Registrar Liderança na Fila
              </h1>
              {create ? (
                <>
                  <label className="flex flex-col gap-1 text-label-sm">
                    Nome da liderança
                    <select
                      required
                      className={control}
                      disabled={
                        leaders.isPending ||
                        leaders.isError ||
                        busy ||
                        !!pending
                      }
                      value={selected}
                      onChange={(e) => setSelected(e.target.value)}
                    >
                      <option value="">Selecione uma liderança</option>
                      {!leaders.isError &&
                        leaders.data?.items.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  {leaders.isPending && (
                    <p role="status">Carregando lideranças…</p>
                  )}
                  {leaders.isError && (
                    <>
                      <OperationFeedback
                        message={operationError(leaders.error)}
                        error
                      />
                      <SpatialButton variant="outline"
                        type="button"
                        className={button}
                        onClick={() => void leaders.refetch()}
                      >
                        Recarregar lideranças
                      </SpatialButton>
                    </>
                  )}
                  <div className="flex justify-between gap-2">
                    <SpatialButton variant="outline"
                      type="button"
                      className={button}
                      disabled={leaderCursors.length === 1 || busy || !!pending}
                      onClick={() => {
                        setSelected("");
                        setLeaderCursors((c) => c.slice(0, -1));
                      }}
                    >
                      Lideranças anteriores
                    </SpatialButton>
                    <SpatialButton variant="outline"
                      type="button"
                      className={button}
                      disabled={!leaders.data?.nextAfterId || busy || !!pending}
                      onClick={() => {
                        setSelected("");
                        setLeaderCursors((c) => [
                          ...c,
                          leaders.data!.nextAfterId,
                        ]);
                      }}
                    >
                      Mais lideranças
                    </SpatialButton>
                  </div>
                  <label className="flex flex-col gap-1 text-label-sm">
                    Tipo de atendimento
                    <select
                      className={control}
                      value={kind}
                      disabled={busy || !!pending}
                      onChange={(e) =>
                        setKind(e.target.value as Attendance["kind"])
                      }
                    >
                      <option value="meeting">Reunião</option>
                      <option value="visit">Visita</option>
                      <option value="delivery">Entrega</option>
                    </select>
                  </label>
                  <SpatialButton variant="primary"
                    className={primary}
                    disabled={!selected || busy || !!pending}
                  >
                    {busy ? "Aguardando confirmação…" : "Registrar atendimento"}
                  </SpatialButton>
                </>
              ) : (
                <p className={"text-body-sm " + muted}>
                  Seu perfil permite consultar a fila. O registro exige
                  permissão para criar atendimentos.
                </p>
              )}
              <OperationFeedback message={feedback} />
              <OperationFeedback message={error} error />
              {pending && !busy && (
                <SpatialButton variant="primary"
                  type="button"
                  className={primary}
                  onClick={() => void run(pending)}
                >
                  Repetir mesma operação
                </SpatialButton>
              )}
            </form>
          </GlassPanel>
        </div>
        <GlassPanel className={compact ? "p-gutter-md flex flex-col gap-3" : "lg:col-span-7 p-gutter-md flex flex-col gap-3"}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 border-light-outline-variant dark:border-dark-outline-variant">
            <div>
              <h2 className="font-headline text-title-md">
                Fila de atendimento
              </h2>
              <p className={"text-label-sm tabular-nums " + muted}>
                {rows.length} itens exibidos nesta página
              </p>
            </div>
            <div
              className="flex flex-wrap gap-1.5"
              aria-label="Filtrar estado nesta página"
            >
              {(
                ["all", "waiting", "called", "completed", "withdrawn"] as const
              ).map((state) => (
                <SpatialButton variant="primary"
                  key={state}
                  type="button"
                  aria-pressed={filter === state}
                  className={
                    "px-2.5 py-1 rounded-full text-label-sm focus-visible:outline-2 focus-visible:outline-offset-2 " +
                    (filter === state
                      ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container"
                      : "bg-light-surface-variant dark:bg-dark-surface-variant")
                  }
                  onClick={() => setFilter(state)}
                >
                  {state === "all" ? "Todos" : attendanceLabels[state]}
                </SpatialButton>
              ))}
            </div>
          </div>
          {queue.isPending ? (
            <p role="status">Carregando fila…</p>
          ) : queue.isError ? (
            <>
              <OperationFeedback message={operationError(queue.error)} error />
              <SpatialButton variant="outline"
                type="button"
                className={button}
                onClick={() => void queue.refetch()}
              >
                Tentar novamente
              </SpatialButton>
            </>
          ) : (
            <>
              {!rows.length && (
                <p className={"py-6 text-body-sm " + muted}>
                  Nenhum atendimento nesta página para este filtro.
                </p>
              )}
              {rows.map((item) => (
                <article
                  key={item.id}
                  className="p-3 rounded-md bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 atomic-border flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-label-lg font-semibold break-words">
                        {item.name}
                      </h3>
                      <Badge
                        tone={
                          item.state === "withdrawn"
                            ? "error"
                            : item.state === "completed"
                              ? "secondary"
                              : item.state === "called"
                                ? "tertiary"
                                : "primary"
                        }
                      >
                        {attendanceLabels[item.state]}
                      </Badge>
                    </div>
                    <p className={"text-label-sm tabular-nums " + muted}>
                      Registrado em {displayDate(item.createdAt)}
                    </p>
                    {item.updatedAt && <p className={"text-label-sm tabular-nums " + muted}>Última movimentação em {displayDate(item.updatedAt)}</p>}
                    <p className={"text-body-sm " + muted}>
                      Tipo:{" "}
                      {item.kind === "meeting"
                        ? "Reunião"
                        : item.kind === "visit"
                          ? "Visita"
                          : "Entrega"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {historyAccess && (
                      <SpatialButton variant="ghost"
                        type="button"
                        className="px-2 py-1.5 rounded text-label-sm underline focus-visible:outline-2 disabled:opacity-50"
                        disabled={busy || !!pending}
                        onClick={() => setSelected(item.leaderId)}
                      >
                        Ver histórico
                      </SpatialButton>
                    )}
                    {manage && (
                      <>
                        {item.state === "waiting" && (
                          <SpatialButton variant="primary"
                            type="button"
                            className="px-2.5 py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-sm focus-visible:outline-2 disabled:opacity-50"
                            disabled={busy || !!pending}
                            onClick={() => transition(item, "called")}
                          >
                            Marcar como chamado
                          </SpatialButton>
                        )}
                        {item.state === "called" && (
                          <SpatialButton variant="outline"
                            type="button"
                            className="px-2.5 py-1.5 rounded bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary text-label-sm focus-visible:outline-2 disabled:opacity-50"
                            disabled={busy || !!pending}
                            onClick={() => transition(item, "completed")}
                          >
                            Marcar como concluído
                          </SpatialButton>
                        )}
                        {["waiting", "called"].includes(item.state) && (
                          <SpatialButton variant="destructive"
                            type="button"
                            className="px-2.5 py-1.5 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-label-sm focus-visible:outline-2 disabled:opacity-50"
                            disabled={busy || !!pending}
                            onClick={() => {
                              setDialog(item);
                              setReason("");
                              setError("");
                            }}
                          >
                            Marcar como retirado
                          </SpatialButton>
                        )}
                        {item.state === "withdrawn" && (
                          <SpatialButton variant="outline"
                            type="button"
                            className="px-2.5 py-1.5 rounded bg-light-surface dark:bg-dark-surface atomic-border text-label-sm focus-visible:outline-2 disabled:opacity-50"
                            disabled={busy || !!pending}
                            onClick={() => transition(item, "waiting")}
                          >
                            Recolocar na fila
                          </SpatialButton>
                        )}
                      </>
                    )}
                  </div>
                </article>
              ))}
              <div className="flex justify-between items-center gap-2">
                <SpatialButton variant="outline"
                  className={button}
                  disabled={cursors.length === 1 || busy || !!pending}
                  onClick={() => setCursors((c) => c.slice(0, -1))}
                >
                  Anterior
                </SpatialButton>
                <span className="text-label-sm">Página {cursors.length}</span>
                <SpatialButton variant="outline"
                  type="button"
                  className={button}
                  disabled={queue.isFetching}
                  onClick={() => void queue.refetch()}
                >
                  Atualizar fila
                </SpatialButton>
                <SpatialButton variant="outline"
                  className={button}
                  disabled={!queue.data.nextAfterId || busy || !!pending}
                  onClick={() =>
                    setCursors((c) => [...c, queue.data.nextAfterId])
                  }
                >
                  Próxima
                </SpatialButton>
              </div>
            </>
          )}
        </GlassPanel>
      </div>
      {historyAccess && selected ? (
        <ReceptionHistoryPanel key={selected} leaderId={selected} />
      ) : (
        <GlassPanel className="p-gutter-md">
          <h2 className="font-headline text-title-md">Histórico de movimentações</h2>
          <p className={"text-body-sm mt-2 " + muted}>
            {historyAccess ? "Selecione uma liderança no registro ou na fila para consultar seu histórico." : "Seu perfil não tem autorização para ler justificativas de retirada."}
          </p>
        </GlassPanel>
      )}
      {dialog && (
        <OperationsDialog
          title="Retirar atendimento da fila"
          busy={busy || !!pending}
          onClose={() => {
            setDialog(null);
            setReason("");
          }}
        >
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim()) transition(dialog, "withdrawn", reason.trim());
            }}
          >
            <p className="text-body-sm">
              {dialog.name} · A justificativa ficará preservada no histórico da
              liderança.
            </p>
            <label className="flex flex-col gap-1 text-label-sm">
              Motivo da retirada
              <textarea
                required
                maxLength={2000}
                rows={4}
                disabled={busy || !!pending}
                className={control}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <OperationFeedback message={error} error />
            <div className="flex justify-end flex-wrap gap-2">
              <SpatialButton variant="outline"
                type="button"
                className={button}
                disabled={busy || !!pending}
                onClick={() => {
                  setDialog(null);
                  setReason("");
                }}
              >
                Cancelar
              </SpatialButton>
              {pending ? (
                <SpatialButton variant="primary"
                  type="button"
                  className={primary}
                  disabled={busy}
                  onClick={() => void run(pending)}
                >
                  Repetir mesma operação
                </SpatialButton>
              ) : (
                <SpatialButton variant="primary" className={primary} disabled={busy || !reason.trim()}>
                  Confirmar retirada
                </SpatialButton>
              )}
            </div>
          </form>
        </OperationsDialog>
      )}
    </div>
  );
}
export function ReceptionHistoryPanel({ leaderId }: { leaderId: string }) {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const history = useQuery(attendanceHistoryQuery(leaderId, cursors.at(-1)!));
  return (
    <GlassPanel className="p-gutter-md flex flex-col gap-3">
      <h2 className="font-headline text-title-md">Histórico de Retiradas</h2>
      <p className={"text-body-sm " + muted}>
        Entradas, chamadas, retiradas e recolocações da liderança selecionada.
      </p>
      {history.isPending ? (
        <p role="status">Carregando histórico…</p>
      ) : history.isError ? (
        <>
          <OperationFeedback message={operationError(history.error)} error />
          <SpatialButton variant="outline" className={button} onClick={() => void history.refetch()}>
            Recarregar histórico
          </SpatialButton>
        </>
      ) : (
        <>
          {!history.data.items.length && (
            <p className={muted}>Nenhuma ocorrência registrada.</p>
          )}
          {history.data.items.map((item) => (
            <article
              key={item.id}
              className="p-3 rounded atomic-border bg-light-surface-variant/50 dark:bg-dark-surface-variant/50"
            >
              <div className="flex justify-between gap-2">
                <h3 className="font-headline text-title-md">
                  {attendanceLabels[item.toState]}
                </h3>
                <time
                  dateTime={item.createdAt}
                  className={"text-label-sm tabular-nums " + muted}
                >
                  {displayDate(item.createdAt)}
                </time>
              </div>
              {item.reason && (
                <p className="text-body-sm whitespace-pre-wrap break-words mt-1">
                  {item.reason}
                </p>
              )}
              <p className={"text-label-sm " + muted}>
                {item.fromState ? attendanceLabels[item.fromState] + " → " : ""}
                {attendanceLabels[item.toState]} · Revisão {item.revision}
              </p>
            </article>
          ))}
          <div className="flex justify-between gap-2">
            <SpatialButton variant="outline"
              className={button}
              disabled={cursors.length === 1}
              onClick={() => setCursors((c) => c.slice(0, -1))}
            >
              Histórico anterior
            </SpatialButton>
            <SpatialButton variant="outline"
              className={button}
              disabled={!history.data.nextAfterId}
              onClick={() =>
                setCursors((c) => [...c, history.data.nextAfterId])
              }
            >
              Mais histórico
            </SpatialButton>
          </div>
        </>
      )}
    </GlassPanel>
  );
}
