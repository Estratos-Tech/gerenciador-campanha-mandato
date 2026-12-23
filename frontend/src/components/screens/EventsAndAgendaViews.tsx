"use client";
import {
  SpatialAlert,
  SpatialBadge,
  SpatialButton,
  SpatialCheckbox,
  SpatialEmptyState,
  SpatialField,
  SpatialInput,
  SpatialMetricCard,
} from "@/design-system";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Camera, CheckCircle2, Download, FilePenLine, LayoutDashboard, Loader2, MapPin, Moon, Plus, QrCode, Sun } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { SpatialLinkButton } from "@/design-system/SpatialButtons";
import { BackendCallableError, generateOperationId } from "@/lib/backend/callables";
import {
  eventError,
  eventIdValid,
  eventPage,
  eventsCall,
  readEvent,
  readPublicEvent,
  parseRegistrationResult,
  validatePublicContact,
  type RegistrationResult,
  type EventFields,
  type EventReceipt,
  type MandatoEvent,
  type MinuteBlock,
  type PublicEvent,
} from "@/lib/backend/events";
import { useEventOperation } from "@/lib/backend/use-event-operation";
import { exportEventReport } from "@/lib/backend/event-operations";
import { SpatialMultiSelect, type SpatialOption } from "@/components/ui/FormControls";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { SELECTABLE_PROPOSICOES } from "@/lib/propostasData";
import type { ProposalOption } from "@/lib/backend/leader-profile";
import { teamMembersOptions, type TeamMemberDto } from "@/lib/team-query-options";

const button =
  "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded bg-light-surface dark:bg-dark-surface-variant atomic-border text-label-sm shadow-soft-btn disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";
const primary = `${button} prime-gradient event-primary`;
const input =
  "w-full min-w-0 px-3 py-2 rounded bg-light-surface-variant/60 dark:bg-dark-surface-variant text-body-sm border border-light-outline-variant dark:border-dark-outline-variant focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary disabled:opacity-60";
const muted = "text-light-on-surface-variant dark:text-dark-on-surface-variant";
const panel = "p-gutter-md md:p-gutter-lg flex flex-col gap-4 min-w-0";
const compactButton = `${button} !px-3 !py-1.5`;
const compactPrimary = `${compactButton} prime-gradient event-primary`;
const dateLabel = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : "Não informado";
function eventInterval(startsAt: string, endsAt: string | null) {
  const start = new Date(startsAt);
  const end = endsAt ? new Date(endsAt) : null;
  const day = start.toLocaleDateString("pt-BR");
  const time = (date: Date) => date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (!end) return `${day} • ${time(start)}`;
  return start.toLocaleDateString("pt-BR") === end.toLocaleDateString("pt-BR")
    ? `${day} • ${time(start)}–${time(end)}`
    : `${day} • ${time(start)} — ${end.toLocaleDateString("pt-BR")} • ${time(end)}`;
}
function localDate(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function splitSelection(value: string | null | undefined) {
  return (value ?? "").split(",").map(item => item.trim()).filter(Boolean);
}
function selectionValues(value: string | null | undefined, options: SpatialOption[]) {
  return splitSelection(value).map(item => options.find(option => option.label === item)?.value ?? item);
}
function personSelectionValues(ids: string[] | null | undefined, value: string | null | undefined, options: SpatialOption[]) {
  return ids?.length ? ids : selectionValues(value, options);
}
function serializeSelection(values: string[], options: SpatialOption[]) {
  return values.map(value => options.find(option => option.value === value)?.label ?? value).join(", ");
}
function knownPersonIds(values: string[], options: SpatialOption[]) {
  const ids = new Set(options.map(option => option.value));
  return values.filter(value => ids.has(value));
}
function Feedback({ children, retry }: { children: React.ReactNode; retry?: () => unknown }) {
  return (
    <SpatialAlert
      tone="error"
      action={retry ? (
        <SpatialButton variant="outline" type="button" className={button} onClick={retry}>
          Recarregar
        </SpatialButton>
      ) : undefined}
    >
      {children}
    </SpatialAlert>
  );
}
function Loading() {
  return <LoadingIndicator fullScreen>Carregando eventos…</LoadingIndicator>;
}
function useEventAccess(permission = "politica.eventos.read") {
  const context = useMandato();
  return {
    ...context,
    allowed: !!context.user && !context.sessionRevoked && context.hasPermission(permission),
  };
}
function useEventDetail(eventId: string | null, enabled = true) {
  const access = useEventAccess();
  const query = useQuery({
    queryKey: ["mandato-events", "detail", eventId],
    queryFn: () => readEvent(eventId!),
    enabled: enabled && access.allowed && eventIdValid(eventId),
    staleTime: 15_000,
    gcTime: 60_000,
  });
  return { ...query, allowed: access.allowed };
}
function EventState({
  allowed,
  id,
  loading,
  error,
  retry,
}: {
  allowed: boolean;
  id?: string | null;
  loading?: boolean;
  error?: unknown;
  retry?: () => unknown;
}) {
  if (!allowed) return <SpatialAlert tone="warning" title="Acesso restrito ao detalhe do evento">Você não possui permissão para visualizar este evento ou a sessão não está mais autorizada.</SpatialAlert>;
  if (id !== undefined && !eventIdValid(id)) return <SpatialAlert tone="warning" title="Evento não selecionado">Selecione um evento na agenda para continuar.</SpatialAlert>;
  if (error) return <SpatialAlert tone="error" title="Não foi possível carregar o evento" action={retry ? <SpatialButton variant="outline" type="button" onClick={retry}>Recarregar</SpatialButton> : undefined}>{eventError(error)}</SpatialAlert>;
  if (loading) return <LoadingIndicator fullScreen>Carregando evento…</LoadingIndicator>;
  return null;
}
function OperationFeedback({ operation }: { operation: ReturnType<typeof useEventOperation> }) {
  return (
    <>
      {operation.error && <Feedback>{operation.error}</Feedback>}
      {operation.pending && !operation.busy && (
        <div className="flex flex-wrap gap-2">
          <SpatialButton variant="outline" type="button" className={button} onClick={operation.reconcile}>
            Conferir recibo
          </SpatialButton>
          <SpatialButton variant="outline" type="button" className={button} onClick={operation.retry}>
            Repetir mesmo pedido
          </SpatialButton>
        </div>
      )}
    </>
  );
}
function Pagination({
  next,
  base,
  after,
  trail,
  label,
}: {
  next: string | null;
  base: string;
  after: string | null;
  trail: string[];
  label: string;
}) {
  const make = (cursor: string | null, history: string[]) => {
    const url = new URL(base, "https://local.invalid");
    if (cursor) url.searchParams.set("after", cursor);
    else url.searchParams.delete("after");
    if (history.length) url.searchParams.set("trail", history.join(","));
    else url.searchParams.delete("trail");
    return url.pathname + url.search;
  };
  const page = trail.length + 1;
  return (
    <nav
      aria-label={label}
      className="rounded-lg bg-light-surface/85 dark:bg-dark-surface/85 p-gutter-md shadow-soft-premium atomic-border flex flex-wrap items-center justify-between gap-3"
    >
      <span aria-live="polite" className={`text-body-sm tabular-nums ${muted}`}>
        Página {page}
        {after && !trail.length ? " · recorte por cursor" : ""}
      </span>
      <div className="flex flex-wrap gap-2">
        {after ? (
          <SpatialLinkButton
            variant="outline"
            size="sm"
            href={make(trail.at(-1) || null, trail.slice(0, -1))}
            aria-label="Página anterior"
          >
            Anterior
          </SpatialLinkButton>
        ) : (
          <SpatialButton variant="outline" size="sm" disabled>
            Anterior
          </SpatialButton>
        )}
        {next ? (
          <SpatialLinkButton
            variant="outline"
            size="sm"
            href={make(next, [...trail, after || ""])}
            aria-label="Próxima página"
          >
            Próxima
          </SpatialLinkButton>
        ) : (
          <SpatialButton variant="outline" size="sm" disabled>
            Próxima
          </SpatialButton>
        )}
      </div>
    </nav>
  );
}

export function AgendaEventosView() {
  const params = useSearchParams(),
    access = useEventAccess();
  const after = params.get("after"),
    trail = params.get("trail")?.split(",") ?? [];
  const query = useQuery({
    queryKey: ["mandato-events", "list", after],
    queryFn: () => eventPage<MandatoEvent>("listEvents", after),
    enabled: access.allowed,
    staleTime: 30_000,
    gcTime: 60_000,
  });
  const suffix = new URLSearchParams();
  if (after) suffix.set("after", after);
  if (trail.length) suffix.set("trail", trail.join(","));
  const detail = (id: string) => `/eventos/detalhe?event=${id}${suffix.size ? `&${suffix}` : ""}`;
  return (
    <div className="flex flex-col gap-gutter-lg min-w-0">
      <PageHeader
        title="Agenda de Eventos do Mandato"
        description="Gerencie os eventos, a inscrição pública, a portaria e a ata de cada encontro."
        actions={access.allowed && access.hasPermission("politica.eventos.write") ? (
          <SpatialLinkButton
            href="/cadastro-evento"
            variant="primary"
            icon={<Plus className="w-4 h-4" aria-hidden="true" />}
            className="w-full sm:w-auto"
          >
            Novo evento
          </SpatialLinkButton>
        ) : undefined}
      />
      {!access.allowed || query.isPending || query.isError ? (
        <EventState
          allowed={access.allowed}
          loading={query.isPending}
          error={query.error}
          retry={query.refetch}
        />
      ) : (
        <>
          {query.data.items.length ? (
            <section
              aria-label="Grade de eventos"
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md"
            >
              {query.data.items.map((event) => (
                <article
                  key={event.id}
                  className="mp-panel card-surface rounded-lg bg-light-surface dark:bg-dark-surface p-gutter-md flex flex-col justify-between gap-4 min-w-0 h-full shadow-soft-premium atomic-border"
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <code className={`font-mono text-mono-sm break-all ${muted}`}>{event.id}</code>
                      <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={event.active ? "secondary" : "neutral"}>
                        {event.active ? "Ativo" : "Inativo"}
                      </Badge>
                      <Badge tone={event.publicRegistrationEnabled ? "primary" : "tertiary"}>
                        {event.publicRegistrationEnabled ? "Inscrição aberta" : "Inscrição fechada"}
                      </Badge>
                      </div>
                    </div>
                    <h2 className="font-headline text-title-md break-words">{event.title}</h2>
                    <div className={`flex flex-col gap-1 text-body-sm ${muted}`}>
                      <p className="flex items-center gap-1.5 tabular-nums">
                        <CalendarDays className="w-4 h-4 shrink-0" />
                        {eventInterval(event.startsAt, event.endsAt)}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 shrink-0" />
                        {event.location}
                      </p>
                    </div>
                  </div>
                  <div className="mt-auto pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap gap-2">
                    <SpatialLinkButton
                      variant="primary"
                      size="sm"
                      className="w-full sm:w-auto"
                      href={detail(event.id)}
                      aria-label={`Abrir evento ${event.title}`}
                      icon={<LayoutDashboard className="w-4 h-4" aria-hidden="true" />}
                    >
                      Painel
                    </SpatialLinkButton>
                    {access.hasPermission("politica.eventos.write") && (
                      <SpatialLinkButton
                        href={`/portaria-checkin?event=${event.id}`}
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto"
                        icon={<QrCode className="w-4 h-4" aria-hidden="true" />}
                      >
                        Portaria
                      </SpatialLinkButton>
                    )}
                    {access.hasPermission("politica.eventos.ata.read") && (
                      <SpatialLinkButton
                        href={`/anotacoes-evento?event=${event.id}`}
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto"
                        icon={<FilePenLine className="w-4 h-4" aria-hidden="true" />}
                      >
                        Ata
                      </SpatialLinkButton>
                    )}
                  </div>
                </article>
              ))}
            </section>
          ) : (
            <SpatialEmptyState
              title="Nenhum evento cadastrado"
              description="Ainda não há eventos neste recorte."
              action={access.hasPermission("politica.eventos.write") ? (
                <SpatialLinkButton href="/cadastro-evento" variant="primary" icon={<Plus className="w-4 h-4" aria-hidden="true" />}>
                  Criar primeiro evento
                </SpatialLinkButton>
              ) : undefined}
            />
          )}
          <Pagination
            next={query.data.nextAfterId}
            base="/eventos"
            after={after}
            trail={trail}
            label="Paginação da agenda"
          />
        </>
      )}
    </div>
  );
}

export function CadastroEventoView() {
  const params = useSearchParams(),
    id = params.get("event"),
    access = useEventAccess("politica.eventos.write");
  const query = useEventDetail(id, !!id);
  if (
    !access.allowed ||
    (id && (!query.allowed || query.isPending || query.isError || !eventIdValid(id)))
  )
    return (
      <EventState
        allowed={access.allowed && (!id || query.allowed)}
        id={id || undefined}
        loading={query.isPending}
        error={query.error}
        retry={query.refetch}
      />
    );
  return <EventForm key={id || "new"} initial={id ? query.data : undefined} />;
}
function EventForm({ initial }: { initial?: MandatoEvent }) {
  const router = useRouter(),
    client = useQueryClient();
  const access = useEventAccess();
  const teamQuery = useInfiniteQuery({
    ...teamMembersOptions("active"),
    enabled: access.allowed && access.hasPermission("gabinete.equipe.read"),
    staleTime: 15_000,
  });
  useEffect(() => {
    if (teamQuery.hasNextPage && !teamQuery.isFetchingNextPage) void teamQuery.fetchNextPage();
  }, [teamQuery.hasNextPage, teamQuery.isFetchingNextPage, teamQuery.fetchNextPage]);
  const budgetQuery = useInfiniteQuery({
    queryKey: ["mandato-events", "proposal-options", access.fiscalYear],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => eventsCall<{ version: number; items: ProposalOption[]; next: string | null }>(
      "listEventProposalOptions",
      { year: Number(access.fiscalYear), ...(pageParam ? { afterCode: pageParam } : {}) },
    ),
    getNextPageParam: page => page.next ?? undefined,
    enabled: access.allowed && access.hasPermission("orcamento.emendas.read"),
    staleTime: 15_000,
  });
  useEffect(() => {
    if (budgetQuery.hasNextPage && !budgetQuery.isFetchingNextPage) void budgetQuery.fetchNextPage();
  }, [budgetQuery.hasNextPage, budgetQuery.isFetchingNextPage, budgetQuery.fetchNextPage]);
  const teamMembers = teamQuery.data?.pages.flatMap(page => page.items) ?? [];
  const teamOptions = useMemo<SpatialOption[]>(() => teamMembers
    .filter(member => member.active)
    .map((member: TeamMemberDto) => ({
      value: member.uid,
      label: member.displayName?.trim() || member.name?.trim() || member.uid,
      description: member.role ? member.role : undefined,
    })), [teamMembers]);
  const proposalOptions = useMemo<SpatialOption[]>(() => SELECTABLE_PROPOSICOES.map(proposal => ({
    value: proposal.id,
    label: proposal.numero,
    description: `${proposal.tipo} · ${proposal.ementa}`,
  })), []);
  const budgetProposalItems = budgetQuery.data?.pages.flatMap(page => page.items) ?? [];
  const budgetProposalMap = useMemo(() => new Map(budgetProposalItems.map(item => [item.id, item])), [budgetProposalItems]);
  const budgetProposalOptions = useMemo<SpatialOption[]>(() => {
    const loaded = budgetProposalItems.map(item => ({
      value: item.id,
      label: `${item.title} · ${item.source}`,
      description: `${item.object} · Beneficiário: ${item.beneficiary || "Não informado"} · Emenda ${item.amendment}`,
    }));
    const existing = (initial?.budgetProposals ?? []).filter(item => !budgetProposalMap.has(item.id)).map(item => ({
      value: item.id,
      label: initial?.budgetProposalDetails?.find(detail => detail.id === item.id)?.current?.title ?? "Proposta indisponível",
      description: `Emenda ${item.amendment}`,
    }));
    return [...existing, ...loaded];
  }, [budgetProposalItems, budgetProposalMap, initial]);
  const [fields, setFields] = useState({
    title: initial?.title ?? "",
    startsAt: localDate(initial?.startsAt ?? null),
    endsAt: localDate(initial?.endsAt ?? null),
    location: initial?.location ?? "",
    active: initial?.active ?? true,
    publicRegistrationEnabled: initial?.publicRegistrationEnabled ?? false,
    requester: initial?.requester ?? "",
    officeResponsible: personSelectionValues(initial?.officeResponsiblePersonIds, initial?.officeResponsible, teamOptions),
    assessors: personSelectionValues(initial?.assessorPersonIds, initial?.assessors, teamOptions),
    amendmentReferences: selectionValues(initial?.amendmentReferences, proposalOptions),
    budgetProposals: initial?.budgetProposals ?? [] as { id: string; amendment: string }[],
  });
  const [validation, setValidation] = useState<string | null>(null),
    [revision, setRevision] = useState(initial?.revision ?? 0);
  const [eventId] = useState(() => initial?.id ?? generateOperationId());
  const operation = useEventOperation(async (receipt) => {
    void client.invalidateQueries({ queryKey: ["mandato-events"], refetchType: "none" });
    router.push(`/eventos/detalhe?event=${receipt.resourceId}`);
  });
  const locked = operation.busy || !!operation.pending;
  const set = <K extends keyof typeof fields>(key: K, value: (typeof fields)[K]) =>
    setFields((previous) => ({ ...previous, [key]: value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (locked || operation.errorReason === "REVISION_CONFLICT") return;
    if (fields.endsAt && fields.endsAt < fields.startsAt) {
      setValidation("O fim deve ser igual ou posterior ao início.");
      return;
    }
    if (!fields.title.trim() || !fields.location.trim() || !fields.startsAt) {
      setValidation("Informe título, início e local.");
      return;
    }
    setValidation(null);
    const payload: EventFields = {
      active: fields.active,
      publicRegistrationEnabled: fields.publicRegistrationEnabled,
      title: fields.title.trim(),
      location: fields.location.trim(),
      startsAt: new Date(fields.startsAt).toISOString(),
      endsAt: fields.endsAt ? new Date(fields.endsAt).toISOString() : null,
    };
    payload.requester = fields.requester.trim() || null;
    payload.officeResponsible = serializeSelection(fields.officeResponsible, teamOptions) || null;
    payload.officeResponsiblePersonIds = knownPersonIds(fields.officeResponsible, teamOptions);
    payload.assessors = serializeSelection(fields.assessors, teamOptions) || null;
    payload.assessorPersonIds = knownPersonIds(fields.assessors, teamOptions);
    payload.amendmentReferences = serializeSelection(fields.amendmentReferences, proposalOptions) || null;
    if (access.hasPermission("orcamento.emendas.read")) payload.budgetProposals = fields.budgetProposals;
    await operation.run({
      action: "saveEvent",
      eventId,
      operationId: generateOperationId(),
      expectedRevision: revision,
      fields: payload,
    });
  }
  async function reloadRevision() {
    try {
      const latest = await readEvent(eventId);
      setRevision(latest.revision);
      operation.clearError();
      setValidation("Revisão atualizada. Confira seu rascunho preservado antes de salvar.");
    } catch (issue) {
      setValidation(eventError(issue));
    }
  }
  const dateRangeError = Boolean(fields.endsAt && fields.startsAt && fields.endsAt < fields.startsAt);
  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col gap-gutter-lg min-w-0">
      <div>
        <h1 className="font-headline text-headline-lg">Cadastro de Evento</h1>
        <p className={`text-body-md mt-1 ${muted}`}>
          Defina início, término, local, inscrição pública e referências privadas do gabinete. O
          convite público é emitido em etapa separada após salvar.
        </p>
      </div>
      <GlassPanel className={panel}>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <fieldset disabled={locked} className="flex flex-col gap-4 min-w-0">
            <SpatialField label="Título do evento">
              {({ id }) => <SpatialInput id={id} className={`${input} mt-1.5`} required maxLength={200} value={fields.title} onChange={(e) => set("title", e.target.value)} />}
            </SpatialField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SpatialField label="Início">
                {({ id }) => <SpatialInput id={id} className={`${input} mt-1.5`} required type="datetime-local" value={fields.startsAt} onChange={(e) => set("startsAt", e.target.value)} />}
              </SpatialField>
              <SpatialField label="Fim" error={dateRangeError ? "O fim deve ser igual ou posterior ao início." : undefined}>
                {({ id, describedBy, invalid }) => <SpatialInput id={id} className={`${input} mt-1.5`} type="datetime-local" aria-invalid={invalid} aria-describedby={describedBy} value={fields.endsAt} onChange={(e) => set("endsAt", e.target.value)} />}
              </SpatialField>
            </div>
            <SpatialField label="Local">
              {({ id }) => <SpatialInput id={id} className={`${input} mt-1.5`} required maxLength={300} value={fields.location} onChange={(e) => set("location", e.target.value)} />}
            </SpatialField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
              {(
                [
                  ["active", "Evento ativo", "Visível na agenda interna do gabinete."],
                  [
                    "publicRegistrationEnabled",
                    "Habilitar inscrição pública",
                    "Permite emitir um convite após salvar o evento.",
                  ],
                ] as const
              ).map(([field, label, help]) => (
                <div
                  key={field}
                  className="flex items-start gap-2.5 p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 border border-light-outline-variant dark:border-dark-outline-variant cursor-pointer"
                >
                  <div className="flex flex-col gap-1">
                    <SpatialCheckbox
                      label={label}
                      checked={fields[field]}
                      onChange={(e) => set(field, e.target.checked)}
                    />
                    <span className={`text-body-sm ${muted}`}>{help}</span>
                  </div>
                </div>
              ))}
            </div>
            <fieldset className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-md min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="font-headline text-title-md">
                  Referências privadas do gabinete
                </legend>
                <SpatialBadge tone="primary">
                  Privado • Nunca exibido no link público
                </SpatialBadge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <SpatialField label="Solicitante">
                  {({ id }) => <SpatialInput id={id} className={input} maxLength={300} value={fields.requester} onChange={(e) => set("requester", e.target.value)} />}
                </SpatialField>
              </div>
              <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                <SpatialMultiSelect
                  label="Responsável"
                  options={teamOptions}
                  value={fields.officeResponsible}
                  onChange={value => set("officeResponsible", value)}
                  disabled={teamQuery.isPending || teamQuery.isError}
                  variant="form"
                  placeholder="Pesquisar assessor responsável…"
                  help={teamQuery.isError ? "Não foi possível carregar a equipe." : "Selecione um ou mais assessores responsáveis."}
                />
                <SpatialMultiSelect
                  label="Assessores escalados"
                  options={teamOptions}
                  value={fields.assessors}
                  onChange={value => set("assessors", value)}
                  disabled={teamQuery.isPending || teamQuery.isError}
                  variant="form"
                  placeholder="Pesquisar assessor…"
                  help={teamQuery.isError ? "Não foi possível carregar a equipe." : "Equipe que participará do evento."}
                />
              </div>
              <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-2">
                <SpatialMultiSelect
                  label="Projetos de lei vinculados"
                  options={proposalOptions}
                  value={fields.amendmentReferences}
                  onChange={value => set("amendmentReferences", value)}
                  variant="form"
                  placeholder="Pesquisar por número, tipo ou ementa…"
                  help="Referências legislativas existentes do gabinete."
                />
                <SpatialMultiSelect
                  label="Propostas de emendas vinculadas"
                  options={budgetProposalOptions}
                  value={fields.budgetProposals.map(item => item.id)}
                  onChange={ids => set("budgetProposals", ids.map(id => {
                    const loaded = budgetProposalMap.get(id);
                    const existing = fields.budgetProposals.find(item => item.id === id);
                    return { id, amendment: loaded?.amendment ?? existing?.amendment ?? "" };
                  }))}
                  disabled={!access.hasPermission("orcamento.emendas.read") || budgetQuery.isError}
                  variant="form"
                  trigger="input"
                  autoFocus={false}
                  placeholder="Pesquisar por proposta, objeto ou beneficiário…"
                  help={budgetQuery.isError ? "Não foi possível carregar as propostas de emendas." : budgetQuery.isPending ? "Carregando propostas de emendas…" : "Selecione propostas autorizadas do gabinete."}
                />
              </div>
            </fieldset>
          </fieldset>
          {validation && !dateRangeError && <div id="event-validation"><SpatialAlert tone="error">{validation}</SpatialAlert></div>}
          <OperationFeedback operation={operation} />
          {operation.error && initial && !operation.pending && (
            <SpatialButton variant="outline" type="button" onClick={reloadRevision} className={button}>
              Recarregar mantendo rascunho
            </SpatialButton>
          )}
          <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap justify-end gap-2">
            <SpatialLinkButton href={initial ? `/eventos/detalhe?event=${eventId}` : "/eventos"} variant="outline">
              Voltar
            </SpatialLinkButton>
            <SpatialButton variant="primary"
              type="submit"
              disabled={locked || operation.errorReason === "REVISION_CONFLICT"}
              className={primary}
            >
              {operation.busy ? "Salvando…" : "Salvar evento"}
            </SpatialButton>
          </div>
        </form>
      </GlassPanel>
      <GlassPanel className="p-gutter-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5 max-w-prose">
          <h2 className="font-headline text-title-md">Convite público (etapa separada)</h2>
          <p className={`text-body-sm ${muted}`}>
            Salve o evento primeiro para emitir o convite. O vencimento será o início do evento.
          </p>
        </div>
        {initial ? (
          <SpatialLinkButton href={`/eventos/detalhe?event=${eventId}`} variant="outline">
            Configurar convite no painel
          </SpatialLinkButton>
        ) : (
          <SpatialButton variant="outline" type="button" className={button} disabled>
            Configurar convite no painel
          </SpatialButton>
        )}
      </GlassPanel>
    </div>
  );
}

export function DetalheEventoView() {
  const params = useSearchParams(),
    id = params.get("event"),
    access = useEventAccess();
  const query = useEventDetail(id);
  if (!query.allowed || !eventIdValid(id) || query.isPending || query.isError)
    return (
      <EventState
        allowed={query.allowed}
        id={id}
        loading={query.isPending}
        error={query.error}
        retry={query.refetch}
      />
    );
  const event = query.data!;
  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-gutter-lg min-w-0">
      <GlassPanel className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-mono-sm break-all px-2.5 py-0.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant">{event.id}</span>
            <Badge tone={event.active ? "secondary" : "neutral"}>
              {event.active ? "Ativo" : "Inativo"}
            </Badge>
            <Badge tone="primary">
              {event.publicRegistrationEnabled ? "Inscrição aberta" : "Inscrição fechada"}
            </Badge>
          </div>
          {access.hasPermission("politica.eventos.write") && (
            <SpatialLinkButton variant="outline" className={button} href={`/cadastro-evento?event=${id}`}>
              Editar
            </SpatialLinkButton>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="font-headline text-headline-lg break-words">{event.title}</h1>
          <div className={`flex flex-wrap gap-x-4 gap-y-1 text-body-sm ${muted}`}>
            <span className="inline-flex gap-1.5">
              <CalendarDays className="w-4 h-4" />
              {eventInterval(event.startsAt, event.endsAt)}
            </span>
            <span className="inline-flex gap-1.5">
              <MapPin className="w-4 h-4 shrink-0" />
              {event.location}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
          {access.hasPermission("politica.eventos.write") && (
            <SpatialLinkButton variant="primary" className={primary} href={`/portaria-checkin?event=${id}`} icon={<QrCode className="w-4 h-4" aria-hidden="true" />}>
              Portaria
            </SpatialLinkButton>
          )}
          {access.hasPermission("politica.eventos.ata.read") && (
            <SpatialLinkButton variant="outline" href={`/anotacoes-evento?event=${id}`} className={button}>
              Ata
            </SpatialLinkButton>
          )}
          {access.hasPermission("politica.fotos.read") && (
            <SpatialLinkButton variant="outline" href={`/acervo-fotos?event=${id}`} className={button} icon={<Camera className="w-4 h-4" aria-hidden="true" />}>
              Acervo
            </SpatialLinkButton>
          )}
          {access.hasPermission("politica.eventos.ata.read") && (
            <EventReportDownload key={event.id} eventId={event.id} />
          )}
        </div>
      </GlassPanel>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        {[
          [
            "Inscrições cumulativas (público)",
            event.registrationCount,
            "Total de inscrições registradas. Não confirma presença física nem identidade.",
          ],
          [
            "Check-ins internos (portaria)",
            event.checkInCount,
            "Presenças confirmadas pela equipe de portaria.",
          ],
        ].map(([label, count, description], i) => (
          <SpatialMetricCard
            key={String(label)}
            label={String(label)}
            value={<span className="tabular-nums">{count}</span>}
            detail={description}
            tone={i ? "secondary" : "primary"}
            className="min-w-0"
          />
        ))}
      </div>
      {event.registrationCount === 0 && event.checkInCount === 0 && (
        <SpatialEmptyState
          title="Evento sem movimentações"
          description="Ainda não há inscrições ou check-ins registrados para este evento."
          icon={<CalendarDays className="w-8 h-8" />}
        />
      )}
      {access.hasPermission("politica.eventos.write") && (
        <InviteForm key={`${event.id}:${event.revision}`} event={event} />
      )}
      <GlassPanel className="p-gutter-md md:p-gutter-lg flex flex-col gap-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-title-md">Campos privados do gabinete</h2>
          <Badge tone="primary">Uso interno restrito</Badge>
        </div>
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            ["Solicitante", event.requester],
            ["Responsável", event.officeResponsible],
            ["Assessores escalados", event.assessors],
            ["Projetos de lei vinculados", event.amendmentReferences],
          ].map(([label, value]) => (
            <div
              key={label}
              className="p-3 rounded bg-light-surface-variant/50 dark:bg-dark-surface-variant/50"
            >
              <dt className={`block text-label-sm ${muted}`}>{label}</dt>
              <dd className="text-body-sm mt-1 break-words">{value || "Não informado"}</dd>
            </div>
          ))}
        </dl>
        {!!event.amendmentReferences && <div className="flex flex-wrap gap-2">{splitSelection(event.amendmentReferences).map(reference => {
          const proposal = SELECTABLE_PROPOSICOES.find(item => item.numero === reference);
          const match = reference.match(/^(PL|PEC|PLP)\s+(\d+)\/(\d{4})$/i);
          const href = proposal && match ? `/pesquisa-legislativa?${new URLSearchParams({ view: "tracking", type: match[1], number: match[2], year: match[3] })}` : "/pesquisa-legislativa?view=tracking";
          return <SpatialLinkButton key={reference} href={href} variant="outline" className={button}>{reference} ↗ Ver no Legislativo</SpatialLinkButton>;
        })}</div>}
        {!!event.budgetProposals?.length && <div className="grid gap-2"><h3 className="font-headline text-title-md">Propostas das emendas</h3>{event.budgetProposals.map(link => {
          const detail = event.budgetProposalDetails?.find(item => item.id === link.id)?.current;
          return <article key={link.id} className="rounded bg-light-surface-variant/50 p-3 dark:bg-dark-surface-variant/50"><strong>{detail?.title ?? "Proposta indisponível"}</strong>{detail && <p>{detail.object} · {detail.beneficiary}</p>}<span>Emenda {link.amendment}</span> <SpatialLinkButton className="underline" variant="ghost" size="sm" href={`/emendas/${link.amendment}`}>Abrir emenda ↗</SpatialLinkButton></article>;
        })}</div>}
      </GlassPanel>
    </div>
  );
}
function InviteForm({ event }: { event: MandatoEvent }) {
  const { showToast } = useMandato();
  const expiresAt = new Date(event.startsAt).toISOString();
  const [receipt, setReceipt] = useState<EventReceipt | null>(null),
    [validation, setValidation] = useState<string | null>(null);
  const operation = useEventOperation((result) => {
    setReceipt(result);
  });
  const [expired, setExpired] = useState(false);
  const receiptExpiresAt = receipt?.expiresAt;
  useEffect(() => {
    let timeout: number;
    const update = () => {
      const remaining = Date.parse(expiresAt) - Date.now();
      setExpired(remaining <= 0);
      if (remaining > 0) timeout = window.setTimeout(update, Math.min(remaining, 2_147_483_647));
    };
    update();
    return () => window.clearTimeout(timeout);
  }, [expiresAt]);
  const link = event.active && event.publicRegistrationEnabled && !expired &&
    receipt?.token && receiptExpiresAt && Date.parse(receiptExpiresAt) > Date.now()
    ? `/inscricao-publica?token=${encodeURIComponent(receipt.token)}`
    : null;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (operation.busy || operation.pending) return;
    const time = Date.parse(expiresAt);
    if (time <= Date.now()) {
      setValidation("O horário de início do evento já passou.");
      return;
    }
    setValidation(null);
    setReceipt(null);
    await operation.run({
      action: "createInvite",
      eventId: event.id,
      operationId: generateOperationId(),
      expiresAt,
    });
  }
  return (
    <GlassPanel className={panel}>
      <div className="flex flex-col gap-0.5">
        <h2 className="font-headline text-title-md">Convite público e recibo de emissão</h2>
        <p className={`text-body-sm ${muted}`}>
          O convite vence automaticamente na data e hora de início do evento. O link e o QR ficam disponíveis após a emissão. Uma nova revisão do evento invalida o convite anterior.
        </p>
      </div>
      {!event.active || !event.publicRegistrationEnabled ? (
        <p className={`text-body-sm ${muted}`}>
          Ative o evento e a inscrição pública para emitir um convite.
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <SpatialField label="Vencimento do convite" help="O convite vence automaticamente no início do evento.">
                {({ id, describedBy }) => (
                  <SpatialInput
                    id={id}
                    type="datetime-local"
                    value={localDate(expiresAt)}
                    readOnly
                    aria-describedby={describedBy}
                    mono
                  />
                )}
              </SpatialField>
            </div>
            <div className="md:col-span-7 flex flex-wrap gap-2">
              <SpatialButton variant="primary" disabled={operation.busy || !!operation.pending || expired || Date.parse(expiresAt) <= Date.now()} className={primary}>
                {operation.busy ? "Emitindo…" : "Emitir convite"}
              </SpatialButton>
              <SpatialButton variant="outline"
                type="button"
                disabled={!link}
                className={button}
                onClick={async () => {
                  if (link)
                    try {
                      await navigator.clipboard.writeText(new URL(link, location.origin).href);
                      showToast("Link público copiado.", "success");
                    } catch {
                      setValidation("Não foi possível copiar. Use o link da página pública.");
                    }
                }}
              >
                Copiar link público
              </SpatialButton>
            </div>
          </div>
          {validation && <SpatialAlert tone="error" title="Não foi possível emitir o convite">{validation}</SpatialAlert>}
          <OperationFeedback operation={operation} />
          {link && (
            <div className="p-3 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container flex flex-wrap items-center justify-between gap-3">
              <span className="text-body-sm break-all">
                Recibo: {receipt!.operationId} · Válido até {dateLabel(receipt!.expiresAt ?? null)}
              </span>
              <SpatialLinkButton href={link} variant="ghost" size="sm" className="underline text-label-sm">
                Abrir página pública
              </SpatialLinkButton>
            </div>
          )}
          {link && <RegistrationQr key={link} link={link} eventId={event.id} />}
          {expired && (
            <div role="status" className="rounded bg-light-tertiary-container dark:bg-dark-tertiary-container p-3 flex items-center gap-2 text-body-sm text-light-on-tertiary-container dark:text-dark-on-tertiary-container">
              <QrCode className="w-4 h-4 shrink-0" /> O horário de início do evento já passou. A emissão de convites está encerrada.
            </div>
          )}
        </form>
      )}
    </GlassPanel>
  );
}

function RegistrationQr({ link, eventId }: { link: string; eventId: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    import("qrcode")
      .then(({ toDataURL }) => toDataURL(new URL(link, location.origin).href, {
        width: 768, margin: 4, errorCorrectionLevel: "M",
      }))
      .then((value) => { if (active) setQr(value); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [link]);
  return (
    <div className="rounded-lg bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 p-gutter-md border border-light-outline-variant dark:border-dark-outline-variant flex flex-col sm:flex-row items-center gap-gutter-md min-w-0">
      {failed ? <Feedback>Não foi possível gerar o QR. O link público continua disponível.</Feedback> : qr ? (
        <>
          <div className="p-4 rounded-md bg-white border border-light-outline-variant shadow-soft-btn shrink-0 max-w-full">
            {/* The white quiet zone is part of the scannable QR. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR Code de inscrição pública do evento" width={192} height={192} className="block max-w-full h-auto bg-white" />
          </div>
          <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-2.5 min-w-0">
            <span className="font-headline text-label-lg">QR de inscrição</span>
            <p className={`text-body-sm ${muted}`}>Código público de inscrição para impressão, telão ou compartilhamento enquanto o convite estiver vigente.</p>
            <a className={button} href={qr} download={`inscricao-evento-${eventId}.png`}>
              <Download className="w-4 h-4" /> Baixar QR de inscrição
            </a>
          </div>
        </>
      ) : <LoadingIndicator compact>Gerando QR de inscrição…</LoadingIndicator>}
    </div>
  );
}

function EventReportDownload({ eventId }: { eventId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const mounted = useRef(false);
  const pending = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  async function download() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    setReady(false);
    try {
      const pdf = await exportEventReport(eventId);
      if (!mounted.current) return;
      const url = URL.createObjectURL(pdf);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `relatorio-pos-evento-${eventId}.pdf`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setReady(true);
    } catch (cause) {
      if (mounted.current) setError(
        cause instanceof BackendCallableError && ["failed-precondition", "resource-exhausted"].includes(cause.code)
          ? cause.message
          : cause instanceof BackendCallableError && !cause.isUncertain
            ? eventError(cause)
            : "Não foi possível baixar o relatório. Tente novamente.",
      );
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <>
      <SpatialButton variant="outline" type="button" className={button} disabled={busy} onClick={download}>
        <Download className="w-4 h-4" />
        Baixar relatório pós-evento
      </SpatialButton>
      {busy && <LoadingIndicator compact>Gerando relatório pós-evento em PDF…</LoadingIndicator>}
      {error && (
        <SpatialAlert tone="error" title="Não foi possível baixar o relatório" action={<SpatialButton variant="outline" type="button" onClick={download}>Tentar novamente</SpatialButton>}>
          {error}
        </SpatialAlert>
      )}
      {ready && (
        <SpatialAlert tone="success" title="Relatório preparado">
          <CheckCircle2 className="w-4 h-4 inline mr-1" aria-hidden="true" /> Relatório pós-evento em PDF preparado para download.
        </SpatialAlert>
      )}
    </>
  );
}

const kinds = { text: "Texto", agenda: "Pauta", follow_up: "Encaminhamento" } as const;
export function AnotacoesEventoView() {
  const params = useSearchParams(),
    eventId = params.get("event"),
    access = useEventAccess("politica.eventos.ata.read");
  const after = params.get("after"),
    trail = params.get("trail")?.split(",") ?? [];
  const query = useQuery({
    queryKey: ["mandato-events", "minutes", eventId, after],
    queryFn: () => eventPage<MinuteBlock>("listMinuteBlocks", after, eventId!),
    enabled: access.allowed && eventIdValid(eventId),
    staleTime: 15_000,
    gcTime: 60_000,
  });
  if (!access.allowed || !eventIdValid(eventId))
    return <EventState allowed={access.allowed} id={eventId} />;
  return (
    <MinutesEditor
      key={eventId}
      eventId={eventId}
      query={query}
      after={after}
      trail={trail}
      canWrite={access.hasPermission("politica.eventos.ata.write")}
    />
  );
}
function MinutesEditor({
  eventId,
  query,
  after,
  trail,
  canWrite,
}: {
  eventId: string;
  query: ReturnType<typeof useQuery<import("@/lib/backend/events").EventPage<MinuteBlock>>>;
  after: string | null;
  trail: string[];
  canWrite: boolean;
}) {
  const client = useQueryClient();
  const [text, setText] = useState(""),
    [kind, setKind] = useState<MinuteBlock["kind"]>("follow_up"),
    [completed, setCompleted] = useState(false),
    [editing, setEditing] = useState<MinuteBlock | null>(null),
    [message, setMessage] = useState<string | null>(null);
  const operation = useEventOperation(async () => {
    setText("");
    setEditing(null);
    setCompleted(false);
    setMessage("Bloco confirmado na ata.");
    void client.invalidateQueries({ queryKey: ["mandato-events", "minutes", eventId] });
  });
  const locked = operation.busy || !!operation.pending;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || locked || operation.errorReason === "REVISION_CONFLICT") return;
    setMessage(null);
    await operation.run({
      action: "saveMinuteBlock",
      eventId,
      blockId: editing?.id ?? generateOperationId(),
      operationId: generateOperationId(),
      expectedRevision: editing?.revision ?? 0,
      fields: { kind, text: text.trim(), completed },
    });
  }
  async function reload() {
    const refreshed = await query.refetch();
    if (refreshed.isError || !refreshed.data) {
      setMessage("A releitura falhou. Seu rascunho permanece preservado.");
      return;
    }
    if (editing) {
      const current = refreshed.data.items.find((block) => block.id === editing.id);
      if (!current) {
        setMessage(
          "O bloco não está disponível nesta página. O rascunho permanece preservado; não foi atualizado para outra revisão.",
        );
        return;
      }
      setEditing(current);
    }
    operation.clearError();
    setMessage("Dados relidos. Seu texto foi preservado; confira antes de salvar.");
  }
  if (
    query.error instanceof BackendCallableError &&
    ["unauthenticated", "permission-denied"].includes(query.error.code)
  )
    return <Feedback>{eventError(query.error)}</Feedback>;
  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-gutter-md min-w-0">
      <GlassPanel className="p-gutter-md flex flex-col gap-1 min-w-0">
        <h1 className="font-headline text-headline-lg">Anotações e Encaminhamentos do Evento</h1>
        <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm ${muted}`}>
          <span className="font-mono text-mono-sm break-all">{eventId}</span>
          <span>Ata privada · autoria e revisão por bloco</span>
        </div>
      </GlassPanel>
      {canWrite ? (
        <GlassPanel className="p-gutter-md flex flex-col gap-3 min-w-0">
          <form onSubmit={submit} className="flex flex-col gap-3">
            <fieldset disabled={locked} className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className={`text-label-sm inline-flex items-center gap-2 ${muted}`}>
                  Tipo do registro
                  <select
                    className={input.replace("w-full", "w-auto").replace("py-2", "py-1.5")}
                    value={kind}
                    onChange={(e) => setKind(e.target.value as MinuteBlock["kind"])}
                  >
                    {Object.entries(kinds).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <span className={`text-label-sm ${muted}`}>
                  {editing ? `Editando revisão ${editing.revision}` : "Novo registro"}
                </span>
              </div>
              <label className={`text-label-sm ${muted}`}>
                Texto do bloco
                <textarea
                  className={`${input} mt-1.5`}
                  rows={3}
                  maxLength={10000}
                  required
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>

            </fieldset>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <label className="mr-auto inline-flex items-center gap-2 px-2.5 py-1.5 rounded bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 atomic-border text-label-sm focus-within:outline-2 focus-within:outline-current">
                <input type="checkbox" disabled={locked} checked={completed} onChange={(e) => setCompleted(e.target.checked)} />
                Concluído
              </label>
              {editing && (
                <SpatialButton variant="outline"
                  type="button"
                  disabled={locked}
                  className={button}
                  onClick={() => {
                    setEditing(null);
                    setText("");
                    setCompleted(false);
                    operation.clearError();
                  }}
                >
                  Cancelar edição
                </SpatialButton>
              )}
              <SpatialButton variant="primary"
                disabled={locked || !text.trim() || operation.errorReason === "REVISION_CONFLICT"}
                className={primary}
              >
                {operation.busy ? "Salvando…" : editing ? "Salvar alteração" : "Inserir bloco"}
              </SpatialButton>
            </div>
          </form>
          <OperationFeedback operation={operation} />
          {operation.error && !operation.pending && (
            <SpatialButton variant="outline" type="button" className={button} onClick={reload}>
              Recarregar mantendo rascunho
            </SpatialButton>
          )}
          {message && (
            <p role="status" className={`text-body-sm ${muted}`}>
              {message}
            </p>
          )}
        </GlassPanel>
      ) : (
        <GlassPanel className={panel}>
          <p className={`text-body-sm ${muted}`}>
            Seu perfil possui acesso somente de leitura à ata.
          </p>
        </GlassPanel>
      )}
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Feedback retry={query.refetch}>{eventError(query.error)}</Feedback>
      ) : (
        <>
          <section aria-label="Registros da ata" className="flex flex-col gap-3">
            {query.data!.items.length ? (
              query.data!.items.map((block) => (
                <MinuteRow
                  key={block.id}
                  block={block}
                  eventId={eventId}
                  canWrite={canWrite}
                  locked={locked}
                  onReload={query.refetch}
                  onEdit={() => {
                    setEditing(block);
                    setText(block.text);
                    setKind(block.kind);
                    setCompleted(block.completed);
                    setMessage(null);
                    operation.clearError();
                  }}
                />
              ))
            ) : (
              <GlassPanel className={panel}>
                <h2 className="font-headline text-headline-md">Ata sem registros</h2>
                <p className={`text-body-md ${muted}`}>
                  Nenhum tópico foi lançado para este evento neste recorte.
                </p>
              </GlassPanel>
            )}
          </section>
          <Pagination
            next={query.data!.nextAfterId}
            base={`/anotacoes-evento?event=${eventId}`}
            after={after}
            trail={trail}
            label="Paginação da ata"
          />
        </>
      )}
    </div>
  );
}

function MinuteRow({
  block,
  eventId,
  canWrite,
  locked,
  onEdit,
  onReload,
}: {
  block: MinuteBlock;
  eventId: string;
  canWrite: boolean;
  locked: boolean;
  onEdit: () => void;
  onReload: () => Promise<{ isError: boolean }>;
}) {
  const client = useQueryClient();
  const operation = useEventOperation(() => {
    void client.invalidateQueries({ queryKey: ["mandato-events", "minutes", eventId] });
  });
  const disabled =
    locked ||
    operation.busy ||
    !!operation.pending ||
    operation.errorReason === "REVISION_CONFLICT";
  async function toggle(completed: boolean) {
    await operation.run({
      action: "saveMinuteBlock",
      eventId,
      blockId: block.id,
      operationId: generateOperationId(),
      expectedRevision: block.revision,
      fields: { kind: block.kind, text: block.text, completed },
    });
  }
  async function reload() {
    const result = await onReload();
    if (!result.isError) operation.clearError();
  }
  return (
    <GlassPanel className="p-gutter-md flex flex-col gap-2.5 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5 flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={block.kind === "follow_up" ? "primary" : "neutral"}>
              {kinds[block.kind]}
            </Badge>
            <span className={`text-label-sm break-all ${muted}`} title={`Atualização: ${block.updatedByUid} · ${dateLabel(block.updatedAt)}`}>
              Por {block.authorUid} · Revisão {block.revision}
            </span>
          </div>
          <p
            className={`text-body-sm whitespace-pre-wrap break-words ${block.completed ? "line-through opacity-70" : ""}`}
          >
            {block.text}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 atomic-border focus-within:outline-2 focus-within:outline-current">
            <input
              type="checkbox"
              checked={block.completed}
              disabled={!canWrite || disabled}
              onChange={(e) => toggle(e.target.checked)}
            />
            <span className="text-label-sm">Concluído</span>
          </label>
          {canWrite && (
            <SpatialButton variant="outline"
              type="button"
              className={button}
              disabled={disabled}
              onClick={onEdit}
              aria-label="Editar bloco"
            >
              Editar
            </SpatialButton>
          )}
        </div>
      </div>
      <OperationFeedback operation={operation} />
      {operation.errorReason === "REVISION_CONFLICT" && (
        <SpatialButton variant="outline" type="button" className={`${button} self-start`} onClick={reload}>
          Recarregar bloco
        </SpatialButton>
      )}
    </GlassPanel>
  );
}

export function InscricaoPublicaView({ token: pathToken }: { token?: string } = {}) {
  const { darkMode, toggleDarkMode } = useMandato();
  const params = useSearchParams(),
    token = pathToken || params.get("token") || params.get("convite") || "",
    management = params.get("gestao");
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token);
  const query = useQuery({
    queryKey: ["public-event", token],
    queryFn: () => readPublicEvent(token),
    enabled: valid && !management,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const publicError = query.error instanceof BackendCallableError ? query.error : null;
  const unavailableState = publicError?.code === "failed-precondition"
    ? "permission"
    : publicError?.code === "not-found"
      ? "empty"
      : "error";
  return (
    <div className="px-2 md:px-4 flex justify-center">
      <div className="flex flex-col frosted-screen-container public-event-registration">
        <header className="sticky top-0 z-30 h-14 bg-light-surface/90 dark:bg-dark-surface/90 backdrop-blur-md border-b border-light-outline-variant dark:border-dark-outline-variant px-gutter-md flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded prime-gradient event-primary flex items-center justify-center shadow-soft-btn shrink-0">
              <CalendarDays className="w-5 h-5" />
            </span>
            <div className="flex flex-col min-w-0">
              <span className="font-headline text-title-md leading-none truncate">Inscrição em Evento Público</span>
              <span className={`text-label-sm leading-none mt-0.5 ${muted}`}>Canal Público de Participação</span>
            </div>
          </div>
          <SpatialButton
            variant="outline"
            type="button"
            aria-label={darkMode ? "Ativar modo claro" : "Ativar modo escuro"}
            aria-pressed={darkMode}
            onClick={toggleDarkMode}
            className={`${button} w-8 h-8 !p-0 shrink-0`}
          >
            {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </SpatialButton>
        </header>
        <main className="flex-1 p-gutter-md flex flex-col gap-gutter-md min-w-0">
          {management ? (
            <PublicManagement token={management} />
          ) : !valid ? (
            <Feedback>Convite inválido. Use o endereço fornecido pela organização.</Feedback>
          ) : query.isPending ? (
            <Loading />
          ) : query.isError ? (
            unavailableState === "empty" ? (
              <SpatialEmptyState
                icon={<CalendarDays className="w-6 h-6" />}
                title="Nenhum evento público ativo"
                description="Este link não possui evento disponível para inscrição no momento."
              />
            ) : unavailableState === "permission" ? (
              <SpatialAlert tone="warning" title="Inscrições encerradas ou convite expirado">
                O prazo deste convite público expirou ou as inscrições foram fechadas pela organização.
              </SpatialAlert>
            ) : (
              <Feedback retry={query.refetch}>
                Não foi possível carregar o evento. Tente novamente em instantes.
              </Feedback>
            )
          ) : (
            <PublicRegistration key={token} token={token} event={query.data!} />
          )}
        </main>
        <footer className="px-gutter-md py-3 text-center border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/85 dark:bg-dark-surface/85">
          <span className={`text-label-sm ${muted}`}>
            Canal Público de Inscrição • Proteção LGPD
          </span>
        </footer>
      </div>
    </div>
  );
}
function PublicManagement({ token }: { token: string }) {
  const [busy, setBusy] = useState(false),
    [activeAction, setActiveAction] = useState<"withdrawRegistration" | "revokeConsent" | null>(null),
    [status, setStatus] = useState<string | null>(null),
    [error, setError] = useState<string | null>(null);
  async function manage(action: "withdrawRegistration" | "revokeConsent") {
    if (busy) return;
    setBusy(true);
    setActiveAction(action);
    setError(null);
    try {
      const result = await eventsCall<{ version: number; status: string }>(action, {
        token,
        ...(action === "revokeConsent" ? { purposes: ["whatsapp", "email", "photos"] } : {}),
      });
      if (
        result?.version !== 1 ||
        result.status !== (action === "withdrawRegistration" ? "withdrawn" : "revoked")
      )
        throw new BackendCallableError("internal", "Recibo incompatível.", null, true);
      setStatus(result.status);
    } catch (issue) {
      setError(eventError(issue));
    } finally {
      setBusy(false);
      setActiveAction(null);
    }
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(token))
    return <Feedback>Comprovante de gestão inválido.</Feedback>;
  return (
    <GlassPanel className={panel}>
      <h1 className="font-headline text-headline-lg">Gerenciar inscrição</h1>
      <p className={`text-body-sm ${muted}`}>
        Este comprovante permite cancelar a participação ou revogar consentimentos opcionais.
        Preserve o endereço para usar novamente.
      </p>
      {status && (
        <p role="status" className="text-body-sm">
          {status === "withdrawn" ? "Inscrição cancelada." : "Consentimentos opcionais revogados."}
        </p>
      )}
      {error && <Feedback>{error}</Feedback>}
      <div className="flex flex-wrap gap-2">
        <SpatialButton variant="outline"
          className={button}
          loading={activeAction === "revokeConsent"}
          loadingText="Revogando…"
          disabled={busy || status === "withdrawn" || status === "revoked"}
          onClick={() => manage("revokeConsent")}
        >
          Revogar consentimentos opcionais
        </SpatialButton>
        <SpatialButton variant="destructive"
          className={button}
          loading={activeAction === "withdrawRegistration"}
          loadingText="Cancelando…"
          disabled={busy || status === "withdrawn"}
          onClick={() => manage("withdrawRegistration")}
        >
          Cancelar inscrição
        </SpatialButton>
      </div>
    </GlassPanel>
  );
}

function PublicRegistration({ token, event }: { token: string; event: PublicEvent }) {
  const [fields, setFields] = useState({
    name: "",
    phone: "",
    email: "",
    municipality: "",
    organization: "",
    topic: "",
  });
  const [consents, setConsents] = useState({
    participation: false,
    whatsapp: false,
    email: false,
    photos: false,
  });
  const [busy, setBusy] = useState(false),
    [activeAction, setActiveAction] = useState<"withdrawRegistration" | "revokeConsent" | null>(null),
    [error, setError] = useState<string | null>(null),
    [result, setResult] = useState<RegistrationResult | null>(null),
    [pending, setPending] = useState<Record<string, unknown> | null>(null),
    [revoked, setRevoked] = useState(false);
  const locked = busy || !!pending;
  async function register(command: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setPending(command);
    try {
      const saved = parseRegistrationResult(
        await eventsCall("registerPublic", command),
        command.registrationId,
      );
      setResult(saved);
      setPending(null);
    } catch (issue) {
      if (!(issue instanceof BackendCallableError) || !issue.isUncertain) setPending(null);
      setError(eventError(issue));
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (locked) return;
    const phone = fields.phone.replace(/[\s().-]/g, "");
    if (!fields.name.trim() || !consents.participation) return;
    const contactError = validatePublicContact(phone, fields.email.trim(), consents);
    if (contactError) {
      setError(contactError);
      return;
    }
    const payload: Record<string, unknown> = {
      token,
      registrationId: generateOperationId(),
      name: fields.name.trim(),
      consentVersion: event.consentPolicy.version,
      consents: { ...consents },
    };
    for (const [k, value] of Object.entries({ ...fields, phone })) {
      if (k !== "name" && value.trim()) payload[k] = value.trim();
    }
    await register(payload);
  }
  async function manage(action: "withdrawRegistration" | "revokeConsent") {
    if (!result || busy) return;
    setBusy(true);
    setActiveAction(action);
    setError(null);
    try {
      const saved = await eventsCall<{ version: number; status: string }>(action, {
        token: result.managementToken,
        ...(action === "revokeConsent" ? { purposes: ["whatsapp", "email", "photos"] } : {}),
      });
      if (
        saved?.version !== 1 ||
        saved.status !== (action === "withdrawRegistration" ? "withdrawn" : "revoked")
      )
        throw new BackendCallableError("internal", "Recibo incompatível.", null, true);
      if (action === "withdrawRegistration") setResult({ ...result, status: "withdrawn" });
      else setRevoked(true);
    } catch (issue) {
      setError(eventError(issue));
    } finally {
      setBusy(false);
      setActiveAction(null);
    }
  }
  return (
    <>
      <GlassPanel className="p-gutter-md flex flex-col gap-2.5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone="primary">Inscrição aberta</Badge>
          <span className={`font-mono text-mono-sm tabular-nums ${muted}`}>
            {eventInterval(event.startsAt, event.endsAt)}
          </span>
        </div>
        <h1 className="font-headline text-headline-md break-words">{event.title}</h1>
        <p className={`text-body-sm inline-flex items-center gap-1.5 ${muted}`}>
          <MapPin className="w-4 h-4 shrink-0" />{event.location}
        </p>
        <div className={`mt-1 p-2.5 rounded bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 text-body-sm ${muted}`}>
          <strong className="text-light-on-surface dark:text-dark-on-surface">Política de inscrição e privacidade:</strong>{" "}
          A inscrição não confirma presença física nem identidade. Seus dados são tratados conforme os consentimentos marcados abaixo.
        </div>
      </GlassPanel>
      {result ? (
        <GlassPanel className={panel}>
          <CheckCircle2 className="w-9 h-9 text-light-secondary dark:text-dark-secondary" />
          <h2 className="font-headline text-headline-md">
            {result.status === "withdrawn" ? "Inscrição cancelada" : "Inscrição registrada"}
          </h2>
          <p className={`text-body-sm ${muted}`}>
            A inscrição não confirma presença física nem identidade. O contato informado não foi
            verificado.
          </p>
          <p className="font-mono text-mono-sm break-all">Código: {result.registrationId}</p>
          <SpatialLinkButton
            variant="ghost"
            size="sm"
            className="self-start !px-0 !py-0 underline"
            href={`/inscricao-publica?gestao=${encodeURIComponent(result.managementToken)}`}
          >
            Abrir comprovante de gestão
          </SpatialLinkButton>
          {result.status !== "withdrawn" && (
            <div className="flex flex-wrap gap-2">
              <SpatialButton variant="outline"
                className={button}
                loading={activeAction === "revokeConsent"}
                loadingText="Revogando…"
                disabled={busy || revoked}
                onClick={() => manage("revokeConsent")}
              >
                Revogar consentimentos opcionais
              </SpatialButton>
              <SpatialButton variant="destructive"
                className={button}
                loading={activeAction === "withdrawRegistration"}
                loadingText="Cancelando…"
                onClick={() => manage("withdrawRegistration")}
              >
                Cancelar inscrição
              </SpatialButton>
            </div>
          )}
          {revoked && (
            <p role="status" className="text-body-sm">
              Consentimentos opcionais revogados.
            </p>
          )}
        </GlassPanel>
      ) : (
        <GlassPanel className="p-gutter-md flex flex-col gap-3 min-w-0">
          <form onSubmit={submit} className="flex flex-col gap-3">
            <h2 className="font-headline text-title-md">Dados da inscrição</h2>
            <fieldset disabled={locked} className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
              <legend className="sr-only">Dados da inscrição</legend>
              {(
                [
                  ["name", "Nome completo", "text", 200],
                  ["phone", "Telefone (opcional)", "tel", 16],
                  ["email", "E-mail (opcional)", "email", 254],
                  ["municipality", "Município (opcional)", "text", 150],
                  ["organization", "Instituição (opcional)", "text", 200],
                  ["topic", "Pauta (opcional)", "text", 150],
                ] as const
              ).map(([key, label, type, max]) => (
                <SpatialField
                  key={key}
                  label={label}
                  className={`${key === "name" || key === "topic" ? "sm:col-span-2" : ""} ${muted}`}
                >
                  {({ id, describedBy }) => (
                    <SpatialInput
                      id={id}
                      aria-describedby={describedBy}
                      required={key === "name"}
                      type={type}
                      maxLength={max}
                      value={fields[key]}
                      className={input}
                      onChange={(e) =>
                        setFields((previous) => ({ ...previous, [key]: e.target.value }))
                      }
                    />
                  )}
                </SpatialField>
              ))}
              <fieldset disabled={locked} className="sm:col-span-2 flex flex-col gap-2">
                <legend className="text-label-sm pt-2 mb-1 border-t border-light-outline-variant dark:border-dark-outline-variant">
                  Consentimentos (LGPD)
                </legend>
                {(["participation", "whatsapp", "email", "photos"] as const).map((key) => (
                  <div key={key} className={`p-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant ${key === "participation" ? "bg-light-primary-container/40 dark:bg-dark-primary-container/40" : "bg-light-surface-variant/40 dark:bg-dark-surface-variant/40"} ${muted}`}>
                    <SpatialCheckbox
                      required={key === "participation"}
                      checked={consents[key]}
                      onChange={(e) =>
                        setConsents((previous) => ({ ...previous, [key]: e.target.checked }))
                      }
                      label={<span className="text-body-sm">{event.consentPolicy[key]}{" "}{key === "participation" ? "(obrigatório)" : "(opcional)"}</span>}
                    />
                  </div>
                ))}
              </fieldset>
            </fieldset>
            <p className={`text-body-sm ${muted}`}>
              A inscrição não confirma presença física nem identidade.
            </p>
            <SpatialButton
              variant="primary"
              type="submit"
              className={`${primary} w-full !py-3 !text-label-lg`}
              loading={busy}
              loadingText="Registrando…"
              disabled={!!pending || !consents.participation}
            >
              Registrar inscrição
            </SpatialButton>
          </form>
        </GlassPanel>
      )}
      {error && <Feedback>{error}</Feedback>}
      {pending && !busy && (
        <SpatialButton variant="outline" className={button} onClick={() => register(pending)}>
          Repetir mesma inscrição
        </SpatialButton>
      )}
    </>
  );
}
