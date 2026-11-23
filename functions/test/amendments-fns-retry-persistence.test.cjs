const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createStore,instance,Timestamp}=require('./helpers/fns-monitor-memory.cjs');

function fakeTime(t){let now=Date.now();t.mock.method(Date,'now',()=>now);return {advance:ms=>now+=ms,now:()=>now};}

test('Retry-After sobrevive à falha de connectorRuns na migração legada e bloqueia uma nova instância após seis minutos',async t=>{
 const clock=fakeTime(t),store=createStore(),first=instance(store);first.seed([first.legacy]);
 let requests=0;
 t.mock.method(global,'fetch',async()=>{requests++;return new Response('',{status:429,headers:{'Retry-After':'900'}});});
 store.failures.push({match:p=>p.startsWith(first.root+'/connectorRuns/')&&p.endsWith('investsus-fns'),remaining:1});
 await first.module.syncAmendments(first.tenant);
 const failed=store.records.get(first.source),until=failed.retryAfterAt.toMillis();
 assert.equal(until,clock.now()+900000);assert.equal(failed.connectorVersion,first.fns.FNS_CONNECTOR_VERSION);
 assert.equal(failed.status,'error');assert.equal(failed.rows[0].id,first.legacy.id);
 assert.equal(failed.failedTargets[0].failureCode,'HTTP_429_RATE_LIMITED');
 assert.match(failed.failedTargets[0].message,/HTTP 429/);
 assert.equal(failed.operationId,'operation-fixture');assert.match(failed.connectorRunId,/investsus-fns$/);
 assert.ok(first.control.observedFailures.some(failure=>failure.failureCode==='CONNECTOR_RUN_PERSISTENCE_FAILED'));
 assert.ok(first.control.observedFailures.some(failure=>failure.failureCode==='HTTP_429_RATE_LIMITED'));
 assert.equal(failed.successAt.toMillis(),1);assert.equal(store.failures[0].remaining,0);
 const materialized=[...store.records].find(([path])=>path.includes('/scopes/')&&path.endsWith('/sources/investsus-fns'))?.[1];
 assert.equal(materialized.coverage.failedTargets[0].failureCode,'HTTP_429_RATE_LIMITED');
 assert.equal(materialized.coverage.connectorRunId,failed.connectorRunId);assert.equal(materialized.coverage.operationId,'operation-fixture');
 assert.equal(materialized.coverage.retryAfterAt.toMillis(),until);
 clock.advance(360001);
 const second=instance(store);
 await second.module.syncAmendments(second.tenant);
 assert.equal(second.control.sectorCalls,0,'pausa persistida independe do estado de processo');
 assert.equal(requests,1,'não pode haver novo HTTP enquanto restam nove minutos de pausa');
 assert.equal(store.records.get(first.source).retryAfterAt.toMillis(),until);
 assert.equal(store.records.get(first.source).rows[0].id,first.legacy.id);
});

test('pausa persistida não atravessa escopos nem tenants e prazo expirado permite retomada sem versão atual',async t=>{
 const clock=fakeTime(t);let requests=0;
 t.mock.method(global,'fetch',async()=>{requests++;return new Response('',{status:403});});
 for(const scenario of ['other-scope','expired']){
  const store=createStore(),previous=instance(store);previous.seed([previous.legacy]);
  const cached=store.records.get(previous.source);
  store.records.set(previous.source,{...cached,status:'error',checkedAt:Timestamp.fromMillis(clock.now()-360001),retryAfterAt:Timestamp.fromMillis(clock.now()+(scenario==='expired'?-1:900000)),...(scenario==='other-scope'?{scope:'another-author-year-scope'}:{})});
  const fresh=instance(store);
  await fresh.module.syncAmendments(fresh.tenant);
  assert.equal(fresh.control.sectorCalls,1,scenario);
 }
 const store=createStore(),blocked=instance(store,'tenant-blocked');blocked.seed([blocked.legacy]);
 store.records.set(blocked.source,{...store.records.get(blocked.source),retryAfterAt:Timestamp.fromMillis(clock.now()+900000)});
 const independent=instance(store,'tenant-independent');
 await independent.module.syncAmendments(independent.tenant);
 assert.equal(independent.control.sectorCalls,1);
 assert.equal(requests,3);assert.equal(store.records.get(blocked.source).retryAfterAt.toMillis(),clock.now()+900000);
});

test('cooldown de cache ainda exige versão atual do conector',async t=>{
 const clock=fakeTime(t);let requests=0;
 t.mock.method(global,'fetch',async()=>{requests++;return new Response('',{status:403});});
 for(const currentVersion of [true,false]){
  const store=createStore(),previous=instance(store);previous.seed([previous.legacy]);
  store.records.set(previous.source,{...store.records.get(previous.source),checkedAt:Timestamp.fromMillis(clock.now()),connectorVersion:currentVersion?previous.fns.FNS_CONNECTOR_VERSION:'legacy-version',retryAfterAt:null});
  const fresh=instance(store);
  await fresh.module.syncAmendments(fresh.tenant);
  assert.equal(fresh.control.sectorCalls,currentVersion?0:1);
 }
 assert.equal(requests,1);
});
