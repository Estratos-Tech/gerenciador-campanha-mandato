import {createHash} from 'node:crypto';
import {FieldPath,Timestamp} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {amendmentScopeHash} from './amendment-cache';

type Parent=FirebaseFirestore.DocumentReference;
type AuthorizeTracking=(tx:FirebaseFirestore.Transaction)=>Promise<void>;
type Actor={id:string;name:string;operationId?:string;identityFingerprint?:string;authorize?:AuthorizeTracking};
type Fields={priority:'normal'|'high'|'critical';ownerLabel:string;nextReviewDate:string|null};
const trackingStages=['queue','reviewing','waiting','reviewed'] as const;
export type TrackingStage=typeof trackingStages[number];
type TrackingState={active:boolean;stage:TrackingStage};
type HistoryChange=
  | {kind:'tracking';before:TrackingState|null;after:TrackingState}
  | {kind:'stage';before:{stage:TrackingStage};after:{stage:TrackingStage}}
  | {kind:'planning';before:Fields;after:Fields};

function isTrackedStage(value:unknown):value is TrackingStage {
  return typeof value==='string'&&trackingStages.includes(value as TrackingStage);
}

export function trackedStage(value:unknown):TrackingStage {
  if(!isTrackedStage(value))throw new HttpsError('invalid-argument','Etapa de revisão inválida.');
  return value;
}

export function trackedAmendmentCode(value:unknown,year:number,authorCode:string):string {
  const code=typeof value==='string'?value:'';
  if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1||!/^\d{4,8}$/.test(authorCode)||!new RegExp(`^${year}${authorCode}\\d{${8-authorCode.length}}$`).test(code))
    throw new HttpsError('invalid-argument','Emenda fora do exercício ou autor autorizado.');
  return code;
}

const reviewDatePattern=/^\d{4}-\d{2}-\d{2}$/;
function isReviewDate(value:unknown):value is string {
  if(typeof value!=='string'||!reviewDatePattern.test(value))return false;
  const parsed=new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
}

function isPriority(value:unknown):value is Fields['priority'] {
  return value==='normal'||value==='high'||value==='critical';
}

export function trackedFields(value:unknown):Fields {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new HttpsError('invalid-argument','Dados de acompanhamento inválidos.');
  const input=value as Record<string,unknown>;
  const priority=input.priority;
  const ownerLabel=typeof input.ownerLabel==='string'?input.ownerLabel.trim():'';
  const nextReviewDate=input.nextReviewDate===null||input.nextReviewDate===''?null:input.nextReviewDate;
  if(!isPriority(priority)||ownerLabel.length>100||
    (nextReviewDate!==null&&(typeof nextReviewDate!=='string'||!reviewDatePattern.test(nextReviewDate))))
    throw new HttpsError('invalid-argument','Prioridade, responsável ou data de revisão inválidos.');
  if(nextReviewDate!==null&&!isReviewDate(nextReviewDate))throw new HttpsError('invalid-argument','Data de revisão inválida.');
  return {priority,ownerLabel,nextReviewDate};
}

export function trackedNoteText(value:unknown):string {
  const text=typeof value==='string'?value.trim():'';
  if(!text||text.length>2000)throw new HttpsError('invalid-argument','A anotação deve ter de 1 a 2000 caracteres.');
  return text;
}

function isTrackingRevision(value:unknown):value is number {
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
}

export function trackedExpectedRevision(value:unknown):number|undefined {
  if(value===undefined)return;
  if(!isTrackingRevision(value))throw new HttpsError('invalid-argument','Revisão do acompanhamento inválida.');
  return value;
}

export function trackedOperationId(value:unknown,expectedRevision:unknown):string|undefined {
  if(value===undefined)return;
  if(typeof value!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)||
    !isTrackingRevision(expectedRevision))throw new HttpsError('invalid-argument','Operação de acompanhamento inválida.');
  return value.toLowerCase();
}

function trackingHash(value:unknown){
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function trackingOwnerHash(actorId:string,identityFingerprint:string|undefined){
  return trackingHash([actorId,identityFingerprint??null]);
}

function trackingOperation(ref:Parent,actor:Actor,request:unknown[]) {
  if(!actor.operationId)return null;
  return {
    ref:ref.collection('operations').doc(actor.operationId),
    ownerHash:trackingOwnerHash(actor.id,actor.identityFingerprint),
    requestHash:trackingHash([actor.id,actor.identityFingerprint??null,...request]),
  };
}

async function readTrackingReceipt(tx:FirebaseFirestore.Transaction,operation:ReturnType<typeof trackingOperation>) {
  if(!operation)return undefined;
  const stored=(await tx.get(operation.ref)).data();
  if(!stored)return undefined;
  if(stored.requestHash!==operation.requestHash)
    throw new HttpsError('aborted','Operação já utilizada para outra solicitação.',{reason:'IDEMPOTENCY_CONFLICT'});
  if(!isTrackingRevision(stored.revision))revisionUnavailable();
  return stored.revision;
}

function recordTrackingReceipt(tx:FirebaseFirestore.Transaction,operation:ReturnType<typeof trackingOperation>,revision:number) {
  if(operation)tx.create(operation.ref,{requestHash:operation.requestHash,ownerHash:operation.ownerHash,revision,completedAt:Timestamp.now()});
  return revision;
}

export async function inspectTrackedOperation(tx:FirebaseFirestore.Transaction,parent:Parent,code:string,actorId:string,identityFingerprint:string,value:unknown){
  const operationId=trackedOperationId(value,0);
  if(!operationId)throw new HttpsError('invalid-argument','Informe o identificador da operação.');
  const [snapshot]=await tx.getAll(parent.collection('trackedAmendments').doc(code).collection('operations').doc(operationId),
    {fieldMask:['ownerHash','revision','completedAt']});
  const stored=snapshot.data();
  const response={version:1 as const,amendment:code,operationId};
  if(!stored||stored.ownerHash!==trackingOwnerHash(actorId,identityFingerprint))
    return {...response,status:'unknown' as const,revision:null,completedAt:null};
  if(!isTrackingRevision(stored.revision)||!(stored.completedAt instanceof Timestamp))revisionUnavailable();
  return {...response,status:'completed' as const,revision:stored.revision,completedAt:stored.completedAt.toDate().toISOString()};
}

function revisionUnavailable():never {
  throw new HttpsError('failed-precondition','Revisão do acompanhamento indisponível.',{reason:'REVISION_UNAVAILABLE'});
}

function trackingRevision(data:FirebaseFirestore.DocumentData|undefined,expectedRevision?:number):number {
  const revision:unknown=data?.revision===undefined?0:data.revision;
  if(!isTrackingRevision(revision))revisionUnavailable();
  if(expectedRevision!==undefined&&expectedRevision!==revision)
    throw new HttpsError('aborted','O acompanhamento foi alterado. Atualize antes de gravar.',{reason:'REVISION_CONFLICT'});
  return revision;
}

function nextTrackingRevision(revision:number):number {
  if(revision===Number.MAX_SAFE_INTEGER)revisionUnavailable();
  return revision+1;
}

function planning(data:FirebaseFirestore.DocumentData|undefined):Fields {
  return {
    priority:isPriority(data?.priority)?data.priority:'normal',
    ownerLabel:typeof data?.ownerLabel==='string'?data.ownerLabel.slice(0,100):'',
    nextReviewDate:isReviewDate(data?.nextReviewDate)?data.nextReviewDate:null,
  };
}

function trackingState(data:FirebaseFirestore.DocumentData|undefined):TrackingState {
  return {active:data?.active===true,stage:isTrackedStage(data?.stage)?data.stage:'queue'};
}

function recordTrackingChange(tx:FirebaseFirestore.Transaction,ref:Parent,revision:number,when:Timestamp,actor:Actor,change:HistoryChange) {
  tx.create(ref.collection('history').doc(String(revision)),
    {revision,changedAt:when,actorId:actor.id,actorName:actor.name,...change});
}

async function materializedScope(parent:Parent,year:number,authorCode:string,tx?:FirebaseFirestore.Transaction){
  let scope=parent.collection('scopes').doc(amendmentScopeHash(year,authorCode));
  let metadata=(tx?await tx.get(scope):await scope.get()).data();
  if(!metadata){
    const previous=parent.collection('scopes').doc(amendmentScopeHash(year,authorCode,1));
    const legacy=(tx?await tx.get(previous):await previous.get()).data();
    if(legacy?.schemaVersion===1){scope=previous;metadata=legacy;}
  }
  if(metadata?.year!==year||metadata?.authorCode!==authorCode)return null;
  return scope;
}

function visibleMaterializedRow(data:FirebaseFirestore.DocumentData|undefined,code:string){
  return data?.active!==false&&data?.row?.amendment===code?data.row:null;
}

async function materializedRow(parent:Parent,year:number,authorCode:string,code:string,tx?:FirebaseFirestore.Transaction){
  const scope=await materializedScope(parent,year,authorCode,tx);
  if(!scope)return null;
  const row=scope.collection('amendments').doc(code);
  const data=(tx?await tx.get(row):await row.get()).data();
  return visibleMaterializedRow(data,code);
}

function publicTracked(id:string,data:FirebaseFirestore.DocumentData,row:unknown){
  return {amendment:id,year:data.year,stage:trackingStages.includes(data.stage)?data.stage:'queue',priority:data.priority||'normal',ownerLabel:data.ownerLabel||'',nextReviewDate:data.nextReviewDate||null,
    revision:trackingRevision(data),noteCount:Number(data.noteCount)||0,latestNote:data.latestNote||null,latestNoteAt:data.latestNoteAt?.toDate?.().toISOString()||null,
    latestNoteBy:data.latestNoteBy||null,updatedAt:data.updatedAt?.toDate?.().toISOString()||null,row};
}

export async function trackedAmendments(parent:Parent,authors:Map<number,string>,unavailableYears:number[]=[]){
  const docs=await parent.collection('trackedAmendments').get();
  const active=docs.docs.filter(doc=>doc.data().active===true&&authors.get(Number(doc.data().year))===doc.data().authorCode&&/^\d{12}$/.test(doc.id));
  const items=await Promise.all(active.map(async doc=>publicTracked(doc.id,doc.data(),await materializedRow(parent,Number(doc.data().year),String(doc.data().authorCode),doc.id))));
  items.sort((a,b)=>(a.nextReviewDate||'9999').localeCompare(b.nextReviewDate||'9999')||(b.updatedAt||'').localeCompare(a.updatedAt||''));
  return {items,total:items.length,unavailableYears};
}

function activeTrackedQuery(parent:Parent,year:number,authorCode:string){
  return parent.collection('trackedAmendments').where('year','==',year)
    .where('authorCode','==',authorCode).where('active','==',true);
}

export async function trackedSummary(tx:FirebaseFirestore.Transaction,parent:Parent,year:number,authorCode:string){
  const query=activeTrackedQuery(parent,year,authorCode);
  const snapshots=await Promise.all([
    tx.get(query.count()),
    tx.get(query.where('stage','==','reviewing').count()),
    tx.get(query.where('stage','==','waiting').count()),
    tx.get(query.where('stage','==','reviewed').count()),
  ]);
  const [total,reviewing,waiting,reviewed]=snapshots.map(snapshot=>snapshot.data().count);
  if(![total,reviewing,waiting,reviewed].every(isTrackingRevision)||reviewing+waiting+reviewed>total)
    throw new HttpsError('failed-precondition','Resumo do acompanhamento indisponível.');
  return {version:1 as const,year,total,stages:{queue:total-reviewing-waiting-reviewed,reviewing,waiting,reviewed}};
}

export async function trackedPage(tx:FirebaseFirestore.Transaction,parent:Parent,year:number,authorCode:string,after?:unknown){
  const tracked=parent.collection('trackedAmendments');
  let query=activeTrackedQuery(parent,year,authorCode).orderBy(FieldPath.documentId()).limit(21);
  if(after!==undefined){
    const code=trackedAmendmentCode(after,year,authorCode);
    const cursor=await tx.get(tracked.doc(code));
    const data=cursor.data();
    if(!data?.active||data.year!==year||data.authorCode!==authorCode)
      throw new HttpsError('invalid-argument','Cursor do acompanhamento inválido.');
    query=query.startAfter(cursor);
  }
  const snapshot=await tx.get(query);
  const visible=snapshot.docs.slice(0,20);
  for(const doc of visible)trackedAmendmentCode(doc.id,year,authorCode);
  const scope=await materializedScope(parent,year,authorCode,tx);
  const official=scope&&visible.length?await tx.getAll(
    ...visible.map(doc=>scope.collection('amendments').doc(doc.id)),{fieldMask:['active','row']},
  ):[];
  const items=visible.map((doc,index)=>publicTracked(doc.id,doc.data(),visibleMaterializedRow(official[index]?.data(),doc.id)));
  return {version:1 as const,year,items,next:snapshot.size>20?visible[19].id:null};
}

export async function setTrackedAmendment(parent:Parent,code:string,year:number,authorCode:string,active:boolean,actor:Actor,expectedRevision?:number){
  const ref=parent.collection('trackedAmendments').doc(code);
  const operation=trackingOperation(ref,actor,['tracking',year,authorCode,expectedRevision??null,active]);
  const revision=await ref.firestore.runTransaction(async tx=>{
    await actor.authorize?.(tx);
    const receipt=await readTrackingReceipt(tx,operation);
    if(receipt!==undefined)return receipt;
    if(active&&!await materializedRow(parent,year,authorCode,code,tx))
      throw new HttpsError('failed-precondition','Esta emenda ainda não está no retrato autorizado do parlamentar.');
    const before=(await tx.get(ref)).data();
    if(before&&(before.year!==year||before.authorCode!==authorCode))throw new HttpsError('permission-denied','Acompanhamento fora do escopo autorizado.');
    const currentRevision=trackingRevision(before,expectedRevision);
    if(before?.active===active||(!before&&!active))return recordTrackingReceipt(tx,operation,currentRevision);
    const nextRevision=nextTrackingRevision(currentRevision);
    const now=Timestamp.now();
    const previous=trackingState(before);
    const current:TrackingState={active,stage:active?'queue':previous.stage};
    tx.set(ref,{amendment:code,year,authorCode,...current,priority:before?.priority||'normal',ownerLabel:before?.ownerLabel||actor.name,
      nextReviewDate:before?.nextReviewDate||null,noteCount:before?.noteCount||0,createdAt:before?.createdAt||now,createdBy:before?.createdBy||actor.id,
      revision:nextRevision,updatedAt:now,updatedBy:actor.id},{merge:true});
    recordTrackingChange(tx,ref,nextRevision,now,actor,{kind:'tracking',before:before?previous:null,after:current});
    return recordTrackingReceipt(tx,operation,nextRevision);
  });
  return {amendment:code,active,revision};
}

export async function updateTrackedAmendment(parent:Parent,code:string,year:number,authorCode:string,fields:Fields,actor:Actor,expectedRevision?:number){
  const ref=parent.collection('trackedAmendments').doc(code);
  const operation=trackingOperation(ref,actor,['planning',year,authorCode,expectedRevision??null,fields]);
  const revision=await ref.firestore.runTransaction(async tx=>{
    await actor.authorize?.(tx);
    const receipt=await readTrackingReceipt(tx,operation);
    if(receipt!==undefined)return receipt;
    const before=(await tx.get(ref)).data();
    if(!before?.active||before.year!==year||before.authorCode!==authorCode)throw new HttpsError('failed-precondition','Acompanhe a emenda antes de editar o planejamento.');
    const currentRevision=trackingRevision(before,expectedRevision);
    const previous=planning(before);
    const changed=previous.priority!==fields.priority||previous.ownerLabel!==fields.ownerLabel||previous.nextReviewDate!==fields.nextReviewDate;
    if(!changed&&expectedRevision!==undefined)return recordTrackingReceipt(tx,operation,currentRevision);
    const nextRevision=nextTrackingRevision(currentRevision);
    const now=Timestamp.now();
    tx.update(ref,{...fields,revision:nextRevision,updatedAt:now,updatedBy:actor.id});
    if(changed)recordTrackingChange(tx,ref,nextRevision,now,actor,{kind:'planning',before:previous,after:fields});
    return recordTrackingReceipt(tx,operation,nextRevision);
  });
  return {amendment:code,...fields,revision};
}

export async function moveTrackedAmendment(parent:Parent,code:string,year:number,authorCode:string,stage:TrackingStage,actor:Actor,expectedRevision?:number){
  const ref=parent.collection('trackedAmendments').doc(code);
  const operation=trackingOperation(ref,actor,['stage',year,authorCode,expectedRevision??null,stage]);
  const revision=await ref.firestore.runTransaction(async tx=>{
    await actor.authorize?.(tx);
    const receipt=await readTrackingReceipt(tx,operation);
    if(receipt!==undefined)return receipt;
    const before=(await tx.get(ref)).data();
    if(!before?.active||before.year!==year||before.authorCode!==authorCode)throw new HttpsError('failed-precondition','Emenda não acompanhada neste cliente.');
    const currentRevision=trackingRevision(before,expectedRevision);
    const previousStage=trackingState(before).stage;
    if(previousStage===stage)return recordTrackingReceipt(tx,operation,currentRevision);
    const nextRevision=nextTrackingRevision(currentRevision);
    const now=Timestamp.now();
    tx.update(ref,{stage,revision:nextRevision,stageChangedAt:now,stageChangedBy:actor.id,updatedAt:now,updatedBy:actor.id});
    recordTrackingChange(tx,ref,nextRevision,now,actor,{kind:'stage',before:{stage:previousStage},after:{stage}});
    return recordTrackingReceipt(tx,operation,nextRevision);
  });
  return {amendment:code,stage,revision};
}

function historyUnavailable():never {
  throw new HttpsError('failed-precondition','Histórico de acompanhamento indisponível.');
}

function historyPlanning(value:FirebaseFirestore.DocumentData|undefined):Fields {
  const {priority,ownerLabel,nextReviewDate}=value??{};
  if(!isPriority(priority)||typeof ownerLabel!=='string'||ownerLabel.length>100||
    (nextReviewDate!==null&&!isReviewDate(nextReviewDate)))historyUnavailable();
  return {priority,ownerLabel,nextReviewDate};
}

function historyState(value:FirebaseFirestore.DocumentData|undefined):TrackingState {
  const {active,stage}=value??{};
  if(typeof active!=='boolean'||!isTrackedStage(stage))historyUnavailable();
  return {active,stage};
}

function historyItem(data:FirebaseFirestore.DocumentData) {
  const {revision,kind,before,after,actorName,changedAt}=data;
  if(!isTrackingRevision(revision)||revision===0||!(changedAt instanceof Timestamp)||typeof actorName!=='string')
    historyUnavailable();
  const metadata={revision,actorName:actorName.slice(0,100),changedAt:changedAt.toDate().toISOString()};
  if(kind==='planning')return {...metadata,kind,before:historyPlanning(before),after:historyPlanning(after)};
  if(kind==='stage'&&isTrackedStage(before?.stage)&&isTrackedStage(after?.stage))
    return {...metadata,kind,before:{stage:before.stage},after:{stage:after.stage}};
  if(kind==='tracking')return {...metadata,kind,before:before===null?null:historyState(before),after:historyState(after)};
  return historyUnavailable();
}

function historyQuery(ref:Parent) {
  return ref.collection('history').orderBy('revision','desc')
    .select('revision','kind','before','after','actorName','changedAt');
}

function historyPage(snapshot:FirebaseFirestore.QuerySnapshot,limit:number) {
  const entries=snapshot.docs.slice(0,limit).map(doc=>historyItem(doc.data()));
  return {entries,next:snapshot.size>limit?entries[limit-1].revision:null};
}

export async function trackedHistory(parent:Parent,code:string,year:number,authorCode:string,after?:unknown,authorize?:AuthorizeTracking){
  if(after!==undefined&&(!isTrackingRevision(after)||after===0))
    throw new HttpsError('invalid-argument','Cursor do histórico inválido.');
  const ref=parent.collection('trackedAmendments').doc(code);
  return ref.firestore.runTransaction(async tx=>{
    await authorize?.(tx);
    const tracked=(await tx.get(ref)).data();
    if(!tracked||tracked.year!==year||tracked.authorCode!==authorCode)historyUnavailable();
    let query=historyQuery(ref).limit(21);
    if(after!==undefined)query=query.startAfter(after);
    return historyPage(await tx.get(query),20);
  },{readOnly:true});
}

function notesQuery(ref:Parent) {
  return ref.collection('notes').orderBy('createdAt','desc').select('text','authorName','createdAt','revision','deleted','updatedAt','updatedByName');
}

function notesPage(snapshot:FirebaseFirestore.QuerySnapshot,limit:number) {
  const visible=snapshot.docs.slice(0,limit);
  const notes=visible.map(doc=>{
    const {text,authorName,createdAt,revision=0,deleted=false,updatedAt,updatedByName}=doc.data();
    return {id:doc.id,text:deleted?'Anotação excluída.':text,authorName,createdAt:createdAt?.toDate?.().toISOString(),revision,deleted,updatedAt:updatedAt?.toDate?.().toISOString()??null,updatedByName:updatedByName??null};
  });
  return {notes,next:snapshot.size>limit?visible[limit-1].id:null};
}

export async function trackedNotes(parent:Parent,code:string,year:number,authorCode:string,after?:unknown,authorize?:AuthorizeTracking){
  if(after!==undefined&&(typeof after!=='string'||!/^[0-9a-f-]{36}$/i.test(after)))
    throw new HttpsError('invalid-argument','Cursor de anotações inválido.');
  const ref=parent.collection('trackedAmendments').doc(code);
  return ref.firestore.runTransaction(async tx=>{
    await authorize?.(tx);
    const tracked=(await tx.get(ref)).data();
    if(!tracked?.active||tracked.year!==year||tracked.authorCode!==authorCode)
      throw new HttpsError('failed-precondition','Emenda não acompanhada neste cliente.');
    let query=notesQuery(ref).limit(21);
    if(after!==undefined){
      const cursor=await tx.get(ref.collection('notes').doc(after as string));
      if(!cursor.exists)throw new HttpsError('invalid-argument','Cursor de anotações inválido.');
      query=query.startAfter(cursor);
    }
    return notesPage(await tx.get(query),20);
  },{readOnly:true});
}

export async function readDossierTracking(tx:FirebaseFirestore.Transaction,parent:Parent,code:string,year:number,authorCode:string){
  const ref=parent.collection('trackedAmendments').doc(code);
  const snapshot=await tx.get(ref);
  const tracked=snapshot.data();
  const response={version:1 as const,amendment:code,year};
  if(!tracked||tracked.year!==year||tracked.authorCode!==authorCode)return {...response,tracking:null};
  const revision=trackingRevision(tracked);
  const state=trackingState(tracked);
  const limit=5;
  const [history,notes]=await Promise.all([
    tx.get(historyQuery(ref).limit(limit+1)),
    state.active?tx.get(notesQuery(ref).limit(limit+1)):null,
  ]);
  return {...response,tracking:{
    ...state,...planning(tracked),revision,updatedAt:tracked.updatedAt instanceof Timestamp?tracked.updatedAt.toDate().toISOString():null,
    notes:notes?notesPage(notes,limit):null,
    history:historyPage(history,limit),
  }};
}

export async function addTrackedNote(parent:Parent,code:string,year:number,authorCode:string,text:string,noteId:string,actor:Actor){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(noteId))throw new HttpsError('invalid-argument','Identificador da anotação inválido.');
  const ref=parent.collection('trackedAmendments').doc(code),note=ref.collection('notes').doc(noteId);
  await ref.firestore.runTransaction(async tx=>{
    await actor.authorize?.(tx);
    const [tracked,existing]=await Promise.all([tx.get(ref),tx.get(note)]),data=tracked.data();
    if(!data?.active||data.year!==year||data.authorCode!==authorCode)throw new HttpsError('failed-precondition','Emenda não acompanhada neste cliente.');
    if(existing.exists){
      if(existing.get('authorId')!==actor.id||(existing.get('creationTextHash')??trackingHash(existing.get('text')))!==trackingHash(text))
        throw new HttpsError('aborted','Identificador de anotação já utilizado.',{reason:'IDEMPOTENCY_CONFLICT'});
      return;
    }
    const now=Timestamp.now();
    tx.create(note,{text,creationTextHash:trackingHash(text),authorId:actor.id,authorName:actor.name,createdAt:now,revision:0,deleted:false});
    tx.update(ref,{noteCount:(Number(data.noteCount)||0)+1,latestNote:text.slice(0,180),latestNoteAt:now,latestNoteBy:actor.name,updatedAt:now,updatedBy:actor.id});
  });
  return {id:noteId};
}


/** Notes have their own revision and receipts, independent of planning revisions. */
export async function changeTrackedNote(parent:Parent,code:string,year:number,authorCode:string,noteId:string,text:string|null,expectedRevision:number,actor:Actor){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(noteId)||!actor.operationId||!isTrackingRevision(expectedRevision))
    throw new HttpsError('invalid-argument','Identificador, operação ou revisão da anotação inválidos.');
  const ref=parent.collection('trackedAmendments').doc(code),note=ref.collection('notes').doc(noteId);
  const receipt=note.collection('operations').doc(actor.operationId);
  const requestHash=trackingHash([actor.id,actor.identityFingerprint??null,noteId,text,expectedRevision]);
  return ref.firestore.runTransaction(async tx=>{
    await actor.authorize?.(tx);
    const [tracked,current,stored]=await tx.getAll(ref,note,receipt);
    const data=tracked.data(),before=current.data();
    if(!data?.active||data.year!==year||data.authorCode!==authorCode)
      throw new HttpsError('failed-precondition','Emenda não acompanhada neste cliente.');
    if(stored.exists){
      if(stored.get('requestHash')!==requestHash)throw new HttpsError('aborted','Operação já utilizada.',{reason:'IDEMPOTENCY_CONFLICT'});
      return {id:noteId,revision:stored.get('revision') as number,deleted:stored.get('deleted') as boolean};
    }
    if(!before||before.deleted)throw new HttpsError('not-found','Anotação não disponível.',{reason:'NOTE_UNAVAILABLE'});
    const revision=nextTrackingRevision(trackingRevision(before,expectedRevision)),now=Timestamp.now();
    // Read the newest surviving note before any writes, including legacy notes without a deleted flag.
    let query=ref.collection('notes').orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc').limit(20);
    let latest:FirebaseFirestore.QueryDocumentSnapshot|undefined;
    while(!latest){
      const page=await tx.get(query);
      latest=page.docs.find(doc=>doc.id===noteId?text!==null:!doc.get('deleted'));
      if(latest||page.size<20)break;
      query=query.startAfter(page.docs[page.size-1]);
    }
    const latestText=latest?(latest.id===noteId?text:latest.get('text')):null;
    tx.create(note.collection('revisions').doc(String(revision)),{before:{text:before.text,revision:before.revision??0},after:{text,deleted:text===null,revision},actorId:actor.id,actorName:actor.name,changedAt:now});
    tx.update(note,{text:text??'',deleted:text===null,revision,updatedAt:now,updatedBy:actor.id,updatedByName:actor.name,creationTextHash:before.creationTextHash??trackingHash(before.text)});
    tx.create(receipt,{requestHash,revision,deleted:text===null,completedAt:now});
    tx.update(ref,{noteCount:Math.max(0,(Number(data.noteCount)||0)-(text===null?1:0)),latestNote:typeof latestText==='string'?latestText.slice(0,180):null,latestNoteAt:latest?.get('createdAt')??null,latestNoteBy:latest?.get('authorName')??null,updatedAt:now,updatedBy:actor.id});
    return {id:noteId,revision,deleted:text===null};
  });
}
