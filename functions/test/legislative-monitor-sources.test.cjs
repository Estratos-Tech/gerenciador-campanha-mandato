const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildLegislativeSources, collectCamaraSource, collectDouSource, collectSaplSource } = require('../lib/legislative-monitor-sources');

test('piloto Executivo segue as UFs selecionadas sem expandir para outros estados', () => {
  const ids = ufs => buildLegislativeSources(ufs).sources.map(source => source.id);
  assert.ok(ids(['SP']).includes('executivo-sp'));
  assert.ok(ids(['DF']).includes('executivo-df'));
  assert.equal(ids(['MG']).some(id => id.startsWith('executivo-')), false);
  assert.equal(ids([]).some(id => id.startsWith('executivo-')), false);
  assert.equal(ids(['SP', 'sp']).filter(id => id === 'executivo-sp').length, 1);
  assert.equal(ids(['DF', 'df']).filter(id => id === 'executivo-df').length, 1);
});

function response(data, contentType = 'application/json') {
  return new Response(contentType === 'application/json' ? JSON.stringify(data) : data, {
    status: 200,
    headers: { 'content-type': contentType },
  });
}

test('SAPL aplica o teto histórico nas listas de proposições e tramitações', async () => {
  const calls = [];
  await collectSaplSource('AC', { now: '2026-12-01T18:00:00Z', queryThroughDay: '2026-11-26', state: { baselineAt: '2026-11-24T00:00:00-03:00' } }, async url => {
    calls.push(new URL(url)); return response({ count: 0, next: null, results: [] });
  });
  assert.ok(calls.some(url => url.searchParams.get('data_tramitacao__lte') === '2026-11-26'));
  assert.ok(calls.some(url => url.searchParams.get('data_apresentacao__lte') === '2026-11-26'));
});

test('Câmara preserva inteiro teor e duas ocorrências distintas por proposição', async () => {
  const calls = [];
  const fakeFetch = async url => {
    const parsed = new URL(url);
    calls.push(parsed.pathname);
    if (parsed.pathname === '/api/v2/proposicoes') return response({
      dados: [{ id: 2487262, siglaTipo: 'PL', numero: 2338, ano: 2023, ementa: 'Ementa sem o termo', uri: 'https://dadosabertos.camara.leg.br/api/v2/proposicoes/2487262' }],
      links: [],
    });
    if (parsed.pathname === '/api/v2/proposicoes/2487262') return response({
      dados: { id: 2487262, siglaTipo: 'PL', numero: 2338, ano: 2023, dataApresentacao: '2026-11-25T12:10:00', ementa: 'Ementa sem o termo', texto: 'Inteiro teor trata de mineração de textos e dados.', urlInteiroTeor: null },
    });
    if (parsed.pathname === '/api/v2/proposicoes/2487262/tramitacoes') {
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      return response({
      dados: [
        { sequencia: 4, dataHora: '2026-11-25T12:20:00', descricaoTramitacao: 'Distribuído para comissão' },
        { sequencia: 5, dataHora: '2026-11-25T12:40:00', descricaoTramitacao: 'Designado relator' },
      ],
      links: [],
      });
    }
    throw Error(`Rota inesperada ${parsed.href}`);
  };
  const result = await collectCamaraSource({
    state: { baselineAt: '2026-11-25T12:00:00.000Z', lastSuccessAt: '2026-11-25T16:00:00.000Z' },
    now: '2026-11-25T17:00:00.000Z',
  }, fakeFetch);
  assert.equal(result.status, 'ok');
  assert.equal(result.events.length, 3);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['proposal:2487262', 'movement:4', 'movement:5']);
  assert.ok(result.events.every(event => event.body.includes('mineração de textos e dados')));
  assert.ok(calls.includes('/api/v2/proposicoes/2487262/tramitacoes'));
});

test('DOU lê as edições regular e extra, conserva artigo bruto e sinaliza paginação pendente', async () => {
  const now = '2026-11-25T14:00:00.000Z';
  const fakeFetch = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/leiturajornal') {
      const section = parsed.searchParams.get('secao');
      const params = {
        dateUrl: '25-11-2026',
        section: 'DO1,DO1E',
        typeNormDay: { DO1E: true },
        jsonArray: [{ urlTitle: `/web/dou/-/portaria-teste-123456789`, pubName: section === 'do1' ? 'DO1' : 'DO1E', artType: 'Portaria', hierarchyList: ['Ministério da Saúde'], pubDate: '25/11/2026', editionNumber: section === 'do1' ? '222' : '222-A', numberPage: '1' }],
      };
      return response(`<script id="params">${JSON.stringify(params)}</script>`, 'text/html');
    }
    if (parsed.pathname.includes('/web/dou/-/')) return response('<div class="texto-dou"><p class="identifica">Portaria</p><p class="ementa">Estabelece critérios de orçamento e saúde.</p><p>Art. 1º O SUS aplica a norma.</p></div>', 'text/html');
    throw Error(`Rota inesperada ${parsed.href}`);
  };
  const result = await collectDouSource({ now }, fakeFetch);
  assert.equal(result.status, 'partial');
  assert.match(result.warning, /pagina/i);
  assert.equal(result.events.length, 2);
  assert.ok(result.events.every(event => event.kind === 'publication'));
  assert.ok(result.events.every(event => Buffer.from(event.evidence.rawContentBase64, 'base64').includes(Buffer.from('texto-dou'))));
});

test('SAPL relaciona movimento à proposição e inclui o inteiro teor no corpo consultável', async () => {
  const fakeFetch = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/materia/materialegislativa/') return response({ results: [], next: null });
    if (parsed.pathname === '/api/materia/tramitacao/') return response({ results: [
      { id: 110237, materia: { id: 18715, url: 'https://sapl.al.ac.leg.br/api/materia/materialegislativa/18715/' }, data_tramitacao: '2026-11-25', descricao: 'Distribuída à comissão' },
    ], next: null });
    if (parsed.pathname === '/api/materia/materialegislativa/18715/') return response({
      id: 18715, tipo: 'Projeto de Lei', numero: 1, ano: 2026, ementa: 'Ementa sem termo', texto_original: 'Texto integral sobre orçamento e saúde.', url: 'https://sapl.al.ac.leg.br/materia/18715',
    });
    throw Error(`Rota inesperada ${parsed.href}`);
  };
  const result = await collectSaplSource('AC', { now: '2026-11-25T13:00:00.000Z' }, fakeFetch);
  assert.equal(result.status, 'ok');
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].sourceEventId, 'movement:110237');
  assert.equal(result.events[0].subjectId, '18715');
  assert.match(result.events[0].body, /orçamento e saúde/i);
});

test('registra fontes legislativas e piloto Executivo, sem duplicar seleções', () => {
  const setup = buildLegislativeSources('AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO sp AC'.split(' '));
  const configured = new Set(setup.sources.map(source => source.id));
  assert.ok(configured.has('camara'));
  assert.ok(configured.has('dou'));
  assert.ok(configured.has('senado'));
  assert.ok(configured.has('camara-comissoes'));
  assert.ok(configured.has('senado-comissoes'));
  for (const id of ['rn', 'ales-es', 'almg-mg', 'cldf', 'alba', 'alese', 'ap', 'ce', 'alego', 'diario-ms', 'mt', 'pe', 'diario-pr', 'pa', 'sc', 'sp', 'diario-ma', 'assembleia-rs', 'rj']) assert.ok(configured.has(id), id);
  assert.deepEqual(setup.unsupportedStateUfs, []);
  assert.deepEqual(setup.unconfiguredSourceIds, []);
  assert.equal(configured.size, 5 + 27 + 2);
  assert.equal(setup.sources.length, configured.size);
});

test('SAPL percorre páginas de array sem link e coleta proposições sem movimento', async () => {
  const visited = [];
  const fakeFetch = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/materia/tramitacao/') return response([]);
    if (parsed.pathname === '/api/materia/materialegislativa/') {
      const page = Number(parsed.searchParams.get('page') || 1);
      visited.push(page);
      assert.equal(parsed.searchParams.get('data_apresentacao__gte'), '2026-11-23');
      const id = { 1: 20028, 2: 20016 }[page];
      if (!id) return new Response(JSON.stringify({ detail: 'Página inválida.' }), { status: 404 });
      return response([{ id, data_apresentacao: '2026-11-25' }]);
    }
    const id = Number(parsed.pathname.match(/(20028|20016)\/$/)?.[1]);
    if (!id) throw Error('Detalhe inesperado');
    return response({ id, numero: 12, ano: 2026, data_apresentacao: '2026-11-25',
      ementa: 'Ementa', texto_original: 'Inteiro teor sobre saúde mental.' });
  };
  const result = await collectSaplSource('AC', {
    state: { baselineAt: '2026-11-24T12:00:00.000Z' }, now: '2026-11-25T14:00:00.000Z',
  }, fakeFetch);
  assert.equal(result.status, 'ok');
  assert.deepEqual(visited, [1, 2, 3]);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['proposal:20028','proposal:20016']);
  assert.ok(result.events.every(event => event.occurredOn === '2026-11-25' && !event.occurredAt));
  assert.ok(result.events.every(event => /saúde mental/i.test(event.body)));
});

test('Câmara preserva data civil sem atribuir hora oficial', async () => {
  const result = await collectCamaraSource({
    now: '2026-11-26T14:00:00Z', state: { baselineAt: '2026-11-25T12:00:00Z' },
  }, async url => {
    const { pathname } = new URL(url);
    if (pathname === '/api/v2/proposicoes') return response({ dados: [{ id: 123 }], links: [] });
    if (pathname.endsWith('/tramitacoes')) return response({ dados: [{ sequencia: 1, data: '2026-11-26', descricao: 'Despacho' }] });
    return response({ dados: { id: 123, siglaTipo: 'PL', numero: 1, ano: 2026, dataApresentacao: '2026-11-26', texto: 'Corpo oficial' } });
  });
  assert.equal(result.events.length, 2);
  for (const event of result.events) {
    assert.equal(event.occurredOn, '2026-11-26');
    assert.equal(event.occurredAt, undefined);
  }
});

test('SAPL consulta por HTTPS o link HTTP do mesmo host oficial e preserva a origem recebida', async () => {
  const rawUrl = 'http://sapl.al.al.leg.br/media/materia/2026/42/texto.html';
  const calls = [];
  const result = await collectSaplSource('AL', { now: '2026-11-26T14:00:00Z' }, async url => {
    const parsed = new URL(url); calls.push(parsed.href);
    if (parsed.pathname === '/api/materia/tramitacao/') return response({ results: [] });
    if (parsed.pathname === '/api/materia/materialegislativa/') return response({ results: [{ id: 42, data_apresentacao: '2026-11-25' }] });
    if (parsed.pathname === '/api/materia/materialegislativa/42/') return response({ id: 42, data_apresentacao: '2026-11-25', texto_original: rawUrl });
    assert.equal(parsed.href, rawUrl.replace('http:', 'https:'));
    return new Response('<html><body>Texto oficial sobre saúde mental.</body></html>', { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.status, 'ok');
  assert.match(result.events[0].body, /saúde mental/);
  assert.equal(result.events[0].evidence.sourceUrl, rawUrl.replace('http:', 'https:'));
  assert.equal(result.events[0].rawPayload.detail.texto_original, rawUrl);
  assert.ok(calls.every(url => url.startsWith('https://sapl.al.al.leg.br/')));
});

test('SAPL não busca arquivos de outro host, com credenciais ou com porta HTTP divergente', async () => {
  for (const rawUrl of ['http://externo.example.invalid/texto.pdf', 'http://sapl.al.al.leg.br:443/texto.pdf', 'https://usuario@' + 'sapl.al.al.leg.br/texto.pdf']) {
    const fileCalls = [];
    const result = await collectSaplSource('AL', { now: '2026-11-26T14:00:00Z' }, async url => {
      const parsed = new URL(url);
      if (!parsed.pathname.startsWith('/api/')) fileCalls.push(parsed.href);
      assert.equal(parsed.origin, 'https://sapl.al.al.leg.br');
      assert.ok(parsed.pathname.startsWith('/api/'), 'nenhuma busca de arquivo fora do contrato');
      if (parsed.pathname === '/api/materia/tramitacao/') return response({ results: [] });
      if (parsed.pathname === '/api/materia/materialegislativa/') return response({ results: [{ id: 42 }] });
      return response({ id: 42, data_apresentacao: '2026-11-25', texto_original: rawUrl });
    });
    assert.equal(result.status, 'partial');
    assert.equal(result.events[0].body, '');
    assert.deepEqual(fileCalls, [], 'URL recusada não pode alcançar o transporte');
  }
});

test('SAPL não confirma lista completa quando count anuncia registros sem continuação', async () => {
  const result = await collectSaplSource('AC', { now: '2026-11-26T14:00:00Z' }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/materia/tramitacao/') return response({ count: 0, results: [] });
    if (parsed.pathname === '/api/materia/materialegislativa/') return response({ count: 2, next: null, results: [{ id: 123, data_apresentacao: '2026-11-26' }] });
    return response({ id: 123, data_apresentacao: '2026-11-26', ementa: 'Saúde', texto: 'Inteiro teor oficial de teste.' });
  });
  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 1);
  assert.match(result.warning, /total|continua|complet/i);
});

test('SAPL vazio com count positivo permanece parcial, preservando a distinção de ausência', async () => {
  const result = await collectSaplSource('AC', { now: '2026-11-26T14:00:00Z' }, async () => response({ count: 3, next: null, results: [] }));
  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 0);
});

test('SAPL retoma a página 51 sem reiniciar e conserva PDF falho fora da listagem seguinte',async()=>{
 const visited=[];let fail=true;
 const f=async url=>{const u=new URL(url);if(u.pathname.endsWith('/tramitacao/'))return response({count:0,results:[],next:null});
  if(u.pathname==='/api/materia/materialegislativa/'){if(u.searchParams.get('data_apresentacao__gte')==='2026-11-26')return response({count:0,results:[],next:null});const p=Number(u.searchParams.get('page')||1);visited.push(p);return response({count:51,results:[{id:p,data_apresentacao:'2026-11-25'}],next:p<51?`https://sapl.al.ac.leg.br/api/materia/materialegislativa/?page=${p+1}`:null});}
  if(u.pathname.endsWith('/texto.pdf'))return fail?new Response('',{status:503}):response('<html><body>Texto recuperado de orçamento.</body></html>','text/html');
  const id=Number(u.pathname.match(/\/(\d+)\/$/)?.[1]);return response({id,ementa:'Ementa',data_apresentacao:'2026-11-25',texto_original:id===1?'https://sapl.al.ac.leg.br/media/texto.pdf':'Corpo de teste'});
 };
 const now='2026-11-26T15:00:00Z',first=await collectSaplSource('AC',{now},f);assert.ok(first.sourceCheckpoint);assert.ok(!visited.includes(51));
 fail=false;visited.length=0;const next=await collectSaplSource('AC',{now,state:{sourceCheckpoint:first.sourceCheckpoint}},f);
 assert.ok(visited.includes(51));assert.ok(!visited.includes(1));assert.ok(next.events.some(e=>e.subjectId==='1'&&e.body.includes('Texto recuperado')));
});

test('SAPL consulta novidades do dia enquanto o histórico ainda tem páginas pendentes',async()=>{
 const now='2026-11-26T15:00:00Z';let currentCalls=0;
 const f=async url=>{const u=new URL(url);if(u.pathname.endsWith('/tramitacao/'))return response({count:0,results:[],next:null});
  if(u.pathname==='/api/materia/materialegislativa/'){
   if(u.searchParams.get('data_apresentacao__gte')==='2026-11-26'){currentCalls++;return response({count:1,results:[{id:9000,data_apresentacao:'2026-11-26'}],next:null});}
   const p=Number(u.searchParams.get('page')||1);return response({count:200,results:[{id:p,data_apresentacao:'2026-11-25'}],next:`https://sapl.al.ac.leg.br/api/materia/materialegislativa/?page=${p+1}`});
  }
  const id=Number(u.pathname.match(/\/(\d+)\/$/)[1]);return response({id,ementa:'Ementa',data_apresentacao:id===9000?'2026-11-26':'2026-11-25',texto:'Corpo integral SUS'});
 };
 const first=await collectSaplSource('AC',{now},f),next=await collectSaplSource('AC',{now,state:{sourceCheckpoint:first.sourceCheckpoint}},f);
 assert.ok(currentCalls>0);assert.ok(next.events.some(e=>e.subjectId==='9000'));
});

test('continuação SAPL fora da origem é retida sem perder o registro positivo da página confirmada',async()=>{
 const r=await collectSaplSource('AC',{now:'2026-11-26T15:00:00Z'},async url=>{const u=new URL(url);assert.equal(u.origin,'https://sapl.al.ac.leg.br');if(u.pathname.endsWith('/tramitacao/'))return response({count:0,results:[],next:null});if(u.pathname==='/api/materia/materialegislativa/')return response({count:2,results:[{id:12,data_apresentacao:'2026-11-26'}],next:'https://example.invalid/outro'});return response({id:12,data_apresentacao:'2026-11-26',ementa:'Ementa',texto:'Corpo do SUS'});});
 assert.equal(r.status,'partial');assert.equal(r.events.length,1);assert.match(r.warning,/continua|origem/i);assert.equal(JSON.parse(r.sourceCheckpoint).lists.proposals.complete,false);
});

test('SAPL mantém o filtro temporal quando o link oficial de continuação omite esse parâmetro',async()=>{
 const r=await collectSaplSource('AC',{now:'2026-11-26T15:00:00Z',state:{baselineAt:'2026-11-24T12:00:00Z'}},async url=>{const u=new URL(url);if(u.pathname.endsWith('/tramitacao/'))return response({count:0,results:[],next:null});if(u.pathname==='/api/materia/materialegislativa/'){const p=Number(u.searchParams.get('page')||1);return response({count:u.searchParams.get('data_apresentacao__gte')==='2026-11-23'?2:100,results:[{id:p}],next:p===1?'https://sapl.al.ac.leg.br/api/materia/materialegislativa/?page=2':null});}const id=Number(u.pathname.match(/\/(\d+)\/$/)[1]);return response({id,data_apresentacao:'2026-11-25',ementa:'Ementa',texto:'Corpo integral'});});
 assert.equal(r.events.length,2);assert.equal(r.status,'ok');
});
