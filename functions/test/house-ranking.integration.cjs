const test = require('node:test');
const assert = require('node:assert/strict');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { sharedHouseRanking, housePosition } = require('../lib/amendments-house-position');

test('reuses the public ranking across authors and quotas, revalidating both official revisions', async t => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8180');
  const app = initializeApp({ projectId: 'demo-house-ranking-' + process.pid });
  t.after(() => deleteApp(app));
  const year = 2026, publishedAt = '2026-01-01T00:00:00Z';
  const ref = getFirestore().doc('publicHouseRankings/v1-' + year);
  const expire = () => ref.update({ checkedAt: '2000-01-01T00:00:00Z' });
  let etag = 'a', rosterRevision = 'r1', downloads = 0, probes = 0;
  const roster = Array.from({length: 500}, (_, i) => ({name: 'Deputado de teste ' + i, state: 'RO'}));
  const sources = {
    archiveVersion: async url => { probes++; return {url, etag, publishedAt}; },
    deputies: async () => ({rows: roster, provenance: {urls: [], checkedAt: publishedAt, sha256: rosterRevision}}),
    executions: async (_, v) => {
      downloads++;
      const rows = roster.slice(0, 2).map((r, i) => ({
        tipodeemenda: 'Individual', anodaemenda: '2026', codigodaemenda: '2026000' + i + '0001',
        codigodoautordaemenda: '000' + i, nomedoautordaemenda: r.name,
        valorpago: i && etag === 'a' ? '20' : '10', valorrestosapagarpagos: '0', valorempenhado: '30',
      }));
      return {rows, sourcePublishedAt: publishedAt, provenance: {url:v.url, etag, memberHash:etag}};
    },
  };
  await sharedHouseRanking(year, sources);
  const personal = quota => housePosition(year, year, '0000', quota);
  const a = await personal(100), b = await personal(200);
  assert.equal(a.rank, 2);
  assert.equal(b.rank, a.rank);
  assert.equal(a.paidPercentage, 10);
  assert.equal(b.paidPercentage, 5);
  assert.equal((await housePosition(year, year, '0001', 0)).rank, 1);
  assert.equal(JSON.stringify((await ref.get()).data()).includes('quota'), false);
  await sharedHouseRanking(year, sources);
  assert.equal(probes, 1);
  await expire();
  await sharedHouseRanking(year, sources);
  assert.equal(probes, 2);
  assert.equal(downloads, 1);
  etag = 'b';
  await expire();
  await sharedHouseRanking(year, sources);
  assert.equal((await personal(0)).rank, 1);
  rosterRevision = 'r2';
  roster[0].state = 'SP';
  await expire();
  await sharedHouseRanking(year, sources);
  assert.equal((await personal(0)).state, 'SP');
  assert.equal(downloads, 3);
  await expire();
  const before = (await ref.get()).data();
  await assert.rejects(sharedHouseRanking(year, {...sources, deputies: async () => { throw Error('fonte indisponível'); }}));
  assert.deepEqual((await ref.get()).data(), before);
});
