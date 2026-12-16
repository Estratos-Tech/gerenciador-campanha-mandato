process.env.BB_BANK_CONFIG_KEY=Buffer.alloc(32,3).toString('base64');
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Somente emulador Firestore local.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
process.env.FUNCTIONS_EMULATOR='true';
process.env.MANDATE_ALERT_SMTP_PASSWORD='test-app-password';
process.env.MANDATE_ALERT_EMAIL_FROM='alertas@example.test';
const {initializeApp}=require('firebase-admin/app');
initializeApp({projectId:'demo-campanha-bb'});
const {getFirestore}=require('firebase-admin/firestore');
const {getAuth}=require('firebase-admin/auth');
const auth=getAuth(),originalGetUser=auth.getUser;
const db=getFirestore(),tenant='alert-test-'+Date.now(),uid=tenant+'-admin';
let authDisabled=false;
auth.getUser=async userId=>({uid:userId,email:'auth-admin@example.test',disabled:authDisabled});
const {manageAlertDeliveryTest,alertTestAvailable,alertTestInput,alertTestScenarios}=require('../lib/alert-delivery-test');
after(async()=>{auth.getUser=originalGetUser;await db.terminate();});
const call=(data,requestedTenant=tenant)=>manageAlertDeliveryTest.run({auth:{uid,token:{email:'admin@example.test'}},data:{tenantId:requestedTenant,...data}});

test('cenários cobrem motivos de emendas e validam canais por disparo',()=>{
 const ids=new Set(alertTestScenarios.map(item=>item.id));
 for(const id of ['new_record','committed','settled','paid','payment_document','status','date','beneficiary','other_update','program_open','program_deadline','official','news'])assert.ok(ids.has(id));
 for(const scenario of alertTestScenarios.filter(item=>item.kind==='amendments')){
  const sample=alertTestInput({id:randomUUID(),kind:'amendments',scenarioId:scenario.id,emailEnabled:false,panelEnabled:true});
  assert.match(sample.amendmentCode,/^\d{12}$/);
  assert.ok(sample.previousValue||sample.currentValue,scenario.id);
 }
 const base={id:randomUUID(),kind:'amendments',scenarioId:'committed',amendmentCode:'202699990001',previousValue:'R$ 100',currentValue:'R$ 150',from:'',to:'',contactId:'a'.repeat(64),emailEnabled:false,whatsappEnabled:true};
 assert.equal(alertTestInput(base).scenario.label,'Valor empenhado alterado');
 assert.equal(alertTestInput(base).amendmentCode,'202699990001');
 assert.equal(alertTestInput({...base,amendmentCode:'202600000000',currentValue:'valor alterado'}).currentValue,'R$ 150.000,00');
 assert.throws(()=>alertTestInput({...base,scenarioId:undefined}),{code:'invalid-argument'});
 assert.throws(()=>alertTestInput({...base,whatsappEnabled:false,panelEnabled:false}),{code:'invalid-argument'});
 assert.equal(alertTestInput({...base,contactId:'',whatsappEnabled:false,panelEnabled:true}).panel,true);
 assert.throws(()=>alertTestInput({...base,scenarioId:'news'}),{code:'invalid-argument'});
 assert.throws(()=>alertTestInput({...base,contactId:''}),{code:'invalid-argument'});
});

test('painel de teste exige emulador, login ativo e o próprio tenant',async()=>{
 assert.equal(alertTestAvailable({FUNCTIONS_EMULATOR:'true'}),true);
 assert.equal(alertTestAvailable({FUNCTIONS_EMULATOR:'false'}),false);
 await db.collection('tenants').doc(tenant).set({status:'active',systemMode:'mandate'});
 await db.collection('users').doc(uid).set({active:true,role:'admin',tenantId:tenant,email:'admin@example.test'});
 await assert.rejects(call({action:'state'},'other-tenant'),{code:'permission-denied'});
 await assert.rejects(call({action:'state'},'bad/path'),{code:'invalid-argument'});
 const state=await call({action:'state'});
 assert.equal(state.defaultTo,'auth-admin@example.test');
 assert.deepEqual(state.scenarios.find(item=>item.id==='committed'),{id:'committed',kind:'amendments',label:'Valor empenhado alterado',amendmentCode:'202699990001',previousValue:'R$ 100.000,00',currentValue:'R$ 150.000,00'});
 assert.deepEqual(state.events,[]);
 authDisabled=true;
 try{await assert.rejects(call({action:'state'}),{code:'permission-denied'});}
 finally{authDisabled=false;}
 process.env.FUNCTIONS_EMULATOR='false';
 try{await assert.rejects(call({action:'state'}),{code:'permission-denied'});}
 finally{process.env.FUNCTIONS_EMULATOR='true';}
});

test('cria notificação de teste, aceita e-mail, evita reenvio e permite leitura individual',async()=>{
 const nodemailer=require('nodemailer'),originalTransport=nodemailer.createTransport;
 let emails=0;
 nodemailer.createTransport=options=>{
  assert.equal(options.host,'smtp.hostinger.com');
  assert.equal(options.port,465);
  assert.equal(options.secure,true);
  assert.deepEqual(options.auth,{user:'alertas@example.test',pass:'test-app-password'});
  return {sendMail:async body=>{assert.equal(body.from,'alertas@example.test');assert.equal(body.to,'admin@example.test');
   assert.ok(body.html.includes('MANDATO PRIME'));
   assert.ok(body.html.includes('Mensagem de teste'));
   if(body.subject.includes('Novo registro da emenda')){
    assert.ok(body.html.includes('Emenda 202699990001'));
    assert.ok(body.html.includes('Registro publicado'));
   }
   emails++;return {accepted:['admin@example.test'],messageId:'email-test-id'};},close(){}};
 };
 const id=randomUUID(),input={action:'send',id,kind:'official',from:'alertas@example.test',to:'admin@example.test',contactId:''};
 try{
  for(const kind of ['amendments','programs','official','news']){
   const first=await call({...input,kind,id:kind==='official'?id:randomUUID(),...(kind==='amendments'?{scenarioId:'new_record',amendmentCode:'202699990001'}:{})});
   assert.equal(first.email.status,'accepted');
   assert.equal(first.whatsapp.status,'skipped');
  }
  const second=await call(input);
  assert.equal(second.duplicate,true);
  assert.equal(emails,4);
  const history=await db.collection('platformEmailDeliveries').where('tenantId','==',tenant).get();
  assert.equal(history.size,4);assert.ok(history.docs.every(doc=>doc.get('status')==='accepted'&&doc.get('type')==='delivery_test'));
  const before=await call({action:'state'});
  assert.equal(before.events.length,4);
  assert.deepEqual(new Set(before.events.map(item=>item.kind)),new Set(['amendments','programs','official','news']));
  assert.equal(before.events.find(item=>item.kind==='amendments').amendmentCode,'202699990001');
  assert.equal(before.events.find(item=>item.id===id).readAt,null);
  await call({action:'read',id});
  const afterRead=await call({action:'state'});
  assert.ok(afterRead.events.find(item=>item.id===id).readAt);
  assert.equal((await call({action:'readAll',kind:'amendments'})).updated,1);
  assert.equal((await call({action:'state'})).events.filter(item=>!item.readAt).length,2);
  assert.equal((await call({action:'readAll'})).updated,2);
  await assert.rejects(call({...input,id:randomUUID(),from:'invalid'}),{code:'invalid-argument'});
  const skipped=await call({...input,id:randomUUID(),kind:'amendments',scenarioId:'paid',amendmentCode:'202699990001',panelEnabled:false,emailEnabled:false,whatsappEnabled:true,contactId:'a'.repeat(64),from:'',to:''});
  assert.equal(skipped.email.status,'skipped');
  assert.equal(skipped.whatsapp.status,'failed');
  assert.equal(emails,4);
  const panelOnly=await call({...input,id:randomUUID(),kind:'amendments',scenarioId:'committed',amendmentCode:'202699990001',previousValue:'R$ 100',currentValue:'R$ 150',emailEnabled:false,whatsappEnabled:false,from:'',to:''});
  assert.equal(panelOnly.email.status,'skipped');
  assert.equal(panelOnly.whatsapp.status,'skipped');
  assert.equal(panelOnly.readAt,null);
  assert.equal(panelOnly.amendmentCode,'202699990001');
  assert.match(panelOnly.detail,/Antes: R\$ 100\.000,00 → Depois: R\$ 150\.000,00/);
  const afterPanel=await call({action:'state'});
  assert.equal(afterPanel.events.find(item=>item.id===panelOnly.id).detail,panelOnly.detail);
  const externalOnly=await call({...input,id:randomUUID(),kind:'amendments',scenarioId:'status',amendmentCode:'202699990001',panelEnabled:false});
  assert.equal(externalOnly.email.status,'accepted');
  assert.ok(externalOnly.readAt);
  await assert.rejects(call({action:'read',id:externalOnly.id}),{code:'not-found'});
  assert.equal((await call({action:'readAll'})).updated,1);
 }finally{nodemailer.createTransport=originalTransport;}
});

test('credencial ausente falha antes do SMTP, sem indicar resposta incerta',async()=>{
 const nodemailer=require('nodemailer'),originalTransport=nodemailer.createTransport;
 const previousPassword=process.env.MANDATE_ALERT_SMTP_PASSWORD;
 delete process.env.MANDATE_ALERT_SMTP_PASSWORD;
 nodemailer.createTransport=()=>{throw Error('SMTP não deveria ser iniciado sem credencial');};
 try{
  const result=await call({action:'send',id:randomUUID(),kind:'official',from:'alertas@example.test',to:'admin@example.test',contactId:'',panelEnabled:false});
  assert.equal(result.email.status,'failed');
  assert.match(result.email.message,/credencial|senha SMTP/i);
 }finally{
  nodemailer.createTransport=originalTransport;
  if(previousPassword===undefined)delete process.env.MANDATE_ALERT_SMTP_PASSWORD;
  else process.env.MANDATE_ALERT_SMTP_PASSWORD=previousPassword;
 }
});
