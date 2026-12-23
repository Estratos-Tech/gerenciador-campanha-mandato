import {handleMandatoReception, receptionActions} from './mandato-reception';
import {decodeLeaderPhoto,leaderPhotoStore} from "./mandato-leader-photo";
import {createHash} from 'node:crypto';
import {FieldPath,Timestamp,type Firestore,type Transaction} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {MandatoPolicyError,type MandatoPermission} from './mandato-policy';
import {readMandatoAuthorization,assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import {isCursorDocumentId} from './mandato-page-cursor';
import {assertCredentialFirestoreProject} from './integration-credentials';
import {stateByIbgeCode} from './amendment-territory';

type Data=Record<string,any>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(reason:'INVALID_REQUEST'|'ACTION_FORBIDDEN'|'REVISION_CONFLICT'|'IDEMPOTENCY_CONFLICT'|'POLICY_UNAVAILABLE'):never=>{throw new MandatoPolicyError(reason);};
const sha=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const revision=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<Number.MAX_SAFE_INTEGER;
const text=(value:unknown,max:number)=>{if(typeof value!=='string'||!value.trim()||value.length>max)fail('INVALID_REQUEST');return (value as string).trim();};
const basicFields=['tenantId','type','name','active','rootLeaderId'];

export function validatePoliticalLeaderFields(f: Data) {
  const allowed=['name','active','officeDeclared','partyDeclared','uf','municipalityCodeDeclared','municipalityNameDeclared','phone','email'];
  if(!f||typeof f!=='object'||Array.isArray(f)||Object.keys(f).some(key=>!allowed.includes(key))||typeof f.active!=='boolean')fail('INVALID_REQUEST');
  const payload:Data={name:text(f.name,200),active:f.active,officeDeclared:f.officeDeclared??null,partyDeclared:f.partyDeclared??null,uf:f.uf??null,
    municipalityCodeDeclared:f.municipalityCodeDeclared??null,municipalityNameDeclared:f.municipalityNameDeclared??null};
  if(payload.officeDeclared!==null&&!['mayor','vice_mayor','councillor','deputy','community','other'].includes(payload.officeDeclared)||
    payload.partyDeclared!==null&&(typeof payload.partyDeclared!=='string'||!/^[A-Z0-9.-]{1,20}$/.test(payload.partyDeclared))||
    payload.uf!==null&&!Object.values(stateByIbgeCode).includes(payload.uf)||
    payload.municipalityCodeDeclared!==null&&(typeof payload.municipalityCodeDeclared!=='string'||!/^\d{7}$/.test(payload.municipalityCodeDeclared)||stateByIbgeCode[payload.municipalityCodeDeclared.slice(0,2)]!==payload.uf)||
    payload.municipalityNameDeclared!==null&&(typeof payload.municipalityNameDeclared!=='string'||!payload.municipalityNameDeclared.trim()||payload.municipalityNameDeclared.length>120))fail('INVALID_REQUEST');
  for(const key of ['phone','email'])if(Object.hasOwn(f,key)){
    if(f[key]!==null&&(typeof f[key]!=='string'||(key==='phone'?!/^\+?\d{10,15}$/.test(f[key]):!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f[key]))||f[key].length>254))fail('INVALID_REQUEST');
    payload[key]=f[key];
  }
  return payload;
}

export async function politicalContext(db:Firestore,tx:Transaction,uid:string|undefined){
  const {actor,member:profile,tenantId}=await readMandatoAuthorization(db,tx,uid);
  if(!['admin','leader'].includes(profile.role))fail('POLICY_UNAVAILABLE');
  if(profile.role==='leader'&&!isCursorDocumentId(profile.leaderId))fail('ACTION_FORBIDDEN');
  return {actor,uid:actor.uid,tenantId,root:db.doc(`mandatoPolitical/${tenantId}`),treeRoot:profile.role==='leader'?String(profile.leaderId):null};
}
type Context=Awaited<ReturnType<typeof politicalContext>>;
function scope(actor:Context,data:Data|undefined){
  if(!data||data.tenantId!==actor.tenantId||data.type!=='leader'||actor.treeRoot&&data.rootLeaderId!==actor.treeRoot)
    throw new HttpsError('not-found','Liderança não encontrada no escopo autorizado.');
  return data;
}
async function leader(db:Firestore,tx:Transaction,actor:Context,id:string,contacts=false){
  const [source,profile]=await tx.getAll(db.doc(`sources/${id}`),actor.root.collection('leaderProfiles').doc(id),
    {fieldMask:contacts?undefined:basicFields.concat(['revision','officeDeclared','partyDeclared','uf','municipalityCodeDeclared','municipalityNameDeclared','updatedAt','scopeVersion','sourceTenantId','sourceRootLeaderId'])});
  const data=scope(actor,source.data()),metadata=profile.data()??{};profileScope(data,metadata);
  return {source:data,profile:metadata,ref:source.ref};
}
export {leader as readPoliticalLeader};
function profileScope(source:Data,profile:Data){
  if(Object.keys(profile).length&&(profile.scopeVersion!==1||profile.sourceTenantId!==source.tenantId||profile.sourceRootLeaderId!==(source.rootLeaderId??null)))
    throw new HttpsError('failed-precondition','O vínculo territorial do perfil precisa de revisão.');
}
const directory=(id:string,source:Data,profile:Data)=>{profileScope(source,profile);return {id,name:typeof source.name==='string'?source.name:'',active:source.active===true,
  revision:profile.revision??0,officeDeclared:profile.officeDeclared??null,partyDeclared:profile.partyDeclared??null,
  uf:profile.uf??null,municipalityCodeDeclared:profile.municipalityCodeDeclared??null,municipalityNameDeclared:profile.municipalityNameDeclared??null,
  provenance:'CABINET_DECLARATION',updatedAt:profile.updatedAt?.toDate?.().toISOString()??null};};
const reception=(item:ReturnType<typeof directory>)=>({id:item.id,name:item.name,officeDeclared:item.officeDeclared,uf:item.uf,
  municipalityNameDeclared:item.municipalityNameDeclared,scheduledAt:null,attendanceState:null});

/** C07 never changes an existing source's tenant or tree. C02 activation remains separate. */
export async function handleMandatoPolitical(db:Firestore,uid:string|undefined,input:unknown,enabled=false,photos=leaderPhotoStore){
  if(!enabled)throw new HttpsError('failed-precondition','Território indisponível.',{reason:'POLICY_UNAVAILABLE'});
  assertCredentialFirestoreProject(db);
  try{
    if(!input||typeof input!=='object'||Array.isArray(input))fail('INVALID_REQUEST');
    const q=input as Data;
    if(receptionActions.includes(q.action))return await handleMandatoReception(db,uid,input);
    const fields:Record<string,string[]>={listLeaders:['afterId','limit','active','officeDeclared','partyDeclared','uf','municipalityCodeDeclared','municipalityCodes'],
      createLeader:['operationId','fields'],getLeader:['leaderId'],getLeaderContacts:['leaderId'],saveLeader:['leaderId','operationId','expectedRevision','fields'],
      addLeaderNote:['leaderId','operationId','expectedRevision','body','photo'],
      editLeaderNote:['leaderId','operationId','expectedRevision','noteId','body'],
      removeLeaderNote:['leaderId','operationId','expectedRevision','noteId'],
      listLeaderPhotos:['leaderId','afterId','limit'],getLeaderPhoto:['leaderId','noteId'],listLeaderNotes:['leaderId','afterId','limit'],
      getReceptionLeader:['leaderId'],listReception:['afterId','limit'],createAttendance:['leaderId','operationId','kind'],
      listAttendance:['afterId','limit'],inspectOperation:['operationId']};
    if(q.version!==1||typeof q.action!=='string'||!Object.hasOwn(fields,q.action)||Object.keys(q).some(key=>!['version','action',...fields[q.action]].includes(key)))fail('INVALID_REQUEST');
    if(q.leaderId!==undefined&&!isCursorDocumentId(q.leaderId)||q.operationId!==undefined&&(typeof q.operationId!=='string'||!uuid.test(q.operationId)))fail('INVALID_REQUEST');
    const writes=['createLeader','saveLeader','editLeaderNote','removeLeaderNote','addLeaderNote','createAttendance'].includes(q.action),limit=q.limit??20;
    if(!Number.isInteger(limit)||limit<1||limit>20||q.afterId!==undefined&&!isCursorDocumentId(q.afterId))fail('INVALID_REQUEST');
    if(writes&&!q.operationId||['saveLeader','editLeaderNote','removeLeaderNote','addLeaderNote'].includes(q.action)&&!revision(q.expectedRevision))fail('INVALID_REQUEST');
    if(!['listLeaders','listReception','listAttendance','inspectOperation','createLeader'].includes(q.action)&&!q.leaderId)fail('INVALID_REQUEST');
    if(q.action==='inspectOperation'&&!q.operationId)fail('INVALID_REQUEST');
    const permission:Record<string,MandatoPermission>={createLeader:'politica.liderancas.write',listLeaders:'politica.liderancas.read',getLeader:'politica.liderancas.read',
      editLeaderNote:'politica.liderancas.write',removeLeaderNote:'politica.liderancas.write',
      listLeaderPhotos:'politica.liderancas.read',getLeaderPhoto:'politica.liderancas.read',
      getLeaderContacts:'politica.liderancas.write',saveLeader:'politica.liderancas.write',addLeaderNote:'politica.liderancas.write',listLeaderNotes:'politica.liderancas.read',
      getReceptionLeader:'politica.recepcao.read',listReception:'politica.recepcao.read',createAttendance:'politica.atendimentos.create',listAttendance:'politica.recepcao.read'};
    let payload:Data={};
    if(q.action==='saveLeader'||q.action==='createLeader'){
      payload=validatePoliticalLeaderFields(q.fields);
    }
    if(['editLeaderNote','removeLeaderNote','getLeaderPhoto'].includes(q.action)){
      if(typeof q.noteId!=='string'||!/^[a-f0-9]{64}$/.test(q.noteId))fail('INVALID_REQUEST');
      payload={noteId:q.noteId,...(q.action==='editLeaderNote'?{body:text(q.body,5000)}:{})};
    }
    const photo=q.action==='addLeaderNote' && q.photo!==undefined ? decodeLeaderPhoto(q.photo) : null;
    if(q.action==='addLeaderNote')payload={body:photo && q.body===''?'':text(q.body,5000),...(photo?{photoHash:photo.hash}:{})};
    if(q.action==='createAttendance'){if(!['meeting','visit','delivery'].includes(q.kind))fail('INVALID_REQUEST');payload={kind:q.kind};}
    if(q.action==='listLeaders'){
      if(q.active!==undefined&&typeof q.active!=='boolean'||q.officeDeclared!==undefined&&!['mayor','vice_mayor','councillor','deputy','community','other'].includes(q.officeDeclared)||q.partyDeclared!==undefined&&(typeof q.partyDeclared!=='string'||!/^[A-Z0-9.-]{1,20}$/.test(q.partyDeclared))||
        q.uf!==undefined&&!Object.values(stateByIbgeCode).includes(q.uf)||
        q.municipalityCodeDeclared!==undefined&&(typeof q.municipalityCodeDeclared!=='string'||!/^\d{7}$/.test(q.municipalityCodeDeclared))||
        q.municipalityCodes!==undefined&&(!Array.isArray(q.municipalityCodes)||q.municipalityCodes.length>50||q.municipalityCodes.some(code=>typeof code!=='string'||!/^\d{7}$/.test(code))))fail('INVALID_REQUEST');
    }
    const photoPath=(tenant:string,id:string)=>`mandato-leaders/${tenant}/${q.leaderId}/${id}`;
    if(q.action==='getLeaderPhoto'){
      const ref=await db.runTransaction(async tx=>{
        const actor=await politicalContext(db,tx,uid);
        assertMandatoAction(actor.actor,permission[q.action],actor.tenantId);
        await leader(db,tx,actor,q.leaderId);
        const doc=await tx.get(actor.root.collection('leaderProfiles').doc(q.leaderId).collection('photos').doc(q.noteId));
        const generation=doc.get('generation');
        if(typeof generation!=='string'||!/^\d+$/.test(generation))throw new HttpsError('not-found','Foto indisponível.');
        return {path:photoPath(actor.tenantId,q.noteId),generation};
      });
      return {version:1,noteId:q.noteId,base64:await photos.read(ref.path,ref.generation)};
    }
    // Storage writes stay outside the retried transaction. Recheck authority and revision at commit.
    let upload:{tenant:string;generation:string}|undefined;
    if(photo){
      const reserved=await db.runTransaction(async tx=>{
        const actor=await politicalContext(db,tx,uid);
        assertMandatoAction(actor.actor,permission[q.action],actor.tenantId);
        const {profile}=await leader(db,tx,actor,q.leaderId);
        const receipt=(await tx.get(actor.root.collection('operators').doc(actor.uid).collection('operations').doc(q.operationId))).data();
        if(receipt){
          if(receipt.requestHash!==sha([q.action,q.leaderId,q.expectedRevision,payload]))fail('IDEMPOTENCY_CONFLICT');
          return {result:receipt.result};
        }
        if((profile.revision??0)!==q.expectedRevision)fail('REVISION_CONFLICT');
        return {tenant:actor.tenantId,path:photoPath(actor.tenantId,sha([actor.uid,q.operationId]))};
      });
      if('result' in reserved)return reserved.result;
      upload={tenant:reserved.tenant,generation:await photos.put(reserved.path,photo.bytes,photo.hash)};
    }
    const outcome=await db.runTransaction(async tx=>{
      const actor=await politicalContext(db,tx,uid);
      const finish=(result:Data,removedGeneration?:string)=>removedGeneration
        ? {cleanup:{path:photoPath(actor.tenantId,result.recordId),generation:removedGeneration},result}
        : result;
      const operations=actor.root.collection('operators').doc(actor.uid).collection('operations');
      if(q.action==='inspectOperation'){
        const receipt=(await tx.get(operations.doc(q.operationId))).data();
        if(!receipt)return {version:1,operationId:q.operationId,status:'unknown'};
        assertMandatoAction(actor.actor,receipt.permission,actor.tenantId);
        const current=await leader(db,tx,actor,receipt.leaderId);
        if(['politica.atendimentos.create','politica.recepcao.manage'].includes(receipt.permission)){
          const attendance=await tx.get(actor.root.collection('attendances').doc(receipt.result.resourceId));
          if(!attendance.exists||attendance.get('leaderId')!==receipt.leaderId||attendance.get('rootLeaderId')!==(current.source.rootLeaderId??null))throw new HttpsError('not-found','Atendimento não encontrado no escopo autorizado.');
        }
        return finish(receipt.result,receipt.removedGeneration);
      }
      assertMandatoAction(actor.actor,permission[q.action],actor.tenantId);
      if(q.action==='listLeaders'||q.action==='listReception'){
        const active=q.action==='listReception'?true:q.active??true;
        if(q.afterId){const anchor=(await leader(db,tx,actor,q.afterId)).source;if(anchor.active!==active)fail('INVALID_REQUEST');}
        let query=db.collection('sources').where('tenantId','==',actor.tenantId).where('type','==','leader').where('active','==',active);
        if(actor.treeRoot)query=query.where('rootLeaderId','==',actor.treeRoot);
        query=query.orderBy(FieldPath.documentId());if(q.afterId)query=query.startAfter(q.afterId);
        const sources=await tx.get(query.select(...basicFields).limit(101)),window=sources.docs.slice(0,100);
        const profiles=window.length?await tx.getAll(...window.map(doc=>actor.root.collection('leaderProfiles').doc(doc.id))):[];
        const matches=window.map((doc,index)=>directory(doc.id,scope(actor,doc.data()),profiles[index].data()??{})).filter(item=>
          q.action==='listReception'||(!q.officeDeclared||item.officeDeclared===q.officeDeclared)&&(!q.partyDeclared||item.partyDeclared===q.partyDeclared)&&(!q.uf||item.uf===q.uf)&&(!q.municipalityCodeDeclared||item.municipalityCodeDeclared===q.municipalityCodeDeclared)&&(!q.municipalityCodes?.length||q.municipalityCodes.includes(item.municipalityCodeDeclared)));
        const items=matches.slice(0,limit),more=matches.length>limit||sources.size>100;
        const next=more?(items.length===limit?items[items.length-1].id:window[window.length-1].id):null;
        return {version:1,items:q.action==='listReception'?items.map(reception):items,nextAfterId:next,total:null,scanned:window.length,filterScope:'SCAN_WINDOW'};
      }
      if(q.action==='listAttendance'){
        const collection=actor.root.collection('attendances');let query=collection.orderBy('createdAt','desc');
        if(actor.treeRoot)query=query.where('rootLeaderId','==',actor.treeRoot);
        if(q.afterId){
          const anchor=await tx.get(collection.doc(q.afterId));
          if(!anchor.exists||actor.treeRoot&&anchor.get('rootLeaderId')!==actor.treeRoot)fail('INVALID_REQUEST');
          const current=await leader(db,tx,actor,anchor.get('leaderId'));
          if(anchor.get('rootLeaderId')!==(current.source.rootLeaderId??null))fail('INVALID_REQUEST');
          query=query.startAfter(anchor);
        }
        const result=await tx.get(query.limit(limit+1)),docs=result.docs.slice(0,limit);
        for(const doc of docs){
          const current=await leader(db,tx,actor,doc.get('leaderId'));
          if((current.source.rootLeaderId??null)!==doc.get('rootLeaderId'))throw new HttpsError('failed-precondition','O vínculo territorial do atendimento precisa de revisão.');
        }
        return {version:1,items:docs.map(doc=>({id:doc.id,leaderId:doc.get('leaderId'),name:doc.get('name'),kind:doc.get('kind'),state:doc.get('state'),revision:doc.get('revision')??1,createdAt:doc.get('createdAt').toDate().toISOString(),updatedAt:(doc.get('updatedAt')??doc.get('createdAt')).toDate().toISOString()})),nextAfterId:result.size>limit?docs[docs.length-1].id:null};
      }
      if(q.action==='createLeader'){
        const id=sha([actor.tenantId,actor.uid,q.operationId]),sourceRef=db.doc(`sources/${id}`),profileRef=actor.root.collection('leaderProfiles').doc(id),operation=operations.doc(q.operationId);
        const [source,metadata,old]=await tx.getAll(sourceRef,profileRef,operation),receipt=old.data(),requestHash=sha([q.action,payload]);
        if(receipt){if(receipt.requestHash!==requestHash)fail('IDEMPOTENCY_CONFLICT');await leader(db,tx,actor,id);return receipt.result;}
        if(source.exists||metadata.exists)fail('REVISION_CONFLICT');
        const now=Timestamp.now(),rootLeaderId=actor.treeRoot??id,{name,active,phone,email,...details}=payload;
        const result={version:1,status:'completed',operationId:q.operationId,resourceId:id,recordId:id,revision:1};
        tx.create(sourceRef,{tenantId:actor.tenantId,type:'leader',name,active,rootLeaderId,...(phone?{phone}:{}),...(email?{email}:{}),createdAt:now,createdBy:actor.uid});
        tx.create(profileRef,{...details,scopeVersion:1,sourceTenantId:actor.tenantId,sourceRootLeaderId:rootLeaderId,revision:1,updatedAt:now,updatedBy:actor.uid});
        tx.create(operation,{requestHash,result,leaderId:id,permission:'politica.liderancas.write',createdAt:now});
        tx.create(actor.root.collection('audit').doc(sha([actor.uid,q.operationId])),{action:q.action,leaderId:id,revision:1,actorUid:actor.uid,createdAt:now});
        return result;
      }
      const sourceRef=db.doc(`sources/${q.leaderId}`),source=(await tx.getAll(sourceRef,{fieldMask:basicFields.concat(q.action==='getLeaderContacts'?['phone','email']:[])}))[0];
      const savedSource=source.data();
      scope(actor,savedSource);
      const profileRef=actor.root.collection('leaderProfiles').doc(q.leaderId),profile=(await tx.get(profileRef)).data()??{};
      profileScope(savedSource!,profile);
      if(q.action==='getLeader')return {version:1,...directory(q.leaderId,savedSource!,profile),contactsAvailable:actor.actor.permissions.includes('politica.liderancas.write'),financialDataAvailable:false,...(profile.intakeReviewRequired===true?{intakeReviewRequired:true}:{})};
      if(q.action==='getReceptionLeader'){
        if(savedSource?.active!==true)throw new HttpsError('not-found','Liderança ativa não encontrada no escopo autorizado.');
        return {version:1,...reception(directory(q.leaderId,savedSource!,profile))};
      }
      if(q.action==='getLeaderContacts')return {version:1,leaderId:q.leaderId,phone:typeof savedSource?.phone==='string'?savedSource.phone.slice(0,30):null,email:typeof savedSource?.email==='string'?savedSource.email.slice(0,254):null,verification:'DECLARED'};
      if(q.action==='listLeaderPhotos'){
        const collection=profileRef.collection('photos');
        let query=collection.orderBy('createdAt','desc');
        if(q.afterId){const anchor=await tx.get(collection.doc(q.afterId));if(!anchor.exists)fail('INVALID_REQUEST');query=query.startAfter(anchor);}
        const result=await tx.get(query.limit(limit+1)),docs=result.docs.slice(0,limit);
        return {version:1,total:(await tx.get(collection.count())).data().count,items:docs.map(doc=>({id:doc.id,createdAt:doc.get('createdAt').toDate().toISOString()})),nextAfterId:result.size>limit?docs.at(-1)!.id:null};
      }
      if(q.action==='listLeaderNotes'){
        let query=profileRef.collection('notes').orderBy('createdAt','desc');
        if(q.afterId){const anchor=await tx.get(profileRef.collection('notes').doc(q.afterId));if(!anchor.exists)fail('INVALID_REQUEST');query=query.startAfter(anchor);}
        const result=await tx.get(query.limit(limit+1)),docs=result.docs.slice(0,limit);
        return {version:1,items:docs.map(doc=>({id:doc.id,body:doc.get('body'),hasPhoto:doc.get('hasPhoto')===true,revision:doc.get('revision'),createdAt:doc.get('createdAt').toDate().toISOString()})),nextAfterId:result.size>limit?docs[docs.length-1].id:null};
      }
      const operation=operations.doc(q.operationId),receipt=(await tx.get(operation)).data();
      const requestHash=sha([q.action,q.leaderId,q.expectedRevision??null,payload]);
      if(receipt){
        if(receipt.requestHash!==requestHash)fail('IDEMPOTENCY_CONFLICT');
        if(q.action==='createAttendance'){
          const attendance=await tx.get(actor.root.collection('attendances').doc(receipt.result.resourceId));
          if(!attendance.exists||attendance.get('leaderId')!==q.leaderId||attendance.get('rootLeaderId')!==(savedSource!.rootLeaderId??null))throw new HttpsError('not-found','Atendimento não encontrado no escopo autorizado.');
        }
        return finish(receipt.result,receipt.removedGeneration);
      }
      if(q.action!=='createAttendance'&&(profile.revision??0)!==q.expectedRevision)fail('REVISION_CONFLICT');
      if(q.action==='createAttendance'&&savedSource?.active!==true)throw new HttpsError('failed-precondition','Liderança inativa.');
      const next=q.action==='createAttendance'?1:q.expectedRevision+1,now=Timestamp.now();
      const sourceScope={scopeVersion:1,sourceTenantId:actor.tenantId,sourceRootLeaderId:savedSource!.rootLeaderId??null};
      let removedGeneration:string|undefined;
      const recordId=q.action==='saveLeader'?q.leaderId:q.noteId??sha([actor.uid,q.operationId]);
      const result={version:1,status:'completed',operationId:q.operationId,resourceId:q.action==='createAttendance'?recordId:q.leaderId,recordId,revision:next};
      if(q.action==='saveLeader'){
        const {name,active,phone,email,...metadata}=payload;
        const update={name,active,...(Object.hasOwn(payload,'phone')?{phone}:{}),...(Object.hasOwn(payload,'email')?{email}:{})};
        tx.update(sourceRef,update);
        tx.set(profileRef,{...metadata,...sourceScope,revision:next,updatedAt:now,updatedBy:actor.uid});
      }else if(q.action==='addLeaderNote'){
        tx.set(profileRef,{...sourceScope,revision:next,updatedAt:now},{merge:true});
        if(upload){
          if(upload.tenant!==actor.tenantId)fail('ACTION_FORBIDDEN');
          tx.create(profileRef.collection('photos').doc(recordId),{generation:upload.generation,createdAt:now});
        }
        tx.create(profileRef.collection('notes').doc(recordId),{body:payload.body,hasPhoto:!!upload,revision:next,createdAt:now,createdBy:actor.uid});
      }else if(q.action==='editLeaderNote'||q.action==='removeLeaderNote'){
        const ref=profileRef.collection('notes').doc(recordId),note=await tx.get(ref);
        if(!note.exists)throw new HttpsError('not-found','Anotação indisponível.');
        if(q.action==='editLeaderNote'){
          tx.update(ref,{body:payload.body,revision:next,updatedAt:now,updatedBy:actor.uid});
        }else{
          if(note.get('hasPhoto')){
            const photoRef=profileRef.collection('photos').doc(recordId);
            removedGeneration=(await tx.get(photoRef)).get('generation');
            tx.delete(photoRef);
          }
          tx.delete(ref);
        }
        tx.set(profileRef,{...sourceScope,revision:next,updatedAt:now},{merge:true});
      }else tx.create(actor.root.collection('attendances').doc(recordId),{leaderId:q.leaderId,name:savedSource!.name,kind:payload.kind,state:'waiting',revision:1,rootLeaderId:savedSource!.rootLeaderId??null,createdAt:now,createdBy:actor.uid});
      if(q.action==='createAttendance')tx.create(profileRef.collection('attendanceHistory').doc(recordId),{tenantId:actor.tenantId,leaderId:q.leaderId,sourceRootLeaderId:savedSource!.rootLeaderId??null,attendanceId:recordId,fromState:null,toState:'waiting',reason:null,revision:1,createdAt:now,createdBy:actor.uid});
      tx.create(operation,{requestHash,result,...(removedGeneration?{removedGeneration}:{}),leaderId:q.leaderId,permission:permission[q.action],createdAt:now});
      tx.create(actor.root.collection('audit').doc(sha([actor.uid,q.operationId])),{action:q.action,leaderId:q.leaderId,revision:next,actorUid:actor.uid,createdAt:now});
      return finish(result,removedGeneration);
    });
    if('cleanup' in outcome){
      await photos.remove(outcome.cleanup.path,outcome.cleanup.generation);
      return outcome.result;
    }
    return outcome;
  }catch(error){
    if(error instanceof HttpsError)throw error;
    if(error instanceof MandatoPolicyError){const reason=error.reason;throw new HttpsError(reason==='AUTH_REQUIRED'?'unauthenticated':reason==='INVALID_REQUEST'?'invalid-argument':
      ['REVISION_CONFLICT','IDEMPOTENCY_CONFLICT'].includes(reason)?'aborted':reason==='ACTION_FORBIDDEN'?'permission-denied':'failed-precondition',error.message,{reason});}
    throw new HttpsError('unavailable','Operação territorial indisponível. Confira o recibo antes de repetir uma gravação.');
  }
}
