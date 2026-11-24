const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createStore,instance,fixture}=require('./helpers/fns-monitor-memory.cjs');

const page=(items,entities=false)=>({resultado:entities?{dados:items,total:items.length,pagina:0,totalPaginas:items.length?1:0}:{itensPagina:items,totalItens:items.length,numeroPagina:0,totalPaginas:items.length?1:0}});

test('monitor FNS distribui a coleta em fatias e retoma respostas válidas sem repetir HTTP',async t=>{
  const store=createStore(),first=instance(store),numbers=Array.from({length:21},(_,index)=>`36${String(index).padStart(15,'0')}`);
  let requests=0;
  t.mock.method(global,'fetch',async input=>{
    requests++;const url=new URL(input);
    if(url.pathname.endsWith('/entidades'))return Response.json(page([{cpfCnpj:first.cnpj,uf:'RO',codigoMunicipioIBGE:'110001',esferaAdministrativa:'MUNICIPAL'}],true));
    if(url.pathname.endsWith('/consultar')&&!url.searchParams.has('tpProposta'))return Response.json(page([{coTipoProposta:'INCREMENTO MAC',dsTipoRecurso:'EMENDA INDIVIDUAL'}]));
    if(url.pathname.endsWith('/consultar'))return Response.json(page(numbers.map(nuProposta=>({nuProposta}))));
    const nuProposta=url.searchParams.get('nuProposta');
    return Response.json({resultado:{...fixture,nuProposta}});
  });

  await first.module.syncAmendments(first.tenant);
  const partial=store.records.get(first.source);
  assert.equal(requests,20);assert.equal(partial.status,'partial');assert.equal(partial.failedCount,0);assert.equal(partial.deferredCount,1);
  assert.equal(partial.deferredTargets[0].failureCode,'COLLECTION_BUDGET_DEFERRED');
  assert.equal(first.control.observedDeferrals[0].targetId,first.code);
  const work=[...store.records].find(([path])=>path.startsWith(first.root+'/fnsWork/'))?.[1];
  assert.equal(work.status,'deferred');

  first.expire();
  const second=instance(store);
  await second.module.syncAmendments(second.tenant);
  const complete=store.records.get(second.source);
  assert.equal(requests,24,'as vinte respostas do primeiro ciclo devem vir do checkpoint');
  assert.equal(complete.deferredCount,0);assert.equal(complete.deferredTargets.length,0);
  assert.equal(complete.rows.filter(row=>row.amendment===second.code).length,21);
  const resumed=[...store.records].find(([path])=>path.startsWith(second.root+'/fnsWork/'))?.[1];
  assert.equal(resumed.status,'complete');
});


test('monitor FNS retoma emenda com dezenove beneficiários oficiais sem rejeitar toda a coleta',async t=>{
  const store=createStore(),first=instance(store);
  const beneficiaries=Array.from({length:19},(_,index)=>String(12345678000100+index));
  first.control.siopRows=beneficiaries.map((beneficiary,index)=>({id:'siop-beneficiary-'+index,source:'siop',amendment:first.code,beneficiary,budgetUnit:'36901',date:'',status:'Indicação',amount:null,payment:false,detail:''}));
  let requests=0;
  t.mock.method(global,'fetch',async input=>{
    requests++;const url=new URL(input),cnpj=url.searchParams.get('cpfCnpjUg');
    if(url.pathname.endsWith('/entidades')){
      const index=beneficiaries.indexOf(cnpj);
      return Response.json(page([{cpfCnpj:cnpj,uf:'RO',codigoMunicipioIBGE:String(110001+index),esferaAdministrativa:'MUNICIPAL'}],true));
    }
    return Response.json(page([]));
  });
  await first.module.syncAmendments(first.tenant);
  const partial=store.records.get(first.source);
  assert.equal(requests,20);assert.equal(partial.failedCount,0);assert.equal(partial.deferredCount,1);
  assert.equal(partial.deferredTargets[0].failureCode,'COLLECTION_BUDGET_DEFERRED');
  first.expire();
  const second=instance(store);second.control.siopRows=first.control.siopRows;
  await second.module.syncAmendments(second.tenant);
  const complete=store.records.get(second.source);
  assert.equal(requests,38,'respostas anteriores são reutilizadas na continuação');
  assert.equal(complete.failedCount,0);assert.equal(complete.deferredCount,0);
  assert.equal(complete.rows.length,0,'consulta vazia não fabrica valores nem propostas');
  assert.match(complete.message,/não confirma ausência de repasses/);
});
