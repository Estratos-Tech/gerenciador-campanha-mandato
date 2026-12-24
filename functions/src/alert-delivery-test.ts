import {emailDeliveryId,emailHistoryRef,emailHistoryRecord,updateEmailHistory,emailFailure} from './platform-email-history';
import {getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore,Timestamp} from 'firebase-admin/firestore';
import {defineSecret} from 'firebase-functions/params';
import {HttpsError,onCall} from 'firebase-functions/v2/https';
import {configurationEncryptionKey,integrationCredentialParam,integrationSecretBindings,integrationSecretValue} from './integration-credentials';
import {hostingerMailbox,hostingerSender,sendHostingerEmail} from './hostinger-email';
import {renderAlertEmail} from './alert-email-template';
import {canManageMandateAlerts} from './mandate-alert-model';
import {sendAlertTestWhatsApp} from './whatsapp-assistant';

if(!getApps().length)initializeApp();
const db=getFirestore(),emailPassword=integrationCredentialParam('MANDATE_ALERT_SMTP_PASSWORD'),protectionKey=defineSecret('BB_BANK_CONFIG_KEY');
const kinds=['amendments','programs','official','news'] as const;
type Kind=typeof kinds[number];
const labels:Record<Kind,string>={amendments:'Emendas',programs:'Programas',official:'Comunicação oficial',news:'Notícias'};
export const alertTestScenarios=[
 {id:'new_record',kind:'amendments',label:'Novo registro da emenda'},
 {id:'committed',kind:'amendments',label:'Valor empenhado alterado'},
 {id:'settled',kind:'amendments',label:'Valor liquidado alterado'},
 {id:'paid',kind:'amendments',label:'Valor pago alterado'},
 {id:'remainsPaid',kind:'amendments',label:'Restos a pagar pagos alterados'},
 {id:'budgetAmount',kind:'amendments',label:'Dotação alterada'},
 {id:'beneficiaryAmount',kind:'amendments',label:'Valor indicado alterado'},
 {id:'documentCommitted',kind:'amendments',label:'Empenho do documento alterado'},
 {id:'documentPaid',kind:'amendments',label:'Pagamento do documento alterado'},
 {id:'amount',kind:'amendments',label:'Valor do registro alterado'},
 {id:'payment_document',kind:'amendments',label:'Documento em fase de pagamento'},
 {id:'status',kind:'amendments',label:'Situação alterada'},
 {id:'date',kind:'amendments',label:'Data do fato alterada'},
 {id:'beneficiary',kind:'amendments',label:'Beneficiário alterado'},
 {id:'beneficiaryDocument',kind:'amendments',label:'Documento do beneficiário alterado'},
 {id:'municipality',kind:'amendments',label:'Município alterado'},
 {id:'uf',kind:'amendments',label:'UF alterada'},
 {id:'proposalNumber',kind:'amendments',label:'Proposta alterada'},
 {id:'instrumentId',kind:'amendments',label:'Instrumento alterado'},
 {id:'documentCode',kind:'amendments',label:'Documento financeiro alterado'},
 {id:'other_update',kind:'amendments',label:'Outra atualização da fonte'},
 {id:'program_open',kind:'programs',label:'Programa aberto'},
 {id:'program_deadline',kind:'programs',label:'Prazo de programa alterado ou próximo do fim'},
 {id:'official',kind:'official',label:'Comunicação oficial'},
 {id:'news',kind:'news',label:'Notícia'},
] as const;
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const amendmentExampleCode='202699990001';
const amendmentExampleValues:Record<string,[string,string]>={
 new_record:['','Registro publicado'],committed:['R$ 100.000,00','R$ 150.000,00'],settled:['R$ 40.000,00','R$ 80.000,00'],
 paid:['R$ 20.000,00','R$ 60.000,00'],remainsPaid:['R$ 5.000,00','R$ 15.000,00'],budgetAmount:['R$ 200.000,00','R$ 250.000,00'],
 beneficiaryAmount:['R$ 100.000,00','R$ 120.000,00'],documentCommitted:['R$ 30.000,00','R$ 50.000,00'],
 documentPaid:['R$ 10.000,00','R$ 25.000,00'],amount:['R$ 70.000,00','R$ 90.000,00'],
 payment_document:['Empenho','Pagamento'],status:['Em análise','Aprovada'],date:['01/06/2026','15/06/2026'],
 beneficiary:['Entidade A','Entidade B'],beneficiaryDocument:['00.000.000/0001-00','11.111.111/0001-11'],
 municipality:['Município A','Município B'],uf:['SP','MG'],proposalNumber:['Proposta 100','Proposta 200'],
 instrumentId:['Instrumento 100','Instrumento 200'],documentCode:['Documento 100','Documento 200'],
 other_update:['Versão anterior da fonte','Nova versão da fonte'],
};
const exampleFor=(scenario:typeof alertTestScenarios[number])=>scenario.kind==='amendments'?{
 amendmentCode:amendmentExampleCode,previousValue:amendmentExampleValues[scenario.id][0],currentValue:amendmentExampleValues[scenario.id][1],
}:{amendmentCode:'',previousValue:'',currentValue:''};
const text=(error:unknown)=>error instanceof Error?error.message.slice(0,180):'Falha no envio.';
const root=(tenantId:string,uid:string)=>db.collection('alertDeliveryTenants').doc(tenantId).collection('testUsers').doc(uid).collection('events');

export function alertTestAvailable(env:NodeJS.ProcessEnv=process.env){return env.FUNCTIONS_EMULATOR==='true';}
export function alertTestInput(data:any){
 const kind=data?.kind as Kind,from=String(data?.from||'').trim(),to=String(data?.to||'').trim(),id=String(data?.id||''),contactId=String(data?.contactId||'');
 const scenario=alertTestScenarios.find(item=>item.id===data?.scenarioId&&item.kind===kind);
 const {amendmentCode,previousValue,currentValue}=scenario?exampleFor(scenario):{amendmentCode:'',previousValue:'',currentValue:''};
 const email=data?.emailEnabled!==false,whatsapp=data?.whatsappEnabled===true||data?.whatsappEnabled===undefined&&!!contactId;
 const panel=data?.panelEnabled!==false;
 if(!kinds.includes(kind)||data?.scenarioId&&!scenario||kind==='amendments'&&!scenario||!email&&!whatsapp&&!panel||email&&(!emailPattern.test(from)||from.length>254||!emailPattern.test(to)||to.length>254)||
  whatsapp&&!contactId||
  !/^[0-9a-f-]{36}$/i.test(id)||contactId&&!/^[a-f0-9]{64}$/.test(contactId))
  throw new HttpsError('invalid-argument','Confira a origem, os e-mails, o WhatsApp e o identificador do teste.');
 return {kind,from,to,id,contactId,scenario,email,whatsapp,panel,amendmentCode,previousValue,currentValue};
}
const uncertainDelivery=(error:unknown)=>!(error as {beforeSmtp?:boolean})?.beforeSmtp&&
 !['EAUTH','EENVELOPE','EINVAL'].includes(String((error as {code?:string})?.code||''));

async function sendEmail(from:string,to:string,kind:Kind,label?:string,detail?:string,amendmentCode?:string,previousValue?:string,currentValue?:string){
 const sender=hostingerSender();
 if(!sender||hostingerMailbox(from)!==sender.mailbox)throw Object.assign(new Error('O remetente deve ser a caixa configurada da Hostinger.'),{code:'EINVAL'});
 let password='';
 try{password=await integrationSecretValue(emailPassword);if(!password)throw new Error('Senha SMTP da Hostinger não configurada.');}
 catch(error){throw Object.assign(new Error(text(error)),{beforeSmtp:true,code:'EMAIL_CONFIGURATION_UNAVAILABLE'});}
 const title=`Alerta de teste · ${label||labels[kind]}`;
 const html=renderAlertEmail({category:kind==='amendments'?'Inteligência pública · Emendas':labels[kind],
  title:amendmentCode?`Emenda ${amendmentCode}`:label||labels[kind],description:label||labels[kind],badge:'TESTE DE ENTREGA',
  fields:amendmentCode?[{label:'Antes',value:previousValue||'Não informado'},{label:'Depois',value:currentValue||'Não informado',accent:true}]:[],
  detail:amendmentCode?'':detail,test:true});
 return sendHostingerEmail({from:sender.from,to,subject:title,html,password});
}

export const manageAlertDeliveryTest=onCall({region:'southamerica-east1',cors:true,invoker:'private',memory:'512MiB',timeoutSeconds:120,
 secrets:integrationSecretBindings([emailPassword,protectionKey])},async request=>{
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
  return {defaultFrom:hostingerSender()?.mailbox||'',defaultTo:String(authUser.email||''),scenarios:alertTestScenarios.map(item=>({...item,...exampleFor(item)})),
   contacts:contacts.docs.filter(doc=>doc.data().tenantId===tenantId&&doc.data().enabled===true&&doc.data().consent===true)
    .map(doc=>({id:doc.id,name:String(doc.data().name||'Contato'),lastDigits:String(doc.data().phone||'').slice(-4)})),
   events:events.docs.map(doc=>({id:doc.id,...doc.data(),createdAt:doc.data().createdAt?.toDate?.().toISOString()||'',
    readAt:doc.data().readAt?.toDate?.().toISOString()||null}))};
 }
 if(action==='read'){
  const id=String(request.data?.id||'');
  if(!/^[0-9a-f-]{36}$/i.test(id))throw new HttpsError('invalid-argument','Teste inválido.');
  const ref=root(tenantId,uid).doc(id);
 const event=await ref.get();
 if(!event.exists||event.data()?.panelEnabled===false)throw new HttpsError('not-found','Notificação de teste não encontrada.');
  await ref.update({readAt:Timestamp.now()});
  return {read:true};
 }
 if(action==='readAll'){
  const kind=request.data?.kind;
  if(kind!==undefined&&!kinds.includes(kind))throw new HttpsError('invalid-argument','Categoria de teste inválida.');
  let updated=0;
  let last:FirebaseFirestore.QueryDocumentSnapshot|undefined;
  for(;;){
   let query=root(tenantId,uid).orderBy('createdAt','desc').limit(200);
   if(last)query=query.startAfter(last);
   const page=await query.get();
   if(page.empty)break;
   const unread=page.docs.filter(doc=>doc.data().readAt===null&&doc.data().panelEnabled!==false&&(kind===undefined||doc.data().kind===kind));
   if(unread.length){const batch=db.batch();for(const doc of unread)batch.update(doc.ref,{readAt:Timestamp.now()});await batch.commit();updated+=unread.length;}
   last=page.docs[page.docs.length-1];
   if(page.size<200)break;
  }
  return {updated};
 }
 if(action!=='send')throw new HttpsError('invalid-argument','Ação inválida.');
 const input=alertTestInput(request.data);
 const collection=root(tenantId,uid);
 const ref=collection.doc(input.id);
 const historyId=emailDeliveryId(`test:${ref.path}`);
 if((await ref.get()).exists)return {id:ref.id,duplicate:true};
 const recent=await collection.orderBy('createdAt','desc').limit(32).get();
 if(recent.docs.filter(doc=>doc.data().createdAt?.toMillis?.()>Date.now()-60*60_000).length>=32)
  throw new HttpsError('resource-exhausted','Limite de 32 alertas de teste por hora para esta conta.');
 const title=`Alerta de teste · ${input.scenario?.label||labels[input.kind]}`;
 const detail=input.amendmentCode?`Emenda ${input.amendmentCode}${input.previousValue||input.currentValue?` · Antes: ${input.previousValue||'não informado'} → Depois: ${input.currentValue||'não informado'}`:''}`:'';
 const createdAt=Timestamp.now();
 try{const batch=db.batch();batch.create(ref,{tenantId,userId:uid,kind:input.kind,scenarioId:input.scenario?.id||null,title,detail,amendmentCode:input.amendmentCode,previousValue:input.previousValue,currentValue:input.currentValue,from:input.from,to:input.to,
  createdAt,panelEnabled:input.panel,readAt:input.panel?null:createdAt,email:{status:input.email?'sending':'skipped'},whatsapp:{status:input.whatsapp?'sending':'skipped'}});
 if(input.email)batch.create(emailHistoryRef(db,historyId),emailHistoryRecord(historyId,{type:'delivery_test',tenantId,recipient:input.to,templateId:'delivery-test'},configurationEncryptionKey(),'sending'));
 await batch.commit();}
 catch(error:any){if(error.code===6||error.code==='already-exists')return {id:ref.id,duplicate:true};throw error;}
 const results=await Promise.allSettled([
  input.email?sendEmail(input.from,input.to,input.kind,input.scenario?.label,detail,input.amendmentCode,input.previousValue,input.currentValue):Promise.resolve(null),
  input.whatsapp?sendAlertTestWhatsApp(tenantId,uid,input.contactId,input.kind,String(tenant.clientName||tenant.name||'Cliente'),input.scenario?.label,detail,`legacy-test:${ref.path}`):Promise.resolve(null),
 ]);
 const email=!input.email?{status:'skipped'}:results[0].status==='fulfilled'?{status:'accepted',providerId:results[0].value}:{status:uncertainDelivery(results[0].reason)?'unknown':'failed',message:text(results[0].reason)};
 if(input.email){
   const outcome=results[0];
   if(outcome.status==='fulfilled')await updateEmailHistory(db,historyId,'accepted',{providerId:String(outcome.value)});
   else {const failure=emailFailure(outcome.reason);await updateEmailHistory(db,historyId,failure.status,{errorCode:failure.errorCode});}
 }
 const whatsapp=!input.whatsapp?{status:'skipped'}:
  results[1].status==='fulfilled'?{status:'accepted',providerId:String(results[1].value)}:
  {status:'failed',message:text(results[1].reason)};
 await ref.update({email,whatsapp,finishedAt:Timestamp.now()});
 return {id:ref.id,kind:input.kind,title,detail,amendmentCode:input.amendmentCode,previousValue:input.previousValue,currentValue:input.currentValue,email,whatsapp,panelEnabled:input.panel,readAt:input.panel?null:createdAt.toDate().toISOString(),createdAt:createdAt.toDate().toISOString()};
});
