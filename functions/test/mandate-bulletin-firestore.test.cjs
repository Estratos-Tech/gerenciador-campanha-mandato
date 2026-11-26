const { test, after } = require('node:test');
const assert = require('node:assert/strict');
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8180') throw Error('Somente no emulador Firestore.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const { randomUUID, createHash } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { createStep4OccurrenceSource, createFirestoreBulletinStore, runBulletinWindow } = require('../lib/mandate-bulletins');

initializeApp({ projectId: 'demo-campanha-bb' });
const db = getFirestore();
const tenantA = `bulletin-${randomUUID()}`;
const tenantB = `${tenantA}-other`;
const recipientUid = `uid-${randomUUID()}`;
const windowKey = '2026-11-25@07';
const eventId = `event-${randomUUID()}`;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const windowDoc = (tenantId) => db.collection('mandateBulletinRuns').doc(tenantId).collection('windows').doc(windowKey).collection('recipients').doc(hash(recipientUid));
const eventDoc = (tenantId) => db.collection('mandateBulletinDeliveries').doc(tenantId).collection('occurrences').doc(hash(eventId)).collection('recipients').doc(hash(recipientUid));
const deliveryDoc = (tenantId, id, uid) => db.collection('mandateBulletinDeliveries').doc(tenantId).collection('occurrences').doc(hash(id)).collection('recipients').doc(hash(uid));

after(async () => {
  await Promise.all([windowDoc(tenantA).delete(), eventDoc(tenantA).delete(), eventDoc(tenantB).delete(), ...cleanupRefs.map((ref) => ref.delete())]);
  await db.terminate();
});
const cleanupRefs = [];

test('Firestore Timestamp mantém leases ativas e os registros isolados por gabinete', async () => {
  const now = Date.now(); const store = createFirestoreBulletinStore(db, () => now);
  const firstWindow = await store.claimWindow({ tenantId: tenantA, windowKey, recipientUid });
  assert.ok(firstWindow);
  assert.equal(await store.claimWindow({ tenantId: tenantA, windowKey, recipientUid }), null);
  const windowState = (await windowDoc(tenantA).get()).data();
  assert.equal(windowState.status, 'processing');
  assert.equal(windowState.attemptId, firstWindow);

  const occurrence = { id: eventId, title: 'Movimentação simulada' };
  assert.deepEqual(await store.claimOccurrences({ tenantId: tenantA, recipientUid, attemptId: firstWindow, windowKey, occurrences: [occurrence] }), [{ ...occurrence, matchedTermIds: [] }]);
  assert.deepEqual(await store.claimOccurrences({ tenantId: tenantA, recipientUid, attemptId: 'other-attempt', windowKey, occurrences: [occurrence] }), []);
  assert.equal((await eventDoc(tenantA).get()).data().status, 'sending');

  assert.deepEqual(await store.claimOccurrences({ tenantId: tenantB, recipientUid, attemptId: 'other-tenant', windowKey, occurrences: [occurrence] }), [{ ...occurrence, matchedTermIds: [] }]);
  assert.equal((await eventDoc(tenantB).get()).data().status, 'sending');
});

test('boletins 07h e 16h usam pendências por destinatário com transporte simulado', async () => {
  const tenant = `bulletin-flow-${randomUUID()}`; const uid = `uid-${randomUUID()}`;
  const eventBefore = `before-${randomUUID()}`; const eventBetween = `between-${randomUUID()}`;
  const store = createFirestoreBulletinStore(db);
  const pending = [{ eventId: eventBefore, occurrence: { title: 'Coletada antes das 07h', sourceId: 'camara' }, delivery: { status: 'pending' } }];
  const outcomes = []; const messages = [];
  const api = {
    async listPendingOccurrences(_tenantId, _uid, { pageSize, cursor }) {
      const start = cursor ? Number(cursor) : 0;
      return { items: pending.slice(start, start + pageSize), nextCursor: null, scanComplete: true, coverage: { status: 'complete', incompleteSources: [], emptyReason: null } };
    },
    async recordOccurrenceDeliveryResult(_tenantId, _uid, result) {
      outcomes.push({ ...result });
      if (result.outcome === 'sent') {
        const sent = new Set(result.eventIds);
        for (let index = pending.length - 1; index >= 0; index--) if (sent.has(pending[index].eventId)) pending.splice(index, 1);
      }
      return { eventIds: result.eventIds.length, sent: result.outcome === 'sent' ? result.eventIds.length : 0,
        failed: result.outcome === 'failed' ? result.eventIds.length : 0, alreadySent: 0 };
    },
  };
  const source = createStep4OccurrenceSource(api);
  const transport = { send: async (message) => { messages.push(message); return { status: 'accepted', providerMessageId: `simulated-${messages.length}` }; } };
  const recipient = { uid, address: 'emulator-test@example.invalid' };
  const first = { tenantId: tenant, windowKey: '2026-11-25@07', recipients: [recipient] };
  cleanupRefs.push(db.collection('mandateBulletinRuns').doc(tenant).collection('windows').doc(first.windowKey).collection('recipients').doc(hash(uid)));
  cleanupRefs.push(db.collection('mandateBulletinDeliveries').doc(tenant).collection('occurrences').doc(hash(eventBefore)).collection('recipients').doc(hash(uid)));
  assert.equal((await runBulletinWindow(first, { store, source, transport })).status, 'sent');
  pending.push({ eventId: eventBetween, occurrence: { title: 'Coletada entre 07h e 16h', sourceId: 'senado' }, delivery: { status: 'pending' } });
  const second = { ...first, windowKey: '2026-11-25@16' };
  cleanupRefs.push(db.collection('mandateBulletinRuns').doc(tenant).collection('windows').doc(second.windowKey).collection('recipients').doc(hash(uid)));
  cleanupRefs.push(db.collection('mandateBulletinDeliveries').doc(tenant).collection('occurrences').doc(hash(eventBetween)).collection('recipients').doc(hash(uid)));
  assert.equal((await runBulletinWindow(second, { store, source, transport })).status, 'sent');
  assert.equal((await runBulletinWindow(second, { store, source, transport })).status, 'skipped');
  assert.equal(messages.length, 2);
  assert.match(messages[0].text, /Coletada antes das 07h/);
  assert.match(messages[1].text, /Coletada entre 07h e 16h/);
  assert.doesNotMatch(messages[1].text, /Coletada antes das 07h/);
  assert.deepEqual(outcomes.map((item) => item.outcome), ['sent', 'sent']);
});

test('falha simulada retoma no emulador sem repetir destinatário já atendido', async () => {
  const tenant = `bulletin-retry-${randomUUID()}`; const uid = `uid-${randomUUID()}`; const eventId = `retry-${randomUUID()}`;
  const store = createFirestoreBulletinStore(db); const pending = [{ eventId, occurrence: { title: 'Novidade para retomada' }, delivery: { status: 'pending' } }];
  const outcomes = [];
  const api = {
    async listPendingOccurrences(_tenantId, _uid, { pageSize, cursor }) {
      const start = cursor ? Number(cursor) : 0;
      return { items: pending.slice(start, start + pageSize), scanComplete: true, coverage: { status: 'complete' } };
    },
    async recordOccurrenceDeliveryResult(_tenantId, _uid, result) {
      outcomes.push(result.outcome);
      if (result.outcome === 'sent') pending.splice(0, pending.length);
      return { eventIds: result.eventIds.length, sent: result.outcome === 'sent' ? result.eventIds.length : 0,
        failed: result.outcome === 'failed' ? result.eventIds.length : 0, alreadySent: 0 };
    },
  };
  const source = createStep4OccurrenceSource(api); const messages = [];
  const base = { tenantId: tenant, windowKey: '2026-11-25@07', recipients: [{ uid, address: 'emulator-test@example.invalid' }] };
  cleanupRefs.push(db.collection('mandateBulletinRuns').doc(tenant).collection('windows').doc(base.windowKey).collection('recipients').doc(hash(uid)));
  cleanupRefs.push(db.collection('mandateBulletinDeliveries').doc(tenant).collection('occurrences').doc(hash(eventId)).collection('recipients').doc(hash(uid)));
  const failure = await runBulletinWindow(base, { store, source, transport: { send: async (message) => {
    messages.push(message); return { status: 'retryable', code: 'simulated-provider-failure' };
  } } });
  assert.equal(failure.status, 'retryable');
  const retry = await runBulletinWindow(base, { store, source, transport: { send: async (message) => {
    messages.push(message); return { status: 'accepted', providerMessageId: 'simulated-retry-success' };
  } } });
  assert.equal(retry.status, 'sent');
  assert.equal(messages.length, 2);
  assert.deepEqual(outcomes, ['failed', 'sent']);
  assert.equal((await deliveryDoc(tenant, eventId, uid).get()).data().status, 'sent');
});
