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
    if (id === './mandate-web-news-cache') return { cachedWebNewsQuery: async () => { throw Error('Cache persistente proibido na consulta sob demanda.'); } };
    if (id === './mandate-web-news') return { webNewsQuery: async data => { queries.push(data); return { count: 0 }; } };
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
  assert.equal(fixture.queries[0].tenantId, undefined);
  assert.deepEqual(Object.keys(fixture.queries[0]).sort(), ['end', 'identity', 'start']);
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

function renderModule(relativePath, states = {}, runtime, globals = {}) {
  const ts = require('typescript');
  const code = ts.transpileModule(fs.readFileSync(require.resolve(relativePath), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  const jsx = (type, props) => ({ type, props });
  vm.runInNewContext(code, { exports, URL, ...globals, require: id => {
    if (id === 'lucide-react') return require('lucide-react');
    if (runtime && id === 'react') return runtime;
    if (runtime && id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react') return { useState: value => [states[value] ?? value, () => {}], useRef: value => ({ current: value }), useEffect: () => {} };
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    return {};
  } });
  return exports;
}
function webUi(publicQuery, globals = {}) {
  const slots = [];
  let cursor = 0, pending = [], cleanup, stateWrites = 0;
  const runtime = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => { stateWrites++; slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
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
  const { MandateWebNews } = renderModule('../../app/mandate-web-news.tsx', {}, runtime, globals);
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
    get stateWrites() { return stateWrites; },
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

test('UI web segue cabeçalho e painel oficiais, sem filtros extras e com datas brancas', async () => {
  const ui = webUi(async () => newsResult([newsRow]));
  const tree = ui.render();
  const [header, panel] = tree.props.children;
  assert.equal(header.type, 'header');
  assert.equal(find(header, n => n.type === 'h1').props.children, 'Notícias na web');
  assert.equal(find(header, n => n.type === 'h1').props.className, 'mt-2');
  assert.equal(find(header, n => n.props?.className === 'eyebrow').props.children, 'Voz do mandato');
  assert.equal(find(header, n => n.type === 'strong').props.children, 'Parlamentar Exemplo');
  assert.equal(find(header, n => n.props?.className === 'mt-3').type, 'p');
  assert.equal(panel.type, 'article');
  assert.equal(panel.props.className, 'rounded-2xl border bg-card p-6 space-y-4');
  assert.equal(find(panel, n => n.type === 'h1' || n.type === 'h2'), undefined);
  assert.equal(find(tree, n => n.type === 'select'), undefined);
  const form = find(panel, n => n.type === 'form');
  assert.equal(form.props.className, 'flex flex-wrap items-end gap-3');
  for (const label of ['inicial', 'final']) {
    const date = find(form, n => n.type === 'input' && n.props['aria-label'].endsWith(label));
    for (const token of ['bg-white', 'text-black', 'rounded-xl', 'px-4', 'py-3', 'focus-visible:outline-2'])
      assert.ok(date.props.className.split(' ').includes(token));
  }
  const button = find(form, n => n.type === 'button');
  for (const token of ['rounded-full', 'bg-primary', 'text-primary-foreground', 'focus-visible:outline-2'])
    assert.ok(button.props.className.split(' ').includes(token));
  assert.match(ui.html(), /32 dias/);
  assert.match(ui.html(), /30 minutos/);
  ui.submit(); await settle();
  const loaded = ui.render();
  const loadedPanel = loaded.props.children[1];
  assert.equal(find(loadedPanel, n => n.props?.role === 'status' || n.type === 'ul'), undefined);
  assert.ok(find(loaded, n => n.props?.role === 'status'));
  assert.ok(find(loaded, n => n.type === 'ul'));
});

test('UI mantém picker no topo e branco somente no modo selecionado em ambas as abas', () => {
  for (const mode of ['official', 'web']) {
    const { MandateCommunication } = renderModule('../../app/mandate-content.tsx', { official: mode });
    const tree = MandateCommunication({ name: 'Parlamentar Exemplo' });
    const nav = tree.props.children[0];
    assert.equal(nav.type, 'nav');
    assert.equal(nav.props['aria-label'], 'Modo de comunicação');
    for (const [index, button] of nav.props.children.entries()) {
      const selected = index === (mode === 'official' ? 0 : 1);
      const classes = button.props.className.split(' ');
      assert.equal(button.props['aria-pressed'], selected);
      assert.equal(classes.includes('bg-white'), selected);
      assert.equal(classes.includes('text-black'), selected);
      assert.equal(classes.includes('bg-transparent'), !selected);
      assert.equal(classes.includes('text-foreground'), !selected);
      for (const token of ['border', 'rounded-full', 'focus-visible:outline-2', 'focus-visible:outline-offset-2'])
        assert.ok(classes.includes(token));
    }
    if (mode === 'official') {
      const [, header, panel] = tree.props.children;
      assert.equal(header.type, 'header');
      assert.equal(find(header, n => n.type === 'h1').props.children, 'Comunicação');
      assert.equal(panel.props.className, 'rounded-2xl border bg-card p-6 space-y-4');
      for (const label of ['inicial', 'final']) {
        const date = find(panel, n => n.type === 'input' && n.props['aria-label'].endsWith(label));
        assert.ok(date.props.className.split(' ').includes('bg-white'));
        assert.ok(date.props.className.split(' ').includes('text-black'));
      }
    } else {
      assert.equal(find(tree, n => n.type === 'h1' || n.type === 'h2'), undefined, 'o cabeçalho web pertence somente ao componente filho');
      assert.equal(find(tree, n => n.type === 'select'), undefined);
    }
  }
});

test('UI clicar no modo oficial já ativo não altera estado nem dispara busca', () => {
  const runtime = {
    useState: initial => [initial, () => assert.fail('não deve alterar estado')],
    useRef: initial => ({ current: initial }),
    useEffect() {},
  };
  const { MandateCommunication } = renderModule('../../app/mandate-content.tsx', {}, runtime);
  const props = { name: 'Parlamentar Exemplo', publicQuery: () => assert.fail('não deve buscar') };
  const tree = MandateCommunication(props);
  const render = require('react-dom/server').renderToStaticMarkup;
  const before = render(tree);
  find(tree, n => n.type === 'button' && n.props['aria-pressed'] === true).props.onClick();
  assert.equal(render(MandateCommunication(props)), before);
});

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

test('UI título é link seguro com ícone após texto; cópia separada aguarda clipboard sem navegar', async () => {
  const { ExternalLink, Copy, Check } = require('lucide-react');
  const calls = [];
  let resolve, queries = 0;
  const clipboard = { writeText(url) {
    assert.equal(this, clipboard);
    calls.push(url);
    return new Promise(done => { resolve = done; });
  } };
  const ui = webUi(async () => { queries++; return newsResult([newsRow, { ...newsRow, title: 'Outra notícia', url: newsRow.url + '&other=1' }]); }, {
    navigator: { clipboard },
    fetch: () => assert.fail('copiar não deve buscar nem resolver URL'),
    window: { open: () => assert.fail('copiar não deve navegar') },
  });
  ui.submit(); await settle();
  const row = find(ui.render(), n => n.type === 'li');
  const heading = find(row, n => n.type === 'h3');
  const link = find(heading, n => n.type === 'a');
  assert.equal(link.props.href, newsRow.url);
  assert.equal(link.props.target, '_blank');
  assert.equal(link.props.rel, 'noopener noreferrer');
  assert.equal(link.props.children[0], newsRow.title);
  assert.equal(link.props.children[1].type, ExternalLink);
  assert.equal(link.props.children[1].props['aria-hidden'], 'true');
  const button = find(row, n => n.type === 'button');
  assert.equal(find(link, n => n.type === 'button'), undefined);
  assert.equal(find(button, n => n.type === 'a'), undefined);
  assert.equal(button.props.type, 'button');
  assert.equal(button.props.href, undefined);
  assert.equal(button.props['aria-label'], `Copiar link para compartilhar: ${newsRow.title}`);
  assert.equal(button.props.title, button.props['aria-label']);
  for (const control of [link, button]) assert.match(control.props.className, /focus-visible:outline-2/);
  assert.equal(button.props.children.type, Copy);
  assert.equal(button.props.children.props['aria-hidden'], 'true');
  assert.ok(!ui.html().includes('Abrir matéria'));
  button.props.onClick();
  assert.deepEqual(calls, [newsRow.url]);
  assert.equal(queries, 1);
  assert.match(ui.html(), /Copiando link/);
  assert.ok(!ui.html().includes('Link copiado'));
  assert.equal(find(find(ui.render(), n => n.type === 'li'), n => n.type === 'button').props.disabled, true);
  resolve(); await settle();
  const copiedRow = find(ui.render(), n => n.type === 'li');
  assert.equal(find(copiedRow, n => n.props?.role === 'status').props.children, 'Link copiado para compartilhar.');
  const copiedButton = find(copiedRow, n => n.type === 'button');
  assert.equal(copiedButton.props.children.type, Check);
  assert.equal(copiedButton.props.disabled, false);
  assert.equal((ui.html().match(/Link copiado/g) || []).length, 1);
  assert.match(ui.html(), /<svg/);
});

test('UI explica rejeição e clipboard ausente sem confirmar sucesso', async () => {
  for (const globals of [
    {}, { navigator: {} }, { navigator: { clipboard: {} } },
    { navigator: { clipboard: { writeText: async () => { throw Error('denied'); } } } },
  ]) {
    const ui = webUi(async () => newsResult([newsRow]), globals);
    ui.submit(); await settle();
    find(find(ui.render(), n => n.type === 'li'), n => n.type === 'button').props.onClick();
    await settle();
    const status = find(find(ui.render(), n => n.type === 'li'), n => n.props?.role === 'status');
    assert.match(status.props.children, globals.navigator?.clipboard?.writeText ? /Não foi possível copiar.*permissão/ : /Cópia indisponível neste navegador/);
    assert.match(status.props.children, /link do título/);
    assert.ok(!ui.html().includes('Link copiado'));
  }
});

test('UI limpa feedback e ignora clipboard tardio após pesquisa, datas, tenant, parlamentar e desmontagem', async () => {
  for (const transition of ['search', 'start', 'end', 'tenant', 'name', 'unmount']) {
    for (const outcome of ['success', 'error', 'already-copied']) {
      let resolve, reject;
      const ui = webUi(async () => newsResult([newsRow]), { navigator: { clipboard: {
        writeText: () => new Promise((done, fail) => { resolve = done; reject = fail; }),
      } } });
      ui.submit(); await settle();
      find(find(ui.render(), n => n.type === 'li'), n => n.type === 'button').props.onClick();
      if (outcome === 'already-copied') { resolve(); await settle(); assert.match(ui.html(), /Link copiado/); }
      if (transition === 'search') ui.submit();
      else if (transition === 'tenant') ui.render({ tenantId: 'tenant-b' });
      else if (transition === 'name') ui.render({ name: 'Outro parlamentar' });
      else if (transition === 'unmount') ui.unmount();
      else find(ui.render(), n => n.type === 'input' && n.props['aria-label'].endsWith(transition === 'start' ? 'inicial' : 'final')).props.onChange({ target: { value: '2024-02-28' } });
      await settle();
      const writes = ui.stateWrites;
      if (outcome === 'error') reject(Error('denied')); else resolve();
      await settle();
      assert.equal(ui.stateWrites, writes, `${transition}/${outcome}: resposta antiga não altera estado`);
      if (transition !== 'unmount') {
        assert.ok(!ui.html().includes('Link copiado'));
        ui.submit(); await settle();
        assert.equal(find(find(ui.render(), n => n.type === 'li'), n => n.props?.role === 'status').props.children, '');
      }
    }
  }
});

test('UI nova tentativa de cópia substitui sucesso e ignora tentativa anterior concorrente', async () => {
  const pending = [];
  const ui = webUi(async () => newsResult([newsRow]), { navigator: { clipboard: {
    writeText: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  } } });
  ui.submit(); await settle();
  const button = () => find(find(ui.render(), n => n.type === 'li'), n => n.type === 'button');
  button().props.onClick(); pending[0].resolve(); await settle();
  assert.match(ui.html(), /Link copiado/);
  const click = button().props.onClick;
  click();
  assert.ok(!ui.html().includes('Link copiado'));
  click();
  pending[2].reject(Error('denied')); await settle();
  pending[1].resolve(); await settle();
  assert.match(ui.html(), /Não foi possível copiar/);
  assert.ok(!ui.html().includes('Link copiado'));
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
  assert.ok(find(official, n => n.type === 'button' && n.props.children === 'Notícias por tema'));
  assert.equal(find(official, n => n.type === 'button' && n.props.children === 'Termos e boletins'), undefined);
  const select = find(official, n => n.type === 'select' && n.props['aria-label'] === 'Fonte da comunicação');
  assert.deepEqual(Array.from(select.props.children, n => n.props.children), ['Todas as fontes', 'Câmara', 'Senado', 'STF']);
  const web = renderModule('../../app/mandate-content.tsx', { official: 'web' }).MandateCommunication({ name: 'Nome visual' });
  assert.equal(find(web, n => n.type === 'select'), undefined);
});
