type CacheEntry<T> = { expiresAt: number; promise: Promise<T>; value?: T };
const reads = new Map<string, CacheEntry<unknown>>();
const defaultTtl = 5 * 60 * 1000;
const sessionPrefix = "mandato-prime:amendments:v7:";
const sessionNamespaces = new Set([
  "context",
  "snapshot",
  "state",
  "collective",
  "collective-read",
  "proposal-detail",
  "beneficiary-profile",
  "house-position",
]);

const cacheKey = (namespace: string, scope: readonly unknown[]) =>
  JSON.stringify([namespace, ...scope]);

export function compatibleMunicipalSnapshot(value:unknown){
 const snapshot=value as {rows?:{stateFinancials?:{version?:number}[];municipalFinancials?:{version?:number}[];municipalIndications?:unknown[]}[];result?:{stateFinancialVersion?:number;municipalFinancialVersion?:number}};
 return snapshot?.result?.stateFinancialVersion===1&&snapshot?.result?.municipalFinancialVersion===1&&Array.isArray(snapshot.rows)&&snapshot.rows.every(row=>Array.isArray(row.stateFinancials)&&row.stateFinancials.every(place=>place.version===1)&&Array.isArray(row.municipalIndications)&&Array.isArray(row.municipalFinancials)&&row.municipalFinancials.every(place=>place.version===1));
}
const compatible=(namespace:string,value:unknown)=>namespace==='context'?typeof (value as {identityKey?:unknown})?.identityKey==='string':namespace!=='snapshot'||compatibleMunicipalSnapshot(value);
function sessionStorageFor(namespace: string) {
  if (!sessionNamespaces.has(namespace) || typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function removeSessionEntry(namespace: string, key: string) {
  try {
    sessionStorageFor(namespace)?.removeItem(`${sessionPrefix}${key}`);
  } catch {
    // The in-memory cache remains usable when browser storage is unavailable.
  }
}

function restoreSessionEntry<T>(namespace: string, key: string) {
  const storage = sessionStorageFor(namespace);
  if (!storage) return undefined;
  try {
    const raw = storage.getItem(`${sessionPrefix}${key}`);
    if (!raw) return undefined;
    const saved = JSON.parse(raw) as { expiresAt?: number; value?: T };
    if (typeof saved.expiresAt !== "number" || saved.expiresAt <= Date.now() || !compatible(namespace,saved.value)) {
      storage.removeItem(`${sessionPrefix}${key}`);
      return undefined;
    }
    const entry: CacheEntry<T> = {
      expiresAt: saved.expiresAt,
      promise: Promise.resolve(saved.value as T),
      value: saved.value as T,
    };
    reads.set(key, entry);
    return entry;
  } catch {
    removeSessionEntry(namespace, key);
    return undefined;
  }
}

function persistSessionEntry<T>(namespace: string, key: string, entry: CacheEntry<T>) {
  const storage = sessionStorageFor(namespace);
  if (!storage || entry.value === undefined) return;
  try {
    storage.setItem(
      `${sessionPrefix}${key}`,
      JSON.stringify({ expiresAt: entry.expiresAt, value: entry.value }),
    );
  } catch {
    // Quota and privacy-mode failures must not break the authorized screen.
  }
}

function cachedEntry<T>(namespace: string, key: string) {
  const memory = reads.get(key) as CacheEntry<T> | undefined;
  return memory || restoreSessionEntry<T>(namespace, key);
}

/** Short-lived instance cache. Scope always starts with tenantId. */
export function cachedAmendmentsRead<T>(
  namespace: string,
  scope: readonly unknown[],
  load: () => Promise<T>,
  options: { ttl?: number; keep?: (value: T) => boolean } = {},
) {
  const key = cacheKey(namespace, scope);
  const cached = cachedEntry<T>(namespace, key);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;
  if (cached) {
    reads.delete(key);
    removeSessionEntry(namespace, key);
  }
  const promise = load();
  const entry: CacheEntry<T> = {
    expiresAt: Date.now() + (options.ttl ?? defaultTtl),
    promise,
  };
  reads.set(key, entry);
  void promise
    .then((value) => {
      if (reads.get(key) === entry) {
        entry.value = value;
        if (!compatible(namespace,value)||options.keep && !options.keep(value)) {
          reads.delete(key);
          removeSessionEntry(namespace, key);
        } else {
          persistSessionEntry(namespace, key, entry);
        }
      }
    })
    .catch(() => {
      if (reads.get(key) === entry) {
        reads.delete(key);
        removeSessionEntry(namespace, key);
      }
    });
  return promise;
}

export function writeAmendmentsCache<T>(
  namespace: string,
  scope: readonly unknown[],
  value: T,
  ttl = defaultTtl,
) {
  const key = cacheKey(namespace, scope);
  if(!compatible(namespace,value)){reads.delete(key);removeSessionEntry(namespace,key);return;}
  const entry: CacheEntry<T> = {
    expiresAt: Date.now() + ttl,
    promise: Promise.resolve(value),
    value,
  };
  reads.set(key, entry);
  persistSessionEntry(namespace, key, entry);
}

export function peekAmendmentsCache<T>(namespace: string, scope: readonly unknown[]) {
  const key = cacheKey(namespace, scope);
  const cached = cachedEntry<T>(namespace, key);
  if (!cached || cached.expiresAt <= Date.now()) {
    if (cached) {
      reads.delete(key);
      removeSessionEntry(namespace, key);
    }
    return undefined;
  }
  return cached.value;
}

export function clearAmendmentsCache(namespace: string, scope: readonly unknown[]) {
  const key = cacheKey(namespace, scope);
  reads.delete(key);
  removeSessionEntry(namespace, key);
}

export function clearAmendmentsCachePrefix(namespace: string, scopePrefix: readonly unknown[]) {
  const matches=(key:string)=>{
    try{const parts=JSON.parse(key) as unknown[];
      return parts[0]===namespace&&scopePrefix.every((part,index)=>Object.is(parts[index+1],part));
    }catch{return false;}
  };
  for (const key of reads.keys()) {
    if (matches(key)) {
      reads.delete(key);
      removeSessionEntry(namespace, key);
    }
  }
  const storage=sessionStorageFor(namespace);
  if(storage)try{
    for(let index=storage.length-1;index>=0;index--){
      const fullKey=storage.key(index);
      if(fullKey?.startsWith(sessionPrefix)&&matches(fullKey.slice(sessionPrefix.length)))storage.removeItem(fullKey);
    }
  }catch{/* The in-memory cache has already been cleared. */}
}

export function sharedAmendmentsMap<K, V>(namespace: string, scope: readonly unknown[]) {
  const cached = peekAmendmentsCache<Map<K, V>>(namespace, scope);
  if (cached) return cached;
  const value = new Map<K, V>();
  writeAmendmentsCache(namespace, scope, value);
  return value;
}
