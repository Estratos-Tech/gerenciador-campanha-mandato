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

function renderModule(relativePath, states = {}, runtime) {
  const ts = require('typescript');
  const code = ts.transpileModule(fs.readFileSync(require.resolve(relativePath), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  const jsx = (type, props) => ({ type, props });
  vm.runInNewContext(code, { exports, URL, require: id => {
    if (runtime && id === 'react') return runtime;
    if (runtime && id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react') return { useState: value => [states[value] ?? value, () => {}], useRef: value => ({ current: value }), useEffect: () => {} };
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    return {};
  } });
  return exports;
}
function webUi(publicQuery) {
  const slots = [];
  let cursor = 0, pending = [], cleanup;
  const runtime = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => { slots[index] = value; }];
    },
    useRef(initial) {
      const index = cursor++;
      return slots[index] ??= { current: initial };
    },
    useEffect(effect, deps) {
      const index = cursor++;
      if (!slots[index] || deps.some((dep, i) => dep !== slots[index][i])) {
        pending.push(() => { cleanup?.(); cleanup = effect(); });
        slots[index] = deps;
      }
    },
  };
  const { MandateWebNews } = renderModule('../../app/mandate-web-news.tsx', {}, runtime);
  const props = { name: 'Parlamentar Exemplo', tenantId: 'tenant-a', publicQuery };
  function render(changes = {}) {
    Object.assign(props, changes);
    cursor = 0;
    const tree = MandateWebNews(props);
    if (pending.length) {
      const effects = pending; pending = [];
      effects.forEach(effect => effect());
      return render();
    }
    return tree;
  }
  return {
    render,
    html: () => require('react-dom/server').renderToStaticMarkup(render()),
    submit: () => find(render(), n => n.type === 'form').props.onSubmit({ preventDefault() {} }),
    unmount: () => cleanup?.(),
  };
}
const newsRow = { title: 'Título de exemplo', publishedAt: '2024-02-29T00:00:00.000Z', url: 'https://news.google.com/rss/articles/ABC_123?oc=5', publisher: 'Veículo oculto', summary: 'Resumo oculto', body: 'Corpo oculto' };
const newsResult = rows => ({ data: { rows, count: rows.length, checkedAt: '2024-03-01T12:00:00.000Z', nextRefreshAt: '2024-03-01T12:30:00.000Z', fromCache: false, stale: false } });
const settle = () => new Promise(resolve => setImmediate(resolve));

function find(node, predicate) {
  if (!node || typeof node !== 'object') return;
  if (predicate(node)) return node;
  for (const child of [node.props?.children].flat(Infinity)) { const found = find(child, predicate); if (found) return found; }
}

test('UI lista somente título escapado, data UTC pt-BR e link obrigatório seguro', async () => {
  const title = '<img src=x onerror="alert(1)"> & notícia';
  const ui = webUi(async () => newsResult([{ ...newsRow, title }, { ...newsRow, publishedAt: '2024-03-01' }]));
  ui.submit(); await settle();
  const html = ui.html();
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt; &amp; notícia/);
  assert.ok(!html.includes('<img'));
  assert.match(html, /29\/02\/2024/);
  assert.match(html, /01\/03\/2024/);
  assert.equal((html.match(/<li /g) || []).length, 2);
  assert.equal((html.match(/target="_blank" rel="noopener noreferrer"/g) || []).length, 2);
  assert.match(html, /href="https:\/\/news.google.com\/rss\/articles\/ABC_123\?oc=5"/);
  for (const hidden of ['Veículo oculto', 'Resumo oculto', 'Corpo oculto', 'próxima etapa']) assert.ok(!html.includes(hidden));
});

test('UI descarta campos ausentes, datas inválidas e URLs inesperadas sem esconder linhas válidas', async () => {
  const invalid = [null, {}, { ...newsRow, title: ' ' }, { ...newsRow, title: 42 },
    ...['', 'inválida', '2023-02-29', '2024-02-30', '2024-13-01'].map(publishedAt => ({ ...newsRow, publishedAt })),
    ...['', 'javascript:alert(1)', 'http://news.google.com/rss/articles/ABC', 'https://evil.example/ABC',
      'https://user:pass@news.google.com/rss/articles/ABC', 'https://news.google.com:444/rss/articles/ABC', '/relative'].map(url => ({ ...newsRow, url })),
    { ...newsRow, url: undefined }, { ...newsRow, publishedAt: undefined }];
  const ui = webUi(async () => newsResult([...invalid, newsRow]));
  ui.submit(); await settle();
  assert.equal((ui.html().match(/<li /g) || []).length, 1);
  assert.match(ui.html(), /1 notícias exibidas/);
  const invalidOnly = webUi(async () => newsResult(invalid));
  invalidOnly.submit(); await settle();
  assert.match(invalidOnly.html(), /nenhum item com título, data e link válidos/);
  assert.equal(find(invalidOnly.render(), n => n.type === 'a'), undefined);
});

test('UI preserva loading, erro e vazio sem afirmar ausência factual', async () => {
  let resolve;
  const ui = webUi(() => new Promise(done => { resolve = done; }));
  ui.submit();
  assert.match(ui.html(), /Consultando Google News RSS/);
  assert.equal(find(ui.render(), n => n.type === 'button').props.disabled, true);
  resolve(newsResult([])); await settle();
  assert.match(ui.html(), /nenhum item retornado pelo RSS/);
  assert.match(ui.html(), /Isso não comprova ausência de notícias/);
  assert.equal(find(ui.render(), n => n.type === 'a'), undefined);
  const failed = webUi(async () => { throw Error('Fonte indisponível'); });
  failed.submit(); await settle();
  assert.match(failed.html(), /role="alert"/);
  assert.ok(!failed.html().includes('Consulta concluída'));
});

test('UI limpa resultados ao trocar tenant e ignora respostas tardias de tenant ou modo desmontado', async () => {
  const resolvers = [];
  const ui = webUi(() => new Promise(resolve => resolvers.push(resolve)));
  ui.submit();
  ui.render({ tenantId: 'tenant-b' });
  resolvers[0](newsResult([newsRow])); await settle();
  assert.equal(find(ui.render(), n => n.type === 'a'), undefined);
  ui.submit(); resolvers[1](newsResult([newsRow])); await settle();
  assert.ok(find(ui.render(), n => n.type === 'a'));
  ui.render({ tenantId: 'tenant-c' });
  assert.equal(find(ui.render(), n => n.type === 'a'), undefined);
  ui.submit(); ui.unmount();
  resolvers[2](newsResult([newsRow])); await settle();
  assert.equal(find(ui.render(), n => n.type === 'a'), undefined);
});

test('UI mostra cache/prazos, preserva resultado no erro e trocar datas libera outra pesquisa', async () => {
  const calls = [];
  let fail = false;
  const ui = webUi(async input => {
    calls.push(input);
    if (fail) throw Error('Consulta em andamento; tente novamente.');
    return { data: { ...newsResult([newsRow]).data, fromCache: true } };
  });
  assert.match(ui.html(), /carregar cache/);
  ui.submit(); await settle();
  assert.match(ui.html(), /Atualizado em/);
  assert.match(ui.html(), /Próxima consulta externa disponível/);
  assert.match(ui.html(), /2024-03-01T12:30:00.000Z/);
  assert.match(ui.html(), /Resultado carregado do cache do cliente/);
  assert.equal(find(ui.render(), n => n.type === 'button').props.disabled, false);
  fail = true;
  ui.submit(); await settle();
  assert.match(ui.html(), /role="alert"/);
  assert.match(ui.html(), /possivelmente desatualizado/);
  assert.ok(find(ui.render(), n => n.type === 'a'));
  const date = find(ui.render(), n => n.type === 'input' && n.props['aria-label'].includes('inicial'));
  date.props.onChange({ target: { value: '2024-02-28' } });
  assert.equal(find(ui.render(), n => n.type === 'a'), undefined);
  assert.ok(!ui.html().includes('Próxima consulta externa disponível'));
  assert.equal(find(ui.render(), n => n.type === 'button').props.disabled, false);
  fail = false;
  ui.submit(); await settle();
  assert.equal(calls.at(-1).start, '2024-02-28');
  const reloaded = webUi(async () => ({ data: { ...newsResult([newsRow]).data, fromCache: true } }));
  reloaded.submit(); await settle();
  assert.match(reloaded.html(), /Resultado carregado do cache do cliente/);
});

test('UI web envia apenas action, tenant e datas; modo separado não altera Todas as fontes', async () => {
  const calls = [];
  const { MandateWebNews } = renderModule('../../app/mandate-web-news.tsx');
  const tree = MandateWebNews({ name: 'Nome visual', tenantId: 'tenant-a', publicQuery: async data => { calls.push(data); return { data: { count: 1, checkedAt: new Date().toISOString() } }; } });
  find(tree, n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0]).sort(), ['action', 'end', 'start', 'tenantId']);
  assert.equal(calls[0].action, 'webNews');
  assert.equal(find(tree, n => n.type === 'a'), undefined);
  const { MandateCommunication } = renderModule('../../app/mandate-content.tsx');
  const official = MandateCommunication({ name: 'Nome visual' });
  assert.ok(find(official, n => n.type === 'button' && n.props.children === 'Notícias na web'));
  const select = find(official, n => n.type === 'select' && n.props['aria-label'] === 'Fonte da comunicação');
  assert.deepEqual(Array.from(select.props.children, n => n.props.children), ['Todas as fontes', 'Câmara', 'Senado', 'STF']);
  const web = renderModule('../../app/mandate-content.tsx', { official: 'web' }).MandateCommunication({ name: 'Nome visual' });
  assert.equal(find(web, n => n.type === 'select'), undefined);
});
