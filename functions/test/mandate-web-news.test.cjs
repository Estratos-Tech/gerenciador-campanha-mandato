const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { webNewsQuery, parseWebNewsRss } = require('../lib/mandate-web-news');
const input = { start: '2024-02-28', end: '2024-02-29', identity: { name: 'Parlamentar Exemplo' } };
const item = `<item><title><![CDATA[<b>Notícia &amp; teste</b><script>oculto</script>]]></title><link>https://news.google.com/rss/articles/ABC_123?oc=5</link><pubDate>Thu, 29 Feb 2024 12:00:00 GMT</pubDate><source url="https://publisher.example">Veículo Exemplo</source><description><![CDATA[<a href="https://publisher.example/artigo">Conteúdo não utilizado</a>]]></description></item>`;
const rss = (items = '') => `<?xml version="1.0"?><rss version="2.0"><channel><title>Google News</title>${items}</channel></rss>`;
const response = xml => new Response(xml, { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } });

async function mockedFetch(mock, run) {
  const original = global.fetch;
  global.fetch = mock;
  try { await run(); } finally { global.fetch = original; }
}

test('consulta somente endpoint fixo, frase do cadastro, datas inclusivas e metadados, sem cache', async () => {
  const calls = [];
  await mockedFetch(async (url, options) => { calls.push({ url, options }); return response(rss(item)); }, async () => {
    const result = await webNewsQuery({ ...input, name: 'Nome injetado', url: 'http://127.0.0.1', locality: 'Outra cidade' });
    assert.equal(result.count, 1);
    assert.deepEqual(result.rows[0], { title: 'Notícia & teste', publishedAt: '2024-02-29T12:00:00.000Z', url: 'https://news.google.com/rss/articles/ABC_123?oc=5', publisher: 'Veículo Exemplo' });
    assert.ok(!JSON.stringify(result).includes('Conteúdo não utilizado'));
    await webNewsQuery(input);
  });
  assert.equal(calls.length, 2, 'uma chamada por consulta, sem artigos, outras fontes ou cache');
  for (const { url, options } of calls) {
    const parsed = new URL(url);
    assert.equal(parsed.origin + parsed.pathname, 'https://news.google.com/rss/search');
    assert.deepEqual(Object.fromEntries(parsed.searchParams), { hl: 'pt-BR', gl: 'BR', ceid: 'BR:pt-419', q: '"Parlamentar Exemplo" after:2024-02-28 before:2024-03-01' });
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
  }
});

test('datas reais, ordem, máximo de 32 dias e identidade validada antes do fetch', async () => {
  await mockedFetch(() => { throw Error('Não deve buscar'); }, async () => {
    for (const data of [
      { start: '2023-02-29' }, { end: '2024-02-30' }, { start: '2024-03-01' },
      { start: '2024-01-01' }, { start: ['2024-02-28'] }, { end: '9999-12-31', start: '9999-12-31' },
    ]) await assert.rejects(webNewsQuery({ ...input, ...data }), { code: 'invalid-argument' });
    for (const identity of [{}, { name: '" OR injected' }, { name: ' ' }])
      await assert.rejects(webNewsQuery({ ...input, identity }), { code: 'failed-precondition' });
  });
  await mockedFetch(async () => response(rss()), async () => {
    assert.equal((await webNewsQuery({ ...input, start: '2024-01-29', end: '2024-02-29' })).count, 0);
    assert.equal((await webNewsQuery({ ...input, start: input.end })).count, 0);
  });
});

test('RSS vazio é sucesso; HTTP, rede/timeout e formato não são vazio', async () => {
  await mockedFetch(async () => response(rss()), async () => assert.equal((await webNewsQuery(input)).count, 0));
  for (const mock of [async () => new Response('Falha', { status: 503 }), async () => { throw new DOMException('timeout', 'TimeoutError'); }, async () => { throw TypeError('redirect'); }])
    await mockedFetch(mock, async () => assert.rejects(webNewsQuery(input), { code: 'unavailable' }));
  for (const mock of [async () => new Response('<html/>', { headers: { 'content-type': 'text/html' } }), async () => response('<rss>')])
    await mockedFetch(mock, async () => assert.rejects(webNewsQuery(input), { code: 'data-loss' }));
  await mockedFetch(async () => response('x'.repeat(2_000_001)), async () => assert.rejects(webNewsQuery(input), { code: 'resource-exhausted' }));
});

test('XML, estrutura RSS, links HTTPS esperados e campos obrigatórios', () => {
  assert.deepEqual(parseWebNewsRss(rss()), []);
  for (const xml of [
    '<html><title>Não RSS</title></html>', '<rss version="2.0"><channel/></rss>', '<rss>',
    '<!DOCTYPE rss [<!ENTITY test "x">]>' + rss(),
    rss(item.replace('Thu, 29 Feb 2024 12:00:00 GMT', 'inválida')),
    rss(item.replace('<source url="https://publisher.example">Veículo Exemplo</source>', '')),
    ...['http://news.google.com/rss/articles/ABC', 'https://evil.example/rss/articles/ABC', 'https://news.google.com.evil.example/rss/articles/ABC', 'https://user:pass@news.google.com/rss/articles/ABC', 'https://news.google.com/search?q=ABC', 'javascript:alert(1)'].map(url => rss(item.replace('https://news.google.com/rss/articles/ABC_123?oc=5', url))),
  ]) assert.throws(() => parseWebNewsRss(xml), { code: 'data-loss' });
  assert.throws(() => parseWebNewsRss(rss(item.repeat(101))), { code: 'resource-exhausted' });
});

test('filtra itens fora do período sem visitar links', async () => {
  await mockedFetch(async () => response(rss(item + item.replace('29 Feb', '27 Feb'))), async () => assert.equal((await webNewsQuery(input)).count, 1));
});

function handlerFixture(profile, tenant) {
  const path = require.resolve('../lib/mandate-public');
  const localRequire = createRequire(path), exports = {}, reads = [], queries = [];
  vm.runInNewContext(fs.readFileSync(path, 'utf8'), { exports, require: id => {
    if (id === 'firebase-functions/v2/https') return { ...localRequire(id), onCall: (_options, handler) => handler };
    if (id === 'firebase-admin/firestore') return { getFirestore: () => ({ collection: collection => ({ doc: doc => ({ get: async () => {
      reads.push([collection, doc]);
      const data = collection === 'users' ? profile : tenant;
      return { exists: !!data, data: () => data };
    } }) }) }) };
    if (id === './mandate-web-news-cache') return { cachedWebNewsQuery: async data => { queries.push(data); return { count: 0 }; } };
    return localRequire(id);
  } });
  return { handler: exports.mandatePublicData, reads, queries };
}
const profile = { active: true, role: 'admin', tenantId: 'tenant-a' };
const tenant = { status: 'active', systemMode: 'mandate', parliamentarian: { name: 'Parlamentar Cadastrado', id: '999', source: 'camara' } };
const request = { auth: { uid: 'test-user' }, data: { action: 'webNews', ...input, name: 'Nome não autorizado', identity: { name: 'Identidade falsa' }, force: true, sourceFilter: 'senado', locality: 'Local ignorado' } };

test('handler resolve identidade exclusivamente no tenant autorizado', async () => {
  const fixture = handlerFixture(profile, tenant);
  await fixture.handler(request);
  assert.deepEqual(fixture.reads, [['users', 'test-user'], ['tenants', 'tenant-a']]);
  assert.equal(fixture.queries.length, 1);
  assert.equal(fixture.queries[0].identity, tenant.parliamentarian);
  assert.equal(fixture.queries[0].name, undefined);
  assert.equal(fixture.queries[0].tenantId, 'tenant-a');
  assert.deepEqual(Object.keys(fixture.queries[0]).sort(), ['end', 'identity', 'start', 'tenantId']);
});

test('handler nega anônimo, perfil ausente/inativo, outro tenant, papel e escopo incorretos', async () => {
  const anonymous = handlerFixture(profile, tenant);
  await assert.rejects(anonymous.handler({ data: request.data }), { code: 'unauthenticated' });
  assert.equal(anonymous.reads.length, 0);
  for (const [p, data] of [
    [undefined, request.data], [{ ...profile, active: false }, request.data],
    [profile, { ...request.data, tenantId: 'tenant-b' }], [profile, { ...request.data, tenantId: '../invalid' }],
    [{ ...profile, role: 'leader' }, request.data], [{ ...profile, accessScope: 'territory_agenda' }, request.data],
    [{ ...profile, tenantId: undefined }, request.data],
  ]) {
    const fixture = handlerFixture(p, tenant);
    await assert.rejects(fixture.handler({ ...request, data }), { code: 'permission-denied' });
    assert.equal(fixture.queries.length, 0);
    assert.ok(fixture.reads.every(([collection]) => collection === 'users'));
  }
});

test('handler exige tenant ativo, mandato e cadastro; platform admin explícito pode selecionar tenant', async () => {
  for (const t of [undefined, { ...tenant, status: 'paused' }, { ...tenant, systemMode: 'campaign' }, { ...tenant, parliamentarian: {} }]) {
    const fixture = handlerFixture(profile, t);
    await assert.rejects(fixture.handler(request), { code: 'failed-precondition' });
    assert.equal(fixture.queries.length, 0);
  }
  const fixture = handlerFixture({ ...profile, platformRole: 'platform_admin' }, tenant);
  await fixture.handler({ ...request, data: { ...request.data, tenantId: 'tenant-b' } });
  assert.deepEqual(fixture.reads[1], ['tenants', 'tenant-b']);
  assert.equal(fixture.queries[0].identity, tenant.parliamentarian);
});
