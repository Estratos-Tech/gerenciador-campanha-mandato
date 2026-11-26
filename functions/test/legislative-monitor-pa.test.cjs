const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { collectPaSource, paMonitorSource } = require(process.env.PA_MONITOR_MODULE || '../lib/legislative-monitor-pa');
const ORIGIN = 'https://www.alepa.pa.gov.br';
const input = { now: '2026-11-25T14:00:00.000Z' };
const wrapped = markup => `/*DX*/({'id':0,'result':'<%html%>'})/*DXHTML*/${markup}`;
function card(id, number, date = '24/11/2026') {
  return `<div class="card-proposicao" onclick='onCardClick("/Legislativo/DetalhesProposicao?IdProposicao=${id}&tipo=INDICA%C3%87%C3%83O&situacao=1&decisao=-1&veto=-1")'><h3>Autor público</h3><span>INDICAÇÃO Nº ${number}/2026, DE ${date}</span><p>Ementa pública de controle.</p></div>`;
}
function pdf(text) {
  const textLimit = text.length > 80_000 ? 1_000 : Math.max(1, text.length);
  const lineSize = text.length > 80_000 ? 50 : textLimit;
  const chunks = Array.from({ length: Math.ceil(text.length / textLimit) }, (_, index) => text.slice(index * textLimit, (index + 1) * textLimit));
  const pageRefs = chunks.map((_, index) => `${4 + index * 2} 0 R`).join(' ');
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pageRefs}] /Count ${chunks.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (let index = 0; index < chunks.length; index += 1) {
    const pageId = 4 + index * 2, contentId = pageId + 1;
    const stream = Array.from({ length: Math.ceil(chunks[index].length / lineSize) }, (_, line) =>
      `BT /F1 12 Tf 20 ${190 - line * 9} Td (${chunks[index].slice(line * lineSize, (line + 1) * lineSize)}) Tj ET`).join('\n');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  let value = '%PDF-1.4\n'; const offsets = [];
  for (const [i, object] of objects.entries()) { offsets.push(Buffer.byteLength(value)); value += `${i + 1} 0 obj\n${object}\nendobj\n`; }
  const xref = Buffer.byteLength(value);
  value += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(value);
}
function fixture(t, options = {}) {
  t.mock.method(global, 'fetch', async () => { throw Error('Rede real proibida.'); });
  const calls = [];
  const bytes = pdf(options.bodyText || (options.scanned ? '123' : 'A public legislative body with a literal expression.'));
  const fetcher = async (value, init = {}) => {
    const url = new URL(value); calls.push({ url: url.href, method: init.method || 'GET' });
    assert.equal(init.redirect, 'error'); assert.ok(init.signal);
    if (url.href === `${ORIGIN}/Legislativo/Proposicoes`) return new Response('<html>Lista pública</html>', { headers: { 'set-cookie': 'session=fixture-public; Path=/; Secure; HttpOnly' } });
    if (url.href === `${ORIGIN}/Legislativo/CallbackPanelProposicoes`) {
      assert.equal(init.method, 'POST');
      const data = new URLSearchParams(init.body);
      assert.deepEqual([...data.keys()].sort(), ['DXCallbackName', '__DXCallbackArgument', 'model[Numero]', 'model[Ano]', 'model[IdAutor]', 'model[Texto]', 'model[DataInicio]', 'model[DataFim]'].sort());
      assert.equal(data.get('DXCallbackName'), 'cbpProposicoes'); assert.equal(data.get('__DXCallbackArgument'), 'c0:[object Object]');
      if (!options.skipWindowCheck) {
        assert.ok(['2026-11-24T03:00:00.000Z', '2026-11-25T03:00:00.000Z'].includes(data.get('model[DataInicio]')));
        assert.equal(data.get('model[DataFim]'), data.get('model[DataInicio]') === '2026-11-24T03:00:00.000Z' ? '2026-11-25T03:00:00.000Z' : '2026-11-26T03:00:00.000Z');
      }
      assert.ok(!String(init.body).includes('OPAQUE_DO_NOT_LOG'));
      if (options.failStarts?.has(data.get('model[DataInicio]'))) return new Response('', { status: 503 });
      if (data.get('model[DataInicio]') === '2026-11-25T03:00:00.000Z') return new Response(wrapped('<div>Não foi encontrada nenhuma proposição</div>'), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
      if (options.listError) return new Response('', { status: 503 });
      const markup = options.empty ? '<div>Não foi encontrada nenhuma proposição</div>'
        : options.markup ?? `<div>Página 1 de 4 (33 itens)</div>${card(16455, 100)}${card(16454, 99)}<script>const callbackState='OPAQUE_DO_NOT_LOG';globalThis.paExecuted=true;</script>`;
      return new Response(options.response ?? wrapped(markup), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    if (url.origin === ORIGIN && url.pathname === '/Legislativo/DetalhesProposicao') {
      const id = url.searchParams.get('IdProposicao'); assert.ok(['16455', '16454'].includes(id));
      if (options.detailError && id === '16455' || options.failDetails?.has(id)) return new Response('', { status: 503 });
      const number = id === '16455' ? 100 : 99;
      const title = options.mismatch && id === '16455' ? 'Outra proposição' : `INDICAÇÃO Nº ${number}/2026`;
      const file = options.unsafePdf ? 'https://example.invalid/private.pdf' : `https://downloads.alepa.pa.gov.br/Projeto/${id}.PDF`;
      return new Response(`<h1>Detalhes da Proposição</h1><div class="sub-title-content"><h3 class="sub-title">${title}</h3>${options.noPdf ? '' : `<a href="${file}">Download</a>`}</div><p>24/11/2026</p><script>const state='OPAQUE_DO_NOT_LOG'</script><footer>Corpo alheio para não usar.</footer>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (url.origin === 'https://downloads.alepa.pa.gov.br' && /^\/Projeto\/1645[45]\.PDF$/.test(url.pathname)) {
      if (options.pdfError) return new Response('', { status: 404 });
      return new Response(options.fakePdf ? '<html>CAPTCHA</html>' : bytes, { headers: { 'content-type': 'application/pdf' } });
    }
    throw Error('URL não permitida pela fixture');
  };
  return { fetcher, calls, bytes };
}

test('PA usa somente o POST público mínimo e preserva identidade, data e artefato', async t => {
  const { fetcher, bytes } = fixture(t); const result = await collectPaSource(input, fetcher);
  assert.equal(paMonitorSource.id, 'pa'); assert.equal(result.status, 'partial'); assert.equal(result.events.length, 2);
  const event = result.events[0];
  assert.equal(event.subjectId, 'indicacao:16455'); assert.equal(event.sourceEventId, 'proposal:indicacao:16455'); assert.equal(event.kind, 'proposal');
  assert.equal(event.title, 'INDICAÇÃO Nº 100/2026'); assert.equal(event.occurredOn, '2026-11-24'); assert.equal(event.occurredAt, undefined);
  assert.equal(new URL(event.url).searchParams.get('IdProposicao'), '16455'); assert.equal(new URL(event.url).searchParams.get('tipo'), 'INDICAÇÃO');
  assert.match(event.body, /literal expression/); assert.doesNotMatch(event.body, /Corpo alheio/);
  assert.equal(event.evidence.sourceUrl, 'https://downloads.alepa.pa.gov.br/Projeto/16455.PDF');
  assert.equal(event.evidence.contentSha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(event.evidence.capturedAt, input.now); assert.equal(Buffer.from(event.evidence.rawContentBase64, 'base64').compare(bytes), 0);
  assert.doesNotMatch(JSON.stringify(result), /OPAQUE_DO_NOT_LOG/); assert.equal(globalThis.paExecuted, undefined);
  assert.match(result.warning, /página|pagina/i); assert.match(result.warning, /moviment/i); assert.ok(result.sourceCheckpoint);
});
test('PA vazio explicitamente informado preserva cobertura parcial', async t => {
  const { fetcher, calls } = fixture(t, { empty: true }); const result = await collectPaSource(input, fetcher);
  assert.equal(result.status, 'partial'); assert.deepEqual(result.events, []); assert.equal(calls.filter(c => c.method === 'POST').length, 2);
});
for (const [name, options] of [
  ['lista indisponível', { listError: true }], ['HTML sem contrato', { response: '<html>Manutenção</html>' }],
  ['callback sem HTML', { response: "/*DX*/({'id':0,'result':''})" }],
  ['código executável fora do envelope', { response: "globalThis.paExecuted=true;/*DXHTML*/<div>Não foi encontrada nenhuma proposição</div>" }],
  ['sem confirmação de vazio', { markup: '<div>Carregando...</div>' }],
  ['data fora da janela', { markup: card(16455, 100, '20/11/2026') }],
  ['data inválida', { markup: card(16455, 100, '31/02/2026') }],
  ['id não confiável', { markup: card('../private', 100) }],
  ['handler com código adicional', { markup: card(16455, 100).replace('onCardClick(', 'globalThis.paExecuted=true;onCardClick(') }],
]) test(`PA ${name} para antes dos detalhes`, async t => {
  const { fetcher, calls } = fixture(t, options); const result = await collectPaSource(input, fetcher);
  assert.equal(result.status, 'partial'); assert.deepEqual(result.events, []); assert.equal(calls.filter(c => c.method === 'POST').length, 2); assert.ok(result.sourceCheckpoint); assert.equal(globalThis.paExecuted, undefined);
});
for (const options of [{ mismatch: true }, { detailError: true }]) test(`PA detalhe não confirmado é isolado: ${JSON.stringify(options)}`, async t => {
  const result = await collectPaSource(input, fixture(t, options).fetcher);
  assert.equal(result.status, 'partial'); assert.deepEqual(result.events.map(e => e.rawPayload.listing.id), ['16454']); assert.match(result.warning, /detalhe|identidade/i);
});
for (const options of [{ pdfError: true }, { unsafePdf: true }, { noPdf: true }, { fakePdf: true }, { scanned: true }]) test(`PA ausência de corpo confiável fica explícita: ${JSON.stringify(options)}`, async t => {
  const { fetcher, calls } = fixture(t, options); const result = await collectPaSource(input, fetcher);
  assert.equal(result.status, 'partial'); assert.equal(result.events.length, 2); assert.equal(result.events[0].body, '');
  assert.match(result.warning, /PDF|texto|artefato/i); assert.ok(calls.every(c => !c.url.includes('example.invalid')));
});
test('PA limitação de amostra não gera avanço de cursor', async t => {
  const { fetcher, calls } = fixture(t); const result = await collectPaSource(input, fetcher, { maxItems: 1 });
  assert.equal(result.events.length, 1); assert.match(result.warning, /limite/i); assert.ok(result.sourceCheckpoint);
});
test('PA relógio inválido não envia POST', async () => {
  const result = await collectPaSource({ now: 'inválido' }, async () => { assert.fail('rede proibida'); });
  assert.equal(result.status, 'error'); assert.deepEqual(result.events, []);
});

function pagedFixture(t, options = {}) {
  t.mock.method(global, 'fetch', async () => { throw Error('Rede real proibida.'); });
  const pages = [['16455', '16454'], ['16447', '16446'], ['16445', '16444']];
  const titles = new Map(pages.flat().map((id, i) => [id, 100 - i]));
  const state = page => Buffer.from(`synthetic-callback-${page}`).toString('base64');
  const calls = [];
  let bootstraps = 0, firstPosts = 0, gridPosts = 0, pageInSession = 0;
  const markup = page => {
    let keys = pages[page].filter(id => !options.hideIds?.has(id));
    if (options.badKeys && page === 0) keys = ['999'];
    const currentState = options.invalidState ? 'not.valid' : state(page);
    const stateObject = `'stateObject':{'keys':[${keys.map(k => `'${k}'`).join(',')}],'callbackState':'${currentState}','selection':''}`;
    const index = options.wrongIndex && page === 1 ? 0 : page;
    const metadata = options.noMetadata ? '' : page === 0
      ? `<script>ASPx.createControl(MVCxClientCardView,'cardViewProposicoes','',{${stateObject},'pageIndex':${index},'pageCount':3});</script>`
      : `<script>var dxo = ASPx.GetControlCollection().Get('cardViewProposicoes');dxo.SetProperties({'pageIndex':${index},'pageCount':3});</script>`;
    const rows = options.repeated && page === 1 ? pages[0] : pages[page].filter(id => !options.hideIds?.has(id));
    const html = rows.map((id, index) => card(id, titles.get(id), options.inclusiveEnd && page === 1 && index === 1 ? '26/11/2026' : options.outside && page === 1 ? '20/11/2026' : '24/11/2026')).join('') + metadata;
    return page === 0 ? wrapped(html) : `/*DX*/({'id':0,'result':{${stateObject},'html':'<%html%>'}})/*DXHTML*/${html}`;
  };
  const fetcher = async (value, init = {}) => {
    const u = new URL(value), headers = new Headers(init.headers);
    calls.push({ url: u.href, method: init.method || 'GET', hasCookie: headers.has('cookie') });
    assert.equal(init.redirect, 'error'); assert.ok(init.signal);
    if (u.href === `${ORIGIN}/Legislativo/Proposicoes`) {
      bootstraps++; assert.equal(headers.has('cookie'), false, 'sessão anterior não pode vazar para nova coleta');
      if (options.bootError) return new Response('', { status: 503 });
      const h = new Headers();
      if (!options.noCookies) h.append('Set-Cookie', 'session=fixture-initial; Path=/; Secure; HttpOnly');
      h.append('Set-Cookie', 'foreign=not-allowed; Domain=example.invalid; Path=/');
      return new Response('<html>Lista pública</html>', { headers: h });
    }
    if (u.href === `${ORIGIN}/Legislativo/CallbackPanelProposicoes`) {
      firstPosts++;
      pageInSession = 0;
      assert.equal(headers.get('cookie'), options.noCookies ? null : 'session=fixture-initial');
      const form = new URLSearchParams(init.body);
      if (form.get('model[DataInicio]') === '2026-11-25T03:00:00.000Z') return new Response(wrapped('<div>Não foi encontrada nenhuma proposição</div>'), { headers: { 'content-type': 'text/plain', ...(options.noCookies ? {} : { 'set-cookie': 'session=fixture-rotated; Path=/; HttpOnly; Secure' }) } });
      return new Response(markup(0), { headers: { 'content-type': 'text/plain', ...(options.noCookies ? {} : { 'set-cookie': 'session=fixture-rotated; Path=/; HttpOnly; Secure' }) } });
    }
    if (u.href === `${ORIGIN}/Legislativo/CardViewProposicoes`) {
      const page = ++pageInSession; gridPosts++;
      assert.equal(headers.get('cookie'), 'session=fixture-rotated', 'atualização da sessão deve ser respeitada');
      assert.equal(init.method, 'POST');
      const form = new URLSearchParams(init.body);
      assert.deepEqual([...form.keys()].sort(), ['DXCallbackName', '__DXCallbackArgument', 'cardViewProposicoes', 'DXMVCEditorsValues'].sort());
      assert.equal(form.get('DXCallbackName'), 'cardViewProposicoes'); assert.equal(form.get('DXMVCEditorsValues'), '{}');
      const encoded = form.get('cardViewProposicoes'); assert.ok(encoded.includes('&quot;')); assert.ok(!encoded.includes('&amp;quot;'));
      const grid = JSON.parse(encoded.replaceAll('&quot;', '"'));
      const previousKeys = pages[page - 1].filter(id => !options.hideIds?.has(id));
      assert.deepEqual(grid.keys, previousKeys); assert.equal(grid.callbackState, state(page - 1), 'estado deve vir da resposta pública imediatamente anterior');
      const keys = JSON.stringify(previousKeys), command = `8|GOTOPAGE${String(page).length}|${page}`;
      assert.equal(form.get('__DXCallbackArgument'), `c0:KV|${keys.length};${keys};CT|2;{};GB|${command.length};${command};`);
      if (options.gridError) return new Response('', { status: 503 });
      return new Response(markup(page), { headers: { 'content-type': 'text/plain' } });
    }
    if (u.origin === ORIGIN && u.pathname === '/Legislativo/DetalhesProposicao') {
      const id = u.searchParams.get('IdProposicao'); assert.ok(titles.has(id));
      if (options.failDetails?.has(id)) return new Response('', { status: 503 });
      return new Response(`<h3 class="sub-title">INDICAÇÃO Nº ${titles.get(id)}/2026</h3><a href="https://downloads.alepa.pa.gov.br/Projeto/${id}.PDF">Download</a>`, { headers: { 'content-type': 'text/html' } });
    }
    if (u.origin === 'https://downloads.alepa.pa.gov.br') {
      assert.equal(headers.has('cookie'), false, 'cookie do portal não pode ir para downloads');
      const id = u.pathname.match(/(\d+)\.PDF$/)?.[1];
      if (options.failPdfs?.has(id)) return new Response('', { status: 503 });
      return new Response(pdf('Public legislative body for paging validation.'), { headers: { 'content-type': 'application/pdf', 'set-cookie': 'foreign=ignored; Path=/' } });
    }
    throw Error('URL fora da política PA');
  };
  return { fetcher, calls, counts: () => ({ bootstraps, firstPosts, gridPosts }), state, pages };
}

test('PA pagina com sessão efêmera e metadados frescos, sem Cookie em outro host', async t => {
  const fake = pagedFixture(t); const result = await collectPaSource(input, fake.fetcher, { maxPages: 3, maxItems: 20 });
  assert.equal(result.status, 'partial'); assert.equal(result.events.length, 6);
  assert.deepEqual(fake.counts(), { bootstraps: 2, firstPosts: 2, gridPosts: 2 });
  assert.doesNotMatch(JSON.stringify(result), /fixture-initial|fixture-rotated|callbackState|cardViewProposicoes/);
  for (let i = 0; i < 3; i++) assert.ok(!JSON.stringify(result).includes(fake.state(i)));
  assert.ok(result.sourceCheckpoint);
});
test('PA não reutiliza cookies nem callback state de uma coleta anterior', async t => {
  const fake = pagedFixture(t);
  await collectPaSource(input, fake.fetcher, { maxPages: 1 });
  await collectPaSource(input, fake.fetcher, { maxPages: 1 });
  assert.equal(fake.counts().bootstraps, 4); assert.equal(fake.counts().firstPosts, 4);
});
for (const options of [{ noCookies: true }, { noMetadata: true }, { badKeys: true }, { invalidState: true }]) {
  test(`PA não avança sem sessão/metadados confiáveis: ${JSON.stringify(options)}`, async t => {
    const fake = pagedFixture(t, options); const result = await collectPaSource(input, fake.fetcher);
    assert.equal(result.status, 'partial'); assert.equal(result.events.length, 2); assert.equal(fake.counts().gridPosts, 0);
    assert.match(result.warning, /sessão|metadados/i);
  });
}
test('PA limite de páginas é explícito e não tenta página além do limite', async t => {
  const fake = pagedFixture(t); const result = await collectPaSource(input, fake.fetcher, { maxPages: 2 });
  assert.equal(result.events.length, 4); assert.equal(fake.counts().gridPosts, 1); assert.match(result.warning, /limite/i);
  assert.ok(result.sourceCheckpoint);
});
test('PA falha HTTP entre páginas preserva o que já foi confirmado', async t => {
  const fake = pagedFixture(t, { gridError: true }); const result = await collectPaSource(input, fake.fetcher);
  assert.equal(result.events.length, 2); assert.equal(result.status, 'partial'); assert.match(result.warning, /interrompida/i);
});
test('PA data fora da janela em página posterior bloqueia a coleta', async t => {
  const fake = pagedFixture(t, { outside: true }); const result = await collectPaSource(input, fake.fetcher);
  assert.equal(result.status, 'partial'); assert.equal(result.events.length, 2); assert.equal(fake.counts().gridPosts, 1); assert.ok(result.sourceCheckpoint);
});
test('PA índice de página inconsistente não promove a página não confirmada', async t => {
  const fake = pagedFixture(t, { wrongIndex: true }); const result = await collectPaSource(input, fake.fetcher);
  assert.equal(result.events.length, 2); assert.equal(result.status, 'partial'); assert.match(result.warning, /metadados/i);
});

test('PA tolera o limite inclusivo do portal e exclui o dia seguinte do boletim', async t => {
  const fake = pagedFixture(t, { inclusiveEnd: true });
  const result = await collectPaSource(input, fake.fetcher, { maxPages: 3 });
  assert.equal(result.status, 'partial');
  assert.deepEqual(result.events.map(event => event.rawPayload.listing.id), ['16455', '16454', '16447', '16445', '16444']);
  assert.equal(fake.counts().gridPosts, 2);
  assert.match(result.warning, /limite superior/i);
});

test('PA retoma a próxima página e retry de detalhe mesmo quando a ficha saiu da listagem', async t => {
  const options = { failDetails: new Set(['16455']), hideIds: new Set() };
  const fake = pagedFixture(t, options);
  const first = await collectPaSource(input, fake.fetcher, { maxPages: 1, maxItems: 2 });
  const saved = JSON.parse(first.sourceCheckpoint);
  assert.equal(saved.page, 1);
  assert.ok(saved.pending.some(task => task.id === 'proposal:indicacao:16455'));
  assert.equal(first.events.length, 1);

  options.failDetails.clear();
  options.hideIds.add('16455');
  const second = await collectPaSource({ ...input, state: { sourceCheckpoint: first.sourceCheckpoint } }, fake.fetcher, { maxPages: 1, maxItems: 4 });
  assert.ok(fake.calls.some(call => call.url === `${ORIGIN}/Legislativo/Proposicoes`));
  assert.deepEqual(new Set(second.events.map(event => event.rawPayload.listing.id)), new Set(['16447', '16446', '16455']));
  assert.match(second.events.find(event => event.rawPayload.listing.id === '16455').body, /Public legislative body/);
  assert.equal(JSON.parse(second.sourceCheckpoint).pending.some(task => task.id === 'proposal:indicacao:16455'), false);
});

test('PA preserva falha de download do PDF para retry após a ficha sair da lista', async t => {
  const options = { failPdfs: new Set(['16455']), hideIds: new Set() };
  const fake = pagedFixture(t, options);
  const first = await collectPaSource(input, fake.fetcher, { maxPages: 1, maxItems: 1 });
  assert.ok(JSON.parse(first.sourceCheckpoint).pending.some(task => task.id === 'proposal:indicacao:16455'));
  assert.equal(first.events[0].body, '');
  options.failPdfs.clear(); options.hideIds.add('16455');
  const second = await collectPaSource({ ...input, state: { sourceCheckpoint: first.sourceCheckpoint } }, fake.fetcher, { maxPages: 1, maxItems: 4 });
  assert.match(second.events.find(event => event.rawPayload.listing.id === '16455').body, /Public legislative body/);
  assert.equal(JSON.parse(second.sourceCheckpoint).pending.some(task => task.id === 'proposal:indicacao:16455'), false);
});

test('PA não marca a data atual como histórica concluída ao terminar uma janela antiga', async t => {
  const checkpoint = { version: 1, source: 'pa', from: '2026-11-24', through: '2026-11-26', page: 0, seen: [],
    listingComplete: false, pending: [], today: { day: '2026-11-27', page: 0, seen: [], complete: true },
    historyCompletedThrough: '2026-11-24' };
  const options = { empty: true, skipWindowCheck: true, failStarts: new Set(['2026-11-23T03:00:00.000Z']) };
  const fake = fixture(t, options);
  const first = await collectPaSource({ now: '2026-11-28T15:00:00.000Z', state: { sourceCheckpoint: JSON.stringify(checkpoint) } }, fake.fetcher);
  const failedOldWindow = JSON.parse(first.sourceCheckpoint);
  assert.equal(failedOldWindow.through, '2026-11-26');
  assert.equal(failedOldWindow.listingComplete, false);
  options.failStarts.clear();
  const second = await collectPaSource({ now: '2026-11-28T15:00:00.000Z', state: { sourceCheckpoint: first.sourceCheckpoint } }, fake.fetcher);
  const afterOldWindow = JSON.parse(second.sourceCheckpoint);
  assert.equal(afterOldWindow.through, '2026-11-26');
  assert.equal(afterOldWindow.historyCompletedThrough, '2026-11-26');
  const next = await collectPaSource({ now: '2026-11-28T15:00:00.000Z', state: { sourceCheckpoint: second.sourceCheckpoint } }, fake.fetcher);
  const afterRecentWindow = JSON.parse(next.sourceCheckpoint);
  assert.equal(afterRecentWindow.from, '2026-11-26');
  assert.equal(afterRecentWindow.through, '2026-11-28');
  assert.equal(afterRecentWindow.historyCompletedThrough, '2026-11-28');
});

test('PA comprime e reabre checkpoint de enumeração volumoso', async t => {
  const checkpoint = { version: 1, source: 'pa', from: '2026-11-25', through: '2026-11-25', page: 0,
    seen: Array.from({ length: 30_000 }, (_, index) => `old-${String(index).padStart(5, '0')}`),
    listingComplete: false, pending: [], today: { day: '2026-11-25', page: 0, seen: [], complete: false } };
  const fake = fixture(t, { empty: true });
  const first = await collectPaSource({ ...input, state: { sourceCheckpoint: JSON.stringify(checkpoint) } }, fake.fetcher);
  assert.match(first.sourceCheckpoint, /^gzip-v1:/);
  const second = await collectPaSource({ ...input, state: { sourceCheckpoint: first.sourceCheckpoint } }, fake.fetcher);
  assert.equal(second.status, 'partial');
  assert.ok(second.sourceCheckpoint);
});

test('PA mantém o PDF original acima de 250 KB e texto além de 80 mil caracteres', async t => {
  const tail = 'TAIL_MARKER_AFTER_EIGHTY_K';
  const bodyText = 'A'.repeat(260_000) + tail;
  const { fetcher, bytes } = fixture(t, { bodyText });
  const result = await collectPaSource(input, fetcher, { maxPages: 1, maxItems: 1 });
  const event = result.events[0];
  assert.ok(bytes.length > 250_000);
  assert.equal(Buffer.from(event.evidence.rawContentBase64, 'base64').compare(bytes), 0);
  assert.ok(event.body.length > 80_000);
  assert.match(event.body, new RegExp(tail));
});

test('PA mantém matérias de tipos distintos mesmo quando o portal reutiliza o ID numérico', async t => {
  t.mock.method(global, 'fetch', async () => { throw Error('Rede real proibida.'); });
  const id = '12927';
  const calls = [];
  const fetcher = async (value, init = {}) => {
    const url = new URL(value);
    calls.push(url.href);
    if (url.pathname === '/Legislativo/Proposicoes') return new Response('Lista pública');
    if (url.pathname === '/Legislativo/CallbackPanelProposicoes') {
      const rows = card(id, 587).replaceAll('INDICAÇÃO', 'PROJETO DE LEI ORDINÁRIA')
        .replaceAll('INDICA%C3%87%C3%83O', 'PROJETO%20DE%20LEI%20ORDIN%C3%81RIA') +
        card(id, 525).replaceAll('INDICAÇÃO', 'MOÇÃO').replaceAll('INDICA%C3%87%C3%83O', 'MO%C3%87%C3%83O');
      return new Response(wrapped(rows));
    }
    if (url.pathname === '/Legislativo/DetalhesProposicao') {
      const isMotion = url.searchParams.get('tipo') === 'MOÇÃO';
      const heading = isMotion ? 'MOÇÃO Nº 525/2026' : 'PROJETO DE LEI ORDINÁRIA Nº 587/2026';
      const folder = isMotion ? 'Mocao' : 'Projeto';
      return new Response(`<h3 class="sub-title">${heading}</h3><a href="https://downloads.alepa.pa.gov.br/${folder}/${id}.PDF">PDF</a>`);
    }
    if (url.hostname === 'downloads.alepa.pa.gov.br') {
      const body = url.pathname.startsWith('/Mocao/') ? 'This is the original motion document.' : 'This is the original proposal document.';
      return new Response(pdf(body), { headers: { 'content-type': 'application/pdf' } });
    }
    assert.fail(`Consulta inesperada ${init.method} ${url.pathname}`);
  };

  const result = await collectPaSource(input, fetcher, { maxPages: 1 });
  assert.equal(result.status, 'partial');
  assert.equal(new Set(result.events.map(event => event.subjectId)).size, 2);
  assert.equal(new Set(result.events.map(event => event.sourceEventId)).size, 2);
  assert.ok(calls.some(url => url.includes('/Mocao/12927.PDF')));
  assert.match(result.events.find(event => event.title.startsWith('MOÇÃO')).body, /original motion/i);
});
