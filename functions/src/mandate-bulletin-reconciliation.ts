import { createHash } from 'node:crypto';
import { FieldPath, getFirestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { createFirestoreBulletinStore } from './mandate-bulletins';

const PAGE_SIZE = 100;
const TENANT_ID = /^[\w-]{1,100}$/;
const SHA256_ID = /^[a-f0-9]{64}$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;
const EVIDENCE_CONTROL_CHARACTERS = /[\u0000-\u0009\u000b-\u000c\u000e-\u001f\u007f-\u009f]/;
const root = (db: ReturnType<typeof getFirestore>, tenantId: string) => db.collection('legislativeMonitors').doc(tenantId);
const receiptHash = (value: string) => createHash('sha256').update(value).digest('hex');

function assertTenant(tenantId: unknown): asserts tenantId is string {
  if (typeof tenantId !== 'string' || !TENANT_ID.test(tenantId)) {
    throw new HttpsError('invalid-argument', 'Gabinete inválido.');
  }
}

function millis(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis(): number }).toMillis();
  }
  if (value && typeof value === 'object' && typeof (value as { seconds?: unknown }).seconds === 'number') {
    const timestamp = value as { seconds: number; nanoseconds?: number };
    return timestamp.seconds * 1000 + (timestamp.nanoseconds ?? 0) / 1_000_000;
  }
  return Number.NaN;
}

function displayText(value: unknown, fallback: string, limit: number): string {
  if (typeof value !== 'string') return fallback;
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, limit);
  return text || fallback;
}

export type BulletinDeliveryIssue = {
  deliveryId: string;
  title: string;
  recipientName: string;
  status: 'uncertain' | 'sending';
};

export async function listBulletinDeliveryIssues(tenantId: string, cursor?: string): Promise<{
  items: BulletinDeliveryIssue[];
  nextCursor?: string;
}> {
  assertTenant(tenantId);
  if (cursor !== undefined && (typeof cursor !== 'string' || !SHA256_ID.test(cursor))) {
    throw new HttpsError('invalid-argument', 'Cursor inválido.');
  }

  const db = getFirestore();
  const deliveryCollection = root(db, tenantId).collection('deliveries');
  let query = deliveryCollection.where('status', '==', 'pending')
    .orderBy(FieldPath.documentId()).limit(PAGE_SIZE + 1);
  if (cursor) query = query.startAfter(cursor);
  const page = await query.get();
  const hasMore = page.docs.length > PAGE_SIZE;
  const documents = page.docs.slice(0, PAGE_SIZE);
  if (documents.some(document => !SHA256_ID.test(document.id))) {
    throw new HttpsError('failed-precondition', 'A fila contém um identificador de entrega inválido.');
  }

  const rows = documents.flatMap(document => {
    const delivery = document.data();
    if (delivery.tenantId !== tenantId || typeof delivery.recipientUid !== 'string' ||
        !delivery.recipientUid || typeof delivery.eventId !== 'string' || !delivery.eventId) return [];
    return [{ deliveryId: document.id, recipientUid: delivery.recipientUid, eventId: delivery.eventId }];
  });
  const eventsByRecipient = new Map<string, string[]>();
  for (const row of rows) {
    eventsByRecipient.set(row.recipientUid, [...(eventsByRecipient.get(row.recipientUid) ?? []), row.eventId]);
  }
  const store = createFirestoreBulletinStore(db as unknown as Parameters<typeof createFirestoreBulletinStore>[0]);
  const stateEntries = await Promise.all([...eventsByRecipient].map(async ([recipientUid, occurrenceIds]) => [
    recipientUid,
    await store.getOccurrenceStates({ tenantId, recipientUid, occurrenceIds }),
  ] as const));
  const states = new Map(stateEntries);
  const now = Date.now();
  const issues: Array<typeof rows[number] & { status: 'uncertain' | 'sending' }> = [];
  for (const row of rows) {
    const state = states.get(row.recipientUid)?.get(row.eventId);
    if (state?.status === 'uncertain') issues.push({ ...row, status: 'uncertain' });
    else if (state?.status === 'sending' && millis(state.leaseUntil) <= now) issues.push({ ...row, status: 'sending' });
  }

  const items = await Promise.all(issues.map(async issue => {
    const [eventSnapshot, recipientSnapshot] = await Promise.all([
      root(db, tenantId).collection('occurrences').doc(issue.eventId).get(),
      db.collection('users').doc(issue.recipientUid).get(),
    ]);
    const event = eventSnapshot.data();
    const recipient = recipientSnapshot.data();
    return {
      deliveryId: issue.deliveryId,
      title: event?.tenantId === tenantId ? displayText(event.title, 'Ocorrência legislativa', 300) : 'Ocorrência legislativa',
      recipientName: recipient?.tenantId === tenantId ? displayText(recipient.name, 'Destinatário', 120) : 'Destinatário',
      status: issue.status,
    };
  }));

  return { items, ...(hasMore ? { nextCursor: documents[documents.length - 1].id } : {}) };
}

export async function reconcileBulletinDelivery(tenantId: string, actorUid: string, input: {
  deliveryId: string;
  decision: 'sent' | 'retryable';
  evidence: string;
  providerMessageId?: string;
}): Promise<{ deliveryId: string; status: 'sent' | 'retryable'; replayed: boolean; queueRepairPending: boolean }> {
  assertTenant(tenantId);
  if (typeof actorUid !== 'string' || !actorUid || actorUid.length > 128 || CONTROL_CHARACTERS.test(actorUid)) {
    throw new HttpsError('invalid-argument', 'Responsável pela conciliação inválido.');
  }
  if (!input || typeof input.deliveryId !== 'string' || !SHA256_ID.test(input.deliveryId)) {
    throw new HttpsError('invalid-argument', 'Entrega inválida.');
  }
  if (input.decision !== 'sent' && input.decision !== 'retryable') {
    throw new HttpsError('invalid-argument', 'Decisão de conciliação inválida.');
  }
  if (typeof input.evidence !== 'string' || !input.evidence.trim() || input.evidence.trim().length > 2000 ||
      EVIDENCE_CONTROL_CHARACTERS.test(input.evidence)) {
    throw new HttpsError('invalid-argument', 'Informe um comprovante de até 2.000 caracteres.');
  }
  const evidence = input.evidence.trim();
  let providerMessageId: string | undefined;
  if (input.providerMessageId !== undefined) {
    if (typeof input.providerMessageId !== 'string' || !input.providerMessageId.trim() ||
        input.providerMessageId.trim().length > 200 || CONTROL_CHARACTERS.test(input.providerMessageId)) {
      throw new HttpsError('invalid-argument', 'Identificador do Gmail inválido.');
    }
    providerMessageId = input.providerMessageId.trim();
  }

  const db = getFirestore();
  const deliverySnapshot = await root(db, tenantId).collection('deliveries').doc(input.deliveryId).get();
  const delivery = deliverySnapshot.data();
  if (!deliverySnapshot.exists || delivery?.tenantId !== tenantId) throw new HttpsError('not-found', 'Entrega não encontrada.');
  if (typeof delivery.recipientUid !== 'string' || !delivery.recipientUid ||
      typeof delivery.eventId !== 'string' || !delivery.eventId) {
    throw new HttpsError('failed-precondition', 'A entrega não contém destinatário e ocorrência válidos.');
  }
  const eventSnapshot = await root(db, tenantId).collection('occurrences').doc(delivery.eventId).get();
  if (!eventSnapshot.exists || eventSnapshot.data()?.tenantId !== tenantId) {
    throw new HttpsError('not-found', 'Ocorrência do gabinete não encontrada.');
  }

  const store = createFirestoreBulletinStore(db as unknown as Parameters<typeof createFirestoreBulletinStore>[0]);
  const previous = (await store.getOccurrenceStates({
    tenantId, recipientUid: delivery.recipientUid, occurrenceIds: [delivery.eventId],
  })).get(delivery.eventId);
  if (delivery.status !== 'pending' && !previous?.reconciledAt) {
    throw new HttpsError('failed-precondition', 'Somente uma entrega pendente pode ser conciliada.');
  }
  const result = await store.reconcile({
    tenantId,
    occurrenceId: delivery.eventId,
    recipientUid: delivery.recipientUid,
    decision: input.decision,
    reconciledBy: actorUid,
    evidence,
    ...(providerMessageId ? { providerMessageId } : {}),
  });
  return {
    deliveryId: input.deliveryId,
    status: input.decision,
    replayed: result.replayed,
    queueRepairPending: input.decision === 'sent',
  };
}
