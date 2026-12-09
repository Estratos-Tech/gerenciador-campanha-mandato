import {createHash,randomUUID} from 'node:crypto';
import {FieldPath,Timestamp,type Firestore} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {MandatoPolicyError} from './mandato-policy';
import {legislativeContext} from './mandato-legislative-context';
import {researchTopic} from './legislative-research';
import {officialUrl,topicInput} from './legislative-research-core';
import {writeLegislativeEvidence} from './mandato-legislative-evidence';
import {captureSourcePayloads} from './amendments-core';
export type MonitorCollector=typeof researchTopic;
type Data=Record<string,any>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hash=(data:unknown)=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const invalid=():never=>{throw new MandatoPolicyError('INVALID_REQUEST');};
const sources=[['camara','Câmara'],['senado','Senado / Congresso']] as const;
const wire=(id:string,d:Data)=>({version:1,id,kind:'TOPIC_MONITOR',topic:d.topic,enabled:d.enabled,revision:d.revision,
  baseline:d.baseline??{},lastRunAt:d.lastRunAt?.toDate?.().toISOString()??null,lastSources:d.lastSources??[],
  notice:'Pesquisa por tema; não comprova autoria, relatoria ou acompanhamento exaustivo de proposições.'});

export async function handleLegislativeMonitor(db:Firestore,uid:string|undefined,q:Data,collect:MonitorCollector=researchTopic,expectedTenantId?:string){
  const fields:Record<string,string[]>={saveMonitor:['monitorId','operationId','expectedRevision','topic','enabled'],getMonitor:['monitorId'],
    listMonitors:['afterId','limit'],runMonitor:['monitorId','operationId','expectedRevision'],listMonitorEvents:['monitorId','afterId','limit']};
  if(q.version!==1||!Object.hasOwn(fields,q.action)||Object.keys(q).some(key=>!['version','action',...fields[q.action]].includes(key)))invalid();
  if(q.action!=='listMonitors'&&(typeof q.monitorId!=='string'||!uuid.test(q.monitorId)))invalid();
  const writing=q.action==='saveMonitor'||q.action==='runMonitor',limit=q.limit??20;
  if(!Number.isInteger(limit)||limit<1||limit>20)invalid();
  if(writing&&(typeof q.operationId!=='string'||!uuid.test(q.operationId)||!Number.isSafeInteger(q.expectedRevision)||q.expectedRevision<0||q.expectedRevision>=Number.MAX_SAFE_INTEGER))invalid();
  let topic:string|undefined;
  if(q.action==='saveMonitor'){try{topic=topicInput(q.topic);}catch{invalid();}if(typeof q.enabled!=='boolean')invalid();}
  const digest=hash([q.action,q.monitorId,q.expectedRevision,topic??null,q.enabled??null]);
  const token=randomUUID();
  const reservation=await db.runTransaction(async tx=>{
    const actor=await legislativeContext(db,tx,uid,writing?'legislativo.monitores.manage':'legislativo.proposicoes.read');
    if(expectedTenantId&&actor.tenantId!==expectedTenantId)throw new MandatoPolicyError('ACTION_FORBIDDEN');
    const monitors=actor.root.collection('monitors');
    if(q.action==='listMonitors'){
      if(q.afterId!==undefined&&(!uuid.test(q.afterId)||!(await tx.get(monitors.doc(q.afterId))).exists))invalid();
      let query=monitors.orderBy(FieldPath.documentId());if(q.afterId)query=query.startAfter(q.afterId);
      const result=await tx.get(query.limit(limit+1)),docs=result.docs.slice(0,limit);
      return {output:{version:1,items:docs.map(doc=>wire(doc.id,doc.data())),nextAfterId:result.size>limit?docs[docs.length-1].id:null}};
    }
    const ref=monitors.doc(q.monitorId),saved=(await tx.get(ref)).data();
    if(q.action==='getMonitor'){
      if(!saved)throw new HttpsError('not-found','Monitor não encontrado neste gabinete.');
      const schedule=(await tx.get(actor.root.collection('legislativeSchedules').doc(ref.id))).data();
      let jobStatus:string|null=null;
      if(typeof schedule?.lastJobId==='string'&&/^[a-f0-9]{64}$/.test(schedule.lastJobId)){
        const job=(await tx.get(db.collection('mandatoLegislativeJobs').doc(schedule.lastJobId))).data();
        if(job?.tenantId===actor.tenantId&&job.monitorId===ref.id)jobStatus=job.status;
      }
      return {output:{...wire(ref.id,saved),schedule:{state:schedule?schedule.enabled?'scheduled':'disabled':'unconfigured',
        nextRunAt:schedule?.enabled?schedule.nextRunAt?.toDate?.().toISOString()??null:null,lastStatus:schedule?.lastScheduleStatus??null,jobStatus}}};
    }
    if(q.action==='listMonitorEvents'){
      if(!saved)throw new HttpsError('not-found','Monitor não encontrado neste gabinete.');
      if(q.afterId!==undefined&&(!/^\d{16}-[a-f0-9]{64}$/.test(q.afterId)||!(await tx.get(ref.collection('events').doc(q.afterId))).exists))invalid();
      let query=ref.collection('events').orderBy('sequence','desc');
      if(q.afterId)query=query.startAfter(await tx.get(ref.collection('events').doc(q.afterId)));
      const result=await tx.get(query.limit(limit+1)),docs=result.docs.slice(0,limit);
      return {output:{version:1,items:docs.map(doc=>({id:doc.id,...doc.data(),createdAt:doc.data().createdAt.toDate().toISOString()})),nextAfterId:result.size>limit?docs[docs.length-1].id:null}};
    }
    const operation=actor.root.collection('operators').doc(actor.uid).collection('operations').doc(q.operationId),receipt=(await tx.get(operation)).data();
    if(receipt){
      if(receipt.requestHash!==digest)throw new MandatoPolicyError('IDEMPOTENCY_CONFLICT');
      if(receipt.result)return {output:receipt.result};
      if(saved?.lease?.until?.toMillis()>Date.now())throw new HttpsError('aborted','Consulta em andamento. Consulte o recibo antes de repetir.');
    }
    if((saved?.revision??0)!==q.expectedRevision)throw new MandatoPolicyError('REVISION_CONFLICT');
    if(q.action==='saveMonitor'){
      const result={version:1,operationId:q.operationId,status:'completed',resourceId:ref.id,revision:q.expectedRevision+1,kind:'TOPIC_MONITOR'};
      tx.set(ref,{topic,enabled:q.enabled,revision:result.revision,baseline:{},lastSequence:saved?.lastSequence??0,updatedAt:Timestamp.now()});
      tx.set(actor.root.collection('legislativeSchedules').doc(ref.id),{uid:actor.uid,monitorId:ref.id,revision:result.revision,enabled:q.enabled,nextRunAt:Timestamp.now()});
      tx.create(operation,{requestHash:digest,result});
      tx.create(actor.root.collection('audit').doc(hash([actor.uid,q.operationId])),{action:q.action,actorUid:actor.uid,resourceId:ref.id,revision:result.revision,createdAt:Timestamp.now()});
      return {output:result};
    }
    if(!saved?.enabled)throw new HttpsError('failed-precondition','Monitor desativado ou ausente.');
    if(saved.lease?.until?.toMillis()>Date.now())throw new HttpsError('aborted','Consulta em andamento.');
    if(!receipt&&Date.now()-(saved.lastAttemptAt?.toMillis()??0)<60000)throw new HttpsError('resource-exhausted','Aguarde um minuto entre consultas.');
    tx.update(ref,{lease:{token,until:Timestamp.fromMillis(Date.now()+600000)},lastAttemptAt:Timestamp.now()});
    tx.set(operation,{requestHash:digest,status:'processing',leaseToken:token});
    return {work:{tenantId:actor.tenantId,root:actor.root.path,monitor:ref.path,operation:operation.path,topic:saved.topic}};
  });
  if('output' in reservation)return reservation.output;
  const work=reservation.work!;
  try{
    const captured=await captureSourcePayloads(()=>collect(work.topic));
    if(captured.error)throw captured.error;
    const snapshot=captured.result!;
    if(captured.payloads.reduce((sum,payload)=>sum+Buffer.byteLength(payload.payload,'utf8'),0)>3*1024*1024)
      throw new HttpsError('unavailable','Evidência bruta acima do limite desta consulta.');
    if(!snapshot||!Array.isArray(snapshot.rows)||!Array.isArray(snapshot.sources)||
      typeof snapshot.checkedAt!=='string'||!Number.isFinite(Date.parse(snapshot.checkedAt)))
      throw new HttpsError('unavailable','Retrato temático inválido.');
    return await db.runTransaction(async tx=>{
      const actor=await legislativeContext(db,tx,uid,'legislativo.monitores.manage');
      if(actor.tenantId!==work.tenantId)throw new MandatoPolicyError('ACTION_FORBIDDEN');
      const ref=db.doc(work.monitor),saved=(await tx.get(ref)).data();
      if(!saved?.enabled||saved.revision!==q.expectedRevision||saved.lease?.token!==token||saved.lease.until.toMillis()<=Date.now())
        throw new HttpsError('aborted','A configuração ou a posse da consulta mudou.');
      const baseline={...saved.baseline},selected:Data[]=[],coverage:Data[]=[];
      for(const [source,label] of sources){
        const matches=snapshot.sources.filter(item=>item.source===label),rows=snapshot.rows.filter(row=>row.source===label&&row.kind==='projeto');
        const complete=matches.length===1&&matches[0].status==='ok'&&rows.length<=100;
        coverage.push({source,status:complete?'ok':matches.length===1&&matches[0].status==='error'?'error':'partial',observed:rows.length,retained:Math.min(rows.length,100)});
        const seen=new Set<string>();
        for(const row of rows.slice(0,100)){
          const url=officialUrl(row.url);
          const parsed=url?new URL(url):null;
          const host=source==='camara'?'camara.leg.br':'senado.leg.br';
          if(!url||!parsed||!(parsed.hostname===host||parsed.hostname.endsWith('.'+host))||parsed.username||parsed.password||parsed.port||
            typeof row.id!=='string'||!new RegExp(`^${source}-\\d{1,18}$`).test(row.id)||seen.has(row.id)||
            typeof row.title!=='string'||!row.title.trim()||row.title.length>300||typeof row.summary!=='string'||row.summary.length>4000||
            typeof row.status!=='string'||row.status.length>500)throw new HttpsError('unavailable','Evidências oficiais inválidas, duplicadas ou acima do limite.');
          seen.add(row.id);
          const record={id:row.id,source:label,kind:'projeto',title:row.title,summary:row.summary,status:row.status,url};
          selected.push({key:hash([source,row.id]),source,complete,record,contentHash:hash(record)});
        }
      }
      const refs=selected.map(item=>ref.collection('records').doc(item.key));
      const previous=refs.length?await tx.getAll(...refs):[];
      const sequence=(saved.lastSequence??0)+1;
      if(!Number.isSafeInteger(sequence))throw new HttpsError('failed-precondition','Limite de versões do monitor atingido.');
      let events=0;
      const run=ref.collection('runs').doc(token);
      writeLegislativeEvidence(tx,run,captured.payloads,{checkedAt:snapshot.checkedAt,sources:snapshot.sources,limits:snapshot.limits});
      selected.forEach((item,index)=>{
        const old=previous[index].data(),confirmed=item.complete;
        if(confirmed&&baseline[item.source]&&old?.confirmedHash!==item.contentHash){
          events++;
          tx.create(ref.collection('events').doc(String(sequence).padStart(16,'0')+'-'+hash([item.key,item.contentHash,old?.confirmedHash??null])),
            {kind:old?.confirmedHash?'changed':'new',source:item.source,record:item.record,topic:work.topic,configRevision:saved.revision,evidenceRunId:token,sequence,observedAt:snapshot.checkedAt,createdAt:Timestamp.now()});
        }
        tx.set(refs[index],{...item.record,observedHash:item.contentHash,confirmedHash:confirmed?item.contentHash:old?.confirmedHash??null,evidenceRunId:token,checkedAt:snapshot.checkedAt});
      });
      for(const item of coverage)if(item.status==='ok')baseline[item.source]=true;
      const result={version:1,operationId:q.operationId,status:coverage.every(item=>item.status==='ok')?'completed':'partial',resourceId:ref.id,revision:saved.revision,events,coverage,checkedAt:snapshot.checkedAt,evidenceRunId:token};
      tx.update(ref,{baseline,lastSequence:sequence,lastRunAt:Timestamp.now(),lastSources:coverage,lease:null});
      tx.update(db.doc(work.operation),{status:'completed',result});return result;
    });
  }catch(error){
    await db.runTransaction(async tx=>{
      const ref=db.doc(work.monitor),[monitor,operation]=await tx.getAll(ref,db.doc(work.operation));
      const saved=monitor.data();
      if(saved?.lease?.token===token){
        tx.update(ref,{lease:null});
      }
      if(operation.get('status')==='processing'&&operation.get('leaseToken')===token){
        tx.update(db.doc(work.operation),{status:'failed',result:{version:1,operationId:q.operationId,status:'failed',resourceId:ref.id,revision:q.expectedRevision}});
      }
    }).catch(()=>undefined);
    throw error;
  }
}
