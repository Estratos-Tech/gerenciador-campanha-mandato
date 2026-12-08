const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectCamaraSource } = require(process.env.MANDATO_CAMARA_TEST_MODULE || '../lib/legislative-monitor-camara');

const API = 'https://dadosabertos.camara.leg.br/api/v2';
const BASELINE = { baselineAt: '2026-11-25T12:00:00.000Z', lastSuccessAt: '2026-11-25T16:00:00.000Z' };
const NOW = '2026-11-25T17:00:00.000Z';
const LATER_NOW = '2026-11-26T03:00:00.000Z';

test('runtime continua OCR de 31 páginas mesmo sem correspondência nos três primeiros lotes', async t=>{
 const {syntheticScannedPdf}=require('./official-pdf-fixtures.cjs');
 const {createOfficialSourceSearch}=require('../lib/official-source-search');
 const ocr=require('../lib/official-pdf-ocr');
 t.mock.method(ocr,'createOfficialPdfOcrSession',()=>{let count=0;return{
  async recognizePage(_parser,number){if(count++>=8)return{status:'page-budget'};return{status:'recognized',text:number===31?'achadoFinal':'conteudo comum',confidence:95,modelSha256:'a'.repeat(64)};},
  async close(){}
 }});
 const fetcher=async input=>{
  const u=new URL(input);
  if(u.pathname==='/api/v2/proposicoes')return list([{id:101}]);
  if(u.pathname.endsWith('/tramitacoes'))return list([]);
  if(u.pathname.endsWith('.pdf'))return new Response(syntheticScannedPdf('SAUDE SUS',31),{headers:{'content-type':'application/pdf'}});
  return response({dados:{...proposal(101,'2026-11-25T14:00'),texto:'',urlInteiroTeor:'https://www.camara.leg.br/inteiro.pdf'}});
 };
 const service=createOfficialSourceSearch({now:()=>NOW,sources:[{id:'camara',collect:input=>collectCamaraSource(input,fetcher)}]});
 const query={sourceId:'camara',start:'2026-11-24',end:'2026-11-25',terms:['achadoFinal']};
 try{
  const first=await service.query('t:u',query);assert.equal(first.canContinue,true);assert.equal(first.rows.length,0);
  const second=await service.query('t:u',{...query,cursor:first.cursor});assert.equal(second.canContinue,true);assert.equal(second.rows.length,0);
  const third=await service.query('t:u',{...query,cursor:second.cursor});assert.equal(third.canContinue,true);assert.equal(third.rows.length,0);
  const fourth=await service.query('t:u',{...query,cursor:third.cursor});assert.equal(fourth.queryEnded,true);assert.equal(fourth.rows.length,1);
 }finally{service.dispose();}
});


test('OCR retoma páginas após o lote sem repetir as reconhecidas mesmo com baixa confiança', async t=>{
 const {syntheticScannedPdf}=require('./official-pdf-fixtures.cjs');
 const {withOfficialSourceRead}=require('../lib/official-source-read-context');
 const ocr=require('../lib/official-pdf-ocr'), seen=[];
 t.mock.method(ocr,'createOfficialPdfOcrSession',()=>{let count=0;return{
  async recognizePage(_parser,number){if(count++>=8)return{status:'page-budget'};seen.push(number);return{status:'recognized',text:'SUS sintetico pagina '+number,confidence:number===1?20:95,modelSha256:'a'.repeat(64)};},
  async close(){}
 }});
 const resources=new Map(),controller=new AbortController();
 let reads=0;
 const fetcher=async input=>{
  const u=new URL(input);
  if(u.pathname==='/api/v2/proposicoes')return list([{id:101}]);
  if(u.pathname.endsWith('/tramitacoes'))return list([]);
  if(u.pathname.endsWith('.pdf')){reads++;return new Response(syntheticScannedPdf('SAUDE SUS',10),{headers:{'content-type':'application/pdf'}});}
  return response({dados:{...proposal(101,'2026-11-25T14:00'),texto:'',urlInteiroTeor:'https://www.camara.leg.br/inteiro.pdf'}});
 };
 const call=state=>withOfficialSourceRead(controller.signal,()=>collectCamaraSource({state,now:NOW},fetcher),resources);
 try{
  const first=await call(BASELINE);assert.equal(first.readProgress.pending,1);
  assert.equal(first.events[0].body,'', 'texto parcial não deve juntar páginas ainda desconhecidas');
  const final=await call({...BASELINE,sourceCheckpoint:first.sourceCheckpoint});
  assert.equal(final.sourceCheckpoint,'');assert.equal(final.readProgress.pending,0);assert.equal(final.readProgress.unavailable,1);
  assert.deepEqual(seen,[1,2,3,4,5,6,7,8,9,10]);assert.equal(reads,2);assert.match(final.events[0].body,/pagina 10/);
  assert.match(final.events[0].body,/pagina 1\nSUS sintetico pagina 2/, 'páginas devem manter separação textual real');
 }finally{controller.abort();resources.clear();}
});


test('inteiro teor Word OOXML é pesquisável mesmo com MIME legado msword', async () => {
 const {zipSync,strToU8}=require('fflate');
 const bytes=zipSync({
 '[Content_Types].xml':strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
 'word/document.xml':strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>orçamento e SUS em Word sintético</w:t></w:r></w:p></w:body></w:document>'),
 'padding.bin':Buffer.alloc(800,123)}, {level:0});
 const result=await collectCamaraSource({state:BASELINE,now:NOW},async input=>{
  const u=new URL(input);
  if(u.pathname==='/api/v2/proposicoes')return list([{id:101}]);
  if(u.pathname.endsWith('/tramitacoes'))return list([]);
  if(u.pathname==='/inteiro.doc')return new Response(bytes,{headers:{'content-type':'application/msword'}});
  return response({dados:{...proposal(101,'2026-11-25T14:00'),texto:'',urlInteiroTeor:'https://www.camara.leg.br/inteiro.doc'}});
 });
 assert.equal(result.status,'ok'); assert.match(result.events[0].body,/orçamento e SUS/);
 assert.equal(result.events[0].rawPayload.textReading.method,'word');
});

test('OCR lê página escaneada somente em RAM e informa a proveniência', async ()=>{
 const {syntheticScannedPdf}=require('./official-pdf-fixtures.cjs');
 const result=await collectCamaraSource({state:BASELINE,now:NOW},async input=>{
  const u=new URL(input);
  if(u.pathname==='/api/v2/proposicoes')return list([{id:101}]);
  if(u.pathname.endsWith('/tramitacoes'))return list([]);
  if(u.pathname==='/inteiro.pdf')return new Response(syntheticScannedPdf(),{headers:{'content-type':'application/pdf'}});
  return response({dados:{...proposal(101,'2026-11-25T14:00'),texto:'',urlInteiroTeor:'https://www.camara.leg.br/inteiro.pdf'}});
 });
 assert.match(result.events[0].body,/SUS/); assert.equal(result.readProgress.pending,0);
 assert.equal(result.events[0].rawPayload.textReading.ocrPages.length,1);
 assert.match(result.events[0].coverageWarnings.join(' '),/OCR/);
});

test('PDF acima de 15 MB cabe no orçamento documental sem alterar o limite JSON', async ()=>{
 const {nativeTextAndBlankPagePdf}=require('./official-pdf-fixtures.cjs');
 const original=nativeTextAndBlankPagePdf('SUS PDF GRANDE SINTETICO');
 const xref=original.toString().match(/startxref\s+(\d+)/)[1];
 const bytes=Buffer.concat([original,Buffer.alloc(16_000_000,32),Buffer.from('\nstartxref\n'+xref+'\n%%EOF\n')]);
 const result=await collectCamaraSource({state:BASELINE,now:NOW},async input=>{
  const u=new URL(input);
  if(u.pathname==='/api/v2/proposicoes')return list([{id:101}]);
  if(u.pathname.endsWith('/tramitacoes'))return list([]);
  if(u.pathname==='/inteiro.pdf')return new Response(bytes,{headers:{'content-type':'application/pdf','content-length':String(bytes.length)}});
  return response({dados:{...proposal(101,'2026-11-25T14:00'),texto:'',urlInteiroTeor:'https://www.camara.leg.br/inteiro.pdf'}});
 });
 assert.equal(result.readProgress.unavailable,0);assert.match(result.events[0].body,/SUS PDF GRANDE/);
});

test('lote de PDFs reaproveita o processo isolado e descarta cada representação anterior', async t=>{
 const {nativeTextAndBlankPagePdf}=require('./official-pdf-fixtures.cjs');
 const child=require('node:child_process'),real=child.spawn;let starts=0;
 t.mock.method(child,'spawn',(...args)=>{starts++;return real(...args)});
 const result=await collectCamaraSource({state:BASELINE,now:NOW},async input=>{
  const u=new URL(input);
  if(u.pathname==='/api/v2/proposicoes')return list([{id:101},{id:102}]);
  if(u.pathname.endsWith('/tramitacoes'))return list([]);
  if(u.pathname.endsWith('.pdf'))return new Response(nativeTextAndBlankPagePdf(u.pathname.includes('101')?'SUS PRIMEIRO':'SUS SEGUNDO'),{headers:{'content-type':'application/pdf'}});
  const id=Number(u.pathname.split('/').at(-1));
  return response({dados:{...proposal(id,'2026-11-25T14:00'),texto:'',urlInteiroTeor:'https://www.camara.leg.br/'+id+'.pdf'}});
 });
 assert.equal(starts,1);assert.equal(result.events.length,2);
 assert.ok(result.events.some(e=>e.body.includes('PRIMEIRO')&&!e.body.includes('SEGUNDO')));
 assert.ok(result.events.some(e=>e.body.includes('SEGUNDO')&&!e.body.includes('PRIMEIRO')));
});


test('registro inválido de listagem mantém aviso sem bloquear as páginas seguintes', async () => {
 const fetcher=async input=>{
   const u=new URL(input);
   if(u.pathname==='/api/v2/proposicoes') return u.searchParams.get('pagina')==='2' ? list([{id:102}]) : list([{id:101},{id:'invalido'}],API+'/proposicoes?pagina=2');
   if(u.pathname.endsWith('/tramitacoes')) return list([]);
   return response({dados:proposal(Number(u.pathname.split('/').at(-1)),'2026-11-25T14:00')});
 };
 const first=await collectCamaraSource({state:BASELINE,now:NOW},fetcher);
 const done=await collectCamaraSource({state:{...BASELINE,sourceCheckpoint:first.sourceCheckpoint},now:NOW},fetcher);
 assert.equal(done.status,'partial'); assert.equal(done.sourceCheckpoint,'');
 assert.ok(done.events.some(e=>e.subjectId==='102')); assert.match(done.warning,/proposal-id-invalid/);
});

test('movimento sem ID mantém aviso e não elimina continuação válida do histórico', async ()=>{
 const fetcher=async input=>{
   const u=new URL(input);
   if(u.pathname==='/api/v2/proposicoes') return list([{id:101}]);
   if(u.pathname.endsWith('/tramitacoes')) {
    const page=Number(u.searchParams.get('pagina')||1);
    return list([movement(page,'2026-11-25T14:00'),...(page===1?[{dataHora:'2026-11-25T14:00'}]:[])],page<4?API+'/proposicoes/101/tramitacoes?pagina='+(page+1):undefined);
   }
   return response({dados:proposal(101)});
 };
 const first=await collectCamaraSource({state:BASELINE,now:NOW},fetcher);
 const done=await collectCamaraSource({state:{...BASELINE,sourceCheckpoint:first.sourceCheckpoint},now:NOW},fetcher);
 assert.equal(done.status,'partial'); assert.equal(done.sourceCheckpoint,'');
 assert.ok(done.events.some(e=>e.sourceEventId==='movement:4')); assert.match(done.warning,/movement-id-missing/);
});


test('respeita Retry-After em segundos e data sem reler a fonte antes do prazo', async t => {
  t.mock.method(Date, 'now', () => Date.parse(NOW));
  for (const header of ['5', new Date(Date.parse(NOW) + 5000).toUTCString()]) {
    let calls = 0;
    const fetcher = async () => { calls++; return calls === 1
      ? new Response('{}', { status: 429, headers: { 'retry-after': header } }) : list([]); };
    const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
    assert.equal(first.retryAfterMs, 5000);
    const waiting = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, fetcher);
    assert.equal(calls, 1); assert.equal(waiting.retryAfterMs, 5000);
    const done = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: waiting.sourceCheckpoint }, now: new Date(Date.parse(NOW) + 5000).toISOString() }, fetcher);
    assert.equal(done.status, 'ok'); assert.equal(calls, 2);
  }
});

test('encerra uma falha persistente em três tentativas com espera e aviso', async () => {
  let calls = 0, state = BASELINE;
  const fetcher = async input => {
    const u = new URL(input);
    if (u.pathname === '/api/v2/proposicoes') return list([{ id: 101 }]);
    calls++; return response({}, 503);
  };
  let result;
  for (let i = 0; i < 3; i++) {
    result = await collectCamaraSource({ state, now: new Date(Date.parse(NOW) + i * 5000).toISOString() }, fetcher);
    state = { ...BASELINE, sourceCheckpoint: result.sourceCheckpoint };
    if (i === 1) assert.equal(result.retryAfterMs, 2000);
  }
  assert.equal(calls, 3); assert.equal(result.status, 'partial'); assert.equal(result.sourceCheckpoint, '');
  assert.equal(result.readProgress.unavailable, 1); assert.match(result.warning, /3\/3.*não recuperado/);
});

test('não confunde 404, HTML 200, JSON inválido e identidade divergente com rede recuperável', async () => {
  for (const [expected, detail] of [
    ['http', () => response({}, 404)],
    ['json-mime', () => new Response('<html>login</html>', { headers: { 'content-type': 'text/html' } })],
    ['invalid-json', () => new Response('{', { headers: { 'content-type': 'application/json' } })],
    ['invalid-detail', () => response({ dados: proposal(999) })],
  ]) {
    const result = await collectCamaraSource({ state: BASELINE, now: NOW }, async input =>
      new URL(input).pathname === '/api/v2/proposicoes' ? list([{ id: 101 }]) : detail());
    assert.equal(result.status, 'partial'); assert.equal(result.sourceCheckpoint, '');
    assert.match(result.warning, new RegExp(expected)); assert.equal(result.readProgress.unavailable, 1);
  }
});

test('classifica timeout, conexão e orçamento local sem imprimir o erro bruto', async () => {
  for (const [expected, error] of [
    ['timeout', new DOMException('privado', 'TimeoutError')],
    ['network', new TypeError('privado')],
    ['local-budget', new Error('Orçamento privado')],
  ]) {
    const result = await collectCamaraSource({ state: BASELINE, now: NOW }, async input => {
      if (new URL(input).pathname === '/api/v2/proposicoes') return list([{ id: 101 }]);
      throw error;
    });
    assert.match(result.warning, new RegExp(expected)); assert.doesNotMatch(result.warning, /privado/);
    assert.ok(result.sourceCheckpoint);
  }
});


test('recuperar detalhe não reabre uma enumeração já concluída', async () => {
  let listing = 0, details = 0;
  const fetcher = async input => {
    const u = new URL(input);
    if (u.pathname === '/api/v2/proposicoes') { listing++; return list([{ id: 101 }]); }
    if (u.pathname.endsWith('/tramitacoes')) return list([]);
    if (!details++) return response({}, 503);
    return response({ dados: proposal(101, '2026-11-25T14:00') });
  };
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: LATER_NOW }, fetcher);
  assert.equal(second.status, 'ok'); assert.equal(listing, 1); assert.equal(details, 2);
});

test('aviso de inteiro teor ausente permanece após lote posterior e encerra sem loop', async () => {
  const fetcher = async input => {
    const u = new URL(input);
    if (u.pathname === '/api/v2/proposicoes') return list(Array.from({ length: 51 }, (_, i) => ({ id: 101 + i })));
    if (u.pathname.endsWith('/tramitacoes')) return list([]);
    const id = Number(u.pathname.split('/').at(-1));
    return response({ dados: { ...proposal(id, '2026-11-25T14:00'), ...(id === 101 ? { texto: '' } : {}) } });
  };
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, fetcher);
  assert.equal(second.status, 'partial'); assert.match(second.warning, /101.*inteiro teor|inteiro teor.*101/i);
  assert.equal(second.sourceCheckpoint, ''); assert.equal(second.readProgress.unavailable, 1);
});

test('consulta em RAM recupera só o histórico falho e não repete detalhe ou texto', async () => {
  const { withOfficialSourceRead } = require('../lib/official-source-read-context');
  const resources = new Map(), controller = new AbortController(); let details = 0, texts = 0, histories = 0;
  const fetcher = async input => {
    const u = new URL(input);
    if (u.pathname === '/api/v2/proposicoes') return list([{ id: 101 }]);
    if (u.pathname === '/texto.html') { texts++; return new Response('<html><body>SUS texto sintético</body></html>', { headers: { 'content-type': 'text/html' } }); }
    if (u.pathname.endsWith('/tramitacoes')) return ++histories === 1 ? response({}, 503) : list([movement(7, '2026-11-25T14:00')]);
    details++; return response({ dados: { ...proposal(101, '2026-11-25T14:00'), texto: '', urlInteiroTeor: API.replace('/api/v2', '') + '/texto.html' } });
  };
  const call = state => withOfficialSourceRead(controller.signal, () => collectCamaraSource({ state, now: LATER_NOW }, fetcher), resources);
  const first = await call(BASELINE);
  const second = await call({ ...BASELINE, sourceCheckpoint: first.sourceCheckpoint });
  assert.equal(second.status, 'ok'); assert.equal(details, 1); assert.equal(texts, 1); assert.equal(histories, 2);
  assert.ok(second.events.some(e => e.sourceEventId === 'movement:7' && e.body.includes('SUS')));
});

function response(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

function list(dados = [], next) {
  return response({ dados, links: next ? [{ rel: 'next', href: next }] : [] });
}

function proposal(id, presentation = '2014-10-28T17:31') {
  return {
    id,
    siglaTipo: 'PL',
    numero: 8035,
    ano: 2014,
    dataApresentacao: presentation,
    ementa: 'Ementa sem a expressão de corpo inteiro',
    texto: 'Inteiro teor oficial contém a expressão somente no corpo: segurança alimentar.',
  };
}

function movement(sequencia, dataHora, descricaoTramitacao = 'Despacho administrativo') {
  return { sequencia, dataHora, descricaoTramitacao };
}

function routeId(path, pattern) {
  return path.match(pattern)?.[1];
}

test('consulta inclusiva conserva proposta com data civil no primeiro dia escolhido', async () => {
  const result = await collectCamaraSource({ now: '2026-12-01T20:00:00Z', queryFromDay: '2026-11-23', queryThroughDay: '2026-11-23', state: { baselineAt: '2026-11-23T02:59:59.999Z' } }, async input => {
    const url = new URL(input);
    if (url.pathname === '/api/v2/proposicoes') {
      assert.equal(url.searchParams.get('dataInicio'), '2026-11-23');
      return list([{ id: 1 }]);
    }
    if (url.pathname === '/api/v2/proposicoes/1') return response({ dados: proposal(1, '2026-11-23') });
    if (url.pathname === '/api/v2/proposicoes/1/tramitacoes') return list([]);
    throw Error('Rota sintética inesperada');
  });
  assert.ok(result.events.some(event => event.kind === 'proposal' && event.occurredOn === '2026-11-23'));
});

test('consulta histórica limita a busca à data escolhida sem usar o relógio como cursor', async () => {
  const calls = [];
  const result = await collectCamaraSource({ state: BASELINE, now: '2026-12-01T18:00:00Z', queryThroughDay: '2026-11-26' }, async url => {
    calls.push(new URL(url)); return list([]);
  });
  assert.equal(calls[0].searchParams.get('dataFim'), '2026-11-26');
  assert.equal(result.nextCursor, '2026-11-27T02:59:59.999Z');
});

test('coleta movimentos recentes de proposição antiga e preserva duas ocorrências distintas e o inteiro teor', async () => {
  const calls = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    calls.push(parsed);
    if (parsed.pathname === '/api/v2/proposicoes') {
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      assert.equal(parsed.searchParams.get('itens'), '100');
      return list([{ id: 623793, siglaTipo: 'PL', numero: 8035, ano: 2014 }]);
    }
    if (parsed.pathname === '/api/v2/proposicoes/623793') return response({ dados: proposal(623793) });
    if (parsed.pathname === '/api/v2/proposicoes/623793/tramitacoes') {
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      return list([
        movement(101, '2026-11-25T15:20', 'Encaminhado à comissão'),
        movement(102, '2026-11-25T15:40', 'Designado relator'),
      ]);
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);

  assert.equal(result.status, 'ok');
  assert.equal(result.events.length, 2);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['movement:101', 'movement:102']);
  assert.ok(result.events.every(event => event.subjectId === '623793'));
  assert.ok(result.events.every(event => event.title === 'PL 8035/2014'), 'número e ano numéricos da API devem compor o título');
  assert.ok(result.events.every(event => event.summary !== 'segurança alimentar'));
  assert.ok(result.events.every(event => event.body.includes('segurança alimentar')));
  assert.equal(calls.filter(url => url.pathname === '/api/v2/proposicoes/623793/tramitacoes').length, 1);
});

test('não apresenta ano zero como ano oficial de documento acessório', async () => {
  const document = { ...proposal(42, '2026-11-25T14:00'), siglaTipo: 'PRLP', numero: 2, ano: 0 };
  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([document]);
    if (parsed.pathname === '/api/v2/proposicoes/42') return response({ dados: document });
    if (parsed.pathname === '/api/v2/proposicoes/42/tramitacoes') return list([]);
    throw new Error('Rota inesperada');
  });
  assert.equal(result.events[0].title, 'PRLP 2');
  assert.equal(result.events[0].rawPayload.detail.ano, 0);
  assert.equal(result.events[0].subjectId, '42');
});

test('retoma a próxima página da listagem, deduplica IDs e não reinicia no link repetido', async () => {
  const pageTwo = API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=2';
  const pageCalls = [];
  const detailCalls = new Map();
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') {
      const page = parsed.searchParams.get('pagina') || '1';
      pageCalls.push(page);
      if (page === '1') return list([{ id: 41 }, { id: 41 }], pageTwo);
      return list([{ id: 41 }, { id: 42 }], pageTwo);
    }
    const id = routeId(parsed.pathname, /^\/api\/v2\/proposicoes\/(\d+)$/);
    if (id) {
      detailCalls.set(id, (detailCalls.get(id) || 0) + 1);
      return response({ dados: proposal(Number(id), '2026-11-25T14:00') });
    }
    if (/\/tramitacoes$/.test(parsed.pathname)) return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  assert.equal(first.status, 'partial');
  const firstCursor = new URL(JSON.parse(first.sourceCheckpoint).window.nextUrl);
  assert.equal(firstCursor.searchParams.get('pagina'), '2');
  assert.equal(firstCursor.searchParams.get('dataInicio'), '2026-11-24');
  assert.equal(firstCursor.searchParams.get('dataFim'), '2026-11-25');

  const result = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, fetcher);

  assert.equal(result.status, 'partial');
  assert.match(result.warning, /página repetida/i);
  assert.deepEqual(pageCalls, ['1', '2']);
  assert.equal(detailCalls.get('41'), 2, 'a mesma proposição pode reaparecer entre páginas, mas mantém o mesmo ID de evento');
  assert.equal(detailCalls.get('42'), 1);
  assert.deepEqual(result.events.filter(event => event.kind === 'proposal').map(event => event.subjectId).sort(), ['41', '42']);
});

test('retoma a listagem após o limite de uma página por execução', async () => {
  const pageCalls = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname !== '/api/v2/proposicoes') throw new Error('Rota inesperada: ' + parsed.href);
    const page = Number(parsed.searchParams.get('pagina') || 1);
    pageCalls.push(page);
    return list(page === 2 ? [{ id: 501 }] : [], API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=' + (page + 1));
  };
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  assert.equal(first.status, 'partial');
  assert.equal(pageCalls.length, 1);
  const firstCursor = new URL(JSON.parse(first.sourceCheckpoint).window.nextUrl);
  assert.equal(firstCursor.searchParams.get('pagina'), '2');
  assert.equal(firstCursor.searchParams.get('dataInicio'), '2026-11-24');
  assert.equal(firstCursor.searchParams.get('dataFim'), '2026-11-25');

  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') {
      const page = Number(parsed.searchParams.get('pagina') || 1);
      pageCalls.push(page);
      if (page === 2) return list([{ id: 501 }], API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=3');
      if (page === 3) return list([]);
    }
    if (parsed.pathname === '/api/v2/proposicoes/501') return response({ dados: proposal(501, '2026-11-25T14:00') });
    if (parsed.pathname === '/api/v2/proposicoes/501/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  const result = second;
  assert.equal(result.status, 'partial');
  assert.deepEqual(pageCalls, [1, 2]);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['proposal:501']);
});

test('repete uma página que retornou 429 sem reiniciar a listagem', async () => {
  const pageCalls = [];
  const pageTwo = API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=2';
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname !== '/api/v2/proposicoes') throw new Error('Rota inesperada: ' + parsed.href);
    pageCalls.push(Number(parsed.searchParams.get('pagina') || 1));
    return list([], pageTwo);
  });
  const throttled = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, async url => {
    const parsed = new URL(url);
    pageCalls.push(Number(parsed.searchParams.get('pagina') || 1));
    return response({}, 429);
  });
  assert.equal(throttled.status, 'partial');
  const throttledCursor = new URL(JSON.parse(throttled.sourceCheckpoint).window.nextUrl);
  assert.equal(throttledCursor.searchParams.get('pagina'), '2');
  assert.equal(throttledCursor.searchParams.get('dataInicio'), '2026-11-24');
  assert.equal(throttledCursor.searchParams.get('dataFim'), '2026-11-25');

  const resumed = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: throttled.sourceCheckpoint, interestRevision: 'nova-revisao' }, now: LATER_NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') {
      pageCalls.push(Number(parsed.searchParams.get('pagina') || 1));
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      return list([{ id: 504 }]);
    }
    if (parsed.pathname === '/api/v2/proposicoes/504') return response({ dados: proposal(504, '2026-11-25T14:00') });
    if (parsed.pathname === '/api/v2/proposicoes/504/tramitacoes') {
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      return list([]);
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  });

  assert.equal(resumed.status, 'ok');
  assert.deepEqual(pageCalls, [1, 2, 2]);
  assert.deepEqual(resumed.events.map(event => event.sourceEventId), ['proposal:504']);
});

test('persiste a primeira página após HTTP 429 para a próxima coleta', async () => {
  const calls = [];
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    calls.push(new URL(url).href);
    return response({}, 429);
  });
  assert.equal(first.status, 'partial');
  const checkpoint = JSON.parse(first.sourceCheckpoint);
  assert.ok(checkpoint.window.nextUrl.includes('/api/v2/proposicoes?'));

  const resumed = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: LATER_NOW }, async url => {
    calls.push(new URL(url).href);
    return list([]);
  });
  assert.equal(resumed.status, 'ok');
  assert.equal(calls.length, 2);
  assert.equal(calls[0], calls[1]);
});

test('processa uma página em lotes de até 50 proposições', async () => {
  let listCalls = 0;
  let detailCalls = 0;
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') {
      listCalls += 1;
      return list(Array.from({ length: 51 }, (_, index) => ({ id: 600 + index })));
    }
    const id = routeId(parsed.pathname, /^\/api\/v2\/proposicoes\/(\d+)$/);
    if (id) { detailCalls += 1; return response({ dados: proposal(Number(id)) }); }
    if (/\/tramitacoes$/.test(parsed.pathname)) return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  };
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  assert.equal(first.status, 'partial');
  assert.equal(detailCalls, 50);
  assert.deepEqual(JSON.parse(first.sourceCheckpoint).window.queue, ['650']);

  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, fetcher);
  assert.equal(second.status, 'ok');
  assert.equal(detailCalls, 51);
  assert.equal(listCalls, 1, 'o segundo lote usa IDs persistidos, sem consultar novamente a página');
});

test('retém toda a fila de retry acima de 100 itens e processa somente o lote desta execução', async () => {
  const retry = Array.from({ length: 101 }, (_, index) => ({ id: String(1_000 + index), start: '2026-11-24', end: '2026-11-25' }));
  const sourceCheckpoint = JSON.stringify({ version: 1, retry });
  const result = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint }, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([]);
    const id = routeId(parsed.pathname, /^\/api\/v2\/proposicoes\/(\d+)$/);
    if (id) return response({ dados: proposal(Number(id)) });
    if (/\/tramitacoes$/.test(parsed.pathname)) return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });

  assert.equal(result.status, 'partial');
  const remaining = JSON.parse(result.sourceCheckpoint).retry.map(item => item.id);
  assert.equal(remaining.length, 91);
  assert.deepEqual(remaining, retry.slice(10).map(item => item.id));
});

test('devolve observações de todos os lotes para o core aplicar a linha de base', async () => {
  const pageTwo = API + '/proposicoes?dataInicio=2026-11-24&dataFim=2026-11-25&itens=100&ordem=DESC&ordenarPor=id&pagina=2';
  const first = await collectCamaraSource({ now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 701 }], pageTwo);
    if (parsed.pathname === '/api/v2/proposicoes/701') return response({ dados: proposal(701, '2026-11-25T14:00') });
    if (parsed.pathname === '/api/v2/proposicoes/701/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(first.status, 'partial');
  assert.equal(first.events.some(event => event.sourceEventId === 'proposal:701'), true);

  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 702 }]);
    if (parsed.pathname === '/api/v2/proposicoes/702') return response({ dados: proposal(702, '2026-11-25T14:30') });
    if (parsed.pathname === '/api/v2/proposicoes/702/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(second.status, 'ok');
  assert.deepEqual(second.events.map(event => event.sourceEventId), ['proposal:702']);
});

test('repete detalhe que falhou mesmo depois de a proposição sair da listagem', async () => {
  let detailAttempts = 0;
  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 502 }]);
    if (parsed.pathname === '/api/v2/proposicoes/502') {
      detailAttempts += 1;
      return detailAttempts === 1 ? response({}, 503) : response({ dados: proposal(502, '2026-11-25T14:00') });
    }
    if (parsed.pathname === '/api/v2/proposicoes/502/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(first.status, 'partial');
  assert.deepEqual(JSON.parse(first.sourceCheckpoint).retry.map(item => item.id), ['502']);

  const result = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: LATER_NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([]);
    if (parsed.pathname === '/api/v2/proposicoes/502') {
      detailAttempts += 1;
      return response({ dados: proposal(502, '2026-11-25T14:00') });
    }
    if (parsed.pathname === '/api/v2/proposicoes/502/tramitacoes') return list([]);
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(result.status, 'ok');
  assert.equal(detailAttempts, 2);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['proposal:502']);
  assert.equal(result.sourceCheckpoint, '');
});

test('repete a extração do inteiro teor depois de falha transitória', async () => {
  let pdfAttempts = 0;
  let detailAttempts = 0;
  const collect = (state, omitFromList) => collectCamaraSource({ state, now: NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list(omitFromList ? [] : [{ id: 503 }]);
    if (parsed.pathname === '/api/v2/proposicoes/503') {
      detailAttempts += 1;
      return response({ dados: { ...proposal(503, '2026-11-25T14:00'), texto: '', urlInteiroTeor: 'https://www.camara.leg.br/arquivo.pdf' } });
    }
    if (parsed.pathname === '/api/v2/proposicoes/503/tramitacoes') return list([]);
    if (parsed.pathname === '/arquivo.pdf') {
      pdfAttempts += 1;
      return pdfAttempts === 1
        ? response({}, 503)
        : new Response('texto oficial com segurança alimentar', { headers: { 'content-type': 'text/plain' } });
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  });

  const first = await collect(BASELINE, false);
  assert.equal(first.status, 'partial');
  assert.deepEqual(JSON.parse(first.sourceCheckpoint).retry.map(item => item.id), ['503']);
  const result = await collect({ ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, true);

  assert.equal(result.status, 'ok');
  assert.equal(detailAttempts, 2);
  assert.equal(pdfAttempts, 2);
  assert.ok(result.events.some(event => event.body.includes('segurança alimentar')));
});

test('segue páginas de movimentos, deduplica sequência repetida e preserva movimentos distintos', async () => {
  const movementPageTwo = API + '/proposicoes/77/tramitacoes?pagina=2';
  let movementPageCalls = 0;
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 77 }]);
    if (parsed.pathname === '/api/v2/proposicoes/77') return response({ dados: proposal(77) });
    if (parsed.pathname === '/api/v2/proposicoes/77/tramitacoes') {
      movementPageCalls += 1;
      if (parsed.searchParams.get('pagina') === '2') {
        return list([
          movement(9, '2026-11-25T15:30', 'Mesmo evento repetido'),
          movement(10, '2026-11-25T15:45', 'Outro movimento'),
        ], movementPageTwo);
      }
      return list([movement(9, '2026-11-25T15:30', 'Mesmo evento repetido')], movementPageTwo);
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);

  assert.equal(result.status, 'partial');
  assert.equal(movementPageCalls, 2);
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['movement:9', 'movement:10']);
  assert.match(result.warning, /página repetida/i);
});

test('retoma o histórico de movimentos depois do limite por proposição', async () => {
  const pages = [];
  let listCalls = 0;
  const nextMovementPage = page => API + '/proposicoes/805/tramitacoes?pagina=' + page;
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list(listCalls++ === 0 ? [{ id: 805 }] : []);
    if (parsed.pathname === '/api/v2/proposicoes/805') return response({ dados: proposal(805) });
    if (parsed.pathname === '/api/v2/proposicoes/805/tramitacoes') {
      const page = Number(parsed.searchParams.get('pagina') || 1);
      pages.push(page);
      return list([movement(200 + page, `2026-11-25T15:${String(page).padStart(2, '0')}`)],
        page < 4 ? nextMovementPage(page + 1) : undefined);
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);
  assert.equal(first.status, 'partial');
  assert.deepEqual(first.events.map(event => event.sourceEventId), ['movement:201', 'movement:202', 'movement:203']);
  assert.equal(JSON.parse(first.sourceCheckpoint).retry[0].movementNextUrl.includes('pagina=4'), true);

  const second = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: LATER_NOW }, fetcher);
  assert.equal(second.status, 'ok');
  assert.deepEqual(pages, [1, 2, 3, 4]);
  assert.deepEqual(second.events.map(event => event.sourceEventId), ['movement:204']);
});

test('mantém movimentos já lidos quando a página seguinte falha', async () => {
  let movementPageCalls = 0;
  let detailAttempts = 0;
  const movementPages = [];
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 78 }]);
    if (parsed.pathname === '/api/v2/proposicoes/78') { detailAttempts += 1; return response({ dados: proposal(78) }); }
    if (parsed.pathname === '/api/v2/proposicoes/78/tramitacoes') {
      movementPageCalls += 1;
      movementPages.push(parsed.searchParams.get('pagina') || '1');
      if (parsed.searchParams.get('pagina') === '2') return response({ message: 'offline' }, 503);
      return list([movement(11, '2026-11-25T15:30')], API + '/proposicoes/78/tramitacoes?pagina=2');
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const first = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);

  assert.equal(first.status, 'partial');
  assert.equal(movementPageCalls, 2);
  assert.deepEqual(first.events.map(event => event.sourceEventId), ['movement:11']);
  assert.match(first.warning, /Tramitações.*78.*HTTP 503/i);

  const detailFailure = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: first.sourceCheckpoint }, now: LATER_NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([]);
    if (parsed.pathname === '/api/v2/proposicoes/78') { detailAttempts += 1; return response({}, 503); }
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(detailFailure.status, 'partial');
  assert.equal(JSON.parse(detailFailure.sourceCheckpoint).retry[0].movementNextUrl.includes('pagina=2'), true);

  const result = await collectCamaraSource({ state: { ...BASELINE, sourceCheckpoint: detailFailure.sourceCheckpoint }, now: LATER_NOW }, async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([]);
    if (parsed.pathname === '/api/v2/proposicoes/78') { detailAttempts += 1; return response({ dados: proposal(78) }); }
    if (parsed.pathname === '/api/v2/proposicoes/78/tramitacoes') {
      movementPages.push(parsed.searchParams.get('pagina') || '1');
      assert.equal(parsed.searchParams.get('dataInicio'), '2026-11-24');
      assert.equal(parsed.searchParams.get('dataFim'), '2026-11-25');
      return parsed.searchParams.get('pagina') === '2'
        ? list([movement(12, '2026-11-25T15:40')])
        : list([movement(11, '2026-11-25T15:30')], API + '/proposicoes/78/tramitacoes?pagina=2');
    }
    throw new Error('Rota inesperada: ' + parsed.href);
  });
  assert.equal(result.status, 'ok');
  assert.equal(detailAttempts, 3);
  assert.deepEqual(movementPages, ['1', '2', '2'], 'retoma da página que falhou');
  assert.deepEqual(result.events.map(event => event.sourceEventId), ['movement:12']);
});

test('não presume truncamento quando o endpoint sem paginação documentada retorna mais de 15 movimentos', async () => {
  const movements = Array.from({ length: 75 }, (_, index) =>
    movement(index + 1, '2026-11-25T15:30', 'Movimento ' + (index + 1)));
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/v2/proposicoes') return list([{ id: 79 }]);
    if (parsed.pathname === '/api/v2/proposicoes/79') return response({ dados: proposal(79) });
    if (parsed.pathname === '/api/v2/proposicoes/79/tramitacoes') return list(movements);
    throw new Error('Rota inesperada: ' + parsed.href);
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, fetcher);

  assert.equal(result.status, 'ok');
  assert.equal(result.events.length, 75);
  assert.equal(result.events.at(-1).sourceEventId, 'movement:75');
});

test('distingue fonte indisponível de consulta bem-sucedida sem novidades', async () => {
  const unavailable = await collectCamaraSource({ state: BASELINE, now: NOW }, async () => response({}, 503));
  assert.equal(unavailable.status, 'partial');
  assert.match(unavailable.warning, /HTTP 503/);
  assert.ok(unavailable.sourceCheckpoint, 'a falha transitória deve poder ser recuperada');
  assert.deepEqual(unavailable.events, []);

  const empty = await collectCamaraSource({ state: BASELINE, now: NOW }, async url => {
    assert.equal(new URL(url).pathname, '/api/v2/proposicoes');
    return list([]);
  });
  assert.equal(empty.status, 'ok');
  assert.deepEqual(empty.events, []);
});


test('rejeita corpo acima de 15 MB antes de materializá-lo', async () => {
  let arrayBufferCalled = false;
  let bodyCancelled = false;
  const oversized = {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-length': '15000001' }),
    body: { cancel: async () => { bodyCancelled = true; } },
    arrayBuffer: async () => {
      arrayBufferCalled = true;
      return Buffer.alloc(15_000_001);
    },
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, async () => oversized);

  assert.equal(result.status, 'error');
  assert.equal(arrayBufferCalled, false);
  assert.equal(bodyCancelled, true);
});

test('cancela o stream assim que os bytes lidos ultrapassam 15 MB sem Content-Length', async () => {
  let arrayBufferCalled = false;
  let bodyCancelled = false;
  const oversized = {
    ok: true,
    status: 200,
    headers: new Headers(),
    body: {
      getReader: () => ({
        read: async () => ({ done: false, value: new Uint8Array(15_000_001) }),
        cancel: async () => { bodyCancelled = true; },
      }),
    },
    arrayBuffer: async () => {
      arrayBufferCalled = true;
      return Buffer.alloc(15_000_001);
    },
  };

  const result = await collectCamaraSource({ state: BASELINE, now: NOW }, async () => oversized);

  assert.equal(result.status, 'error');
  assert.equal(arrayBufferCalled, false);
  assert.equal(bodyCancelled, true);
});
