"use client";
import {
  compareAlertEvents,
  alertPreviewPage,
} from "../../../../functions/src/amendment-card/alert-preview";
import { repairProgramPayload } from "./programs";

import { useEffect, useRef, useState } from "react";
import {
  useInfiniteQuery,
  useQueries,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { callCallable } from "./callables";

export const alertTypes = {
  amendments: "Emendas",
  programs: "Programas",
  official: "Falas e Comunicação",
  news: "Notícias",
  legislative: "Legislativo",
  deliveries: "Entregas e testes",
} as const;
export type AlertOrigin = keyof typeof alertTypes;
export type AlertEvent = {
  id: string;
  origin: AlertOrigin;
  title: string;
  description: string;
  at: string | null;
  sortAt?: string | null;
  read: boolean;
  url?: string;
  code?: string;
  program?: any;
  status?: string;
  channel?: "email" | "whatsapp";
  tenantId?: string | null;
  recipient?: string;
  version?: string;
  test?: boolean;
  historical?: boolean;
  errorCode?: string | null;
  providerId?: string | null;
  monitorId?: string;
};
export type AlertPage = {
  events: AlertEvent[];
  nextCursor: string | null;
  coverage?: Record<string, string>;
  sources?: string[];
  historicalCount?: number;
};
export const deliveryStates: Record<string, string> = {
  queued: "Na fila",
  processing: "Em processamento",
  sending: "Enviando",
  accepted: "Aceito pelo provedor",
  sent: "Enviado",
  delivered: "Entrega confirmada",
  read: "Leitura confirmada",
  failed: "Falha",
  blocked_configuration: "Configuração pendente",
  cancelled: "Cancelado",
  delivery_unknown: "Resultado incerto",
};
export function useAlertAccess() {
  const {
    user,
    accessContext,
    navigationContext,
    hasPermission,
    sessionRevoked,
    refreshSessionContext,
  } = useMandato();
  const platform = Boolean(
    accessContext?.platformAdmin &&
    accessContext.capabilities.includes("platform.enter"),
  );
  const tenant = accessContext?.workspace?.tenantId;
  const workspaceAllowed =
    accessContext?.uid === user?.uid &&
    accessContext?.capabilities.includes("workspace.enter") &&
    accessContext.workspace?.authorizationMode === "c02-v2" &&
    tenant === navigationContext?.tenantId;
  const cabinetAdmin =
    hasPermission("gabinete.integracoes.manage") &&
    hasPermission("gabinete.equipe.update");
  const deliveryRead =
    platform ||
    (!!workspaceAllowed && hasPermission("gabinete.entregas.read")) ||
    (!!workspaceAllowed && cabinetAdmin);
  const deliveryTest =
    platform ||
    (!!workspaceAllowed && hasPermission("gabinete.entregas.test")) ||
    (!!workspaceAllowed && cabinetAdmin);
  const origins = Object.keys(alertTypes).filter(
    (origin) =>
      !sessionRevoked &&
      !!user &&
      (origin === "deliveries"
        ? deliveryRead
        : origin === "legislative"
          ? !!workspaceAllowed && (hasPermission("legislativo.proposicoes.read") || hasPermission("legislativo.monitores.manage"))
        : origin === "news" || origin === "official"
          ? !!workspaceAllowed && hasPermission("politica.noticias.read")
          : !!workspaceAllowed && hasPermission("orcamento.emendas.read")),
  ) as AlertOrigin[];
  const scope = [
    "alerts",
    user?.uid,
    tenant ?? null,
    platform,
    navigationContext?.policyRevision,
    navigationContext?.memberRevision,
    2, // Saved-alert eligibility changed; do not reuse the previous unfiltered feed.
  ];
  return {
    origins,
    revalidateAccess: refreshSessionContext,
    scope,
    platform,
    tenant,
    deliveryRead,
    deliveryTest,
    canMark: (origin: AlertOrigin) =>
      origin === "deliveries"
        ? deliveryRead
        : origin === "legislative"
          ? !!workspaceAllowed && (hasPermission("legislativo.proposicoes.read") || hasPermission("legislativo.monitores.manage"))
        : hasPermission(
            origin === "official" || origin === "news"
              ? "politica.noticias.mark_read"
              : "orcamento.alertas.mark_read",
          ),
  };
}
export function deliveryScope(
  platform: boolean,
  filters: Record<string, unknown> = {},
) {
  return { scope: platform ? "platform" : "tenant", ...filters };
}
function normalize(origin: AlertOrigin, event: any): AlertEvent {
  if (origin === "programs") event = repairProgramPayload(event);
  const row = event.row ?? {};
  return {
    id: event.id,
    origin,
    title: String(
      event.title ||
        (origin === "programs" ? event.program?.name : null) ||
        "Atualização publicada",
    ),
    description: String(event.note || event.summary || event.reason || ""),
    at:
      event.updatedAt ||
      event.observedAt ||
      event.createdAt ||
      event.publishedAt ||
      null,
    sortAt:
      origin === "news" || origin === "official"
        ? event.observedAt || null
        : origin === "deliveries"
          ? event.updatedAt || null
          : event.createdAt || null,
    read: event.read === true,
    url: event.url,
    code: row.amendment || event.amendment,
    program: event.program,
    status: event.status,
    channel: event.channel,
    tenantId: event.tenantId,
    recipient: event.recipient,
    version: event.version,
    test: event.test,
    historical: event.historical,
    errorCode: event.errorCode,
    providerId: event.providerId,
    monitorId: event.monitorId,
  };
}
export async function alertRequest(
  origin: AlertOrigin,
  action: "summary" | "page" | "item" | "read",
  platform: boolean,
  extra: Record<string, unknown> = {},
) {
  if (origin === "deliveries")
    return callCallable<any, any>("mandatoDeliveryHealth", {
      version: 1,
      action: action === "read" ? "review" : action,
      ...deliveryScope(platform, extra),
    });
  if (origin === "news" || origin === "official")
    return callCallable<any, any>("mandatoNews", {
      version: 1,
      action:
        action === "summary"
          ? "alertSummary"
          : action === "page"
            ? "alertPage"
            : action === "item"
              ? "alertItem"
              : "read",
      ...(action === "page" || action === "item" ? { category: origin } : {}),
      ...extra,
    });
  return callCallable<any, any>("mandatoAlertCenter", {
    version: 1,
    origin,
    action,
    ...extra,
  });
}
export function useAlertSummary() {
  const access = useAlertAccess();
  const providers = [
    "amendments",
    "programs",
    "mandate",
    "deliveries",
    "legislative",
  ] as const;
  const queries = useQueries({
    queries: providers.map((provider) => ({
      queryKey: [...access.scope, "summary", provider],
      staleTime: 60_000,
      refetchOnWindowFocus: "always" as const,
      refetchOnMount: true,
      enabled:
        provider === "mandate"
          ? access.origins.includes("official")
          : access.origins.includes(provider as AlertOrigin),
      queryFn: () =>
        alertRequest(
          provider === "mandate" ? "official" : provider,
          "summary",
          access.platform,
        ),
    })),
  });
  const deniedError = queries.find((q) =>
    ["permission-denied", "unauthenticated"].includes((q.error as any)?.code),
  )?.error;
  useEffect(() => {
    if (deniedError) void access.revalidateAccess();
  }, [deniedError]);
  const counters = Object.fromEntries(
    access.origins.map((origin) => {
      const index =
        origin === "official" || origin === "news"
          ? 2
          : providers.indexOf(origin);
      const q = queries[index],
        n =
          origin === "official" || origin === "news"
            ? q.data?.unread?.[origin]
            : q.data?.unread;
      return [
        origin,
        {
          unread: !q.error && typeof n === "number" ? n : null,
          error: q.error,
          loading: q.isPending,
        },
      ];
    }),
  ) as Partial<
    Record<
      AlertOrigin,
      { unread: number | null; error: unknown; loading: boolean }
    >
  >;
  const total = access.origins.every(
    (origin) => counters[origin]?.unread !== null,
  )
    ? access.origins.reduce(
        (sum, origin) => sum + (counters[origin]?.unread ?? 0),
        0,
      )
    : null;
  return {
    ...access,
    counters,
    total,
    refresh: () =>
      Promise.all(
        queries
          .filter((_, i) =>
            providers[i] === "mandate"
              ? access.origins.includes("official")
              : access.origins.includes(providers[i] as AlertOrigin),
          )
          .map((q) => q.refetch()),
      ),
  };
}
export function alertFeedOptions(
  scope: unknown[],
  platform: boolean,
  origin: AlertOrigin,
  filters: Record<string, unknown> = {},
) {
  const filter = origin === "deliveries" ? filters : {};
  return {
    queryKey: [...scope, "feed", origin, filter],
    staleTime: 60_000,
    refetchOnWindowFocus: "always" as const,
    refetchOnMount: "always" as const,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }: { pageParam: string | null }) => {
      const result = await alertRequest(origin, "page", platform, {
        ...filter,
        ...(pageParam ? { cursor: pageParam } : {}),
      });
      if (!Array.isArray(result.events)) throw Error("Lista de alertas incompatível.");
      return {
        ...result,
        events: result.events.map((event: any) => normalize(origin, event)),
      } as AlertPage;
    },
    getNextPageParam: (page: AlertPage) => page.nextCursor,
  };
}

export function useAlertFeeds(
  visible: AlertOrigin[],
  filters: Record<string, unknown> = {},
) {
  const access = useAlertAccess(),
    client = useQueryClient();
  function useFeed(origin: AlertOrigin) {
    // Fixed hook order; only requested origins load pages.
    return useInfiniteQuery({
      ...alertFeedOptions(access.scope, access.platform, origin, filters),
      enabled: access.origins.includes(origin) && visible.includes(origin),
    });
  }
  const a = useFeed("amendments"),
    p = useFeed("programs"),
    o = useFeed("official"),
    n = useFeed("news"),
    d = useFeed("deliveries"),
    l = useFeed("legislative");
  const feeds = {
    amendments: a,
    programs: p,
    official: o,
    news: n,
    deliveries: d,
    legislative: l,
  };
  const deniedError = Object.values(feeds).find((q) =>
    ["permission-denied", "unauthenticated"].includes((q.error as any)?.code),
  )?.error;
  useEffect(() => {
    if (deniedError) void access.revalidateAccess();
  }, [deniedError]);
  const events = visible
    .flatMap((origin) =>
      feeds[origin].error &&
      ["permission-denied", "unauthenticated"].includes(
        (feeds[origin].error as any).code,
      )
        ? []
        : (feeds[origin].data?.pages.flatMap((page) => page.events) ?? []),
    )
    .sort(compareAlertEvents);
  const read = useMutation({
    mutationFn: async (event: AlertEvent) => {
      if (!access.canMark(event.origin))
        throw Error("Seu perfil não permite registrar leitura.");
      await alertRequest(event.origin, "read", access.platform, {
        id: event.id,
        ...(event.origin === "deliveries"
          ? { revision: event.version, ...filters }
          : {}),
      });
      return event;
    },
    onSuccess: (event) => {
      client.setQueriesData<InfiniteData<AlertPage>>(
        { queryKey: [...access.scope, "feed", event.origin] },
        (old) =>
          old
            ? {
                ...old,
                pages: old.pages.map((page) => ({
                  ...page,
                  events: page.events.map((item) =>
                    item.id === event.id ? { ...item, read: true } : item,
                  ),
                })),
              }
            : old,
      );
      client.setQueriesData<any>(
        { queryKey: [...access.scope, "item", event.origin, event.id] },
        (old) => (old ? { ...old, read: true } : old),
      );
      void client.invalidateQueries({ queryKey: [...access.scope, "summary"] });
      if (event.origin === "programs")
        void client.invalidateQueries({ queryKey: ["programs", "alerts"] });
      if (event.origin === "news" || event.origin === "official")
        void client.invalidateQueries({ queryKey: ["official-news"] });
    },
  });
  return { ...access, events, feeds, read };
}
export function alertLink(event: Pick<AlertEvent, "origin" | "id">) {
  return `/alertas?tipo=${event.origin}&alerta=${encodeURIComponent(event.id)}`;
}
export { normalize as normalizeAlert };

/** Ten-item windows over the shared source cursors; previously loaded pages stay reusable. */
export function useAlertPages(
  data: ReturnType<typeof useAlertFeeds>,
  origins: AlertOrigin[],
  filters: Record<string, unknown> = {},
) {
  const key = JSON.stringify([data.scope, origins, filters]);
  const [request, setRequest] = useState({ key, index: 1 });
  const page = request.key === key ? request.index : 1;
  const [result, setResult] = useState<{
    key: string;
    page: number;
    events: AlertEvent[];
    hasNext: boolean;
    partial: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const current = useRef(data);
  current.current = data;
  const initial = origins
    .map((origin) => {
      const q = data.feeds[origin];
      return JSON.stringify([
        origin,
        q.isPending,
        !!q.error,
        q.data?.pages[0]?.events.map((e) => [
          e.id,
          e.at,
          e.sortAt,
          e.read,
          e.version,
        ]),
      ]);
    })
    .join("|");
  useEffect(() => {
    let active = true;
    if (origins.some((origin) => current.current.feeds[origin].isPending)) {
      setBusy(true);
      return;
    }
    setBusy(true);
    const snapshot = (origin: AlertOrigin) => {
      const q = current.current.feeds[origin];
      return {
        events: ["permission-denied", "unauthenticated"].includes(
          (q.error as any)?.code,
        )
          ? []
          : q.data?.pages.flatMap((part) => part.events) || [],
        hasNext: !!q.hasNextPage,
        failed: !!q.error,
      };
    };
    void alertPreviewPage(
      Object.fromEntries(origins.map((origin) => [origin, snapshot(origin)])),
      page,
      async (value) => {
        const next = await current.current.feeds[
          value as AlertOrigin
        ].fetchNextPage({ cancelRefetch: true });
        if (next.error) throw next.error;
        return {
          events: next.data?.pages.flatMap((part) => part.events) || [],
          hasNext: !!next.hasNextPage,
        };
      },
      () => active,
    )
      .then((next) => {
        if (active) {
          setResult({ ...next, key, page });
          setBusy(false);
        }
      })
      .catch(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [key, page, initial]);
  const valid = result?.key === key;
  const latest = new Map(
    data.events.map((event) => [event.origin + ":" + event.id, event]),
  );
  const events = (valid ? result.events : [])
    .filter(
      (event) =>
        data.origins.includes(event.origin) &&
        !["permission-denied", "unauthenticated"].includes(
          (data.feeds[event.origin].error as any)?.code,
        ),
    )
    .map((event) => latest.get(event.origin + ":" + event.id) || event);
  return {
    events,
    page: valid ? result.page : 1,
    pending: busy || !valid,
    hasNext: valid && result.hasNext,
    partial: valid && result.partial,
    change: (next: number) => {
      setBusy(true);
      setRequest({ key, index: Math.max(1, next) });
    },
  };
}
