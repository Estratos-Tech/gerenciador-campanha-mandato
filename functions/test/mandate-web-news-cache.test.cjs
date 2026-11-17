const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp } = require('firebase-admin/firestore');
const { cachedWebNewsQuery, webNewsCacheScope, WEB_NEWS_FRESH_MS, WEB_NEWS_LEASE_MS, WEB_NEWS_MAX_RESULT_BYTES } = require('../lib/mandate-web-news-cache');
const { webNewsQuery } = require('../lib/mandate-web-news');
const input = { tenantId: 'tenant-a', start: '2024-02-28', end: '2024-02-29', identity: { name: 'Parlamentar Exemplo', id: '999', source: 'camara' } };
const empty = { rows: [], count: 0, source: 'Google News RSS', period: { start: input.start, end: input.end }, query: 'consulta', feedUrl: 'https://news.google.com/rss/search', checkedAt: '2000-01-01T00:00:00.000Z', scope: 'Somente metadados' };
const row = { title: 'Título', publishedAt: '2024-02-29T12:00:00.000Z', url: 'https://news.google.com/rss/articles/ABC', publisher: 'Veículo' };
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }

// Atomic test store: stage writes until commit; serialize concurrent transactions.
// Documents (including SDK Timestamps) survive independent calls/dependency objects.
function store() {
  const docs = new Map();
  let queue = Promise.resolve(), transactions = 0, retryNext = false, failAt = -1;
  const collection = path => ({ doc: id => ({ path: `${path}/${id}`, collection: name => collection(`${path}/${id}/${name}`) }) });
  const db = { collection, runTransaction(callback) {
    const run = queue.then(async () => {
      transactions++;
      if (transactions === failAt) throw Error('Firestore indisponível');
      async function attempt(commit) {
        const writes = [];
        const tx = {
          get: async ref => ({ data: () => docs.get(ref.path) }),
          set: (ref, value, options) => writes.push(() => docs.set(ref.path, options?.merge ? { ...docs.get(ref.path), ...value } : value)),
          update: (ref, value) => writes.push(() => docs.set(ref.path, { ...docs.get(ref.path), ...value })),
        };
        const result = await callback(tx);
        if (commit) writes.forEach(write => write());
        return result;
      }
      if (retryNext) { retryNext = false; await attempt(false); }
      return attempt(true);
    });
    queue = run.catch(() => {});
    return run;
  } };
  return { db, docs, get transactions() { return transactions; }, retry() { retryNext = true; }, failTransaction(index) { failAt = index; } };
}
function fixture(query = async () => empty) {
  const memory = store();
  let time = Date.parse('2026-11-17T12:00:00Z'), calls = 0;
  const dependencies = { db: memory.db, now: () => time, query: async value => { calls++; return query(value); } };
  return { ...memory, memory, dependencies, run: (value = input) => cachedWebNewsQuery(value, dependencies),
    advance: ms => { time += ms; }, get now() { return time; }, get calls() { return calls; }, document: () => [...memory.docs.values()][0] };
}

test('sucesso vazio persistido, timestamps no sucesso e cache hit sem fetch inclusive nova instância', async () => {
  const gate = deferred(), entered = deferred();
  const f = fixture(async () => { entered.resolve(); return gate.promise; });
  const first = f.run(); await entered.promise;
  f.advance(18_000); gate.resolve(empty);
  const result = await first;
  assert.equal(result.count, 0);
  assert.equal(result.fromCache, false);
  assert.equal(result.stale, false);
  assert.equal(Date.parse(result.checkedAt), f.now);
  assert.equal(Date.parse(result.nextRefreshAt), f.now + WEB_NEWS_FRESH_MS);
  assert.ok(f.document().checkedAt instanceof Timestamp);
  assert.ok(f.document().nextRefreshAt instanceof Timestamp);
  const cached = await cachedWebNewsQuery(input, { db: f.db, now: () => f.now, query: async () => assert.fail('não deve buscar') });
  assert.deepEqual(cached, { ...result, fromCache: true });
  f.advance(WEB_NEWS_FRESH_MS - 1);
  assert.equal((await f.run()).fromCache, true);
  assert.equal(f.calls, 1);
  f.advance(1);
  assert.equal((await f.run()).fromCache, false);
  assert.equal(f.calls, 2);
});

test('cache separa tenant, nome, id, fonte e ambas as datas; normaliza nome; ignora force/filtros', async () => {
  const f = fixture();
  await f.run();
  await f.run({ ...input, force: true, sourceFilter: 'stf', locality: 'ignorada', identityFromBrowser: { name: 'Outro' } });
  await f.run({ ...input, identity: { ...input.identity, name: '  PARLAMENTAR   Exemplo  ' } });
  assert.equal(f.calls, 1);
  const variations = [
    { ...input, tenantId: 'tenant-b' },
    ...[{ name: 'Outro Nome' }, { id: '1000' }, { source: 'senado' }].map(identity => ({ ...input, identity: { ...input.identity, ...identity } })),
    { ...input, start: '2024-02-27' }, { ...input, end: '2024-03-01' },
  ];
  for (const value of variations) await f.run(value);
  assert.equal(f.calls, 7);
  assert.equal(f.docs.size, 7);
  const scope = webNewsCacheScope(input);
  assert.match(scope.key, /^[a-f0-9]{64}$/);
  assert.equal(scope.version, 1);
  assert.deepEqual(scope.identity, { name: 'parlamentar exemplo', id: '999', source: 'camara' });
  for (const [path, doc] of f.docs) assert.ok(path.startsWith(`mandateWebNewsCache/${doc.tenantId}/queries/`));
});

test('valida datas e identidade antes de acessar documento ou fetch', async () => {
  const f = fixture();
  for (const value of [
    { ...input, start: '2023-02-29' }, { ...input, end: ['2024-02-29'] },
    { ...input, end: '2024-02-30' }, { ...input, start: '2024-03-01' },
    { ...input, start: '2024-01-01' }, { ...input, start: '9999-12-31', end: '9999-12-31' },
  ]) await assert.rejects(f.run(value), { code: 'invalid-argument' });
  for (const identity of [{ ...input.identity, id: '' }, { ...input.identity, source: 'unknown' }, { ...input.identity, name: '" OR injected' }])
    await assert.rejects(f.run({ ...input, identity }), { code: 'failed-precondition' });
  await assert.rejects(f.run({ ...input, tenantId: '../invalid' }), { code: 'permission-denied' });
  assert.equal(f.memory.transactions, 0);
  assert.equal(f.calls, 0);
});

test('mesma pesquisa simultânea retorna erro retryable, sem duplicar fetch; retry transacional não busca', async () => {
  const gate = deferred(), entered = deferred();
  const f = fixture(async () => { entered.resolve(); return gate.promise; });
  f.memory.retry();
  const first = f.run(); await entered.promise;
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => f.run()));
  for (const outcome of results) {
    assert.equal(outcome.status, 'rejected');
    assert.equal(outcome.reason.code, 'aborted');
    assert.equal(outcome.reason.details.reason, 'web-news-in-progress');
    assert.equal(outcome.reason.details.retryable, true);
    assert.equal(Date.parse(outcome.reason.details.retryAt), f.now + WEB_NEWS_LEASE_MS);
  }
  assert.equal(f.calls, 1);
  gate.resolve(empty); await first;
  assert.equal((await f.run()).fromCache, true);
});

test('lease expirado permite takeover e fencing impede proprietário antigo de sobrescrever sucesso novo', async () => {
  const gates = [deferred(), deferred()], entered = [deferred(), deferred()];
  let count = 0;
  const f = fixture(async () => { const i = count++; entered[i].resolve(); return gates[i].promise; });
  const old = f.run(); await entered[0].promise;
  const owner = f.document().owner;
  f.advance(WEB_NEWS_LEASE_MS);
  const newer = f.run(); await entered[1].promise;
  assert.notEqual(f.document().owner, owner);
  gates[1].resolve({ ...empty, rows: [row], count: 1 });
  const result = await newer;
  const saved = f.document();
  gates[0].resolve(empty);
  await assert.rejects(old, { code: 'aborted' });
  assert.deepEqual(f.document(), saved);
  assert.deepEqual(await f.run(), { ...result, fromCache: true });
});

test('falha de proprietário antigo não libera lease de novo proprietário; expirado sem takeover não publica', async () => {
  const gates = [deferred(), deferred()], entered = [deferred(), deferred()];
  let count = 0;
  const f = fixture(async () => { const i = count++; entered[i].resolve(); return gates[i].promise; });
  const old = f.run(); await entered[0].promise;
  f.advance(WEB_NEWS_LEASE_MS);
  const newer = f.run(); await entered[1].promise;
  const owner = f.document().owner;
  gates[0].reject(Error('falha antiga'));
  await assert.rejects(old, /falha antiga/);
  assert.equal(f.document().owner, owner);
  await assert.rejects(f.run(), { code: 'aborted' });
  f.advance(WEB_NEWS_LEASE_MS);
  gates[1].resolve(empty);
  await assert.rejects(newer, { code: 'aborted' });
  assert.equal(f.document().result, undefined);
  assert.equal(f.document().owner, null);
});

test('falha libera lease sem criar vazio/cooldown e preserva último sucesso sem prolongar frescor', async () => {
  let fail = true;
  const f = fixture(async () => { if (fail) throw Error('Fonte indisponível'); return { ...empty, rows: [row], count: 1 }; });
  await assert.rejects(f.run(), /Fonte indisponível/);
  assert.equal(f.document().result, undefined);
  assert.equal(f.document().nextRefreshAt, undefined);
  assert.equal(f.document().owner, null);
  fail = false;
  await f.run();
  const saved = f.document();
  f.advance(WEB_NEWS_FRESH_MS);
  fail = true;
  await assert.rejects(f.run(), /Fonte indisponível/);
  assert.deepEqual(f.document().result, saved.result);
  assert.equal(f.document().nextRefreshAt.toMillis(), saved.nextRefreshAt.toMillis());
  assert.equal(f.document().checkedAt.toMillis(), saved.checkedAt.toMillis());
  fail = false;
  assert.equal((await f.run()).fromCache, false);
  assert.equal(f.calls, 4);
});

test('limite em bytes UTF-8 rejeita metadados grandes sem truncar ou impor cooldown; 100 itens comuns cabem', async () => {
  let large = true;
  const f = fixture(async () => ({ ...empty, count: 100, rows: Array.from({ length: 100 }, () => ({ ...row, title: large ? '界'.repeat(2000) : row.title, publisher: large ? '界'.repeat(2000) : row.publisher })) }));
  assert.ok(WEB_NEWS_MAX_RESULT_BYTES < 1_000_000);
  await assert.rejects(f.run(), { code: 'resource-exhausted' });
  assert.equal(f.document().result, undefined);
  assert.equal(f.document().owner, null);
  large = false;
  assert.equal((await f.run()).rows.length, 100);
  assert.equal((await f.run()).fromCache, true);
});

test('falhas de aquisição/publicação não retornam sucesso e liberação indisponível recupera pelo lease', async () => {
  const acquire = fixture();
  acquire.memory.failTransaction(1);
  await assert.rejects(acquire.run(), /Firestore indisponível/);
  assert.equal(acquire.calls, 0);
  assert.equal(acquire.docs.size, 0);

  const publish = fixture();
  publish.memory.failTransaction(2);
  await assert.rejects(publish.run(), /Firestore indisponível/);
  assert.equal(publish.document().result, undefined);
  assert.equal(publish.document().nextRefreshAt, undefined);
  assert.equal(publish.document().owner, null);
  assert.equal((await publish.run()).fromCache, false);

  let fail = true;
  const release = fixture(async () => { if (fail) throw Error('Erro da fonte'); return empty; });
  release.memory.failTransaction(2);
  await assert.rejects(release.run(), /Erro da fonte/);
  assert.ok(release.document().owner);
  assert.equal(release.document().result, undefined);
  fail = false;
  await assert.rejects(release.run(), { code: 'aborted' });
  release.advance(WEB_NEWS_LEASE_MS);
  assert.equal((await release.run()).fromCache, false);
});

test('conector real + cache: RSS vazio faz um fetch e erro HTTP não é cacheado', async () => {
  const original = global.fetch;
  let calls = 0, fail = true;
  global.fetch = async () => {
    calls++;
    return fail ? new Response('', { status: 503 }) : new Response('<rss version="2.0"><channel><title>News</title></channel></rss>', { headers: { 'content-type': 'application/rss+xml' } });
  };
  try {
    const f = fixture(webNewsQuery);
    await assert.rejects(f.run(), { code: 'unavailable' });
    fail = false;
    assert.equal((await f.run()).count, 0);
    assert.equal((await f.run()).fromCache, true);
    assert.equal(calls, 2);
  } finally { global.fetch = original; }
});
