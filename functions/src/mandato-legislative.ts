import {legislativeSourceCatalog} from './mandato-legislative-sources';
import {listLegislativeRecipients} from './mandato-legislative-recipients';
import {handleLegislativeInterests} from './mandato-legislative-interests';
import {createHash} from 'node:crypto';
import {FieldPath,Timestamp,type Firestore} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {assertCredentialFirestoreProject} from './integration-credentials';
import {MandatoPolicyError} from './mandato-policy';
import {handleLegislativeMonitor,type MonitorCollector} from './mandato-legislative-monitors';
import {readLegislativeProduction,type ProductionRequest} from './mandato-legislative-production';
import {legislativeContext} from './mandato-legislative-context';
import {isCursorDocumentId} from './mandato-page-cursor';

type Data=Record<string,any>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const states=['draft','review','ready','archived'];
const invalid=():never=>{throw new MandatoPolicyError('INVALID_REQUEST');};
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const revision=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<Number.MAX_SAFE_INTEGER;
const text=(value:unknown,max:number)=>{if(typeof value!=='string'||!value.trim()||value.length>max)invalid();return (value as string).trim();};

function project(id:string,data:Data){
  if(!revision(data.revision)||data.revision<1||typeof data.title!=='string'||typeof data.body!=='string'||!states.includes(data.status))
    throw new HttpsError('failed-precondition','Versão da minuta indisponível.');
  return {version:1 as const,kind:'INTERNAL_DRAFT' as const,id,revision:data.revision,title:data.title,
    body:data.body,status:data.status,researchId:data.researchId??null,evidenceIds:data.evidenceIds??[],
    updatedAt:data.updatedAt instanceof Timestamp?data.updatedAt.toDate().toISOString():null,
    officialReference:data.officialReference??null,officialProtocol:null,notice:'Minuta interna. Não confirma protocolo, publicação ou autoria de proposição oficial.'};
}

/** Additive C06 contract; activation is server-owned and defaults to disabled. */
export async function handleMandatoLegislative(db:Firestore,uid:string|undefined,input:unknown,enabled=false,collector?:MonitorCollector,expectedTenantId?:string,productionRequest?:ProductionRequest){
  if(!enabled)throw new HttpsError('failed-precondition','Legislativo indisponível.',{reason:'POLICY_UNAVAILABLE'});
  assertCredentialFirestoreProject(db);
  try{
    if(!input||typeof input!=='object'||Array.isArray(input))invalid();
    const q=input as Data;
    if(q.action==='listMonitorSources'){
      if(q.version!==1||Object.keys(q).some(key=>!['version','action'].includes(key)))invalid();
      await db.runTransaction(tx=>legislativeContext(db,tx,uid,'legislativo.monitores.manage'),{readOnly:true});
      return legislativeSourceCatalog();
    }
    if(q.action==='listMonitorRecipients') return await listLegislativeRecipients(db,uid,q);
    if(['listInterests','getInterest','saveInterest'].includes(q.action)) return await handleLegislativeInterests(db,uid,q);
    if(q.action==='getProduction')return await readLegislativeProduction(db,uid,q,productionRequest);
    if(['saveMonitor','getMonitor','listMonitors','runMonitor','listMonitorEvents'].includes(q.action))
      return await handleLegislativeMonitor(db,uid,q,collector,expectedTenantId);
    const fields:Record<string,string[]>={
      saveDraft:['draftId','operationId','expectedRevision','title','body','status','researchId','evidenceIds','officialReference'],
      getDraft:['draftId'],getDraftVersion:['draftId','revision'],listDrafts:['afterId','limit','status'],
      listDraftVersions:['draftId','beforeRevision','limit'],inspectOperation:['operationId'],
    };
    if(q.version!==1||typeof q.action!=='string'||!Object.hasOwn(fields,q.action)||
      Object.keys(q).some(key=>!['version','action',...fields[q.action]].includes(key)))invalid();
    if(q.draftId!==undefined&&(typeof q.draftId!=='string'||!uuid.test(q.draftId)))invalid();
    if(q.operationId!==undefined&&(typeof q.operationId!=='string'||!uuid.test(q.operationId)))invalid();
    if(['saveDraft','getDraft','getDraftVersion','listDraftVersions'].includes(q.action)&&!q.draftId)invalid();
    if(q.action==='inspectOperation'&&!q.operationId)invalid();
    if(q.status!==undefined&&!states.includes(q.status))invalid();
    const limit=q.limit??20;
    if(!Number.isInteger(limit)||limit<1||limit>20)invalid();
    const writing=q.action==='saveDraft';
    let payload:Data|undefined;
    if(writing){
      if(!q.operationId||!revision(q.expectedRevision)||!states.includes(q.status))invalid();
      const researchId=q.researchId===undefined?null:q.researchId;
      if(researchId!==null&&!isCursorDocumentId(researchId))invalid();
      const evidenceIds=q.evidenceIds??[];
      if(!Array.isArray(evidenceIds)||evidenceIds.length>30||new Set(evidenceIds).size!==evidenceIds.length||
        evidenceIds.some(id=>typeof id!=='string'||!/^[-\w]{1,100}$/.test(id))||evidenceIds.length&&!researchId)invalid();
      payload={title:text(q.title,200),body:text(q.body,50000),status:q.status,researchId,evidenceIds:[...evidenceIds].sort()};
      if(q.officialReference!==undefined){
        const ref=q.officialReference;
        if(ref!==null&&(!ref||typeof ref!=='object'||Array.isArray(ref)||Object.keys(ref).some(key=>!['house','id','confirmed'].includes(key))||
          !['camara','senado'].includes(ref.house)||typeof ref.id!=='string'||!/^[1-9]\d{0,17}$/.test(ref.id)||ref.confirmed!==true))invalid();
        payload.officialReference=ref===null?null:{house:ref.house,id:ref.id};
      }
    }
    return await db.runTransaction(async tx=>{
      const actor=await legislativeContext(db,tx,uid,writing?'legislativo.minutas.write':'legislativo.proposicoes.read');
      const drafts=actor.root.collection('drafts');
      const operations=actor.root.collection('operators').doc(actor.uid).collection('operations');
      if(q.action==='inspectOperation'){
        const receipt=(await tx.get(operations.doc(q.operationId))).data();
        return receipt?.result??{version:1,operationId:q.operationId,status:receipt?.status==='processing'?'processing':'unknown'};
      }
      if(q.action==='listDrafts'){
        if(q.afterId!==undefined&&(typeof q.afterId!=='string'||!uuid.test(q.afterId)))invalid();
        if(q.afterId){const anchor=(await tx.get(drafts.doc(q.afterId))).data();if(!anchor||q.status&&anchor.status!==q.status)invalid();}
        let query=q.status?drafts.where('status','==',q.status):drafts;
        query=query.orderBy(FieldPath.documentId());if(q.afterId)query=query.startAfter(q.afterId);
        const result=await tx.get(query.limit(limit+1));
        const docs=result.docs.slice(0,limit);
        return {version:1,items:docs.map(doc=>{const {body:_,...item}=project(doc.id,doc.data());return item;}),nextAfterId:result.size>limit?docs[docs.length-1].id:null};
      }
      const ref=drafts.doc(q.draftId);
      const saved=(await tx.get(ref)).data();
      if(!writing){
        if(!saved)throw new HttpsError('not-found','Minuta não encontrada neste gabinete.');
        if(q.action==='getDraft')return project(ref.id,saved);
        if(q.action==='getDraftVersion'){
          if(!revision(q.revision)||q.revision<1)invalid();
          const historical=(await tx.get(ref.collection('versions').doc(String(q.revision)))).data();
          if(!historical)throw new HttpsError('not-found','Versão não encontrada neste gabinete.');
          return project(ref.id,historical);
        }
        if(q.beforeRevision!==undefined&&(!revision(q.beforeRevision)||q.beforeRevision<1||q.beforeRevision>saved.revision))invalid();
        let query=ref.collection('versions').orderBy('revision','desc');
        if(q.beforeRevision!==undefined)query=query.startAfter(q.beforeRevision);
        const result=await tx.get(query.limit(limit+1)),docs=result.docs.slice(0,limit);
        return {version:1,items:docs.map(doc=>project(ref.id,doc.data())),nextBeforeRevision:result.size>limit?docs[docs.length-1].data().revision:null};
      }
      const requestHash=hash([q.action,q.draftId,q.expectedRevision,payload]);
      const operation=operations.doc(q.operationId),receipt=(await tx.get(operation)).data();
      if(receipt){if(receipt.requestHash!==requestHash)throw new MandatoPolicyError('IDEMPOTENCY_CONFLICT');return receipt.result;}
      if((saved?.revision??0)!==q.expectedRevision)throw new MandatoPolicyError('REVISION_CONFLICT');
      if(payload!.researchId){
        const research=(await tx.get(db.doc(`legislativeResearchClients/${actor.tenantId}/searches/${payload!.researchId}`))).data();
        if(!research||payload!.evidenceIds.some((id:string)=>!research.rows?.some((row:Data)=>row.id===id)))
          throw new HttpsError('failed-precondition','Referências não localizadas na pesquisa deste gabinete.');
      }
      const next=q.expectedRevision+1,updatedAt=Timestamp.now();
      const reference=payload!.officialReference;
      const officialReference=reference===undefined?saved?.officialReference??null:reference===null?null:{
        ...reference,url:reference.house==='camara'?'https://www.camara.leg.br/propostas-legislativas/'+reference.id:'https://legis.senado.leg.br/dadosabertos/processo/'+reference.id,
        declaredBy:actor.uid,declaredAt:updatedAt.toDate().toISOString(),kind:'TEAM_DECLARED_REFERENCE'};
      const data={...payload,officialReference,revision:next,updatedAt,updatedBy:actor.uid};
      const result={version:1,operationId:q.operationId,status:'completed',resourceId:ref.id,revision:next,kind:'INTERNAL_DRAFT'};
      tx.set(ref,data);tx.create(ref.collection('versions').doc(String(next)),data);
      tx.create(operation,{requestHash,result,createdAt:updatedAt});
      tx.create(actor.root.collection('audit').doc(hash([actor.uid,q.operationId])),{actorUid:actor.uid,action:q.action,resourceId:ref.id,revision:next,status:payload!.status,createdAt:updatedAt});
      return result;
    });
  }catch(error){
    if(error instanceof HttpsError)throw error;
    if(error instanceof MandatoPolicyError){
      const reason=error.reason;
      const code=reason==='AUTH_REQUIRED'?'unauthenticated':reason==='INVALID_REQUEST'?'invalid-argument':
        ['REVISION_CONFLICT','IDEMPOTENCY_CONFLICT'].includes(reason)?'aborted':reason==='ACTION_FORBIDDEN'?'permission-denied':'failed-precondition';
      throw new HttpsError(code,error.message,{reason});
    }
    throw new HttpsError('unavailable','Legislativo indisponível. Consulte o recibo antes de repetir uma gravação.');
  }
}
