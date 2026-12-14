const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180')throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
process.env.BB_BANK_CONFIG_KEY=randomBytes(32).toString('base64');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const {confirmedIndividualQuota}=require('../lib/amendments');
const {amendmentScopeHash}=require('../lib/amendment-cache');
const db=getFirestore();
after(()=>db.terminate());

test('cota RP6 exige retrato completo e dotação SIOP confirmada',async()=>{
 const tenant=`quota-${Date.now()}`,year=2026,authorCode='9999',code='202699990001';
 const scope=db.collection('amendmentMonitors').doc(tenant).collection('scopes').doc(amendmentScopeHash(year,authorCode));
 await scope.set({year,authorCode,schemaVersion:2,generatedAt:Timestamp.now(),sourceStatuses:{siop:'ok',parcerias:'error',fnas:'partial'}});
 await scope.collection('sources').doc('siop').set({status:'ok'});
 await scope.collection('amendments').doc(code).set({active:true,row:{amendment:code,essential:{rp:'RP6'},rows:[{id:'siop-1',source:'siop',amendment:code,year,budgetAmount:100,budgetProgrammingCode:'p',budgetClassificationCode:'c'}]}});
 await assert.rejects(confirmedIndividualQuota(tenant,year,authorCode),/retrato completo/);
 await scope.update({sourceStatuses:{siop:'ok',parcerias:'ok',fnas:'ok'}});
 const quota=await confirmedIndividualQuota(tenant,year,authorCode);
 assert.equal(quota.amount,100);
 await scope.collection('sources').doc('siop').update({status:'error'});
 await assert.rejects(confirmedIndividualQuota(tenant,year,authorCode),/cobertura parcial \(0\/1 emendas confirmadas\)/);
});
