const {test} = require('node:test');
const assert = require('node:assert/strict');
const {initializeApp} = require('firebase-admin/app');
initializeApp({projectId:'demo-legislative-author'});
const {researchTopic} = require('../lib/legislative-research');

test('autor digitado filtra Câmara na fonte e Senado pelo campo oficial de autoria', async () => {
  const original = global.fetch;
  const urls = [];
  global.fetch = async value => {
    const url = new URL(String(value));
    urls.push(url);
    if (url.hostname === 'dadosabertos.camara.leg.br') return new Response(JSON.stringify({dados:[
      {id:1,siglaTipo:'PL',numero:1,ano:2026,ementa:'Saúde escolar',dataApresentacao:'2026-12-01T10:00:00',statusProposicao:{siglaOrgao:'CSSF'}},
    ],links:[]}));
    if (url.pathname.endsWith('/processo')) return new Response(JSON.stringify([
      {id:2,identificacao:'PL 2/2026',ementa:'Saúde escolar',autoria:'João Ávila'},
      {id:4,identificacao:'PL 4/2026',ementa:'Saúde escolar',autoria:'João Ávila ' + 'e outros autores '.repeat(100)},
      {id:3,identificacao:'PL 3/2026',ementa:'Saúde escolar',autoria:'Outra pessoa'},
    ]));
    throw Error('URL oficial inesperada');
  };
  try {
    const result = await researchTopic('saúde',' joao avila ');
    assert.equal(urls.find(url => url.hostname === 'dadosabertos.camara.leg.br').searchParams.get('autor'),'"joao avila"');
    assert.equal(result.author,'joao avila');
    assert.equal(result.rows[0].date,'2026-12-01');
    assert.equal(result.rows[0].organ,'CSSF');
    assert.deepEqual(result.rows.map(row => row.id),['camara-1','senado-2','senado-4']);
    assert.equal(result.rows[1].author,'João Ávila');
    assert.equal(result.rows[2].author.length,500);
    assert.equal(result.sources[1].status,'ok');
    urls.length = 0;
    const byAuthor = await researchTopic(undefined,'João Ávila');
    const cameraUrl = urls.find(url => url.hostname === 'dadosabertos.camara.leg.br');
    const senateUrl = urls.find(url => url.pathname.endsWith('/processo'));
    assert.equal(cameraUrl.searchParams.has('keywords'),false);
    assert.equal(cameraUrl.searchParams.get('autor'),'"João Ávila"');
    assert.equal(senateUrl.searchParams.has('termo'),false);
    assert.equal(senateUrl.searchParams.get('autor'),'João Ávila');
    assert.equal(byAuthor.topic,'');
    assert.deepEqual(byAuthor.rows.map(row => row.id),['camara-1','senado-2','senado-4']);
  } finally { global.fetch = original; }
});

test('autor respeita somente as fontes e datas escolhidas', async () => {
  const original = global.fetch, urls=[];
  global.fetch = async value => { urls.push(new URL(String(value))); return new Response(JSON.stringify({dados:[],links:[]})); };
  try {
    const result = await researchTopic(undefined,'Maria Silva',{sourceIds:['camara'],start:'2026-12-01',end:'2026-12-17'});
    assert.equal(urls.length,1);
    assert.equal(urls[0].searchParams.get('dataApresentacaoInicio'),'2026-12-01');
    assert.equal(urls[0].searchParams.get('dataApresentacaoFim'),'2026-12-17');
    assert.deepEqual(result.sources.map(row=>row.source),['Câmara']);
  } finally { global.fetch=original; }
});

test('fontes selecionadas reutilizam os leitores com o intervalo exato e conservam a natureza da evidência', async () => {
  const {researchSelectedSources}=require('../lib/legislative-research-selection');
  const selection={sourceIds:['camara-comissoes','dou'],start:'2026-11-01',end:'2026-11-07'};
  const result=await researchSelectedSources('Saúde',undefined,selection,async (config,options)=>{
    assert.deepEqual(config.sourceIds,selection.sourceIds); assert.deepEqual(options.range,selection);
    return {checkedAt:'2026-12-17T12:00:00Z',rows:[
      {id:'m1',source:'camara',kind:'movement',title:'Tramitação',summary:'Saúde',status:'Em comissão',url:'https://www.camara.leg.br/propostas-legislativas/1'},
      {id:'p1',source:'dou',kind:'publication',date:'2026-12-09',organ:'Ministério da Saúde',title:'Portaria',summary:'Saúde',status:'Conferir',url:'https://www.in.gov.br/portaria'}],sources:[{source:'camara',status:'partial',message:'Limite atingido'},{source:'dou',status:'ok',message:'Recorte consultado'}]};
  });
  assert.deepEqual(result.rows.map(row=>row.kind),['movimentacao','publicacao']);
  assert.equal(result.rows[1].date,'2026-12-09');
  assert.equal(result.rows[1].organ,'Ministério da Saúde');
  assert.equal(result.sources[0].status,'partial');
});


test('tema em Câmara e Senado usa filtros do catálogo sem carregar documentos do monitor', async () => {
  const {researchSelectedSources}=require('../lib/legislative-research-selection');
  const selection={sourceIds:['camara','senado'],start:'2026-12-11',end:'2026-12-17'};
  let calls=0;
  const result=await researchSelectedSources('bolsa familia',undefined,selection,async()=>{throw Error('Não deve executar monitor');},async(topic,author,filters)=>{
    calls++; assert.equal(topic,'bolsa familia'); assert.equal(author,undefined); assert.deepEqual(filters,selection);
    return {topic,checkedAt:'2026-12-17T12:00:00Z',rows:[],sources:[{source:'Câmara',status:'ok',message:'Recorte consultado'}],limits:'Sem registros no período'};
  });
  assert.equal(calls,1); assert.equal(result.sources[0].status,'ok');
});

test('seleção mista consulta casas federais e outras fontes sem ampliar a seleção', async () => {
  const {researchSelectedSources}=require('../lib/legislative-research-selection');
  const selection={sourceIds:['camara','dou'],start:'2026-12-11',end:'2026-12-17'};
  const result=await researchSelectedSources('saúde',undefined,selection,async(config,options)=>{
    assert.deepEqual(config.sourceIds,['dou']); assert.deepEqual(options.range,selection);
    return {checkedAt:'2026-12-17T12:00:00Z',rows:[],sources:[{source:'dou',status:'partial',message:'Limite de leitura'}]};
  },async(topic,author,filters)=>{
    assert.deepEqual(filters.sourceIds,['camara']);
    return {topic,checkedAt:'2026-12-17T12:00:00Z',rows:[],sources:[{source:'Câmara',status:'ok',message:'Recorte consultado'}],limits:'Recorte'};
  });
  assert.deepEqual(result.sources.map(source=>source.status),['ok','partial']);
});
