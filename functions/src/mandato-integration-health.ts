const sources = ['transparencia', 'transferegov', 'parcerias', 'siop_graphql', 'siop_soap'] as const;
type Source = typeof sources[number];
export type ActiveSource = Exclude<Source, 'siop_soap'>;
type AttemptStatus = 'ok' | 'partial' | 'error' | 'unavailable' | 'not_linked';

interface Scope {
  tenantId: string;
  year: number;
  authorCode: string;
}

export interface HealthRecord extends Scope {
  source: ActiveSource;
  attempt?: { status: unknown; checkedAt: unknown };
  lastGood?: { successAt: unknown; sourcePublishedAt: unknown };
}

export type GraphqlCredential = 'not_configured' | 'configured' | 'unavailable' | 'unknown';
type Credential = GraphqlCredential | 'not_required' | 'not_supported';
export interface MandatoSourceHealthItem {
  source: Source;
  credential: Credential;
  lastAttempt: { status: AttemptStatus; checkedAt: string } | null;
  lastGoodSnapshot: { successAt: string; sourcePublishedAt: string | null } | null;
}
export interface MandatoSourceHealth {
  version: 1;
  year: number;
  sources: MandatoSourceHealthItem[];
}

interface HealthObservation {
  identityFingerprint: string;
  lastAttempt: { status: AttemptStatus; checkedAt: unknown };
  lastGoodSnapshot: { successAt: unknown; sourcePublishedAt: unknown } | null;
}

/** The collector calls this after verifying the author for the observed scope. */
export function recordMandatoSourceObservation(
  scope: string, identityFingerprint: string, status: AttemptStatus, checkedAt: unknown,
  previous: { scope?: unknown; mandatoHealth?: HealthObservation } | undefined, sourcePublishedAt: unknown = null,
): HealthObservation {
  const prior = previous?.scope === scope && previous.mandatoHealth?.identityFingerprint === identityFingerprint
    ? previous.mandatoHealth.lastGoodSnapshot : null;
  return {
    identityFingerprint,
    lastAttempt: { status, checkedAt },
    lastGoodSnapshot: status === 'ok' ? { successAt: checkedAt, sourcePublishedAt } : prior ?? null,
  };
}

function timestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? value : null;
}

function publication(value: unknown): string | null {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return timestamp(`${value}T00:00:00.000Z`) ? value : null;
  if (typeof value !== 'string') return null;
  const matched = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!matched || !timestamp(`${matched[1]}.${(matched[2] ?? '').padEnd(3, '0')}Z`)) return null;
  const normalized = new Date(value).toISOString();
  return timestamp(normalized);
}

function status(value: unknown): value is AttemptStatus {
  return value === 'ok' || value === 'partial' || value === 'error' || value === 'unavailable' || value === 'not_linked';
}

function credentialState(value: unknown): GraphqlCredential {
  return value === 'not_configured' || value === 'configured' || value === 'unavailable' ? value : 'unknown';
}

/**
 * Pure projection of server-verified metadata. Callers must authorize tenant and
 * resolve the official author before reading the source records.
 */
export function projectMandatoSourceHealth(
  scope: Scope, records: readonly HealthRecord[], graphqlCredential: unknown,
): MandatoSourceHealth {
  return {
    version: 1,
    year: scope.year,
    sources: sources.map(source => {
      if (source === 'siop_soap') {
        return { source, credential: 'not_supported', lastAttempt: null, lastGoodSnapshot: null };
      }
      const matches = records.filter(record => record.source === source && record.tenantId === scope.tenantId &&
        record.year === scope.year && record.authorCode === scope.authorCode);
      // A duplicate is ambiguous: avoid selecting or merging evidence from different attempts.
      const record = matches.length === 1 ? matches[0] : undefined;
      const checkedAt = timestamp(record?.attempt?.checkedAt);
      const observed = record?.attempt?.status;
      const successAt = timestamp(record?.lastGood?.successAt);
      const credential = source === 'siop_graphql' ? credentialState(graphqlCredential) : 'not_required';
      return {
        source,
        credential,
        lastAttempt: checkedAt && status(observed) ? { status: observed, checkedAt } : null,
        lastGoodSnapshot: successAt ? { successAt, sourcePublishedAt: publication(record?.lastGood?.sourcePublishedAt) } : null,
      };
    }),
  };
}
