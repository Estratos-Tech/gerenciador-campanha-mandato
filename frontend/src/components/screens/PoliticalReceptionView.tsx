"use client";
import {
  SpatialBadge,
  SpatialButton,
  SpatialDialog,
  SpatialEmptyState,
  SpatialSegmented,
  SpatialSkeleton,
  SpatialTextarea,
} from "@/design-system";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { GlassPanel } from "@/components/ui/SpatialPrimitives";
import { SpatialSelectField } from "@/components/ui/FormControls";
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
  const leaderOptions = leaders.data?.items.map((leader) => ({
    value: leader.id,
    label: leader.name,
    description: "Liderança autorizada para recepção",
  })) ?? [];
  const selectedLeader = leaders.data?.items.find((leader) => leader.id === selected);
  const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return (
    <div className={compact ? "w-full min-w-0 flex flex-col gap-gutter-md" : "w-full max-w-6xl mx-auto flex flex-col gap-gutter-lg"}>
      <div className={compact ? "flex flex-col gap-gutter-md" : "grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start"}>
        <div className={compact ? "flex flex-col gap-gutter-md" : "lg:col-span-5 flex flex-col gap-gutter-md"}>
          <GlassPanel className="p-gutter-md">
            <form className="flex flex-col gap-3" onSubmit={register}>
              <div>
                <p className={"text-label-sm uppercase tracking-wide " + muted}>Recepção e carômetro</p>
                <h1 className="font-headline text-title-md">Registrar atendimento na fila</h1>
                <p className={"text-body-sm mt-1 " + muted}>Inclua uma liderança autorizada e informe o tipo do atendimento.</p>
              </div>
              {create ? (
                <>
                  <SpatialSelectField
                    label="Nome da liderança"
                    value={selected}
                    size="sm"
                    options={leaderOptions}
                    disabled={leaders.isPending || leaders.isError || busy || !!pending}
                    placeholder="Selecione uma liderança"
                    help={selectedLeader ? "A projeção de recepção não inclui contatos ou dados privados." : undefined}
                    onChange={setSelected}
                  />
                  {leaders.isPending && (
                    <div role="status" aria-label="Carregando lideranças" className="grid gap-2">
                      <SpatialSkeleton className="h-10 w-full rounded-md" />
                      <SpatialSkeleton className="h-3 w-48 rounded-md" />
                    </div>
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
                  <div className="flex flex-wrap justify-between gap-2">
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
                  <SpatialSelectField
                    label="Tipo de atendimento"
                    value={kind}
                    size="sm"
                    options={[
                      { value: "meeting", label: "Reunião" },
                      { value: "visit", label: "Visita" },
                      { value: "delivery", label: "Entrega" },
                    ]}
                    disabled={busy || !!pending}
                    onChange={(value) => setKind(value as Attendance["kind"])}
                  />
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
        </div>
        <GlassPanel className={compact ? "p-gutter-md flex flex-col gap-3" : "lg:col-span-7 p-gutter-md flex flex-col gap-3"}>
          <div className="flex flex-col gap-3 border-b pb-3 border-light-outline-variant dark:border-dark-outline-variant">
            <div>
              <h2 className="font-headline text-title-md">
                Fila de atendimento
              </h2>
              <p className={"text-label-sm tabular-nums " + muted}>
                {rows.length} itens exibidos nesta página
              </p>
            </div>
            <SpatialSegmented
              label="Filtrar estado nesta página"
              value={filter}
              options={[
                { value: "all", label: "Todos" },
                { value: "waiting", label: "Aguardando" },
                { value: "called", label: "Chamado" },
                { value: "completed", label: "Concluído" },
                { value: "withdrawn", label: "Retirado" },
              ]}
              onChange={(value) => setFilter(value as typeof filter)}
            />
          </div>
          {queue.isPending ? (
            <div role="status" aria-label="Carregando fila" className="grid gap-2.5">
              <SpatialSkeleton className="h-24 w-full rounded-md" />
              <SpatialSkeleton className="h-24 w-full rounded-md" />
              <SpatialSkeleton className="h-24 w-full rounded-md" />
            </div>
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
                <SpatialEmptyState
                  title="Nenhum atendimento nesta página"
                  description="Não há registros para este filtro. Você pode registrar uma liderança na fila ou mudar o estado selecionado."
                />
              )}
              {rows.map((item) => (
                <article
                  key={item.id}
                  className="p-3 rounded-md bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 atomic-border flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-light-primary-container text-label-sm font-semibold text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container">
                      {initials(item.name)}
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-label-lg font-semibold break-words">
                        {item.name}
                      </h3>
                      <SpatialBadge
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
                      </SpatialBadge>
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
                            Chamar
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
                            Retirar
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
      <SpatialDialog
        open={!!dialog}
        title="Retirar atendimento da fila"
        description={dialog ? `${dialog.name}. A justificativa ficará preservada no histórico da liderança.` : undefined}
        size="sm"
        busy={busy || !!pending}
        onClose={() => {
          setDialog(null);
          setReason("");
        }}
        footer={
          <div className="flex justify-end flex-wrap gap-2">
            <SpatialButton
              variant="outline"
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
              <SpatialButton
                variant="primary"
                type="button"
                className={primary}
                disabled={busy}
                onClick={() => void run(pending)}
              >
                Repetir mesma operação
              </SpatialButton>
            ) : (
              <SpatialButton variant="primary" type="submit" form="withdraw-reception-form" className={primary} disabled={busy || !reason.trim()}>
                Confirmar retirada
              </SpatialButton>
            )}
          </div>
        }
      >
        {dialog && <form
            id="withdraw-reception-form"
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim()) transition(dialog, "withdrawn", reason.trim());
            }}
          >
            <SpatialTextarea
              required
              maxLength={2000}
              rows={4}
              disabled={busy || !!pending}
              className={control}
              aria-label="Motivo da retirada"
              placeholder="Informe o motivo obrigatório para registrar a retirada no histórico."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              showCount
            />
            <OperationFeedback message={error} error />
          </form>
        }
      </SpatialDialog>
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
        <div role="status" aria-label="Carregando histórico" className="grid gap-2">
          <SpatialSkeleton className="h-16 w-full rounded-md" />
          <SpatialSkeleton className="h-16 w-full rounded-md" />
        </div>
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
            <SpatialEmptyState
              title="Nenhuma ocorrência registrada"
              description="As movimentações desta liderança aparecerão aqui após o primeiro atendimento."
            />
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
