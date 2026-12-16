const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fnsForAmendment,normalizeFnsProposal,withFnsCollection,mergeFnsSnapshot,shouldSkipFreshFnsSnapshot}=require('../lib/amendments-fns');
const {captureSourcePayloads,sourcePayloadHashMatches}=require('../lib/amendments-core');
const fixture=require('./fixtures/fns-public-proposal.json');
const code='202643600007',cnpj='12345678000190';
const siop=[{source:'siop',amendment:code,beneficiary:cnpj}];
const page=(items,entities=false,total=items.length,index=0,pages=total?1:0)=>({resultado:entities?{dados:items,total,pagina:index,totalPaginas:pages}:{itensPagina:items,totalItens:total,numeroPagina:index,totalPaginas:pages}});
const entity={cpfCnpj:cnpj,razaoSocial:'FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO',uf:'RO',municipio:'Porto Velho',codigoMunicipioIBGE:'1100205',esferaAdministrativa:'MUNICIPAL'};
const group={coTipoProposta:'INCREMENTO MAC',dsTipoRecurso:'EMENDA INDIVIDUAL'};

test('atualização manual do FNS ignora o cooldown de frescor',()=>{
 const now=1_800_000_000_000,cooldown=60_000,checkedAt=now-1_000;
 assert.equal(shouldSkipFreshFnsSnapshot(checkedAt,cooldown,false,now),true);
 assert.equal(shouldSkipFreshFnsSnapshot(checkedAt,cooldown,true,now),false);
 assert.equal(shouldSkipFreshFnsSnapshot(now-cooldown-1,cooldown,false,now),false);
});
function portal(handler){const seen=[];global.fetch=async(url,init)=>{const parsed=new URL(url);seen.push({url:parsed,init});return Response.json(await handler(parsed,seen.length));};return seen;}
function normal(url){
 if(url.pathname.endsWith('/entidades'))return page([entity],true);
 if(url.pathname.endsWith('/obter-proposta'))return {resultado:fixture};
 if(url.searchParams.has('tpProposta'))return page([{nuProposta:fixture.nuProposta}]);
 return page([group]);
}

test('portal FNS é público, mantém evidência bruta e não transforma pago agregado em pagamento da emenda',async()=>{
 const original=global.fetch;
 try{
  const seen=portal(normal);
  const captured=await captureSourcePayloads(()=>withFnsCollection(async()=>{
   const rows=await fnsForAmendment(code,2026,siop);
   await fnsForAmendment(code,2026,siop); // Cache belongs only to this collection.
   return rows;
  }));
  assert.ifError(captured.error);assert.equal(seen.length,4);assert.equal(captured.payloads.length,4);
  assert.equal(captured.result.length,1);const row=captured.result[0];
  assert.equal(row.amendment,code);assert.equal(row.beneficiary,'FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO');assert.equal(row.beneficiaryDocument,cnpj);assert.equal(row.beneficiaryRole,'proposal_recipient');assert.equal(row.amount,100);
  assert.equal(row.objectStage,'proposal');assert.equal(row.payment,false);assert.equal(row.coverageStatus,'partial');assert.equal(row.paid,undefined);assert.equal(row.committed,undefined);
  assert.equal(row.municipality,'Porto Velho');assert.equal(row.municipalityIbge,'1100205');assert.equal(row.uf,'RO');assert.match(row.detail,/Município: Porto Velho; UF: RO/);
  assert.equal(seen[0].url.searchParams.get('cpfCnpjUg'),cnpj);
  assert.equal(seen[1].url.searchParams.get('coMunicipioIbge'),'1100205');
  assert.equal(seen[2].url.searchParams.get('tpProposta'),'INCREMENTO MAC');
  for(const request of seen){assert.equal(request.url.hostname,'consultafns.saude.gov.br');assert.equal(request.init.redirect,'error');assert.equal(new Headers(request.init.headers).get('Authorization'),null);}
  assert.ok(captured.payloads.some(p=>p.payload.includes('coEmendaPolitica')));
  await withFnsCollection(()=>fnsForAmendment(code,2026,siop));assert.equal(seen.length,8); // No cross-tenant/process cache.
 }finally{global.fetch=original;}
});

test('FNS adia no orçamento da fatia e retoma pelas respostas persistidas sem repetir pedidos',async()=>{
 const original=global.fetch,stored=new Map();
 try{
  const seen=portal(normal),checkpoint={read:async url=>stored.get(url)||null,write:async(url,body)=>{stored.set(url,body);}};
  await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,siop),{maxRequests:2,checkpoint}),/adiada.*orçamento interno/i);
  assert.equal(seen.length,2);assert.equal(stored.size,2);
  const rows=await withFnsCollection(()=>fnsForAmendment(code,2026,siop),{maxRequests:2,checkpoint});
  assert.equal(rows.length,1);assert.equal(seen.length,4);assert.equal(stored.size,4);
 }finally{global.fetch=original;}
});

test('vínculo FNS usa exercício, emenda completa e CNPJ; ID não muda com situação/valor',()=>{
 const rows=normalizeFnsProposal(fixture,code,2026,cnpj);
 assert.deepEqual(rows[0].proposalBankOrders,[{number:'2026OB000001',date:'2026-01-01T00:00:00.000Z',amount:900}]);
 assert.equal(rows[0].payment,false);
 assert.equal(rows[0].beneficiary,'');assert.equal(rows[0].beneficiaryDocument,cnpj);assert.equal(rows[0].beneficiaryRole,'proposal_recipient');
 assert.equal(normalizeFnsProposal(fixture,'202643600008',2026,cnpj).length,0);
 assert.equal(normalizeFnsProposal(fixture,'202543600007',2025,cnpj).length,0);
 assert.throws(()=>normalizeFnsProposal(fixture,code,2026,'99999999000199'),/CNPJ/);
 const altered=structuredClone(fixture);altered.parlamentares[0].vlIndObjeto=200;altered.situacao.descricaoSituacaoproposta='Em análise';
 assert.equal(normalizeFnsProposal(altered,code,2026,cnpj)[0].id,rows[0].id);
 const absent=structuredClone(fixture);delete absent.parlamentares[0].vlIndObjeto;
 assert.equal(normalizeFnsProposal(absent,code,2026,cnpj)[0].amount,null);
 const withoutName=normalizeFnsProposal(fixture,code,2026,cnpj,{ibge:'260545',uf:'PE'})[0];
 assert.equal(withoutName.municipality,undefined);assert.equal(withoutName.municipalityIbge,'260545');assert.match(withoutName.detail,/Município: nome não publicado/);
 assert.throws(()=>normalizeFnsProposal({...fixture,parlamentares:[{coEmendaPolitica:'0007',nuAnoExercicio:'2026'}]},code,2026,cnpj),/autoria/);
});

test('FNS bloqueia vínculo de outro código/fonte antes de consultar e informa beneficiário fora da cobertura',async()=>{
 const original=global.fetch;
 try{
  const seen=portal(()=>page([],true));
  for(const target of [[{...siop[0],amendment:'202643600008'}],[{...siop[0],source:'transparencia'}]])await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,target)),/CNPJ de beneficiário/);
  assert.equal(seen.length,0);
  await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,siop)),/não confirma ausência/);
 }finally{global.fetch=original;}
});

test('FNS valida paginação, inclui segunda página e deduplica propostas',async()=>{
 const original=global.fetch;
 try{
  const seen=portal(url=>{
   if(url.pathname.endsWith('/consultar')&&!url.searchParams.has('tpProposta')){
    const second=url.searchParams.get('page')==='2';
    return page([second?{...group,coTipoProposta:'EQUIPAMENTO'}:group],false,2,second?1:0,2);
   }
   return normal(url);
  });
  assert.equal((await withFnsCollection(()=>fnsForAmendment(code,2026,siop))).length,1);
  assert.equal(seen.filter(r=>r.url.pathname.endsWith('/obter-proposta')).length,1);
  portal(url=>url.pathname.endsWith('/entidades')?page([entity],true,2,0,2):normal(url));
  await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,siop)),/Paginação|repetiu/);
  portal(()=>page([entity],true,201,0,3));
  await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,siop)),/volume/);
 }finally{global.fetch=original;}
});

test('FNS rejeita HTML/login, HTTP 403, corpo excessivo e detalhe inconsistente sem retry',async()=>{
 const original=global.fetch;
 try{
  for(const status of [403]){let requests=0;global.fetch=async()=>{requests++;return new Response('',{status});};await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,siop)),new RegExp(`HTTP ${status}`));assert.equal(requests,1);}
  global.fetch=async()=>new Response('<html>login</html>',{headers:{'content-type':'text/html'}});
  await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,siop)),/CAPTCHA/);
  global.fetch=async()=>new Response('{}',{headers:{'content-type':'application/json','content-length':'2000001'}});
  await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,siop)),/2 MB/);
  portal(url=>url.pathname.endsWith('/obter-proposta')?{resultado:{...fixture,nuProposta:'00000000000000000'}}:normal(url));
  await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,siop)),/identidade/);
 }finally{global.fetch=original;}
});


test('snapshot FNS parcial preserva propostas não reencontradas e deixa legado para o arquivo histórico',()=>{
 const row=normalizeFnsProposal(fixture,code,2026,cnpj)[0];
 const preserved=mergeFnsSnapshot([row],[]);
 assert.equal(preserved[0].id,row.id);assert.match(preserved[0].coverageMessage,/Snapshot anterior/);
 const changed={...row,amount:200};assert.deepEqual(mergeFnsSnapshot([row],[changed]),[changed]);
 assert.deepEqual(mergeFnsSnapshot([{...row,id:'recurso-legacy'}],[row]),[row]);
 assert.throws(()=>mergeFnsSnapshot(Array.from({length:401},(_,i)=>({...row,id:`fns-${i}`})),[]),/quatrocentos/);
});

test('hash confere bytes públicos e JSON legado sem quebrar leitura da evidência',()=>{
 const {createHash}=require('node:crypto');const hash=s=>createHash('sha256').update(s).digest('hex');
 const body=' { "resultado": {"valor": 100} }\n';
 assert.equal(sourcePayloadHashMatches(body,hash(body)),true);
 assert.equal(sourcePayloadHashMatches(body,hash(JSON.stringify(JSON.parse(body)))) ,true);
 assert.equal(sourcePayloadHashMatches(body,hash('alterado')),false);
});

test('monitor FNS coleta sem sectorAccess e classifica HTTP 403 como acesso recusado',async()=>{
 const {collectSectorMonitor}=require('../lib/amendments-sector');const original=global.fetch;
 try{
  portal(normal);
  const result=await collectSectorMonitor('investsus-fns',[{code,siopRows:siop}],{year:2026});
  assert.deepEqual(result.succeededCodes,[code]);assert.equal(result.rows.length,1);assert.equal(result.coveragePartial,true);
  global.fetch=async()=>new Response('',{status:403});
  const failed=await collectSectorMonitor('investsus-fns',[{code,siopRows:siop}],{year:2026});
  assert.equal(failed.failures[0].reason,'unauthorized');assert.equal(failed.failures[0].failureCode,'HTTP_403_ACCESS_REFUSED');assert.deepEqual(failed.succeededCodes,[]);
 }finally{global.fetch=original;}
});

test('monitor FNS concede uma fatia independente a cada emenda',async()=>{
 const {collectSectorMonitor,sectorForAmendment}=require('../lib/amendments-sector');const original=global.fetch;
 try{
  const seen=portal(normal),second='202643600008',targets=[{code,siopRows:siop},{code:second,siopRows:[{...siop[0],amendment:second}]}];
  const loader=(source,target,config,rows)=>withFnsCollection(()=>sectorForAmendment(source,target,config,rows),{maxRequests:1});
  const result=await collectSectorMonitor('investsus-fns',targets,{year:2026},loader);
  assert.equal(seen.length,2,'a primeira emenda não pode consumir a fatia da segunda');
  assert.equal(result.failures.length,2);assert.ok(result.failures.every(item=>item.reason==='deferred'));
 }finally{global.fetch=original;}
});

test('referência pública local usa o mesmo coletor sem fabricar proveniência SIOP',async()=>{
 const {fnsForPublicReference}=require('../lib/amendments-fns');const original=global.fetch;
 try{const seen=portal(normal);const rows=await withFnsCollection(()=>fnsForPublicReference(code,2026,cnpj));assert.equal(rows.length,1);assert.equal(seen.length,4);assert.equal(rows[0].payment,false);await assert.rejects(()=>withFnsCollection(()=>fnsForPublicReference('43600007',2026,cnpj)),/inválida/);}finally{global.fetch=original;}
});


test('FNS aceita a quantidade oficial de beneficiários e adia somente por orçamento operacional',async()=>{
 const {classifySectorMonitorFailure}=require('../lib/amendments-sector');
 const original=global.fetch;
 try{
  const seen=portal(()=>{throw Error('Não deve haver HTTP sem orçamento.');});
  for(const count of [1,19,101,251]){
   const rows=Array.from({length:count},(_,index)=>({...siop[0],beneficiary:String(12345678000100+index)}));
   let captured;
   await assert.rejects(()=>withFnsCollection(()=>fnsForAmendment(code,2026,rows),{requestBudget:{take:()=>false}}),error=>{captured=error;return /orçamento interno/.test(error.message);});
   assert.equal(classifySectorMonitorFailure('investsus-fns',code,captured).failureCode,'COLLECTION_BUDGET_DEFERRED');
  }
  assert.equal(seen.length,0);
 }finally{global.fetch=original;}
 for(const message of ['Mais de vinte grupos de propostas FNS','Mais de sessenta propostas FNS'])assert.equal(classifySectorMonitorFailure('investsus-fns',code,Error(message)).failureCode,'RESPONSE_LIMIT_EXCEEDED');
});

test('número público de Parcerias permite conferir a proposta FNS sem vínculo municipal', async () => {
  const original=global.fetch;
  try {
    portal(url=>url.pathname.endsWith('/entidades') ? page([],true) : normal(url));
    const reference={source:'parcerias',amendment:code,objectStage:'proposal',proposalNumber:fixture.nuProposta,beneficiaryDocument:cnpj};
    const found=await withFnsCollection(()=>fnsForAmendment(code,2026,[...siop,reference]));
    assert.equal(found.length,1);
    assert.equal(found[0].proposalNumber,fixture.nuProposta);
    assert.equal(found[0].coverageStatus,'partial');
  } finally {global.fetch=original;}
});
