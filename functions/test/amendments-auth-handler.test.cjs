require('./helpers/integration-network.cjs');
const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const {randomBytes}=require('node:crypto');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180')throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';process.env.BB_BANK_CONFIG_KEY=randomBytes(32).toString('base64');
const amendmentScope=require('../lib/amendment-scope');let authorCalls=0;amendmentScope.clientMandates=async()=>({years:[2026,2025]});amendmentScope.clientAuthor=async(_identity,year)=>{authorCalls++;return {name:'TEST AUTHOR',authorCode:'9999',year};};
const {handleAmendments}=require('../lib/amendments');const {getFirestore}=require('firebase-admin/firestore');const db=getFirestore();const prefix='am-auth-'+Date.now(),a=prefix+'a',b=prefix+'b',uid=prefix+'u';
const req=data=>({auth:{uid,token:{email:'test@example.test'}},data:{tenantId:a,...data}});
before(async()=>{await db.collection('users').doc(uid).set({active:true,role:'admin',tenantId:a});for(const id of [a,b])await db.collection('tenants').doc(id).set({status:'active',tseUf:'RO',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999',uf:'RO'}});});after(()=>db.terminate());
// Cache reads/misses may use Firestore but must not reach any live source.
async function withoutExternalSources(work) {
 const core=require('../lib/amendments-core'),unified=require('../lib/amendments-unified'),collective=require('../lib/amendments-collective'),catalog=require('../lib/budget-catalog');
 const targets=[[core,['json','transferPages','siop','transferegov','transparencia']],[unified,['authorCatalog','yearPlans']],[collective,['collectiveMonitor','collectiveSearch']],[catalog,['loaAuthors','budgetYears']]];
 const restored=[],calls=[],originalFetch=global.fetch;
 for(const [module,names] of targets)for(const name of names){restored.push([module,name,module[name]]);module[name]=async()=>{calls.push(name);throw new Error('Cache cannot call source '+name);};}
 global.fetch=async()=>{calls.push('fetch');throw new Error('Cache cannot use external Fetch');};
 try{return await work();}finally{global.fetch=originalFetch;for(const [module,name,original] of restored)module[name]=original;assert.deepEqual(calls,[],'cache hit/miss must not invoke any external source, even if errors are caught');}
}
test('assistência IA autoriza perfil/tenant em toda leitura e geração, sem exceção por email',async()=>{
 const {Timestamp}=require('firebase-admin/firestore'),{amendmentScopeHash}=require('../lib/amendment-cache');
 const tenant=prefix+'assist',user=prefix+'assist-user',code='202699990001';
 const profile=db.collection('users').doc(user),tenantRef=db.collection('tenants').doc(tenant);
 const scope=db.collection('amendmentMonitors').doc(tenant).collection('scopes').doc(amendmentScopeHash(2026,'9999'));
 await tenantRef.set({status:'active',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999'}});
 await profile.set({active:true,role:'admin',tenantId:tenant});
 await scope.set({year:2026,authorCode:'9999',schemaVersion:1,sourceStatuses:{siop:'ok'},generatedAt:Timestamp.now()});
 const row={amendment:code,rows:[{id:'test-evidence',source:'siop',amendment:code,status:'Empenhado'}]};
 await scope.collection('amendments').doc(code).set({amendment:code,row,contentHash:'fixture-hash',updatedAt:Timestamp.fromMillis(1000),active:true});
 const payload={action:'assistanceGet',tenantId:tenant,year:2026,amendment:code,kind:'whatToDo'},call=(data={},auth={uid:user,token:{}})=>handleAmendments({auth,data:{...payload,...data}});
 await withoutExternalSources(async()=>{assert.equal((await call()).status,'missing');});
 await assert.rejects(handleAmendments({data:payload}),{code:'unauthenticated'});
 for(const patch of [{active:false},{role:'leader'},{accessScope:'territory_agenda'},{tenantId:b}]){
  await profile.set({active:true,role:'admin',tenantId:tenant,...patch});
  for(const action of ['assistanceGet','assistanceGenerate'])await assert.rejects(call({action}),{code:'permission-denied'});
 }
 await assert.rejects(call({}, {uid:user,token:{email:'gabrielols381@gmail.com'}}),{code:'permission-denied'});
 await profile.set({active:true,role:'admin',tenantId:b,platformRole:'platform_admin'});assert.equal((await call()).status,'missing');
 await tenantRef.update({status:'paused'});await assert.rejects(call(),{code:'failed-precondition'});await tenantRef.update({status:'active'});
 await assert.rejects(call({amendment:'202688880001'}),{code:'permission-denied'});
 await scope.update({authorCode:'8888'});await assert.rejects(call(),{code:'failed-precondition'});await scope.update({authorCode:'9999'});
 await assert.rejects(call({year:'2026'}),{code:'invalid-argument'});
 const ai=require('../lib/whatsapp-assistant'),original=ai.legislativeAI;let count=0;
 ai.legislativeAI=async messages=>{count++;assert.ok(!JSON.stringify(messages).includes('CLIENT-INJECTION'));return JSON.stringify({text:'Conferir a evidência SIOP antes de qualquer conclusão financeira.',evidenceIds:['e1']});};
 try{
  const result=await withoutExternalSources(()=>call({action:'assistanceGenerate',snapshot:{text:'CLIENT-INJECTION'},authorCode:'8888'}));assert.equal(result.status,'ready');assert.equal(result.assistance.evidence[0].id,'test-evidence');assert.equal((await call()).status,'ready');assert.equal((await call({action:'assistanceGenerate'})).status,'ready');assert.equal(count,1);
  await profile.update({active:false});await assert.rejects(call(),{code:'permission-denied'});await profile.update({active:true});
  const doc=scope.collection('amendments').doc(code);await doc.update({updatedAt:Timestamp.now()});assert.equal((await call()).status,'missing');assert.equal((await doc.get()).data().aiAssistance.whatToDo,undefined);
  ai.legislativeAI=async()=>{await profile.update({active:false});return JSON.stringify({text:'Conferir registro.',evidenceIds:['e1']});};
  await assert.rejects(call({action:'assistanceGenerate'}),{code:'permission-denied'});assert.equal((await doc.get()).data().aiAssistance.whatToDo,undefined);
 }finally{ai.legislativeAI=original;}
});

test('assistência concorre em Firestore e materialização preserva apenas a versão inalterada',async()=>{
 const {Timestamp}=require('firebase-admin/firestore'),{amendmentScopeHash}=require('../lib/amendment-cache'),{materializeAmendments}=require('../lib/amendments');
 const tenant=prefix+'assist-cache',user=prefix+'assist-cache-user',code='202699990001',root=db.collection('amendmentMonitors').doc(tenant);
 await db.collection('users').doc(user).set({active:true,role:'admin',tenantId:tenant});await db.collection('tenants').doc(tenant).set({status:'active',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999'}});
 const config={year:2026,authorCode:'9999',name:'TEST AUTHOR'},sourceScope='test-scope';
 const sourceRow={id:'test-record',source:'siop',amendment:code,status:'Empenhado',amount:10,date:'',detail:'Evidência orçamentária'};
 for(const source of ['siop','transparencia','transferegov'])await root.collection('sources').doc(source).set({source,scope:sourceScope,year:2026,status:'ok',rows:source==='siop'?[sourceRow]:[],successAt:Timestamp.now()});
 const materialize=()=>materializeAmendments(tenant,config,sourceScope,'v1');await materialize();
 const ref=root.collection('scopes').doc(amendmentScopeHash(2026,'9999')).collection('amendments').doc(code),originalDoc=(await ref.get()).data();
 const call=(action='assistanceGenerate')=>handleAmendments({auth:{uid:user,token:{}},data:{action,tenantId:tenant,year:2026,amendment:code,kind:'whatToDo'}});
 const ai=require('../lib/whatsapp-assistant'),original=ai.legislativeAI;let release,started,count=0;
 const start=new Promise(r=>started=r),gate=new Promise(r=>release=r);
 ai.legislativeAI=async()=>{count++;started();await gate;return JSON.stringify({text:'Conferir o registro oficial.',evidenceIds:['e1']});};
 try{
  const first=call();await start;assert.equal((await call()).status,'generating');release();assert.equal((await first).status,'ready');assert.equal(count,1);
  assert.equal((await call('assistanceGet')).status,'ready');assert.equal(count,1);
  await materialize();assert.equal((await call('assistanceGet')).status,'missing');assert.equal(count,1);assert.equal((await ref.get()).data().aiAssistance.whatToDo,undefined);assert.equal((await ref.get()).data().updatedAt.toMillis(),originalDoc.updatedAt.toMillis());
  assert.equal((await call()).status,'ready');assert.equal(count,2);
  const beforeCoverage=(await ref.get()).data();
  await root.collection('sources').doc('siop').update({status:'error'});await materialize();assert.equal((await call('assistanceGet')).status,'missing');assert.equal(count,2);assert.equal((await ref.get()).data().contentHash,beforeCoverage.contentHash);
  ai.legislativeAI=async()=>{await root.collection('sources').doc('siop').update({status:'ok'});await materialize();return JSON.stringify({text:'Conferir cobertura.',evidenceIds:['e1']});};
  assert.equal((await call()).status,'obsolete');assert.equal((await ref.get()).data().aiAssistance.whatToDo,undefined);
  await root.collection('sources').doc('siop').update({rows:[{...sourceRow,amount:20}]});await materialize();assert.equal((await ref.get()).data().aiAssistance,undefined);assert.equal((await call('assistanceGet')).status,'missing');
  ai.legislativeAI=async()=>{await root.collection('sources').doc('siop').update({rows:[{...sourceRow,amount:30}]});await materialize();return JSON.stringify({text:'Conferir registro.',evidenceIds:['e1']});};
  assert.equal((await call()).status,'obsolete');assert.equal((await ref.get()).data().aiAssistance,undefined);
  ai.legislativeAI=async()=>JSON.stringify({text:'Conferir registro.',evidenceIds:['e1']});assert.equal((await call()).status,'ready');
  await root.collection('sources').doc('siop').update({rows:[]});await materialize();const inactive=(await ref.get()).data();assert.equal(inactive.active,false);assert.equal(inactive.aiAssistance,undefined);assert.equal(inactive.aiAssistanceLocks,undefined);
 }finally{release();ai.legislativeAI=original;}
});

test('encrypted per-client save, secret-free responses, preservation and removal',async()=>{
 const values={year:2025,portalKey:'test-portal-secret',siopCpf:'12345678901',siopPassword:'test-siop-secret'};
 const result=await handleAmendments(req({action:'save',values:{...values,enabled:false,monitorAllYears:false}}));assert.equal(result.settings.siopLoginStored,true);assert.equal(result.settings.enabled,true);assert.equal(result.settings.monitorAllYears,true);assert.equal(result.settings.year,2026);
 for(const secret of [values.portalKey,values.siopCpf,values.siopPassword]){assert.ok(!JSON.stringify(result).includes(secret));assert.ok(!JSON.stringify((await db.collection('amendmentMonitors').doc(a).get()).data()).includes(secret));}
 await assert.rejects(handleAmendments(req({action:'state',tenantId:b})),{code:'permission-denied'});
 const preserved=await handleAmendments(req({action:'save',version:result.settings.version,values:{year:2025}}));assert.equal(preserved.settings.siopLoginStored,true);
 const cleared=await handleAmendments(req({action:'save',version:preserved.settings.version,values:{year:2025,clear_siopLogin:true}}));assert.equal(cleared.settings.siopLoginStored,false);assert.equal(cleared.settings.portalKeyStored,true);
});
test('monitor obrigatório de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos',async()=>{
 const scope=require('../lib/amendment-scope'),core=require('../lib/amendments-core'),collective=require('../lib/amendments-collective'),programs=require('../lib/transfer-programs');
 const original={author:scope.clientAuthor,mandates:scope.clientMandates,siop:core.siop,transparencia:core.transparencia,transferegov:core.transferegov,collective:collective.collectiveMonitor,transferPrograms:programs.transferPrograms,addExplicitProgramMatches:programs.addExplicitProgramMatches};
 scope.clientMandates=async()=>({years:[2026,2025]});scope.clientAuthor=async(_identity,year)=>{if(year===2026)throw Error('Autor ausente em 2026');return {name:'TEST AUTHOR',authorCode:'9999',year};};
 core.siop=core.transferegov=collective.collectiveMonitor=async()=>[];core.transparencia=async()=>[{id:'doc-test',source:'transparencia',amendment:'202599990001',status:'Pagamento',payment:true,date:'2025-01-01',amount:10}];
 programs.transferPrograms=async()=>[];programs.addExplicitProgramMatches=async rows=>rows;
 try{const state=await handleAmendments(req({action:'state'}));await handleAmendments(req({action:'save',version:state.settings.version,values:{enabled:false,monitorAllYears:false}}));const result=await handleAmendments(req({action:'sync'}));assert.equal(result.sources.find(s=>s.year===2026&&s.source==='siop').status,'error');const source=result.sources.find(s=>s.year===2025&&s.source==='transparencia');assert.equal('rows' in source,false);assert.equal((await db.collection('amendmentMonitors').doc(a).collection('sources').doc('2025-transparencia').get()).data().rows.length,1);assert.equal(result.notifications.length,0);assert.equal(result.settings.enabled,true);assert.equal(result.settings.monitorAllYears,true);}finally{scope.clientAuthor=original.author;scope.clientMandates=original.mandates;Object.assign(core,{siop:original.siop,transparencia:original.transparencia,transferegov:original.transferegov});collective.collectiveMonitor=original.collective;Object.assign(programs,{transferPrograms:original.transferPrograms,addExplicitProgramMatches:original.addExplicitProgramMatches});}
});
test('payment notifications preserve read state on repeated events and carry the official date',async()=>{
 const core=require('../lib/amendments-core'),collective=require('../lib/amendments-collective'),programs=require('../lib/transfer-programs');
 const saved={siop:core.siop,transferegov:core.transferegov,transparencia:core.transparencia,collective:collective.collectiveMonitor,transferPrograms:programs.transferPrograms,addExplicitProgramMatches:programs.addExplicitProgramMatches};
 const tenant=prefix+'notice',root=db.collection('amendmentMonitors').doc(tenant);await db.collection('tenants').doc(tenant).set({status:'active',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999',uf:'RO'}});
 await db.collection('users').doc(uid).update({tenantId:tenant});
 let row={id:'test-payment',source:'transparencia',amendment:'202599990001',beneficiary:'Beneficiário',status:'Pagamento',date:'03/11/2026',amount:10,payment:true,detail:'Documento oficial'};
 core.siop=core.transferegov=collective.collectiveMonitor=async()=>[];core.transparencia=async config=>config.year===2025?[row]:[];programs.transferPrograms=async()=>[];programs.addExplicitProgramMatches=async rows=>rows;
 const call=data=>handleAmendments(req({tenantId:tenant,...data}));
 try{
  await call({action:'save',values:{year:2025,enabled:true}});await call({action:'sync'});assert.equal((await root.collection('notifications').get()).size,0);
  await withoutExternalSources(async()=>{const before=authorCalls,cached=await call({action:'unifiedSearch',filter:{year:2025,page:1}});assert.equal(cached.total,1);assert.equal(cached.rows[0].amendment,row.amendment);assert.equal(cached.cacheStatus,'fresh');assert.equal(authorCalls,before,'busca em cache não deve consultar novamente o catálogo oficial de autores');});
  await db.collection('tenants').doc(tenant).update({'parliamentarian.budgetAuthorCode':'8888'});
  try{await withoutExternalSources(async()=>{const before=authorCalls,otherAuthor=await call({action:'unifiedSearch',filter:{year:2025,page:1}});assert.equal(otherAuthor.cacheStatus,'miss');assert.equal(otherAuthor.total,0);assert.equal(authorCalls,before);});}finally{await db.collection('tenants').doc(tenant).update({'parliamentarian.budgetAuthorCode':'9999'});}
  const {amendmentScopeHash}=require('../lib/amendment-cache');const scopeRef=root.collection('scopes').doc(amendmentScopeHash(2025,'9999')),amendmentRef=scopeRef.collection('amendments').doc(row.amendment);
  assert.equal((await amendmentRef.collection('versions').get()).size,1);
  assert.ok(!JSON.stringify((await scopeRef.get()).data()).includes('test-portal-secret'));
  const {Timestamp}=require('firebase-admin/firestore');
  await root.update({lockUntil:Timestamp.fromMillis(Date.now()+60_000)});
  const concurrent=await call({action:'sync'});assert.equal(concurrent.refreshing,true);
  const whileRefreshing=await call({action:'unifiedSearch',filter:{year:2025,page:1}});assert.equal(whileRefreshing.cacheStatus,'refreshing');assert.equal(whileRefreshing.total,1);
  await root.update({lockUntil:Timestamp.fromMillis(Date.now()-1)});
  await call({action:'sync'});assert.equal((await amendmentRef.collection('versions').get()).size,1);
  row={...row,date:'04/11/2026'};const next=await call({action:'sync'});assert.equal(next.notifications.length,1);assert.equal(next.notifications[0].row.date,'04/11/2026');const id=next.notifications[0].id;
  await call({action:'read',id});const createdAt=(await root.collection('notifications').doc(id).get()).data().createdAt.toMillis();
  row={...row,date:'03/11/2026'};await call({action:'sync'});row={...row,date:'04/11/2026'};await call({action:'sync'});
  const event=(await root.collection('notifications').doc(id).get()).data();assert.equal(event.read,true);assert.equal(event.createdAt.toMillis(),createdAt);
  core.transparencia=async()=>{throw new Error('Fonte indisponível');};await call({action:'sync'});
  const preserved=await call({action:'unifiedSearch',filter:{year:2025,page:1}});assert.equal(preserved.total,1);assert.equal(preserved.cacheStatus,'partial');assert.equal(preserved.rows[0].amendment,row.amendment);
 }finally{Object.assign(core,{siop:saved.siop,transferegov:saved.transferegov,transparencia:saved.transparencia});collective.collectiveMonitor=saved.collective;Object.assign(programs,{transferPrograms:saved.transferPrograms,addExplicitProgramMatches:saved.addExplicitProgramMatches});await db.collection('users').doc(uid).update({tenantId:a});}
});
