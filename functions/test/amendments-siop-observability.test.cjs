const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createStore,instance,core}=require('./helpers/fns-monitor-memory.cjs');

test('falha semântica do SIOP gera evento ligado à tentativa sem texto livre',async()=>{
  const store=createStore(),run=instance(store,'review-a',{disableFns:true});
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

for(const actor of ['scheduler','member-without-credential'])test(`SIOP ausente em ${actor} preserva os dados, posição e sucesso anteriores`,async()=>{
 const store=createStore(),run=instance(store,'review-a',{disableFns:true});
 run.control.siopRows=[run.siopRow];
 await run.module.syncAmendments(run.tenant,2026,{forceSourceRefresh:true});
 const path=`${run.root}/sources/2026-siop`,before=store.records.get(path);
 assert.ok(before.rows.length);
 const position='2026-12-15T12:00:00Z';before.sourcePublishedAt=position;
 store.records.set(run.root,{...store.records.get(run.root),siopCredentialScope:'user'});
 await run.module.syncAmendments(run.tenant,2026,{forceSourceRefresh:true,...(actor==='scheduler'?{}:{actorUid:run.tenant})});
 const after=store.records.get(path);
 assert.equal(after.status,'not_configured');
 assert.deepEqual(after.rows,before.rows);
 assert.equal(after.successAt.toMillis(),before.successAt.toMillis());
 assert.equal(after.sourcePublishedAt,position);
 assert.match(after.message,/última coleta autenticada preservados/);
 assert.equal(after.mandatoHealth.lastGoodSnapshot.successAt.toMillis(),before.mandatoHealth.lastGoodSnapshot.successAt.toMillis());
});
