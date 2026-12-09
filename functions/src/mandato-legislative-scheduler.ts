import {createHash,randomUUID} from 'node:crypto';
import {Timestamp,type Firestore} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {legislativeContext} from './mandato-legislative-context';
import {handleMandatoLegislative} from './mandato-legislative';
import type {MonitorCollector} from './mandato-legislative-monitors';
import {isCursorDocumentId} from './mandato-page-cursor';
import {assertCredentialFirestoreProject} from './integration-credentials';
import {MandatoPolicyError} from './mandato-policy';

const interval=6*60*60*1000,leaseMs=10*60*1000;
const hash=(data:unknown)=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const operationId=(jobId:string,attempt:number)=>{
  const h=hash([jobId,attempt]);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
};

/** Only server-created, due schedules participate; saving enabled=true is the opt-in. */
export async function queueLegislativeMonitors(db:Firestore,enabled=false,now=Date.now()){
  if(!enabled)return {queued:0,skipped:0};
  assertCredentialFirestoreProject(db);
  const due=await db.collectionGroup('legislativeSchedules').where('enabled','==',true)
    .where('nextRunAt','<=',Timestamp.fromMillis(now)).orderBy('nextRunAt').limit(25).get();
  const outcomes=await Promise.all(due.docs.map(candidate=>db.runTransaction(async tx=>{
    const parts=candidate.ref.path.split('/');
    if(parts.length!==4||parts[0]!=='mandatoLegislative'||!isCursorDocumentId(parts[1]))return false;
    const current=await tx.get(candidate.ref),schedule=current.data();
    if(!schedule?.enabled||!schedule.nextRunAt?.toMillis||schedule.nextRunAt.toMillis()>now)return false;
    const tenantId=parts[1];
    if(!isCursorDocumentId(schedule.uid)||schedule.monitorId!==parts[3]||!Number.isSafeInteger(schedule.revision)||schedule.revision<1)return false;
    let authorized=true;
    try{const actor=await legislativeContext(db,tx,schedule.uid,'legislativo.monitores.manage');authorized=actor.tenantId===tenantId;}
    catch(error){if(!(error instanceof MandatoPolicyError))throw error;authorized=false;}
    const monitor=(await tx.get(db.doc(`mandatoLegislative/${tenantId}/monitors/${schedule.monitorId}`))).data();
    if(!authorized||!monitor?.enabled||monitor.revision!==schedule.revision){
      tx.update(candidate.ref,{nextRunAt:Timestamp.fromMillis(now+interval),lastScheduleStatus:authorized?'configuration_changed':'owner_unavailable'});return false;
    }
    const jobId=hash([candidate.ref.path,schedule.revision,schedule.nextRunAt.toMillis()]);
    const job=db.collection('mandatoLegislativeJobs').doc(jobId),existing=await tx.get(job);
    if(!existing.exists)tx.create(job,{version:1,tenantId,uid:schedule.uid,monitorId:schedule.monitorId,revision:schedule.revision,
      status:'queued',attempts:0,nextAttemptAt:Timestamp.fromMillis(now),createdAt:Timestamp.fromMillis(now)});
    tx.update(candidate.ref,{nextRunAt:Timestamp.fromMillis(now+interval),lastJobId:jobId,lastScheduleStatus:'queued'});
    return !existing.exists;
  })));
  return {queued:outcomes.filter(Boolean).length,skipped:outcomes.filter(value=>!value).length};
}

/** Retries reconcile the same operation after a timeout; actual failures get at most three attempts. */
export async function processLegislativeMonitorJob(db:Firestore,jobId:string,enabled=false,collect?:MonitorCollector){
  if(!enabled)return {status:'disabled'};
  if(!/^[a-f0-9]{64}$/.test(jobId))throw new HttpsError('invalid-argument','Job inválido.');
  assertCredentialFirestoreProject(db);
  const ref=db.collection('mandatoLegislativeJobs').doc(jobId),token=randomUUID();
  const reserved=await db.runTransaction(async tx=>{
    const saved=(await tx.get(ref)).data();
    if(!saved||['completed','partial','failed','cancelled'].includes(saved.status))return {output:saved?.status??'missing'};
    if(saved.version!==1||!isCursorDocumentId(saved.tenantId)||!isCursorDocumentId(saved.uid)||!isCursorDocumentId(saved.monitorId)||!Number.isSafeInteger(saved.revision)||saved.revision<1||
      !Number.isSafeInteger(saved.attempts)||saved.attempts<0||saved.attempts>3){
      tx.update(ref,{status:'cancelled',reason:'INVALID_JOB'});return {output:'cancelled'};
    }
    if(!['queued','processing'].includes(saved.status))throw new HttpsError('failed-precondition','Estado de job inválido.');
    if(saved.lease?.until?.toMillis()>Date.now()||saved.nextAttemptAt?.toMillis()>Date.now())
      throw new HttpsError('aborted','Job em andamento ou aguardando nova tentativa.');
    const attempts=saved.status==='processing'?saved.attempts:(saved.attempts??0)+1;
    if(attempts>3){tx.update(ref,{status:'failed',reason:'RETRY_LIMIT'});return {output:'failed'};}
    const operation=saved.status==='processing'?saved.operationId:operationId(jobId,attempts);
    tx.update(ref,{status:'processing',attempts,operationId:operation,lease:{token,until:Timestamp.fromMillis(Date.now()+leaseMs)}});
    return {job:{uid:saved.uid,tenantId:saved.tenantId,monitorId:saved.monitorId,revision:saved.revision,attempts,operationId:operation}};
  });
  if('output' in reserved)return {status:reserved.output};
  const job=reserved.job!;
  let partialResult:Record<string,unknown>|undefined;
  try{
    const result=await handleMandatoLegislative(db,job.uid,{version:1,action:'runMonitor',monitorId:job.monitorId,
      operationId:job.operationId,expectedRevision:job.revision},true,collect,job.tenantId) as {status:string;coverage?:{status:string}[]};
    if(result.status==='failed')throw new HttpsError('unavailable','A tentativa anterior falhou.');
    if(result.status==='partial'&&result.coverage?.some(source=>source.status==='error')){
      partialResult=result;throw new HttpsError('unavailable','Consulta parcial com fonte indisponível.');
    }
    const status=result.status==='partial'?'partial':'completed';
    await db.runTransaction(async tx=>{
      const current=(await tx.get(ref)).data();
      if(current?.lease?.token!==token||current.lease.until.toMillis()<=Date.now())throw new HttpsError('aborted','A posse do job mudou.');
      tx.update(ref,{status,lease:null,completedAt:Timestamp.now(),result});
    });
    return {status};
  }catch(error){
    const code=error instanceof HttpsError?error.code:'unavailable';
    const reason=error instanceof HttpsError?(error.details as {reason?:string}|undefined)?.reason:undefined;
    const terminal=['permission-denied','unauthenticated','failed-precondition','invalid-argument','not-found'].includes(code)||reason==='REVISION_CONFLICT';
    const deferred=!terminal&&['aborted','resource-exhausted'].includes(code);
    const outcome=await db.runTransaction(async tx=>{
      const current=(await tx.get(ref)).data();
      if(current?.lease?.token!==token)return 'superseded';
      const retry=!terminal&&(deferred||job.attempts<3);
      const status=terminal?'cancelled':retry?'queued':partialResult?'partial':'failed';
      tx.update(ref,{status,lease:null,attempts:deferred?Math.max(0,job.attempts-1):job.attempts,
        ...(partialResult?{partialResult}:{}),
        nextAttemptAt:Timestamp.fromMillis(Date.now()+Math.min(job.attempts*60000,180000)),reason:terminal?'AUTH_OR_CONFIGURATION_CHANGED':deferred?'DEFERRED':'SOURCE_UNAVAILABLE'});
      return status;
    });
    if(outcome==='queued'||outcome==='superseded')throw new HttpsError('unavailable','Job aguardando conciliação ou nova tentativa.');
    return {status:outcome};
  }
}
