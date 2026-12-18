/** Internal C02 Official Agenda commitment reader. No Callable, destination or profile grant is enabled. */
import { createHash } from 'node:crypto';
import { FieldPath, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from './mandato-authorization';
import { decodeScopedCursor, encodeScopedCursor } from './mandato-page-cursor';
import { parseOfficialAgendaRequest, OfficialAgendaContractError } from './mandato-official-agenda-contract';

type ListRequest = Extract<ReturnType<typeof parseOfficialAgendaRequest>, { action: 'listCommitments' }>;
type GetRequest = Extract<ReturnType<typeof parseOfficialAgendaRequest>, { action: 'getCommitment' }>;
type ReadRequest = ListRequest | GetRequest;
type Scope = { tenantId: string; version: readonly string[] };
type Commitment = ReturnType<typeof projectCommitment>;

export class OfficialAgendaDataError extends Error {
  readonly reason = 'DATA_INCOMPATIBLE';
  constructor() { super('Compromisso incompatível.'); }
}
const incompatible = (): never => { throw new OfficialAgendaDataError(); };
function fail(reason: string, code: ConstructorParameters<typeof HttpsError>[0] = 'failed-precondition'): never {
  throw new HttpsError(code, 'Agenda Oficial indisponível.', { reason });
}
function timestamp(value: unknown): string {
  if (!value || typeof value !== 'object' || !('toDate' in value) ||
      typeof value.toDate !== 'function') incompatible();
  const date = (value as { toDate: () => Date }).toDate();
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) incompatible();
  return date.toISOString();
}
function optionalText(value: unknown): string | null {
  return value == null ? null : typeof value === 'string' ? value : incompatible();
}
function optionalBoolean(value: unknown): boolean {
  return value == null ? false : typeof value === 'boolean' ? value : incompatible();
}
function civilDay(instant: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric',
    month: '2-digit', day: '2-digit' }).format(new Date(instant));
}
function revision(tenantId: string, id: string, updateTime: unknown): string {
  if (!updateTime || typeof updateTime !== 'object' ||
      !('seconds' in updateTime) || !('nanoseconds' in updateTime) ||
      !Number.isSafeInteger(updateTime.seconds) || !Number.isInteger(updateTime.nanoseconds)) incompatible();
  const version = updateTime as { seconds: number; nanoseconds: number };
  return createHash('sha256').update(JSON.stringify([tenantId, 'events', id,
    version.seconds, version.nanoseconds])).digest('base64url');
}

/** A list projection never includes roster, contacts, assignments or notes. */
export function projectCommitment(tenantId: string, snapshot: DocumentSnapshot,
  detail = false) {
  if (!snapshot.exists) incompatible();
  const row = snapshot.data() ?? {};
  if (row.tenantId !== tenantId || typeof row.title !== 'string' || !row.title.trim() ||
      typeof row.address !== 'string' || !['scheduled', 'completed', 'canceled'].includes(row.status) ||
      (row.calendarType != null && !['ulissis', 'team_coverage'].includes(row.calendarType))) incompatible();
  const startsAt = timestamp(row.startsAt);
  const endsAt = row.endsAt == null ? null : timestamp(row.endsAt);
  if (endsAt !== null && endsAt <= startsAt) incompatible();
  const projected = {
    id: snapshot.id,
    revision: revision(tenantId, snapshot.id, snapshot.updateTime),
    title: row.title as string,
    startsAt,
    endsAt,
    allDay: optionalBoolean(row.allDay),
    address: row.address as string,
    calendarType: (row.calendarType ?? 'ulissis') as 'ulissis' | 'team_coverage',
    status: row.status as 'scheduled' | 'completed' | 'canceled',
    churchCommunityId: optionalText(row.churchCommunityId),
    churchType: optionalText(row.churchType),
    churchName: optionalText(row.churchName),
    churchAddress: optionalText(row.churchAddress),
    churchRegion: optionalText(row.churchRegion),
    needsFilmmaker: optionalBoolean(row.needsFilmmaker),
    needsCoverageTeam: optionalBoolean(row.needsCoverageTeam),
  };
  return detail ? { ...projected, notes: optionalText(row.notes) } : projected;
}

export function commitmentOverlaps(item: Pick<Commitment, 'startsAt' | 'endsAt'>, start: string, end: string): boolean {
  const first = civilDay(item.startsAt);
  const finalInstant = item.endsAt && Date.parse(item.endsAt) > Date.parse(item.startsAt)
    ? new Date(Date.parse(item.endsAt) - 1).toISOString() : item.startsAt;
  const last = civilDay(finalInstant);
  return first <= end && last >= start;
}

export async function handleOfficialAgendaRead(db: Firestore, uid: string | undefined, value: unknown,
  cursorKey: Uint8Array, enabled = false) {
  if (!enabled) fail('POLICY_UNAVAILABLE');
  let request: ReadRequest;
  try {
    const parsed = parseOfficialAgendaRequest(value);
    if (parsed.action !== 'listCommitments' && parsed.action !== 'getCommitment')
      fail('RESOURCE_UNAVAILABLE', 'not-found');
    request = parsed;
  } catch (error) {
    if (error instanceof OfficialAgendaContractError) fail('INVALID_REQUEST', 'invalid-argument');
    throw error;
  }
  if (!uid) fail('AUTH_REQUIRED', 'unauthenticated');
  async function authorize(): Promise<Scope> {
    try {
      return await db.runTransaction(async (tx) => {
        const context = await readMandatoAuthorization(db, tx, uid);
        if (context.actor.policyVersion !== 2) fail('ACTION_FORBIDDEN', 'permission-denied');
        assertMandatoOperationalAction(context.actor, 'politica.agenda.read', context.tenantId);
        const agreementTime = context.tenant.platformBillingVersion === 1
          ? (await tx.get(db.doc(`mandatoBillingAgreements/${context.tenantId}`))).updateTime : null;
        return { tenantId: context.tenantId,
          version: [String(context.actor.revision), String(context.actor.policyRevision),
            agreementTime ? `${agreementTime.seconds}.${agreementTime.nanoseconds}` : 'legacy',
            [...context.actor.permissions].sort().join(',')] };
      }, { readOnly: true });
    } catch (error) { mandatoAuthorizationError(error); }
  }
  const scope = await authorize();
  let result: unknown;
  try {
    if (request.action === 'getCommitment') {
      const snapshot = await db.doc(`events/${request.id}`).get();
      if (!snapshot.exists || snapshot.get('tenantId') !== scope.tenantId)
        fail('RESOURCE_UNAVAILABLE', 'not-found');
      result = { version: 1, commitment: projectCommitment(scope.tenantId, snapshot, true) };
    } else {
      // Scan the tenant's source in one bounded window so events starting before the interval
      // are included when their end overlaps it. No incomplete page is presented as complete.
      const source = await db.collection('events').where('tenantId', '==', scope.tenantId)
        .orderBy(FieldPath.documentId()).limit(1001).get();
      if (source.docs.length > 1000) fail('SCAN_LIMIT', 'resource-exhausted');
      const items = source.docs.map((doc) => projectCommitment(scope.tenantId, doc))
        .filter((item) => commitmentOverlaps(item, request.start, request.end))
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
      const cursorScope = [uid, scope.tenantId, ...scope.version, request.start, request.end];
      const after = request.cursor ? decodeScopedCursor(request.cursor, cursorKey, cursorScope) : undefined;
      if (request.cursor && !after) fail('INVALID_CURSOR');
      const position = after ? items.findIndex((item) => item.id === after) : -1;
      if (after && position < 0) fail('INVALID_CURSOR');
      const page = items.slice(position + 1, position + 1 + request.limit);
      const hasMore = position + 1 + request.limit < items.length;
      result = { version: 1, start: request.start, end: request.end, coverage: 'complete',
        consistency: 'live', items: page, nextCursor: hasMore
          ? encodeScopedCursor(page[page.length - 1].id, cursorKey, cursorScope) : null };
    }
  } catch (error) {
    if (error instanceof OfficialAgendaDataError) fail('DATA_INCOMPATIBLE');
    throw error;
  }
  const current = await authorize();
  if (JSON.stringify(current) !== JSON.stringify(scope)) fail('ACTION_FORBIDDEN', 'permission-denied');
  return result;
}
