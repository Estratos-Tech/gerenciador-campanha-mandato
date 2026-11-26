const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { expectedLegislativeSourceIds } = require('../lib/legislative-monitor-sources');

if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8180') {
  throw new Error('Este teste exige o emulador Firestore local.');
}
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';

const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const {
  handleLegislativeMonitor,
  legislativeMonitorStore,
  listPendingOccurrences,
  recordOccurrenceDeliveryResult,
} = require('../lib/legislative-monitor');
const { collectTenantSources, occurrenceIdFor } = require('../lib/legislative-monitor-core');
const {
  createFirestoreBulletinStore,
  createStep4OccurrenceSource,
  resolveMandateBulletinRecipients,
  runBulletinWindow,
} = require('../lib/mandate-bulletins');

const db = getFirestore();
after(() => db.terminate());

test('gabinetes isolados recebem somente novidades confirmadas e registram janela vazia', async () => {
  const prefix = 'alerts-e2e-' + Date.now();
  const tenantA = prefix + '-a';
  const tenantB = prefix + '-b';
  const uidA = prefix + '-admin-a';
  const uidB = prefix + '-admin-b';
  const uidRestricted = prefix + '-territory';
  const addressA = 'gabinete-a@example.invalid';
  const addressB = 'gabinete-b@example.invalid';
  const tenants = db.collection('tenants');
  const users = db.collection('users');

  await Promise.all([
    tenants.doc(tenantA).set({ status: 'active', systemMode: 'mandate' }),
    tenants.doc(tenantB).set({ status: 'active', systemMode: 'mandate' }),
    users.doc(uidA).set({ tenantId: tenantA, active: true, role: 'admin', accessScope: 'full' }),
    users.doc(uidB).set({ tenantId: tenantB, active: true, role: 'admin', accessScope: 'full' }),
    users.doc(uidRestricted).set({ tenantId: tenantA, active: true, role: 'admin', accessScope: 'territory_agenda' }),
  ]);

  const request = (uid, data) => ({ auth: { uid, token: {} }, data });
  const configA = await handleLegislativeMonitor(request(uidA, {
    action: 'saveInterests', expressions: ['orcamento', 'saúde mental'], stateUfs: [],
  }));
  const configB = await handleLegislativeMonitor(request(uidB, {
    action: 'saveInterests', expressions: ['educação'], stateUfs: [],
  }));
  await assert.rejects(handleLegislativeMonitor(request(uidRestricted, {
    action: 'getInterests',
  })), { code: 'permission-denied' });
  await assert.rejects(listPendingOccurrences(tenantA, uidB), { code: 'permission-denied' });

  const rootA = db.collection('legislativeMonitors').doc(tenantA);
  const rootB = db.collection('legislativeMonitors').doc(tenantB);
  const membership = new Map([[uidA, addressA], [uidB, addressB], [uidRestricted, 'agenda@example.invalid']]);
  const auth = { getUser: async (uid) => ({ email: membership.get(uid) }) };
  const now = () => Date.now();
  const dependencies = {
    now,
    source: createStep4OccurrenceSource({ listPendingOccurrences, recordOccurrenceDeliveryResult }),
    store: createFirestoreBulletinStore(db, now),
    transport: { send: async (message) => {
      sent.push(message);
      return { status: 'accepted', providerMessageId: 'provider-emulator-1' };
    } },
  };
  const sent = [];
  const bulletin = async (tenantId, windowKey) => runBulletinWindow({
    tenantId, windowKey, recipients: await resolveMandateBulletinRecipients(tenantId, { db, auth }),
  }, dependencies);

  const eventId = occurrenceIdFor({ sourceId: 'dou', subjectId: 'ato-a', sourceEventId: 'publicacao-a' });
  const officialUrl = 'https://www.in.gov.br/web/dou/-/ato-ficticio-para-teste';
  const event = {
    sourceEventId: 'publicacao-a', subjectId: 'ato-a', kind: 'publication',
    title: 'Ato de teste', body: 'O texto oficial trata de orçamento e saúde mental.',
    occurredAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(), url: officialUrl,
  };
  async function collect(tenantId, config, first) {
    return collectTenantSources({
      tenantId, expressions: config.expressions, interestRevision: config.interestRevision,
      store: legislativeMonitorStore,
      now: first ? new Date(Date.now() - 60 * 60 * 1000).toISOString() : new Date().toISOString(),
      sources: [{
        id: 'dou',
        collect: async () => first
          ? { status: 'ok', events: [] }
          : { status: 'partial', events: [event], warning: 'Índice oficial amostrado.' },
      }],
    });
  }
  const baselines = await Promise.all([collect(tenantA, configA, true), collect(tenantB, configB, true)]);
  assert.deepEqual(baselines.map((result) => result.sources.dou.status), ['ok', 'ok']);
  const [collectionsA, collectionsB] = await Promise.all([
    collect(tenantA, configA, false), collect(tenantB, configB, false),
  ]);
  assert.equal(collectionsA.sources.dou.occurrences, 1);
  assert.equal(collectionsB.sources.dou.occurrences, 0);
  const stored = await rootA.collection('occurrences').doc(eventId).get();
  assert.deepEqual(stored.get('matchedTerms'), ['orcamento', 'saúde mental']);

  function writeRun(root, interestRevision, partial) {
    const sources = Object.fromEntries(expectedLegislativeSourceIds([]).map((sourceId) => [sourceId, {
      status: partial && sourceId === 'senado' ? 'error' : 'ok',
      observations: sourceId === 'dou' ? 1 : 0,
      occurrences: 0,
    }]));
    const time = Timestamp.now();
    return root.collection('runs').add({
      interestRevision, status: partial ? 'partial' : 'ok', startedAt: time, completedAt: time, sources,
    });
  }

  await Promise.all([
    writeRun(rootA, configA.interestRevision, true),
    writeRun(rootB, configB.interestRevision, false),
  ]);

  assert.equal((await bulletin(tenantA, '2026-11-25@07')).status, 'sent');
  assert.equal((await bulletin(tenantB, '2026-11-25@07')).status, 'empty');
  assert.equal((await bulletin(tenantA, '2026-11-25@07')).status, 'skipped');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, addressA);
  assert.match(sent[0].text, /cobertura parcial/i);
  assert.match(sent[0].text, /senado/i);
  assert.ok(sent[0].text.includes(officialUrl));
  assert.equal(sent[0].text.split(officialUrl).length - 1, 1);
  assert.equal((await listPendingOccurrences(tenantA, uidA)).items.length, 0);

  await writeRun(rootA, configA.interestRevision, false);
  assert.equal((await bulletin(tenantA, '2026-11-25@16')).status, 'empty');
  assert.equal(sent.length, 1);

  const morning = await db.collection('mandateBulletinRuns').doc(tenantA)
    .collection('windows').doc('2026-11-25@07').collection('recipients').get();
  const afternoon = await db.collection('mandateBulletinRuns').doc(tenantA)
    .collection('windows').doc('2026-11-25@16').collection('recipients').get();
  assert.deepEqual(morning.docs.map((doc) => doc.get('status')), ['sent']);
  assert.deepEqual(afternoon.docs.map((doc) => doc.get('status')), ['empty']);
});
