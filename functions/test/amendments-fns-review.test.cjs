const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Serializer}=require('@google-cloud/firestore/build/src/serializer');
const {normalizeFnsProposal,mergeFnsSnapshot}=require('../lib/amendments-fns');
const {captureSourcePayloads,sourcePayloadHashMatches}=require('../lib/amendments-core');
const {collectSectorMonitor}=require('../lib/amendments-sector');
const fixture=require('./fixtures/fns-public-proposal.json');
const code='202643600007',cnpj=fixture.cnpj;
const serializer=new Serializer({_settings:{ignoreUndefinedProperties:false}});

test('revisão FNS: proposta sem tipo permanece na evidência e é serializável pelo Firestore',()=>{
 for(const optional of [undefined,null,'']){
  const proposal=structuredClone(fixture);proposal.coTipoProposta=optional;
  delete proposal.parlamentares[0].vlIndObjeto;delete proposal.situacao;
  const rows=normalizeFnsProposal(proposal,code,2026,cnpj);
  assert.equal(rows.length,1);assert.equal(rows[0].amount,null);assert.equal(rows[0].payment,false);
  assert.equal(Object.hasOwn(rows[0],'object'),false);
  assert.doesNotThrow(()=>serializer.encodeFields({rows}));
 }
});

test('revisão FNS: migração parcial mantém legado da emenda que falhou e substitui somente o sucesso',()=>{
 const other='202643600009';
 const current=normalizeFnsProposal(fixture,code,2026,cnpj)[0];
 const legacyA={...current,id:'recurso-antigo-a',objectStage:'indication'};
 const legacyB={...current,id:'recurso-antigo-b',amendment:other,amount:800,date:'2026-01-02',objectStage:'indication'};
 const previous=[legacyA,legacyB],before=structuredClone(previous);
 const rows=mergeFnsSnapshot(previous,[current],[code]);
 assert.equal(rows.length,2);assert.equal(rows.filter(r=>r.id===current.id).length,1);
 const preserved=rows.find(r=>r.id===legacyB.id);
 assert.ok(preserved,'legado da emenda que falhou precisa continuar ativo');
 for(const key of ['id','amendment','date','amount','status'])assert.equal(preserved[key],legacyB[key]);
 assert.equal(preserved.coverageStatus,'partial');assert.match(preserved.coverageMessage,/Snapshot anterior/);
 assert.deepEqual(previous,before);assert.doesNotThrow(()=>serializer.encodeFields({rows}));
 const replay=mergeFnsSnapshot(rows,[current],[code]);assert.deepEqual(replay,rows);
 const recovered=normalizeFnsProposal(fixture,other,2026,cnpj)[0];
 const allRecovered=mergeFnsSnapshot(replay,[recovered],[other]);
 assert.equal(allRecovered.length,2);assert.equal(allRecovered.some(r=>r.id.startsWith('recurso-')),false);
 assert.equal(mergeFnsSnapshot([legacyB],[],[other])[0].id,legacyB.id,'descoberta parcial vazia não remove o legado');
});

test('revisão FNS: HTTP 429 interrompe coleta, respeita Retry-After e preserva sucessos parciais',async(t)=>{
 const original=global.fetch,realNow=Date.now.bind(Date);let offset=0;
 t.mock.method(Date,'now',()=>realNow()+offset);
 const target=(code,beneficiary=cnpj)=>({code,siopRows:[{source:'siop',amendment:code,beneficiary}]});
 try{
  for(const retry of ['120','date',null,'invalid']){
   offset+=600000;let requests=0;
   const before=Date.now(),dateUntil=Math.ceil((before+180000)/1000)*1000;
   const header=retry==='date'?new Date(dateUntil).toUTCString():retry;
   global.fetch=async()=>{requests++;return new Response('',{status:429,headers:header?{'Retry-After':header}:{}});};
   const result=await collectSectorMonitor('investsus-fns',[target(code),target('202643600008'),target('202643600009','99999999000199')],{year:2026});
   assert.equal(requests,1,'um 429 precisa bloquear pedidos também para outro CNPJ');
   assert.deepEqual(result.succeededCodes,[]);assert.equal(result.failures.length,3);
   assert.ok(result.failures.every(f=>f.reason==='unavailable'));assert.deepEqual(result.rows,[]);
   assert.equal(result.coveragePartial,true);
   if(retry==='date')assert.equal(result.retryAfterAt,dateUntil);
   else{const delay=retry==='120'?120000:300000;assert.ok(result.retryAfterAt>=before+delay&&result.retryAfterAt<=Date.now()+delay);}
   const next=await collectSectorMonitor('investsus-fns',[target(code,'99999999000199')],{year:2026});
   assert.equal(requests,1,'nova coleta na instância também precisa respeitar a pausa');
   assert.equal(next.retryAfterAt,result.retryAfterAt);
  }
  // After the pause expires, one amendment can succeed before a later 429.
  offset+=600000;let requests=0;
  const page=items=>({resultado:{itensPagina:items,totalItens:items.length,totalPaginas:1,numeroPagina:0}});
  global.fetch=async url=>{
   requests++;const parsed=new URL(url);
   if(parsed.searchParams.get('cpfCnpjUg')==='99999999000199')return new Response('',{status:429,headers:{'Retry-After':'60'}});
   if(parsed.pathname.endsWith('/entidades'))return Response.json({resultado:{dados:[{cpfCnpj:cnpj,razaoSocial:'FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO',uf:'RO',municipio:'Porto Velho',codigoMunicipioIBGE:'1100205',esferaAdministrativa:'MUNICIPAL'}],total:1,totalPaginas:1,pagina:0}});
   if(parsed.pathname.endsWith('/obter-proposta'))return Response.json({resultado:fixture});
   return Response.json(page(parsed.searchParams.has('tpProposta')?[{nuProposta:fixture.nuProposta}]:[{coTipoProposta:'INCREMENTO MAC',dsTipoRecurso:'EMENDA INDIVIDUAL'}]));
  };
  const captured=await captureSourcePayloads(()=>collectSectorMonitor('investsus-fns',[target(code),target('202643600008','99999999000199'),target('202643600009','88888888000188')],{year:2026}));
  assert.ifError(captured.error);const result=captured.result;
  assert.equal(captured.payloads.length,4);assert.ok(captured.payloads.every(p=>p.capturedAt&&sourcePayloadHashMatches(p.payload,p.payloadHash)));
  assert.equal(requests,5);assert.deepEqual(result.succeededCodes,[code]);assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].amount,100);assert.equal(result.rows[0].payment,false);assert.equal(result.failures.length,2);
  assert.doesNotThrow(()=>serializer.encodeFields(result));
 }finally{global.fetch=original;}
});
