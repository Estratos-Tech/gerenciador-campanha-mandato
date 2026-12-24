"use client";
import { SpatialButton } from "@/design-system";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  Mail,
  MessageCircle,
  RefreshCw,
} from "lucide-react";
import { ProgramDetailsDialog } from "./screens/ProgramDetailsDialog";
import {
  alertPreviewPage,
  type PreviewFeed,
} from "../../../functions/src/amendment-card/alert-preview";
import { DropdownPanel } from "./ui/DropdownPanel";
import {
  Badge,
  CursorCard,
  GlassPanel,
  Modal,
  PageHeader,
} from "./ui/SpatialPrimitives";
import { SpatialPagination } from "./ui/SpatialPagination";
import { LoadingIndicator } from "./ui/LoadingIndicator";
import {
  alertTypes,
  deliveryStates,
  alertLink,
  alertRequest,
  alertFeedOptions,
  deliveryScope,
  normalizeAlert,
  useAlertAccess,
  useAlertSummary,
  useAlertFeeds,
  useAlertPages,
  type AlertEvent,
  type AlertOrigin,
} from "@/lib/backend/alerts";
import { callCallable, generateOperationId } from "@/lib/backend/callables";
import { useMandato } from "./MandatoProvider";
import { useIntentPrefetch } from "./useIntentPrefetch";

const button =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded atomic-border bg-light-surface-variant/60 px-3 py-2 text-label-sm dark:bg-dark-surface-variant focus-visible:outline-2 focus-visible:outline-light-primary disabled:opacity-50";
const control =
  "min-h-10 min-w-0 w-full rounded atomic-border bg-light-surface/75 p-2 text-body-sm dark:bg-dark-surface-variant";
const stamp = (at: string | null) =>
  at ? new Date(at).toLocaleString("pt-BR") : "Data não informada";
const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Origem temporariamente indisponível.";
const safeUrl = (value: string | undefined) => {
  try {
    const url = new URL(value!);
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
};

function useDialogFocus(open: boolean, label: string) {
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = Array.from(
      document.querySelectorAll<HTMLElement>('[role="dialog"]'),
    ).find((node) => node.getAttribute("aria-label") === label);
    if (!dialog) return;
    dialog
      .querySelector<HTMLElement>(
        "button:not([disabled]),select:not([disabled]),input:not([disabled])",
      )
      ?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const elements = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          "button:not([disabled]),select:not([disabled]),input:not([disabled]),a[href]",
        ),
      ).filter((node) => node.getClientRects().length);
      if (!elements.length) return;
      if (event.shiftKey && document.activeElement === elements[0]) {
        event.preventDefault();
        elements.at(-1)?.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === elements.at(-1)
      ) {
        event.preventDefault();
        elements[0].focus();
      }
    };
    dialog.addEventListener("keydown", trap);
    return () => {
      dialog.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, [open, label]);
}

export function AlertCard({
  event,
  read,
  busy = false,
  open,
  children,
  selected = false,
}: {
  event: AlertEvent;
  read?: () => void;
  busy?: boolean;
  open?: () => void;
  children?: ReactNode;
  selected?: boolean;
}) {
  const { hasPermission } = useMandato();
  const Icon =
    event.origin === "deliveries"
      ? event.channel === "email"
        ? Mail
        : MessageCircle
      : AlertTriangle;
  return (
    <div
      id={`alert-${event.origin}-${event.id}`}
      tabIndex={-1}
      className={
        selected
          ? "scroll-mt-28 rounded-lg ring-2 ring-light-primary dark:ring-dark-primary"
          : "scroll-mt-28"
      }
    >
      <CursorCard className="flex flex-col gap-4 p-gutter-md sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Icon
            aria-hidden="true"
            size={20}
            className={`mt-1 shrink-0 ${event.status === "failed" ? "text-light-error dark:text-dark-error" : "text-light-primary dark:text-dark-primary"}`}
          />
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{alertTypes[event.origin]}</Badge>
              {event.code && (
                <span className="font-mono text-mono-sm">{event.code}</span>
              )}
              <Badge
                tone={
                  event.historical
                    ? "neutral"
                    : event.read
                      ? "secondary"
                      : "primary"
                }
              >
                {event.historical
                  ? "Histórico anterior"
                  : event.read
                    ? event.origin === "deliveries"
                      ? "Revisado"
                      : "Lido"
                    : event.origin === "deliveries"
                      ? "Não revisado"
                      : "Não lido"}
              </Badge>
              {event.test && <Badge>Teste</Badge>}
            </div>
            <h3 className="break-words font-semibold text-body-md">
              {event.title}
            </h3>
            {event.description && (
              <p className="whitespace-pre-line break-words text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {event.description}
              </p>
            )}
            {event.status && (
              <Badge
                tone={
                  ["failed", "delivery_unknown"].includes(event.status)
                    ? "error"
                    : "neutral"
                }
              >
                {deliveryStates[event.status] || event.status}
              </Badge>
            )}
            <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <time dateTime={event.at ?? undefined}>{stamp(event.at)}</time>
              {event.recipient && ` · ${event.recipient}`}
            </p>
            {event.origin === "deliveries" && (
              <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {event.tenantId
                  ? `Gabinete: ${event.tenantId}`
                  : "Sem gabinete identificado · visão global"}
                {event.status === "accepted"
                  ? " · O provedor aceitou o envio; recebimento ainda não confirmado."
                  : ""}
                {event.errorCode && ` · ${event.errorCode}`}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 sm:max-w-64 sm:justify-end">
          {open && (
            <SpatialButton variant="outline" type="button" className={button} onClick={open}>
              Ver detalhes
            </SpatialButton>
          )}
          {event.origin === "amendments" && event.code && (
            <Link
              className={button}
              href={`/detalhe-emenda?codigo=${encodeURIComponent(event.code)}`}
            >
              Abrir emenda
            </Link>
          )}
          {event.origin === "legislative" && event.monitorId && hasPermission("legislativo.monitores.manage") && (
            <Link className={button} href={`/monitoramento-legislativo?monitor=${encodeURIComponent(event.monitorId)}`}>
              Abrir monitor
            </Link>
          )}
          {safeUrl(event.url) && (
            <a
              className={button}
              href={safeUrl(event.url)}
              target="_blank"
              rel="noreferrer"
            >
              Fonte original
            </a>
          )}
          {!event.read && !event.historical && read && (
            <SpatialButton variant="outline"
              type="button"
              className={button}
              disabled={busy}
              onClick={read}
            >
              {busy
                ? "Registrando…"
                : event.origin === "deliveries"
                  ? "Marcar como revisado"
                  : "Marcar como lido"}
            </SpatialButton>
          )}
          {children}
        </div>
      </CursorCard>
    </div>
  );
}

export function AlertBell() {
  const [open, setOpen] = useState(false),
    summary = useAlertSummary();
  const data = useAlertFeeds(open ? summary.origins : []);
  const client = useQueryClient();
  const { authReady, accessLoading, accessError, sessionRevoked } = useMandato();
  const scopeKey = JSON.stringify([summary.scope, summary.origins]);
  const currentScope = useRef(scopeKey);
  currentScope.current = scopeKey;
  const preparation = useRef({
    generation: 0,
    pages: new Map<AlertOrigin, { updatedAt: number; expiresAt: number }>(),
  });
  const intent = useIntentPrefetch(authReady && !accessLoading && !accessError && !sessionRevoked && summary.origins.length > 0);
  useEffect(() => {
    preparation.current = { generation: preparation.current.generation + 1, pages: new Map() };
    return intent.cancel;
  }, [scopeKey]);

  function preparePreview() {
    if (open) return;
    intent.prepare(() => {
      if (currentScope.current !== scopeKey) return;
      const generation = preparation.current.generation;
      for (const origin of summary.origins) {
        const options = alertFeedOptions(summary.scope, summary.platform, origin);
        if (client.getQueryData(options.queryKey) !== undefined) continue;
        void client.fetchInfiniteQuery(options).then(() => {
          const state = client.getQueryState(options.queryKey);
          if (currentScope.current === scopeKey && generation === preparation.current.generation && state) {
            preparation.current.pages.set(origin, { updatedAt: state.dataUpdatedAt, expiresAt: Date.now() + 10_000 });
          }
        }).catch(error => {
          if (currentScope.current === scopeKey && ["permission-denied", "unauthenticated"].includes(error?.code)) {
            void summary.revalidateAccess();
          }
        });
      }
    });
  }

  useEffect(() => {
    if (!open) return;
    preparation.current.generation += 1;
    for (const origin of summary.origins) {
      const state = client.getQueryState(alertFeedOptions(summary.scope, summary.platform, origin).queryKey);
      const prepared = preparation.current.pages.get(origin);
      if (prepared && state && !state.isInvalidated && !state.error &&
          prepared.updatedAt === state.dataUpdatedAt && prepared.expiresAt >= Date.now()) continue;
      void data.feeds[origin].refetch({ cancelRefetch: false });
    }
    preparation.current.pages.clear();
  }, [open]);
  const [page, setPage] = useState(1),
    [preview, setPreview] = useState<{
      page:number;
      events: AlertEvent[];
      hasNext: boolean;
      partial: boolean;
    }>({ page:1,events: [], hasNext: false, partial: false }),
    [paging, setPaging] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const latest = useRef(data);
  latest.current = data;
  const initialState = summary.origins
    .map((origin) => {
      const q = data.feeds[origin];
      return (
        origin +
        ":" +
        q.isPending +
        ":" +
        !!q.error +
        ":" +
        JSON.stringify(
          q.data?.pages[0]?.events.map((event) => [
            event.id,
            event.read,
            event.at,
            event.version,
          ]),
        )
      );
    })
    .join("|");
  useEffect(() => {
    if (!open) return;
    let active = true;
    if (
      summary.origins.some((origin) => latest.current.feeds[origin].isPending)
    ) {
      setPaging(true);
      return;
    }
    setPaging(true);
    const snapshot = (origin: AlertOrigin): PreviewFeed<AlertEvent> => {
      const q = latest.current.feeds[origin],
        denied = ["permission-denied", "unauthenticated"].includes(
          (q.error as any)?.code,
        );
      return {
        events: denied
          ? []
          : q.data?.pages.flatMap((part) => part.events) || [],
        hasNext: !!q.hasNextPage,
        failed: !!q.error,
      };
    };
    void alertPreviewPage(
      Object.fromEntries(
        summary.origins.map((origin) => [origin, snapshot(origin)]),
      ),
      page,
      async (value) => {
        const origin = value as AlertOrigin,
          q = await latest.current.feeds[origin].fetchNextPage({
            cancelRefetch: false,
          });
        if (q.error) throw q.error;
        return {
          events: q.data?.pages.flatMap((part) => part.events) || [],
          hasNext: !!q.hasNextPage,
        };
      },
      () => active,
    )
      .then((result) => {
        if (active) {
          setPreview({...result,page});
          setPaging(false);
          if (list.current) list.current.scrollTop = 0;
        }
      })
      .catch(() => {
        if (active) setPaging(false);
      });
    return () => {
      active = false;
    };
  }, [open, page, initialState]);
  const visible = preview.events.filter(
    (event) =>
      summary.origins.includes(event.origin) &&
      !["permission-denied", "unauthenticated"].includes(
        (data.feeds[event.origin].error as any)?.code,
      ),
  );
  if (!summary.origins.length) return null;
  return (
    <DropdownPanel
      panelLabel="Notificações"
      align="center"
      fixedHeight={540}
      panelClassName="!overflow-hidden !p-0"
      icon
      onTriggerIntent={preparePreview}
      onTriggerIntentEnd={intent.cancel}
      onOpen={() => {
        intent.cancel();
        setOpen(true);
        setPaging(true);
        setPage(1);
        setPreview({ page:1,events: [], hasNext: false, partial: false });
        void summary.refresh();
      }}
      onClose={() => setOpen(false)}
      label={
        <>
          <Bell aria-hidden="true" size={17} />
          <span className="text-label-sm tabular-nums" aria-label="Não lidos">
            {summary.total ?? "—"}
          </span>
        </>
      }
      className={`${button} shrink-0`}
    >
      {(close) => (
        <div className="flex h-full min-h-0 flex-col">
          <header className="shrink-0 border-b border-light-outline-variant px-3 py-2 dark:border-dark-outline-variant">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-title-md">Notificações</h2>
              <span className="text-label-sm">
                {summary.total ?? "—"} não lidos
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {summary.origins.map((origin) => (
                <span key={origin} className="text-label-sm">
                  {alertTypes[origin]}:{" "}
                  {summary.counters[origin]?.unread ?? "—"}
                </span>
              ))}
            </div>
          </header>
          <div
            ref={list}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2"
            aria-busy={paging}
          >
            {paging && (
              <LoadingIndicator compact className="min-h-32">
                <span className="sr-only">Atualizando alertas…</span>
              </LoadingIndicator>
            )}
            {summary.origins
              .filter((origin) => data.feeds[origin].error)
              .map((origin) => (
                <p
                  key={origin}
                  role="alert"
                  className="px-2 py-2 text-label-sm"
                >
                  {alertTypes[origin]} indisponível.{" "}
                  <SpatialButton variant="ghost"
                    className="underline"
                    onClick={() => void data.feeds[origin].refetch()}
                  >
                    Tentar novamente
                  </SpatialButton>
                </p>
              ))}
            {preview.partial && (
              <p className="px-2 py-2 text-label-sm">
                Prévia parcial: uma origem não concluiu a consulta.
              </p>
            )}
            {!visible.length && !paging && (
              <p className="px-2 py-3 text-body-sm">
                Nenhum alerta disponível nesta página.
              </p>
            )}
            <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {visible.map((event) => (
                <li key={`${event.origin}:${event.id}`}>
                  <Link
                    href={alertLink(event)}
                    onClick={close}
                    className="block rounded px-2 py-3 hover:bg-light-surface-variant/60 focus-visible:outline-2 focus-visible:outline-light-primary dark:hover:bg-dark-surface-variant"
                  >
                    <span className="flex flex-wrap items-center gap-2 text-label-sm">
                      <Badge>{alertTypes[event.origin]}</Badge>
                      {!event.read && !event.historical && (
                        <span className="text-light-primary dark:text-dark-primary">
                          ● Não{" "}
                          {event.origin === "deliveries" ? "revisado" : "lido"}
                        </span>
                      )}
                    </span>
                    <p className="mt-1 break-words text-body-sm font-medium">
                      {event.title}
                    </p>
                    <time
                      className="text-label-sm"
                      dateTime={event.at ?? undefined}
                    >
                      {stamp(event.at)}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <footer className="shrink-0 space-y-2 border-t border-light-outline-variant p-2 dark:border-dark-outline-variant">
            <SpatialPagination
              label="Páginas de notificações"
              page={preview.page}
              onPageChange={nextPage => { setPaging(true); setPage(nextPage); }}
              previousDisabled={page === 1}
              nextDisabled={!preview.hasNext}
              pending={paging}
              className="gap-2"
            />
            <Link
              href="/alertas"
              onClick={close}
              className={`${button} w-full`}
            >
              Ver todos
            </Link>
          </footer>
        </div>
      )}
    </DropdownPanel>
  );
}

export function AlertFeed({
  origins,
  filters = {},
  selectedId,
}: {
  origins: AlertOrigin[];
  filters?: Record<string, unknown>;
  selectedId?: string | null;
}) {
  const data = useAlertFeeds(origins, filters),
    [detail, setDetail] = useState<AlertEvent | null>(null);
  useDialogFocus(!!detail, detail?.title || "Detalhes do alerta");
  const origin = origins.length === 1 ? origins[0] : undefined;
  const target = useQuery({
    queryKey: [...data.scope, "item", origin, selectedId, filters],
    enabled: !!origin && !!selectedId && data.origins.includes(origin),
    retry: false,
    queryFn: async () => {
      const response = await alertRequest(origin!, "item", data.platform, {
        id: selectedId,
        ...(origin === "deliveries" ? filters : {}),
      });
      return normalizeAlert(origin!, response.event);
    },
  });
  const pages=useAlertPages(data,origins,filters);
  const events=pages.events;
  const denied=origin&&["permission-denied","unauthenticated"].includes((data.feeds[origin].error as any)?.code);
  const pinned=target.data&&!target.error&&!denied&&data.origins.includes(target.data.origin)&&!events.some(event=>event.id===target.data.id&&event.origin===target.data.origin)?target.data:null;
  const renderEvent=(event:AlertEvent)=><AlertCard event={event} selected={selectedId===event.id} busy={data.read.isPending&&data.read.variables?.id===event.id}
    read={data.canMark(event.origin)?()=>data.read.mutate(event):undefined} open={event.program||event.origin==="deliveries"?()=>setDetail(event):undefined}/>;
  const selectedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedId || !origin) return;
    const key = origin + selectedId;
    const element = document.getElementById(`alert-${origin}-${selectedId}`);
    if (element && selectedRef.current !== key && !pages.pending) {
      element.scrollIntoView({ block: "center" });
      element.focus({ preventScroll: true });
      selectedRef.current = key;
    }
  }, [selectedId, origin, events.length, pinned?.id, pages.pending]);
  return (
    <div className="space-y-3" aria-live="polite">
      {origins.map((origin) =>
        data.feeds[origin].error ? (
          <GlassPanel key={origin} className="p-4">
            <p role="alert">
              {alertTypes[origin]}: {errorMessage(data.feeds[origin].error)}
            </p>
            <SpatialButton variant="outline"
              className={`${button} mt-2`}
              onClick={() => void data.feeds[origin].refetch()}
            >
              Tentar novamente
            </SpatialButton>
          </GlassPanel>
        ) : null,
      )}
      {target.error && (
        <p role="alert">O alerta solicitado está indisponível neste acesso.</p>
      )}
      {data.read.error && <p role="alert">{errorMessage(data.read.error)}</p>}
      {origins.some((origin) => data.feeds[origin].isPending) && (
        <LoadingIndicator compact>Carregando alertas…</LoadingIndicator>
      )}
      {origins.includes("deliveries") &&
        data.feeds.deliveries.data?.pages[0] && (
          <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Histórico anterior disponível:{" "}
            {data.feeds.deliveries.data.pages[0].historicalCount ?? 0}{" "}
            registro(s). Sem criação retroativa de pendências.{" "}
            {Object.entries(data.feeds.deliveries.data.pages[0].coverage ?? {})
              .filter(([, state]) => state !== "available")
              .map(([source]) => `${source}: cobertura indisponível. `)}
          </p>
        )}
      {pinned&&<section aria-label="Alerta selecionado" className="space-y-2"><p className="text-label-sm">Alerta selecionado · fora desta página</p>{renderEvent(pinned)}</section>}
      {pages.partial&&<p className="text-label-sm">Lista parcial: uma origem não concluiu a consulta.</p>}
      <div role="list" aria-label="Alertas desta página" aria-busy={pages.pending} className="space-y-3">{events.map(event=><div role="listitem" key={event.origin+':'+event.id}>{renderEvent(event)}</div>)}</div>
      {!events.length && !pages.pending &&
        origins.every(
          (origin) =>
            !data.feeds[origin].isPending && !data.feeds[origin].error,
        ) && (
          <GlassPanel className="p-6">Nenhum alerta neste recorte.</GlassPanel>
        )}
      <GlassPanel className="flex flex-wrap items-center justify-between gap-3 p-3">
        <p className="text-label-sm">Página {pages.page} · {events.length} alerta(s) nesta página</p>
        <SpatialPagination
          label="Paginação dos alertas"
          page={pages.page}
          onPageChange={page => pages.change(page)}
          previousDisabled={pages.page <= 1}
          nextDisabled={!pages.hasNext}
          pending={pages.pending}
          summary={`${events.length} alerta(s) nesta página`}
          className="flex-1"
        />
        {pages.pending&&<span role="status" className="text-label-sm">Carregando página…</span>}
      </GlassPanel>
      {detail?.program && (
        <ProgramDetailsDialog
          program={detail.program}
          notificationId={detail.id}
          close={() => setDetail(null)}
        />
      )}
      <Modal
        open={!!detail && !detail.program}
        onClose={() => setDetail(null)}
        title={detail?.title || "Detalhes do alerta"}
      >
        {detail && (
          <div className="space-y-3 p-4 text-body-sm">
            <p>{detail.description}</p>
            {detail.origin === "deliveries" && (
              <>
                <p>Estado: {deliveryStates[detail.status ?? ""]}</p>
                <p>Destinatário: {detail.recipient}</p>
                <p className="break-all font-mono">
                  Identificador do provedor:{" "}
                  {detail.providerId || "Não informado"}
                </p>
                <p>Atualizado: {stamp(detail.at)}</p>
                {detail.status === "delivery_unknown" && (
                  <p>
                    Concilie o resultado com o provedor antes de realizar outro
                    envio.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function DeliveryTools({
  filters,
  setFilters,
}: {
  filters: Record<string, string>;
  setFilters: (filters: Record<string, string>) => void;
}) {
  const access = useAlertAccess(),
    client = useQueryClient();
  const [testOpen, setTestOpen] = useState(false),
    [channel, setChannel] = useState("email"),
    [contactId, setContactId] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [operationId, setOperationId] = useState<string | null>(null),
    [outcome, setOutcome] = useState<any>(null);
  const testButton = useRef<HTMLButtonElement>(null);
  useDialogFocus(testOpen, "Confirmar teste de entrega");
  const operationScope = useRef<Record<string, unknown> | null>(null);
  const testScope = deliveryScope(
    access.platform,
    filters.tenantId ? { tenantId: filters.tenantId } : {},
  );
  const options = useQuery({
    queryKey: [...access.scope, "test-options", filters.tenantId],
    enabled: testOpen && access.deliveryTest,
    queryFn: () =>
      callCallable<any, any>("mandatoDeliveryHealth", {
        version: 1,
        action: "options",
        ...testScope,
      }),
  });
  const execute = useMutation({
    mutationFn: async (inspect: boolean) => {
      const id = operationId || generateOperationId();
      setOperationId(id);
      operationScope.current ??= testScope;
      const response = await callCallable<any, any>("mandatoDeliveryHealth", {
        version: 1,
        action: inspect ? "inspect" : "test",
        ...operationScope.current,
        operationId: id,
        ...(!inspect
          ? {
              channel,
              confirm: true,
              ...(channel === "whatsapp" ? { contactId } : {}),
            }
          : {}),
      });
      setOutcome(response);
      return response;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: [...access.scope] });
    },
  });
  const uncertain =
    !!operationId &&
    (execute.isError || ["unknown", "pending"].includes(outcome?.status));
  const close = () => {
    if (execute.isPending) return;
    setTestOpen(false);
    testButton.current?.focus();
  };
  return (
    <GlassPanel className="space-y-4 p-gutter-md">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {access.platform && (
          <label className="text-label-sm">
            Gabinete (vazio: toda a plataforma)
            <input
              className={control}
              value={filters.tenantId ?? ""}
              onChange={(e) =>
                setFilters({ ...filters, tenantId: e.target.value })
              }
            />
          </label>
        )}
        <label className="text-label-sm">
          Canal
          <select
            className={control}
            value={filters.channel ?? ""}
            onChange={(e) =>
              setFilters({ ...filters, channel: e.target.value })
            }
          >
            <option value="">Todos</option>
            <option value="email">E-mail</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
        </label>
        <label className="text-label-sm">
          Origem
          <input
            className={control}
            placeholder="Filtrar origem"
            value={filters.source ?? ""}
            onChange={(e) => setFilters({ ...filters, source: e.target.value })}
          />
        </label>
        <label className="text-label-sm">
          Estado
          <select
            className={control}
            value={filters.status ?? ""}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">Todos</option>
            {Object.entries(deliveryStates).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-label-sm">
          Tipo de envio
          <select
            className={control}
            value={filters.test ?? ""}
            onChange={(e) => setFilters({ ...filters, test: e.target.value })}
          >
            <option value="">Todos</option>
            <option value="true">Testes</option>
            <option value="false">Envios reais</option>
          </select>
        </label>
        <label className="text-label-sm">
          De
          <input
            type="date"
            className={control}
            value={filters.from ?? ""}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </label>
        <label className="text-label-sm">
          Até
          <input
            type="date"
            className={control}
            value={filters.to ?? ""}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <SpatialButton variant="outline" className={button} onClick={() => setFilters({})}>
          Limpar filtros
        </SpatialButton>
        {access.deliveryTest && (
          <SpatialButton variant="outline"
            ref={testButton}
            className={button}
            onClick={() => {
              setTestOpen(true);
              setConfirmed(false);
            }}
          >
            Teste manual de entrega
          </SpatialButton>
        )}
      </div>
      <p className="text-label-sm">
        Aceite do provedor não confirma recebimento. A abertura desta aba não
        dispara envios.
      </p>
      <Modal open={testOpen} onClose={close} title="Confirmar teste de entrega">
        <div className="space-y-4 p-4">
          <p className="text-body-sm">
            O teste envia uma mensagem real. E-mail: somente para a conta
            autenticada. WhatsApp: contato autorizado e com consentimento.
          </p>
          {options.isPending && (
            <p role="status">Identificando destinatários…</p>
          )}
          {options.error && <p role="alert">{errorMessage(options.error)}</p>}
          <label className="block text-label-sm">
            Canal
            <select
              className={control}
              disabled={!!operationId}
              value={channel}
              onChange={(e) => {
                setChannel(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="email">E-mail</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </label>
          {channel === "email" ? (
            <p>Destinatário: {options.data?.email || "Indisponível"}</p>
          ) : (
            <label className="block text-label-sm">
              Destinatário
              <select
                className={control}
                value={contactId}
                disabled={!!operationId}
                onChange={(e) => {
                  setContactId(e.target.value);
                  setConfirmed(false);
                }}
              >
                <option value="">Selecione um contato</option>
                {options.data?.contacts?.map((contact: any) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.name} · {contact.recipient}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!operationId && (
            <label className="flex items-start gap-2 text-body-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              Confirmo o envio de um teste para o destinatário identificado
              acima.
            </label>
          )}
          {execute.error && (
            <p role="alert">
              {errorMessage(execute.error)} Consulte o resultado antes de
              realizar outro teste.
            </p>
          )}
          {outcome && (
            <p role="status">
              {outcome.status === "not_found"
                ? "Operação não localizada. Nenhum reenvio foi executado."
                : outcome.deliveryState
                  ? deliveryStates[outcome.deliveryState]
                  : "Processamento pendente"}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!operationId && (
              <SpatialButton variant="outline"
                className={button}
                disabled={
                  !confirmed ||
                  !options.data ||
                  !!options.error ||
                  execute.isPending ||
                  (channel === "whatsapp" ? !contactId : !options.data.email)
                }
                onClick={() => execute.mutate(false)}
              >
                Confirmar envio do teste
              </SpatialButton>
            )}
            {uncertain && (
              <SpatialButton variant="outline"
                className={button}
                disabled={execute.isPending}
                onClick={() => execute.mutate(true)}
              >
                Consultar resultado
              </SpatialButton>
            )}
            {outcome?.status === "not_found" && (
              <SpatialButton variant="outline"
                className={button}
                disabled={execute.isPending}
                onClick={() => execute.mutate(false)}
              >
                Repetir a mesma operação
              </SpatialButton>
            )}
            {outcome?.status === "completed" && (
              <SpatialButton variant="outline"
                className={button}
                onClick={() => {
                  setOperationId(null);
                  operationScope.current = null;
                  setOutcome(null);
                  setConfirmed(false);
                  execute.reset();
                }}
              >
                Preparar outro teste
              </SpatialButton>
            )}
            <SpatialButton variant="outline"
              className={button}
              disabled={execute.isPending}
              onClick={close}
            >
              Fechar
            </SpatialButton>
          </div>
        </div>
      </Modal>
    </GlassPanel>
  );
}

export function AlertCenter({ only }: { only?: AlertOrigin }) {
  const summary = useAlertSummary(),
    params = useSearchParams(),
    router = useRouter();
  const selected = params.get("tipo");
  const tab =
    only ||
    (summary.origins.includes(selected as AlertOrigin)
      ? (selected as AlertOrigin)
      : "all");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const normalized = Object.fromEntries(
    Object.entries(filters)
      .filter(([, value]) => value !== "")
      .map(([key, value]) => [key, key === "test" ? value === "true" : value]),
  );
  const origins =
    tab === "all"
      ? summary.origins
      : summary.origins.filter((origin) => origin === tab);
  if (!summary.origins.length)
    return (
      <GlassPanel className="p-6">
        Nenhuma origem de alertas autorizada para esta conta.
      </GlassPanel>
    );
  return (
    <div className="space-y-gutter-lg">
      <PageHeader
        eyebrow="Acompanhamento"
        title={only ? `Alertas de ${alertTypes[only]}` : "Central de Alertas"}
        description="Atualizações salvas das fontes autorizadas. A leitura é individual e registrada somente pela ação explícita."
      />
      {!only && (
        <GlassPanel className="p-2">
          <nav
            aria-label="Tipos de alertas"
            className="flex gap-2 overflow-x-auto pb-1"
          >
            {(["all", ...summary.origins] as const).map((origin) => (
              <SpatialButton variant="primary"
                key={origin}
                type="button"
                aria-current={tab === origin ? "page" : undefined}
                className={`${button} whitespace-nowrap ${tab === origin ? "prime-gradient text-light-on-primary" : ""}`}
                onClick={() =>
                  router.replace(
                    origin === "all" ? "/alertas" : `/alertas?tipo=${origin}`,
                  )
                }
              >
                {origin === "all" ? "Todos" : alertTypes[origin]}{" "}
                <span className="tabular-nums">
                  {origin === "all"
                    ? (summary.total ?? "—")
                    : (summary.counters[origin]?.unread ?? "—")}
                </span>
              </SpatialButton>
            ))}
          </nav>
        </GlassPanel>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SpatialButton variant="outline"
          className={button}
          onClick={() => {
            void summary.refresh();
          }}
        >
          <RefreshCw size={15} />
          Atualizar contagens
        </SpatialButton>
        <p className="text-label-sm">“—” indica contagem indisponível.</p>
      </div>
      {tab === "deliveries" && (
        <DeliveryTools filters={filters} setFilters={setFilters} />
      )}
      <AlertFeed
        key={tab}
        origins={origins}
        filters={tab === "deliveries" ? normalized : {}}
        selectedId={params.get("alerta")}
      />
    </div>
  );
}
