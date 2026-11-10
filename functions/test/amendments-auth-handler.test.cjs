const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const {randomBytes}=require('node:crypto');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180')throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';process.env.BB_BANK_CONFIG_KEY=randomBytes(32).toString('base64');
require('../lib/amendment-scope').clientAuthor=async()=>({name:'TEST AUTHOR',authorCode:'9999',year:2025});
const {handleAmendments}=require('../lib/amendments');const {getFirestore}=require('firebase-admin/firestore');const db=getFirestore();const prefix='am-auth-'+Date.now(),a=prefix+'a',b=prefix+'b',uid=prefix+'u';
const req=data=>({auth:{uid,token:{email:'test@example.test'}},data:{tenantId:a,...data}});
before(async()=>{await db.collection('users').doc(uid).set({active:true,role:'admin',tenantId:a});for(const id of [a,b])await db.collection('tenants').doc(id).set({status:'active',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999'}});});after(()=>db.terminate());
test('encrypted per-client save, secret-free responses, preservation and removal',async()=>{
 const values={year:2025,portalKey:'test-portal-secret',siopCpf:'12345678901',siopPassword:'test-siop-secret'};
 const result=await handleAmendments(req({action:'save',values}));assert.equal(result.settings.siopLoginStored,true);
 for(const secret of [values.portalKey,values.siopCpf,values.siopPassword]){assert.ok(!JSON.stringify(result).includes(secret));assert.ok(!JSON.stringify((await db.collection('amendmentMonitors').doc(a).get()).data()).includes(secret));}
 await assert.rejects(handleAmendments(req({action:'state',tenantId:b})),{code:'permission-denied'});
 const preserved=await handleAmendments(req({action:'save',version:result.settings.version,values:{year:2025}}));assert.equal(preserved.settings.siopLoginStored,true);
 const cleared=await handleAmendments(req({action:'save',version:preserved.settings.version,values:{year:2025,clear_siopLogin:true}}));assert.equal(cleared.settings.siopLoginStored,false);assert.equal(cleared.settings.portalKeyStored,true);
});
test('monitor de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos',async()=>{
 const scope=require('../lib/amendment-scope'),core=require('../lib/amendments-core');
 const original={author:scope.clientAuthor,mandates:scope.clientMandates,siop:core.siop,transparencia:core.transparencia,transferegov:core.transferegov};
 scope.clientMandates=async()=>({years:[2026,2025]});scope.clientAuthor=async(_identity,year)=>{if(year===2026)throw Error('Autor ausente em 2026');return {name:'TEST AUTHOR',authorCode:'9999',year};};
 core.siop=core.transferegov=async()=>[];core.transparencia=async()=>[{id:'doc-test',source:'transparencia',amendment:'202599990001',status:'Pagamento',payment:true,date:'2025-01-01',amount:10}];
 try{const state=await handleAmendments(req({action:'state'}));await handleAmendments(req({action:'save',version:state.settings.version,values:{year:2025,enabled:true,monitorAllYears:true}}));const result=await handleAmendments(req({action:'sync'}));assert.equal(result.sources.find(s=>s.year===2026&&s.source==='siop').status,'error');assert.equal(result.sources.find(s=>s.year===2025&&s.source==='transparencia').rows.length,1);assert.equal(result.notifications.length,0);assert.equal(result.settings.monitorAllYears,true);}finally{scope.clientAuthor=original.author;scope.clientMandates=original.mandates;Object.assign(core,{siop:original.siop,transparencia:original.transparencia,transferegov:original.transferegov});}
});
test('payment notifications preserve read state on repeated events and carry the official date',async()=>{
 const core=require('../lib/amendments-core'),collective=require('../lib/amendments-collective');
 const saved={siop:core.siop,transferegov:core.transferegov,transparencia:core.transparencia,collective:collective.collectiveMonitor};
 const tenant=prefix+'notice',root=db.collection('amendmentMonitors').doc(tenant);await db.collection('tenants').doc(tenant).set({status:'active',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999'}});
 await db.collection('users').doc(uid).update({tenantId:tenant});
 let row={id:'test-payment',source:'transparencia',amendment:'202599990001',beneficiary:'Beneficiário',status:'Pagamento',date:'03/11/2026',amount:10,payment:true,detail:'Documento oficial'};
 core.siop=core.transferegov=collective.collectiveMonitor=async()=>[];core.transparencia=async()=>[row];
 const call=data=>handleAmendments(req({tenantId:tenant,...data}));
 try{
  await call({action:'save',values:{year:2025,enabled:true}});await call({action:'sync'});assert.equal((await root.collection('notifications').get()).size,0);
  row={...row,date:'04/11/2026'};const next=await call({action:'sync'});assert.equal(next.notifications.length,1);assert.equal(next.notifications[0].row.date,'04/11/2026');const id=next.notifications[0].id;
  await call({action:'read',id});const createdAt=(await root.collection('notifications').doc(id).get()).data().createdAt.toMillis();
  row={...row,date:'03/11/2026'};await call({action:'sync'});row={...row,date:'04/11/2026'};await call({action:'sync'});
  const event=(await root.collection('notifications').doc(id).get()).data();assert.equal(event.read,true);assert.equal(event.createdAt.toMillis(),createdAt);
 }finally{Object.assign(core,{siop:saved.siop,transferegov:saved.transferegov,transparencia:saved.transparencia});collective.collectiveMonitor=saved.collective;await db.collection('users').doc(uid).update({tenantId:a});}
});
