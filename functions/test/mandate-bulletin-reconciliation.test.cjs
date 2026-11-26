const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8180') throw Error('Somente emulador Firestore.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const { getApps, initializeApp } = require('firebase-admin/app');
if (!getApps().length) initializeApp();

const { getFirestore } = require('firebase-admin/firestore');
const { createFirestoreBulletinStore, runBulletinWindow } = require('../lib/mandate-bulletins');
const { deliveryIdFor } = require('../lib/legislative-monitor-core');
const {
  listBulletinDeliveryIssues, reconcileBulletinDelivery,
} = require('../lib/mandate-bulletin-reconciliation');
const db = getFirestore();
const cleanup = [];
const sha256 = value => createHash('sha256').update(value).digest('hex');
const compareDeliveryIds = (left, right) => {
  const leftId = deliveryIdFor(left.recipientUid, left.eventId);
  const rightId = deliveryIdFor(right.recipientUid, right.eventId);
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
};
const tenantRoot = tenantId => db.collection('legislativeMonitors').doc(tenantId);
const step4Delivery = (tenantId, deliveryId) => tenantRoot(tenantId).collection('deliveries').doc(deliveryId);
const occurrence = (tenantId, eventId) => tenantRoot(tenantId).collection('occurrences').doc(eventId);
const receipt = (tenantId, eventId, recipientUid) => db.collection('mandateBulletinDeliveries').doc(tenantId)
  .collection('occurrences').doc(sha256(eventId)).collection('recipients').doc(sha256(recipientUid));
const profile = uid => db.collection('users').doc(uid);

function track(ref) { cleanup.push(ref); return ref; }

async function seedRecipient(tenantId, uid, name) {
  await track(profile(uid)).set({ tenantId, active: true, role: 'admin', accessScope: 'full', name });
}

async function seedDelivery({ tenantId, deliveryId, recipientUid, eventId, status, leaseUntil, title = 'Proposição fictícia' }) {
  await track(step4Delivery(tenantId, deliveryId)).set({ tenantId, recipientUid, eventId, status: 'pending' });
  await track(occurrence(tenantId, eventId)).set({ tenantId, eventId, title });
  await track(receipt(tenantId, eventId, recipientUid)).set({
    tenantId, occurrenceId: eventId, status, ...(leaseUntil ? { leaseUntil } : {}),
  });
}

after(async () => {
  await Promise.all(cleanup.map(ref => ref.delete().catch(() => {})));
  await db.terminate();
});

test('lista pendências incertas paginadas e limita nomes ao perfil do gabinete', async () => {
  const tenantId = `reconcile-${randomUUID()}`;
  const otherTenantId = `reconcile-${randomUUID()}`;
  const recipientUid = `uid-${randomUUID()}`;
  const otherRecipientUid = `uid-${randomUUID()}`;
  await seedRecipient(tenantId, recipientUid, 'Assessora fictícia');
  await seedRecipient(otherTenantId, otherRecipientUid, 'Nome de outro gabinete');

  const ordinaryDeliveries = Array.from({ length: 100 }, (_, index) => ({
    index,
    eventId: `event-${tenantId}-${index}`,
    recipientUid,
  }));
  let foreignDelivery = { index: -1, eventId: `event-${tenantId}-foreign`, recipientUid: otherRecipientUid };
  let deliveries = [...ordinaryDeliveries, foreignDelivery].sort(compareDeliveryIds);
  while (deliveries[0] === foreignDelivery || deliveries[100] === foreignDelivery) {
    foreignDelivery = { ...foreignDelivery, eventId: `event-${tenantId}-foreign-${randomUUID()}` };
    deliveries = [...ordinaryDeliveries, foreignDelivery].sort(compareDeliveryIds);
  }
  for (const [position, item] of deliveries.entries()) {
    const deliveryId = deliveryIdFor(item.recipientUid, item.eventId);
    await track(step4Delivery(tenantId, deliveryId)).set({
      tenantId, recipientUid: item.recipientUid, eventId: item.eventId, status: 'pending',
    });
    if (position === 0 || item === foreignDelivery || position === 100) {
      await track(occurrence(tenantId, item.eventId)).set({ tenantId, eventId: item.eventId, title: `Proposição ${position}` });
    }
    if (position === 0 || item === foreignDelivery) {
      await track(receipt(tenantId, item.eventId, item.recipientUid)).set({ tenantId, status: 'uncertain' });
    } else if (position === 100) {
      await track(receipt(tenantId, item.eventId, item.recipientUid)).set({
        tenantId, status: 'sending', leaseUntil: new Date(Date.now() - 1000),
      });
    }
  }

  const first = await listBulletinDeliveryIssues(tenantId);
  assert.equal(first.items.length, 2);
  assert.deepEqual(first.items.map(item => item.status), ['uncertain', 'uncertain']);
  assert.equal(first.items[0].recipientName, 'Assessora fictícia');
  assert.equal(first.items[1].recipientName, 'Destinatário');
  assert.doesNotMatch(JSON.stringify(first.items), /Nome de outro gabinete/);
  assert.match(first.nextCursor, /^[a-f0-9]{64}$/);

  const second = await listBulletinDeliveryIssues(tenantId, first.nextCursor);
  assert.equal(second.items.length, 1);
  assert.equal(second.items[0].status, 'sending');
  assert.equal(second.items[0].title, 'Proposição 100');
  assert.equal(second.nextCursor, undefined);
  await assert.rejects(listBulletinDeliveryIssues(tenantId, 'cursor-inválido'), { code: 'invalid-argument' });
});

test('concilia como enviado com prova auditável, repete idempotente e repara passo 4 sem reenviar', async () => {
  const tenantId = `reconcile-${randomUUID()}`;
  const recipientUid = `uid-${randomUUID()}`;
  const actorUid = `admin-${randomUUID()}`;
  const eventId = `event-${randomUUID()}`;
  const deliveryId = deliveryIdFor(recipientUid, eventId);
  await seedRecipient(tenantId, recipientUid, 'Parlamentar fictício');
  await seedDelivery({ tenantId, deliveryId, recipientUid, eventId, status: 'uncertain' });

  await assert.rejects(reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId, decision: 'sent', evidence: '  ', providerMessageId: 'gmail-simulado',
  }), { code: 'invalid-argument' });
  await assert.rejects(reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId, decision: 'sent', evidence: 'x'.repeat(2001),
  }), { code: 'invalid-argument' });
  await assert.rejects(reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId, decision: 'sent', evidence: 'Conferência simulada no Gmail.', providerMessageId: 'bad\nmessage',
  }), { code: 'invalid-argument' });
  await assert.rejects(reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId, decision: 'sent', evidence: 'Conferência simulada no Gmail.', providerMessageId: 'x'.repeat(201),
  }), { code: 'invalid-argument' });
  await assert.rejects(reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId, decision: 'sent', evidence: 'Comprovante\tcom caractere de controle.',
  }), { code: 'invalid-argument' });

  const input = {
    deliveryId, decision: 'sent', evidence: 'Conferência simulada no Gmail.\nMensagem localizada.',
    providerMessageId: 'gmail-message-simulated',
  };
  const result = await reconcileBulletinDelivery(tenantId, actorUid, input);
  assert.equal(result.status, 'sent');
  assert.equal(result.replayed, false);
  const saved = (await receipt(tenantId, eventId, recipientUid).get()).data();
  assert.equal(saved.status, 'sent');
  assert.equal(saved.reconciledBy, actorUid);
  assert.equal(saved.evidence, input.evidence);
  assert.equal(saved.providerMessageId, input.providerMessageId);
  assert.equal(saved.queueRepairPending, true);
  assert.ok(saved.reconciledAt);
  const firstAudit = await receipt(tenantId, eventId, recipientUid).collection('reconciliations').get();
  assert.equal(firstAudit.size, 1);
  assert.equal(firstAudit.docs[0].get('evidence'), input.evidence);
  assert.equal(firstAudit.docs[0].get('reconciledBy'), actorUid);

  const repeated = await reconcileBulletinDelivery(tenantId, actorUid, input);
  assert.equal(repeated.status, 'sent');
  assert.equal(repeated.replayed, true);
  assert.equal((await receipt(tenantId, eventId, recipientUid).get()).data().reconciledAt.toMillis(), saved.reconciledAt.toMillis());
  await assert.rejects(reconcileBulletinDelivery(tenantId, actorUid, {
    ...input, decision: 'retryable', evidence: 'A decisão divergente não pode sobrescrever a primeira.',
  }), { code: 'failed-precondition' });

  const outcomes = []; let sends = 0;
  const source = {
    listPendingOccurrences: async () => ({ occurrences: [{ id: eventId, title: 'Proposição fictícia' }], nextCursor: null,
      coverage: { status: 'complete' } }),
    recordOccurrenceDeliveryResult: async (_tenant, uid, outcome) => outcomes.push({ uid, ...outcome }),
  };
  await runBulletinWindow({ tenantId, windowKey: '2026-11-25@16', recipients: [{ uid: recipientUid, address: 'simulado@example.invalid' }] }, {
    store: createFirestoreBulletinStore(db), source,
    transport: { send: async () => { sends += 1; return { status: 'accepted', providerMessageId: 'unexpected' }; } },
  });
  assert.equal(sends, 0);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].outcome, 'sent');
  assert.deepEqual(outcomes[0].eventIds, [eventId]);
});

test('concilia lease expirada para próxima janela e rejeita lease ativa e entrega de outro gabinete', async () => {
  const tenantId = `reconcile-${randomUUID()}`;
  const otherTenantId = `reconcile-${randomUUID()}`;
  const recipientUid = `uid-${randomUUID()}`;
  const otherRecipientUid = `uid-${randomUUID()}`;
  const actorUid = `admin-${randomUUID()}`;
  const expiredEventId = `event-${randomUUID()}`;
  const activeEventId = `event-${randomUUID()}`;
  const expiredDeliveryId = deliveryIdFor(recipientUid, expiredEventId);
  const activeDeliveryId = deliveryIdFor(recipientUid, activeEventId);
  const foreignRecipientUid = otherRecipientUid;
  const foreignDeliveryId = deliveryIdFor(foreignRecipientUid, `event-${otherTenantId}`);
  await seedRecipient(tenantId, recipientUid, 'Assessora fictícia');
  await seedRecipient(otherTenantId, foreignRecipientUid, 'Assessora de outro gabinete');
  await seedDelivery({ tenantId, deliveryId: expiredDeliveryId, recipientUid, eventId: expiredEventId,
    status: 'sending', leaseUntil: new Date(Date.now() - 1000) });
  await seedDelivery({ tenantId, deliveryId: activeDeliveryId, recipientUid, eventId: activeEventId,
    status: 'sending', leaseUntil: new Date(Date.now() + 60_000) });
  await seedDelivery({ tenantId: otherTenantId, deliveryId: foreignDeliveryId, recipientUid: foreignRecipientUid,
    eventId: `event-${otherTenantId}`, status: 'uncertain' });

  const proof = 'Comprovante simulado de conferência no Gmail.';
  await assert.rejects(reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId: activeDeliveryId, decision: 'retryable', evidence: proof,
  }), { code: 'failed-precondition' });
  await assert.rejects(reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId: foreignDeliveryId, decision: 'retryable', evidence: proof,
  }), { code: 'not-found' });

  const retry = await reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId: expiredDeliveryId, decision: 'retryable', evidence: proof,
  });
  assert.equal(retry.status, 'retryable');
  const saved = (await receipt(tenantId, expiredEventId, recipientUid).get()).data();
  assert.equal(saved.status, 'retryable');
  assert.equal(saved.queueRepairPending, false);
  assert.equal(saved.reconciledBy, actorUid);
  const claimed = await createFirestoreBulletinStore(db).claimOccurrences({
    tenantId, recipientUid, attemptId: 'next-bulletin-attempt', windowKey: '2026-11-25@16',
    occurrences: [{ id: expiredEventId, title: 'Proposição fictícia' }],
  });
  assert.equal(claimed.length, 1);

  const store = createFirestoreBulletinStore(db);
  await store.finishOccurrences({ tenantId, recipientUid, attemptId: 'next-bulletin-attempt',
    windowKey: '2026-11-25@16', occurrenceIds: [expiredEventId], outcome: 'uncertain' });
  const nextIncident = await reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId: expiredDeliveryId, decision: 'sent', evidence: 'Segunda conferência simulada no Gmail.',
  });
  assert.equal(nextIncident.status, 'sent');
  const audits = await receipt(tenantId, expiredEventId, recipientUid).collection('reconciliations').get();
  assert.equal(audits.size, 2);
  assert.deepEqual(audits.docs.map(doc => doc.get('decision')).sort(), ['retryable', 'sent']);
  assert.ok(audits.docs.every(doc => doc.get('reconciledBy') === actorUid && doc.get('reconciledAt')));

  await assert.rejects(reconcileBulletinDelivery(tenantId, actorUid, {
    deliveryId: expiredDeliveryId, decision: 'retryable', evidence: `${proof} Comprovante diferente.`,
  }), { code: 'failed-precondition' });
});
