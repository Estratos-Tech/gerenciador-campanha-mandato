const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

const { collectRjSource, rjMonitorSource } = require(process.env.RJ_MONITOR_MODULE || '../lib/legislative-monitor-rj');

const input = {
  now: '2026-11-25T15:00:00-03:00',
  state: {
    baselineAt: '2026-11-24T10:00:00-03:00',
    lastSuccessAt: '2026-11-24T10:00:00-03:00',
  },
};
const origin = 'https://www3.alerj.rj.gov.br';
const detailPath1 = '/scpro2327.nsf/18c1dd68f96be3e7832566ec0018d833/358901c9f45bdcb103258eb90068bf2c?OpenDocument';
const detailPath2 = '/scpro2327.nsf/18c1dd68f96be3e7832566ec0018d833/75117fced249398c03258eb90068f172?OpenDocument';

function response(body, status = 200, contentType = 'text/html; charset=utf-8') {
  return new Response(body, { status, headers: { 'content-type': contentType } });
}

function listRow(id, ementa, publicationDate, detailPath) {
  return `<tr><td><a data-role="${detailPath}" href="#">${id}</a></td><td></td><td>${ementa} =&gt; ${id} =&gt; {Constituição e Justiça}</td><td>${publicationDate}</td><td>Deputada de teste</td></tr>`;
}

function listPage(rows, nextStart) {
  const starts = nextStart === undefined ? [] : Array.isArray(nextStart) ? nextStart : [nextStart];
  const navigation = starts.map(start => `<area data-role="/scpro2327.nsf/Internet/LeiInt?OpenForm&amp;Start=${start}" onclick="loadFormNotes(157, this);">`).join('');
  return `<html><title>ALERJ - Projetos de Lei</title><div id="divConteudo"><table class="table"><tbody><tr><th></th><th></th><th>Cadastro de Projeto de Lei</th><th>Data Publ.</th><th>Autor(es)</th></tr>${rows.join('')}</tbody></table>${navigation}</div></html>`;
}

function detailPage({ id, title = 'PROJETO DE LEI Nº 8548/2026', ementa, published = '25/11/2026', body = 'Texto oficial integral do projeto. Termo exclusivo do corpo.', dateId = id }) {
  return `<html><title>ALERJ - Projeto de Lei</title><div id="divConteudo"><p><a>Por Nº</a><a>Por Ano</a></p><b>${title}</b><p><b>EMENTA:</b></p><p>${ementa}</p><table border="1"><tr><td>Código</td><td>${dateId}</td><td>Autor</td><td>Deputada de teste</td></tr><tr><td>Protocolo</td><td>38776</td><td>Mensagem</td><td></td></tr></table><p>A ASSEMBLEIA LEGISLATIVA RESOLVE: ${body}</p><table border="1"><tr><td>Entrada</td><td>24/11/2026</td><td>Despacho</td><td>24/11/2026</td></tr><tr><td>Publicação</td><td>${published}</td><td>Republicação</td><td></td></tr></table><footer>Texto de navegação fora do conteúdo.</footer></div></html>`;
}

function rjFetch({ failPage2 = false, maintenance = false, mismatch = false, empty = false, noNext = false, hideIds = new Set(), failDetails = new Set(), detailBody } = {}) {
  const calls = [];
  const details = new Map([
    [detailPath1.split('?')[0], detailPage({ id: '20260308548', ementa: 'Ementa oficial da proposição um.' })],
    [detailPath2.split('?')[0], detailPage({ id: '20260308547', title: 'PROJETO DE LEI Nº 8547/2026', ementa: 'Ementa oficial da proposição dois.', dateId: mismatch ? '20260308549' : '20260308547' })],
  ]);
  if (detailBody !== undefined) details.set(detailPath1.split('?')[0], detailPage({ id: '20260308548', ementa: 'Ementa oficial da proposição um.', body: detailBody }));
  const fetcher = async (inputUrl, options = {}) => {
    const url = new URL(inputUrl);
    calls.push({ url, options });
    assert.equal(url.protocol, 'https:');
    assert.equal(url.origin, origin);
    assert.equal(options.redirect, 'error');
    assert.equal(url.pathname, '/lotus_notes/default.asp');
    assert.equal(url.searchParams.get('id'), '157');
    if (!url.searchParams.has('url')) {
      if (maintenance) return response('<html><title>Manutenção</title><body>Serviço indisponível</body></html>');
      if (empty) return response(listPage([], undefined));
      return response(listPage([
        listRow('20260308548', 'Ementa da lista um.', '25/11/2026', detailPath1),
        listRow('20260308547', 'Ementa da lista dois.', '24/11/2026', detailPath2),
      ].filter(row => ![...hideIds].some(id => row.includes(id))), noNext ? undefined : [29, 1, 15, 15, 1]));
    }
    const route = Buffer.from(url.searchParams.get('url'), 'base64').toString('utf8');
    if (route.includes('Start=15')) {
      if (failPage2) return response('indisponível', 503);
      return response(listPage([
        listRow('20260308547', 'Ementa da lista dois.', '24/11/2026', detailPath2),
        listRow('20260308546', 'Proposição anterior.', '22/11/2026', detailPath1),
      ].filter(row => ![...hideIds].some(id => row.includes(id)))));
    }
    const path = new URL(route, origin);
    assert.equal(path.origin, origin);
    assert.match(path.pathname, /^\/scpro2327\.nsf\/18c1dd68f96be3e7832566ec0018d833\/[a-f\d]{32}$/i);
    const id = path.pathname === detailPath1.split('?')[0] ? '20260308548' : '20260308547';
    if (failDetails.has(id)) return response('temporariamente indisponível', 503);
    const body = details.get(path.pathname);
    if (!body) throw new Error(`Rota de detalhe inesperada ${path.pathname}`);
    return response(body);
  };
  return { calls, fetcher };
}

test('ALERJ coleta publicação, ementa e inteiro teor por registro oficial e paginação Notes', async () => {
  const { calls, fetcher } = rjFetch();
  const result = await rjMonitorSource.collect(input, fetcher);

  assert.equal(result.status, 'partial');
  const checkpoint = JSON.parse(result.sourceCheckpoint);
  assert.equal(checkpoint.source, 'rj');
  assert.equal(checkpoint.through, '2026-11-25');
  assert.equal(result.events.length, 2);
  assert.match(result.warning, /movimentaç/i);
  const first = result.events.find(event => event.subjectId === '20260308548');
  assert.equal(first.sourceEventId, 'proposal:20260308548');
  assert.equal(first.kind, 'proposal');
  assert.equal(first.occurredOn, '2026-11-25');
  assert.equal(first.summary, 'Ementa oficial da proposição um.');
  assert.match(first.body, /Termo exclusivo do corpo/);
  assert.doesNotMatch(first.body, /Texto de navegação fora do conteúdo/);
  assert.match(first.url, /^https:\/\/www3\.alerj\.rj\.gov\.br\/lotus_notes\/default\.asp\?id=157&url=/);
  assert.equal(first.evidence.sourceUrl, first.url);
  assert.equal(first.evidence.capturedAt, new Date(input.now).toISOString());
  assert.equal(first.evidence.contentSha256, createHash('sha256').update(Buffer.from(first.evidence.rawContentBase64, 'base64')).digest('hex'));
  assert.deepEqual(result.events.filter(event => event.kind === 'movement'), []);

  const lists = calls.filter(call => !call.url.searchParams.has('url'));
  const pages = calls.filter(call => call.url.searchParams.has('url'));
  assert.equal(lists.length, 2, 'a primeira página é consultada na faixa diária e no histórico');
  assert.equal(pages.length, 4);
  assert.deepEqual(pages.slice(0, 2).map(call => Buffer.from(call.url.searchParams.get('url'), 'base64').toString('utf8')), [
    '/scpro2327.nsf/Internet/LeiInt?OpenForm&Start=15',
    '/scpro2327.nsf/Internet/LeiInt?OpenForm&Start=15',
  ]);
  assert.ok(pages.some(call => Buffer.from(call.url.searchParams.get('url'), 'base64').toString('utf8') === detailPath1));
  assert.ok(pages.some(call => Buffer.from(call.url.searchParams.get('url'), 'base64').toString('utf8') === detailPath2));
});

test('ALERJ reconhece consulta concluída sem proposições como resultado vazio', async () => {
  const { fetcher } = rjFetch({ empty: true });
  const result = await rjMonitorSource.collect(input, fetcher);

  assert.equal(result.status, 'partial');
  assert.deepEqual(result.events, []);
  assert.match(result.warning, /consulta concluída.*não retornou proposições/i);
});

test('ALERJ preserva registros confirmados quando a próxima página falha', async () => {
  const { fetcher } = rjFetch({ failPage2: true });
  const result = await rjMonitorSource.collect(input, fetcher);

  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 2);
  assert.match(result.warning, /página|interrompida/i);
  const checkpoint = JSON.parse(result.sourceCheckpoint);
  assert.equal(checkpoint.page, 15);
  assert.ok(checkpoint.pending.length >= 0);
});

test('ALERJ mantém o checkpoint quando a listagem não comprova continuação', async () => {
  const { fetcher } = rjFetch({ noNext: true });
  const result = await rjMonitorSource.collect(input, fetcher);

  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 2);
  assert.match(result.warning, /não apresentou continuação/i);
  const checkpoint = JSON.parse(result.sourceCheckpoint);
  assert.equal(checkpoint.listingComplete, false);
  assert.equal(checkpoint.page, 0);
});

test('ALERJ retoma Start e retry de ficha mesmo quando o cadastro saiu da listagem', async () => {
  const firstFetch = rjFetch({ failPage2: true, failDetails: new Set(['20260308548']) });
  const first = await collectRjSource(input, firstFetch.fetcher, { maxPages: 1, maxItems: 1 });
  const saved = JSON.parse(first.sourceCheckpoint);
  assert.equal(saved.page, 15);
  assert.ok(saved.pending.some(task => task.id === 'proposal:20260308548'));

  const hidden = new Set(['20260308548', '20260308547']);
  const secondFetch = rjFetch({ hideIds: hidden });
  const second = await collectRjSource({ ...input, state: { sourceCheckpoint: first.sourceCheckpoint } }, secondFetch.fetcher, { maxPages: 1, maxItems: 4 });
  const listedPages = secondFetch.calls.filter(call => !call.url.searchParams.has('url'));
  assert.equal(listedPages.length, 2, 'cada faixa consulta sua página inicial; hoje não depende do cursor histórico');
  assert.ok(secondFetch.calls.some(call => Buffer.from(call.url.searchParams.get('url') || '', 'base64').toString('utf8') === '/scpro2327.nsf/Internet/LeiInt?OpenForm&Start=15'));
  assert.ok(second.events.some(event => event.subjectId === '20260308548' && /Termo exclusivo do corpo/.test(event.body)));
  assert.equal(JSON.parse(second.sourceCheckpoint).pending.some(task => task.id === 'proposal:20260308548'), false);
});

test('ALERJ consulta o fluxo de hoje mesmo quando retoma histórico em Start', async () => {
  const checkpoint = { version: 1, source: 'rj', from: '2026-11-24', through: '2026-11-25', page: 15,
    seen: [], listingComplete: false, pending: [], today: { day: '2026-11-25', page: 0, seen: [], complete: false } };
  const { calls, fetcher } = rjFetch();
  await collectRjSource({ ...input, state: { sourceCheckpoint: JSON.stringify(checkpoint) } }, fetcher, { maxPages: 1, maxItems: 1 });
  assert.ok(calls.some(call => !call.url.searchParams.has('url')));
  assert.ok(calls.some(call => Buffer.from(call.url.searchParams.get('url') || '', 'base64').toString('utf8').includes('Start=15')));
});

test('ALERJ conserva HTML e texto integral acima dos limites inline antigos', async () => {
  const tail = 'TAIL_MARKER_AFTER_EIGHTY_K';
  const { fetcher } = rjFetch({ detailBody: 'A'.repeat(270_000) + tail });
  const result = await collectRjSource(input, fetcher, { maxPages: 1, maxItems: 1 });
  const event = result.events.find(item => item.subjectId === '20260308548');
  assert.ok(event.body.length > 80_000);
  assert.match(event.body, new RegExp(tail));
  assert.ok(event.evidence.rawContentBase64);
  assert.equal(event.evidence.contentSha256, createHash('sha256').update(Buffer.from(event.evidence.rawContentBase64, 'base64')).digest('hex'));
});

test('ALERJ limita o texto em 2 MB e mantém a ficha maior pendente', async () => {
  const { fetcher } = rjFetch({ detailBody: 'B'.repeat(2_000_100) + 'TAIL' });
  const result = await collectRjSource(input, fetcher, { maxPages: 1, maxItems: 1 });
  const event = result.events.find(item => item.subjectId === '20260308548');
  assert.equal(event.body.length, 2_000_000);
  assert.doesNotMatch(event.body, /TAIL$/);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === 'proposal:20260308548'));
  assert.match(result.warning, /2 MB/i);
});

test('ALERJ não atribui detalhe divergente nem transforma página de manutenção em vazio', async t => {
  await t.test('detalhe com código de outra proposição', async () => {
    const { fetcher } = rjFetch({ mismatch: true });
    const result = await rjMonitorSource.collect(input, fetcher);
    const event = result.events.find(item => item.subjectId === '20260308547');
    assert.equal(result.status, 'partial');
    assert.equal(event.summary, 'Ementa da lista dois.');
    assert.equal(event.body, '');
    assert.match(result.warning, /divergente|identificador/i);
  });

  await t.test('HTML de manutenção', async () => {
    const { fetcher } = rjFetch({ maintenance: true });
    const result = await rjMonitorSource.collect(input, fetcher);
    assert.equal(result.status, 'partial');
    assert.deepEqual(result.events, []);
    assert.match(result.warning, /ALERJ|indisponível|formato/i);
  });
});
