const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const {randomBytes}=require('node:crypto');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180')throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';process.env.BB_BANK_CONFIG_KEY=randomBytes(32).toString('base64');
const amendmentScope=require('../lib/amendment-scope');let authorCalls=0;amendmentScope.clientMandates=async()=>({years:[2026,2025]});amendmentScope.clientAuthor=async(_identity,year)=>{authorCalls++;return {name:'TEST AUTHOR',authorCode:'9999',year};};
const {handleAmendments}=require('../lib/amendments');const {getFirestore}=require('firebase-admin/firestore');const db=getFirestore();const prefix='am-auth-'+Date.now(),a=prefix+'a',b=prefix+'b',uid=prefix+'u';
const req=data=>({auth:{uid,token:{email:'test@example.test'}},data:{tenantId:a,...data}});
test('alertas paginados contam todo o escopo e isolam tenant, autoria e cursores',async()=>{
 const pageTenant=prefix+'pages',pageUser=prefix+'pages-user',otherUser=prefix+'pages-other';
 const req=data=>({auth:{uid:pageUser,token:{email:'pages@example.test'}},data:{tenantId:pageTenant,...data}});
 const otherReq=data=>({auth:{uid:otherUser,token:{email:'other@example.test'}},data:{tenantId:pageTenant,...data}});
 await db.collection('tenants').doc(pageTenant).set({status:'active',tseUf:'RO',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999',uf:'RO'}});
 await db.collection('users').doc(pageUser).set({active:true,role:'admin',tenantId:pageTenant});
 await db.collection('users').doc(otherUser).set({active:true,role:'admin',tenantId:pageTenant});
 const {Timestamp}=require('firebase-admin/firestore');
 const parent=db.collection('amendmentMonitors').doc(pageTenant);
 await parent.set({sourceMode:'public',activeScopes:[{scope:'current',authorCode:'9999',year:2026},{scope:'history',authorCode:'9999',year:2025},{scope:'retired',authorCode:'8888',year:2026}],programScope:'program-current'});
 const id=i=>i.toString(16).padStart(64,'0'),batch=db.batch();
 for(let i=0;i<125;i++)batch.set(parent.collection('notifications').doc(id(i)),{scope:i%2?'current':'history',read:i%3===0,createdAt:Timestamp.fromMillis(1000),title:'Alerta',row:{amendment:'202699990001',source:'fixture',detail:'Teste'}});
 for(let i=200;i<320;i++)batch.set(parent.collection('notifications').doc(id(i)),{scope:'retired',read:false,createdAt:Timestamp.fromMillis(2000)});
 for(let i=0;i<32;i++)batch.set(parent.collection('programNotifications').doc(id(i)),{scope:'program-current',read:false,createdAt:Timestamp.fromMillis(1000),title:'Programa',program:{code:'12345678',sourceId:'1',eligibilities:[],name:'Teste',ministry:'',executor:'',budgetAction:'',instrument:'',qualification:'',rpEvidence:''}});
 batch.set(db.collection('amendmentMonitors').doc(b).collection('notifications').doc(id(999)),{scope:'current',read:false,createdAt:Timestamp.fromMillis(3000)});
 await batch.commit();
 const state=await handleAmendments(req({action:'state'}));
 assert.deepEqual(state.unreadCounts,{amendments:83,programs:32,total:115});
 assert.ok(state.notifications.length<125,'o contador global independe do retrato legado');
 const seen=new Set();let after;
 do{
  const result=await handleAmendments(req({action:'notificationPage',kind:'amendments',...(after?{after}:{})}));
  assert.ok(result.items.length<=20);
  for(const row of result.items){assert.ok(!seen.has(row.id));seen.add(row.id);assert.ok(['current','history'].includes(row.scope));}
  after=result.nextCursor;
 }while(after);
 assert.equal(seen.size,125);
 const programPage=await handleAmendments(req({action:'notificationPage',kind:'programs'}));
 assert.equal(programPage.items.length,20);assert.equal(programPage.hasMore,true);
 const programTail=await handleAmendments(req({action:'notificationPage',kind:'programs',after:programPage.nextCursor}));
 assert.equal(programTail.items.length,12);assert.equal(programTail.hasMore,false);
 assert.equal(new Set([...programPage.items,...programTail.items].map(n=>n.id)).size,32);
 const read=await handleAmendments(req({action:'read',id:id(1)}));assert.equal(read.unreadCounts.amendments,82);
 assert.equal((await handleAmendments(otherReq({action:'state'}))).unreadCounts.amendments,83);
 assert.equal((await parent.collection('notifications').doc(id(1)).get()).data().read,false);
 await assert.rejects(handleAmendments(req({action:'read',id:id(200)})),{code:'not-found'});
 await assert.rejects(handleAmendments(req({action:'notificationPage',kind:'amendments',after:id(200)})),{code:'invalid-argument'});
 await assert.rejects(handleAmendments(req({action:'notificationPage',kind:'amendments',after:id(999)})),{code:'invalid-argument'});
 await assert.rejects(handleAmendments(req({action:'notificationPage',kind:'bad'})),{code:'invalid-argument'});
 await assert.rejects(handleAmendments(req({action:'notificationPage',kind:'amendments',tenantId:b})),{code:'permission-denied'});
 const programRead=await handleAmendments(req({action:'readAll',kind:'programs'}));
 assert.deepEqual(programRead.unreadCounts,{amendments:82,programs:0,total:82});
 await assert.rejects(handleAmendments(req({action:'readAll',kind:'invalid'})),{code:'invalid-argument'});
 const allRead=await handleAmendments(req({action:'readAll'}));
 assert.deepEqual(allRead.unreadCounts,{amendments:0,programs:0,total:0});
 assert.deepEqual((await handleAmendments(otherReq({action:'state'}))).unreadCounts,{amendments:83,programs:32,total:115});
 assert.equal((await parent.collection('notifications').doc(id(200)).get()).data().read,false,'escopo de outra autoria permanece não lido');
 assert.equal((await db.collection('amendmentMonitors').doc(b).collection('notifications').doc(id(999)).get()).data().read,false,'outro tenant permanece não lido');
 assert.deepEqual((await handleAmendments(req({action:'readAll'}))).unreadCounts,{amendments:0,programs:0,total:0},'ação é idempotente');
 await db.collection('users').doc(pageUser).update({accessScope:'territory_agenda'});
 await assert.rejects(handleAmendments(req({action:'notificationPage',kind:'amendments'})),{code:'permission-denied'});
 await assert.rejects(handleAmendments(req({action:'readAll'})),{code:'permission-denied'});
});
before(async()=>{await db.collection('users').doc(uid).set({active:true,role:'admin',tenantId:a});for(const id of [a,b])await db.collection('tenants').doc(id).set({status:'active',tseUf:'RO',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999',uf:'RO'}});});after(()=>db.terminate());
test('encrypted per-client save, secret-free responses, preservation and removal',async()=>{
 const values={year:2025,portalKey:'test-portal-secret',siopCpf:'12345678901',siopPassword:'test-siop-secret'};
 const result=await handleAmendments(req({action:'save',values:{...values,sourceMode:'enriched',enabled:false,monitorAllYears:false}}));assert.equal(result.settings.siopLoginStored,true);assert.equal(result.settings.enabled,true);assert.equal(result.settings.monitorAllYears,true);assert.equal(result.settings.year,2026);
 for(const secret of [values.portalKey,values.siopCpf,values.siopPassword]){assert.ok(!JSON.stringify(result).includes(secret));assert.ok(!JSON.stringify((await db.collection('amendmentMonitors').doc(a).get()).data()).includes(secret));}
 await assert.rejects(handleAmendments(req({action:'state',tenantId:b})),{code:'permission-denied'});
 const preserved=await handleAmendments(req({action:'save',version:result.settings.version,values:{sourceMode:'enriched',year:2025}}));assert.equal(preserved.settings.siopLoginStored,true);
 const cleared=await handleAmendments(req({action:'save',version:preserved.settings.version,values:{sourceMode:'enriched',year:2025,clear_siopLogin:true}}));assert.equal(cleared.settings.siopLoginStored,false);assert.equal(cleared.settings.portalKeyStored,true);
});
test('monitor obrigatório de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos',async()=>{
 const scope=require('../lib/amendment-scope'),core=require('../lib/amendments-core'),programs=require('../lib/transfer-programs'),collective=require('../lib/amendments-collective'),parcerias=require('../lib/amendments-parcerias'),discricionarias=require('../lib/amendments-discricionarias'),impedimentos=require('../lib/amendments-public-impediments'),publicPortal=require('../lib/amendments-public-portal'),publicTransfers=require('../lib/amendments-public-transfers');
 const original={author:scope.clientAuthor,mandates:scope.clientMandates,json:core.json,transferPages:core.transferPages,siop:core.siop,transferegov:core.transferegov,collectPublicPortal:publicPortal.collectPublicPortal,publicPlanHistory:publicTransfers.publicPlanHistory,collective:collective.collectiveMonitor,parcerias:parcerias.operationalParcerias,discricionarias:discricionarias.collectDiscretionaryProposals,impedimentos:impedimentos.publicImpediments,transferPrograms:programs.transferPrograms,addExplicitProgramMatches:programs.addExplicitProgramMatches};
 scope.clientMandates=async()=>({years:[2026,2025]});scope.clientAuthor=async(_identity,year)=>{if(year===2026)throw Error('Autor ausente em 2026');return {name:'TEST AUTHOR',authorCode:'9999',year};};
 core.json=async()=>({data_ultima_atualizacao:'2025-01-01T00:00:00Z'});core.transferPages=core.siop=core.transferegov=collective.collectiveMonitor=parcerias.operationalParcerias=discricionarias.collectDiscretionaryProposals=async()=>[];publicTransfers.publicPlanHistory=async()=>[];impedimentos.publicImpediments=async()=>({rows:[],sourcePublishedAt:'2025-01-01',reportUrl:'https://example.invalid'});publicPortal.collectPublicPortal=async()=>({rows:[{id:'doc-test',source:'transparencia',amendment:'202599990001',status:'Pagamento',payment:true,date:'2025-01-01',amount:10}],sourceVersions:[],sourcePublishedAt:'2025-01-01'});
 programs.transferPrograms=async()=>[];programs.addExplicitProgramMatches=async rows=>rows;
 try{const state=await handleAmendments(req({action:'state'}));await handleAmendments(req({action:'save',version:state.settings.version,values:{sourceMode:'enriched',enabled:false,monitorAllYears:false}}));const result=await handleAmendments(req({action:'sync'}));assert.equal(result.sources.find(s=>s.year===2026&&s.source==='siop').status,'error');const source=result.sources.find(s=>s.year===2025&&s.source==='transparencia');assert.equal('rows' in source,false);assert.equal((await db.collection('amendmentMonitors').doc(a).collection('sources').doc('2025-transparencia').get()).data().rows.length,1);assert.equal(result.notifications.length,0);assert.equal(result.settings.enabled,true);assert.equal(result.settings.monitorAllYears,true);}finally{scope.clientAuthor=original.author;scope.clientMandates=original.mandates;Object.assign(core,{json:original.json,transferPages:original.transferPages,siop:original.siop,transferegov:original.transferegov});publicPortal.collectPublicPortal=original.collectPublicPortal;publicTransfers.publicPlanHistory=original.publicPlanHistory;collective.collectiveMonitor=original.collective;parcerias.operationalParcerias=original.parcerias;discricionarias.collectDiscretionaryProposals=original.discricionarias;impedimentos.publicImpediments=original.impedimentos;Object.assign(programs,{transferPrograms:original.transferPrograms,addExplicitProgramMatches:original.addExplicitProgramMatches});}
});
test('payment notifications preserve read state on repeated events and carry the official date',async()=>{
 const core=require('../lib/amendments-core'),collective=require('../lib/amendments-collective'),programs=require('../lib/transfer-programs'),parcerias=require('../lib/amendments-parcerias'),discricionarias=require('../lib/amendments-discricionarias'),impedimentos=require('../lib/amendments-public-impediments'),publicPortal=require('../lib/amendments-public-portal'),publicTransfers=require('../lib/amendments-public-transfers');
 const saved={json:core.json,transferPages:core.transferPages,siop:core.siop,transferegov:core.transferegov,collectPublicPortal:publicPortal.collectPublicPortal,publicPlanHistory:publicTransfers.publicPlanHistory,collective:collective.collectiveMonitor,parcerias:parcerias.operationalParcerias,discricionarias:discricionarias.collectDiscretionaryProposals,impedimentos:impedimentos.publicImpediments,transferPrograms:programs.transferPrograms,addExplicitProgramMatches:programs.addExplicitProgramMatches};
 const tenant=prefix+'notice',root=db.collection('amendmentMonitors').doc(tenant);await db.collection('tenants').doc(tenant).set({status:'active',parliamentarian:{name:'TEST AUTHOR',budgetAuthorCode:'9999',uf:'RO'}});
 await db.collection('users').doc(uid).update({tenantId:tenant});
 let row={id:'test-payment',source:'transparencia',amendment:'202599990001',beneficiary:'Beneficiário',status:'Pagamento',date:'03/11/2026',amount:10,payment:true,detail:'Documento oficial'};
 core.json=async()=>({data_ultima_atualizacao:'2025-01-01T00:00:00Z'});core.transferPages=core.siop=core.transferegov=collective.collectiveMonitor=parcerias.operationalParcerias=discricionarias.collectDiscretionaryProposals=async()=>[];publicTransfers.publicPlanHistory=async()=>[];impedimentos.publicImpediments=async()=>({rows:[],sourcePublishedAt:'2025-01-01',reportUrl:'https://example.invalid'});publicPortal.collectPublicPortal=async config=>({rows:config.year===2025?[row]:[],sourceVersions:[],sourcePublishedAt:'2025-01-01'});programs.transferPrograms=async()=>[];programs.addExplicitProgramMatches=async rows=>rows;
 const call=data=>handleAmendments(req({tenantId:tenant,...data}));
 try{
  await call({action:'save',values:{sourceMode:'enriched',year:2025,enabled:true}});await call({action:'sync'});assert.equal((await root.collection('notifications').get()).size,0);
  const originalFetch=global.fetch;global.fetch=async()=>{throw new Error('A busca em cache não pode chamar fonte externa.');};
  try{const before=authorCalls,cached=await call({action:'unifiedSearch',filter:{year:2025,page:1}});assert.equal(cached.total,1);assert.equal(cached.rows[0].amendment,row.amendment);assert.equal(cached.cacheStatus,'partial');assert.equal(authorCalls,before,'busca em cache não deve consultar novamente o catálogo oficial de autores');}finally{global.fetch=originalFetch;}
  await db.collection('tenants').doc(tenant).update({'parliamentarian.budgetAuthorCode':'8888'});
  try{const otherAuthor=await call({action:'unifiedSearch',filter:{year:2025,page:1}});assert.equal(otherAuthor.cacheStatus,'miss');assert.equal(otherAuthor.total,0);}finally{await db.collection('tenants').doc(tenant).update({'parliamentarian.budgetAuthorCode':'9999'});}
  const {amendmentScopeHash}=require('../lib/amendment-cache');const scopeRef=root.collection('scopes').doc(amendmentScopeHash(2025,'9999')),amendmentRef=scopeRef.collection('amendments').doc(row.amendment);
  assert.equal((await amendmentRef.collection('versions').get()).size,1);
  assert.ok(!JSON.stringify((await scopeRef.get()).data()).includes('test-portal-secret'));
  const {Timestamp}=require('firebase-admin/firestore');
  const transparencyRef=root.collection('sources').doc('2025-transparencia'),expireTransparency=()=>transparencyRef.update({checkedAt:Timestamp.fromMillis(0)});
  await root.update({lockUntil:Timestamp.fromMillis(Date.now()+60_000)});
  const concurrent=await call({action:'sync'});assert.equal(concurrent.refreshing,true);
  const whileRefreshing=await call({action:'unifiedSearch',filter:{year:2025,page:1}});assert.equal(whileRefreshing.cacheStatus,'refreshing');assert.equal(whileRefreshing.total,1);
  await root.update({lockUntil:Timestamp.fromMillis(Date.now()-1)});
  await call({action:'sync'});assert.equal((await amendmentRef.collection('versions').get()).size,1);
  row={...row,date:'04/11/2026'};await expireTransparency();const next=await call({action:'sync'});assert.equal(next.notifications.length,1);assert.equal(next.notifications[0].row.date,'04/11/2026');const id=next.notifications[0].id;
  await call({action:'read',id});const createdAt=(await root.collection('notifications').doc(id).get()).data().createdAt.toMillis();
  row={...row,date:'03/11/2026'};await expireTransparency();await call({action:'sync'});row={...row,date:'04/11/2026'};await expireTransparency();await call({action:'sync'});
  const event=(await root.collection('notifications').doc(id).get()).data();assert.equal(event.read,false);assert.equal(event.createdAt.toMillis(),createdAt);
  assert.equal((await call({action:'state'})).notifications.find(notification=>notification.id===id)?.read,true);
  publicPortal.collectPublicPortal=async()=>{throw new Error('Fonte indisponível');};await expireTransparency();await call({action:'sync'});
  const preserved=await call({action:'unifiedSearch',filter:{year:2025,page:1}});assert.equal(preserved.total,1);assert.equal(preserved.cacheStatus,'partial');assert.equal(preserved.rows[0].amendment,row.amendment);
 }finally{Object.assign(core,{json:saved.json,transferPages:saved.transferPages,siop:saved.siop,transferegov:saved.transferegov});publicPortal.collectPublicPortal=saved.collectPublicPortal;publicTransfers.publicPlanHistory=saved.publicPlanHistory;collective.collectiveMonitor=saved.collective;parcerias.operationalParcerias=saved.parcerias;discricionarias.collectDiscretionaryProposals=saved.discricionarias;impedimentos.publicImpediments=saved.impedimentos;Object.assign(programs,{transferPrograms:saved.transferPrograms,addExplicitProgramMatches:saved.addExplicitProgramMatches});await db.collection('users').doc(uid).update({tenantId:a});}
});
