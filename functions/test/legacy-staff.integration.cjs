const {test,after}=require('node:test');
const assert=require('node:assert/strict');
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||'')||process.env.GCLOUD_PROJECT!=='demo-mandato-governance')throw Error('Somente emulador demo em loopback.');
const {createStaff,provisionTenantAdmin}=require('../lib/index');
const {getFirestore}=require('firebase-admin/firestore');
const {getAuth}=require('firebase-admin/auth');
const db=getFirestore(),auth=getAuth();let index=0,authEffects=0;
const saved={};for(const key of ['getUserByEmail','createUser','updateUser','deleteUser']){
 saved[key]=auth[key];auth[key]=async()=>{authEffects++;throw Error('Efeito Auth não esperado no teste');};
}
after(async()=>{Object.assign(auth,saved);await db.terminate()});
async function setup(){
 const a=`staff-${Date.now()}-${index++}`,b=a+'-b',uid=a+'-admin',source=a+'-source';
 const batch=db.batch();batch.set(db.doc(`tenants/${a}`),{status:'active'});batch.set(db.doc(`tenants/${b}`),{status:'active'});
 batch.set(db.doc(`users/${uid}`),{tenantId:a,active:true,role:'admin'});
 batch.set(db.doc(`sources/${source}`),{tenantId:a,active:true,type:'leader',name:'Synthetic source'});await batch.commit();
 const call=data=>createStaff.run({auth:{uid,token:{auth_time:Math.floor(Date.now()/1000)}},data});
 return {a,b,uid,source,call};
}
const deny=(promise,r)=>assert.rejects(promise,e=>{assert.equal(e.details?.reason,r);return true});
const creation=f=>({role:'leader',accessScope:'territory_agenda',existingLeaderSourceId:f.source,
 name:'Synthetic created',email:'synthetic@example.invalid',password:'synthetic-password'});
test('handler: atualiza source própria sem owner preservando vínculo e sem Auth',async()=>{
 const f=await setup(),before=authEffects;
 assert.deepEqual(await f.call({action:'adminUpdateLeader',sourceId:f.source,name:'Synthetic updated'}),{ok:true});
 const row=(await db.doc(`sources/${f.source}`).get()).data();assert.equal(row.tenantId,f.a);assert.equal(row.name,'Synthetic updated');assert.equal(authEffects,before);
});
test('handler: gabinete ausente/inativo e perfil de política bloqueiam antes dos efeitos',async()=>{
 for(const kind of ['unbound','paused','onboarding','managed']){
  const f=await setup(),before=authEffects;
  if(kind==='unbound')await db.doc(`users/${f.uid}`).update({tenantId:null});
  if(kind==='managed')await db.doc(`users/${f.uid}`).update({policyVersion:1,profileIds:['gestor_gabinete']});
  if(kind==='paused'||kind==='onboarding')await db.doc(`tenants/${f.a}`).update({status:kind});
  await deny(f.call({action:'adminUpdateLeader',sourceId:f.source,name:'Blocked'}),kind==='unbound'?'STAFF_TENANT_UNBOUND':kind==='managed'?'STAFF_PROFILE_MANAGED':'STAFF_TENANT_UNAVAILABLE');
  assert.equal((await db.doc(`sources/${f.source}`).get()).data().name,'Synthetic source');assert.equal(authEffects,before);
 }
});
test('handler: usuário inativo e papel inadequado não operam equipe',async()=>{
 for(const patch of [{active:false},{role:'leader'}]){
  const f=await setup(),before=authEffects;await db.doc(`users/${f.uid}`).update(patch);
  await assert.rejects(f.call({action:'adminUpdateLeader',sourceId:f.source,name:'Blocked'}),{code:'permission-denied'});
  assert.equal((await db.doc(`sources/${f.source}`).get()).data().name,'Synthetic source');assert.equal(authEffects,before);
 }
});
test('handler: três branches negam source de outro tenant e owner estrangeiro antes do Auth',async()=>{
 for(const action of ['adminUpdateLeader','adminDeleteLeader','inviteLeaderAccess']){
  for(const kind of ['source','owner','managed-owner','admin-owner','other-source-owner']){
   const f=await setup(),before=authEffects;
   if(kind==='source')await db.doc(`sources/${f.source}`).update({tenantId:f.b});
   else {
    const owner=f.a+'-owner';await db.doc(`users/${owner}`).set({tenantId:kind==='owner'?f.b:f.a,
     role:kind==='admin-owner'?'admin':'leader',sourceId:kind==='other-source-owner'?'other-source':f.source,leaderId:f.source,
     ...(kind==='managed-owner'?{policyVersion:1}:{} )});
    await db.doc(`sources/${f.source}`).update({ownerUserId:owner});
   }
   await deny(f.call({action,sourceId:f.source,name:'Blocked',email:'synthetic@example.invalid'}),kind==='managed-owner'?'STAFF_PROFILE_MANAGED':'STAFF_SCOPE_FORBIDDEN');
   assert.equal(authEffects,before);assert.equal((await db.doc(`sources/${f.source}`).get()).data().active,true);
  }
 }
});
test('handler: admin territorial não cria admin full nem líder full',async()=>{
 const f=await setup(),before=authEffects;await db.doc(`users/${f.uid}`).update({accessScope:'territory_agenda'});
 for(const role of ['admin','leader'])await deny(f.call({role,name:'Synthetic',email:'synthetic@example.invalid',password:'synthetic-password'}),'STAFF_SCOPE_FORBIDDEN');
 assert.equal(authEffects,before);
});
test('handler: source existente de outro tenant ou já vinculada não é apropriada',async()=>{
 for(const kind of ['other','bound']){
  const f=await setup(),before=authEffects;
  if(kind==='other')await db.doc(`sources/${f.source}`).update({tenantId:f.b});
  else {await db.doc(`users/${f.a}-owner`).set({tenantId:f.a,role:'leader',sourceId:f.source,leaderId:f.source});await db.doc(`sources/${f.source}`).update({ownerUserId:f.a+'-owner'});}
  const result=f.call({role:'leader',accessScope:'territory_agenda',existingLeaderSourceId:f.source});
  if(kind==='other')await deny(result,'STAFF_SCOPE_FORBIDDEN');else await assert.rejects(result,{code:'already-exists'});
  assert.equal(authEffects,before);
 }
});
test('handler: exclusão só move pessoas do próprio tenant para fallback isolado',async()=>{
 const f=await setup(),before=authEffects;
 await db.doc(`people/${f.a}-own`).set({tenantId:f.a,sourceId:f.source});
 await db.doc(`people/${f.a}-other`).set({tenantId:f.b,sourceId:f.source});
 assert.deepEqual(await f.call({action:'adminDeleteLeader',sourceId:f.source}),{ok:true,reassignedPeople:1});
 assert.equal((await db.doc(`people/${f.a}-own`).get()).data().sourceId,`${f.a}--cadastros-auditados`);
 assert.equal((await db.doc(`people/${f.a}-other`).get()).data().sourceId,f.source);
 assert.equal((await db.doc(`sources/${f.a}--cadastros-auditados`).get()).data().tenantId,f.a);assert.equal(authEffects,before);
});
test('handler: fallback existente de outro tenant não é apropriado pela exclusão',async()=>{
 const f=await setup(),path=`sources/${f.a}--cadastros-auditados`;
 await db.doc(path).set({tenantId:f.b,name:'Foreign fallback'});
 await deny(f.call({action:'adminDeleteLeader',sourceId:f.source}),'STAFF_SCOPE_FORBIDDEN');
 assert.deepEqual((await db.doc(path).get()).data(),{tenantId:f.b,name:'Foreign fallback'});
 assert.equal((await db.doc(`sources/${f.source}`).get()).data().active,true);
});
test('handler: convite existente não reassocia, reativa, rebaixa admin ou altera perfil gerido',async()=>{
 const lookup=auth.getUserByEmail;
 try{
  for(const patch of [{tenantId:'other'},{active:false},{role:'admin'},{sourceId:'other'},{policyVersion:1}]){
   const f=await setup(),target=f.a+'-target';
   const original={tenantId:f.a,active:true,role:'leader',leaderId:f.source,sourceId:f.source,...patch};
   await db.doc(`users/${target}`).set(original);auth.getUserByEmail=async()=>({uid:target});
   await deny(f.call({action:'inviteLeaderAccess',sourceId:f.source,email:'synthetic@example.invalid'}),patch.policyVersion?'STAFF_PROFILE_MANAGED':'STAFF_SCOPE_FORBIDDEN');
   assert.deepEqual((await db.doc(`users/${target}`).get()).data(),original);
   assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,undefined);
  }
 }finally{auth.getUserByEmail=lookup}
});
test('handler: convite de líder já vinculado preserva gabinete e usa somente Auth simulado',async()=>{
 const f=await setup(),target=f.a+'-target',lookup=auth.getUserByEmail,before=authEffects;
 await db.doc(`users/${target}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source});
 auth.getUserByEmail=async()=>({uid:target});
 try{
  const result=await f.call({action:'inviteLeaderAccess',sourceId:f.source,email:'synthetic@example.invalid'});
  assert.equal(result.uid,target);assert.equal((await db.doc(`users/${target}`).get()).data().tenantId,f.a);
  assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,target);assert.equal(authEffects,before);
 }finally{auth.getUserByEmail=lookup}
});
test('handler: proprietário autorizado usa UID integral sem truncar identidade Firebase',async()=>{
 const f=await setup(),owner=(f.a+'-owner-').padEnd(128,'x'),update=auth.updateUser;let actualUid;
 await db.doc(`users/${owner}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source});
 await db.doc(`sources/${f.source}`).update({ownerUserId:owner});
 auth.updateUser=async uid=>{actualUid=uid;return {uid}};
 try{
  await f.call({action:'adminUpdateLeader',sourceId:f.source,name:'Synthetic long owner'});
  assert.equal(actualUid,owner);assert.equal((await db.doc(`users/${owner}`).get()).data().name,'Synthetic long owner');
 }finally{auth.updateUser=update}
});
test('handler: exclusão revalida mudanças ocorridas depois da autorização inicial',async()=>{
 const original=db.runTransaction;
 try{
  for(const kind of ['actor','tenant','source','managed-owner']){
   const f=await setup(),owner=f.a+'-owner',before=authEffects;
   await db.doc(`users/${owner}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source});
   await db.doc(`sources/${f.source}`).update({ownerUserId:owner});
   db.runTransaction=async function(...args){if(args[1]?.readOnly)return original.apply(db,args);
    if(kind==='actor')await db.doc(`users/${f.uid}`).update({active:false});
    if(kind==='tenant')await db.doc(`tenants/${f.a}`).update({status:'paused'});
    if(kind==='source')await db.doc(`sources/${f.source}`).update({tenantId:f.b});
    if(kind==='managed-owner')await db.doc(`users/${owner}`).update({policyVersion:1,profileIds:['gestor_gabinete']});
    return original.apply(db,args);
   };
   await deny(f.call({action:'adminDeleteLeader',sourceId:f.source}),kind==='managed-owner'?'STAFF_PROFILE_MANAGED':kind==='tenant'?'STAFF_TENANT_UNAVAILABLE':'STAFF_SCOPE_FORBIDDEN');
   assert.equal((await db.doc(`sources/${f.source}`).get()).data().active,true);
   assert.equal((await db.doc(`users/${owner}`).get()).data().active,true);assert.equal(authEffects,before);
   db.runTransaction=original;
  }
 }finally{db.runTransaction=original}
});
test('handler: duas exclusões concorrentes confirmam um efeito e uma auditoria',async()=>{
 const f=await setup();
 const results=await Promise.allSettled([f.call({action:'adminDeleteLeader',sourceId:f.source}),f.call({action:'adminDeleteLeader',sourceId:f.source})]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.find(r=>r.status==='rejected').reason.code,'not-found');
 const rows=await db.collection('auditLogs').where('targetId','==',f.source).get();
 assert.equal(rows.size,1);assert.equal(rows.docs[0].data().tenantId,f.a);assert.equal(rows.docs[0].data().previousName,undefined);
});
test('handler: limite de pessoas aborta transação sem escrever parcialmente',async()=>{
 const f=await setup(),batch=db.batch();
 for(let i=0;i<451;i++)batch.set(db.doc(`people/${f.a}-${i}`),{tenantId:f.a,sourceId:f.source});
 await batch.commit();await assert.rejects(f.call({action:'adminDeleteLeader',sourceId:f.source}),{code:'resource-exhausted'});
 assert.equal((await db.doc(`sources/${f.source}`).get()).data().active,true);
 assert.equal((await db.doc(`sources/${f.a}--cadastros-auditados`).get()).exists,false);
 assert.equal((await db.collection('auditLogs').where('targetId','==',f.source).get()).size,0);
});
test('handler: falha Auth posterior ao commit é sanitizada e não desfaz exclusão confirmada',async()=>{
 const f=await setup(),owner=f.a+'-owner',update=auth.updateUser;
 await db.doc(`users/${owner}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source});
 await db.doc(`sources/${f.source}`).update({ownerUserId:owner});
 auth.updateUser=async()=>{throw Error('synthetic-provider-diagnostic')};
 try{
  await assert.rejects(f.call({action:'adminDeleteLeader',sourceId:f.source}),e=>{
   assert.equal(e.code,'unavailable');assert.equal(e.details.reason,'STAFF_AUTH_PENDING');assert.ok(!e.message.includes('synthetic'));return true;
  });
  assert.equal((await db.doc(`sources/${f.source}`).get()).data().active,false);
  assert.equal((await db.doc(`users/${owner}`).get()).data().active,false);
  assert.equal((await db.collection('auditLogs').where('targetId','==',f.source).get()).size,1);
 }finally{auth.updateUser=update}
});
test('handler: criação confirma vínculo/perfil/auditoria no mesmo commit com Auth simulado',async()=>{
 const f=await setup(),uid=f.a+'-created',create=auth.createUser,remove=auth.deleteUser,deleted=[];
 auth.createUser=async()=>({uid});auth.deleteUser=async id=>{deleted.push(id)};
 try{
  assert.deepEqual(await f.call(creation(f)),{uid,leaderId:f.source,sourceId:f.source});
  const user=(await db.doc(`users/${uid}`).get()).data();assert.equal(user.tenantId,f.a);assert.equal(user.createdBy,f.uid);
  assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,uid);
  const audits=await db.collection('auditLogs').where('targetId','==',uid).get();assert.equal(audits.size,1);assert.equal(audits.docs[0].data().tenantId,f.a);
  assert.deepEqual(deleted,[]);
 }finally{auth.createUser=create;auth.deleteUser=remove}
});
test('handler: criação de source nova conserva tenant e vínculo sem sobrescrever documentos',async()=>{
 const f=await setup(),uid=f.a+'-fresh',create=auth.createUser;auth.createUser=async()=>({uid});
 try{
  const result=await f.call({...creation(f),existingLeaderSourceId:undefined});
  assert.equal(result.uid,uid);assert.equal(result.leaderId,result.sourceId);assert.notEqual(result.sourceId,f.source);
  const source=(await db.doc(`sources/${result.sourceId}`).get()).data();
  assert.equal(source.tenantId,f.a);assert.equal(source.ownerUserId,uid);assert.equal(source.type,'leader');
  assert.equal((await db.doc(`users/${uid}`).get()).data().sourceId,result.sourceId);
  assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,undefined);
 }finally{auth.createUser=create}
});
test('handler: criações concorrentes não tomam a mesma source; Auth perdedor é compensado',async()=>{
 const f=await setup(),create=auth.createUser,remove=auth.deleteUser,created=[],deleted=[];let release;
 const both=new Promise(resolve=>{release=resolve});
 auth.createUser=async()=>{const uid=f.a+'-created-'+created.length;created.push(uid);if(created.length===2)release();await both;return {uid}};
 auth.deleteUser=async uid=>{deleted.push(uid)};
 try{
  const results=await Promise.allSettled([f.call(creation(f)),f.call(creation(f))]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(results.find(x=>x.status==='rejected').reason.code,'already-exists');
  const winner=results.find(x=>x.status==='fulfilled').value.uid;
  assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,winner);
  assert.deepEqual(deleted,created.filter(uid=>uid!==winner));
  for(const uid of created)assert.equal((await db.doc(`users/${uid}`).get()).exists,uid===winner);
 }finally{auth.createUser=create;auth.deleteUser=remove}
});
test('handler: criação revalida estado/vínculo/política e versão da source após Auth',async()=>{
 const create=auth.createUser,remove=auth.deleteUser;
 try{
  for(const kind of ['actor','tenant','source','claimed','inactive','changed','managed','managed-owner']){
   const f=await setup(),uid=f.a+'-created',deleted=[];
   auth.createUser=async()=>{
    if(kind==='actor')await db.doc(`users/${f.uid}`).update({active:false});
    if(kind==='tenant')await db.doc(`tenants/${f.a}`).update({status:'paused'});
    if(kind==='source')await db.doc(`sources/${f.source}`).update({tenantId:f.b});
    if(kind==='inactive')await db.doc(`sources/${f.source}`).update({active:false});
    if(kind==='changed')await db.doc(`sources/${f.source}`).update({phone:'synthetic-changed'});
    if(kind==='managed')await db.doc(`users/${f.uid}`).update({policyVersion:1});
    if(kind==='claimed'||kind==='managed-owner'){
     const owner=f.a+'-other-owner';await db.doc(`users/${owner}`).set({tenantId:f.a,role:'leader',sourceId:f.source,leaderId:f.source,
      ...(kind==='managed-owner'?{policyVersion:1}:{})});
     await db.doc(`sources/${f.source}`).update({ownerUserId:owner});
    }
    return {uid};
   };
   auth.deleteUser=async id=>{deleted.push(id)};
   const expected={actor:'STAFF_SCOPE_FORBIDDEN',tenant:'STAFF_TENANT_UNAVAILABLE',source:'STAFF_SCOPE_FORBIDDEN',inactive:'STAFF_SOURCE_UNAVAILABLE',
    changed:'STAFF_REVISION_CONFLICT',managed:'STAFF_PROFILE_MANAGED','managed-owner':'STAFF_PROFILE_MANAGED'}[kind];
   const call=f.call(creation(f));if(kind==='claimed')await assert.rejects(call,{code:'already-exists'});else await deny(call,expected);
   assert.equal((await db.doc(`users/${uid}`).get()).exists,false);assert.deepEqual(deleted,[uid]);
   assert.equal((await db.collection('auditLogs').where('targetId','==',uid).get()).size,0);
  }
 }finally{auth.createUser=create;auth.deleteUser=remove}
});
test('handler: criação não sobrescreve perfil Firestore existente sob UID retornado pelo Auth',async()=>{
 const f=await setup(),uid=f.a+'-created',create=auth.createUser,remove=auth.deleteUser,deleted=[];
 const old={tenantId:f.b,active:true,role:'leader',policyVersion:1};
 auth.createUser=async()=>{await db.doc(`users/${uid}`).set(old);return {uid}};auth.deleteUser=async id=>{deleted.push(id)};
 try{
  await deny(f.call(creation(f)),'STAFF_CREATE_OUTCOME_UNCERTAIN');
  assert.deepEqual((await db.doc(`users/${uid}`).get()).data(),old);assert.deepEqual(deleted,[]);
  assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,undefined);
 }finally{auth.createUser=create;auth.deleteUser=remove}
});
test('handler: erro de infraestrutura antes/depois do commit não apaga Auth automaticamente',async()=>{
 const create=auth.createUser,remove=auth.deleteUser,run=db.runTransaction;
 try{
  for(const phase of ['before','after']){
   const f=await setup(),uid=f.a+'-created',deleted=[];auth.createUser=async()=>({uid});auth.deleteUser=async id=>{deleted.push(id)};
   db.runTransaction=async function(...args){if(args[1]?.readOnly)return run.apply(db,args);if(phase==='after')await run.apply(db,args);throw Error('synthetic-storage-diagnostic')};
   await assert.rejects(f.call(creation(f)),e=>{
    assert.equal(e.code,'unavailable');assert.equal(e.details.reason,'STAFF_CREATE_OUTCOME_UNCERTAIN');assert.ok(!e.message.includes('synthetic'));return true;
   });
   assert.deepEqual(deleted,[]);assert.equal((await db.doc(`users/${uid}`).get()).exists,phase==='after');
   assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,phase==='after'?uid:undefined);
   assert.equal((await db.collection('auditLogs').where('targetId','==',uid).get()).size,phase==='after'?1:0);
   db.runTransaction=run;
  }
 }finally{auth.createUser=create;auth.deleteUser=remove;db.runTransaction=run}
});
test('handler: claim de UID em source sem perfil também impede limpeza Auth',async()=>{
 const f=await setup(),uid=f.a+'-created',create=auth.createUser,remove=auth.deleteUser,deleted=[];
 auth.createUser=async()=>{await db.doc(`sources/${f.source}`).update({ownerUserId:uid});return {uid}};
 auth.deleteUser=async id=>{deleted.push(id)};
 try{
  await deny(f.call(creation(f)),'STAFF_CREATE_OUTCOME_UNCERTAIN');
  assert.deepEqual(deleted,[]);assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,uid);
  assert.equal((await db.doc(`users/${uid}`).get()).exists,false);
 }finally{auth.createUser=create;auth.deleteUser=remove}
});
test('handler: falha da observação de limpeza não permite apagar Auth',async()=>{
 const f=await setup(),uid=f.a+'-created',create=auth.createUser,remove=auth.deleteUser,run=db.runTransaction,deleted=[];let calls=0;
 auth.createUser=async()=>{await db.doc(`users/${f.uid}`).update({active:false});return {uid}};
 auth.deleteUser=async id=>{deleted.push(id)};
 db.runTransaction=async function(...args){if(args[1]?.readOnly)return run.apply(db,args);if(++calls===2)throw Error('synthetic-read-diagnostic');return run.apply(db,args)};
 try{
  await deny(f.call(creation(f)),'STAFF_CREATE_OUTCOME_UNCERTAIN');assert.equal(calls,2);assert.deepEqual(deleted,[]);
 }finally{auth.createUser=create;auth.deleteUser=remove;db.runTransaction=run}
});
test('handler: falha de exclusão Auth é pendência explícita; conta ausente equivale a limpeza concluída',async()=>{
 const create=auth.createUser,remove=auth.deleteUser;
 try{
  for(const absent of [false,true]){
   const f=await setup(),uid=f.a+'-created';let attempts=0;
   auth.createUser=async()=>{await db.doc(`tenants/${f.a}`).update({status:'paused'});return {uid}};
   auth.deleteUser=async()=>{attempts++;if(absent)throw {code:'auth/user-not-found'};throw Error('synthetic-provider-diagnostic')};
   await assert.rejects(f.call(creation(f)),e=>{
    assert.equal(e.code,absent?'failed-precondition':'unavailable');
    assert.equal(e.details.reason,absent?'STAFF_TENANT_UNAVAILABLE':'STAFF_AUTH_CLEANUP_PENDING');assert.ok(!e.message.includes('synthetic'));return true;
   });
   assert.equal(attempts,1);assert.equal((await db.doc(`users/${uid}`).get()).exists,false);
  }
 }finally{auth.createUser=create;auth.deleteUser=remove}
});
test('handler: convite novo confirma perfil ou sinaliza pendência sem apagar Auth',async()=>{
 const lookup=auth.getUserByEmail,create=auth.createUser,remove=auth.deleteUser;
 try{
  for(const revoked of [false,true]){
   const f=await setup(),uid=f.a+'-invited',deleted=[];
   auth.getUserByEmail=async()=>{throw {code:'auth/user-not-found'}};
   auth.createUser=async()=>{if(revoked)await db.doc(`users/${f.uid}`).update({active:false});return {uid}};
   auth.deleteUser=async id=>{deleted.push(id)};
   const call=f.call({action:'inviteLeaderAccess',sourceId:f.source,email:'synthetic@example.invalid'});
   if(revoked)await deny(call,'STAFF_INVITE_OUTCOME_UNCERTAIN');else assert.deepEqual(await call,{uid,email:'synthetic@example.invalid',sourceId:f.source});
   assert.equal((await db.doc(`users/${uid}`).get()).exists,!revoked);
   assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,revoked?undefined:uid);assert.deepEqual(deleted,[]);
  }
 }finally{auth.getUserByEmail=lookup;auth.createUser=create;auth.deleteUser=remove}
});
test('handler: convite existente revalida ator, tenant, source e alvo no commit',async()=>{
 const lookup=auth.getUserByEmail,run=db.runTransaction;
 try{
  for(const kind of ['actor','tenant','target-inactive','target-tenant','target-managed','source','changed']){
   const f=await setup(),uid=f.a+'-target';
   await db.doc(`users/${uid}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source});
   auth.getUserByEmail=async()=>({uid});
   db.runTransaction=async function(...args){if(args[1]?.readOnly)return run.apply(db,args);
    if(kind==='actor')await db.doc(`users/${f.uid}`).update({active:false});
    if(kind==='tenant')await db.doc(`tenants/${f.a}`).update({status:'paused'});
    if(kind==='target-inactive')await db.doc(`users/${uid}`).update({active:false});
    if(kind==='target-tenant')await db.doc(`users/${uid}`).update({tenantId:f.b});
    if(kind==='target-managed')await db.doc(`users/${uid}`).update({policyVersion:1});
    if(kind==='source')await db.doc(`sources/${f.source}`).update({tenantId:f.b});
    if(kind==='changed')await db.doc(`sources/${f.source}`).update({phone:'synthetic-changed'});
    return run.apply(db,args);
   };
   const expected=kind==='tenant'?'STAFF_TENANT_UNAVAILABLE':kind==='target-managed'?'STAFF_PROFILE_MANAGED':kind==='changed'?'STAFF_REVISION_CONFLICT':'STAFF_SCOPE_FORBIDDEN';
   await deny(f.call({action:'inviteLeaderAccess',sourceId:f.source,email:'synthetic@example.invalid'}),expected);
   assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,undefined);
   assert.equal((await db.collection('auditLogs').where('targetId','==',uid).get()).size,0);db.runTransaction=run;
  }
 }finally{auth.getUserByEmail=lookup;db.runTransaction=run}
});
test('handler: convites existentes concorrentes confirmam uma versão e uma auditoria sem email bruto',async()=>{
 const f=await setup(),uid=f.a+'-target',lookup=auth.getUserByEmail;let arrivals=0,release;
 await db.doc(`users/${uid}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source});
 const both=new Promise(resolve=>{release=resolve});
 auth.getUserByEmail=async()=>{if(++arrivals===2)release();await both;return {uid}};
 try{
  const input={action:'inviteLeaderAccess',sourceId:f.source,email:'synthetic@example.invalid'};
  const results=await Promise.allSettled([f.call(input),f.call(input)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.details.reason,'STAFF_REVISION_CONFLICT');
  const audits=await db.collection('auditLogs').where('targetId','==',uid).get();assert.equal(audits.size,1);
  assert.equal(audits.docs[0].data().email,undefined);assert.equal(audits.docs[0].data().tenantId,f.a);
 }finally{auth.getUserByEmail=lookup}
});
test('handler: novos convites concorrentes não tomam vínculo nem apagam conta perdedora',async()=>{
 const f=await setup(),lookup=auth.getUserByEmail,create=auth.createUser,remove=auth.deleteUser,created=[],deleted=[];let release;
 const both=new Promise(resolve=>{release=resolve});auth.getUserByEmail=async()=>{throw {code:'auth/user-not-found'}};
 auth.createUser=async()=>{const uid=f.a+'-invite-'+created.length;created.push(uid);if(created.length===2)release();await both;return {uid}};
 auth.deleteUser=async uid=>{deleted.push(uid)};
 try{
  const call=email=>f.call({action:'inviteLeaderAccess',sourceId:f.source,email});
  const results=await Promise.allSettled([call('synthetic-a@example.invalid'),call('synthetic-b@example.invalid')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.details.reason,'STAFF_INVITE_OUTCOME_UNCERTAIN');
  const winner=results.find(r=>r.status==='fulfilled').value.uid;assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,winner);
  for(const uid of created)assert.equal((await db.doc(`users/${uid}`).get()).exists,uid===winner);assert.deepEqual(deleted,[]);
 }finally{auth.getUserByEmail=lookup;auth.createUser=create;auth.deleteUser=remove}
});
test('handler: erro de transporte no convite preserva resultado e não expõe diagnóstico bruto',async()=>{
 const lookup=auth.getUserByEmail,run=db.runTransaction;
 try{
  for(const phase of ['before','after']){
   const f=await setup(),uid=f.a+'-target';
   await db.doc(`users/${uid}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source});auth.getUserByEmail=async()=>({uid});
   db.runTransaction=async function(...args){if(args[1]?.readOnly)return run.apply(db,args);if(phase==='after')await run.apply(db,args);throw Error('synthetic-invitation-diagnostic')};
   await assert.rejects(f.call({action:'inviteLeaderAccess',sourceId:f.source,email:'synthetic@example.invalid'}),e=>{
    assert.equal(e.code,'unavailable');assert.equal(e.details.reason,'STAFF_INVITE_OUTCOME_UNCERTAIN');assert.ok(!e.message.includes('synthetic'));return true;
   });
   assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,phase==='after'?uid:undefined);db.runTransaction=run;
  }
 }finally{auth.getUserByEmail=lookup;db.runTransaction=run}
});
test('handler: atualização sem Auth revalida estado e ownership antes de gravar',async()=>{
 const run=db.runTransaction;
 try{
  for(const kind of ['actor','tenant','source','inactive','changed','owner','managed-owner','managed-actor']){
   const f=await setup(),owner=f.a+'-owner';
   db.runTransaction=async function(...args){if(args[1]?.readOnly)return run.apply(db,args);
    if(kind==='actor')await db.doc(`users/${f.uid}`).update({active:false});
    if(kind==='tenant')await db.doc(`tenants/${f.a}`).update({status:'paused'});
    if(kind==='source')await db.doc(`sources/${f.source}`).update({tenantId:f.b});
    if(kind==='inactive')await db.doc(`sources/${f.source}`).update({active:false});
    if(kind==='changed')await db.doc(`sources/${f.source}`).update({phone:'synthetic-changed'});
    if(kind==='managed-actor')await db.doc(`users/${f.uid}`).update({policyVersion:1});
    if(kind==='owner'||kind==='managed-owner'){
     await db.doc(`users/${owner}`).set({tenantId:f.a,role:'leader',sourceId:f.source,leaderId:f.source,name:'Untouched owner',...(kind==='managed-owner'?{policyVersion:1}:{})});
     await db.doc(`sources/${f.source}`).update({ownerUserId:owner});
    }
    return run.apply(db,args);
   };
   const expected=kind==='tenant'?'STAFF_TENANT_UNAVAILABLE':kind==='inactive'?'STAFF_SOURCE_UNAVAILABLE':
    kind==='changed'||kind==='owner'?'STAFF_REVISION_CONFLICT':kind.startsWith('managed')?'STAFF_PROFILE_MANAGED':'STAFF_SCOPE_FORBIDDEN';
   await deny(f.call({action:'adminUpdateLeader',sourceId:f.source,name:'Blocked update'}),expected);
   assert.equal((await db.doc(`sources/${f.source}`).get()).data().name,'Synthetic source');
   assert.equal((await db.collection('auditLogs').where('targetId','==',f.source).get()).size,0);db.runTransaction=run;
  }
 }finally{db.runTransaction=run}
});
test('handler: duas atualizações concorrentes sem Auth não sobrescrevem snapshot superado',async()=>{
 const f=await setup(),run=db.runTransaction;let arrivals=0,release;
 const both=new Promise(resolve=>{release=resolve});
 db.runTransaction=async function(...args){if(args[1]?.readOnly)return run.apply(db,args);if(++arrivals===2)release();await both;return run.apply(db,args)};
 try{
  const call=name=>f.call({action:'adminUpdateLeader',sourceId:f.source,name});
  const results=await Promise.allSettled([call('Synthetic A'),call('Synthetic B')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.details.reason,'STAFF_REVISION_CONFLICT');
  assert.ok(['Synthetic A','Synthetic B'].includes((await db.doc(`sources/${f.source}`).get()).data().name));
  const audits=await db.collection('auditLogs').where('targetId','==',f.source).get();assert.equal(audits.size,1);assert.equal(audits.docs[0].data().tenantId,f.a);
 }finally{db.runTransaction=run}
});
test('handler: atualização preserva UID e ordem legada Auth antes do commit de nome/email',async()=>{
 const f=await setup(),owner=f.a+'-owner',update=auth.updateUser;let seen;
 await db.doc(`users/${owner}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source,name:'Original owner',email:'old@example.invalid'});
 await db.doc(`sources/${f.source}`).update({ownerUserId:owner});
 auth.updateUser=async(uid,patch)=>{
  seen={uid,patch};assert.equal((await db.doc(`sources/${f.source}`).get()).data().name,'Synthetic source');
  assert.equal((await db.doc(`users/${owner}`).get()).data().email,'old@example.invalid');return {uid};
 };
 try{
  assert.deepEqual(await f.call({action:'adminUpdateLeader',sourceId:f.source,name:'Synthetic renamed',email:'new@example.invalid'}),{ok:true});
  assert.deepEqual(seen,{uid:owner,patch:{displayName:'Synthetic renamed',email:'new@example.invalid'}});
  const target=(await db.doc(`users/${owner}`).get()).data();assert.equal(target.email,'new@example.invalid');assert.equal(target.name,'Synthetic renamed');
  assert.equal((await db.doc(`sources/${f.source}`).get()).data().ownerUserId,owner);
 }finally{auth.updateUser=update}
});
test('handler: erro Auth de atualização é sanitizado antes de qualquer commit',async()=>{
 const f=await setup(),owner=f.a+'-owner',update=auth.updateUser,run=db.runTransaction;let commits=0;
 await db.doc(`users/${owner}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source,name:'Original owner'});
 await db.doc(`sources/${f.source}`).update({ownerUserId:owner});
 auth.updateUser=async()=>{throw Error('synthetic-identity-diagnostic')};db.runTransaction=async function(...args){if(args[1]?.readOnly)return run.apply(db,args);commits++;return run.apply(db,args)};
 try{
  await assert.rejects(f.call({action:'adminUpdateLeader',sourceId:f.source,name:'Blocked'}),e=>{
   assert.equal(e.code,'unavailable');assert.equal(e.details.reason,'STAFF_UPDATE_OUTCOME_UNCERTAIN');assert.ok(!e.message.includes('synthetic'));return true;
  });
  assert.equal(commits,0);assert.equal((await db.doc(`sources/${f.source}`).get()).data().name,'Synthetic source');
 }finally{auth.updateUser=update;db.runTransaction=run}
});
test('handler: mudanças após Auth não retargetam ou gravam perfil/source com autorização superada',async()=>{
 const update=auth.updateUser;
 try{
  for(const kind of ['actor','tenant','source','owner','managed-owner']){
   const f=await setup(),owner=f.a+'-owner',next=f.a+'-next';let calledUid;
   await db.doc(`users/${owner}`).set({tenantId:f.a,active:true,role:'leader',sourceId:f.source,leaderId:f.source,name:'Original owner'});
   await db.doc(`sources/${f.source}`).update({ownerUserId:owner});
   auth.updateUser=async uid=>{
    calledUid=uid;
    if(kind==='actor')await db.doc(`users/${f.uid}`).update({active:false});
    if(kind==='tenant')await db.doc(`tenants/${f.a}`).update({status:'paused'});
    if(kind==='source')await db.doc(`sources/${f.source}`).update({tenantId:f.b});
    if(kind==='managed-owner')await db.doc(`users/${owner}`).update({policyVersion:1,profileIds:['recepcao'],revision:3});
    if(kind==='owner'){
     await db.doc(`users/${next}`).set({tenantId:f.a,role:'leader',sourceId:f.source,leaderId:f.source,name:'Untouched owner'});
     await db.doc(`sources/${f.source}`).update({ownerUserId:next});
    }
    return {uid};
   };
   await deny(f.call({action:'adminUpdateLeader',sourceId:f.source,name:'Blocked'}),'STAFF_UPDATE_OUTCOME_UNCERTAIN');
   assert.equal(calledUid,owner);assert.equal((await db.doc(`sources/${f.source}`).get()).data().name,'Synthetic source');
   assert.equal((await db.doc(`users/${owner}`).get()).data().name,'Original owner');
   assert.equal((await db.collection('auditLogs').where('targetId','==',f.source).get()).size,0);
  }
 }finally{auth.updateUser=update}
});
test('handler: erro de transporte da atualização preserva resultado antes/depois do commit',async()=>{
 const update=auth.updateUser,run=db.runTransaction;
 try{
  for(const phase of ['before','after']){
   const f=await setup();
   db.runTransaction=async function(...args){if(args[1]?.readOnly)return run.apply(db,args);if(phase==='after')await run.apply(db,args);throw Error('synthetic-update-diagnostic')};
   await deny(f.call({action:'adminUpdateLeader',sourceId:f.source,name:'Synthetic confirmed'}),'STAFF_UPDATE_OUTCOME_UNCERTAIN');
   assert.equal((await db.doc(`sources/${f.source}`).get()).data().name,phase==='after'?'Synthetic confirmed':'Synthetic source');
   assert.equal((await db.collection('auditLogs').where('targetId','==',f.source).get()).size,phase==='after'?1:0);db.runTransaction=run;
  }
 }finally{auth.updateUser=update;db.runTransaction=run}
});

function provisionCall(f, email='synthetic@example.invalid') {
 return provisionTenantAdmin.run({
  auth:{uid:f.uid,token:{}},
  data:{tenantId:f.a,name:'Synthetic administrator',email,password:'synthetic-password'},
 });
}

test('provisionamento: cria ou atualiza perfil legado preservando UID e status do gabinete',async()=>{
 const lookup=auth.getUserByEmail,create=auth.createUser,update=auth.updateUser;
 try{
  for(const alreadyExists of [false,true]){
   const f=await setup(),uid=f.a+'-provisioned';let authCalls=0;
   await db.doc(`users/${f.uid}`).update({platformRole:'platform_admin'});
   await db.doc(`tenants/${f.a}`).update({status:'onboarding'});
   if(alreadyExists)await db.doc(`users/${uid}`).set({tenantId:f.a,role:'admin',active:false});
   auth.getUserByEmail=async()=>{if(alreadyExists)return {uid};throw {code:'auth/user-not-found'}};
   auth.createUser=async()=>{assert.equal(alreadyExists,false);authCalls++;return {uid}};
   auth.updateUser=async id=>{assert.equal(alreadyExists,true);assert.equal(id,uid);authCalls++;return {uid}};
   assert.deepEqual(await provisionCall(f),{ok:true,uid,email:'synthetic@example.invalid',created:!alreadyExists});
   assert.equal(authCalls,1);
   const tenant=(await db.doc(`tenants/${f.a}`).get()).data();
   assert.equal(tenant.status,'onboarding');assert.equal(tenant.ownerUserId,uid);
   const profile=(await db.doc(`users/${uid}`).get()).data();assert.equal(profile.tenantId,f.a);assert.equal(profile.active,true);
   const audits=await db.collection('auditLogs').where('targetId','==',uid).get();
   assert.equal(audits.size,1);assert.equal(audits.docs[0].data().actorId,f.uid);assert.equal(audits.docs[0].data().email,undefined);
  }
 }finally{auth.getUserByEmail=lookup;auth.createUser=create;auth.updateUser=update}
});

test('provisionamento: nega perfil protegido, estrangeiro ou sem vínculo antes da mutação Auth',async()=>{
 const lookup=auth.getUserByEmail,update=auth.updateUser,create=auth.createUser;let writes=0;
 auth.updateUser=auth.createUser=async()=>{writes++;throw Error('Efeito Auth não esperado')};
 try{
  for(const kind of ['unauthorized','managed','global','self','foreign','unbound','missing','protected-owner']){
   const f=await setup(),uid=kind==='self'?f.uid:f.a+'-candidate';
   if(kind!=='unauthorized')await db.doc(`users/${f.uid}`).update({platformRole:'platform_admin'});
   if(kind==='protected-owner'){
    const owner=f.a+'-owner';
    await db.doc(`users/${owner}`).set({tenantId:f.a,profileIds:['gestor_gabinete']});
    await db.doc(`tenants/${f.a}`).update({ownerUserId:owner});
   }
   if(!['self','missing'].includes(kind))await db.doc(`users/${uid}`).set({
    tenantId:kind==='foreign'?f.b:kind==='unbound'?null:f.a,
    ...(kind==='managed'?{policyVersion:1}:{}),...(kind==='global'?{platformRole:'platform_admin'}:{}),
   });
   auth.getUserByEmail=async()=>({uid});
   const call=provisionCall(f);
   if(kind==='unauthorized')await assert.rejects(call,{code:'permission-denied'});
   else await deny(call,['managed','global','self','protected-owner'].includes(kind)?'PROVISION_PROFILE_PROTECTED':'PROVISION_TARGET_NOT_BOUND');
   assert.equal((await db.collection('auditLogs').where('targetId','==',uid).get()).size,0);
  }
  assert.equal(writes,0);
 }finally{auth.getUserByEmail=lookup;auth.updateUser=update;auth.createUser=create}
});

test('provisionamento: revalida ator, tenant, perfil e responsável após a etapa Auth',async()=>{
 const lookup=auth.getUserByEmail,update=auth.updateUser,create=auth.createUser;
 try{
  for(const kind of ['actor','tenant','target','owner','new-profile']){
   const f=await setup(),uid=f.a+'-candidate',owner=f.a+'-owner';let calls=0;
   await db.doc(`users/${f.uid}`).update({platformRole:'platform_admin'});
   await db.doc(`users/${owner}`).set({tenantId:f.a});
   await db.doc(`tenants/${f.a}`).update({ownerUserId:owner});
   if(kind!=='new-profile')await db.doc(`users/${uid}`).set({tenantId:f.a,active:false,role:'leader'});
   auth.getUserByEmail=async()=>{if(kind==='new-profile')throw {code:'auth/user-not-found'};return {uid}};
   auth.updateUser=auth.createUser=async()=>{
    calls++;
    if(kind==='actor')await db.doc(`users/${f.uid}`).update({platformRole:null});
    if(kind==='tenant')await db.doc(`tenants/${f.a}`).update({status:'paused'});
    if(kind==='target')await db.doc(`users/${uid}`).update({policyVersion:1});
    if(kind==='owner')await db.doc(`users/${owner}`).update({policyVersion:1});
    if(kind==='new-profile')await db.doc(`users/${uid}`).set({tenantId:f.b,role:'leader',active:false});
    return {uid};
   };
   await deny(provisionCall(f),'PROVISION_OUTCOME_UNCERTAIN');
   assert.equal(calls,1);assert.equal((await db.doc(`tenants/${f.a}`).get()).data().ownerUserId,owner);
   assert.equal((await db.doc(`users/${uid}`).get()).data().role,'leader');
   assert.equal((await db.collection('auditLogs').where('targetId','==',uid).get()).size,0);
  }
 }finally{auth.getUserByEmail=lookup;auth.updateUser=update;auth.createUser=create}
});

test('provisionamento: perda de resposta após commit preserva perfil e responsável confirmados',async()=>{
 const f=await setup(),uid=f.a+'-candidate',lookup=auth.getUserByEmail,update=auth.updateUser,run=db.runTransaction;
 await db.doc(`users/${f.uid}`).update({platformRole:'platform_admin'});
 await db.doc(`users/${uid}`).set({tenantId:f.a,role:'leader',active:true});
 auth.getUserByEmail=async()=>({uid});auth.updateUser=async()=>({uid});
 db.runTransaction=async function(...args){if(args[1]?.readOnly)return run.apply(db,args);await run.apply(db,args);throw Error('synthetic-provider-diagnostic')};
 try{
  await assert.rejects(provisionCall(f),e=>{
   assert.equal(e.code,'unavailable');assert.equal(e.details.reason,'PROVISION_OUTCOME_UNCERTAIN');
   assert.ok(!e.message.includes('synthetic'));return true;
  });
  assert.equal((await db.doc(`tenants/${f.a}`).get()).data().ownerUserId,uid);
  assert.equal((await db.doc(`users/${uid}`).get()).data().role,'admin');
  assert.equal((await db.collection('auditLogs').where('targetId','==',uid).get()).size,1);
 }finally{auth.getUserByEmail=lookup;auth.updateUser=update;db.runTransaction=run}
});

test('provisionamento: duas criações com a mesma versão confirmam um responsável', {timeout:15000}, async()=>{
 const f=await setup(),lookup=auth.getUserByEmail,create=auth.createUser,created=[];let release;
 await db.doc(`users/${f.uid}`).update({platformRole:'platform_admin'});
 const both=new Promise(resolve=>{release=resolve});
 auth.getUserByEmail=async()=>{throw {code:'auth/user-not-found'}};
 auth.createUser=async()=>{
  const uid=`${f.a}-candidate-${created.length}`;created.push(uid);
  if(created.length===2)release();
  await both;return {uid};
 };
 try{
  const results=await Promise.allSettled([provisionCall(f,'a@example.invalid'),provisionCall(f,'b@example.invalid')]);
  const successes=results.filter(r=>r.status==='fulfilled');assert.equal(successes.length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.details.reason,'PROVISION_OUTCOME_UNCERTAIN');
  const winner=successes[0].value.uid;
  assert.equal((await db.doc(`tenants/${f.a}`).get()).data().ownerUserId,winner);
  for(const uid of created)assert.equal((await db.doc(`users/${uid}`).get()).exists,uid===winner);
 }finally{auth.getUserByEmail=lookup;auth.createUser=create}
});
