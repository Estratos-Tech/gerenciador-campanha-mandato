import { createHash, randomUUID } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { HttpsError } from 'firebase-functions/v2/https';
import { mapLimit } from './legislative-monitor-core';
import { runtimeServiceAccount } from './runtime-environment';
import { createGmailBulletinTransport, mandateGmailSecretBindings } from './mandate-gmail';
import {
  bulletinWindowKey, dedupeOccurrences, deliveryDecision, renderBulletin,
  type BulletinOccurrence, type CollectionCoverage,
} from './mandate-bulletin-core';

export const MANDATE_BULLETIN_SCHEDULE = {
  schedule: '0 7,16 * * *',
  timeZone: 'America/Sao_Paulo',
} as const;
const DELIVERY_LEASE_MS = 15 * 60 * 1000;
const BULLETIN_RUN_BUDGET_MS = 480_000;
const MAX_PAGE_SIZE = 100;
const MAX_TRANSACTION_OCCURRENCES = 400;
const MAX_STATE_READS = 100;

export type BulletinDeliveryOutcome = 'sent' | 'retryable' | 'failed' | 'uncertain';
export type Step4PendingOccurrence = { eventId: string; occurrence: Record<string, any>; delivery: Record<string, any> };
export type Step4Coverage = CollectionCoverage & {
  incompleteSources?: string[];
  sources?: Array<{ sourceId: string; status: string; warning?: string | null; error?: string | null }>;
  latestCollection?: { status?: string; startedAt?: unknown; completedAt?: unknown; unsupportedStateUfs?: string[] } | null;
  emptyReason?: string | null;
};
export type Step4PendingPage = {
  items: Step4PendingOccurrence[];
  nextCursor?: string;
  scanComplete: boolean;
  coverage: Step4Coverage;
};
export type Step4OccurrenceApi = {
  listPendingOccurrences(tenantId: string, recipientUid: string, options: { pageSize: number; cursor?: string }): Promise<Step4PendingPage>;
  recordOccurrenceDeliveryResult(tenantId: string, recipientUid: string, result: {
    eventIds: string[]; outcome: 'sent' | 'failed'; attemptedAt: string; providerMessageId?: string;
  }): Promise<unknown>;
};
export type Step4OccurrencePage = { occurrences: BulletinOccurrence[]; nextCursor: string | null; coverage: CollectionCoverage };
export type Step4OccurrenceSource = {
  listPendingOccurrences(tenantId: string, recipientUid: string, options: { pageSize: number; cursor: string | null }): Promise<Step4OccurrencePage>;
  recordOccurrenceDeliveryResult(tenantId: string, recipientUid: string, result: {
    eventIds: string[]; outcome: 'sent' | 'failed'; attemptedAt: string; providerMessageId?: string;
  }): Promise<void>;
};
export type BulletinRecipient = { uid: string; address: string };
export type BulletinSendResult =
  | { status: 'accepted'; providerMessageId?: string }
  | { status: 'retryable' | 'failed' | 'uncertain'; code: string };
export type BulletinTransport = { send(message: { to: string; subject: string; text: string; html: string }): Promise<BulletinSendResult> };

type InterestDb = { collection(name: string): any; runTransaction<T>(callback: (tx: any) => Promise<T>): Promise<T> };
type BulletinStore = ReturnType<typeof createFirestoreBulletinStore>;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const validTenantId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,100}$/.test(value);
const timestampMillis = (value: unknown): number => {
  if (value instanceof Date) return value.getTime();
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') return (value as { toMillis(): number }).toMillis();
  if (value && typeof value === 'object' && typeof (value as { seconds?: unknown }).seconds === 'number') {
    const timestamp = value as { seconds: number; nanoseconds?: number };
    return timestamp.seconds * 1000 + (timestamp.nanoseconds ?? 0) / 1_000_000;
  }
  return Date.parse(String(value ?? ''));
};
const windowRef = (db: InterestDb, tenantId: string, windowKey: string, uid: string) =>
  db.collection('mandateBulletinRuns').doc(tenantId).collection('windows').doc(windowKey).collection('recipients').doc(sha256(uid));
const occurrenceRef = (db: InterestDb, tenantId: string, occurrenceId: string, uid: string) =>
  db.collection('mandateBulletinDeliveries').doc(tenantId).collection('occurrences').doc(sha256(occurrenceId)).collection('recipients').doc(sha256(uid));

export async function resolveMandateBulletinRecipients(tenantId: string, dependencies: {
  db?: InterestDb;
  auth?: { getUser(uid: string): Promise<{ email?: string; disabled?: boolean }> };
} = {}): Promise<BulletinRecipient[]> {
  const db = dependencies.db ?? getFirestore() as unknown as InterestDb;
  const auth = dependencies.auth ?? getAuth();
  const snapshot = await db.collection('users').where('tenantId', '==', tenantId).get();
  const recipients = await mapLimit(snapshot.docs, 8, async (user: { id: string; data(): Record<string, unknown> }) => {
    const profile = user.data();
    if (profile.active !== true || profile.role !== 'admin' || profile.accessScope === 'territory_agenda') return undefined;
    try {
      const account = await auth.getUser(user.id);
      if (!account.disabled && typeof account.email === 'string' && account.email.trim()) {
        return { uid: user.id, address: account.email.trim() };
      }
    } catch { /* Removed or unavailable accounts are omitted from this run. */ }
    return undefined;
  });
  return recipients.filter((recipient): recipient is BulletinRecipient => !!recipient);
}

export function createStep4OccurrenceSource(api: Step4OccurrenceApi): Step4OccurrenceSource {
  return {
    async listPendingOccurrences(tenantId, recipientUid, options) {
      const page = await api.listPendingOccurrences(tenantId, recipientUid, {
        pageSize: Math.min(options.pageSize, MAX_PAGE_SIZE),
        ...(options.cursor ? { cursor: options.cursor } : {}),
      });
      if (!page || !Array.isArray(page.items) || page.items.some((item) => !item || typeof item.eventId !== 'string' ||
          !item.occurrence || typeof item.occurrence !== 'object' || !item.delivery || typeof item.delivery !== 'object') ||
          typeof page.scanComplete !== 'boolean' ||
          !page.coverage || !['complete', 'partial', 'unavailable'].includes(page.coverage.status)) {
        throw new HttpsError('failed-precondition', 'Contrato de ocorrências do passo 4 inválido.');
      }
      const warningNotes = [...new Set(page.items.flatMap(({ occurrence }) =>
        Array.isArray(occurrence.coverageWarnings) ? occurrence.coverageWarnings.filter((value: unknown): value is string => typeof value === 'string') : []))];
      const unavailableSources = page.coverage.unavailableSources ?? page.coverage.incompleteSources;
      const sourceNotes = (page.coverage.sources ?? []).filter((source) => source.status !== 'ok')
        .map((source) => `${source.sourceId}: ${source.warning || 'consulta não concluída'}`);
      const coverage: CollectionCoverage = {
        status: page.coverage.status === 'unavailable' ? 'unavailable' :
          !page.scanComplete || page.coverage.status === 'partial' || warningNotes.length ? 'partial' : 'complete',
        unavailableSources,
        notes: [...new Set([...(page.coverage.notes ?? []), ...sourceNotes, ...warningNotes,
          ...(page.coverage.emptyReason && !page.items.length ? [page.coverage.emptyReason] : []),
          ...(!page.scanComplete ? ['A fila de ocorrências ainda está sendo materializada.'] : [])])],
      };
      const occurrences = page.items.map(({ eventId, occurrence }) => {
        const publication = occurrence.occurredAt ?? occurrence.occurredOn;
        return {
          id: eventId,
          title: typeof occurrence.title === 'string' && occurrence.title.trim() ? occurrence.title : 'Publicação legislativa',
          ...(typeof (occurrence.summary ?? occurrence.body ?? occurrence.content) === 'string'
            ? { summary: occurrence.summary ?? occurrence.body ?? occurrence.content } : {}),
          ...(typeof publication === 'string' ? { publishedAt: publication } : {}),
          ...(typeof occurrence.sourceId === 'string' ? { source: occurrence.sourceId } : {}),
          ...(typeof (occurrence.url ?? occurrence.sourceUrl) === 'string' ? { officialUrl: occurrence.url ?? occurrence.sourceUrl } : {}),
          ...(Array.isArray(occurrence.matchedTerms) ? { matchedTermIds: occurrence.matchedTerms.filter((value: unknown): value is string => typeof value === 'string') } : {}),
        };
      });
      return { occurrences, nextCursor: page.nextCursor ?? null, coverage };
    },
    async recordOccurrenceDeliveryResult(tenantId, recipientUid, result) {
      if (result.eventIds.length > 100) throw new HttpsError('invalid-argument', 'Confirme até 100 ocorrências por chamada.');
      const response = await api.recordOccurrenceDeliveryResult(tenantId, recipientUid, result);
      if (result.outcome === 'sent' && response && typeof response === 'object') {
        const receipt = response as { eventIds?: number; sent?: number; alreadySent?: number };
        if (typeof receipt.eventIds === 'number' && typeof receipt.sent === 'number' && typeof receipt.alreadySent === 'number' &&
            receipt.sent + receipt.alreadySent !== result.eventIds.length) {
          throw new HttpsError('failed-precondition', 'Nem todas as entregas foram confirmadas pelo passo 4.');
        }
      }
    },
  };
}

export function createFirestoreBulletinStore(db: InterestDb, now: () => number = Date.now) {
  return {
    async claimWindow(input: { tenantId: string; windowKey: string; recipientUid: string }) {
      const ref = windowRef(db, input.tenantId, input.windowKey, input.recipientUid);
      const attemptId = randomUUID(); const time = now();
      return db.runTransaction(async (tx) => {
        const previous = (await tx.get(ref)).data();
        const state = previous?.status;
        if (['sent', 'accepted', 'empty', 'held', 'uncertain', 'failed', 'no_pending'].includes(state)) return null;
        if (state === 'processing') {
          const leaseUntil = timestampMillis(previous.leaseUntil);
          if (leaseUntil > time) return null;
          tx.set(ref, { ...previous, status: 'uncertain', failureCode: 'expired-window-lease', attemptId: null, updatedAt: new Date(time) });
          return null;
        }
        tx.set(ref, { tenantId: input.tenantId, recipientUidHash: sha256(input.recipientUid), windowKey: input.windowKey,
          status: 'processing', attemptId, attemptCount: (previous?.attemptCount ?? 0) + 1,
          leaseUntil: new Date(time + DELIVERY_LEASE_MS), updatedAt: new Date(time) });
        return attemptId;
      });
    },
    async finishWindow(input: { tenantId: string; windowKey: string; recipientUid: string; attemptId: string | null; status: string; occurrenceIds?: string[]; failureCode?: string }) {
      const ref = windowRef(db, input.tenantId, input.windowKey, input.recipientUid);
      await db.runTransaction(async (tx) => {
        const previous = (await tx.get(ref)).data();
        if (input.attemptId && previous?.attemptId !== input.attemptId) return;
        tx.set(ref, { ...previous, tenantId: input.tenantId, recipientUidHash: sha256(input.recipientUid),
          windowKey: input.windowKey, status: input.status, occurrenceIds: input.occurrenceIds ?? previous?.occurrenceIds ?? [],
          ...(input.failureCode ? { failureCode: input.failureCode } : {}), updatedAt: new Date(now()) });
      });
    },
    async claimOccurrences(input: { tenantId: string; recipientUid: string; attemptId: string; windowKey: string; occurrences: BulletinOccurrence[] }) {
      const occurrences = dedupeOccurrences(input.occurrences);
      const claimed: BulletinOccurrence[] = [];
      for (let offset = 0; offset < occurrences.length; offset += MAX_TRANSACTION_OCCURRENCES) {
        const batch = occurrences.slice(offset, offset + MAX_TRANSACTION_OCCURRENCES);
        const refs = batch.map((item) => occurrenceRef(db, input.tenantId, item.id, input.recipientUid));
        const batchClaimed = await db.runTransaction(async (tx) => {
          const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)));
          const selected: BulletinOccurrence[] = []; const time = now();
          snapshots.forEach((snapshot, index) => {
            const previous = snapshot.data(); const state = previous?.status;
            if (state === 'sent' || state === 'uncertain' || state === 'failed') return;
            if (state === 'sending') {
              const leaseUntil = timestampMillis(previous.leaseUntil);
              if (leaseUntil > time) return;
              tx.set(refs[index], { ...previous, status: 'uncertain', failureCode: 'expired-send-lease', attemptId: null, updatedAt: new Date(time) });
              return;
            }
            selected.push(batch[index]);
            tx.set(refs[index], { tenantId: input.tenantId, occurrenceId: batch[index].id,
              recipientUidHash: sha256(input.recipientUid), windowKey: input.windowKey, status: 'sending', attemptId: input.attemptId,
              attemptCount: (previous?.attemptCount ?? 0) + 1, leaseUntil: new Date(time + DELIVERY_LEASE_MS), updatedAt: new Date(time) });
          });
          return selected;
        });
        claimed.push(...batchClaimed);
      }
      return claimed;
    },
    async getOccurrenceStates(input: { tenantId: string; recipientUid: string; occurrenceIds: string[] }) {
      const ids = [...new Set(input.occurrenceIds)];
      const states = new Map<string, Record<string, any>>();
      for (let offset = 0; offset < ids.length; offset += MAX_STATE_READS) {
        const batch = ids.slice(offset, offset + MAX_STATE_READS);
        const refs = batch.map((id) => occurrenceRef(db, input.tenantId, id, input.recipientUid));
        const snapshots = await Promise.all(refs.map((ref) => ref.get()));
        batch.forEach((id, index) => states.set(id, snapshots[index].data() ?? {}));
      }
      return states;
    },
    async finishOccurrences(input: { tenantId: string; recipientUid: string; attemptId: string; windowKey: string; occurrenceIds: string[]; outcome: BulletinDeliveryOutcome; providerMessageId?: string; failureCode?: string }) {
      const ids = [...new Set(input.occurrenceIds)];
      for (let offset = 0; offset < ids.length; offset += MAX_TRANSACTION_OCCURRENCES) {
        const batch = ids.slice(offset, offset + MAX_TRANSACTION_OCCURRENCES);
        const refs = batch.map((id) => occurrenceRef(db, input.tenantId, id, input.recipientUid));
        await db.runTransaction(async (tx) => {
          const snapshots = await Promise.all(refs.map((ref) => tx.get(ref)));
          snapshots.forEach((snapshot, index) => {
            const previous = snapshot.data(); if (previous?.attemptId !== input.attemptId) return;
            tx.set(refs[index], { ...previous, status: input.outcome, windowKey: input.windowKey,
              ...(input.providerMessageId ? { providerMessageId: input.providerMessageId } : {}),
              ...(input.failureCode ? { failureCode: input.failureCode } : {}), updatedAt: new Date(now()) });
          });
        });
      }
    },
    async reconcile(input: { tenantId: string; occurrenceId: string; recipientUid: string; decision: 'sent' | 'retryable'; providerMessageId?: string; reconciledBy?: string; evidence?: string }) {
      const ref = occurrenceRef(db, input.tenantId, input.occurrenceId, input.recipientUid);
      return db.runTransaction(async (tx) => {
        const previous = (await tx.get(ref)).data();
        if (previous?.reconciledAt) {
          const sameDecision = previous.reconciledDecision === input.decision &&
            previous.reconciledBy === input.reconciledBy && previous.evidence === input.evidence &&
            (previous.reconciledProviderMessageId ?? undefined) === input.providerMessageId;
          if (!sameDecision) throw new HttpsError('failed-precondition', 'A entrega já foi conciliada com outra decisão ou comprovante.');
          return { status: previous.reconciledDecision, replayed: true };
        }
        const time = now();
        const expiredSending = previous?.status === 'sending' && timestampMillis(previous.leaseUntil) <= time;
        if (previous?.status !== 'uncertain' && !expiredSending) {
          throw new HttpsError('failed-precondition', 'Somente entrega incerta ou envio com lease expirada pode ser conciliado.');
        }
        const reconciledAt = new Date(time);
        const auditRef = ref.collection('reconciliations').doc(randomUUID());
        tx.set(auditRef, { tenantId: input.tenantId, occurrenceId: input.occurrenceId,
          recipientUidHash: sha256(input.recipientUid), attemptId: previous.attemptId ?? null,
          reconciledBy: input.reconciledBy ?? null, decision: input.decision,
          evidence: input.evidence ?? null, providerMessageId: input.providerMessageId ?? null, reconciledAt });
        tx.set(ref, { ...previous, status: input.decision, attemptId: null, leaseUntil: null,
          reconciledAt, reconciledDecision: input.decision,
          reconciledProviderMessageId: input.providerMessageId ?? null,
          queueRepairPending: input.decision === 'sent',
          ...(input.reconciledBy ? { reconciledBy: input.reconciledBy } : {}),
          ...(input.evidence ? { evidence: input.evidence } : {}),
          ...(input.providerMessageId ? { providerMessageId: input.providerMessageId } : {}) });
        return { status: input.decision, replayed: false };
      });
    },
  };
}

async function loadAllPending(source: Step4OccurrenceSource, tenantId: string, recipientUid: string) {
  let cursor: string | null = null; const cursors = new Set<string>(); const pages: Step4OccurrencePage[] = [];
  do {
    const page = await source.listPendingOccurrences(tenantId, recipientUid, { pageSize: MAX_PAGE_SIZE, cursor });
    if (!page || !Array.isArray(page.occurrences) || !page.coverage || !['complete', 'partial', 'unavailable'].includes(page.coverage.status)) {
      throw new HttpsError('failed-precondition', 'Contrato de ocorrências incompleto.');
    }
    pages.push(page);
    cursor = page.nextCursor ?? null;
    if (cursor && cursors.has(cursor)) throw new HttpsError('aborted', 'Paginação de ocorrências não avançou.');
    if (cursor) cursors.add(cursor);
  } while (cursor);
  const occurrences = dedupeOccurrences(pages.flatMap((page) => page.occurrences));
  const statuses = pages.map((page) => page.coverage.status);
  const coverage: CollectionCoverage = {
    status: statuses.every((status) => status === 'complete') ? 'complete' :
      statuses.every((status) => status === 'unavailable') ? 'unavailable' : 'partial',
    unavailableSources: [...new Set(pages.flatMap((page) => page.coverage.unavailableSources ?? []))],
    notes: [...new Set(pages.flatMap((page) => page.coverage.notes ?? []))],
  };
  return { occurrences, coverage };
}

function mapOutcome(result: BulletinSendResult): BulletinDeliveryOutcome {
  if (result.status === 'accepted') return 'sent';
  if (result.status === 'retryable') return 'retryable';
  if (result.status === 'uncertain') return 'uncertain';
  return 'failed';
}

async function recordStep4InBatches(source: Step4OccurrenceSource, input: {
  tenantId: string; recipientUid: string; occurrenceIds: string[]; outcome: 'sent' | 'failed';
  attemptedAt: string; providerMessageId?: string;
}) {
  for (let offset = 0; offset < input.occurrenceIds.length; offset += 100) {
    const eventIds = input.occurrenceIds.slice(offset, offset + 100);
    await source.recordOccurrenceDeliveryResult(input.tenantId, input.recipientUid, {
      eventIds, outcome: input.outcome, attemptedAt: input.attemptedAt,
      ...(input.providerMessageId ? { providerMessageId: input.providerMessageId } : {}),
    });
  }
}

function batchStatus(statuses: string[]): string {
  if (!statuses.length) return 'no_recipients';
  if (statuses.every((status) => status === 'skipped')) return 'skipped';
  if (statuses.every((status) => status === 'empty')) return 'empty';
  if (statuses.every((status) => status === 'held')) return 'held';
  if (statuses.every((status) => ['sent', 'empty', 'skipped'].includes(status))) return statuses.includes('sent') ? 'sent' : 'empty';
  if (statuses.every((status) => status === 'retryable')) return 'retryable';
  if (statuses.every((status) => status === 'uncertain')) return 'uncertain';
  if (statuses.every((status) => status === 'failed')) return 'failed';
  if (statuses.some((status) => ['sent', 'empty', 'skipped'].includes(status))) return 'partial';
  return 'failed';
}

export async function runBulletinWindow(input: { tenantId: string; windowKey: string; recipients: BulletinRecipient[] }, dependencies: {
  store: BulletinStore; source: Step4OccurrenceSource; transport: BulletinTransport; now?: () => number; deadlineAt?: number;
}) {
  if (!validTenantId(input.tenantId) || !/^\d{4}-\d{2}-\d{2}@(07|16)$/.test(input.windowKey)) throw new HttpsError('invalid-argument', 'Janela de boletim inválida.');
  const now = dependencies.now ?? Date.now; const recipients = [...new Map(input.recipients.filter((item) => item.uid && item.address).map((item) => [item.uid, item])).values()];
  const results: { recipientKey: string; status: string; occurrenceCount: number }[] = [];
  for (const recipient of recipients) {
    if (dependencies.deadlineAt !== undefined && now() >= dependencies.deadlineAt) {
      throw new HttpsError('deadline-exceeded', 'Execução será retomada na mesma janela de boletim.');
    }
    const attemptId = await dependencies.store.claimWindow({ tenantId: input.tenantId, windowKey: input.windowKey, recipientUid: recipient.uid });
    if (!attemptId) { results.push({ recipientKey: sha256(recipient.uid), status: 'skipped', occurrenceCount: 0 }); continue; }
    try {
      const { occurrences, coverage } = await loadAllPending(dependencies.source, input.tenantId, recipient.uid);
      let confirmationPending = false;
      const states = await dependencies.store.getOccurrenceStates({ tenantId: input.tenantId, recipientUid: recipient.uid, occurrenceIds: occurrences.map((item) => item.id) });
      const repairGroups = new Map<string, string[]>();
      for (const occurrence of occurrences) {
        const state = states.get(occurrence.id);
        if (state?.status !== 'sent') continue;
        const providerMessageId = typeof state.providerMessageId === 'string' ? state.providerMessageId : '';
        repairGroups.set(providerMessageId, [...(repairGroups.get(providerMessageId) ?? []), occurrence.id]);
      }
      for (const [providerMessageId, eventIds] of repairGroups) {
        try {
          await recordStep4InBatches(dependencies.source, { tenantId: input.tenantId, recipientUid: recipient.uid,
            occurrenceIds: eventIds, outcome: 'sent', attemptedAt: new Date(now()).toISOString(), ...(providerMessageId ? { providerMessageId } : {}) });
        } catch { confirmationPending = true; }
      }
      const decision = deliveryDecision(coverage, occurrences);
      if (decision === 'empty') {
        await dependencies.store.finishWindow({ tenantId: input.tenantId, windowKey: input.windowKey, recipientUid: recipient.uid, attemptId, status: 'empty' });
        results.push({ recipientKey: sha256(recipient.uid), status: 'empty', occurrenceCount: 0 }); continue;
      }
      if (decision === 'hold') {
        await dependencies.store.finishWindow({ tenantId: input.tenantId, windowKey: input.windowKey, recipientUid: recipient.uid, attemptId, status: 'held' });
        results.push({ recipientKey: sha256(recipient.uid), status: 'held', occurrenceCount: 0 }); continue;
      }
      const claimed = await dependencies.store.claimOccurrences({ tenantId: input.tenantId, recipientUid: recipient.uid,
        attemptId, windowKey: input.windowKey, occurrences });
      if (!claimed.length) {
        const status = confirmationPending ? 'retryable' : 'no_pending';
        await dependencies.store.finishWindow({ tenantId: input.tenantId, windowKey: input.windowKey, recipientUid: recipient.uid, attemptId, status, occurrenceIds: occurrences.map((item) => item.id) });
        results.push({ recipientKey: sha256(recipient.uid), status: confirmationPending ? 'retryable' : 'skipped', occurrenceCount: 0 }); continue;
      }
      const message = renderBulletin(claimed, coverage, input.windowKey);
      let sendResult: BulletinSendResult;
      try { sendResult = await dependencies.transport.send({ to: recipient.address, ...message }); }
      catch { sendResult = { status: 'uncertain', code: 'transport-response-unknown' }; }
      const finalOutcome = mapOutcome(sendResult);
      const occurrenceIds = claimed.map((item) => item.id);
      await dependencies.store.finishOccurrences({ tenantId: input.tenantId, recipientUid: recipient.uid, attemptId,
        windowKey: input.windowKey, occurrenceIds, outcome: finalOutcome,
        ...(sendResult.status === 'accepted' && sendResult.providerMessageId ? { providerMessageId: sendResult.providerMessageId } : {}),
        ...('code' in sendResult ? { failureCode: sendResult.code } : {}),
      });
      if (finalOutcome === 'sent') {
        try {
          await recordStep4InBatches(dependencies.source, { tenantId: input.tenantId, recipientUid: recipient.uid,
            occurrenceIds, outcome: 'sent', attemptedAt: new Date(now()).toISOString(),
            ...(sendResult.status === 'accepted' && sendResult.providerMessageId ? { providerMessageId: sendResult.providerMessageId } : {}) });
        } catch { confirmationPending = true; }
      } else if (finalOutcome !== 'uncertain') {
        try {
          await recordStep4InBatches(dependencies.source, { tenantId: input.tenantId, recipientUid: recipient.uid,
            occurrenceIds, outcome: 'failed', attemptedAt: new Date(now()).toISOString() });
        } catch { /* Local retry/terminal state prevents an unsafe duplicate. */ }
      }
      const windowStatus = confirmationPending ? 'retryable' : finalOutcome;
      await dependencies.store.finishWindow({ tenantId: input.tenantId, windowKey: input.windowKey, recipientUid: recipient.uid,
        attemptId, status: windowStatus, occurrenceIds,
        ...('code' in sendResult ? { failureCode: sendResult.code } : {}),
      });
      results.push({ recipientKey: sha256(recipient.uid), status: windowStatus, occurrenceCount: claimed.length });
    } catch (error) {
      await dependencies.store.finishWindow({ tenantId: input.tenantId, windowKey: input.windowKey, recipientUid: recipient.uid,
        attemptId, status: 'retryable', failureCode: error instanceof HttpsError ? error.code : 'bulletin-processing-failed' });
      results.push({ recipientKey: sha256(recipient.uid), status: 'retryable', occurrenceCount: 0 });
    }
  }
  return { status: batchStatus(results.map((item) => item.status)), windowKey: input.windowKey, recipientResults: results };
}

export async function runScheduledMandateBulletins(dependencies: {
  db?: InterestDb;
  auth?: { getUser(uid: string): Promise<{ email?: string; disabled?: boolean }> };
  source: Step4OccurrenceSource;
  transport?: BulletinTransport;
  now?: () => number;
  scheduleTime?: string;
}): Promise<{ windowKey: string; tenantResults: { tenantId: string; status: string }[] }> {
  const db = dependencies.db ?? getFirestore() as unknown as InterestDb;
  const now = dependencies.now ?? Date.now;
  const deadlineAt = now() + BULLETIN_RUN_BUDGET_MS;
  const scheduledAt = dependencies.scheduleTime ? Date.parse(dependencies.scheduleTime) : now();
  if (!Number.isFinite(scheduledAt)) throw new HttpsError('invalid-argument', 'Horário agendado inválido.');
  const windowKey = bulletinWindowKey(new Date(scheduledAt));
  const transport = dependencies.transport ?? createGmailBulletinTransport();
  const monitorSnapshot = await db.collection('legislativeMonitors').where('enabled', '==', true).get();
  const tenantResults: { tenantId: string; status: string }[] = [];
  for (const monitor of monitorSnapshot.docs) {
    if (now() >= deadlineAt) throw new HttpsError('deadline-exceeded', 'Execução será retomada na mesma janela de boletim.');
    const tenantId = monitor.id;
    if (!validTenantId(tenantId)) continue;
    const tenant = (await db.collection('tenants').doc(tenantId).get()).data();
    if (tenant?.status !== 'active' || tenant.systemMode !== 'mandate') continue;
    const recipients = await resolveMandateBulletinRecipients(tenantId, { db, auth: dependencies.auth });
    if (!recipients.length) continue;
    const result = await runBulletinWindow({ tenantId, windowKey, recipients }, {
      store: createFirestoreBulletinStore(db, now), source: dependencies.source, transport, now, deadlineAt,
    });
    tenantResults.push({ tenantId, status: result.status });
  }
  return { windowKey, tenantResults };
}

/** Compose this factory with the step 4 occurrence source in the Functions entry point. */
export function createMandateBulletinSchedule(source: Step4OccurrenceSource) {
  return onSchedule({
    region: 'southamerica-east1',
    serviceAccount: runtimeServiceAccount(),
    timeoutSeconds: 540,
    maxInstances: 1,
    concurrency: 1,
    schedule: MANDATE_BULLETIN_SCHEDULE.schedule,
    timeZone: MANDATE_BULLETIN_SCHEDULE.timeZone,
    retryCount: 5,
    minBackoffSeconds: 60,
    maxBackoffSeconds: 300,
    maxRetrySeconds: 3600,
    secrets: mandateGmailSecretBindings,
  }, async (event) => { await runScheduledMandateBulletins({ source, scheduleTime: event.scheduleTime }); });
}
