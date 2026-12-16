const {test}=require('node:test');const assert=require('node:assert/strict');
const {changes,money,formatMoney,normalize,browseAmendments,transferPages,siop,siopPayloadIncludesAmendment}=require('../lib/amendments-core');
const row={id:'1',source:'transferegov',amendment:'202543600004',beneficiary:'Porto Velho',status:'OB Enviada à instituição bancária para pagamento',date:'2025-10-01',amount:null,payment:false,detail:''};
test('baseline and unchanged snapshots never generate payment alerts',()=>{assert.deepEqual(changes(null,[row]),[]);assert.deepEqual(changes([row],[{...row}]),[]);assert.equal(changes([], [row])[0].payment,false);});
test('status, date and amount changes are detected; records disappearing are not payments',()=>{assert.equal(changes([row],[{...row,status:'Cancelada'}]).length,1);assert.equal(changes([row],[{...row,date:'2025-10-02'}]).length,1);assert.equal(changes([row],[{...row,amount:1}]).length,1);assert.deepEqual(changes([row],[]),[]);});
test('Brazilian amounts, zero and missing values remain distinct',()=>{assert.equal(money('1.234,56'),1234.56);assert.equal(money('0,00'),0);assert.equal(money(null),null);assert.equal(money('inválido'),null);assert.equal(normalize('Dr. Fernando Máximo'),normalize('DR FERNANDO MAXIMO'));});
test('published amount descriptions use Brazilian currency without inventing missing values',()=>{assert.match(formatMoney('1.234,56'),/R\$\s*1\.234,56/);assert.match(formatMoney(0),/R\$\s*0,00/);assert.equal(formatMoney(null),'não informado pela fonte');});
test('SIOP detail formats dotação, empenho and impedimento as reais',async()=>{
 const original=global.fetch;
 global.fetch=async()=>Response.json({data:{itens:[{classificacao:{emenda:'43600004',exercicio:'2025',autor:'4360',programacao:'360001',dotacao:'1'},valor:{dotacao:1234.56},detalhamento:[{classificacao:{beneficiario:'12345678000190'},valor:{beneficiario:100,empenhado:50.5,impedimento:0}}]}]}});
 try{const rows=await siop({siopToken:'test',authorCode:'4360',year:2025});assert.equal(rows.length,1);assert.match(rows[0].detail,/Dotação: R\$\s*1\.234,56; empenhado: R\$\s*50,50; impedimento: R\$\s*0,00/);}finally{global.fetch=original;}
});
test('SIOP raw response is associated by its eight-digit amendment and exercise',()=>{
 const payload=JSON.stringify({data:{itens:[{classificacao:{emenda:'43600009',exercicio:'2026',autor:'4360',programacao:'20.36901.10.302.5118.8535.0011',dotacao:'9999.6.1001.4440.6'},detalhamento:[{classificacao:{beneficiario:'12345678000190'}}]}]}});
 assert.equal(siopPayloadIncludesAmendment(payload,'202643600009'),true);
 assert.equal(siopPayloadIncludesAmendment(payload,'202543600009'),false);
 assert.equal(siopPayloadIncludesAmendment(payload,'202643600008'),false);
 assert.equal(siopPayloadIncludesAmendment('{','202643600009'),false);
});
test('new Transferegov pagination reads all pages',async()=>{const original=global.fetch;const calls=[];global.fetch=async url=>{calls.push(String(url));const page=new URL(url).searchParams.get('pagina');return new Response(JSON.stringify({data:[{id:page}],total_pages:2}));};try{assert.deepEqual(await transferPages('planos-acao-especiais',{ano_emenda_parlamentar_plano_acao:'2025'}),[{id:'1'},{id:'2'}]);assert.equal(calls.length,2);}finally{global.fetch=original;}});
test('general search removes author filter but preserves year and page',async()=>{const original=global.fetch;let called;global.fetch=async url=>{called=new URL(url);return new Response(JSON.stringify({data:[],total_pages:0,total_items:0}));};try{await browseAmendments({name:'cliente',year:2025,authorCode:'4360'},'transferegov',2,true);assert.equal(called.searchParams.get('ano_emenda_parlamentar_plano_acao'),'2025');assert.equal(called.searchParams.has('codigo_parlamentar_emenda_plano_acao'),false);assert.equal(called.searchParams.get('pagina'),'2');}finally{global.fetch=original;}});
test('missing credentials fail explicitly instead of returning empty success',async()=>{await assert.rejects(()=>siop({}),/token SIOP/);await assert.rejects(()=>browseAmendments({year:2025},'transparencia',1,true),/chave/);});
test('public GET retries one transient upstream failure',async()=>{const {json}=require('../lib/amendments-core');const original=global.fetch;let calls=0;global.fetch=async()=>++calls===1?new Response('',{status:504}):Response.json({ok:true});try{assert.deepEqual(await json('https://dadosabertos.camara.leg.br/api/v2/deputados/1'),{ok:true});assert.equal(calls,2);}finally{global.fetch=original;}});
test('public GET retries one transient network failure',async()=>{const {json}=require('../lib/amendments-core');const original=global.fetch;let calls=0;global.fetch=async()=>{if(++calls===1)throw new Error('temporary timeout');return Response.json({ok:true});};try{assert.deepEqual(await json('https://api-publica.transferegov.gestao.gov.br/discricionarias/todos-programas'),{ok:true});assert.equal(calls,2);}finally{global.fetch=original;}});
test('authenticated POST is not retried automatically',async()=>{const {json}=require('../lib/amendments-core');const original=global.fetch;let calls=0;global.fetch=async()=>{calls++;return new Response('',{status:503});};try{await assert.rejects(()=>json('https://www.siop.planejamento.gov.br/modulo/impositivo/itens/api',{method:'POST'}),/HTTP 503/);assert.equal(calls,1);}finally{global.fetch=original;}});
test('SIOP HTTP 200 semantic failures use safe, distinct codes',async()=>{
 const original=global.fetch;
 const cases=[
  [{errors:[{message:'secret backend information'}]},'SIOP_GRAPHQL_ERROR'],
  [{data:{itens:{unexpected:'secret backend information'}}},'SIOP_INVALID_RESPONSE'],
  [null,'SIOP_INVALID_RESPONSE'],
  [{data:{itens:[{classificacao:{emenda:'43600004',exercicio:'2025',autor:'9999'}}]}},'SIOP_SCOPE_MISMATCH'],
 ];
 try{for(const [body,code] of cases){
  global.fetch=async()=>Response.json(body);
  await assert.rejects(()=>siop({siopToken:'synthetic-token',authorCode:'4360',year:2025}),error=>error.failureCode===code&&!/secret backend information|synthetic-token/.test(error.message));
 }}finally{global.fetch=original;}
});
test('Portal HTTP 200 with blocked-key text is an error and stops subsequent requests',async()=>{
 const {json}=require('../lib/amendments-core');const original=global.fetch;let calls=0;
 global.fetch=async()=>{calls++;return new Response('Usuário bloqueado, pois o limite de acesso à API de Dados foi atingido!',{headers:{'content-type':'text/plain;charset=UTF-8'}});};
 try{for(let i=0;i<2;i++)await assert.rejects(()=>json('https://api.portaldatransparencia.gov.br/api-de-dados/emendas',{headers:{'chave-api-dados':'blocked-test'}}),/chave bloqueada por limite/);assert.equal(calls,1);}finally{global.fetch=original;}
});
