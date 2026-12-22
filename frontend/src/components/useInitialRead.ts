"use client";

import { useEffect, useRef } from "react";
import { hashKey, useInfiniteQuery, useQuery, useQueryClient, type FetchInfiniteQueryOptions, type FetchQueryOptions,
  type InfiniteData, type QueryClient, type QueryKey, type UseInfiniteQueryOptions, type UseQueryOptions } from "@tanstack/react-query";

type PreparedRead = { updatedAt: number; expiresAt: number };
const preparedReads = new WeakMap<QueryClient, Map<string, PreparedRead>>();

function rememberPrepared(client: QueryClient, queryKey: QueryKey) {
  const query = client.getQueryCache().find({ queryKey, exact: true });
  if (query && !query.getObserversCount()) {
    const entries = preparedReads.get(client) ?? new Map<string, PreparedRead>();
    entries.set(hashKey(queryKey), { updatedAt: query.state.dataUpdatedAt, expiresAt: Date.now() + 10_000 });
    preparedReads.set(client, entries);
  }
}

/** Warm the initial read without changing the normal refresh policy on subsequent visits. */
export async function prepareInitialRead<T>(client: QueryClient, options: FetchQueryOptions<T>): Promise<T | undefined> {
  if (client.getQueryData(options.queryKey) !== undefined) return undefined;
  const data = await client.fetchQuery(options);
  rememberPrepared(client, options.queryKey);
  return data;
}

export async function prepareInitialInfiniteRead<T, P>(
  client: QueryClient, options: FetchInfiniteQueryOptions<T, Error, T, QueryKey, P>,
) {
  if (client.getQueryData(options.queryKey) !== undefined) return;
  await client.fetchInfiniteQuery(options);
  rememberPrepared(client, options.queryKey);
}

function usePreparedMarker(queryKey: QueryKey) {
  const client = useQueryClient();
  const key = hashKey(queryKey);
  const consumed = useRef<{ key: string; read?: PreparedRead } | null>(null);
  if (consumed.current?.key !== key) {
    const prepared = preparedReads.get(client)?.get(key);
    consumed.current = {
      key,
      read: prepared && prepared.expiresAt >= Date.now() ? prepared : undefined,
    };
  }
  return {
    client, key,
    refetchOnMount: (query: { state: { dataUpdatedAt: number; isInvalidated: boolean } }) => {
      const prepared = consumed.current?.read;
      return !(prepared && !query.state.isInvalidated && prepared.expiresAt >= Date.now() && prepared.updatedAt === query.state.dataUpdatedAt);
    },
  };
}

function useConsumePreparedRead(client: QueryClient, key: string, enabled: unknown, dataUpdatedAt: number) {
  useEffect(() => {
    if (enabled === false || !dataUpdatedAt) return;
    preparedReads.get(client)?.delete(key);
  }, [client, key, enabled, dataUpdatedAt]);
}

export function useInitialRead<T>(options: UseQueryOptions<T>) {
  const { client, key, refetchOnMount } = usePreparedMarker(options.queryKey);
  const result = useQuery({ ...options, refetchOnMount });
  useConsumePreparedRead(client, key, options.enabled, result.dataUpdatedAt);
  return result;
}

export function useInitialInfiniteRead<T, P>(options: UseInfiniteQueryOptions<T, Error, InfiniteData<T, P>, QueryKey, P>) {
  const { client, key, refetchOnMount } = usePreparedMarker(options.queryKey);
  const result = useInfiniteQuery({ ...options, refetchOnMount });
  useConsumePreparedRead(client, key, options.enabled, result.dataUpdatedAt);
  return result;
}
