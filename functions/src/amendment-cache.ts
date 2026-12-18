import {sourceIsPartial} from './amendment-public-policy';
import {isDisplayedAmendmentSource} from './amendment-card/source-visibility';
import {createHash} from 'node:crypto';

// v2 adds the auditable per-amendment financial projection to materialized rows.
export const AMENDMENT_CACHE_SCHEMA_VERSION=2;
export const AMENDMENT_LIST_TTL_MS=15*60_000;
export const AMENDMENT_SOURCE_TTL_MS=60*60_000;
export const AMENDMENT_DOCUMENT_TTL_MS=5*60_000;
export const AMENDMENT_ERROR_RETRY_MS=5*60_000;

export function amendmentIdentityFingerprint(owner: {
  source?: unknown; id?: unknown; name?: unknown; budgetAuthorCode?: unknown;
}) {
  return createHash('sha256').update(JSON.stringify([owner.source, owner.id, owner.name, owner.budgetAuthorCode || ''])).digest('hex');
}

export function verifiedAmendmentAuthorScope(
  owner: Record<string, unknown> | undefined,
  monitor: {identityFingerprint?: unknown; activeScopes?: unknown} | undefined,
  year: number,
) {
  if (owner?.source !== 'camara' || !/^\d+$/.test(String(owner.id ?? '')) ||
      typeof owner.name !== 'string' || !owner.name.trim()) return null;
  const identityFingerprint = amendmentIdentityFingerprint(owner);
  if (monitor?.identityFingerprint !== identityFingerprint || !Array.isArray(monitor.activeScopes)) return null;
  const matches = monitor.activeScopes.filter(scope => scope?.year === year);
  const [scope] = matches;
  if (matches.length !== 1 || scope?.verified !== true ||
      typeof scope.authorCode !== 'string' || !/^\d{4}$/.test(scope.authorCode) ||
      (owner.budgetAuthorCode && owner.budgetAuthorCode !== scope.authorCode) ||
      typeof scope.scope !== 'string' || !/^[a-f0-9]{64}$/.test(scope.scope)) return null;
  return {ownerName: owner.name, authorCode: scope.authorCode as string, sourceScope: scope.scope as string, identityFingerprint};
}

export type CacheStatus='miss'|'fresh'|'stale'|'partial'|'refreshing';
export type CacheMetadata={schemaVersion:number;generatedAt?:number|null;lastAttemptAt?:number|null;lastSuccessAt?:number|null;sourceStatuses?:Record<string,string>;refreshLockUntil?:number|null;contentHash?:string};

export function amendmentScopeHash(year:number,authorCode:string,schemaVersion=AMENDMENT_CACHE_SCHEMA_VERSION){
  if(!Number.isInteger(year)||year<2009||!/^[0-9]{1,8}$/.test(authorCode))throw new Error('Escopo de cache inválido.');
  return createHash('sha256').update(JSON.stringify([schemaVersion,year,authorCode])).digest('hex');
}

export function quotaSnapshotCompatible(metadata:(CacheMetadata&{year?:number;authorCode?:string})|null,year:number,authorCode:string){
  return metadata?.schemaVersion===AMENDMENT_CACHE_SCHEMA_VERSION&&metadata.year===year&&
    metadata.authorCode===authorCode&&typeof metadata.generatedAt==='number'&&metadata.generatedAt>0;
}

export function cacheFreshness(metadata:CacheMetadata|null,now=Date.now()){
  const age=metadata?.generatedAt==null?null:Math.max(0,now-metadata.generatedAt);
  const versionOk=metadata?.schemaVersion===AMENDMENT_CACHE_SCHEMA_VERSION;
  const partial=Object.entries(metadata?.sourceStatuses||{}).some(([source,status])=>isDisplayedAmendmentSource(source)&&sourceIsPartial(status));
  const cacheStatus:CacheStatus=metadata?.refreshLockUntil&&metadata.refreshLockUntil>now?'refreshing':!metadata?.generatedAt||!versionOk?'miss':partial?'partial':age!==null&&age<AMENDMENT_LIST_TTL_MS?'fresh':'stale';
  return {cacheStatus,stale:cacheStatus==='stale'||(cacheStatus==='partial'&&age!==null&&age>=AMENDMENT_LIST_TTL_MS),partial:cacheStatus==='partial',cacheAgeMs:age,generatedAt:metadata?.generatedAt||null,lastAttemptAt:metadata?.lastAttemptAt||null,lastSuccessAt:metadata?.lastSuccessAt||null,nextScheduledRefreshAt:metadata?.lastAttemptAt?metadata.lastAttemptAt+AMENDMENT_SOURCE_TTL_MS:null,contentHash:metadata?.contentHash||null,schemaVersion:metadata?.schemaVersion??AMENDMENT_CACHE_SCHEMA_VERSION};
}
