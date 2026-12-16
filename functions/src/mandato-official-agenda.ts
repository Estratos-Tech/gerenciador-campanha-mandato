import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Firestore, Transaction, DocumentSnapshot } from 'firebase-admin/firestore';
import { FieldPath, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { parseOfficialAgendaRequest, OfficialAgendaContractError, type OfficialAgendaFields } from './mandato-official-agenda-contract';
import { readMandatoAuthorization, assertMandatoOperationalAction, mandatoAuthorizationError } from './mandato-authorization';
import { encodeScopedCursor, decodeScopedCursor } from './mandato-page-cursor';
import { queryMandatePublicData } from './mandate-public';

const unavailable = () => new HttpsError('failed-precondition', 'Agenda Oficial indisponível.', { reason: 'POLICY_UNAVAILABLE' });
const invalid = () => new HttpsError('invalid-argument', 'Consulta de agenda inválida.', { reason: 'INVALID_REQUEST' });
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const revision = (doc: DocumentSnapshot, key: Uint8Array) => {
  const version = doc.updateTime && `${doc.updateTime.seconds}:${doc.updateTime.nanoseconds}`;
  if (!version) throw new HttpsError('unavailable', 'Revisão indisponível.');
  return createHmac('sha256', key).update(JSON.stringify([doc.id, version])).digest('base64url');
};
const sameRevision = (actual: string, expected: string) => {
  const a = Buffer.from(actual), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
const iso = (value: unknown): string | null => value instanceof Timestamp ? value.toDate().toISOString() : null;
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});
const agendaDay = (instant: string) => dayFormatter.format(new Date(instant));
// Find the first UTC millisecond of a civil day; this also covers historical DST changes.
function dayStart(day: string) {
  const center = Date.parse(`${day}T00:00:00.000Z`);
  let low = center - 36 * 3600000, high = center + 36 * 3600000;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (dayFormatter.format(new Date(mid)) < day) low = mid;
    else high = mid;
  }
  return Timestamp.fromMillis(high);
}
const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00.000Z`) + 86400000).toISOString().slice(0, 10);
const before = (left: Timestamp, right: Timestamp) => left.toMillis() < right.toMillis();
const display = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.length <= max ? value : null;

function project(doc: DocumentSnapshot, key: Uint8Array, detail = false) {
  const row = doc.data() ?? {};
  const startsAt = iso(row.startsAt);
  if (!startsAt) return null;
  return {
    id: doc.id, revision: revision(doc, key), title: display(row.title, 200) ?? 'Título indisponível',
    startsAt, endsAt: iso(row.endsAt), allDay: row.allDay === true,
    address: display(row.address, 500) ?? '',
    calendarType: row.calendarType === 'team_coverage' ? 'team_coverage' : 'ulissis',
    status: ['scheduled', 'completed', 'canceled'].includes(row.status) ? row.status : 'scheduled',
    churchCommunityId: display(row.churchCommunityId, 128), churchType: display(row.churchType, 80),
    churchName: display(row.churchName, 200), churchAddress: display(row.churchAddress, 500),
    churchRegion: display(row.churchRegion, 160),
    needsFilmmaker: row.needsFilmmaker === true, needsCoverageTeam: row.needsCoverageTeam === true,
    ...(detail ? { notes: display(row.notes, 2000) } : {}),
  };
}

function publicRows(value: unknown) {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { rows?: unknown }).rows))
    throw new HttpsError('unavailable', 'Fonte de agenda indisponível.');
  const data = value as { rows: unknown[]; warnings?: unknown; scope?: unknown; checkedAt?: unknown };
  const rows = data.rows.slice(0, 2000).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    if (typeof row.start !== 'string' || !Number.isFinite(Date.parse(row.start))) return [];
    return [{ id: display(row.id, 128), title: display(row.title, 2000), start: row.start,
      place: display(row.place, 500), status: display(row.status, 160),
      source: display(row.source, 160),
      url: typeof row.url === 'string' && row.url.length <= 2048 && row.url.startsWith('https://') ? row.url : null }];
  });
  const warnings = Array.isArray(data.warnings) ? data.warnings.filter((v): v is string => typeof v === 'string').slice(0, 20) : [];
  const partial = warnings.length > 0 || rows.length !== data.rows.length || data.rows.length > 2000;
  return { rows, scope: display(data.scope, 300), warnings,
    coverage: partial ? 'partial' as const : 'complete' as const,
    checkedAt: typeof data.checkedAt === 'string' && Number.isFinite(Date.parse(data.checkedAt)) ? data.checkedAt : new Date().toISOString() };
}

/** Separate C02 adapter. Gate and grants default to off; no legacy client writes are widened. */
export async function handleMandatoOfficialAgenda(db: Firestore, uid: string | undefined, value: unknown,
  options: { enabled: boolean; cursorKey: Uint8Array; publicQuery?: typeof queryMandatePublicData }) {
  if (!options.enabled) throw unavailable();
  let input: ReturnType<typeof parseOfficialAgendaRequest>;
  try { input = parseOfficialAgendaRequest(value); }
  catch (error) { if (error instanceof OfficialAgendaContractError) throw invalid(); throw error; }
  if (!uid) throw new HttpsError('unauthenticated', 'Entre no sistema.');
  async function authorize(tx: Transaction) {
    const context = await readMandatoAuthorization(db, tx, uid);
    if (context.actor.policyVersion !== 2) throw new HttpsError('permission-denied', 'Agenda indisponível para este vínculo.');
    assertMandatoOperationalAction(context.actor, 'politica.agenda.read', context.tenantId);
    if (input.action === 'saveCommitment') assertMandatoOperationalAction(context.actor, 'politica.agenda.write', context.tenantId);
    return { tenantId: context.tenantId, memberRevision: context.actor.revision,
      policyRevision: context.actor.policyRevision };
  }
  async function current() {
    try { return await db.runTransaction(authorize, { readOnly: true }); }
    catch (error) { mandatoAuthorizationError(error); }
  }
  const scope = await current();
  async function revalidate() {
    const fresh = await current();
    if (fresh.tenantId !== scope.tenantId || fresh.memberRevision !== scope.memberRevision ||
        fresh.policyRevision !== scope.policyRevision) throw new HttpsError('permission-denied', 'Acesso alterado.');
  }
  if (input.action === 'publicAgenda') {
    let result: ReturnType<typeof publicRows>;
    try { result = publicRows(await (options.publicQuery ?? queryMandatePublicData)(
      { action: 'agenda', source: input.source, date: input.date, days: input.days })); }
    catch (error) { if (error instanceof HttpsError && error.code === 'invalid-argument') throw error;
      throw new HttpsError('unavailable', 'Fonte de agenda indisponível.'); }
    await revalidate();
    return { source: input.source, date: input.date, days: input.days, ...result };
  }
  const events = db.collection('events');
  if (input.action === 'getCommitment') {
    const doc = await events.doc(input.id).get();
    await revalidate();
    if (!doc.exists || doc.get('tenantId') !== scope.tenantId) throw new HttpsError('not-found', 'Compromisso indisponível.');
    const item = project(doc, options.cursorKey, true);
    if (!item) throw new HttpsError('unavailable', 'Compromisso inválido.');
    return { item };
  }
  if (input.action === 'listCommitments') {
    const start = dayStart(input.start), end = dayStart(nextDay(input.end));
    const cursorScope = ['mandatoOfficialAgenda.v2', scope.tenantId, uid, String(scope.memberRevision),
      String(scope.policyRevision), input.start, input.end] as const;
    let anchor: DocumentSnapshot | null = null;
    if (input.cursor) {
      const id = decodeScopedCursor(input.cursor, options.cursorKey, cursorScope);
      anchor = id ? await events.doc(id).get() : null;
      await revalidate();
      const begins = anchor?.get('startsAt'), finishes = anchor?.get('endsAt');
      if (!anchor?.exists || anchor.get('tenantId') !== scope.tenantId || !(begins instanceof Timestamp) ||
          !before(begins, end) ||
          (before(begins, start) && (!(finishes instanceof Timestamp) || before(finishes, start))))
        throw new HttpsError('failed-precondition', 'Página da agenda alterada.', { reason: 'CURSOR_INVALID' });
    }
    const source = events.where('tenantId', '==', scope.tenantId);
    const ordered = (query: FirebaseFirestore.Query) => query.orderBy('startsAt').orderBy(FieldPath.documentId());
    const matches: DocumentSnapshot[] = [];
    if (!anchor || before(anchor.get('startsAt') as Timestamp, start)) {
      const crossingBase = source.where('startsAt', '<', start).where('endsAt', '>=', start)
        .orderBy('startsAt').orderBy('endsAt').orderBy(FieldPath.documentId());
      const crossing = (anchor ? crossingBase.startAfter(anchor.get('startsAt'), anchor.get('endsAt'), anchor.id)
        : crossingBase).limit(input.limit + 1);
      const snapshot = await crossing.get();
      await revalidate();
      matches.push(...snapshot.docs);
    }
    if (matches.length <= input.limit) {
      const within = ordered(source.where('startsAt', '>=', start).where('startsAt', '<', end));
      const snapshot = await (anchor && !before(anchor.get('startsAt') as Timestamp, start)
        ? within.startAfter(anchor.get('startsAt'), anchor.id) : within)
        .limit(input.limit + 1 - matches.length).get();
      await revalidate();
      matches.push(...snapshot.docs);
    }
    const items = matches.map(doc => {
      if (doc.get('tenantId') !== scope.tenantId) throw new HttpsError('unavailable', 'Compromisso inválido.');
      const item = project(doc, options.cursorKey);
      if (!item || agendaDay(item.startsAt) > input.end || agendaDay(item.endsAt ?? item.startsAt) < input.start)
        throw new HttpsError('unavailable', 'Compromisso inválido.');
      return item;
    });
    const page = items.slice(0, input.limit);
    const last = page.at(-1);
    return { items: page, nextCursor: last && items.length > input.limit
      ? encodeScopedCursor(last.id, options.cursorKey, cursorScope) : null,
      coverage: 'partial', coverageReason: 'UNINDEXED_LEGACY_ROWS' };
  }
  const receiptRef = db.collection('mandatoOfficialAgendaOperations')
    .doc(digest([scope.tenantId, uid, input.operationId]));
  if (input.action === 'inspectOperation') {
    const receipt = await receiptRef.get();
    await revalidate();
    if (!receipt.exists || receipt.get('tenantId') !== scope.tenantId || receipt.get('actorUid') !== uid)
      return { status: 'unknown' };
    if (receipt.get('action') === 'saveCommitment') {
      const grant = await db.runTransaction(async tx => {
        const context = await readMandatoAuthorization(db, tx, uid);
        assertMandatoOperationalAction(context.actor, 'politica.agenda.write', context.tenantId);
        return context.tenantId;
      }, { readOnly: true }).catch(mandatoAuthorizationError);
      if (grant !== scope.tenantId) throw new HttpsError('permission-denied', 'Acesso alterado.');
    }
    return receipt.get('result');
  }
  const payloadHash = digest([input.id, input.expectedRevision, input.fields]);
  const result = await db.runTransaction(async tx => {
    const fresh = await authorize(tx);
    if (fresh.tenantId !== scope.tenantId || fresh.memberRevision !== scope.memberRevision ||
        fresh.policyRevision !== scope.policyRevision) throw new HttpsError('permission-denied', 'Acesso alterado.');
    const receipt = await tx.get(receiptRef);
    if (receipt.exists) {
      if (receipt.get('payloadHash') !== payloadHash) throw new HttpsError('aborted', 'Operação reutilizada com outra alteração.');
      return receipt.get('result');
    }
    const ref = input.id ? events.doc(input.id) : events.doc();
    const previous = input.id ? await tx.get(ref) : null;
    if (input.id && (!previous?.exists || previous.get('tenantId') !== scope.tenantId))
      throw new HttpsError('not-found', 'Compromisso indisponível.');
    if (previous && !sameRevision(revision(previous, options.cursorKey), input.expectedRevision!))
      throw new HttpsError('aborted', 'Compromisso alterado. Recarregue antes de salvar.');
    const fields: OfficialAgendaFields = input.fields;
    const now = Timestamp.now();
    const values = { ...fields, startsAt: Timestamp.fromDate(new Date(fields.startsAt)),
      endsAt: fields.endsAt ? Timestamp.fromDate(new Date(fields.endsAt)) : null,
      updatedAt: now, updatedBy: uid };
    if (previous) {
      const locationChanged = (['address', 'churchCommunityId', 'churchAddress'] as const)
        .some(key => (previous.get(key) ?? null) !== (fields[key] ?? null));
      tx.update(ref, locationChanged
        ? { ...values, latitude: FieldValue.delete(), longitude: FieldValue.delete() }
        : values);
    }
    else tx.create(ref, { ...values, tenantId: scope.tenantId, createdAt: now, createdBy: uid });
    const response = { status: 'confirmed', operationId: input.operationId, id: ref.id, revision: null };
    tx.create(receiptRef, { tenantId: scope.tenantId, actorUid: uid, action: input.action,
      payloadHash, result: response, createdAt: now });
    tx.create(db.collection('mandatoOfficialAgendaAudit').doc(), { tenantId: scope.tenantId,
      actorUid: uid, action: input.id ? 'updateCommitment' : 'createCommitment', targetId: ref.id,
      operationId: input.operationId, createdAt: now });
    return response;
  }).catch(mandatoAuthorizationError);
  return result;
}
