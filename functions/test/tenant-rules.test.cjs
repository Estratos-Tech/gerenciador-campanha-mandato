const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const emulatorPort=Number(/^127\.0\.0\.1:(\d+)$/.exec(process.env.FIRESTORE_EMULATOR_HOST||'')?.[1]);
if (!emulatorPort) throw Error('Somente emulador local.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const {initializeApp: adminApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
adminApp({projectId:'demo-campanha-bb'});
const db = getFirestore();
const {initializeApp, deleteApp} = require('../../node_modules/firebase/app');
const {getFirestore: clientDb, connectFirestoreEmulator, doc, setDoc, getDoc, deleteDoc} = require('../../node_modules/firebase/firestore');
const prefix = `isolation-${Date.now()}`;
const tenantA = `${prefix}-a`, tenantB = `${prefix}-b`, uid = `${prefix}-admin`;
const app = initializeApp({projectId:'demo-campanha-bb'},prefix), client = clientDb(app);
connectFirestoreEmulator(client,'127.0.0.1',emulatorPort,{mockUserToken:{sub:uid,email:'rules@example.test'}});
const financial = ['campaignExpenses','fuelEntries','campaignVehicles','financeSettings','financeContractors','financeDuplicateReviews'];
const writable = [...financial,'sources','groups','events','engagements'];
before(async()=>{
  await db.collection('tenants').doc(tenantA).set({status:'active'});
  await db.collection('tenants').doc(tenantB).set({status:'active'});
  await db.collection('users').doc(uid).set({tenantId:tenantA,role:'admin',active:true,platformRole:'client',accessScope:'full'});
});
after(async()=>{await deleteApp(app);await db.terminate();});
test('CRUD próprio permitido; leitura, apropriação e exclusão de outro cliente bloqueadas', async()=>{
  for(const name of writable) {
    const own = doc(client,name,`${prefix}-own`), other=doc(client,name,`${prefix}-other`);
    await db.collection(name).doc(other.id).set({tenantId:tenantB,value:1});
    await setDoc(own,{tenantId:tenantA,value:1});
    assert.equal((await getDoc(own)).data().value,1,name);
    await setDoc(own,{tenantId:tenantA,value:2});
    assert.equal((await getDoc(own)).data().value,2,name);
    await assert.rejects(getDoc(other),{code:'permission-denied'},name);
    await assert.rejects(setDoc(other,{tenantId:tenantA,value:3}),{code:'permission-denied'},name);
    await assert.rejects(setDoc(own,{tenantId:tenantB,value:4}),{code:'permission-denied'},name);
    await assert.rejects(deleteDoc(other),{code:'permission-denied'},name);
    await deleteDoc(own);
    assert.equal((await db.collection(name).doc(other.id).get()).data().tenantId,tenantB,name);
  }
});
test('escopo território/agenda não lê nem grava financeiro diretamente', async()=>{
  await db.collection('users').doc(uid).update({accessScope:'territory_agenda'});
  for(const name of financial){
    const target=doc(client,name,`${prefix}-restricted`);
    await db.collection(name).doc(target.id).set({tenantId:tenantA});
    await assert.rejects(getDoc(target),{code:'permission-denied'});
    await assert.rejects(setDoc(target,{tenantId:tenantA}),{code:'permission-denied'});
    await assert.rejects(deleteDoc(target),{code:'permission-denied'});
  }
  await db.collection('users').doc(uid).update({accessScope:'full'});
});
test('cache de notícias é backend-only inclusive para admin de plataforma e outro tenant', async()=>{
  for(const platformRole of ['client','platform_admin']) {
    await db.collection('users').doc(uid).update({platformRole});
    for(const tenant of [tenantA,tenantB]) {
      const path = `mandateWebNewsCache/${tenant}/queries/query-hash`;
      await db.doc(path).set({tenantId:tenant,result:{rows:[]}});
      const target = doc(client,path);
      await assert.rejects(getDoc(target),{code:'permission-denied'});
      await assert.rejects(setDoc(target,{tenantId:tenant}),{code:'permission-denied'});
      await assert.rejects(deleteDoc(target),{code:'permission-denied'});
    }
  }
  await db.collection('users').doc(uid).update({platformRole:'client'});
});
test('cliente pausado e usuário desativado não alteram dados financeiros',async()=>{
  const target=doc(client,'campaignExpenses',`${prefix}-blocked`);
  await db.collection('users').doc(uid).update({active:false});
  await assert.rejects(setDoc(target,{tenantId:tenantA}),{code:'permission-denied'});
  await db.collection('users').doc(uid).update({active:true});
  await db.collection('tenants').doc(tenantA).update({status:'paused'});
  await assert.rejects(setDoc(target,{tenantId:tenantA}),{code:'permission-denied'});
});

test('credenciais de integrações são backend-only inclusive para administradores de plataforma', async()=>{
  await db.collection('tenants').doc(tenantA).update({status:'active'});
  const path='integrationCredentials/OPENAI_API_KEY';
  await db.doc(path).set({scope:'platform',enabled:false,version:'test-metadata-only'});
  try {
    for(const platformRole of ['client','platform_admin']) {
      await db.collection('users').doc(uid).update({platformRole,active:true,accessScope:'full'});
      const target=doc(client,path);
      await assert.rejects(getDoc(target),{code:'permission-denied'});
      await assert.rejects(setDoc(target,{scope:'platform'}),{code:'permission-denied'});
      await assert.rejects(deleteDoc(target),{code:'permission-denied'});
    }
  } finally {
    await db.doc(path).delete();
    await db.collection('users').doc(uid).update({platformRole:'client'});
  }
});
