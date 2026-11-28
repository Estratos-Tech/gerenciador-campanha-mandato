import {createHash} from 'node:crypto';
import {Timestamp} from 'firebase-admin/firestore';

export type DeliveryKind='mandate'|'amendment_payment';
export type EmailCategory='official'|'news';
const digest=(parts:unknown[])=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');

export function alertDeliveryRef(db:FirebaseFirestore.Firestore,tenantId:string,kind:DeliveryKind,eventId:string){
  return db.collection('alertDeliveryOutbox').doc(digest([tenantId,kind,eventId]));
}

export function deliveryIntent(tenantId:string,kind:DeliveryKind,eventId:string,extra:Record<string,unknown>={}){
  return {tenantId,kind,eventId,...extra,status:'queued',attempts:0,readyAt:Timestamp.now(),createdAt:Timestamp.now()};
}

export function emailPreferenceRef(db:FirebaseFirestore.Firestore,tenantId:string,uid:string){
  return db.collection('alertDeliveryTenants').doc(tenantId).collection('recipients').doc(`email_${uid}`);
}
export function whatsappPreferenceRef(db:FirebaseFirestore.Firestore,tenantId:string,contactId:string){
  return db.collection('alertDeliveryTenants').doc(tenantId).collection('recipients').doc(`whatsapp_${contactId}`);
}

// New records are canonical. Existing module preferences remain a read fallback
// until every tenant has saved or migrated its settings.
export function emailPreference(central:FirebaseFirestore.DocumentData|undefined,legacy:FirebaseFirestore.DocumentData|undefined,category:EmailCategory){
  const key=category==='news'?'emailNews':'emailOfficial';
  const at=`${key}At`;
  const source=central||legacy;
  return {enabled:source?.[key]===true,enabledAt:source?.[at]||null};
}

export function whatsappPreference(central:FirebaseFirestore.DocumentData|undefined,legacy:FirebaseFirestore.DocumentData,kind:'official'|'news'|'amendment_payment'){
  const flag=kind==='official'?'communicationAlerts':kind==='news'?'newsAlerts':'paymentAlerts';
  const since=kind==='official'?'communicationAlertsAt':kind==='news'?'newsAlertsAt':'paymentAlertsAt';
  const source=central||legacy;
  const fallback=kind==='amendment_payment'?legacy.enabledAt:null;
  const first=Number(source?.[since]??fallback);
  const enabledAt=Number.isFinite(first)&&first>0?Math.max(first,Number(legacy.enabledAt||0)):first;
  return {enabled:source?.[flag]===true,enabledAt};
}
