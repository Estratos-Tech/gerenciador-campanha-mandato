import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash,randomUUID} from 'node:crypto';
import {CallableRequest,HttpsError} from 'firebase-functions/v2/https';
import {info,error as logError} from 'firebase-functions/logger';

type Stage='received'|'profile'|'dispatch';
type Context={operationId:string;stage:Stage;tenantHash?:string};
type Fields=Record<string,unknown>;
type Dependencies={info:(event:string,fields:Fields)=>void;error:(event:string,fields:Fields)=>void;now:()=>number;id:()=>string};
const storage=new AsyncLocalStorage<Context>();
const defaults:Dependencies={info,error:logError,now:Date.now,id:randomUUID};
const actions=new Set(['compliance','parliamentarianCatalog','legislativeResearch','whatsappAssistant','reimbursements','amendments','syncContractRosterFromPlatform','getCampaignDashboardSummary','sendMissingChurchCompletionCampaign','sendManualMusicCommunication','music','saveCommunityNote','deleteCommunityNote','adminUpdatePerson','adminDeletePerson','adminReassignPeople']);
const amendmentActions=new Set(['state','context','save','sync','unifiedSearch','unifiedDetails','dossierTracking','programAlerts','programDetails','documents','documentDetail','sourcePayload','beneficiary','notifications']);
const httpsCodes=new Set(['ok','cancelled','unknown','invalid-argument','deadline-exceeded','not-found','already-exists','permission-denied','resource-exhausted','failed-precondition','aborted','out-of-range','unimplemented','internal','unavailable','data-loss','unauthenticated']);
const hash=(value:string)=>createHash('sha256').update(value).digest('hex').slice(0,20);

export function callableAuditId(){return storage.getStore()?.operationId;}
export function callableAuditStage(stage:Stage){const context=storage.getStore();if(context&&['received','profile','dispatch'].includes(stage))context.stage=stage;}
export function callableAuditScope(tenantId:unknown){const context=storage.getStore();if(context&&typeof tenantId==='string'&&tenantId.length<=128)context.tenantHash=hash(tenantId);}

/** Recognize only the known operator OAuth reauthentication failure; never return raw errors. */
export function runtimeReauthenticationRequired(cause:unknown):boolean {
  try {
    if(!cause||typeof cause!=='object')return false;
    const error=cause as {code?:unknown;details?:unknown;message?:unknown};
    if(error.code!==2&&error.code!=='2')return false;
    for(const candidate of [error.details,error.message]){
      if(typeof candidate!=='string')continue;
      const marker='Getting metadata from plugin failed with error: ',index=candidate.indexOf(marker);
      if(index<0)continue;
      const parsed=JSON.parse(candidate.slice(index+marker.length).split('\n')[0]);
      if(parsed?.error==='invalid_grant'&&parsed?.error_subtype==='invalid_rapt')return true;
    }
  } catch { /* Malformed diagnostics must not affect classification or expose their content. */ }
  return false;
}

/** Boundary logs intentionally never inspect payloads, tokens, headers, errors or results. */
export function auditCallable(endpoint:'createPerson',task:(request:CallableRequest<any>)=>Promise<any>,dependencies:Dependencies=defaults){
  return async(request:CallableRequest<any>)=>{
    const context:Context={operationId:dependencies.id(),stage:'received'},started=dependencies.now();
    const action=request.data?.action;
    const project=process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT;
    const common:Fields={operationId:context.operationId,endpoint,action:typeof action==='string'&&actions.has(action)?action:action===undefined?'create':'other',authenticated:!!request.auth,projectId:['campanha-ulissis-lima-hml','campanha-ulissis-lima'].includes(project||'')?project:'unknown'};
    if(typeof request.auth?.uid==='string')common.actorHash=hash(request.auth.uid);
    const clientId=request.data?.clientRequestId;
    if(typeof clientId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId))common.clientRequestId=clientId;
    if(action==='amendments')common.amendmentsAction=amendmentActions.has(request.data?.amendmentsAction)?request.data.amendmentsAction:'other';
    const emit=(event:string,fields:Fields,failed=false)=>{try{(failed?dependencies.error:dependencies.info)(event,{...common,eventName:event,...fields});}catch{/* Diagnostics must not alter the business result. */}};
    return storage.run(context,async()=>{
      emit('callable.started',{stage:context.stage});
      try{
        const result=await task(request);
        emit('callable.completed',{stage:context.stage,...(context.tenantHash?{tenantHash:context.tenantHash}:{}),durationMs:Math.max(0,dependencies.now()-started),status:'succeeded'});
        return result;
      }catch(cause){
        const code=cause&&typeof cause==='object'&&'code' in cause?(cause as {code?:unknown}).code:undefined;
        const expected=cause instanceof HttpsError;
        const backendPermission=!expected&&(code===7||code===16||code==='7'||code==='16');
        const reauthentication=!expected&&runtimeReauthenticationRequired(cause);
        const errorCode=expected&&typeof code==='string'&&httpsCodes.has(code)?code:reauthentication?'runtime-reauthentication-required':backendPermission?'backend-access-denied':'internal';
        emit('callable.failed',{stage:context.stage,...(context.tenantHash?{tenantHash:context.tenantHash}:{}),durationMs:Math.max(0,dependencies.now()-started),status:'failed',errorCode},true);
        if(expected)throw cause;
        if(reauthentication)throw new HttpsError('failed-precondition',`A sessão Google do backend precisa ser renovada pelo operador. Reautentique a mesma conta CLI e reinicie este ambiente. Referência: ${context.operationId}.`,{operationId:context.operationId,stage:context.stage,reason:'runtime-reauthentication-required'});
        if(backendPermission)throw new HttpsError('failed-precondition',`O backend não conseguiu acessar ${context.stage==='profile'?'o Firestore':'um serviço necessário'}. Verifique a identidade de execução no ambiente. Referência: ${context.operationId}.`,{operationId:context.operationId,stage:context.stage,reason:'backend-access-denied'});
        throw new HttpsError('internal',`Não foi possível concluir a operação. Referência: ${context.operationId}.`,{operationId:context.operationId,stage:context.stage});
      }
    });
  };
}
