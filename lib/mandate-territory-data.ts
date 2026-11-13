type Query = (data: Record<string, unknown>) => Promise<{ data: any }>;
const caches = new WeakMap<Query, Map<string, { until: number; value: Promise<{ data: any }> }>>();

/** Brazilian general elections occur every four years, starting in 1990. */
export function latestGeneralElectionYear(date = new Date()) {
  const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(date));
  return year - ((year - 2) % 4);
}

/** Only public territorial results, isolated by query adapter. Never cache private modules. */
export function loadTerritoryPoliticians(query: Query, data: Record<string, unknown>) {
  if (data.action !== 'politicians') return query(data);
  let cache = caches.get(query);
  if (!cache) { cache = new Map(); caches.set(query, cache); }
  const key = JSON.stringify([data.uf, data.municipality || '', data.period]);
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  if (cache.size >= 64) cache.delete(cache.keys().next().value!);
  const entry = { until: Infinity, value: Promise.resolve(null as any) };
  entry.value = Promise.resolve().then(() => query(data)).then((result) => {
    if (result.data.warnings?.length) cache!.delete(key);
    else entry.until = Date.now() + 300000;
    return result;
  }, (error) => { cache!.delete(key); throw error; });
  cache.set(key, entry);
  return entry.value;
}
