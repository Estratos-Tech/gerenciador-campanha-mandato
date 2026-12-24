"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { legislative, type ServerPage } from "./legislative-client";

export function useLegislativePage<T>(
  action: string,
  extra: Record<string, unknown> = {},
  enabled = true,
  pageSize = 10,
) {
  const { user, accessContext } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId;
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const query = useQuery({
    queryKey: ["legislative", user?.uid, tenantId, action, extra, pageSize, cursors.at(-1)],
    queryFn: () =>
      legislative<ServerPage<T>>(action, {
        ...extra,
        limit: pageSize,
        ...(cursors.at(-1) ? { afterId: cursors.at(-1) } : {}),
      }),
    enabled: Boolean(tenantId) && enabled,
    staleTime: 30_000,
  });
  return {
    ...query,
    page: cursors.length,
    previous: () => setCursors((values) => values.slice(0, -1)),
    next: () => {
      if (query.data?.nextAfterId) setCursors((values) => [...values, query.data!.nextAfterId!]);
    },
    resetPage: () => setCursors([undefined]),
  };
}
