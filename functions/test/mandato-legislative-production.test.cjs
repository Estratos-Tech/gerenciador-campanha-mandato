const {test}=require('node:test'),assert=require('node:assert/strict');
const {collectLegislativeProduction}=require('../lib/mandato-legislative-production');
test('C06 autoria da Câmara fixa identidade e ano e preserva detalhe indisponível sem inventar fase',async()=>{
 const calls=[];
 const result=await collectLegislativeProduction({source:'camara',id:'999999'},{year:2026,page:1,relation:'author'},async url=>{
  calls.push(url);const parsed=new URL(url);
  if(parsed.pathname.endsWith('/proposicoes')){
   assert.equal(parsed.searchParams.get('idDeputadoAutor'),'999999');assert.equal(parsed.searchParams.get('ano'),'2026');
   return {dados:[{id:1,ano:2026,numero:1,siglaTipo:'PL',ementa:'Sintética'}],links:[{rel:'next'}]};
  }
  throw Error('Detalhe simulado indisponível');
 });
 assert.equal(result.rows[0].detailAvailable,false);assert.equal(result.rows[0].phase,null);assert.equal(result.hasMore,true);
 assert.equal(calls.length,2);assert.equal(result.scope,'PROVIDER_PAGE');
 const unsupported=await collectLegislativeProduction({source:'camara',id:'999999'},{year:2026,page:1,relation:'rapporteur'},async()=>{throw Error('Não deve consultar fonte sem conector');});
 assert.equal(unsupported.supported,false);
});
test('C06 dados de outro exercício e duplicação da fonte invalidam a página',async()=>{
 for(const dados of [[{id:1,ano:2025}],[{id:1,ano:2026},{id:1,ano:2026}]])
  await assert.rejects(collectLegislativeProduction({source:'camara',id:'999999'},{year:2026,page:1,relation:'author'},async()=>({dados,links:[]})));
});
test('C06 Senado usa filtros documentados de autoria e relatoria e valida o parlamentar retornado',async()=>{
 const identity={source:'senado',id:'999999'},q={year:2026,page:1,relation:'rapporteur',commission:'10',phase:'RELATOR'};
 const request=async url=>{
  const parsed=new URL(url);assert.equal(parsed.pathname,'/dadosabertos/processo/relatoria');
  assert.equal(parsed.searchParams.get('codigoParlamentar'),'999999');assert.equal(parsed.searchParams.get('codigoColegiado'),'10');
  return [{id:2,idProcesso:1,codigoParlamentar:999999,identificacaoProcesso:'PL 1/2026',ementaProcesso:'Sintética',codigoColegiado:10}];
 };
 const result=await collectLegislativeProduction(identity,q,request);assert.equal(result.rows[0].id,'senado-1:2');assert.equal(result.rows[0].commission,'10');
 await assert.rejects(collectLegislativeProduction(identity,q,async()=>[{id:2,idProcesso:1,codigoParlamentar:888888,identificacaoProcesso:'PL 1/2026'}]));
 const authors=await collectLegislativeProduction(identity,{year:2026,page:1,relation:'author'},async url=>{
  assert.equal(new URL(url).searchParams.get('codigoParlamentarAutor'),'999999');return [{id:1,identificacao:'PL 1/2026',ementa:'Sintética'}];
 });assert.equal(authors.rows[0].relation,'author');
});
