import {createHash} from 'node:crypto';
import {FieldPath, Timestamp, type Firestore, type Transaction} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {sealProtectedConfiguration, openProtectedConfiguration} from './integration-credentials';
import {encodeScopedCursor, decodeScopedCursor, isCursorDocumentId} from './mandato-page-cursor';

export const emailTypes = ['invitation','account_verification','official_alert','news_alert','delivery_test'] as const;
export const emailStates = ['queued','sending','accepted','failed','blocked_configuration','cancelled','delivery_unknown'] as const;
export type EmailState = typeof emailStates[number];
export type EmailMetadata = {type: typeof emailTypes[number]; tenantId: string|null; recipient: string; templateId: string};
export const emailDeliveryId = (source: string) => createHash('sha256').update(source).digest('hex');
export const emailHistoryRef = (db: Firestore, id: string) => db.doc(`platformEmailDeliveries/${id}`);
const invalid = () => {throw new HttpsError('invalid-argument','Filtros de e-mail inválidos.',{reason:'INVALID_REQUEST'});};

export function emailHistoryRecord(id: string, meta: EmailMetadata, key: string, state: EmailState, at = Date.now()) {
  const stamp = Timestamp.fromMillis(at);
  return {type:meta.type,tenantId:meta.tenantId,templateId:meta.templateId,templateVersion:1,
    healthVersion:1,recipientHint:meta.recipient.replace(/^(.).*(@.*)$/,"$1•••$2"),
    recipientEncrypted:sealProtectedConfiguration({email:meta.recipient},key,`platform-email:${id}`),
    createdAt:stamp,updatedAt:stamp,status:state,errorCode:null,providerId:null,
    leaseUntil:state==='sending'?Timestamp.fromMillis(at+5*60_000):null};
}
export function createEmailHistory(tx: Transaction, db: Firestore, id: string, meta: EmailMetadata, key: string, state: EmailState, at?: number) {
  tx.create(emailHistoryRef(db,id),emailHistoryRecord(id,meta,key,state,at));
}
export function emailFailure(error: unknown): {status: EmailState; errorCode: string} {
  const e=error as {code?: string;beforeSmtp?:boolean};
  if(e.code==='EMAIL_CONFIGURATION_UNAVAILABLE')return {status:'blocked_configuration',errorCode:'EMAIL_CONFIGURATION_UNAVAILABLE'};
  if(e.beforeSmtp||['EAUTH','EENVELOPE','EINVAL'].includes(e.code??''))
    return {status:'failed',errorCode:e.code==='EAUTH'?'SMTP_AUTH_REJECTED':e.code==='EENVELOPE'?'SMTP_RECIPIENT_REJECTED':'SEND_NOT_STARTED'};
  return {status:'delivery_unknown',errorCode:'SMTP_RESULT_UNKNOWN'};
}
export async function updateEmailHistory(db: Firestore, id: string, status: EmailState, extra: {errorCode?:string|null;providerId?:string|null}={}) {
  await db.runTransaction(async tx=>{
    const ref=emailHistoryRef(db,id),old=(await tx.get(ref)).data();
    if(!old)throw new HttpsError('not-found','Histórico de envio indisponível.');
    const changed=old.status!==status||extra.providerId!==undefined&&old.providerId!==extra.providerId||extra.errorCode!==undefined&&old.errorCode!==extra.errorCode;
    tx.update(ref,{status,...(old.healthVersion===1||changed?{healthVersion:1}:{}),updatedAt:Timestamp.now(),leaseUntil:null,...extra});
  });
}
export async function ensureEmailHistory(db: Firestore,id: string,meta: EmailMetadata,key: string,state: EmailState) {
  await db.runTransaction(async tx=>{
    const ref=emailHistoryRef(db,id),saved=await tx.get(ref);
    if(!saved.exists)tx.create(ref,emailHistoryRecord(id,meta,key,state));
    else tx.update(ref,{status:state,updatedAt:Timestamp.now(),leaseUntil:state==='sending'?Timestamp.fromMillis(Date.now()+5*60_000):null,
      ...(state==='sending'?{recipientEncrypted:sealProtectedConfiguration({email:meta.recipient},key,`platform-email:${id}`)}:{})});
  });
}
export async function recoverEmailHistory(db: Firestore) {
  const rows=await db.collection('platformEmailDeliveries').where('status','==','sending').where('leaseUntil','<=',Timestamp.now()).limit(50).get();
  for(const row of rows.docs)await db.runTransaction(async tx=>{
    const current=(await tx.get(row.ref)).data();
    if(current?.status==='sending'&&current.leaseUntil?.toMillis()<=Date.now())tx.update(row.ref,{status:'delivery_unknown',errorCode:'SMTP_RESULT_UNKNOWN',updatedAt:Timestamp.now(),leaseUntil:null});
  });
}

export async function listEmailDeliveries(db: Firestore,uid: string,q: Record<string,any>,key: string,cursorKey: Uint8Array) {
  if(q.type!==undefined&&!emailTypes.includes(q.type))invalid();
  if(q.status!==undefined&&!emailStates.includes(q.status))invalid();
  if(q.tenantId!==undefined&&q.tenantId!==null&&!isCursorDocumentId(q.tenantId))invalid();
  const date=(v: unknown)=>{
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)||!Number.isFinite(Date.parse(v)))invalid();
    const parsed=Date.parse(v as string);
    if(new Date(parsed).toISOString()!==v)invalid();
    return parsed;
  };
  const from=date(q.from),to=date(q.to);
  if(from>=to)invalid();
  const scope=[uid,q.type??'',q.status??'',q.tenantId===null?'__none__':q.tenantId??'',q.from,q.to];
  let query=db.collection('platformEmailDeliveries').where('createdAt','>=',Timestamp.fromMillis(from)).where('createdAt','<',Timestamp.fromMillis(to));
  for(const field of ['type','status','tenantId'])if(q[field]!==undefined)query=query.where(field,'==',q[field]);
  let ordered=query.orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc');
  if(q.cursor!==undefined){
    const id=decodeScopedCursor(q.cursor,cursorKey,scope);if(!id)invalid();
    const row=await emailHistoryRef(db,id!).get();if(!row.exists)invalid();
    ordered=ordered.startAfter(row.get('createdAt'),id);
  }
  const rows=await ordered.limit(51).get(),page=rows.docs.slice(0,50);
  return {version:1,items:page.map(row=>{
    const d=row.data(),address=openProtectedConfiguration<{email:string}>(d.recipientEncrypted,key,`platform-email:${row.id}`).email;
    return {id:row.id,type:d.type,tenantId:d.tenantId,recipient:address,templateId:d.templateId,templateVersion:d.templateVersion,
      createdAt:d.createdAt.toDate().toISOString(),updatedAt:d.updatedAt.toDate().toISOString(),status:d.status,errorCode:d.errorCode??null,providerId:d.providerId??null};
  }),nextCursor:rows.size>50?encodeScopedCursor(page[49].id,cursorKey,scope):null};
}
