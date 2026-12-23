"use client";
import { SpatialButton } from "@/design-system";

import { useOptimisticTrackingMoves } from "./useOptimisticTrackingMoves";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, SlidersHorizontal, UserRound, X } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import {
  amendmentErrorMessage,
  amendmentsCall,
  type AmendmentContext,
} from "@/lib/backend/amendments";
import { callCallable, generateOperationId } from "@/lib/backend/callables";
import {
  denied,
  uncertain,
  parseNotes,
  parseTrackingPage,
  priorities,
  trackingColumns,
  type Tracked,
  type Priority,
  type TrackingPage,
  type NotesPage,
  type Note,
} from "@/lib/backend/tracking";

const control =
  "rounded-md atomic-border bg-light-surface dark:bg-dark-surface px-3 py-2 text-body-sm text-light-on-surface dark:text-dark-on-surface focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary disabled:opacity-50";
const button = `${control} hover:bg-light-primary-container/30 dark:hover:bg-dark-primary-container/30`;
const codeHref = (code: string) => `/detalhe-emenda?codigo=${encodeURIComponent(code)}`;
type MemberPage = {
  items: {
    uid: string;
    displayName?: string;
    name?: string;
    active: boolean;
  }[];
  nextCursor: string | null;
};
type Pending = { amendment: string; operationId: string };

export function AcompanhamentoKanbanView() {
  const { user, accessContext, navigationContext } = useMandato();
  return (
    <TrackingBoard
      key={`${user?.uid}:${accessContext?.workspace?.tenantId}:${navigationContext?.policyRevision}:${navigationContext?.memberRevision}`}
    />
  );
}

function TrackingBoard() {
  const { accessContext, hasPermission, showToast } = useMandato();
  const tenant = accessContext?.workspace?.tenantId ?? "";
  const canWrite = hasPermission("orcamento.registros.write");
  const client = useQueryClient();
  const scope = ["amendmentTracking", tenant];
  const [yearChoice, setYear] = useState<number | null>(null);
  const [priority, setPriority] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const writeLock = useRef(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const context = useQuery({
    queryKey: [...scope, "context"],
    enabled: !!tenant && !blocked,
    staleTime: 60_000,
    queryFn: () => amendmentsCall<AmendmentContext>(tenant, "context"),
  });
  const year = yearChoice ?? context.data?.years[0];
  const pageKey = [...scope, "pages", context.data?.identityKey, year];
  const movement = useOptimisticTrackingMoves({
    tenant,
    queryKey: pageKey,
    onDenied: () => setBlocked(true),
  });
  const pages = useInfiniteQuery({
    queryKey: pageKey,
    enabled: !!year && !blocked && !denied(context.error),
    staleTime: 30_000,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) =>
      parseTrackingPage(
        await amendmentsCall<TrackingPage>(tenant, "trackedPage", {
          year,
          ...(pageParam ? { after: pageParam } : {}),
        }),
        year!,
      ),
    getNextPageParam: (page) => page.next,
  });
  const accessLost = blocked || denied(context.error) || denied(pages.error);
  const items = accessLost ? [] : (pages.data?.pages.flatMap((page) => page.items) ?? []);
  const displayedItems = items.map((item) => {
    const move = movement.moves.get(item.amendment);
    return move && move.status !== "failed" ? { ...item, stage: move.desired } : item;
  });
  const movementError = [...movement.moves.values()].find((move) => move.error)?.error;
  const card = items.find((item) => item.amendment === selected);
  const visible = displayedItems.filter(
    (item) =>
      (priority === "all" || item.priority === priority) &&
      [item.amendment, item.ownerLabel, item.row?.rows[0]?.detail, item.row?.rows[0]?.beneficiary]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(search.toLocaleLowerCase("pt-BR")),
  );
  async function invalidate() {
    await Promise.all([
      client.invalidateQueries({ queryKey: scope }),
      client.invalidateQueries({ queryKey: ["amendments"] }),
    ]);
  }
  async function refresh() {
    setError("");
    await invalidate();
    if (client.getQueryState(pageKey)?.error) return;
    setNeedsRefresh(false);
    movement.clearFailures();
  }
  async function write(item: Tracked, action: string, extra: Record<string, unknown>) {
    if (
      writeLock.current ||
      movement.moves.size ||
      pending ||
      needsRefresh ||
      !canWrite ||
      accessLost
    )
      return false;
    writeLock.current = true;
    setBusy(true);
    setError("");
    const operationId = generateOperationId();
    try {
      const result = await amendmentsCall<{
        amendment: string;
        revision: number;
      }>(tenant, action, {
        amendment: item.amendment,
        expectedRevision: item.revision,
        operationId,
        ...extra,
      });
      if (
        result?.amendment !== item.amendment ||
        !Number.isSafeInteger(result.revision) ||
        result.revision < item.revision
      )
        throw new Error("Confirmação da operação inválida.");
    } catch (cause) {
      if (denied(cause)) setBlocked(true);
      else if (uncertain(cause)) setPending({ amendment: item.amendment, operationId });
      else setNeedsRefresh(true);
      setError(
        `${amendmentErrorMessage(cause)}${uncertain(cause) ? " Resultado incerto: consulte a operação antes de continuar." : " Atualize os dados antes de tentar novamente."}`,
      );
      return false;
    } finally {
      writeLock.current = false;
      setBusy(false);
    }
    showToast("Acompanhamento salvo.", "success");
    await invalidate();
    return true;
  }
  async function inspect() {
    if (!pending || writeLock.current) return;
    writeLock.current = true;
    setBusy(true);
    try {
      const receipt = await amendmentsCall<{ status: string }>(tenant, "trackedOperation", pending);
      if (receipt.status === "completed") {
        setPending(null);
        setError("");
        await invalidate();
      } else
        setError(
          "A operação ainda não foi confirmada. Consulte novamente antes de fazer outra alteração.",
        );
    } catch (cause) {
      if (denied(cause)) setBlocked(true);
      setError(amendmentErrorMessage(cause));
    } finally {
      writeLock.current = false;
      setBusy(false);
    }
  }
  const disabled = busy || !!pending || needsRefresh || !canWrite;
  return (
    <div className="flex min-w-0 flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Fluxo Operacional • Destravamento"
        title="Acompanhamento de Emendas (Kanban)"
        description="Organize a revisão da equipe, prioridades e anotações. A situação financeira é a publicada pelas fontes oficiais."
        actions={
          <Link className={button} href="/consulta-emendas">
            Adicionar pela consulta
          </Link>
        }
      />
      <GlassPanel className="flex flex-wrap items-center gap-3 p-4">
        <label className="text-label-sm">
          Exercício{" "}
          <select
            className={control}
            value={year ?? ""}
            disabled={busy || !!pending || movement.moves.size > 0}
            onChange={(event) => {
              setYear(Number(event.target.value));
              setSelected(null);
            }}
          >
            {!context.data?.years.length && <option value="">Sem exercício disponível</option>}
            {context.data?.years.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Buscar acompanhamento</span>
          <input
            className={`${control} w-full`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar emenda, beneficiário ou responsável"
          />
        </label>
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filtrar prioridade"
        >
          <SlidersHorizontal className="h-4 w-4" />
          {[["all", "Todas"], ...Object.entries(priorities)].map(([value, label]) => (
            <SpatialButton variant="primary"
              key={value}
              type="button"
              aria-pressed={priority === value}
              onClick={() => setPriority(value)}
              className={`${button} ${priority === value ? "bg-light-primary-container dark:bg-dark-primary-container" : ""}`}
            >
              {label}
            </SpatialButton>
          ))}
        </div>
        <SpatialButton variant="outline"
          type="button"
          className={button}
          disabled={busy || accessLost}
          onClick={() => void refresh()}
        >
          Atualizar quadro
        </SpatialButton>
      </GlassPanel>
      {accessLost ? (
        <GlassPanel className="p-5">
          <p role="alert">
            Acesso ao acompanhamento indisponível. Os dados privados foram ocultados.
          </p>
        </GlassPanel>
      ) : (
        <>
          {(context.isPending || (!!year && pages.isPending)) && (
            <LoadingIndicator className="min-h-80">
              Carregando acompanhamento das emendas…
            </LoadingIndicator>
          )}
          {(context.error || pages.error || error || movementError) && (
            <GlassPanel className="p-4">
              <p role="alert">
                {error || movementError || amendmentErrorMessage(context.error || pages.error)}
              </p>
              {pending && (
                <SpatialButton variant="outline" className={`${button} mt-3`} disabled={busy} onClick={() => void inspect()}>
                  Consultar operação pendente
                </SpatialButton>
              )}
            </GlassPanel>
          )}
          {context.data && !context.data.years.length && (
            <p>Nenhum exercício autorizado disponível.</p>
          )}
          {pages.data && (
            <>
              <p className="text-label-sm">
                {visible.length} emendas nas páginas carregadas
                {pages.hasNextPage ? " · há mais emendas para carregar" : ""}. Arraste um cartão ou
                use Avançar e Recuar.
              </p>
              {items.length === 0 && (
                <GlassPanel className="p-5">
                  <p>
                    Nenhuma emenda em acompanhamento neste exercício. Use “Acompanhar emenda” na
                    consulta para incluí-la.
                  </p>
                </GlassPanel>
              )}
              <div className="grid min-w-0 grid-cols-1 items-start gap-gutter-md md:grid-cols-2 xl:grid-cols-4">
                {trackingColumns.map((col, index) => (
                  <div
                    key={col.id}
                    onDragOver={(event) => {
                      if (!disabled) event.preventDefault();
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const item = displayedItems.find((value) => value.amendment === dragged);
                      setDragged(null);
                      if (!disabled && item && item.stage !== col.id) movement.move(item, col.id);
                    }}
                  >
                    <GlassPanel className="flex min-h-80 flex-col gap-3 p-3">
                      <div className="flex items-center justify-between border-b border-light-outline-variant pb-2 dark:border-dark-outline-variant">
                        <h2 className="font-headline text-label-lg">{col.title}</h2>
                        <Badge tone={col.tone}>
                          {visible.filter((item) => item.stage === col.id).length}
                        </Badge>
                      </div>
                      {visible
                        .filter((item) => item.stage === col.id)
                        .map((item) => (
                          <article
                            key={item.amendment}
                            draggable={
                              !disabled &&
                              (!movement.moves.has(item.amendment) ||
                                movement.moves.get(item.amendment)?.status === "saving")
                            }
                            onDragStart={(event) => {
                              event.dataTransfer.setData("text/plain", item.amendment);
                              event.dataTransfer.effectAllowed = "move";
                              setDragged(item.amendment);
                            }}
                            onDragEnd={() => setDragged(null)}
                            className="flex min-w-0 flex-col gap-2 rounded-md bg-light-surface p-3 shadow-soft-btn atomic-border dark:bg-dark-surface-variant"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <Link
                                prefetch={false}
                                className="font-mono text-mono-sm font-semibold text-light-primary underline dark:text-dark-primary"
                                href={codeHref(item.amendment)}
                              >
                                {item.amendment}
                              </Link>
                              <Badge
                                tone={
                                  item.priority === "critical"
                                    ? "error"
                                    : item.priority === "high"
                                      ? "tertiary"
                                      : "neutral"
                                }
                              >
                                {priorities[item.priority]}
                              </Badge>
                            </div>
                            <SpatialButton variant="outline"
                              type="button"
                              className="flex flex-col gap-2 rounded text-left focus-visible:outline-2 focus-visible:outline-light-primary"
                              onClick={() => setSelected(item.amendment)}
                              aria-label={`Abrir cartão ${item.amendment}`}
                            >
                              <span className="line-clamp-2 text-body-sm font-medium">
                                {item.row?.rows[0]?.detail ||
                                  item.row?.rows[0]?.beneficiary ||
                                  "Retrato oficial indisponível"}
                              </span>
                              <span className="text-label-sm">
                                Situação oficial: {item.row?.paymentStatus || "Não informada"}
                              </span>
                              <span className="flex items-center gap-1 text-label-sm">
                                <UserRound className="h-3.5 w-3.5" />
                                {item.ownerLabel || "Sem responsável"}
                              </span>
                              <span className="flex items-center gap-1 text-label-sm">
                                <MessageSquare className="h-3.5 w-3.5" />
                                {item.noteCount} anotações · Abrir cartão
                              </span>
                              {item.latestNote && (
                                <span className="line-clamp-2 whitespace-pre-wrap text-body-sm opacity-75">
                                  {item.latestNote}
                                </span>
                              )}
                            </SpatialButton>
                            {movement.moves.get(item.amendment)?.status === "saving" && (
                              <span role="status" className="text-label-sm">
                                Salvando movimentação…
                              </span>
                            )}
                            {["uncertain", "checking"].includes(
                              movement.moves.get(item.amendment)?.status ?? "",
                            ) && (
                              <SpatialButton variant="outline"
                                className={button}
                                disabled={movement.moves.get(item.amendment)?.status === "checking"}
                                onClick={() => void movement.inspect(item.amendment)}
                              >
                                Consultar operação pendente
                              </SpatialButton>
                            )}
                            <div className="flex justify-between gap-2 border-t border-light-outline-variant pt-2 dark:border-dark-outline-variant">
                              <SpatialButton variant="outline"
                                className={button}
                                disabled={
                                  disabled ||
                                  (movement.moves.has(item.amendment) &&
                                    movement.moves.get(item.amendment)?.status !== "saving") ||
                                  index === 0
                                }
                                onClick={() => movement.move(item, trackingColumns[index - 1].id)}
                              >
                                ← Recuar
                              </SpatialButton>
                              <SpatialButton variant="outline"
                                className={button}
                                disabled={
                                  disabled ||
                                  (movement.moves.has(item.amendment) &&
                                    movement.moves.get(item.amendment)?.status !== "saving") ||
                                  index === trackingColumns.length - 1
                                }
                                onClick={() => movement.move(item, trackingColumns[index + 1].id)}
                              >
                                Avançar →
                              </SpatialButton>
                            </div>
                          </article>
                        ))}
                      {!visible.some((item) => item.stage === col.id) && (
                        <p className="py-6 text-center text-body-sm opacity-70">
                          Nenhuma emenda nesta etapa.
                        </p>
                      )}
                    </GlassPanel>
                  </div>
                ))}
              </div>
              {pages.hasNextPage && (
                <SpatialButton variant="outline"
                  className={`${button} self-center`}
                  disabled={pages.isFetching}
                  onClick={() => void pages.fetchNextPage()}
                >
                  Carregar mais emendas
                </SpatialButton>
              )}
            </>
          )}
          {card && (
            <TrackingCard
              key={card.amendment}
              item={card}
              tenant={tenant}
              disabled={busy || !!pending || needsRefresh || movement.moves.size > 0}
              needsRefresh={needsRefresh}
              refresh={refresh}
              pendingOperation={!!pending}
              boardError={error}
              inspect={inspect}
              canWrite={canWrite}
              onClose={() => setSelected(null)}
              write={write}
              invalidate={invalidate}
              onDenied={() => setBlocked(true)}
            />
          )}
        </>
      )}
    </div>
  );
}

type CardProps = {
  needsRefresh: boolean;
  refresh: () => Promise<void>;
  pendingOperation: boolean;
  boardError: string;
  inspect: () => Promise<void>;
  item: Tracked;
  tenant: string;
  disabled: boolean;
  canWrite: boolean;
  onClose: () => void;
  write: (item: Tracked, action: string, extra: Record<string, unknown>) => Promise<boolean>;
  invalidate: () => Promise<void>;
  onDenied: () => void;
};
function TrackingCard({
  needsRefresh,
  refresh,
  pendingOperation,
  boardError,
  inspect,
  item,
  tenant,
  disabled,
  canWrite,
  onClose,
  write,
  invalidate,
  onDenied,
}: CardProps) {
  const { hasPermission, accessContext } = useMandato();
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const [priority, setPriority] = useState(item.priority);
  const [owner, setOwner] = useState(item.ownerLabel);
  const [date, setDate] = useState(item.nextReviewDate || "");
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<Note | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Note | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  type NoteCommand = { action: string; payload: Record<string, unknown> };
  const [pending, setPending] = useState<NoteCommand | null>(null);
  const canReadTeam =
    hasPermission("gabinete.equipe.read") &&
    accessContext?.workspace?.authorizationMode === "c02-v2";
  useEffect(() => {
    dialog.current?.showModal();
    return () => dialog.current?.close();
  }, []);
  useEffect(() => {
    setPriority(item.priority);
    setOwner(item.ownerLabel);
    setDate(item.nextReviewDate || "");
  }, [item.priority, item.ownerLabel, item.nextReviewDate]);
  const notes = useInfiniteQuery({
    queryKey: ["amendmentTracking", tenant, "notes", item.amendment],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) =>
      parseNotes(
        await amendmentsCall<NotesPage>(tenant, "trackedNotes", {
          amendment: item.amendment,
          ...(pageParam ? { after: pageParam } : {}),
        }),
      ),
    getNextPageParam: (page) => page.next,
    staleTime: 15_000,
  });
  const members = useInfiniteQuery({
    queryKey: ["amendmentTracking", tenant, "members"],
    enabled: canReadTeam && canWrite,
    initialPageParam: null as string | null,
    staleTime: 60_000,
    queryFn: ({ pageParam }) =>
      callCallable<Record<string, unknown>, MemberPage>("mandatoTeam", {
        version: 2,
        action: "listMembers",
        active: true,
        pageSize: 50,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    getNextPageParam: (page) => page.nextCursor,
  });
  useEffect(() => {
    if (denied(notes.error) || denied(members.error)) onDenied();
  }, [notes.error, members.error, onDenied]);
  const memberOptions =
    members.data?.pages.flatMap((page) => page.items).filter((member) => member.active) ?? [];
  const frozen = disabled || busy || !!pending;
  function close() {
    if (!busy && !pending && (!disabled || needsRefresh)) onClose();
    else if (!busy) setError("Resolva a operação pendente antes de fechar o cartão.");
  }
  // A criação conserva o ID e o texto originais após falha de resultado incerto.
  async function noteWrite(command: NoteCommand) {
    if (lock.current || !canWrite || disabled) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await amendmentsCall<{ id: string }>(tenant, command.action, {
        amendment: item.amendment,
        ...command.payload,
      });
      if (result?.id !== command.payload.noteId)
        throw new Error("Confirmação da anotação inválida.");
    } catch (cause) {
      if (denied(cause)) onDenied();
      setPending(uncertain(cause) ? command : null);
      setError(amendmentErrorMessage(cause));
      return;
    } finally {
      lock.current = false;
      setBusy(false);
    }
    setPending(null);
    setText("");
    setEditing(null);
    setConfirmDelete(null);
    await invalidate();
  }
  const noteItems = denied(notes.error)
    ? []
    : (notes.data?.pages.flatMap((page) => page.notes) ?? []);
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      aria-labelledby="tracking-card-title"
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-lg bg-light-surface p-0 text-light-on-surface shadow-soft-premium atomic-border backdrop:bg-black/40 backdrop:backdrop-blur-sm dark:bg-dark-surface dark:text-dark-on-surface"
    >
      <div className="flex items-start justify-between gap-3 border-b border-light-outline-variant p-5 dark:border-dark-outline-variant">
        <div>
          <h2 id="tracking-card-title" className="font-headline text-title-lg">
            Cartão da emenda
          </h2>
          <Link
            prefetch={false}
            className="font-mono text-light-primary underline dark:text-dark-primary"
            href={codeHref(item.amendment)}
          >
            {item.amendment}
          </Link>
          <p className="mt-2 text-body-sm">
            {trackingColumns.find((col) => col.id === item.stage)?.title} · Situação oficial:{" "}
            {item.row?.paymentStatus || "Não informada"}
          </p>
        </div>
        <SpatialButton variant="outline"
          className={button}
          aria-label="Fechar cartão"
          disabled={busy || !!pending || (disabled && !needsRefresh)}
          onClick={close}
        >
          <X className="h-4 w-4" />
        </SpatialButton>
      </div>
      <div className="flex flex-col gap-5 p-5">
        {boardError && (
          <div role="alert">
            <p>{boardError}</p>
            {pendingOperation && (
              <SpatialButton variant="outline" className={button} disabled={busy} onClick={() => void inspect()}>
                Consultar operação pendente
              </SpatialButton>
            )}
            {needsRefresh && (
              <SpatialButton variant="outline" className={button} onClick={() => void refresh()}>
                Atualizar planejamento
              </SpatialButton>
            )}
          </div>
        )}
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={async (event) => {
            event.preventDefault();
            await write(item, "updateTrackedAmendment", {
              fields: {
                priority,
                ownerLabel: owner,
                nextReviewDate: date || null,
              },
            });
          }}
        >
          <label className="flex flex-col gap-1 text-label-sm">
            Prioridade
            <select
              className={control}
              value={priority}
              disabled={frozen || !canWrite}
              onChange={(event) => setPriority(event.target.value as Priority)}
            >
              {Object.entries(priorities).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-label-sm">
            Responsável da equipe
            <select
              className={control}
              value={owner}
              disabled={frozen || !canReadTeam || members.isError || members.isPending}
              onChange={(event) => setOwner(event.target.value)}
            >
              <option value="">Sem responsável</option>
              {owner &&
                !memberOptions.some(
                  (member) =>
                    (member.displayName || member.name || member.uid).slice(0, 100) === owner,
                ) && <option value={owner}>{owner} (atual)</option>}
              {memberOptions.map((member) => (
                <option
                  key={member.uid}
                  value={(member.displayName || member.name || member.uid).slice(0, 100)}
                >
                  {member.displayName || member.name || member.uid}
                </option>
              ))}
            </select>
          </label>
          {!canReadTeam && canWrite && (
            <p className="text-label-sm sm:col-span-2">
              A seleção de responsáveis exige permissão de leitura da equipe.
            </p>
          )}
          {members.isError && (
            <p role="alert" className="text-label-sm sm:col-span-2">
              Não foi possível carregar a equipe.{" "}
              <SpatialButton variant="outline" type="button" className={button} onClick={() => void members.refetch()}>
                Tentar novamente
              </SpatialButton>
            </p>
          )}
          {members.hasNextPage && (
            <SpatialButton variant="outline"
              type="button"
              className={button}
              disabled={members.isFetching}
              onClick={() => void members.fetchNextPage()}
            >
              Carregar mais membros
            </SpatialButton>
          )}
          <label className="flex flex-col gap-1 text-label-sm">
            Próxima revisão
            <input
              className={control}
              type="date"
              value={date}
              disabled={frozen || !canWrite}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          {canWrite && (
            <SpatialButton variant="outline" className={`${button} self-end`} disabled={frozen} type="submit">
              {disabled ? "Salvando ou aguardando confirmação…" : "Salvar planejamento"}
            </SpatialButton>
          )}
        </form>
        <section className="flex flex-col gap-3">
          <h3 className="font-headline text-title-md">Anotações da equipe</h3>
          {error && (
            <div role="alert" className="text-body-sm text-light-error dark:text-dark-error">
              <p>{error}</p>
              {!pending && (
                <SpatialButton variant="outline"
                  className={button}
                  disabled={busy}
                  onClick={() => {
                    setEditing(null);
                    setConfirmDelete(null);
                    setText("");
                    void notes.refetch();
                  }}
                >
                  Atualizar anotações antes de editar
                </SpatialButton>
              )}
            </div>
          )}
          {pending && (
            <div className="text-body-sm">
              <p>Resultado incerto. Confirme a mesma solicitação para evitar duplicidade.</p>
              <SpatialButton variant="outline" className={button} disabled={busy} onClick={() => void noteWrite(pending)}>
                Confirmar gravação da anotação
              </SpatialButton>
            </div>
          )}
          {canWrite && (
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (text.trim())
                  void noteWrite(
                    editing
                      ? {
                          action: "updateTrackedNote",
                          payload: {
                            noteId: editing.id,
                            text: text.trim(),
                            expectedRevision: editing.revision,
                            operationId: generateOperationId(),
                          },
                        }
                      : {
                          action: "addTrackedNote",
                          payload: {
                            noteId: generateOperationId(),
                            text: text.trim(),
                          },
                        },
                  );
              }}
            >
              <label className="flex flex-col gap-1 text-label-sm">
                {editing ? "Editar anotação" : "Nova anotação"}
                <textarea
                  className={`${control} min-h-28 resize-y`}
                  maxLength={2000}
                  value={text}
                  disabled={frozen}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="Registre o contexto e os próximos passos…"
                />
              </label>
              <span className="text-label-sm tabular-nums">{text.length}/2000</span>
              <div className="flex gap-2">
                <SpatialButton variant="outline" type="submit" className={button} disabled={frozen || !text.trim()}>
                  {busy ? "Salvando…" : editing ? "Salvar anotação" : "Adicionar anotação"}
                </SpatialButton>
                {editing && (
                  <SpatialButton variant="outline"
                    type="button"
                    className={button}
                    disabled={frozen}
                    onClick={() => {
                      setEditing(null);
                      setText("");
                    }}
                  >
                    Cancelar edição
                  </SpatialButton>
                )}
              </div>
            </form>
          )}
          {notes.isPending && <LoadingIndicator>Carregando anotações…</LoadingIndicator>}
          {notes.error && (
            <div role="alert">
              <p>{amendmentErrorMessage(notes.error)}</p>
              <SpatialButton variant="outline" className={button} onClick={() => void notes.refetch()}>
                Atualizar anotações
              </SpatialButton>
            </div>
          )}
          {!notes.isPending && !notes.error && !noteItems.length && (
            <p className="text-body-sm">
              Nenhuma anotação. Registre a primeira atualização deste acompanhamento.
            </p>
          )}
          {noteItems.map((note) => (
            <article
              key={note.id}
              className="rounded-md bg-light-surface-variant/60 p-3 dark:bg-dark-surface-variant"
            >
              <p className="text-label-sm">
                <strong>{note.authorName}</strong> ·{" "}
                {new Date(note.createdAt).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })}
                {note.updatedAt ? " · Atualizada" : ""}
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-body-sm">{note.text}</p>
              {!note.deleted && canWrite && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <SpatialButton variant="outline"
                    className={button}
                    disabled={frozen}
                    onClick={() => {
                      setEditing(note);
                      setText(note.text);
                    }}
                  >
                    Editar
                  </SpatialButton>
                  <SpatialButton variant="outline"
                    className={button}
                    disabled={frozen}
                    onClick={() => setConfirmDelete(note)}
                  >
                    Excluir
                  </SpatialButton>
                </div>
              )}
              {confirmDelete?.id === note.id && (
                <div className="mt-3 text-body-sm">
                  <p>Excluir esta anotação? O histórico de auditoria será preservado.</p>
                  <SpatialButton variant="outline"
                    className={button}
                    disabled={frozen}
                    onClick={() =>
                      void noteWrite({
                        action: "deleteTrackedNote",
                        payload: {
                          noteId: note.id,
                          expectedRevision: note.revision,
                          operationId: generateOperationId(),
                        },
                      })
                    }
                  >
                    Confirmar exclusão
                  </SpatialButton>
                  <SpatialButton variant="outline"
                    className={button}
                    disabled={frozen}
                    onClick={() => setConfirmDelete(null)}
                  >
                    Cancelar
                  </SpatialButton>
                </div>
              )}
            </article>
          ))}
          {notes.hasNextPage && (
            <SpatialButton variant="outline"
              className={button}
              disabled={notes.isFetching}
              onClick={() => void notes.fetchNextPage()}
            >
              Carregar mais anotações
            </SpatialButton>
          )}
        </section>
      </div>
    </dialog>
  );
}
