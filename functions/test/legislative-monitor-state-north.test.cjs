const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const source = require(process.env.STATE_NORTH_MONITOR_MODULE || '../lib/legislative-monitor-state-north');
const input = { now: '2026-11-25T14:00:00Z' };
const PE = 'https://dadosabertos.alepe.pe.gov.br/api/v1/proposicoes/projetos/';
const xml = value => new Response(value, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
const peList = '<projetos><projeto docid="16370" numero="33" ano="2026" tipo="PEC" ementa="Ementa de controle" dataPublicacao="31/03/2026"/></projetos>';
const peDetail = '<projeto><ementa>Ementa de controle</ementa><materia>Expressão literal somente no corpo.</materia><justificativa>Justificativa pública.</justificativa><historico><evento data="30/03/2026"><acao>DESPACHADO</acao></evento><evento data="31/03/2026"><acao>PUBLICADO</acao></evento></historico><dataPublicacao>31/03/2026</dataPublicacao></projeto>';
function peFetch(t, options = {}) {
  t.mock.method(global, 'fetch', async () => { throw Error('Rede real proibida.'); });
  const calls = [], detailCalls = new Map();
  return { calls, fetcher: async (value, init) => {
    const url = new URL(value); calls.push(url.href);
    assert.equal(url.origin + url.pathname, PE); assert.equal(init.redirect, 'error'); assert.ok(init.signal);
    if (options.fail) return new Response('', { status: 503 });
    if (!url.searchParams.has('numero')) { assert.equal(url.searchParams.get('ano'), '2026'); return xml(options.list ?? peList); }
    const number = url.searchParams.get('numero');
    if (options.failDetailOnce === number && !detailCalls.has(number)) { detailCalls.set(number, 1); return new Response('', { status: 503 }); }
    assert.ok(number);
    return xml(options.detailFor ? options.detailFor(number) : options.detail ?? peDetail);
  } };
}
test('PE preserva docid, texto XML, datas diárias e histórico com chave derivada explícita', async t => {
  const { fetcher } = peFetch(t); const result = await source.collectPeSource(input, fetcher);
  assert.equal(result.status, 'partial'); assert.equal(source.peMonitorSource.id, 'pe');
  assert.equal(result.events.length, 3);
  const proposal = result.events.find(e => e.kind === 'proposal');
  assert.equal(proposal.subjectId, '16370'); assert.equal(proposal.sourceEventId, 'proposal:16370');
  assert.equal(proposal.occurredOn, '2026-03-31'); assert.equal(proposal.occurredAt, undefined);
  assert.match(proposal.body, /Expressão literal somente no corpo/);
  assert.equal(new URL(proposal.url).searchParams.get('numero'), '33');
  assert.equal(proposal.evidence.capturedAt, input.now);
  assert.equal(proposal.evidence.contentSha256, createHash('sha256').update(peDetail).digest('hex'));
  assert.equal(Buffer.from(proposal.evidence.rawContentBase64, 'base64').toString(), peDetail);
  const moves = result.events.filter(e => e.kind === 'movement');
  assert.notEqual(moves[0].sourceEventId, moves[1].sourceEventId);
  assert.ok(moves.every(e => e.sourceEventId.startsWith('movement:derived:')));
  assert.match(result.warning, /anual/i); assert.match(result.warning, /identificador oficial/i);
});
test('PE identidade derivada resiste a reordenação e não usa posição da linha', async t => {
  const first = await source.collectPeSource(input, peFetch(t).fetcher);
  const detail = peDetail.replace('<evento data="30/03/2026"><acao>DESPACHADO</acao></evento><evento data="31/03/2026"><acao>PUBLICADO</acao></evento>', '<evento data="31/03/2026"><acao>PUBLICADO</acao></evento><evento data="30/03/2026"><acao>DESPACHADO</acao></evento>');
  const second = await source.collectPeSource(input, peFetch(t, { detail }).fetcher);
  assert.deepEqual(first.events.map(e => e.sourceEventId).sort(), second.events.map(e => e.sourceEventId).sort());
});
test('PE vazio válido é parcial e não consulta detalhes', async t => {
  const { fetcher, calls } = peFetch(t, { list: '<projetos/>' });
  const result = await source.collectPeSource(input, fetcher);
  assert.equal(result.status, 'partial'); assert.deepEqual(result.events, []); assert.equal(calls.length, 1);
});
for (const [name, options] of [
  ['erro de transporte', { fail: true }], ['HTML de manutenção', { list: '<html>Manutenção</html>' }],
  ['XML malformado', { list: '<projetos><projeto></projetos>' }], ['DTD', { list: '<!DOCTYPE projetos [<!ENTITY x "x">]><projetos/>' }],
]) test(`PE ${name} não produz falso vazio`, async t => {
  const result = await source.collectPeSource(input, peFetch(t, options).fetcher);
  assert.equal(result.status, 'error'); assert.deepEqual(result.events, []);
});
test('PE detalhe divergente não atribui corpo de outra matéria ao docid', async t => {
  const result = await source.collectPeSource(input, peFetch(t, { detail: peDetail.replace('Ementa de controle', 'Outra matéria') }).fetcher);
  assert.equal(result.status, 'partial'); assert.deepEqual(result.events, []); assert.match(result.warning, /divergente/i);
});
test('PE corpo ausente e data inválida mantêm apenas o que a origem confirma', async t => {
  const detail = peDetail.replace('<materia>Expressão literal somente no corpo.</materia>', '').replace('<justificativa>Justificativa pública.</justificativa>', '').replaceAll('31/03/2026', '31/02/2026');
  const result = await source.collectPeSource(input, peFetch(t, { detail }).fetcher);
  assert.equal(result.events[0].body, ''); assert.equal(result.events[0].occurredOn, undefined);
  assert.match(result.warning, /corpo|inteiro teor/i); assert.match(result.warning, /data/i);
});
test('PE retém detalhe falho mesmo quando a proposição sai da listagem anual', async t => {
  const second = '<projeto docid="16371" numero="34" ano="2026" tipo="PEC" ementa="Ementa de controle" dataPublicacao="31/03/2026"/>';
  const firstListing = peList.replace('</projetos>', `${second}</projetos>`);
  const firstFetch = peFetch(t, { list: firstListing, failDetailOnce: '34' });
  const first = await source.collectPeSource(input, firstFetch.fetcher, { maxItems: 2 });
  assert.equal(first.events.filter(e => e.kind === 'proposal').length, 1);
  assert.ok(first.sourceCheckpoint);

  const nextFetch = peFetch(t);
  const resumed = await source.collectPeSource({ ...input, state: { sourceCheckpoint: first.sourceCheckpoint } }, nextFetch.fetcher, { maxItems: 1 });
  assert.ok(resumed.events.some(e => e.subjectId === '16371' && e.kind === 'proposal'));
  assert.ok(nextFetch.calls.some(call => new URL(call).searchParams.get('numero') === '34'));
});

test('PE processa candidatos acima de maxItems sem truncar a lista anual', async t => {
  const count = 101;
  const list = `<projetos>${Array.from({ length: count }, (_, index) => `<projeto docid="${16370 + index}" numero="${33 + index}" ano="2026" tipo="PEC" ementa="Ementa de controle" dataPublicacao="31/03/2026"/>`).join('')}</projetos>`;
  const { fetcher, calls } = peFetch(t, { list });
  const result = await source.collectPeSource(input, fetcher, { maxItems: count });
  assert.equal(result.events.filter(e => e.kind === 'proposal').length, count);
  assert.equal(calls.filter(call => new URL(call).searchParams.has('numero')).length, count);
  assert.doesNotMatch(result.warning, /candidatos|limite de proposições/i);
});
test('PE não trunca silenciosamente corpo acima de 80 mil caracteres', async t => {
  const longBody = 'expressão legislativa '.repeat(5_000);
  const detail = peDetail.replace('<materia>Expressão literal somente no corpo.</materia>', `<materia>${longBody}</materia>`);
  const result = await source.collectPeSource(input, peFetch(t, { detail }).fetcher);
  assert.ok(result.events.find(e => e.kind === 'proposal').body.length > 80_000);
  assert.doesNotMatch(result.warning, /truncado em 80\.000/i);
});

test('PE mantém detalhe sem texto na fila e recupera corpo quando sai da lista anual',async t=>{
 const missing=peDetail.replace('<materia>Expressão literal somente no corpo.</materia>','<materia></materia>').replace('<justificativa>Justificativa pública.</justificativa>','<justificativa></justificativa>');
 const first=await source.collectPeSource(input,peFetch(t,{detail:missing}).fetcher);
 assert.ok(JSON.parse(first.sourceCheckpoint).pending.length);
 const next=await source.collectPeSource({...input,state:{sourceCheckpoint:first.sourceCheckpoint}},peFetch(t,{list:'<projetos></projetos>'}).fetcher);
 assert.ok(next.events.some(e=>e.kind==='proposal'&&e.body.includes('Expressão literal somente no corpo')));
});

function pdf(text) {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let value = '%PDF-1.4\n'; const offsets = [];
  for (const [i, object] of objects.entries()) { offsets.push(Buffer.byteLength(value)); value += `${i + 1} 0 obj\n${object}\nendobj\n`; }
  const xref = Buffer.byteLength(value);
  value += `xref\n0 6\n0000000000 65535 f \n${offsets.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(value);
}
const AP = 'https://elegis.al.ap.leg.br';
const MT = 'https://www.al.mt.gov.br';
function htmlFixture(t, uf, options = {}) {
  t.mock.method(global, 'fetch', async () => { throw Error('Rede real proibida.'); });
  const origin = uf === 'AP' ? AP : MT, calls = [];
  const listPath = uf === 'AP' ? '/portal/proposicoes' : '/proposicao';
  const ids = options.ids || (uf === 'AP' ? ['111457', '111458'] : ['172857', '173607']);
  const pageSize = options.pageSize || 1;
  const pageCount = options.pageCount ?? (options.allInOne ? 1 : Math.ceil(ids.length / pageSize));
  const html = value => new Response(value, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  return { calls, fetcher: async (value, init) => {
    const u = new URL(value); calls.push(u.href); assert.equal(u.origin, origin); assert.equal(init.redirect, 'error');
    if (u.pathname === listPath) {
      if (options.failList) return new Response('', { status: 503 });
      if (options.maintenance) return html('<html><title>Serviço indisponível</title><body>Manutenção</body></html>');
      assert.equal(u.searchParams.get(uf === 'AP' ? 'ano' : 'almt_form_proposicao_search_proposicao[ano]'), '2026');
      const page = Number(u.searchParams.get('page'));
      assert.ok(page >= 1 && page <= Math.max(1, pageCount));
      const pageIds = options.allInOne ? ids : ids.slice((page - 1) * pageSize, page * pageSize);
      if (options.failSecond && page === 2) return new Response('', { status: 503 });
      if (options.allInOne) return html(uf === 'AP'
        ? `<h1>Proposições</h1><table><tbody>${ids.map(id => `<tr><td><a href="/portal/proposicao/${id}">Visualizar</a></td></tr>`).join('')}</tbody></table>`
        : `<title>Projetos em Tramitação</title>${ids.map(id => `<div id="collapse-group-${id}"></div>`).join('')}`);
      const links = page < pageCount ? `<a href="${listPath}?page=${page + 1}">${page + 1}</a>` : '';
      const empty = options.empty || !pageIds.length;
      if (uf === 'AP') return html(`<h1>Proposições</h1><table><thead><tr><th>Data</th><th>Proposição</th></tr></thead><tbody>${empty ? '<tr><td>Nenhuma proposição encontrada</td></tr>' : pageIds.map(id => `<tr><td>17/11/2026</td><td><a href="${AP}/portal/proposicao/${id}">Visualizar</a></td></tr>`).join('')}</tbody></table>${empty ? '' : links}`);
      return html(`<title>Projetos em Tramitação</title><form name="almt_form_proposicao_search_proposicao"></form>${empty ? '<p>Nenhum resultado encontrado</p>' : `${pageIds.map(id => `<div id="collapse-group-${id}"><turbo-frame id="proposicao-tramitacoes-${id}" src="/proposicao/${id}/tramitacoes"></turbo-frame></div>`).join('')}${links}`}`);
    }
    const id = u.pathname.match(uf === 'AP' ? /^\/portal\/proposicao\/(\d+)$/ : /^\/proposicao\/cpdoc\/(\d+)\/visualizar$/)?.[1];
    if (id) {
      if (options.failDetail) return new Response('', { status: 503 });
      const file = options.evilFile ? 'https://example.invalid/private.pdf' : uf === 'AP' ? '/storage/proposicoes/fixture.pdf' : '/storage/webdisco/cp/fixture.pdf';
      const link = options.noFile ? '' : `<a href="${file}">Abrir PDF</a>`;
      if (uf === 'AP') return html(`<section class="app"><h1>Projeto de Lei Ordinária nº 0176/26-AL</h1><p><strong>Ementa:</strong> Ementa pública.</p><p><strong>Data de Protocolo:</strong> 17/11/2026</p><p><strong>Texto Original:</strong>${link}</p><h2>Movimentação da proposição</h2><table><tbody><tr><td>25/11/2026</td><td>Enviado para Comissão: CCJ</td></tr><tr><td>24/11/2026</td><td>Lido em Sessão</td></tr></tbody></table></section><footer>Texto alheio que não deve virar corpo</footer>`);
      return html(`<title>Veto nº 1/2026 - Projeto em Tramitação</title><div class="card"><div class="card-body"><h4 class="text-justify">Ementa pública.</h4></div></div><turbo-frame id="proposicao-tramitacoes-${id}"><div class="mb-1">18/02/2026 - Lido: Sessão Ordinária</div><div class="mb-1">23/02/2026 - Na consultoria p/ despacho</div></turbo-frame><div class="card-body"><h4>Referências para conteúdo e justificativa da proposição</h4>${link}</div><footer>Texto alheio que não deve virar corpo</footer>`);
    }
    if (u.pathname.startsWith('/storage/')) {
      if (options.failPdf) return new Response('', { status: 404 });
      if (options.failPdfOnce && !options.failedPdf) { options.failedPdf = true; return new Response('', { status: 503 }); }
      return new Response(options.blankPdf ? pdf('123') : options.fakePdf ? '<html>CAPTCHA</html>' : pdf('Public body contains an exclusive legislative expression.'), { headers: { 'content-type': 'application/pdf' } });
    }
    throw Error(`URL inesperada: ${u.href}`);
  } };
}

for (const uf of ['AP', 'MT']) {
  const collector = (...args) => source[uf === 'AP' ? 'collectApSource' : 'collectMtSource'](...args);
  test(`${uf} duas páginas, artefato PDF e movimentos preservam origem e datas`, async t => {
    const { fetcher, calls } = htmlFixture(t, uf); const result = await collector(input, fetcher);
    assert.equal(result.status, 'partial'); assert.equal(result.events.length, 6);
    const proposal = result.events.find(e => e.kind === 'proposal');
    assert.equal(proposal.subjectId, uf === 'AP' ? '111457' : '172857');
    assert.match(proposal.body, /exclusive legislative expression/);
    assert.doesNotMatch(proposal.body, /Texto alheio/);
    assert.equal(proposal.evidence.capturedAt, input.now);
    assert.match(proposal.evidence.sourceUrl, /\/storage\//);
    assert.equal(proposal.evidence.contentSha256, createHash('sha256').update(Buffer.from(proposal.evidence.rawContentBase64, 'base64')).digest('hex'));
    const moves = result.events.filter(e => e.kind === 'movement');
    assert.ok(moves.every(e => e.sourceEventId.startsWith('movement:derived:') && e.occurredOn && !e.occurredAt));
    assert.equal(proposal.occurredOn, uf === 'AP' ? '2026-11-17' : undefined);
    assert.equal(calls.filter(x => new URL(x).pathname === (uf === 'AP' ? '/portal/proposicoes' : '/proposicao')).length, 2);
    assert.match(result.warning, /anual|tramitação/i); assert.match(result.warning, /identificador oficial/i);
  });
  test(`${uf} limite de página mantém checkpoint e retoma na página seguinte`, async t => {
    const { fetcher, calls } = htmlFixture(t, uf); const result = await collector(input, fetcher, { maxPages: 1, maxItems: 1 });
    assert.equal(result.events.length, 3); assert.match(result.warning, /limite|página/i);
    const checkpoint = JSON.parse(result.sourceCheckpoint);
    assert.equal(checkpoint.page, 2); assert.equal(checkpoint.pending.length, 0);
    assert.equal(calls.length, 3);
    const resumedFixture = htmlFixture(t, uf);
    const resumed = await collector({ ...input, state: { sourceCheckpoint: result.sourceCheckpoint } }, resumedFixture.fetcher, { maxPages: 1, maxItems: 1 });
    assert.ok(resumed.events.some(e => e.subjectId === (uf === 'AP' ? '111458' : '173607')));
    assert.equal(new URL(resumedFixture.calls.find(url => new URL(url).pathname === (uf === 'AP' ? '/portal/proposicoes' : '/proposicao'))).searchParams.get('page'), '2');
  });
  test(`${uf} limite de itens também é explícito na última página`, async t => {
    const result = await collector(input, htmlFixture(t, uf, { allInOne: true }).fetcher, { maxItems: 1 });
    assert.equal(result.events.length, 3); assert.match(result.warning, /limite|fila/i);
  });
  test(`${uf} falha da segunda página preserva a primeira com aviso`, async t => {
    const result = await collector(input, htmlFixture(t, uf, { failSecond: true }).fetcher);
    assert.equal(result.events.length, 3); assert.match(result.warning, /interrompida/i);
    assert.equal(JSON.parse(result.sourceCheckpoint).page, 2);
  });
  for (const [name, options] of [['lista vazia', { empty: true }], ['falha do detalhe', { failDetail: true }]]) {
    test(`${uf} ${name} permanece explicitamente parcial`, async t => {
      const result = await collector(input, htmlFixture(t, uf, options).fetcher);
      assert.equal(result.status, 'partial'); assert.deepEqual(result.events, []);
    });
  }
  for (const options of [{ failList: true }, { maintenance: true }]) test(`${uf} falha de fonte não é vazio: ${JSON.stringify(options)}`, async t => {
    const result = await collector(input, htmlFixture(t, uf, options).fetcher);
    assert.equal(result.status, 'error'); assert.deepEqual(result.events, []);
  });
  for (const options of [{ noFile: true }, { evilFile: true }, { failPdf: true }, { fakePdf: true }, { blankPdf: true }]) test(`${uf} documento não comprovado mantém somente ementa e histórico: ${JSON.stringify(options)}`, async t => {
    const { fetcher, calls } = htmlFixture(t, uf, options); const result = await collector(input, fetcher);
    assert.equal(result.status, 'partial'); assert.equal(result.events[0].body, '');
    assert.ok(result.events.some(e => e.kind === 'movement'));
    assert.match(result.warning, /documento|PDF|artefato|texto/i);
    assert.ok(calls.every(x => !x.includes('example.invalid')));
    assert.ok(JSON.parse(result.sourceCheckpoint).pending.length,'documento ainda não comprovado permanece recuperável pelo detalhe');
  });
  test(`${uf} retém tarefa de PDF falha mesmo quando a proposição some da lista`, async t => {
    const firstFetch = htmlFixture(t, uf, { ids: [uf === 'AP' ? '111457' : '172857'], allInOne: true, failPdfOnce: true });
    const first = await collector(input, firstFetch.fetcher);
    assert.equal(first.events.find(e => e.kind === 'proposal').body, '');
    assert.ok(JSON.parse(first.sourceCheckpoint).pending.some(task => task.id === `proposal:${uf === 'AP' ? '111457' : '172857'}`));

    const nextFetch = htmlFixture(t, uf, { ids: [], empty: true });
    const resumed = await collector({ ...input, state: { sourceCheckpoint: first.sourceCheckpoint } }, nextFetch.fetcher);
    assert.match(resumed.events.find(e => e.kind === 'proposal').body, /exclusive legislative expression/);
  });
  test(`${uf} lê mais de cem itens sem truncar tarefas`, async t => {
    const firstId = uf === 'AP' ? 111457 : 172857;
    const ids = Array.from({ length: 101 }, (_, index) => String(firstId + index));
    const { fetcher } = htmlFixture(t, uf, { ids, allInOne: true });
    const result = await collector(input, fetcher, { maxItems: 101 });
    assert.equal(result.events.filter(e => e.kind === 'proposal').length, 101);
    assert.equal(result.sourceCheckpoint, '2026-11-25');
  });
  test(`${uf} enumera mais de dez páginas e não fixa o teto em dez`, async t => {
    const firstId = uf === 'AP' ? 111457 : 172857;
    const ids = Array.from({ length: 11 }, (_, index) => String(firstId + index));
    const { fetcher, calls } = htmlFixture(t, uf, { ids });
    const result = await collector(input, fetcher, { maxPages: 11, maxItems: 11 });
    assert.equal(calls.filter(url => new URL(url).pathname === (uf === 'AP' ? '/portal/proposicoes' : '/proposicao')).length, 11);
    assert.equal(result.events.filter(e => e.kind === 'proposal').length, 11);
  });
}
