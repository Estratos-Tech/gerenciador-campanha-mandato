process.env.BB_BANK_CONFIG_KEY=Buffer.alloc(32,3).toString('base64');
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const {manageMandateAlerts,queueMandateAlertDeliveries,sendMandateAlertEmails}=require('../lib/mandate-alerts');
const {monitorIdentity}=require('../lib/mandate-alert-model');
const {alertDeliveryRef,deliveryIntent,emailPreference,emailPreferenceRef,whatsappPreference}=require('../lib/alert-delivery');
const db=getFirestore(),tenant='delivery-'+Date.now(),uid=tenant+'-user';
after(()=>db.terminate());

test('preferências de e-mail usam registro comum, preservam inscrição legada e não reabrem eventos antigos',async()=>{
 await db.collection('tenants').doc(tenant).set({status:'active',systemMode:'mandate',parliamentarian:{name:'Deputado de Teste',source:'camara',id:'123'}});
 await db.collection('users').doc(uid).set({tenantId:tenant,role:'admin',active:true,email:'teste@example.test'});
 const oldAt=Timestamp.fromMillis(Date.now()-60_000);
 await db.collection('mandateAlertTenants').doc(tenant).collection('preferences').doc(uid).set({tenantId:tenant,emailOfficial:true,emailOfficialAt:oldAt,emailNews:false});
 const call=data=>manageMandateAlerts.run({auth:{uid,token:{email:'teste@example.test'}},data:{tenantId:tenant,...data}});
 const initial=await call({action:'state'});
 assert.deepEqual(initial.preferences,{emailOfficial:true,emailNews:false});
 const saved=await call({action:'savePreferences',emailOfficial:true,emailNews:true});
 assert.deepEqual(saved.preferences,{emailOfficial:true,emailNews:true});
 const common=(await emailPreferenceRef(db,tenant,uid).get()).data();
 assert.equal(common.emailOfficialAt.toMillis(),oldAt.toMillis(),'inscrição existente mantém seu início');
 assert.ok(common.emailNewsAt.toMillis()>oldAt.toMillis(),'nova opção começa agora');
 assert.deepEqual(emailPreference(common,undefined,'official'),{enabled:true,enabledAt:common.emailOfficialAt});
 const other='another-'+uid;
 assert.equal((await emailPreferenceRef(db,tenant,other).get()).exists,false,'preferências ficam por usuário');
});

test('IDs de entrega são estáveis e preferências WhatsApp antigas não geram consentimento novo',async()=>{
 assert.equal(alertDeliveryRef(db,tenant,'mandate','event').id,alertDeliveryRef(db,tenant,'mandate','event').id);
 assert.notEqual(alertDeliveryRef(db,tenant,'mandate','event').id,alertDeliveryRef(db,tenant,'amendment_payment','event').id);
 const intent=deliveryIntent(tenant,'amendment_payment','event',{scope:'author-scope'});
 assert.equal(intent.status,'queued');
 assert.equal(intent.scope,'author-scope');
 assert.deepEqual(whatsappPreference(undefined,{paymentAlerts:true,enabledAt:1234},'amendment_payment'),{enabled:true,enabledAt:1234});
 assert.deepEqual(whatsappPreference({paymentAlerts:false,paymentAlertsAt:null},{paymentAlerts:true,enabledAt:1234},'amendment_payment'),{enabled:false,enabledAt:1234});
 assert.deepEqual(whatsappPreference({paymentAlerts:true,paymentAlertsAt:1234},{paymentAlerts:true,enabledAt:5678},'amendment_payment'),{enabled:true,enabledAt:5678},'reativar o contato não entrega pagamentos do intervalo inativo');
 assert.deepEqual(whatsappPreference({communicationAlerts:true,communicationAlertsAt:1234},{communicationAlerts:true,enabledAt:5678},'official'),{enabled:true,enabledAt:5678},'a mesma proteção vale para comunicação');
});

test('outbox compartilhada cria e-mail uma vez e respeita a data de adesão',async()=>{
 const identity=monitorIdentity({name:'Deputado de Teste',source:'camara',id:'123'}),first='a'.repeat(64),old='b'.repeat(64);
 const recent=Timestamp.now(),beforeSubscription=Timestamp.fromMillis(Date.now()-120_000);
 const root=db.collection('mandateAlertTenants').doc(tenant);
 await root.collection('events').doc(first).set({tenantId:tenant,identityKey:identity.key,category:'official',source:'camara',title:'Evento novo',url:'https://example.test/novo',publishedAt:'2026-11-28',observedAt:recent,read:false});
 await root.collection('events').doc(old).set({tenantId:tenant,identityKey:identity.key,category:'news',source:'news',title:'Evento anterior',url:'https://example.test/antigo',publishedAt:'2026-11-28',observedAt:beforeSubscription,read:false});
 await alertDeliveryRef(db,tenant,'mandate',first).create(deliveryIntent(tenant,'mandate',first,{identityKey:identity.key}));
 await alertDeliveryRef(db,tenant,'mandate',old).create(deliveryIntent(tenant,'mandate',old,{identityKey:identity.key}));
 await queueMandateAlertDeliveries.run({});
 await queueMandateAlertDeliveries.run({});
 const jobs=await db.collection('mandateAlertEmailJobs').where('tenantId','==',tenant).get();
 assert.equal(jobs.size,1);
 assert.equal(jobs.docs[0].data().eventId,first);
 assert.equal((await alertDeliveryRef(db,tenant,'mandate',first).get()).data().status,'complete');
 assert.equal((await alertDeliveryRef(db,tenant,'mandate',old).get()).data().status,'complete');
});

test('envio automático usa o SMTP da Hostinger e registra o aceite sem repetir',async()=>{
 const {getAuth}=require('firebase-admin/auth');
 const nodemailer=require('nodemailer');
 const auth=getAuth(),originalGetUser=auth.getUser,originalTransport=nodemailer.createTransport;
 const previousFrom=process.env.MANDATE_ALERT_EMAIL_FROM,previousPassword=process.env.MANDATE_ALERT_SMTP_PASSWORD;
 process.env.MANDATE_ALERT_EMAIL_FROM='Alertas <alertas@example.test>';
 process.env.MANDATE_ALERT_SMTP_PASSWORD='test-app-password';
 auth.getUser=async()=>({uid,email:'teste@example.test',disabled:false});
 let sends=0;
 nodemailer.createTransport=options=>{
  assert.equal(options.host,'smtp.hostinger.com');
  assert.equal(options.port,465);
  assert.equal(options.secure,true);
  assert.deepEqual(options.auth,{user:'alertas@example.test',pass:'test-app-password'});
  return {sendMail:async mail=>{
   assert.equal(mail.from,'Alertas <alertas@example.test>');
   assert.equal(mail.to,'teste@example.test');
   assert.match(mail.subject,/Comunicação oficial/);
   sends++;
   return {accepted:['teste@example.test'],messageId:'hostinger-message-id'};
  },close(){}};
 };
 try{
  await sendMandateAlertEmails.run({});
  await sendMandateAlertEmails.run({});
  const jobs=await db.collection('mandateAlertEmailJobs').where('tenantId','==',tenant).get();
  assert.equal(jobs.size,1);
  assert.equal(jobs.docs[0].data().status,'accepted');
  assert.equal(jobs.docs[0].data().providerId,'hostinger-message-id');
  const history=await db.collection('platformEmailDeliveries').where('tenantId','==',tenant).get();
  assert.equal(history.size,1);assert.equal(history.docs[0].get('status'),'accepted');assert.equal(history.docs[0].get('type'),'official_alert');assert.ok(!JSON.stringify(history.docs[0].data()).includes('teste@example.test'));
  assert.equal(sends,1);
 }finally{
  auth.getUser=originalGetUser;
  nodemailer.createTransport=originalTransport;
  if(previousFrom===undefined)delete process.env.MANDATE_ALERT_EMAIL_FROM;else process.env.MANDATE_ALERT_EMAIL_FROM=previousFrom;
  if(previousPassword===undefined)delete process.env.MANDATE_ALERT_SMTP_PASSWORD;else process.env.MANDATE_ALERT_SMTP_PASSWORD=previousPassword;
 }
});
