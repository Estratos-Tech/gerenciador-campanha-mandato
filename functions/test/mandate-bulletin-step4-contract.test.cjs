const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createStep4OccurrenceSource, createFirestoreBulletinStore, runBulletinWindow, runScheduledMandateBulletins } = require('../lib/mandate-bulletins');

function memoryFirestore(seed = {}) {
  const docs = new Map(Object.entries(seed));
  const writeCounts = [];
  let tail = Promise.resolve();
  const snapshot = (path) => ({ exists: docs.has(path), data: () => docs.get(path) });
  const document = (path) => ({
    path, collection: (name) => collection(`${path}/${name}`), get: async () => snapshot(path),
    set: async (value, options) => docs.set(path, options?.merge ? { ...docs.get(path), ...value } : value),
  });
  const collection = (path) => ({ doc: (id) => document(`${path}/${id}`) });
  return {
    docs, writeCounts,
    db: {
      collection,
      runTransaction(callback) {
        const run = tail.then(async () => {
          const writes = [];
          const tx = { get: async (ref) => snapshot(ref.path), set: (ref, value) => writes.push(() => docs.set(ref.path, value)) };
          const result = await callback(tx); writeCounts.push(writes.length); writes.forEach((write) => write()); return result;
        });
        tail = run.catch(() => {}); return run;
      },
    },
  };
}
const hash = (value) => createHash('sha256').update(value).digest('hex');

test('Timestamp do Firestore com toMillis mantém lease válida sem marcar incerteza', async () => {
  const uid = 'recipient-a'; const occurrenceId = 'event-a'; const now = Date.now();
  const timestamp = { toMillis: () => now + 60_000 };
  const memory = memoryFirestore({
    [`mandateBulletinRuns/gab-a/windows/2026-11-25@07/recipients/${hash(uid)}`]: { status: 'processing', attemptId: 'live-window', leaseUntil: timestamp },
    [`mandateBulletinDeliveries/gab-a/occurrences/${hash(occurrenceId)}/recipients/${hash(uid)}`]: { status: 'sending', attemptId: 'live-send', leaseUntil: timestamp },
  });
  const store = createFirestoreBulletinStore(memory.db, () => now);
  assert.equal(await store.claimWindow({ tenantId: 'gab-a', windowKey: '2026-11-25@07', recipientUid: uid }), null);
  assert.deepEqual(await store.claimOccurrences({ tenantId: 'gab-a', recipientUid: uid, attemptId: 'other-send', windowKey: '2026-11-25@07', occurrences: [{ id: occurrenceId, title: 'Item' }] }), []);
  assert.equal(memory.docs.get(`mandateBulletinRuns/gab-a/windows/2026-11-25@07/recipients/${hash(uid)}`).status, 'processing');
  assert.equal(memory.docs.get(`mandateBulletinDeliveries/gab-a/occurrences/${hash(occurrenceId)}/recipients/${hash(uid)}`).status, 'sending');
});

test('invocação atrasada usa scheduleTime para a janela e relógio atual para execução', async () => {
  const db = { collection: () => ({ where: () => ({ get: async () => ({ docs: [] }) }) }) };
  const result = await runScheduledMandateBulletins({ db, source: {},
    now: () => Date.parse('2026-11-25T10:20:00Z'), scheduleTime: '2026-11-25T10:00:00Z' });
  assert.equal(result.windowKey, '2026-11-25@07');
});

test('101 confirmações após aceite são divididas em até 100 e recuperadas sem reenviar', async () => {
  const memory = memoryFirestore(); const store = createFirestoreBulletinStore(memory.db);
  const pending = Array.from({ length: 101 }, (_, index) => ({
    eventId: `event-${String(index).padStart(3, '0')}`,
    occurrence: { title: `Proposição ${index}`, sourceId: 'camara', url: `https://example.gov/${index}` },
    delivery: { status: 'pending' },
  }));
  const sentIds = new Set(); const recordCalls = []; let failedOnce = false;
  const api = {
    async listPendingOccurrences(_tenantId, _uid, { pageSize, cursor }) {
      const rows = pending.filter((item) => !sentIds.has(item.eventId));
      const start = cursor ? Number(cursor) : 0;
      const items = rows.slice(start, start + pageSize);
      return { items, nextCursor: start + pageSize < rows.length ? String(start + pageSize) : undefined,
        scanComplete: true, coverage: { status: 'complete', unavailableSources: [], notes: [] } };
    },
    async recordOccurrenceDeliveryResult(_tenantId, _uid, result) {
      recordCalls.push({ ...result, eventIds: [...result.eventIds] });
      assert.ok(result.eventIds.length <= 100);
      if (!failedOnce && recordCalls.length === 2) { failedOnce = true; throw new Error('simulated step 4 write interruption'); }
      for (const id of result.eventIds) sentIds.add(id);
      return { eventIds: result.eventIds.length, sent: result.eventIds.length, failed: 0, alreadySent: 0 };
    },
  };
  const source = createStep4OccurrenceSource(api); let sends = 0;
  const input = { tenantId: 'gab-a', windowKey: '2026-11-25@07', recipients: [{ uid: 'recipient-a', address: 'test@example.invalid' }] };
  const transport = { send: async () => { sends++; return { status: 'accepted', providerMessageId: 'gmail-one-message' }; } };
  await runBulletinWindow(input, { store, source, transport });
  assert.equal(sends, 1);
  assert.equal(recordCalls[0].eventIds.length, 100);
  assert.equal(recordCalls[1].eventIds.length, 1);
  const resumed = await runBulletinWindow(input, { store, source, transport });
  assert.equal(sends, 1);
  assert.equal(sentIds.size, 101);
  assert.equal(recordCalls.at(-1).eventIds.length, 1);
  assert.equal(recordCalls.at(-1).providerMessageId, 'gmail-one-message');
  assert.ok([...memory.docs.values()].filter((value) => value?.status === 'sent').length >= 101);
  assert.ok(['empty', 'skipped'].includes(resumed.status));
});

test('501 ocorrências não excedem o limite de escritas de uma transação Firestore', async () => {
  const memory = memoryFirestore(); const store = createFirestoreBulletinStore(memory.db);
  const pending = Array.from({ length: 501 }, (_, index) => ({
    eventId: `large-${String(index).padStart(3, '0')}`,
    occurrence: { title: `Item ${index}`, sourceId: 'camara' }, delivery: { status: 'pending' },
  }));
  const sentIds = new Set(); const ackSizes = [];
  const api = {
    async listPendingOccurrences(_tenantId, _uid, { pageSize, cursor }) {
      const rows = pending.filter((item) => !sentIds.has(item.eventId));
      const start = cursor ? Number(cursor) : 0;
      return { items: rows.slice(start, start + pageSize), nextCursor: start + pageSize < rows.length ? String(start + pageSize) : undefined,
        scanComplete: true, coverage: { status: 'complete' } };
    },
    async recordOccurrenceDeliveryResult(_tenantId, _uid, input) {
      ackSizes.push(input.eventIds.length);
      assert.ok(input.eventIds.length <= 100);
      input.eventIds.forEach((id) => sentIds.add(id));
      return { eventIds: input.eventIds.length, sent: input.eventIds.length, failed: 0, alreadySent: 0 };
    },
  };
  let sends = 0;
  await runBulletinWindow({ tenantId: 'gab-a', windowKey: '2026-11-25@07', recipients: [{ uid: 'user-a', address: 'test@example.invalid' }] }, {
    store, source: createStep4OccurrenceSource(api), transport: { send: async () => { sends++; return { status: 'accepted', providerMessageId: 'gmail-501' }; } },
  });
  assert.equal(sends, 1);
  assert.equal(sentIds.size, 501);
  assert.equal(Math.max(...ackSizes), 100);
  assert.ok(Math.max(...memory.writeCounts) <= 400);
});
