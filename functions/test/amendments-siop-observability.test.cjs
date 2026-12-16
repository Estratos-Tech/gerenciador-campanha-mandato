const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createStore,instance,core}=require('./helpers/fns-monitor-memory.cjs');

test('falha semântica do SIOP gera evento ligado à tentativa sem texto livre',async()=>{
  const store=createStore(),run=instance(store);
  run.control.siopError=new core.SiopSemanticError('SIOP_GRAPHQL_ERROR','SIOP recusou a consulta.');
  await run.module.syncAmendments(run.tenant,2026,{forceSourceRefresh:true});
  const snapshot=store.records.get(`${run.root}/sources/2026-siop`);
  const failure=run.control.observedFailures?.find(item=>item.failureCode==='SIOP_GRAPHQL_ERROR');
  assert.equal(snapshot.status,'error');
  assert.ok(failure);
  assert.equal(failure.source,'siop');
  assert.equal(failure.targetId,'2026');
  assert.match(failure.connectorRunId,/2026-siop$/);
  assert.equal(failure.stage,'response-validation');
  assert.doesNotMatch(JSON.stringify(failure),/token|cpf|senha|graphql.*message/i);
});
