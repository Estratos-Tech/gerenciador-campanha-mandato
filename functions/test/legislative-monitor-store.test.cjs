const { test, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const { getFirestore } = require('firebase-admin/firestore');
const { legislativeMonitorStore } = require('../lib/legislative-monitor');
const db = getFirestore();
after(() => db.terminate());

test('persistência divide lotes pela quantidade e pelos bytes das observações', async t => {
  const ref = { collection: () => ref, doc: () => ref, set: async () => {} };
  t.mock.method(db, 'collection', () => ref);
  t.mock.method(db, 'getAll', async (...refs) => refs.map(() => ({ data: () => undefined })));
  const sizes = [];
  t.mock.method(db, 'batch', () => {
    let bytes = 0;
    let count = 0;
    return {
      set(_ref, data) { bytes += Buffer.byteLength(JSON.stringify(data)); count += 1; },
      async commit() {
        assert.ok(bytes <= 8 * 1024 * 1024, 'Lote excedeu o orçamento de bytes');
        assert.ok(count <= 400);
        sizes.push(count);
      },
    };
  });
  const observations = Array.from({ length: 400 }, (_, index) => ({
    sourceId: 'camara', sourceEventId: 'event-' + index, subjectId: 'proposal-' + index,
    eventId: String(index).padStart(64, '0'), kind: 'proposal', title: 'Projeto de teste',
    url: 'https://example.gov.br/proposal', body: 'a'.repeat(30_000),
    observedAt: '2026-11-25T13:00:00Z', matchedTerms: [],
  }));
  await legislativeMonitorStore.commitSourceEvaluation('cabinet-test', 'camara', {
    observations, occurrences: [], state: { status: 'ok' }, baselineEstablished: true,
  });
  assert.equal(sizes.reduce((sum, count) => sum + count, 0), 400);
  assert.ok(sizes.length > 1);
});
