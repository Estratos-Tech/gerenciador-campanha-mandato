import { createHash, randomUUID } from 'node:crypto';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { prepareWebNewsQuery, webNewsQuery, type WebNewsFeedResult } from './mandate-web-news';

export const WEB_NEWS_CACHE_VERSION = 1;
export const WEB_NEWS_FRESH_MS = 30 * 60_000;
// Longer than the connector's 18s fetch deadline; recovery also covers crashed instances.
export const WEB_NEWS_LEASE_MS = 60_000;
export const WEB_NEWS_MAX_RESULT_BYTES = 800_000;
export type WebNewsCacheInput = {
  tenantId: string; start: string; end: string;
  identity: { name: string; id: string; source: string };
};
export type WebNewsResult = WebNewsFeedResult & {
  nextRefreshAt: string; fromCache: boolean; stale: false;
};
type CacheDocument = {
  tenantId: string; version: number; identity: WebNewsCacheInput['identity'];
  period: { start: string; end: string }; query: string;
  owner: string | null; leaseUntil: Timestamp;
  result?: WebNewsFeedResult; checkedAt?: Timestamp; nextRefreshAt?: Timestamp;
};
type Dependencies = {
  db?: Firestore; now?: () => number;
  query?: (input: WebNewsCacheInput) => Promise<WebNewsFeedResult>;
};

export function webNewsCacheScope(input: WebNewsCacheInput) {
  // Validate calendar dates/name BEFORE hashing or constructing a document path.
  const { query } = prepareWebNewsQuery(input);
  if (typeof input.tenantId !== 'string' || !/^[\w-]{1,100}$/.test(input.tenantId))
    throw new HttpsError('permission-denied', 'Cliente não autorizado.');
  if (typeof input.identity.id !== 'string' || !/^[\w-]{1,100}$/.test(input.identity.id) ||
      !['camara', 'senado', 'tse'].includes(input.identity.source))
    throw new HttpsError('failed-precondition', 'Revise a identidade oficial do parlamentar no cadastro do cliente.');
  const identity = {
    name: input.identity.name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase(),
    id: input.identity.id, source: input.identity.source,
  };
  const scope = { version: WEB_NEWS_CACHE_VERSION, tenantId: input.tenantId, identity,
    period: { start: input.start, end: input.end }, query: query.toLowerCase() };
  return { ...scope, key: createHash('sha256').update(JSON.stringify(scope)).digest('hex') };
}

function inProgress(retryAt: number) {
  return new HttpsError('aborted', 'Esta pesquisa já está em andamento. Tente novamente em instantes.', {
    reason: 'web-news-in-progress', retryable: true, retryAt: new Date(retryAt).toISOString(),
  });
}
function response(document: CacheDocument, fromCache: boolean): WebNewsResult {
  return { ...document.result!, checkedAt: document.checkedAt!.toDate().toISOString(),
    nextRefreshAt: document.nextRefreshAt!.toDate().toISOString(), fromCache, stale: false };
}

// Backend-only: caller must resolve authorization and identity from persisted users/tenants.
// No browser filters/force flags are part of this contract. No in-memory cache/lock.
export async function cachedWebNewsQuery(input: WebNewsCacheInput, dependencies: Dependencies = {}): Promise<WebNewsResult> {
  const { key, ...scope } = webNewsCacheScope(input);
  const db = dependencies.db ?? getFirestore();
  const now = dependencies.now ?? Date.now;
  const query = dependencies.query ?? webNewsQuery;
  const ref = db.collection('mandateWebNewsCache').doc(input.tenantId).collection('queries').doc(key);
  const owner = randomUUID();
  const cached = await db.runTransaction(async tx => {
    const previous = (await tx.get(ref)).data() as CacheDocument | undefined;
    const time = now();
    if (previous?.result && previous.checkedAt && previous.nextRefreshAt && previous.nextRefreshAt.toMillis() > time)
      return response(previous, true);
    if (previous?.owner && previous.leaseUntil.toMillis() > time)
      throw inProgress(previous.leaseUntil.toMillis());
    tx.set(ref, { ...scope, owner, leaseUntil: Timestamp.fromMillis(time + WEB_NEWS_LEASE_MS) }, { merge: true });
    return null;
  });
  if (cached) return cached;
  try {
    // External I/O never runs in a transaction callback (which Firestore may retry).
    const fetched = await query(input);
    const successAt = now();
    const result: WebNewsFeedResult = { ...fetched, checkedAt: new Date(successAt).toISOString() };
    // UTF-8, not JS character length: existing 100-item/text limits alone can exceed 1 MiB.
    // Reserve >200 KiB for Firestore map/field/path overhead; never truncate silently.
    if (Buffer.byteLength(JSON.stringify(result), 'utf8') > WEB_NEWS_MAX_RESULT_BYTES)
      throw new HttpsError('resource-exhausted', 'Metadados excederam o limite do cache. Refine o período.');
    return await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data() as CacheDocument | undefined;
      // Fencing: an expired or superseded owner cannot publish, even if its fetch succeeds.
      if (current?.owner !== owner || current.leaseUntil.toMillis() <= now())
        throw inProgress(Math.max(current?.leaseUntil.toMillis() ?? 0, now()));
      const document: CacheDocument = { ...scope, result, owner: null, leaseUntil: Timestamp.fromMillis(0),
        checkedAt: Timestamp.fromMillis(successAt), nextRefreshAt: Timestamp.fromMillis(successAt + WEB_NEWS_FRESH_MS) };
      tx.set(ref, document);
      return response(document, false);
    });
  } catch (error) {
    // Preserve any previous success and its original freshness. Never cache failure as [].
    try {
      await db.runTransaction(async tx => {
        const current = (await tx.get(ref)).data() as CacheDocument | undefined;
        if (current?.owner === owner) tx.update(ref, { owner: null, leaseUntil: Timestamp.fromMillis(0) });
      });
    } catch {
      // If Firestore itself is unavailable, the lease expires; preserve the original error.
    }
    throw error;
  }
}
