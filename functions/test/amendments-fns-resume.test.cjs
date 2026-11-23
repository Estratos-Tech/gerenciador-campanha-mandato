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
