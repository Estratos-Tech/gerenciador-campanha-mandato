const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  createStep4OccurrenceSource, createFirestoreBulletinStore, runBulletinWindow,
  MANDATE_BULLETIN_SCHEDULE,
} = require('../lib/mandate-bulletins');

function memoryFirestore(seed = {}) {
  const docs = new Map(Object.entries(seed));
  let tail = Promise.resolve();
  const snapshot = (path) => ({ exists: docs.has(path), data: () => docs.get(path) });
  const document = (path) => ({
    path, collection: (name) => collection(`${path}/${name}`), get: async () => snapshot(path),
    set: async (value, options) => docs.set(path, options?.merge ? { ...docs.get(path), ...value } : value),
  });
  const collection = (path) => ({ doc: (id) => document(`${path}/${id}`) });
  const db = {
    collection,
    runTransaction(callback) {
      const run = tail.then(async () => {
        const writes = [];
        const tx = { get: async (ref) => snapshot(ref.path), set: (ref, value, options) => writes.push(() => docs.set(ref.path, options?.merge ? { ...docs.get(ref.path), ...value } : value)) };
        const result = await callback(tx); writes.forEach((write) => write()); return result;
      });
      tail = run.catch(() => {}); return run;
    },
  };
  return { db, docs, get: (path) => docs.get(path) };
}

function memorySource(initial, coverage = { status: 'complete' }) {
  const pending = new Map(Object.entries(initial).map(([key, rows]) => [key, [...rows]]));
  const outcomes = [];
  return {
    pending, outcomes,
    async listPendingOccurrences(tenantId, recipientUid, { pageSize, cursor }) {
      const key = `${tenantId}:${recipientUid}`;
      const rows = pending.get(key) || [];
      const start = cursor ? Number(cursor) : 0;
      return { occurrences: rows.slice(start, start + pageSize), nextCursor: start + pageSize < rows.length ? String(start + pageSize) : null,
        coverage: typeof coverage === 'function' ? coverage(tenantId) : coverage };
    },
    async recordOccurrenceDeliveryResult(tenantId, recipientUid, result) {
      outcomes.push({ tenantId, recipientUid, ...result });
      if (result.outcome === 'sent') {
        const sent = new Set(result.eventIds);
        const key = `${tenantId}:${recipientUid}`;
        pending.set(key, (pending.get(key) || []).filter((row) => !sent.has(row.id)));
      }
    },
  };
}

test('adaptador converte o contrato do passo 4 e preserva cobertura e IDs', async () => {
  const calls = [];
  const api = {
    async listPendingOccurrences(tenantId, recipientUid, input) {
      calls.push({ tenantId, recipientUid, input });
      return {
        items: [{ eventId: 'event-move-1', occurrence: {
          title: 'Nova movimentação', summary: 'Texto confirmado', sourceId: 'camara', url: 'https://example.gov/p',
          occurredAt: '2026-11-25T09:00:00Z', matchedTerms: ['saúde'], coverageWarnings: ['Senado: coleta parcial'],
        }, delivery: { status: 'pending' } }],
        nextCursor: 'cursor-2', scanComplete: false,
        coverage: { status: 'partial', incompleteSources: ['dou-do1'], emptyReason: null },
      };
    },
    async recordOccurrenceDeliveryResult(tenantId, recipientUid, result) {
      calls.push({ tenantId, recipientUid, result });
      return { eventIds: result.eventIds.length, sent: result.eventIds.length, failed: 0, alreadySent: 0 };
    },
  };
  const source = createStep4OccurrenceSource(api);
  const page = await source.listPendingOccurrences('gab-a', 'admin-a', { pageSize: 100, cursor: null });
  assert.equal(calls[0].input.pageSize, 100);
  assert.equal(calls[0].input.cursor, undefined);
  assert.deepEqual(page.occurrences[0], {
    id: 'event-move-1', title: 'Nova movimentação', summary: 'Texto confirmado',
    publishedAt: '2026-11-25T09:00:00Z', source: 'camara', officialUrl: 'https://example.gov/p', matchedTermIds: ['saúde'],
  });
  assert.deepEqual(page.coverage, {
    status: 'partial', unavailableSources: ['dou-do1'],
    notes: ['Senado: coleta parcial', 'A fila de ocorrências ainda está sendo materializada.'],
  });
  assert.equal(page.nextCursor, 'cursor-2');
  await source.recordOccurrenceDeliveryResult('gab-a', 'admin-a', {
    eventIds: ['event-move-1'], outcome: 'sent', attemptedAt: '2026-11-25T10:00:00Z', providerMessageId: 'gmail-id',
  });
  assert.equal(calls[1].result.outcome, 'sent');
  assert.equal(calls[1].result.eventIds[0], 'event-move-1');
});

test('duas janelas entregam somente novidades ainda não enviadas', async () => {
  assert.deepEqual(MANDATE_BULLETIN_SCHEDULE, { schedule: '0 7,16 * * *', timeZone: 'America/Sao_Paulo' });
  const memory = memoryFirestore(); const store = createFirestoreBulletinStore(memory.db);
  const source = memorySource({ 'gab-a:admin-a': [{ id: 'evt-before-07', title: 'Coletada antes das 07h', officialUrl: 'https://example.gov/a' }] });
  const calls = [];
  const transport = { send: async (message) => { calls.push(message); return { status: 'accepted', providerMessageId: `gmail-${calls.length}` }; } };
  const recipient = { uid: 'admin-a', address: 'recipient@example.invalid' };
  const first = { tenantId: 'gab-a', windowKey: '2026-11-25@07', recipients: [recipient] };
  assert.equal((await runBulletinWindow(first, { store, source, transport })).status, 'sent');
  source.pending.set('gab-a:admin-a', [...source.pending.get('gab-a:admin-a'), { id: 'evt-between', title: 'Coletada entre 07h e 16h' }]);
  const second = { ...first, windowKey: '2026-11-25@16' };
  assert.equal((await runBulletinWindow(second, { store, source, transport })).status, 'sent');
  assert.equal(calls.length, 2);
  assert.match(calls[0].text, /Coletada antes das 07h/);
  assert.match(calls[1].text, /Coletada entre 07h e 16h/);
  assert.doesNotMatch(calls[1].text, /Coletada antes das 07h/);
  assert.equal((await runBulletinWindow(second, { store, source, transport })).status, 'skipped');
  assert.equal(calls.length, 2);
});

test('falha recuperável retoma só o destinatário pendente, sem duplicar sucesso', async () => {
  const memory = memoryFirestore(); const store = createFirestoreBulletinStore(memory.db);
  const source = memorySource({
    'gab-a:admin-a': [{ id: 'evt-1', title: 'Novidade confirmada' }],
    'gab-a:assessor-a': [{ id: 'evt-1', title: 'Novidade confirmada' }],
  });
  const calls = [];
  const input = { tenantId: 'gab-a', windowKey: '2026-11-25@07', recipients: [
    { uid: 'admin-a', address: 'a@example.invalid' }, { uid: 'assessor-a', address: 'b@example.invalid' },
  ] };
  const first = await runBulletinWindow(input, { store, source, transport: { send: async (message) => {
    calls.push(message.to); return message.to.startsWith('a@') ? { status: 'accepted', providerMessageId: 'gmail-a' } : { status: 'retryable', code: 'gmail-rate-limit' };
  } } });
  assert.equal(first.status, 'partial');
  const second = await runBulletinWindow(input, { store, source, transport: { send: async (message) => {
    calls.push(message.to); return { status: 'accepted', providerMessageId: 'gmail-b' };
  } } });
  assert.equal(second.status, 'sent');
  assert.deepEqual(calls, ['a@example.invalid', 'b@example.invalid', 'b@example.invalid']);
  assert.deepEqual(source.outcomes.map((item) => item.outcome), ['sent', 'failed', 'sent']);
  assert.ok([...memory.docs.values()].every((value) => !JSON.stringify(value).includes('@example.invalid')));
});

test('resposta incerta não é registrada como sucesso no passo 4 e não se reenvia', async () => {
  const memory = memoryFirestore(); const store = createFirestoreBulletinStore(memory.db);
  const source = memorySource({ 'gab-a:admin-a': [{ id: 'evt-uncertain', title: 'Possível aceite' }] });
  const input = { tenantId: 'gab-a', windowKey: '2026-11-25@07', recipients: [{ uid: 'admin-a', address: 'a@example.invalid' }] };
  let calls = 0;
  assert.equal((await runBulletinWindow(input, { store, source, transport: { send: async () => { calls++; return { status: 'uncertain', code: 'gmail-response-unknown' }; } } })).status, 'uncertain');
  assert.equal(source.outcomes.length, 0);
  assert.equal((await runBulletinWindow(input, { store, source, transport: { send: async () => { calls++; return { status: 'accepted', providerMessageId: 'wrong' }; } } })).status, 'skipped');
  assert.equal(calls, 1);
  await store.reconcile({ tenantId: 'gab-a', occurrenceId: 'evt-uncertain', recipientUid: 'admin-a', decision: 'retryable' });
  const resumed = await runBulletinWindow({ ...input, windowKey: '2026-11-25@16' }, { store, source, transport: { send: async () => { calls++; return { status: 'accepted', providerMessageId: 'gmail-resumed' }; } } });
  assert.equal(resumed.status, 'sent');
  assert.equal(calls, 2);
  assert.deepEqual(source.outcomes.map((item) => item.outcome), ['sent']);
});

test('janela vazia completa registra; cobertura parcial ou fila incompleta fica pendente', async () => {
  const memory = memoryFirestore(); const store = createFirestoreBulletinStore(memory.db);
  const source = memorySource({ 'gab-a:admin-a': [], 'gab-b:admin-a': [], 'gab-c:admin-a': [] }, (tenantId) =>
    tenantId === 'gab-a' ? { status: 'complete' } : tenantId === 'gab-b' ? { status: 'partial', unavailableSources: ['DOU'] } : { status: 'unavailable' });
  let calls = 0; const transport = { send: async () => { calls++; return { status: 'accepted' }; } };
  const base = { recipients: [{ uid: 'admin-a', address: 'a@example.invalid' }] };
  assert.equal((await runBulletinWindow({ ...base, tenantId: 'gab-a', windowKey: '2026-11-25@07' }, { store, source, transport })).status, 'empty');
  assert.equal((await runBulletinWindow({ ...base, tenantId: 'gab-b', windowKey: '2026-11-25@16' }, { store, source, transport })).status, 'held');
  assert.equal((await runBulletinWindow({ ...base, tenantId: 'gab-c', windowKey: '2026-11-26@07' }, { store, source, transport })).status, 'held');
  assert.equal(calls, 0);
  assert.ok([...memory.docs.values()].some((value) => value.status === 'empty'));
  assert.ok([...memory.docs.values()].filter((value) => value.status === 'held').length === 2);
});

test('novidades confirmadas são enviadas com aviso mesmo em cobertura parcial', async () => {
  const memory = memoryFirestore(); const store = createFirestoreBulletinStore(memory.db);
  const source = memorySource({ 'gab-a:admin-a': [{ id: 'evt-confirmed', title: 'Novidade confirmada' }] },
    { status: 'partial', unavailableSources: ['Senado'], notes: ['Câmara respondeu.'] });
  let message; const transport = { send: async (input) => { message = input; return { status: 'accepted', providerMessageId: 'gmail-partial' }; } };
  const result = await runBulletinWindow({ tenantId: 'gab-a', windowKey: '2026-11-25@07', recipients: [{ uid: 'admin-a', address: 'a@example.invalid' }] }, { store, source, transport });
  assert.equal(result.status, 'sent');
  assert.match(message.text, /Cobertura parcial/);
  assert.match(message.text, /Senado/);
  assert.match(message.text, /Novidade confirmada/);
});

test('dois gabinetes mantêm filas e recibos independentes', async () => {
  const memory = memoryFirestore(); const store = createFirestoreBulletinStore(memory.db);
  const source = memorySource({
    'gab-a:admin-a': [{ id: 'same-source-id', title: 'gab-a' }],
    'gab-b:admin-b': [{ id: 'same-source-id', title: 'gab-b' }],
  });
  const calls = []; const transport = { send: async (message) => { calls.push(message); return { status: 'accepted', providerMessageId: `gmail-${calls.length}` }; } };
  for (const [tenantId, uid] of [['gab-a', 'admin-a'], ['gab-b', 'admin-b']]) {
    await runBulletinWindow({ tenantId, windowKey: '2026-11-25@07', recipients: [{ uid, address: `${tenantId}@example.invalid` }] }, { store, source, transport });
  }
  assert.equal(calls.length, 2);
  assert.equal([...memory.docs.keys()].filter((path) => path.startsWith('mandateBulletinDeliveries/gab-a/')).length, 1);
  assert.equal([...memory.docs.keys()].filter((path) => path.startsWith('mandateBulletinDeliveries/gab-b/')).length, 1);
  assert.deepEqual(source.outcomes.map((value) => value.tenantId), ['gab-a', 'gab-b']);
});

test('agenda reserva tempo para o boletim completo e limita execuções concorrentes', () => {
  const { createMandateBulletinSchedule } = require('../lib/mandate-bulletins');
  const scheduled = createMandateBulletinSchedule({});
  assert.equal(scheduled.__endpoint.timeoutSeconds, 540);
  assert.equal(scheduled.__endpoint.maxInstances, 1);
  assert.equal(scheduled.__endpoint.concurrency, 1);
});
test('agenda retoma o mesmo horário após esgotar orçamento sem repetir destinatários já enviados', async () => {
  const { runScheduledMandateBulletins, createMandateBulletinSchedule } = require('../lib/mandate-bulletins');
  let clock = Date.parse('2026-11-25T10:00:00Z');
  const users = Array.from({ length: 600 }, (_, index) => ({
    id: 'user-' + index, data: () => ({ active: true, role: 'admin', accessScope: 'full' }),
  }));
  const memory = memoryFirestore({ 'tenants/gab-a': { status: 'active', systemMode: 'mandate' } });
  const collection = memory.db.collection;
  memory.db.collection = name => {
    if (name === 'users') return { where: () => ({ get: async () => ({ docs: users }) }) };
    if (name === 'legislativeMonitors') return { where: () => ({ get: async () => ({ docs: [{ id: 'gab-a' }] }) }) };
    return collection(name);
  };
  const pending = Object.fromEntries(users.map(user => ['gab-a:' + user.id, [{ id: 'event-a', title: 'Publicação confirmada' }]]));
  const source = memorySource(pending);
  const sent = [];
  const dependencies = {
    db: memory.db, source, now: () => clock, scheduleTime: '2026-11-25T10:00:00Z',
    auth: { getUser: async uid => ({ email: uid + '@example.invalid' }) },
    transport: { send: async message => {
      sent.push(message.to);
      clock += 1000;
      return { status: 'accepted', providerMessageId: 'mail-' + sent.length };
    } },
  };

  await assert.rejects(runScheduledMandateBulletins(dependencies), { code: 'deadline-exceeded' });
  assert.equal(sent.length, 480);
  clock += 60_000;
  const result = await runScheduledMandateBulletins(dependencies);
  assert.equal(result.windowKey, '2026-11-25@07');
  assert.equal(sent.length, 600);
  assert.equal(new Set(sent).size, 600);
  assert.equal(createMandateBulletinSchedule(source).__endpoint.scheduleTrigger.retryConfig.retryCount, 5);
});
