const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sourceError,stfCommunication,communicationQuery,hasMention}=require('../lib/mandate-communication');

test('frontend envia a fonte selecionada também na continuidade', async () => {
 const fs=require('node:fs'), vm=require('node:vm'), ts=require('typescript');
 const source=fs.readFileSync(require.resolve('../../app/mandate-content.tsx'),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 for(const selected of ['Todas as fontes','Câmara','Senado','STF']) {
  const exports={}, calls=[];
  const jsx=(type,props)=>({type,props});
  vm.runInNewContext(code,{exports,require:id=> {
   if(id === 'react') return {useState:value=>[value === 'Todas as fontes' ? selected : value,()=>{}],useRef:value=>({current:value}),useEffect:()=>{}};
   if(id === 'react/jsx-runtime') return {jsx,jsxs:jsx};
   return {};
  }});
  const tree=exports.MandateCommunication({name:'Parlamentar Teste',tenantId:'tenant-teste',publicQuery:async data=> {
   calls.push(data);
   return {data:{rows:[],snapshot:'catalogo-teste',nextOffset:calls.length === 1 ? 12 : null}};
  }});
  function findButton(node) {
   if(!node || typeof node !== 'object') return;
   if(node.type === 'button' && node.props.children === 'Buscar comunicações') return node;
   for(const child of [node.props?.children].flat(Infinity)) {
    const found=findButton(child); if(found) return found;
   }
  }
  await findButton(tree).props.onClick();
  assert.equal(calls.length,2);
  assert.deepEqual(calls.map(call=>call.sourceFilter),[selected,selected]);
  assert.deepEqual(calls.map(call=>call.offset),[0,12]);
  assert.equal(calls[1].snapshot,'catalogo-teste');
 }
});

for (const sourceFilter of ['Câmara', 'Senado', 'STF', 'Todas as fontes', undefined]) {
 test(`filtro ${sourceFilter ?? 'omitido'} restringe chamadas e preserva continuidade`, async () => {
  // Each case starts without cached responses, so forbidden calls cannot be hidden by cache hits.
  delete require.cache[require.resolve('../lib/mandate-communication')];
  delete require.cache[require.resolve('../lib/mandate-content')];
  const {contentQuery}=require('../lib/mandate-content');
  const original=global.fetch, calls=[];
  const name='Parlamentar Teste', date='2025-04-10';
  const expected=sourceFilter === 'Câmara' ? ['Câmara'] : sourceFilter === 'Senado' ? ['Senado'] : sourceFilter === 'STF' ? ['STF'] : ['Câmara','Senado','STF'];
  const sourceOf=url => {
   const host=new URL(url).hostname;
   if (host.endsWith('.camara.leg.br')) return 'Câmara';
   if (host.endsWith('.senado.leg.br')) return 'Senado';
   if (host === 'noticias.stf.jus.br') return 'STF';
   return 'Desconhecida';
  };
  global.fetch=async url => {
   const path=String(url); calls.push(path);
   if(path.includes('ListarDiscursosPlenario'))return new Response('<sessoesDiscursos><sessao><codigo>1</codigo><data>10/04/2025</data><fasesSessao><faseSessao><discursos>'+Array.from({length:13},(_,i)=>`<discurso><orador><numero>${i}</numero><nome>${name}</nome></orador><numeroQuarto>1</numeroQuarto><numeroInsercao>1</numeroInsercao></discurso>`).join('')+'</discursos></faseSessao></fasesSessao></sessao></sessoesDiscursos>');
   if(path.includes('obterInteiroTeorDiscursosPlenario'))return new Response('<sessao><discursoRTFBase64>'+Buffer.from(`<p>${name} fala no plenário da Câmara.</p>`).toString('base64')+'</discursoRTFBase64></sessao>');
   if(path.includes('/eventos?'))return Response.json({dados:[{id:910001,situacao:'Encerrada',descricaoTipo:'Audiência Pública',descricao:'Teste',dataHoraInicio:date+'T10:00:00'}],links:[]});
   if(path.includes('escriba'))return new Response(`<div class="principalStyle">O SR. ${name} (Partido - UF) - Fala em evento.</div>`);
   if(path.includes('/deputados/999/discursos?'))return Response.json({dados:[{dataHoraInicio:date+'T10:00:00',transcricao:'Fala própria da Câmara.',tipoDiscurso:'Discurso'}],links:[]});
   if(path.includes('/plenario/lista/discursos/'))return Response.json({DiscursosSessao:{Sessoes:{Sessao:{Pronunciamentos:{Pronunciamento:Array.from({length:13},(_,i)=>({CodigoPronunciamento:920000+i,NomeAutor:name,Data:date,TextoIntegral:`https://www25.senado.leg.br/discurso/${920000+i}`,TextoIntegralTxt:`https://legis.senado.leg.br/dadosabertos/discurso/texto-integral/${920000+i}`}))}}}}});
   if(path.includes('/discurso/texto-integral/'))return new Response('Fala no plenário do Senado.');
   if(path.includes('/comissao/agenda/'))return Response.json({AgendaReuniao:{reunioes:{reuniao:{codigo:930001,realizada:true,secreta:false,dataInicio:date,colegiadoCriador:{sigla:'CDH'}}}}});
   if(path.includes('/taquigrafia/notas/reuniao/'))return Response.json({notasTaquigraficas:{quartos:[{codigo:1,itens:{nomeOrador:name},texto:`O SR. ${name} (Partido - UF) – Fala na comissão.`}]}});
   if(path.includes('postsnoticias'))return Response.json([{id:940001,date,link:'https://noticias.stf.jus.br/940001/',title:{rendered:'Notícia'},content:{rendered:`<p>${name} foi mencionado.</p>`}}]);
   throw Error('Rota inesperada '+path);
  };
  try {
   const data={action:'communication',name,identity:{source:'camara',id:'999'},start:'2025-04-01',end:'2025-04-30',...(sourceFilter === undefined ? {} : {sourceFilter})};
   const rows=[]; let offset=0, snapshot, stages=0;
   do {
    const result=await contentQuery({...data,offset,snapshot});
    stages++;
    assert.ok(stages <= 3, 'a continuidade deve terminar');
    assert.deepEqual(result.warnings,[]);
    assert.deepEqual(result.unavailable,[]);
    assert.ok(calls.every(url=>expected.includes(sourceOf(url))), 'nenhuma chamada a outra fonte, inclusive na continuidade');
    assert.equal(result.total,expected.filter(source=>source !== 'STF').length*14);
    if(snapshot) assert.equal(result.snapshot,snapshot);
    assert.equal(result.scanned,Math.min(offset+12,result.total));
    rows.push(...result.rows);
    offset=result.nextOffset; snapshot=result.snapshot;
   } while(offset !== null);
   assert.deepEqual([...new Set(calls.map(sourceOf))].sort(),[...expected].sort());
   assert.deepEqual([...new Set(rows.map(row=>row.source))].sort(),[...expected].sort());
   assert.equal(rows.length,(expected.includes('Câmara') ? 15 : 0)+(expected.includes('Senado') ? 14 : 0)+(expected.includes('STF') ? 1 : 0));
   assert.equal(new Set(rows.map(row=>row.source+row.id)).size,rows.length);
   if(expected.includes('Câmara')) {
    assert.ok(calls.some(url=>url.includes('ListarDiscursosPlenario')));
    assert.ok(calls.some(url=>url.includes('obterInteiroTeorDiscursosPlenario')));
    assert.ok(calls.some(url=>url.includes('/eventos?')));
    assert.ok(calls.some(url=>url.includes('escriba')));
    assert.equal(calls.filter(url=>url.includes('/deputados/999/discursos?')).length,1);
    assert.equal(rows.filter(row=>row.id.startsWith('own-')).length,1);
   }
   if(expected.includes('Senado')) {
    assert.ok(calls.some(url=>url.includes('/plenario/lista/discursos/')));
    assert.ok(calls.some(url=>url.includes('/discurso/texto-integral/')));
    assert.ok(calls.some(url=>url.includes('/comissao/agenda/')));
    assert.ok(calls.some(url=>url.includes('/taquigrafia/notas/reuniao/')));
   }
   if(sourceFilter === 'STF') {
    assert.equal(stages,1);
    assert.ok(calls.every(url=>new URL(url).pathname === '/wp-json/wp/v2/postsnoticias'));
   } else assert.ok(stages > 1);
  } finally { global.fetch=original; }
 });
}
test('falhas TLS e tempo limite são explicados sem desativar validação',()=>{
 assert.match(sourceError({message:'fetch failed',cause:{code:'CERT_HAS_EXPIRED'}}),/certificado.*vencido/i);
 assert.match(sourceError({name:'TimeoutError'}),/tempo de resposta/);
 assert.equal(hasMention('O deputado Fernando Máximo apresentou a proposta.','Dr. Fernando Máximo'),true);
 assert.equal(hasMention('Fernando recebeu o valor máximo.','Fernando Máximo'),false);
});
test('STF usa API de notícias, pagina e só inclui menções nominais com link oficial',async()=>{
 const original=global.fetch;const calls=[];
 global.fetch=async url=>{
  calls.push(String(url));const page=new URL(url).searchParams.get('page');
  return Response.json(page==='1' ? [
   {id:1,date:'2026-09-15',link:'https://noticias.stf.jus.br/teste-1/',title:{rendered:'Nota'},content:{rendered:'<p>O senador Teste Nominal falou sobre o processo.</p>'}},
   {id:2,date:'2026-09-15',link:'https://noticias.stf.jus.br/teste-2/',title:{rendered:'Outro assunto'},content:{rendered:'Sem menção ao cliente.'}},
   {id:3,date:'2026-09-15',link:'https://example.org/',title:{rendered:'Teste Nominal'},content:{rendered:'Teste Nominal'}},
  ] : [{id:4,date:'2026-09-16',link:'https://noticias.stf.jus.br/teste-4/',title:{rendered:'Teste Nominal'},content:{rendered:'Texto integral institucional.'}}],{headers:{'x-wp-totalpages':'2'}});
 };
 try{
  const rows=await stfCommunication({start:'2026-09-01',end:'2026-09-30'},'Senador Teste Nominal');
  assert.equal(calls.length,2); assert.ok(calls.every(url=>url.includes('/wp/v2/postsnoticias?')));
  assert.deepEqual(rows.map(r=>r.id),['stf-1','stf-4']);
  assert.ok(rows.every(r=>r.relation==='Menção ao cliente'));
  assert.ok(rows.every(r=>r.matchSource.includes('não é transcrição')));
 }finally{global.fetch=original;}
});
test('erro em notas da Câmara mantém os registros encontrados e expõe o motivo real',async()=>{
 const original=global.fetch;
 global.fetch=async url=>{
  const path=String(url);
  if(path.includes('ListarDiscursosPlenario'))return new Response('<sessoesDiscursos/>');
  if(path.includes('/eventos?'))return Response.json({dados:[{id:900001,situacao:'Encerrada',descricaoTipo:'Audiência Pública',descricao:'Teste',dataHoraInicio:'2026-08-10T10:00:00'}],links:[]});
  if(path.includes('/comissao/agenda/'))return Response.json({AgendaReuniao:{reunioes:{}}});
  if(path.includes('/plenario/lista/discursos/'))return Response.json({DiscursosSessao:{Sessoes:{}}});
  if(path.includes('postsnoticias'))return Response.json([{id:901,date:'2026-08-10',link:'https://noticias.stf.jus.br/901/',title:{rendered:'Teste Único'},content:{rendered:'Teste Único compareceu.'}}]);
  if(path.includes('escriba'))throw Object.assign(new Error('fetch failed'),{cause:{code:'CERT_HAS_EXPIRED'}});
  throw Error('Rota inesperada '+path);
 };
 try{
  const result=await communicationQuery({name:'Teste Único',identity:{},start:'2026-08-01',end:'2026-08-30'});
  assert.equal(result.failed,1);assert.equal(result.unavailable.length,1);
  assert.match(result.unavailable[0].reason,/certificado.*vencido/i);
  assert.equal(result.rows[0].source,'STF');assert.equal(result.nextOffset,null);
 }finally{global.fetch=original;}
});
test('discursos RTF e Base64 da Câmara preservam acentos, unicode e excluem metadados',()=>{
 const {rtfSpeechText}=require('../lib/mandate-speech-text');
 const {restSpeechText,decodeSpeechXml}=require('../lib/mandate-communication');
 const rtf=String.raw`{\rtf1\ansi\ansicpg1252{\fonttbl{\f0 Arial;}}{\*\generator Oculto;}Fernando M\'e1ximo\par Sa\u250?de e educa\'e7\'e3o.}`;
 const text=rtfSpeechText(rtf);
 assert.equal(text,'Fernando Máximo\nSaúde e educação.');
 assert.equal(restSpeechText(Buffer.from(rtf).toString('base64')),text);
 assert.equal(decodeSpeechXml('<sessao><discursoRTFBase64>'+Buffer.from(rtf).toString('base64')+'</discursoRTFBase64></sessao>'),text);
});

test('notas do Senado preservam oradores, continuação e menções sem trocar o autor',()=>{
 const {senateNoteSections}=require('../lib/mandate-communication');
 const sections=senateNoteSections(JSON.stringify({notasTaquigraficas:{quartos:[
  {codigo:1,itens:{nomeOrador:'Maria Silva'},texto:'A SRA. MARIA SILVA (Partido - UF) – Cito Fernando Máximo.'},
  {codigo:2,itens:{nomeOrador:'Maria Silva'},texto:'Continuação da mesma fala.'},
  {codigo:3,itens:[{nomeOrador:'Fernando Máximo'},{nomeOrador:'José Silva'}],texto:'O SR. FERNANDO MÁXIMO (Partido - UF) – Minha fala.\nO SR. JOSÉ SILVA (Partido - UF) – Outra fala.'}
 ]}}));
 assert.deepEqual(sections.map(r=>r.author),['MARIA SILVA','FERNANDO MÁXIMO','JOSÉ SILVA']);
 assert.match(sections[0].text,/Continuação/);
 assert.ok(!sections[1].text.includes('Outra fala'));
});
test('comissões do Senado são consultadas em intervalos de até 30 dias e sem reuniões privadas',async()=>{
 const original=global.fetch,calls=[];
 global.fetch=async url=>{
  const path=String(url);calls.push(path);
  if(path.includes('ListarDiscursosPlenario'))return new Response('<sessoesDiscursos/>');
  if(path.includes('/eventos?'))return Response.json({dados:[],links:[]});
  if(path.includes('/plenario/lista/discursos/'))return Response.json({DiscursosSessao:{Sessoes:{}}});
  if(path.includes('postsnoticias'))return Response.json([]);
  if(path.includes('/comissao/agenda/'))return Response.json({AgendaReuniao:{reunioes:{reuniao:[
   {codigo:777001,realizada:'true',secreta:'false',dataInicio:'2026-05-20',colegiadoCriador:{sigla:'CDH'}},
   {codigo:777002,realizada:'true',secreta:'true',dataInicio:'2026-05-20'}
  ]}}});
  if(path.endsWith('/taquigrafia/notas/reuniao/777001'))return Response.json({notasTaquigraficas:{quartos:[{codigo:1,itens:{nomeOrador:'Maria Silva'},texto:'A SRA. MARIA SILVA (Partido - UF) – Cito Teste Senado Isolado.'}]}});
  throw Error('Rota inesperada '+path);
 };
 try{
  const result=await communicationQuery({name:'Teste Senado Isolado',identity:{},start:'2026-05-01',end:'2026-06-01'});
  assert.equal(result.rows.length,1);assert.equal(result.rows[0].source,'Senado');
  assert.equal(result.rows[0].relation,'Menção ao cliente');
  assert.equal(result.rows[0].author,'MARIA SILVA');assert.equal(result.total,1);
  assert.equal(result.unavailable.length,0);
  assert.ok(calls.some(url=>url.includes('/comissao/agenda/20260501/20260530.json')));
  assert.ok(calls.some(url=>url.includes('/comissao/agenda/20260531/20260601.json')));
  assert.ok(!calls.some(url=>url.endsWith('/777002')));
 }finally{global.fetch=original;}
});
