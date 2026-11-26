const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { expectedLegislativeSourceIds } = require('../lib/legislative-monitor-sources');
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8180') throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const { handleLegislativeMonitor, legislativeMonitorStore, listPendingOccurrences, recordOccurrenceDeliveryResult } = require('../lib/legislative-monitor');
const { deliveryIdFor, occurrenceIdFor, interestRevision } = require('../lib/legislative-monitor-core');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const db = getFirestore();
const prefix = 'lm-' + Date.now();
const tenantA = prefix + '-a', tenantB = prefix + '-b', tenantC = prefix + '-c';
const uidA = prefix + '-u-a', uidB = prefix + '-u-b', uidC = prefix + '-u-c';
const request = data => ({ auth: { uid: uidA, token: {} }, data });

before(async () => {
  await db.collection('tenants').doc(tenantA).set({ status: 'active', systemMode: 'mandate' });
  await db.collection('tenants').doc(tenantB).set({ status: 'active', systemMode: 'mandate' });
  await db.collection('tenants').doc(tenantC).set({ status: 'active', systemMode: 'mandate' });
  await db.collection('users').doc(uidA).set({ tenantId: tenantA, active: true, role: 'admin', accessScope: 'full' });
  await db.collection('users').doc(uidB).set({ tenantId: tenantB, active: true, role: 'admin', accessScope: 'full' });
  await db.collection('users').doc(uidC).set({ tenantId: tenantC, active: true, role: 'admin', accessScope: 'full' });
});
after(() => db.terminate());

test('retomada volumosa conserva tarefas e isolamento após persistir no Firestore efêmero', async () => {
  const sourceState = JSON.stringify({ version: 1, source: 'sp', from: '2026-11-01', through: '2026-11-26', page: 3, seen: [], listingComplete: false,
    pending: Array.from({ length: 1500 }, (_, n) => ({ id: String(n + 1), seed: { description: 'Documento fictício para testar retomada. '.repeat(40) }, progress: {} })) });
  const otherTenant = prefix + '-checkpoint';
  const ref = db.collection('legislativeMonitors').doc(otherTenant).collection('sources').doc('sp');
  try {
    await legislativeMonitorStore.commitSourceEvaluation(otherTenant, 'sp', { state: { status: 'partial', sourceCheckpoint: sourceState }, observations: [], occurrences: [], baselineEstablished: false });
    const raw = (await ref.get()).get('sourceCheckpoint');
    assert.ok(raw.startsWith('gzip-v1:'));
    assert.ok(Buffer.byteLength(raw) < 700_000);
    assert.equal((await legislativeMonitorStore.getSourceState(otherTenant, 'sp')).sourceCheckpoint, sourceState);
    assert.notEqual((await legislativeMonitorStore.getSourceState(tenantB, 'sp'))?.sourceCheckpoint, sourceState);
  } finally { await ref.delete(); }
});

test('conciliação pela callable exige administrador e deriva o gabinete do perfil', async () => {
  const eventId = 'callable-reconciliation-event';
  const deliveryId = deliveryIdFor(uidA, eventId);
  const sha256 = value => createHash('sha256').update(value).digest('hex');
  const root = db.collection('legislativeMonitors').doc(tenantA);
  const delivery = root.collection('deliveries').doc(deliveryId);
  const occurrence = root.collection('occurrences').doc(eventId);
  const receipt = db.collection('mandateBulletinDeliveries').doc(tenantA).collection('occurrences').doc(sha256(eventId)).collection('recipients').doc(sha256(uidA));
  const restrictedUid = prefix + '-restricted';
  const restrictedProfile = db.collection('users').doc(restrictedUid);
  await restrictedProfile.set({ tenantId: tenantA, active: true, role: 'admin', accessScope: 'territory_agenda' });
  await delivery.set({ tenantId: tenantA, recipientUid: uidA, eventId, status: 'pending' });
  await occurrence.set({ tenantId: tenantA, eventId, title: 'Publicação fictícia' });
  await receipt.set({ tenantId: tenantA, status: 'uncertain' });
  const data = { action: 'reconcileBulletinDelivery', tenantId: tenantA, deliveryId, decision: 'sent', evidence: 'Conferência fictícia em teste local', providerMessageId: 'simulated-gmail-id' };
  try {
    await assert.rejects(handleLegislativeMonitor({ data }), { code: 'unauthenticated' });
    await assert.rejects(handleLegislativeMonitor({ auth: { uid: restrictedUid, token: {} }, data }), { code: 'permission-denied' });
    await assert.rejects(handleLegislativeMonitor({ auth: { uid: uidB, token: {} }, data }), { code: 'not-found' });
    const own = await handleLegislativeMonitor(request({ action: 'listBulletinDeliveryIssues', tenantId: tenantB }));
    assert.ok(own.items.some(item => item.deliveryId === deliveryId));
    await handleLegislativeMonitor(request({ ...data, tenantId: tenantB }));
    assert.equal((await receipt.get()).get('status'), 'sent');
    assert.equal((await receipt.get()).get('reconciledBy'), uidA);
  } finally {
    await Promise.all([delivery.delete(), occurrence.delete(), receipt.delete(), restrictedProfile.delete()]);
  }
});

test('interesses usam somente o gabinete do perfil e deduplicam acentos/caixa', async () => {
  const saved = await handleLegislativeMonitor(request({
    tenantId: tenantB,
    action: 'saveInterests',
    expressions: ['ORCAMENTO', 'orçamento', 'Saúde mental'],
    stateUfs: ['ac', 'DF'],
  }));
  assert.deepEqual(saved.expressions, ['ORCAMENTO', 'Saúde mental']);
  assert.deepEqual(saved.stateUfs, ['AC', 'DF']);
  const configA = await db.collection('legislativeMonitors').doc(tenantA).collection('config').doc('current').get();
  const configB = await db.collection('legislativeMonitors').doc(tenantB).collection('config').doc('current').get();
  assert.equal(configA.exists, true);
  assert.equal(configB.exists, false);
  const read = await handleLegislativeMonitor(request({ tenantId: tenantB, action: 'getInterests' }));
  assert.equal(read.expressions[0], 'ORCAMENTO');
});

test('fila pagina movimentos distintos e persiste sucesso/falha por destinatário', async () => {
  const root = db.collection('legislativeMonitors').doc(tenantA);
  const shared = { tenantId: tenantA, sourceId: 'camara', subjectId: 'pl-1', kind: 'movement', title: 'Movimentação', url: 'https://www.camara.leg.br/propostas-legislativas/pl-1', matchedTerms: ['saúde'], status: 'available' };
  const firstId = occurrenceIdFor({ sourceId: 'camara', subjectId: 'pl-1', sourceEventId: 'move-1' });
  const secondId = occurrenceIdFor({ sourceId: 'camara', subjectId: 'pl-1', sourceEventId: 'move-2' });
  await root.collection('occurrences').doc(firstId).set({ ...shared, eventId: firstId, sourceEventId: 'move-1', createdAt: Timestamp.fromMillis(1000) });
  await root.collection('occurrences').doc(secondId).set({ ...shared, eventId: secondId, sourceEventId: 'move-2', createdAt: Timestamp.fromMillis(2000) });
  const config = (await root.collection('config').doc('current').get()).data();
  await root.collection('runs').add({
    status: 'partial',
    interestRevision: config.interestRevision,
    startedAt: Timestamp.now(),
    completedAt: Timestamp.now(),
    sources: {
      camara: { status: 'ok', observations: 2, occurrences: 2 },
      dou: { status: 'partial', observations: 1, occurrences: 0, warning: 'Índice do DOU parcial' },
      'sapl-ac': { status: 'ok', observations: 1, occurrences: 0 },
    },
    unsupportedStateUfs: ['DF'],
    unconfiguredSourceIds: ['senado'],
  });

  const page1 = await listPendingOccurrences(tenantA, uidA, { pageSize: 1 });
  const page2 = await listPendingOccurrences(tenantA, uidA, { pageSize: 1, cursor: page1.nextCursor });
  assert.equal(page1.items.length, 1);
  assert.ok(page1.nextCursor);
  assert.equal(page2.items.length, 1);
  assert.notEqual(page1.items[0].eventId, page2.items[0].eventId);
  assert.equal(page1.items[0].occurrence.subjectId, page2.items[0].occurrence.subjectId);

  const failure = await recordOccurrenceDeliveryResult(tenantA, uidA, { eventIds: [page1.items[0].eventId], outcome: 'failed' });
  assert.equal(failure.failed, 1);
  const sent = await recordOccurrenceDeliveryResult(tenantA, uidA, { eventIds: [page1.items[0].eventId], outcome: 'sent', providerMessageId: 'message-test-1' });
  assert.equal(sent.sent, 1);
  assert.equal(sent.alreadySent, 0);
  const recipientState = await root.collection('recipientStates').doc(uidA).get();
  assert.ok(recipientState.data().lastSuccessfulSendAt);
  const pending = await listPendingOccurrences(tenantA, uidA, { pageSize: 10 });
  assert.equal(pending.items.length, 1);
  assert.equal(pending.items[0].eventId, page2.items[0].eventId);
  assert.equal(pending.coverage.status, 'partial');
  assert.equal(pending.coverage.emptyReason, null);
  assert.ok(pending.coverage.unavailableSources.includes('senado'));
  assert.equal(pending.occurrences.length, pending.items.length);
  assert.equal(pending.items[0].occurrence.officialUrl, pending.items[0].occurrence.url);
  assert.equal(pending.items[0].occurrence.source, 'camara');
  assert.equal(pending.items[0].occurrence.matchedTerms[0], 'saúde');
  assert.match(pending.items[0].occurrence.matchedTermIds[0], /^[a-f0-9]{64}$/);
  await assert.rejects(listPendingOccurrences(tenantB, uidA), { code: 'permission-denied' });
});

test('fila vazia mostra coleta concluída sem novidades', async () => {
  const root = db.collection('legislativeMonitors').doc(tenantC);
  const sourceIds = expectedLegislativeSourceIds([]);
  for (const sourceId of sourceIds) {
    await root.collection('sources').doc(sourceId).set({ status: 'ok', lastSuccessAt: Timestamp.now() });
  }
  const expressions = ['sem novidades'];
  const revision = interestRevision(expressions, []);
  await root.collection('config').doc('current').set({ stateUfs: [], expressions, interestRevision: revision }, { merge: true });
  await root.collection('runs').add({
    status: 'ok',
    interestRevision: revision,
    startedAt: Timestamp.now(),
    completedAt: Timestamp.now(),
    sources: Object.fromEntries(sourceIds.map(sourceId => [sourceId, { status: 'ok', observations: 0, occurrences: 0 }])),
  });
  const empty = await listPendingOccurrences(tenantC, uidC);
  assert.equal(empty.items.length, 0);
  assert.equal(empty.coverage.status, 'complete');
  assert.equal(empty.coverage.emptyReason, 'no_pending_occurrences');
  assert.equal(empty.coverage.latestCollection.status, 'ok');
});

test('revisão alterada ou coleta com mais de 90 minutos não valida uma janela vazia', async () => {
  const root = db.collection('legislativeMonitors').doc(tenantC);
  const currentRevision = interestRevision(['termo atualizado'], []);
  await root.collection('config').doc('current').set({ expressions: ['termo atualizado'], stateUfs: [], interestRevision: currentRevision }, { merge: true });
  const run = (await root.collection('runs').orderBy('completedAt', 'desc').limit(1).get()).docs[0];
  let result = await listPendingOccurrences(tenantC, uidC);
  assert.equal(result.coverage.status, 'unavailable');
  assert.equal(result.emptyReason, 'coverage_unavailable');
  assert.ok(result.coverage.notes.some(note => note.includes('outra revisão')));
  const old = Timestamp.fromMillis(Date.now() - 91 * 60 * 1000);
  await run.ref.set({ interestRevision: currentRevision, startedAt: old, completedAt: old }, { merge: true });
  result = await listPendingOccurrences(tenantC, uidC);
  assert.equal(result.coverage.status, 'unavailable');
  assert.ok(result.coverage.notes.some(note => note.includes('90 minutos')));
});

test('101 confirmações são registráveis em lotes compatíveis de até 100', async () => {
  const root = db.collection('legislativeMonitors').doc(tenantB);
  const ids = [];
  const batch = db.batch();
  for (let index = 0; index < 101; index += 1) {
    const eventId = occurrenceIdFor({ sourceId: 'camara', subjectId: 'pl-101', sourceEventId: `movement:${index}` });
    ids.push(eventId);
    batch.set(root.collection('occurrences').doc(eventId), {
      eventId, tenantId: tenantB, sourceId: 'camara', subjectId: 'pl-101', sourceEventId: `movement:${index}`,
      title: 'Movimentação', url: 'https://example.test', matchedTerms: ['saúde'], createdAt: Timestamp.fromMillis(10000 + index),
    });
  }
  await batch.commit();
  const pending = await listPendingOccurrences(tenantB, uidB, { pageSize: 100 });
  assert.equal(pending.items.length, 100);
  assert.ok(pending.nextCursor);
  const first = await recordOccurrenceDeliveryResult(tenantB, uidB, { eventIds: ids.slice(0, 100), outcome: 'accepted' });
  const second = await recordOccurrenceDeliveryResult(tenantB, uidB, { eventIds: ids.slice(100), outcome: 'accepted' });
  assert.equal(first.sent + second.sent, 101);
  assert.equal(first.accepted + second.accepted, 101);
  assert.equal(first.alreadySent + second.alreadySent, 0);
});

test('uma coleta concorrente repetida não reabre uma ocorrência já notificada', async () => {
  const eventId = occurrenceIdFor({ sourceId: 'camara', subjectId: 'pl-race', sourceEventId: 'movement:race' });
  const event = {
    sourceId: 'camara', eventId, sourceEventId: 'movement:race', subjectId: 'pl-race', kind: 'movement',
    title: 'Tramitação de teste', url: 'https://www.camara.leg.br/propostas-legislativas/pl-race',
    matchedTerms: ['orçamento'], observedAt: new Date().toISOString(), occurredAt: new Date().toISOString(),
  };
  const evaluation = {
    state: { status: 'ok', baselineAt: new Date().toISOString() },
    observations: [event],
    occurrences: [{ ...event, coverageWarnings: [] }],
    baselineEstablished: false,
  };
  await legislativeMonitorStore.commitSourceEvaluation(tenantA, 'camara', evaluation);
  await recordOccurrenceDeliveryResult(tenantA, uidA, { eventIds: [eventId], outcome: 'accepted', providerMessageId: 'msg-1' });
  await Promise.all([
    legislativeMonitorStore.commitSourceEvaluation(tenantA, 'camara', evaluation),
    legislativeMonitorStore.commitSourceEvaluation(tenantA, 'camara', evaluation),
  ]);
  const delivery = await db.collection('legislativeMonitors').doc(tenantA).collection('deliveries').doc(deliveryIdFor(uidA, eventId)).get();
  assert.equal(delivery.get('status'), 'sent');
});
