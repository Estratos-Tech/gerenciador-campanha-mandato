import {getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore,Timestamp} from 'firebase-admin/firestore';
import {defineSecret} from 'firebase-functions/params';
import {HttpsError,onCall} from 'firebase-functions/v2/https';
import {integrationCredentialParam,integrationSecretBindings,integrationSecretValue} from './integration-credentials';
import {canManageMandateAlerts} from './mandate-alert-model';
import {sendAlertTestWhatsApp} from './whatsapp-assistant';

if(!getApps().length)initializeApp();
const db=getFirestore(),emailKey=integrationCredentialParam('MANDATE_ALERT_RESEND_API_KEY'),protectionKey=defineSecret('BB_BANK_CONFIG_KEY');
const kinds=['amendments','programs','official','news'] as const;
type Kind=typeof kinds[number];
const labels:Record<Kind,string>={amendments:'Emendas',programs:'Programas',official:'Comunicação oficial',news:'Notícias'};
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const text=(error:unknown)=>error instanceof Error?error.message.slice(0,180):'Falha no envio.';
const escape=(value:string)=>value.replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]!));
const root=(tenantId:string,uid:string)=>db.collection('alertDeliveryTenants').doc(tenantId).collection('testUsers').doc(uid).collection('events');

export function alertTestAvailable(env:NodeJS.ProcessEnv=process.env){return env.FUNCTIONS_EMULATOR==='true';}
export function alertTestInput(data:any){
 const kind=data?.kind as Kind,from=String(data?.from||'').trim(),to=String(data?.to||'').trim(),id=String(data?.id||''),contactId=String(data?.contactId||'');
 if(!kinds.includes(kind)||!emailPattern.test(from)||from.length>254||!emailPattern.test(to)||to.length>254||
  !/^[0-9a-f-]{36}$/i.test(id)||contactId&&!/^[a-f0-9]{64}$/.test(contactId))
  throw new HttpsError('invalid-argument','Confira a origem, os e-mails, o WhatsApp e o identificador do teste.');
 return {kind,from,to,id,contactId};
}
const uncertainDelivery=(error:unknown)=>error instanceof Error&&['AbortError','TimeoutError','TypeError','SyntaxError'].includes(error.name);

async function sendEmail(from:string,to:string,kind:Kind,id:string){
 const key=await integrationSecretValue(emailKey);
 const title=`Alerta de teste · ${labels[kind]}`;
 const response=await fetch('https://api.resend.com/emails',{
  method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','Idempotency-Key':`alert-test-${id}`},
  body:JSON.stringify({from,to:[to],subject:title,html:`<main style="font:16px/1.5 system-ui;color:#17304a;max-width:640px;margin:auto"><h1 style="color:#195f9e">${escape(title)}</h1><p>Esta é uma mensagem de teste do painel de alertas. Não representa uma publicação ou movimentação real.</p></main>`}),
  signal:AbortSignal.timeout(20_000),
 });
 if(!response.ok)throw new Error(`Resend HTTP ${response.status}. Confira se o domínio do remetente está verificado.`);
 const result=await response.json() as {id?:string};
 if(!result.id)throw Error('Resend não confirmou a aceitação.');
 return result.id;
}

export const manageAlertDeliveryTest=onCall({region:'southamerica-east1',cors:true,invoker:'private',memory:'512MiB',timeoutSeconds:120,
 secrets:integrationSecretBindings([emailKey,protectionKey])},async request=>{
 if(!alertTestAvailable())throw new HttpsError('permission-denied','Testes de entrega disponíveis somente no emulador local.');
 if(!request.auth)throw new HttpsError('unauthenticated','Entre no sistema.');
 const uid=request.auth.uid,tenantId=String(request.data?.tenantId||'');
 if(!/^[\w-]{1,100}$/.test(tenantId))throw new HttpsError('invalid-argument','Cliente inválido.');
 const [profileSnapshot,tenantSnapshot,authUser]=await Promise.all([
  db.collection('users').doc(uid).get(),db.collection('tenants').doc(tenantId).get(),getAuth().getUser(uid).catch(()=>null),
 ]);
 const profile=profileSnapshot.data(),tenant=tenantSnapshot.data();
 if(!canManageMandateAlerts(profile,tenantId)||profile?.tenantId!==tenantId||tenant?.status!=='active'||tenant.systemMode!=='mandate'||
  !authUser||authUser.disabled)
  throw new HttpsError('permission-denied','Apenas o administrador ativo do próprio tenant pode testar os envios.');
 const action=String(request.data?.action||'state');
 if(action==='state'){
  const [events,contacts]=await Promise.all([root(tenantId,uid).orderBy('createdAt','desc').limit(40).get(),
   db.collection('whatsappAssistantContacts').where('userId','==',uid).get()]);
  const configuredFrom=String(process.env.MANDATE_ALERT_EMAIL_FROM||'');
  return {defaultFrom:configuredFrom.match(/<([^>]+)>/)?.[1]||configuredFrom,defaultTo:String(authUser.email||''),
   contacts:contacts.docs.filter(doc=>doc.data().tenantId===tenantId&&doc.data().enabled===true&&doc.data().consent===true)
    .map(doc=>({id:doc.id,name:String(doc.data().name||'Contato'),lastDigits:String(doc.data().phone||'').slice(-4)})),
   events:events.docs.map(doc=>({id:doc.id,...doc.data(),createdAt:doc.data().createdAt?.toDate?.().toISOString()||'',
    readAt:doc.data().readAt?.toDate?.().toISOString()||null}))};
 }
 if(action==='read'){
  const id=String(request.data?.id||'');
  if(!/^[0-9a-f-]{36}$/i.test(id))throw new HttpsError('invalid-argument','Teste inválido.');
  const ref=root(tenantId,uid).doc(id);
  if(!(await ref.get()).exists)throw new HttpsError('not-found','Teste não encontrado.');
  await ref.update({readAt:Timestamp.now()});
  return {read:true};
 }
 if(action==='readAll'){
  let updated=0;
  for(;;){
   const unread=await root(tenantId,uid).where('readAt','==',null).limit(200).get();
   if(unread.empty)break;
   const batch=db.batch();for(const doc of unread.docs)batch.update(doc.ref,{readAt:Timestamp.now()});
   await batch.commit();updated+=unread.size;
  }
  return {updated};
 }
 if(action!=='send')throw new HttpsError('invalid-argument','Ação inválida.');
 const input=alertTestInput(request.data);
 const collection=root(tenantId,uid);
 const ref=collection.doc(input.id);
 if((await ref.get()).exists)return {id:ref.id,duplicate:true};
 const recent=await collection.orderBy('createdAt','desc').limit(20).get();
 if(recent.docs.filter(doc=>doc.data().createdAt?.toMillis?.()>Date.now()-60*60_000).length>=16)
  throw new HttpsError('resource-exhausted','Limite de 16 alertas de teste por hora para esta conta.');
 try{await ref.create({tenantId,userId:uid,kind:input.kind,title:`Alerta de teste · ${labels[input.kind]}`,from:input.from,to:input.to,
  createdAt:Timestamp.now(),readAt:null,email:{status:'sending'},whatsapp:{status:input.contactId?'sending':'skipped',message:input.contactId?'':'Selecione um contato para testar o WhatsApp.'}});}
 catch(error:any){if(error.code===6||error.code==='already-exists')return {id:ref.id,duplicate:true};throw error;}
 const results=await Promise.allSettled([
  sendEmail(input.from,input.to,input.kind,input.id),
  input.contactId?sendAlertTestWhatsApp(tenantId,uid,input.contactId,input.kind,String(tenant.clientName||tenant.name||'Cliente')):Promise.resolve(null),
 ]);
 const email=results[0].status==='fulfilled'?{status:'accepted',providerId:results[0].value}:{status:uncertainDelivery(results[0].reason)?'unknown':'failed',message:text(results[0].reason)};
 const whatsapp=!input.contactId?{status:'skipped',message:'Selecione um contato para testar o WhatsApp.'}:
  results[1].status==='fulfilled'?{status:'accepted',providerId:String(results[1].value)}:
  {status:uncertainDelivery(results[1].reason)?'unknown':'failed',message:text(results[1].reason)};
 await ref.update({email,whatsapp,finishedAt:Timestamp.now()});
 return {id:ref.id,kind:input.kind,title:`Alerta de teste · ${labels[input.kind]}`,email,whatsapp,readAt:null,createdAt:new Date().toISOString()};
});
