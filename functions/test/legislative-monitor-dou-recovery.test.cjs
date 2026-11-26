const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectDouSource } = require('../lib/legislative-monitor-sources');

function fixture({ failDays = new Set(), failArticle = false, excludedAct = false } = {}) {
  const days = new Set();
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/leiturajornal') {
      const date = parsed.searchParams.get('data');
      const day = date.split('-').reverse().join('-');
      days.add(day);
      if (failDays.has(day)) return new Response('indisponível', { status: 503 });
      const extra = parsed.searchParams.get('secao') === 'do1e';
      const params = { dateUrl: date, section: extra ? 'DO1E' : 'DO1', typeNormDay: { DO1E: false }, jsonArray: extra ? [] : [{
        urlTitle: `medida-provisoria-${day.replaceAll('-', '')}`, pubName: 'DO1', pubDate: date.replaceAll('-', '/'),
        editionNumber: '222', numberPage: '1', artType: excludedAct ? 'Portaria' : 'Medida Provisória', hierarchyList: [excludedAct ? 'Ministério da Saúde' : 'Atos do Poder Executivo'],
      }] };
      return new Response(`<script id="params">${JSON.stringify(params)}</script>`, { headers: { 'content-type': 'text/html' } });
    }
    if (failArticle && parsed.pathname.endsWith('20261120')) return new Response('indisponível', { status: 503 });
    return new Response(excludedAct ? '<div class="texto-dou"><p class="identifica">Portaria fictícia</p><p class="ementa">Nomeia servidor fictício.</p></div>' : '<div class="texto-dou"><p class="identifica">Medida provisória fictícia</p><p>Conteúdo normativo de teste.</p></div>', { headers: { 'content-type': 'text/html' } });
  };
  return { fetcher, days };
}
const now = '2026-11-25T14:00:00Z';
const baselineAt = '2026-11-20T12:00:00Z';

test('DOU indisponível usa catálogo certificado independente como evidência, sem fabricar ato por edição', async () => {
  const html = value => new Response(value, { headers: { 'content-type': 'text/html' } });
  const result = await collectDouSource({ now, state: { baselineAt: now } }, async input => {
    const u = new URL(input);
    if (u.pathname === '/leiturajornal') return new Response('', { status: 502 });
    assert.equal(u.origin, 'https://pesquisa.in.gov.br');
    if (u.pathname.endsWith('start.action')) return html('<form action="/imprensa/core/jornalList.action"><label><input name="edicao.jornal" value="515,600">DOU1</label></form>');
    return html('Nenhum registro encontrado para a pesquisa');
  });
  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 0);
  assert.equal(result.documents.length, 1);
  const checkpoint = JSON.parse(result.sourceCheckpoint);
  assert.equal(checkpoint.certified.version, 1);
  assert.ok(checkpoint.recovery.retryDays.includes('2026-11-25'), 'evidência de catálogo não resolve o índice de atos');
});

test('DOU checkpoint corrompido não é reiniciado silenciosamente', async () => {
  let calls = 0; const f = fixture();
  const result = await collectDouSource({ now, state: { baselineAt, sourceCheckpoint: '{' } }, async(...args) => { calls++; return f.fetcher(...args); });
  assert.equal(result.status, 'error'); assert.equal(calls, 0);
});

test('DOU recupera uma data antiga além dos dois dias recentes e persiste a próxima data', async () => {
  const f = fixture();
  const result = await collectDouSource({ now, state: { baselineAt } }, f.fetcher);
  assert.deepEqual([...f.days].sort(), ['2026-11-20', '2026-11-24', '2026-11-25']);
  assert.equal(JSON.parse(result.sourceCheckpoint).recovery.nextDay, '2026-11-21');
  assert.match(result.warning, /recupera|retomad/i);
});

test('falha numa data antiga fica pendente sem impedir a recuperação das datas seguintes', async () => {
  const f = fixture({ failDays: new Set(['2026-11-21']) });
  let state = { baselineAt };
  const observedDays = new Set();
  for (let attempt = 0; attempt < 7; attempt++) {
    const result = await collectDouSource({ now, state }, f.fetcher);
    for (const event of result.events) observedDays.add(event.occurredOn);
    state = { ...state, sourceCheckpoint: result.sourceCheckpoint };
  }
  assert.ok(observedDays.has('2026-11-22'));
  assert.ok(observedDays.has('2026-11-23'));
  assert.deepEqual(JSON.parse(state.sourceCheckpoint).recovery.retryDays, ['2026-11-21']);
});

test('DOU mantém a data pendente quando o índice responde mas o corpo do ato falha', async () => {
  const f = fixture({ failArticle: true });
  const result = await collectDouSource({ now, state: { baselineAt } }, f.fetcher);
  assert.ok(JSON.parse(result.sourceCheckpoint).recovery.retryDays.includes('2026-11-20'));
  assert.ok(result.events.some(event => event.occurredOn === '2026-11-25'));
});

test('ato com texto legível que comprova exclusão do recorte não vira falha permanente de leitura', async () => {
  const f = fixture({ excludedAct: true });
  const result = await collectDouSource({ now, state: { baselineAt } }, f.fetcher);
  assert.deepEqual(JSON.parse(result.sourceCheckpoint).recovery.retryDays, []);
  assert.equal(result.events.length, 0);
});

test('resposta com tamanho declarado excessivo é recusada antes de consumir o corpo', async () => {
  let consumed = false;
  const result = await collectDouSource({ now }, async () => {
    const response = new Response('corpo não deve ser lido', { headers: { 'content-length': '15000001' } });
    response.arrayBuffer = async () => { consumed = true; return Buffer.from('corpo'); };
    return response;
  });
  assert.equal(result.status, 'error');
  assert.equal(consumed, false);
});

test('corpo sem Content-Length é interrompido no limite durante a leitura', async () => {
  const reads = []; let cancellations = 0;
  const result = await collectDouSource({ now }, async () => {
    const position = reads.push(0) - 1;
    return new Response(new ReadableStream({
      pull(controller) {
        reads[position]++;
        if (reads[position] <= 20) controller.enqueue(new Uint8Array(1_000_000)); else controller.close();
      },
      cancel() { cancellations++; },
    }, { highWaterMark: 0 }));
  });
  assert.equal(result.status, 'error');
  assert.ok(reads.every(count => count <= 16));
  assert.equal(cancellations, reads.length, 'todas as respostas abertas, inclusive a alternativa, precisam ser canceladas');
});
