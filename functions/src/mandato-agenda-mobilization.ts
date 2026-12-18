import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { FieldPath, Timestamp, type DocumentSnapshot, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { assertMandatoOperationalAction, mandatoAuthorizationError, readMandatoAuthorization } from './mandato-authorization';
import { decodeScopedCursor, encodeScopedCursor } from './mandato-page-cursor';
import { MobilizationContractError, parseMobilizationRequest } from './mandato-agenda-mobilization-contract';
import { suggestAgendaMobilization } from './mandato-agenda-suggestion';

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const deny = (reason: string, code: ConstructorParameters<typeof HttpsError>[0] = 'failed-precondition'): never => {
  throw new HttpsError(code, 'Mobilização indisponível.', { reason });
};
function revision(doc: DocumentSnapshot, key: Uint8Array) {
  if (!doc.updateTime) deny('REVISION_UNAVAILABLE', 'unavailable');
  return createHmac('sha256', key).update(JSON.stringify([doc.id,
    `${doc.updateTime!.seconds}:${doc.updateTime!.nanoseconds}`])).digest('base64url');
}
function equal(a: string, b: string) {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
function eligible(type: 'leader' | 'supporter', row: Record<string, unknown>) {
  return type === 'leader' ? row.type === 'leader' && row.active === true :
    row.participation === 'supporter' && row.status === 'active';
}
function phone(row: Record<string, unknown>) {
  return typeof row.phone === 'string' && row.phone.length <= 40 ? row.phone : null;
}
function project(type: 'leader' | 'supporter', doc: DocumentSnapshot, contacts: boolean) {
  const row = doc.data() ?? {};
  if (!eligible(type, row) || typeof row.name !== 'string' || !row.name.trim() || row.name.length > 200) return null;
  return { personType: type, personId: doc.id, name: row.name,
    leaderId: type === 'supporter' && typeof row.rootLeaderId === 'string' ? row.rootLeaderId : null,
    ...(contacts ? { phone: phone(row) } : {}) };
}

/** C02-only adapter; the Callable gate is disabled by default. */
export async function handleMandatoAgendaMobilization(db: Firestore, uid: string | undefined, value: unknown,
  options: { enabled: boolean; cursorKey: Uint8Array }) {
  if (!options.enabled) deny('POLICY_UNAVAILABLE');
  let input: ReturnType<typeof parseMobilizationRequest>;
  try { input = parseMobilizationRequest(value); }
  catch (error) { if (error instanceof MobilizationContractError) deny('INVALID_REQUEST', 'invalid-argument'); throw error; }
  if (!uid) deny('AUTH_REQUIRED', 'unauthenticated');
  const actorUid = uid as string;
  async function authorize(tx: Transaction) {
    const context = await readMandatoAuthorization(db, tx, actorUid);
    if (context.actor.policyVersion !== 2) deny('ACTION_FORBIDDEN', 'permission-denied');
    assertMandatoOperationalAction(context.actor, 'politica.agenda.read', context.tenantId);
    assertMandatoOperationalAction(context.actor, input.action === 'saveAssignments' || input.action === 'inspectOperation'
      ? 'politica.agenda.mobilizacao.write' : 'politica.agenda.mobilizacao.read', context.tenantId);
    const contacts = context.actor.permissions.some(permission => permission === 'politica.agenda.contatos.read');
    if (contacts) assertMandatoOperationalAction(context.actor, 'politica.agenda.contatos.read', context.tenantId);
    return { tenantId: context.tenantId, memberRevision: context.actor.revision,
      policyRevision: (context.actor as { policyRevision?: number }).policyRevision ?? 0, contacts };
  }
  const current = () => db.runTransaction(authorize, { readOnly: true }).catch(mandatoAuthorizationError);
  const scope = await current();
  async function revalidate() {
    const fresh = await current();
    if (JSON.stringify(fresh) !== JSON.stringify(scope)) deny('ACTION_FORBIDDEN', 'permission-denied');
  }
  if (input.action === 'inspectOperation') {
    const receipt = await db.collection('mandatoOfficialAgendaMobilizationOperations')
      .doc(digest([scope.tenantId, actorUid, input.operationId])).get();
    await revalidate();
    return receipt.exists && receipt.get('tenantId') === scope.tenantId && receipt.get('actorUid') === actorUid
      ? receipt.get('result') : { status: 'unknown' };
  }
  const eventRef = db.collection('events').doc(input.eventId);
  const event = await eventRef.get();
  await revalidate();
  if (!event.exists || event.get('tenantId') !== scope.tenantId) deny('RESOURCE_UNAVAILABLE', 'not-found');
  if (input.action === 'suggest') return suggestAgendaMobilization(db, scope.tenantId, event,
    input.quantity, input.collaborationFilter, scope.contacts, revalidate);
  if (input.action === 'getAssignments') {
    const raw = event.get('mobilizationAssignments');
    if (raw != null && (!Array.isArray(raw) || raw.length > 50)) deny('DATA_INCOMPATIBLE', 'unavailable');
    const persisted: Record<string, unknown>[] = (raw ?? []).map((entry: unknown) => {
      if (!entry || typeof entry !== 'object') deny('DATA_INCOMPATIBLE', 'unavailable');
      const row = entry as Record<string, unknown>;
      if (!['leader', 'supporter'].includes(row.personType as string) || typeof row.personId !== 'string' ||
          !['music', 'instrument', 'video', 'general'].includes(row.function as string)) deny('DATA_INCOMPATIBLE', 'unavailable');
      return row;
    });
    const refs = persisted.map(row => db.collection(row.personType === 'leader' ? 'sources' : 'people').doc(row.personId as string));
    const people = refs.length ? await db.getAll(...refs) : [];
    await revalidate();
    const assignments = persisted.map((row, index) => {
      const person = people[index], current = person?.data() ?? {};
      const available = person?.exists && current.tenantId === scope.tenantId &&
        eligible(row.personType as 'leader' | 'supporter', current);
      return { personType: row.personType, personId: row.personId, function: row.function,
        name: available && typeof current.name === 'string' ? current.name.slice(0, 200) : 'Pessoa indisponível',
        ...(scope.contacts ? { phone: available ? phone(current) : null } : {}) };
    });
    return { assignments, revision: revision(event, options.cursorKey), contacts: scope.contacts };
  }
  if (input.action === 'rosterPage') {
    // The existing records have no indexed normalized name. Bound the tenant scan explicitly.
    const rows: Array<NonNullable<ReturnType<typeof project>>> = [];
    let invalidRows = false;
    for (const [collection, type] of [['sources', 'leader'], ['people', 'supporter']] as const) {
      const snapshot = await db.collection(collection).where('tenantId', '==', scope.tenantId)
        .orderBy(FieldPath.documentId()).limit(2001).get();
      await revalidate();
      if (snapshot.size > 2000) deny('ROSTER_SCAN_LIMIT', 'resource-exhausted');
      for (const doc of snapshot.docs) {
        if (doc.get('tenantId') !== scope.tenantId) deny('DATA_INCOMPATIBLE', 'unavailable');
        const item = project(type, doc, scope.contacts);
        if (item) rows.push(item);
        else if (eligible(type, doc.data() ?? {})) invalidRows = true;
      }
    }
    const term = input.query.toLocaleLowerCase('pt-BR');
    const matches = rows.filter(item => item.name.toLocaleLowerCase('pt-BR').includes(term))
      .sort((a, b) => a.personType.localeCompare(b.personType) || a.personId.localeCompare(b.personId));
    const cursorScope = ['mandatoAgendaMobilization.v1', scope.tenantId, actorUid, String(scope.memberRevision),
      String(scope.policyRevision), String(scope.contacts), input.eventId, term];
    const after = input.cursor ? decodeScopedCursor(input.cursor, options.cursorKey, cursorScope) : undefined;
    if (input.cursor && !after) deny('CURSOR_INVALID');
    const position = after ? matches.findIndex(item => digest([item.personType, item.personId]) === after) : -1;
    if (after && position < 0) deny('CURSOR_INVALID');
    const items = matches.slice(position + 1, position + 1 + input.limit);
    const last = items.at(-1);
    await revalidate();
    return { items, coverage: invalidRows ? 'partial' : 'complete',
      coverageReason: invalidRows ? 'INVALID_LEGACY_ROW' : null, contacts: scope.contacts,
      nextCursor: last && position + 1 + items.length < matches.length
        ? encodeScopedCursor(digest([last.personType, last.personId]), options.cursorKey, cursorScope) : null };
  }
  if (input.action !== 'saveAssignments') return deny('INVALID_REQUEST', 'invalid-argument');
  const receiptRef = db.collection('mandatoOfficialAgendaMobilizationOperations')
    .doc(digest([scope.tenantId, actorUid, input.operationId]));
  const payloadHash = digest([input.eventId, input.expectedRevision, input.assignments]);
  return db.runTransaction(async tx => {
    const fresh = await authorize(tx);
    if (JSON.stringify(fresh) !== JSON.stringify(scope)) deny('ACTION_FORBIDDEN', 'permission-denied');
    const receipt = await tx.get(receiptRef);
    if (receipt.exists) {
      if (receipt.get('payloadHash') !== payloadHash) deny('OPERATION_CONFLICT', 'aborted');
      return receipt.get('result');
    }
    const currentEvent = await tx.get(eventRef);
    if (!currentEvent.exists || currentEvent.get('tenantId') !== scope.tenantId) deny('RESOURCE_UNAVAILABLE', 'not-found');
    if (!equal(revision(currentEvent, options.cursorKey), input.expectedRevision)) deny('REVISION_CONFLICT', 'aborted');
    const refs = input.assignments.map(item => db.collection(item.personType === 'leader' ? 'sources' : 'people').doc(item.personId));
    const people = refs.length ? await tx.getAll(...refs) : [];
    const resolved = input.assignments.map((item, index) => {
      const doc = people[index], row: Record<string, unknown> = doc?.data() ?? {};
      if (!doc?.exists || row.tenantId !== scope.tenantId || !eligible(item.personType, row) ||
          typeof row.name !== 'string' || !row.name.trim() || row.name.length > 200) deny('PERSON_UNAVAILABLE', 'failed-precondition');
      return { ...item, name: row.name, phone: phone(row) };
    });
    const now = Timestamp.now();
    tx.update(eventRef, { mobilizationAssignments: resolved, mobilizationUpdatedAt: now });
    const result = { status: 'confirmed', operationId: input.operationId, eventId: input.eventId,
      assignmentCount: resolved.length, revision: null };
    tx.create(receiptRef, { tenantId: scope.tenantId, actorUid, action: input.action,
      payloadHash, result, createdAt: now });
    tx.create(db.collection('mandatoOfficialAgendaMobilizationAudit').doc(), {
      tenantId: scope.tenantId, actorUid, action: input.action, eventId: input.eventId,
      operationId: input.operationId, assignmentCount: resolved.length, createdAt: now });
    return result;
  }).catch(mandatoAuthorizationError);
}
