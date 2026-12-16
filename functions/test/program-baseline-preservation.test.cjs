const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createStore,instance,Timestamp}=require('./helpers/fns-monitor-memory.cjs');
const {mergeExplicitProgramMatches,normalizeTransferPrograms,openProgramBaselineChanges}=require('../lib/transfer-programs');
const programFixture=require('./fixtures/transfer-program-5500020260005.json');

const previousRows=[{id:'expired-linked',sourceId:'56218',code:'5500020260005',status:'expired',matches:[{kind:'explicit',amendment:'202643600006'}]}];

test('falha parcial mantém baseline e programScope anteriores',async()=>{
  const store=createStore(),app=instance(store,'program-baseline-legacy'),source=app.root+'/sources/programas-transferegov';
  store.records.set(app.root,{sourceMode:'public',publicMonitoring:true,version:'v1',programScope:'program-scope-v1'});
  store.records.set(source,{scope:'program-scope-v1',source:'programas-transferegov',year:2026,uf:'RO',rows:previousRows,baselineCount:1,status:'ok',message:'snapshot válido',successAt:Timestamp.fromMillis(1),checkedAt:Timestamp.fromMillis(1)});
  app.control.programLinkFailure=true;
  await app.module.syncAmendments(app.tenant);
  const root=store.records.get(app.root),snapshot=store.records.get(source);
  assert.equal(root.programScope,'program-scope-v1');assert.equal(snapshot.scope,'program-scope-v1');assert.equal(snapshot.year,2026);assert.equal(snapshot.uf,'RO');assert.deepEqual(snapshot.rows,previousRows);assert.equal(snapshot.successAt.toMillis(),1);assert.equal(snapshot.checkedAt.toMillis(),1);assert.equal(snapshot.status,'ok');assert.equal(snapshot.message,'snapshot válido');assert.equal(snapshot.attemptedStatus,'error');assert.match(snapshot.attemptedMessage,/Falha/);assert.equal(snapshot.attemptedYear,2026);assert.equal(snapshot.attemptedUf,'RO');assert.notEqual(snapshot.attemptedScope,snapshot.scope);
});

test('primeira coleta v2 com falha não publica programScope nem snapshot vazio',async()=>{
  const store=createStore(),app=instance(store,'program-baseline-first'),source=app.root+'/sources/programas-transferegov';
  store.records.set(app.root,{sourceMode:'public',publicMonitoring:true,version:'v1'});app.control.programLinkFailure=true;
  await app.module.syncAmendments(app.tenant);
  const root=store.records.get(app.root),snapshot=store.records.get(source);
  assert.equal(root.programScope,undefined);assert.equal(snapshot.scope,undefined);assert.equal(snapshot.rows,undefined);assert.equal(snapshot.status,'error');assert.ok(snapshot.attemptedScope);
});

test('primeiro sucesso v2 após v1 cria baseline sem alertas retroativos e a reutiliza na próxima coleta',async()=>{
  const store=createStore(),app=instance(store,'program-baseline-migration'),source=app.root+'/sources/programas-transferegov';
  const linked=mergeExplicitProgramMatches(normalizeTransferPrograms([programFixture.program],programFixture.today),programFixture.supported,2026,programFixture.requester);
  assert.deepEqual(openProgramBaselineChanges(null,linked).changes,[]);
  store.records.set(app.root,{...store.records.get(app.root),sourceMode:'public',publicMonitoring:true,version:'v1',programScope:'program-scope-v1'});
  store.records.set(source,{scope:'program-scope-v1',source:'programas-transferegov',year:2026,uf:'RO',rows:previousRows,baselineCount:1,status:'ok',message:'baseline v1',successAt:Timestamp.fromMillis(1),checkedAt:Timestamp.fromMillis(1)});
  app.control.programRows=linked;

  await app.module.syncAmendments(app.tenant);
  const first=store.records.get(source),root=store.records.get(app.root);
  assert.notEqual(first.scope,'program-scope-v1');assert.equal(root.programScope,first.scope);assert.equal(first.status,'ok');assert.equal(first.rows.length,1);assert.equal(first.rows[0].code,'5500020260005');assert.equal(first.rows[0].status,'expired');
  assert.deepEqual([...store.records.keys()].filter(key=>key.startsWith(app.root+'/programNotifications/')),[]);

  await app.module.syncAmendments(app.tenant);
  assert.deepEqual([...store.records.keys()].filter(key=>key.startsWith(app.root+'/programNotifications/')),[]);
});

test('primeira baseline não cadastra alertas; apenas alterações posteriores geram eventos, sem duplicar na repetição',async()=>{
  const store=createStore(),app=instance(store,'program-baseline-future-only');
  store.records.set(app.root,{sourceMode:'public',publicMonitoring:true,version:'v1'});
  const rows=normalizeTransferPrograms([programFixture.program],programFixture.today);
  const initial={...rows[0],status:'open',matches:[]};
  const notifications=()=>[...store.records.entries()].filter(([key])=>key.startsWith(app.root+'/programNotifications/'));
  app.control.programRows=[initial];

  await app.module.syncAmendments(app.tenant);
  const baseline=store.records.get(app.root+'/sources/programas-transferegov');
  assert.equal(baseline.status,'ok');
  assert.equal(baseline.rows.length,1);
  assert.deepEqual(notifications(),[]);

  await app.module.syncAmendments(app.tenant);
  assert.deepEqual(notifications(),[]);

  const later={...initial,id:initial.id+'-later',sourceId:'999999',code:'5500020269999'};
  app.control.programRows=[initial,later];
  await app.module.syncAmendments(app.tenant);
  const created=notifications();
  assert.equal(created.length,1);
  assert.equal(created[0][1].program.code,later.code);
  assert.ok(created[0][1].createdAt.toMillis()>=baseline.successAt.toMillis());

  const eventWrites=()=>store.writes.filter(key=>key.startsWith(app.root+'/programNotifications/')).length;
  const writesBeforeRepeat=eventWrites();
  await app.module.syncAmendments(app.tenant);
  assert.equal(notifications().length,1);
  assert.equal(eventWrites(),writesBeforeRepeat);
});

test('falha antes da baseline não transforma o primeiro sucesso em alertas retroativos',async()=>{
  const store=createStore(),app=instance(store,'program-baseline-retry-first');
  store.records.set(app.root,{sourceMode:'public',publicMonitoring:true,version:'v1'});
  app.control.programRows=normalizeTransferPrograms([programFixture.program],programFixture.today).map(row=>({...row,status:'open',matches:[]}));
  app.control.programLinkFailure=true;
  await app.module.syncAmendments(app.tenant);
  assert.equal(store.records.get(app.root+'/sources/programas-transferegov').rows,undefined);
  app.control.programLinkFailure=false;
  await app.module.syncAmendments(app.tenant);
  assert.ok(store.records.get(app.root+'/sources/programas-transferegov').rows.length>0);
  assert.deepEqual([...store.records.keys()].filter(key=>key.startsWith(app.root+'/programNotifications/')),[]);
});
