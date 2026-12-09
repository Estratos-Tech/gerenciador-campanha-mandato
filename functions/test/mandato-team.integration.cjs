const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const emulator=/^127\.0\.0\.1:(\d+)$/.exec(process.env.FIRESTORE_EMULATOR_HOST||'');
if(!emulator)throw Error('Somente emulador Firestore em loopback.');
const projectId='demo-mandato-governance';
if(process.env.GCLOUD_PROJECT!==projectId)throw Error('Projeto de teste inválido.');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
initializeApp({projectId});const db=getFirestore();
const {assignMandatoProfiles,inspectMandatoTeamOperation,readAssignableMandatoProfiles,handleMandatoTeam,firestoreMandatoTeamStore}=require('../lib/mandato-team');
const store=firestoreMandatoTeamStore(db);let index=0;
async function setup(){
 const id=`integration-${Date.now()}-${index++}`,a=id+'-a',b=id+'-b',root=`mandatoGovernance/${id}`;
 const profile={active:true,role:'admin',platformRole:'platform_admin',accessScope:'full',tenantId:id,policyVersion:1,revision:0,profileIds:['gestor_gabinete','recepcao']};
 const batch=db.batch();batch.set(db.doc(`tenants/${id}`),{status:'active',systemMode:'mandate'});
 batch.set(db.doc(`users/${a}`),profile);batch.set(db.doc(`users/${b}`),profile);
 batch.set(db.doc(root),{policyVersion:1,state:'ready',managerCount:2,revision:0});await batch.commit();
 const request={version:1,action:'assignProfiles',uid:b,profileIds:['recepcao'],expectedRevision:0,operationId:'00000000-0000-4000-8000-000000000001'};
 return {id,a,b,root,request};
}
after(async()=>{await db.terminate()});
test('Firestore real: repetição concorrente tem um recibo/auditoria e um incremento',async()=>{
 const f=await setup();const results=await Promise.all([assignMandatoProfiles(f.a,f.request,store),assignMandatoProfiles(f.a,f.request,store)]);
 assert.deepEqual(results[0],results[1]);assert.equal((await db.doc(`users/${f.b}`).get()).data().revision,1);
 assert.equal((await db.collection(`${f.root}/operations`).get()).size,1);assert.equal((await db.collection(`${f.root}/audit`).get()).size,1);
 assert.equal((await db.doc(f.root).get()).data().managerCount,1);
});
test('Firestore real: remoção concorrente de gestores preserva um gestor',async()=>{
 const f=await setup();const results=await Promise.allSettled([assignMandatoProfiles(f.a,f.request,store),assignMandatoProfiles(f.b,{...f.request,uid:f.a,operationId:'00000000-0000-4000-8000-000000000002'},store)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await db.doc(f.root).get()).data().managerCount,1);
 const profiles=await Promise.all([f.a,f.b].map(uid=>db.doc(`users/${uid}`).get()));
 assert.equal(profiles.filter(s=>s.data().profileIds.includes('gestor_gabinete')).length,1);
});
test('Firestore: nega gabinete diferente, autoatribuição, campos de privilégio e perfil inadequado sem escrita',async()=>{
 const f=await setup();
 const rejected=async(request,reason)=>assert.rejects(assignMandatoProfiles(f.a,request,store),e=>{assert.equal(e.reason,reason);return true});
 await rejected({...f.request,tenantId:'outro'},'INVALID_REQUEST');
 await rejected({...f.request,platformRole:'platform_admin'},'INVALID_REQUEST');
 await rejected({...f.request,uid:f.a},'SELF_ESCALATION');
 await rejected({...f.request,profileIds:['assessor_orcamento']},'ACTION_FORBIDDEN');
 await db.doc(`users/${f.b}`).update({tenantId:'outro'});
 await rejected(f.request,'ACTION_FORBIDDEN');
 await db.doc(`users/${f.b}`).update({tenantId:f.id});
 await db.doc(`users/${f.a}`).update({profileIds:['recepcao']});
 await rejected(f.request,'ACTION_FORBIDDEN'); // platform_admin does not bypass the local grant.
 assert.equal((await db.doc(`users/${f.b}`).get()).data().revision,0);
 assert.equal((await db.doc(f.root).get()).data().revision,0);
 assert.equal((await db.collection(`${f.root}/operations`).get()).size,0);
 assert.equal((await db.collection(`${f.root}/audit`).get()).size,0);
});
test('Firestore: usuário inativo, tenant inativo e gate ausente bloqueiam mutação',async()=>{
 for(const [kind,value,reason] of [
  ['actor',false,'PROFILE_UNAVAILABLE'],['target',false,'PROFILE_UNAVAILABLE'],
  ['tenant','paused','TENANT_UNAVAILABLE'],['tenant','onboarding','TENANT_UNAVAILABLE'],
  ['guard',null,'POLICY_UNAVAILABLE'],
 ]){
  const f=await setup();
  if(kind==='actor'||kind==='target')await db.doc(`users/${kind==='actor'?f.a:f.b}`).update({active:value});
  if(kind==='tenant')await db.doc(`tenants/${f.id}`).update({status:value});
  if(kind==='guard')await db.doc(f.root).delete();
  await assert.rejects(assignMandatoProfiles(f.a,f.request,store),e=>{assert.equal(e.reason,reason);return true});
  assert.equal((await db.doc(`users/${f.b}`).get()).data().revision,0);
  assert.equal((await db.collection(`${f.root}/operations`).get()).size,0);
  assert.equal((await db.collection(`${f.root}/audit`).get()).size,0);
 }
});
test('Firestore: repetição diverge em conteúdo ou perde autorização sem reaplicar efeito',async()=>{
 const f=await setup();await assignMandatoProfiles(f.a,f.request,store);
 await assert.rejects(assignMandatoProfiles(f.a,{...f.request,expectedRevision:1},store),{reason:'IDEMPOTENCY_CONFLICT'});
 await db.doc(`users/${f.a}`).update({profileIds:['recepcao']});
 await assert.rejects(assignMandatoProfiles(f.a,f.request,store),{reason:'ACTION_FORBIDDEN'});
 assert.equal((await db.collection(`${f.root}/operations`).get()).size,1);
 assert.equal((await db.collection(`${f.root}/audit`).get()).size,1);
 assert.equal((await db.doc(`users/${f.b}`).get()).data().revision,1);
});
test('Firestore: consulta de recibo é privada, revalida revogação e não altera dados',async()=>{
 const f=await setup(),input={version:1,action:'inspectOperation',operationId:f.request.operationId};
 assert.deepEqual(await inspectMandatoTeamOperation(f.a,input,store),{version:1,operationId:f.request.operationId,status:'unknown'});
 const original=await assignMandatoProfiles(f.a,f.request,store);
 assert.deepEqual(await inspectMandatoTeamOperation(f.a,input,store),original);
 // A different authorized manager has a separate operation namespace.
 const other=f.id+'-other';await db.doc(`users/${other}`).set((await db.doc(`users/${f.a}`).get()).data());
 await db.doc(f.root).update({managerCount:2}); // Keep the synthetic fixture counter reconciled.
 assert.deepEqual(await inspectMandatoTeamOperation(other,input,store),{version:1,operationId:f.request.operationId,status:'unknown'});
 await db.doc(`users/${f.b}`).update({tenantId:'outro-gabinete'});
 await assert.rejects(inspectMandatoTeamOperation(f.a,input,store),{reason:'ACTION_FORBIDDEN'});
 await db.doc(`users/${f.b}`).update({tenantId:f.id});
 await db.doc(`users/${f.a}`).update({active:false});
 await assert.rejects(inspectMandatoTeamOperation(f.a,input,store),{reason:'PROFILE_UNAVAILABLE'});
 assert.equal((await db.collection(`${f.root}/operations`).get()).size,1);
 assert.equal((await db.collection(`${f.root}/audit`).get()).size,1);
 assert.equal((await db.doc(f.root).get()).data().revision,1);
 assert.equal((await db.doc(`users/${f.b}`).get()).data().revision,1);
});
test('regras Firestore: guard/recibos/auditoria são privados até para plataforma',async()=>{
 const f=await setup();const clientSDK=require('../../node_modules/firebase/app'),fs=require('../../node_modules/firebase/firestore');
 const app=clientSDK.initializeApp({projectId},f.id);const client=fs.getFirestore(app);
 fs.connectFirestoreEmulator(client,'127.0.0.1',Number(emulator[1]),{mockUserToken:{sub:f.a,email:'synthetic@example.invalid'}});
 try{
  for(const path of [f.root,`${f.root}/operations/test`,`${f.root}/audit/test`]){
   await db.doc(path).set({tenantId:f.id});const ref=fs.doc(client,path);
   await assert.rejects(fs.getDoc(ref),{code:'permission-denied'});
   await assert.rejects(fs.setDoc(ref,{state:'ready',managerCount:10}),{code:'permission-denied'});
   await assert.rejects(fs.deleteDoc(ref),{code:'permission-denied'});
  }
 }finally{await clientSDK.deleteApp(app)}
});
test('Firestore: catálogo atribuível reflete revogação sem ampliar papel global ou gravar',async()=>{
 const f=await setup(),input={version:1,action:'listAssignableProfiles'};
 const first=await readAssignableMandatoProfiles(f.a,input,store);
 assert.deepEqual(first.items.map(x=>x.id),['gestor_gabinete','recepcao']);
 assert.ok(first.items.every(x=>!x.grants.includes('orcamento.emendas.read')));
 await db.doc(`users/${f.a}`).update({profileIds:['gestor_gabinete']});
 assert.deepEqual((await readAssignableMandatoProfiles(f.a,input,store)).items.map(x=>x.id),['gestor_gabinete']);
 await assert.rejects(assignMandatoProfiles(f.a,f.request,store),{reason:'ACTION_FORBIDDEN'});
 await assert.rejects(readAssignableMandatoProfiles(f.a,{...input,tenantId:'outro'},store),{reason:'INVALID_REQUEST'});
 const batch=db.batch();batch.update(db.doc(`users/${f.a}`),{profileIds:['recepcao']});
 batch.update(db.doc(f.root),{managerCount:1});await batch.commit();
 await assert.rejects(readAssignableMandatoProfiles(f.a,input,store),{reason:'ACTION_FORBIDDEN'});
 assert.equal((await db.collection(`${f.root}/operations`).get()).size,0);
 assert.equal((await db.collection(`${f.root}/audit`).get()).size,0);
 assert.equal((await db.doc(f.root).get()).data().revision,0);
 assert.equal((await db.doc(`users/${f.b}`).get()).data().revision,0);
});

test('equipe: gestor lê somente o perfil administrativo de membro ativo ou inativo', async () => {
 const f = await setup();
 const member = db.doc(`users/${f.b}`);
 const input = { version: 1, action: 'getMember', uid: f.b };
 await member.update({
  displayName: ' Membro sintético ', name: 'Nome antigo', email: 'synthetic@example.invalid',
  phone: 'fixture', profileIds: ['recepcao', 'assessor_orcamento'], revision: 7,
 });
 for (const active of [true, false]) {
  await member.update({ active });
  const before = await member.get();
  assert.deepEqual(await handleMandatoTeam(f.a, input, store, true), {
   uid: f.b, displayName: 'Membro sintético', active, profileIds: ['assessor_orcamento', 'recepcao'], revision: 7,
  });
  assert.ok((await member.get()).updateTime.isEqual(before.updateTime));
 }
 assert.equal((await db.collection(`${f.root}/operations`).get()).size, 0);
 assert.equal((await db.collection(`${f.root}/audit`).get()).size, 0);
});

test('equipe: cadastro ausente, estrangeiro ou sem política válida produz a mesma negação', async () => {
 const f = await setup();
 const member = db.doc(`users/${f.b}`);
 const original = (await member.get()).data();
 const input = { version: 1, action: 'getMember', uid: f.b };
 const denied = error => error.code === 'permission-denied' && error.details?.reason === 'ACTION_FORBIDDEN';
 await member.delete();
 await assert.rejects(handleMandatoTeam(f.a, input, store, true), denied);
 for (const patch of [{ tenantId: 'foreign-team' }, { policyVersion: 2 }, { profileIds: ['unknown'] },
  { revision: -1 }, { active: 'inconsistent' }]) {
  await member.set({ ...original, ...patch });
  await assert.rejects(handleMandatoTeam(f.a, input, store, true), denied);
 }
});

test('equipe: releitura exige permissão local e disponibilidade do gabinete e da política', async () => {
 const f = await setup();
 const actor = db.doc(`users/${f.a}`);
 const original = (await actor.get()).data();
 const input = { version: 1, action: 'getMember', uid: f.b };
 await handleMandatoTeam(f.a, input, store, true);
 await actor.update({ profileIds: ['recepcao'] });
 await assert.rejects(handleMandatoTeam(f.a, input, store, true), error =>
  error.code === 'permission-denied' && error.details?.reason === 'ACTION_FORBIDDEN');
 await actor.set(original);
 await db.doc(`tenants/${f.id}`).update({ status: 'paused' });
 await assert.rejects(handleMandatoTeam(f.a, input, store, true), error => error.details?.reason === 'TENANT_UNAVAILABLE');
 await db.doc(`tenants/${f.id}`).update({ status: 'active' });
 await db.doc(f.root).update({ state: 'pending' });
 await assert.rejects(handleMandatoTeam(f.a, input, store, true), error => error.details?.reason === 'POLICY_UNAVAILABLE');
});

const pageKey = randomBytes(32);
const listMembers = (uid, input = {}, key = pageKey) => handleMandatoTeam(
 uid, { version: 1, action: 'listMembers', ...input }, store, true, key,
);
const deniedWith = (code, reason) => error => error.code === code && error.details?.reason === reason;

test('equipe: pagina somente membros do próprio gabinete e projeta ativos e inativos', async () => {
 const f = await setup();
 const foreign = await setup();
 const legacy = db.doc(`users/${f.id}-legacy`);
 const member = db.doc(`users/${f.b}`);
 await legacy.set({ tenantId: f.id, active: true, name: 'Legado sintético' });
 await member.update({ active: false, name: 'Inativo sintético', email: 'synthetic@example.invalid',
  phone: 'fixture', profileIds: ['recepcao'], revision: 7 });
 const before = await member.get();
 const first = await listMembers(f.a, { pageSize: 1 });
 assert.deepEqual(first.items.map(item => item.uid), [f.a]);
 assert.equal(typeof first.nextCursor, 'string');
 const second = await listMembers(f.a, { pageSize: 1, cursor: first.nextCursor });
 assert.deepEqual(second, { items: [
  { uid: f.b, displayName: 'Inativo sintético', active: false, profileIds: ['recepcao'], revision: 7 },
 ], nextCursor: null });
 assert.deepEqual((await listMembers(f.a, { active: true })).items.map(item => item.uid), [f.a]);
 assert.deepEqual(await listMembers(f.a, { active: false }), second);
 assert.deepEqual((await listMembers(foreign.a)).items.map(item => item.uid), [foreign.a, foreign.b]);
 assert.ok((await member.get()).updateTime.isEqual(before.updateTime));
 assert.equal((await db.collection(`${f.root}/audit`).get()).size, 0);
});

test('equipe: cursor é isolado por ator, gabinete, ação e filtro e revalida a âncora', async () => {
 const f = await setup();
 const other = await setup();
 const { nextCursor } = await listMembers(f.a, { pageSize: 1, active: true });
 const invalid = deniedWith('invalid-argument', 'INVALID_REQUEST');
 await assert.rejects(listMembers(f.b, { cursor: nextCursor, active: true }), invalid);
 await assert.rejects(listMembers(f.a, { cursor: nextCursor, active: false }), invalid);
 const [id, signature] = nextCursor.split('.');
 const changed = (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1);
 await assert.rejects(listMembers(f.a, { cursor: `${id}.${changed}`, active: true }), invalid);
 const { encodeScopedCursor } = require('../lib/mandato-page-cursor');
 const platformCursor = encodeScopedCursor(f.a, pageKey, ['mandatoPlatform.listTenants.v1', f.a, null]);
 await assert.rejects(listMembers(f.a, { cursor: platformCursor }), invalid);
 const actor = db.doc(`users/${f.a}`);
 await actor.update({ tenantId: other.id });
 await assert.rejects(listMembers(f.a, { cursor: nextCursor, active: true }), invalid);
 await actor.update({ tenantId: f.id });
 const observerPage = await listMembers(f.b, { pageSize: 1, active: true });
 await actor.update({ active: false });
 await assert.rejects(listMembers(f.b, { cursor: observerPage.nextCursor, active: true }), invalid);
});

test('equipe: gate, autorização atual e perfil marcado inválido bloqueiam a página', async () => {
 const f = await setup();
 const input = { version: 1, action: 'listMembers' };
 const unavailable = deniedWith('failed-precondition', 'POLICY_UNAVAILABLE');
 await assert.rejects(handleMandatoTeam(f.a, input, store), unavailable);
 await assert.rejects(listMembers(f.a, {}, randomBytes(16)), unavailable);
 for (const patch of [{ tenantId: f.id }, { active: 'false' }, { pageSize: 0 }, { pageSize: 51 }])
  await assert.rejects(listMembers(f.a, patch), deniedWith('invalid-argument', 'INVALID_REQUEST'));
 const { nextCursor } = await listMembers(f.a, { pageSize: 1 });
 const actor = db.doc(`users/${f.a}`);
 await actor.update({ profileIds: ['recepcao'] });
 await assert.rejects(listMembers(f.a, { cursor: nextCursor }), deniedWith('permission-denied', 'ACTION_FORBIDDEN'));
 await actor.update({ profileIds: ['gestor_gabinete'] });
 await db.doc(`users/${f.b}`).update({ revision: -1 });
 await assert.rejects(listMembers(f.a), unavailable);
});

test('equipe: estado do membro e recibo são atômicos e repetíveis, inclusive após inativação', async () => {
 const f = await setup();
 const member = db.doc(`users/${f.b}`);
 await member.update({ platformRole: 'tenant_admin' });
 const op = '00000000-0000-4000-8000-000000000010';
 const input = { version: 1, action: 'setMemberActive', uid: f.b, active: false, expectedRevision: 0, operationId: op };
 const results = await Promise.all([
  handleMandatoTeam(f.a, input, store, true),
  handleMandatoTeam(f.a, input, store, true),
 ]);
 assert.deepEqual(results[0], results[1]);
 assert.deepEqual(await inspectMandatoTeamOperation(f.a, { version: 1, action: 'inspectOperation', operationId: op }, store), results[0]);
 assert.equal((await member.get()).get('active'), false);
 assert.equal((await member.get()).get('revision'), 1);
 assert.equal((await db.doc(f.root).get()).get('managerCount'), 1);
 assert.equal((await db.collection(`${f.root}/audit`).get()).size, 1);
 await assert.rejects(handleMandatoTeam(f.a, { ...input, active: true }, store, true), deniedWith('aborted', 'IDEMPOTENCY_CONFLICT'));
 const next = '00000000-0000-4000-8000-000000000011';
 await handleMandatoTeam(f.a, { ...input, active: true, expectedRevision: 1, operationId: next }, store, true);
 assert.equal((await member.get()).get('active'), true);
 assert.equal((await db.doc(f.root).get()).get('managerCount'), 2);
});

test('equipe: concorrência na inativação preserva gestor e nega alvos protegidos', async () => {
 const f = await setup();
 const input = { version: 1, action: 'setMemberActive', uid: f.b, active: false, expectedRevision: 0,
  operationId: '00000000-0000-4000-8000-000000000012' };
 await assert.rejects(handleMandatoTeam(f.a, input, store, true), deniedWith('permission-denied', 'ACTION_FORBIDDEN'));
 await assert.rejects(handleMandatoTeam(f.a, { ...input, uid: f.a }, store, true), deniedWith('permission-denied', 'SELF_ESCALATION'));
 const a = db.doc(`users/${f.a}`);
 const b = db.doc(`users/${f.b}`);
 const batch = db.batch();
 batch.update(a, { platformRole: 'tenant_admin' });
 batch.update(b, { platformRole: 'tenant_admin' });
 await batch.commit();
 const results = await Promise.allSettled([
  handleMandatoTeam(f.a, input, store, true),
  handleMandatoTeam(f.b, { ...input, uid: f.a, operationId: '00000000-0000-4000-8000-000000000013' }, store, true),
 ]);
 assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
 assert.equal((await db.doc(f.root).get()).get('managerCount'), 1);
 assert.equal((await db.getAll(a, b)).filter(profile => profile.get('active')).length, 1);
});

test('equipe: reativação exige os grants que seriam restaurados e a revisão atual', async () => {
 const f = await setup();
 const b = db.doc(`users/${f.b}`);
 await b.update({ active: false, platformRole: 'tenant_admin', profileIds: ['assessor_orcamento'], revision: 3 });
 await db.doc(f.root).update({ managerCount: 1 });
 const input = { version: 1, action: 'setMemberActive', uid: f.b, active: true, expectedRevision: 3,
  operationId: '00000000-0000-4000-8000-000000000014' };
 await assert.rejects(handleMandatoTeam(f.a, input, store, true), deniedWith('permission-denied', 'ACTION_FORBIDDEN'));
 await db.doc(`users/${f.a}`).update({ profileIds: ['gestor_gabinete', 'assessor_orcamento'] });
 await assert.rejects(handleMandatoTeam(f.a, { ...input, expectedRevision: 2 }, store, true), deniedWith('aborted', 'REVISION_CONFLICT'));
 await handleMandatoTeam(f.a, input, store, true);
 assert.equal((await b.get()).get('active'), true);
 assert.equal((await b.get()).get('revision'), 4);
});
