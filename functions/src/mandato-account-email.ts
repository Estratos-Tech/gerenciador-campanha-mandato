import {createHash,createHmac} from 'node:crypto';
import {Timestamp,type Firestore} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {createEmailHistory,emailDeliveryId,emailHistoryRef,emailFailure} from './platform-email-history';
import {renderAccountConfirmationEmail} from './account-email-templates';
import {isCursorDocumentId} from './mandato-page-cursor';
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
type User={uid:string;email?:string;emailVerified:boolean;disabled:boolean};
export interface AccountEmailOptions {
  key:string;recipientKey:Uint8Array;origins:string[];now?:()=>number;
  getUser:(uid:string)=>Promise<User>;
  generateLink:(email:string,url:string)=>Promise<string>;
  deliver:(email:string,subject:string,html:string)=>Promise<string|void>;
}
async function tenantFor(db:Firestore,uid:string,email:string,token:unknown,key:Uint8Array,at:number):Promise<string|null>{
  const [u,b]=await Promise.all([db.doc(`users/${uid}`).get(),db.doc(`mandatoActivation/v1/bindings/${uid}`).get()]);
  const user=u.data(),binding=b.data();
  if(user?.active===true&&isCursorDocumentId(user.tenantId)&&binding?.tenantId===user.tenantId&&user.governanceTenantId===user.tenantId){
    const tenant=await db.doc(`tenants/${user.tenantId}`).get();if(tenant.exists&&tenant.get('status')!=='cancelled')return user.tenantId;
  }
  if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
  const index=(await db.doc(`mandatoDeploymentTokens/${hash(token)}`).get()).data();
  if(!index||!isCursorDocumentId(index.tenantId))return null;
  const [agreement,tenant]=await Promise.all([db.doc(`mandatoBillingAgreements/${index.tenantId}`).get(),db.doc(`tenants/${index.tenantId}`).get()]);
  const a=agreement.data(),expected=createHmac('sha256',key).update(JSON.stringify(['deployment.recipient.v1',email.toLowerCase()])).digest('hex');
  return tenant.exists&&tenant.get('status')!=='cancelled'&&!a?.administratorUid&&a?.invitation?.state==='pending'&&
    a.invitation.tokenHash===hash(token)&&a.invitation.revision===index.revision&&a.invitation.expiresAt>at&&a.invitation.recipientHash===expected?index.tenantId:null;
}
export async function handleMandatoAccountEmail(db:Firestore,uid:string|undefined,input:unknown,o:AccountEmailOptions){
  if(!isCursorDocumentId(uid))throw new HttpsError('unauthenticated','Entre na sua conta.');
  const q=input as Record<string,unknown>;
  if(!q||typeof q!=='object'||Array.isArray(q)||Object.keys(q).some(k=>!['version','action','operationId','origin','invitationToken','returnPath'].includes(k))||q.version!==1||
    typeof q.action!=='string'||!['sendVerification','inspectOperation'].includes(q.action)||typeof q.operationId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(q.operationId))
    throw new HttpsError('invalid-argument','Solicitação de confirmação inválida.');
  if(q.action==='inspectOperation'&&(q.origin!==undefined||q.invitationToken!==undefined||q.returnPath!==undefined))throw new HttpsError('invalid-argument','Consulta de recibo inválida.');
  const operationId=q.operationId.toLowerCase(),op=db.doc(`accountEmailOperations/${uid}/operations/${operationId}`);
  const user=await o.getUser(uid!);
  if(user.disabled||user.uid!==uid||!user.email)throw new HttpsError('permission-denied','Conta indisponível para confirmação.');
  if(q.action==='inspectOperation')return (await op.get()).data()?.result??{version:1,operationId,status:'unknown'};
  if(typeof q.origin!=='string'||!o.origins.includes(q.origin)||q.invitationToken!==undefined&&(typeof q.invitationToken!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(q.invitationToken))||q.returnPath!==undefined&&q.returnPath!=='/meu-perfil')
    throw new HttpsError('invalid-argument','Origem ou convite inválido.');
  const requestHash=hash([q.origin,q.invitationToken??null,q.returnPath??null,user.email.toLowerCase()]),at=(o.now??Date.now)();
  const deliveryId=emailDeliveryId(`account_verification:${uid}:${operationId}`),tenantId=await tenantFor(db,uid!,user.email,q.invitationToken,o.recipientKey,at);
  const claimed=await db.runTransaction(async tx=>{
    const saved=(await tx.get(op)).data();
    if(saved){if(saved.requestHash!==requestHash)throw new HttpsError('aborted','Operação já utilizada.',{reason:'IDEMPOTENCY_CONFLICT'});return {result:saved.result,send:false};}
    if(user.emailVerified)return {result:{version:1,operationId,status:'completed',alreadyVerified:true},send:false};
    const rate=db.doc(`accountEmailRateLimits/${uid}`),last=(await tx.get(rate)).data();
    if(last?.attemptedAt?.toMillis()>at-60_000)throw new HttpsError('resource-exhausted','Aguarde um minuto antes de reenviar.',{reason:'EMAIL_RATE_LIMIT'});
    const result={version:1,operationId,status:'completed',deliveryState:'delivery_unknown'};
    createEmailHistory(tx,db,deliveryId,{type:'account_verification',tenantId,recipient:user.email!,templateId:'account-confirmation'},o.key,'sending',at);
    tx.create(op,{requestHash,result,createdAt:Timestamp.fromMillis(at)});tx.set(rate,{attemptedAt:Timestamp.fromMillis(at)});
    return {result,send:true};
  });
  if(!claimed.send)return claimed.result;
  let state:import('./platform-email-history').EmailState='accepted',errorCode:string|null=null,providerId:string|null=null;
  let smtpStarted=false;
  try{
    const link=await o.generateLink(user.email,new URL(q.returnPath==='/meu-perfil'?'/meu-perfil':'/ativar-mandato',q.origin as string).href);
    smtpStarted=true;
    providerId=(await o.deliver(user.email,'Confirme seu endereço de e-mail — Mandato Prime',renderAccountConfirmationEmail(link,user.email)))||null;
  }catch(error){const f=emailFailure(smtpStarted?error:{beforeSmtp:true});state=f.status;errorCode=f.errorCode;}
  const result={...claimed.result,deliveryState:state==='accepted'?'accepted':state==='delivery_unknown'?'delivery_unknown':'failed'};
  const batch=db.batch();batch.update(op,{result});batch.update(emailHistoryRef(db,deliveryId),{status:state,errorCode,providerId,updatedAt:Timestamp.now(),leaseUntil:null});await batch.commit();
  return result;
}
