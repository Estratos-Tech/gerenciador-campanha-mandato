const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Somente emulador Firestore local.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
process.env.FUNCTIONS_EMULATOR='true';
process.env.MANDATE_ALERT_RESEND_API_KEY='test-key';
const {initializeApp}=require('firebase-admin/app');
initializeApp({projectId:'demo-campanha-bb'});
const {getFirestore}=require('firebase-admin/firestore');
const {getAuth}=require('firebase-admin/auth');
const auth=getAuth(),originalGetUser=auth.getUser;
const db=getFirestore(),tenant='alert-test-'+Date.now(),uid=tenant+'-admin';
let authDisabled=false;
auth.getUser=async userId=>({uid:userId,email:'auth-admin@example.test',disabled:authDisabled});
const {manageAlertDeliveryTest,alertTestAvailable}=require('../lib/alert-delivery-test');
after(async()=>{auth.getUser=originalGetUser;await db.terminate();});
const call=(data,requestedTenant=tenant)=>manageAlertDeliveryTest.run({auth:{uid,token:{email:'admin@example.test'}},data:{tenantId:requestedTenant,...data}});

test('painel de teste exige emulador, login ativo e o próprio tenant',async()=>{
 assert.equal(alertTestAvailable({FUNCTIONS_EMULATOR:'true'}),true);
 assert.equal(alertTestAvailable({FUNCTIONS_EMULATOR:'false'}),false);
 await db.collection('tenants').doc(tenant).set({status:'active',systemMode:'mandate'});
 await db.collection('users').doc(uid).set({active:true,role:'admin',tenantId:tenant,email:'admin@example.test'});
 await assert.rejects(call({action:'state'},'other-tenant'),{code:'permission-denied'});
 await assert.rejects(call({action:'state'},'bad/path'),{code:'invalid-argument'});
 const state=await call({action:'state'});
 assert.equal(state.defaultTo,'auth-admin@example.test');
 assert.deepEqual(state.events,[]);
 authDisabled=true;
 try{await assert.rejects(call({action:'state'}),{code:'permission-denied'});}
 finally{authDisabled=false;}
 process.env.FUNCTIONS_EMULATOR='false';
 try{await assert.rejects(call({action:'state'}),{code:'permission-denied'});}
 finally{process.env.FUNCTIONS_EMULATOR='true';}
});

test('cria notificação de teste, aceita e-mail, evita reenvio e permite leitura individual',async()=>{
 const originalFetch=global.fetch;
 let emails=0;
 global.fetch=async(url,options)=>{
  assert.equal(String(url),'https://api.resend.com/emails');
  const body=JSON.parse(options.body);
  assert.equal(body.from,'alertas@example.test');
  assert.deepEqual(body.to,['admin@example.test']);
  emails++;
  return Response.json({id:'email-test-id'});
 };
 const id=randomUUID(),input={action:'send',id,kind:'official',from:'alertas@example.test',to:'admin@example.test',contactId:''};
 try{
  for(const kind of ['amendments','programs','official','news']){
   const first=await call({...input,kind,id:kind==='official'?id:randomUUID()});
   assert.equal(first.email.status,'accepted');
   assert.equal(first.whatsapp.status,'skipped');
  }
  const second=await call(input);
  assert.equal(second.duplicate,true);
  assert.equal(emails,4);
  const before=await call({action:'state'});
  assert.equal(before.events.length,4);
  assert.deepEqual(new Set(before.events.map(item=>item.kind)),new Set(['amendments','programs','official','news']));
  assert.equal(before.events.find(item=>item.id===id).readAt,null);
  await call({action:'read',id});
  const afterRead=await call({action:'state'});
  assert.ok(afterRead.events.find(item=>item.id===id).readAt);
  assert.equal((await call({action:'readAll'})).updated,3);
  await assert.rejects(call({...input,id:randomUUID(),from:'invalid'}),{code:'invalid-argument'});
 }finally{global.fetch=originalFetch;}
});
