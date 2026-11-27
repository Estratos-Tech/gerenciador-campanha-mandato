import {Timestamp} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {amendmentScopeHash} from './amendment-cache';

type Parent=FirebaseFirestore.DocumentReference;
type Actor={id:string;name:string};
type Fields={priority:'normal'|'high'|'critical';ownerLabel:string;nextReviewDate:string|null};
const trackingStages=['queue','reviewing','waiting','reviewed'] as const;
export type TrackingStage=typeof trackingStages[number];

export function trackedStage(value:unknown):TrackingStage {
  if(typeof value!=='string'||!trackingStages.includes(value as TrackingStage))throw new HttpsError('invalid-argument','Etapa de revisão inválida.');
  return value as TrackingStage;
}

export function trackedAmendmentCode(value:unknown,year:number,authorCode:string):string {
  const code=typeof value==='string'?value:'';
  if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1||!/^\d{4,8}$/.test(authorCode)||!new RegExp(`^${year}${authorCode}\\d{${8-authorCode.length}}$`).test(code))
    throw new HttpsError('invalid-argument','Emenda fora do exercício ou autor autorizado.');
  return code;
}

export function trackedFields(value:unknown):Fields {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new HttpsError('invalid-argument','Dados de acompanhamento inválidos.');
  const input=value as Record<string,unknown>;
  const priority=input.priority;
  const ownerLabel=typeof input.ownerLabel==='string'?input.ownerLabel.trim():'';
  const nextReviewDate=input.nextReviewDate===null||input.nextReviewDate===''?null:input.nextReviewDate;
  if(!['normal','high','critical'].includes(String(priority))||ownerLabel.length>100||typeof nextReviewDate!=='string'&&nextReviewDate!==null||nextReviewDate!==null&&!/^\d{4}-\d{2}-\d{2}$/.test(nextReviewDate))
    throw new HttpsError('invalid-argument','Prioridade, responsável ou data de revisão inválidos.');
  if(nextReviewDate!==null){
    const parsed=new Date(`${nextReviewDate}T12:00:00Z`);
    if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==nextReviewDate)throw new HttpsError('invalid-argument','Data de revisão inválida.');
  }
  return {priority:priority as Fields['priority'],ownerLabel,nextReviewDate};
}

export function trackedNoteText(value:unknown):string {
  const text=typeof value==='string'?value.trim():'';
  if(!text||text.length>2000)throw new HttpsError('invalid-argument','A anotação deve ter de 1 a 2000 caracteres.');
  return text;
}

async function materializedRow(parent:Parent,year:number,authorCode:string,code:string){
  let scope=parent.collection('scopes').doc(amendmentScopeHash(year,authorCode));
  let metadata=(await scope.get()).data();
  if(!metadata){
    const previous=parent.collection('scopes').doc(amendmentScopeHash(year,authorCode,1));
    const legacy=(await previous.get()).data();
    if(legacy?.schemaVersion===1){scope=previous;metadata=legacy;}
  }
  if(metadata?.year!==year||metadata?.authorCode!==authorCode)return null;
  const data=(await scope.collection('amendments').doc(code).get()).data();
  return data?.active!==false&&data?.row?.amendment===code?data.row:null;
}

function publicTracked(id:string,data:FirebaseFirestore.DocumentData,row:unknown){
  return {amendment:id,year:data.year,stage:trackingStages.includes(data.stage)?data.stage:'queue',priority:data.priority||'normal',ownerLabel:data.ownerLabel||'',nextReviewDate:data.nextReviewDate||null,
    noteCount:Number(data.noteCount)||0,latestNote:data.latestNote||null,latestNoteAt:data.latestNoteAt?.toDate?.().toISOString()||null,
    latestNoteBy:data.latestNoteBy||null,updatedAt:data.updatedAt?.toDate?.().toISOString()||null,row};
}

export async function trackedAmendments(parent:Parent,authors:Map<number,string>,unavailableYears:number[]=[]){
  const docs=await parent.collection('trackedAmendments').get();
  const active=docs.docs.filter(doc=>doc.data().active===true&&authors.get(Number(doc.data().year))===doc.data().authorCode&&/^\d{12}$/.test(doc.id));
  const items=await Promise.all(active.map(async doc=>publicTracked(doc.id,doc.data(),await materializedRow(parent,Number(doc.data().year),String(doc.data().authorCode),doc.id))));
  items.sort((a,b)=>(a.nextReviewDate||'9999').localeCompare(b.nextReviewDate||'9999')||(b.updatedAt||'').localeCompare(a.updatedAt||''));
  return {items,total:items.length,unavailableYears};
}

export async function setTrackedAmendment(parent:Parent,code:string,year:number,authorCode:string,active:boolean,actor:Actor){
  const ref=parent.collection('trackedAmendments').doc(code);
  if(active&&!await materializedRow(parent,year,authorCode,code))throw new HttpsError('failed-precondition','Esta emenda ainda não está no retrato autorizado do parlamentar.');
  await ref.firestore.runTransaction(async tx=>{
    const before=(await tx.get(ref)).data();
    if(before&&(before.year!==year||before.authorCode!==authorCode))throw new HttpsError('permission-denied','Acompanhamento fora do escopo autorizado.');
    if(before?.active===active)return;
    if(!before&&!active)return;
    const now=Timestamp.now();
    tx.set(ref,{amendment:code,year,authorCode,active,stage:active&&!before?.active?'queue':before?.stage||'queue',priority:before?.priority||'normal',ownerLabel:before?.ownerLabel||actor.name,
      nextReviewDate:before?.nextReviewDate||null,noteCount:before?.noteCount||0,createdAt:before?.createdAt||now,createdBy:before?.createdBy||actor.id,
      updatedAt:now,updatedBy:actor.id},{merge:true});
  });
  return {amendment:code,active};
}

export async function updateTrackedAmendment(parent:Parent,code:string,year:number,authorCode:string,fields:Fields,actor:Actor){
  const ref=parent.collection('trackedAmendments').doc(code);
  await ref.firestore.runTransaction(async tx=>{
    const before=(await tx.get(ref)).data();
    if(!before?.active||before.year!==year||before.authorCode!==authorCode)throw new HttpsError('failed-precondition','Acompanhe a emenda antes de editar o planejamento.');
    tx.update(ref,{...fields,updatedAt:Timestamp.now(),updatedBy:actor.id});
  });
  return {amendment:code,...fields};
}

export async function moveTrackedAmendment(parent:Parent,code:string,year:number,authorCode:string,stage:TrackingStage,actor:Actor){
  const ref=parent.collection('trackedAmendments').doc(code);
  await ref.firestore.runTransaction(async tx=>{
    const before=(await tx.get(ref)).data();
    if(!before?.active||before.year!==year||before.authorCode!==authorCode)throw new HttpsError('failed-precondition','Emenda não acompanhada neste cliente.');
    if((before.stage||'queue')===stage)return;
    const now=Timestamp.now();
    tx.update(ref,{stage,stageChangedAt:now,stageChangedBy:actor.id,updatedAt:now,updatedBy:actor.id});
  });
  return {amendment:code,stage};
}

export async function trackedNotes(parent:Parent,code:string,year:number,authorCode:string,after?:unknown){
  const ref=parent.collection('trackedAmendments').doc(code),tracked=(await ref.get()).data();
  if(!tracked?.active||tracked.year!==year||tracked.authorCode!==authorCode)throw new HttpsError('failed-precondition','Emenda não acompanhada neste cliente.');
  let query=ref.collection('notes').orderBy('createdAt','desc').limit(21);
  if(after!==undefined){
    if(typeof after!=='string'||!/^[0-9a-f-]{36}$/i.test(after))throw new HttpsError('invalid-argument','Cursor de anotações inválido.');
    const cursor=await ref.collection('notes').doc(after).get();
    if(!cursor.exists)throw new HttpsError('invalid-argument','Cursor de anotações inválido.');
    query=query.startAfter(cursor);
  }
  const result=await query.get(),visible=result.docs.slice(0,20);
  return {notes:visible.map(doc=>({id:doc.id,text:doc.data().text,authorName:doc.data().authorName,createdAt:doc.data().createdAt?.toDate?.().toISOString()})),next:result.docs.length>20?visible.at(-1)?.id:null};
}

export async function addTrackedNote(parent:Parent,code:string,year:number,authorCode:string,text:string,noteId:string,actor:Actor){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(noteId))throw new HttpsError('invalid-argument','Identificador da anotação inválido.');
  const ref=parent.collection('trackedAmendments').doc(code),note=ref.collection('notes').doc(noteId);
  await ref.firestore.runTransaction(async tx=>{
    const [tracked,existing]=await Promise.all([tx.get(ref),tx.get(note)]),data=tracked.data();
    if(!data?.active||data.year!==year||data.authorCode!==authorCode)throw new HttpsError('failed-precondition','Emenda não acompanhada neste cliente.');
    if(existing.exists)return;
    const now=Timestamp.now();
    tx.create(note,{text,authorId:actor.id,authorName:actor.name,createdAt:now});
    tx.update(ref,{noteCount:(Number(data.noteCount)||0)+1,latestNote:text.slice(0,180),latestNoteAt:now,latestNoteBy:actor.name,updatedAt:now,updatedBy:actor.id});
  });
  return {id:noteId};
}
