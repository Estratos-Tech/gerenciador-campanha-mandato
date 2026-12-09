const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sdk, projectId, load, store } = require('./helpers/credential-fixtures.cjs');

process.env.GCLOUD_PROJECT = projectId;
delete process.env.GOOGLE_CLOUD_PROJECT;
delete process.env.FIREBASE_CONFIG;
delete process.env.FIRESTORE_EMULATOR_HOST;

function strategyFixture() {
  const fixture = store();
  fixture.docs.set('users/admin-fixture', { role: 'admin', active: true, tenantId: 'tenant-fixture' });
  fixture.docs.set('tenants/tenant-fixture', { status: 'active' });
  fixture.docs.set('campaignStrategies/strategy-fixture', { tenantId: 'tenant-fixture', title: 'Estratégia fictícia' });
  fixture.docs.set('campaignStrategies/strategy-fixture/messages/message-fixture', { role: 'user', content: 'Pergunta fictícia' });
  const api = load('instagram-analytics', {
    'firebase-admin/app': { getApps: () => [{}] },
    'firebase-admin/firestore': { ...sdk('firebase-admin/firestore'), getFirestore: () => fixture.db },
    'firebase-functions/v2/scheduler': { onSchedule: (_options, run) => ({ run }) },
  });
  const request = (action) => ({
    auth: { uid: 'admin-fixture' },
    data: { action, strategyId: 'strategy-fixture' },
  });
  return { ...fixture, api, request };
}

test('histórico continua disponível quando a consulta de posts falha', async () => {
  const fixture = strategyFixture();
  const result = await fixture.api.handleCampaignStrategy(fixture.request('strategyMessages'));
  assert.equal(result.messages.length, 1);
  assert.equal(result.messages[0].content, 'Pergunta fictícia');
  assert.equal(result.postsAvailable, false);
  assert.deepEqual(result.posts, []);
  await assert.rejects(
    fixture.api.handleCampaignStrategy(fixture.request('strategyPosts')),
    { code: 'failed-precondition' },
  );
});

test('lista vazia confirmada permanece distinta de falha de consulta', async () => {
  const fixture = strategyFixture();
  fixture.docs.set('instagramConnections/tenant-fixture', {
    tenantId: 'tenant-fixture', instagramUserId: 'fixture-user', accessToken: 'fixture-token',
  });
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(JSON.stringify({ data: [] }));
  try {
    const result = await fixture.api.handleCampaignStrategy(fixture.request('strategyMessages'));
    assert.equal(result.postsAvailable, true);
    assert.deepEqual(result.posts, []);
    assert.deepEqual(
      (await fixture.api.handleCampaignStrategy(fixture.request('strategyPosts'))).posts,
      [],
    );
  } finally {
    global.fetch = originalFetch;
  }
});
