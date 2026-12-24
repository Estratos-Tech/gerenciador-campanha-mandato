import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID,createHash} from 'node:crypto';
import {getFirestore, Timestamp} from 'firebase-admin/firestore';
import {debug as loggerDebug,error as loggerError,info as loggerInfo,warn as loggerWarn} from 'firebase-functions/logger';
import {callableAuditId} from './callable-audit';

type TriggerKind='callable'|'scheduler'|'http'|'task'|'event';
type OperationStatus='running'|'succeeded'|'partial'|'failed';
type StepStatus='ok'|'error';

export type OperationMetadata={
  tenantId:string;
  module:string;
  action:string;
  trigger:TriggerKind;
  actorId?:string;
  clientRequestId?:string;
  parentOperationId?:string;
  year?:number;
};

export type HttpObservation={
  provider?:string;
  endpointKey?:string;
  attempt?:number;
  source?:string;
};

export type LineageStep={
  name:string;
  sourceSystems?:string[];
  inputRefs?:string[];
  transformation?:string;
  transformationVersion?:string;
  outputRefs?:string[];
  recordsRead?:number;
  recordsWritten?:number;
  status?:StepStatus;
  warnings?:number;
};

export type IntegrationFailureObservation={
  source:string;targetId:string;failureId:string;failureCode:string;
  reason:'not_linked'|'unauthorized'|'unavailable'|'contract'|'deferred';
  connectorRunId:string;retryAfterAt?:number|null;
  apiCallId?:string;stage?:'response-validation';
};

type OperationContext=OperationMetadata&{
  operationId:string;
  startedAtMs:number;
  partial:boolean;
};

const httpObservations=new WeakMap<Response,{apiCallId:string;operationId:string}>();
export function httpObservation(response:Response){return httpObservations.get(response);}

const operationStorage=new AsyncLocalStorage<OperationContext>();
const sensitiveKey=/authorization|cookie|token|secret|password|senha|cpf|cnpj|phone|email|payload|body/i;
const guarded=(logger:(...args:unknown[])=>void)=>(...args:unknown[])=>{try{logger(...args);}catch{/* Diagnostics cannot change the business result or error. */}};
const debug=guarded(loggerDebug),logError=guarded(loggerError),info=guarded(loggerInfo),warn=guarded(loggerWarn);
const knownCodes=new Set(['cancelled','unknown','invalid-argument','deadline-exceeded','not-found','already-exists','permission-denied','resource-exhausted','failed-precondition','aborted','out-of-range','unimplemented','internal','unavailable','data-loss','unauthenticated']);
const knownNames=new Set(['Error','TypeError','RangeError','SyntaxError','AbortError','TimeoutError']);

function compact(value:unknown):any {
  if(Array.isArray(value))return value.map(compact).filter(item=>item!==undefined);
  if(value&&typeof value==='object'&&!(value instanceof Date)&&!(value instanceof Timestamp)){
    return Object.fromEntries(Object.entries(value as Record<string,unknown>)
      .filter(([key,item])=>item!==undefined&&!sensitiveKey.test(key))
      .map(([key,item])=>[key,compact(item)]));
  }
  return value;
}

export function sanitizeErrorMessage(value:unknown){
  // Preserve the legacy string field without copying any free-form error text.
  return `[REDACTED] Classificação: ${errorCode(value)}.`;
}

function errorCode(value:unknown){
  try{
  const code=value&&typeof value==='object'&&'code' in value?(value as {code?:unknown}).code:undefined;
  if(typeof code==='number'&&Number.isInteger(code)&&code>=0&&code<=16)return `grpc-${code}`;
  if(typeof code==='string'&&knownCodes.has(code))return code;
  if(value instanceof Error&&knownNames.has(value.name))return value.name;
  }catch{/* Even malformed error properties must not replace the original failure. */}
  return 'unknown';
}

function providerFromUrl(url:string){
  try{
    const host=new URL(url).hostname.toLowerCase();
    if(host.includes('transparencia'))return 'portal-transparencia';
    if(host.includes('transferegov'))return 'transferegov';
    if(host.includes('obrasgov'))return 'obrasgov';
    if(host.includes('siop'))return 'siop';
    if(host.includes('investsus')||host.includes('saude.gov.br'))return 'investsus-fns';
    if(host.includes('estruturasuas')||host.includes('mds.gov.br'))return 'estruturasuas';
    if(host.includes('simec')||host.includes('fnde.gov.br'))return 'simec-fnde';
    if(host.includes('camara.leg.br'))return 'camara';
    if(host.includes('senado.leg.br'))return 'senado';
    return host.slice(0,120);
  }catch{return 'invalid-url';}
}

export function endpointKeyFromUrl(url:string){
  try{
    const parsed=new URL(url);
    const routeParts=new Set(['api-de-dados','emendas','documentos','modulo','impositivo','itens','api','login','rest','recursos','proposta','obter-proposta','entidade','consultar','public','app','qlik','OpenDoc','GetAppLayout','GetObject','ExportData','parcerias','especiais','data-atualizacao','planos-acao-especiais','beneficiarios-especiais','proposta','parceria','distribuicao-recurso-proposta','PortalDaTransparencia','saida','emendas-parlamentares','emendas-parlamentares-documentos','EmendasParlamentares.zip','downloads','dadosgov','siconv_emenda.zip','v2','deputados','historico','situacoes','grupos']);
    const path=parsed.pathname.split('/').map(part=>part&&!routeParts.has(part)?':id':part).join('/');
    return `${parsed.hostname}${path}`.slice(0,300);
  }catch{return 'invalid-url';}
}

function resultSummary(value:unknown){
  if(Array.isArray(value))return {rowCount:value.length};
  if(!value||typeof value!=='object')return {};
  const source=value as Record<string,unknown>,summary:Record<string,unknown>={};
  for(const [key,target] of [['rows','rowCount'],['sources','sourceCount'],['notifications','notificationCount'],['programNotifications','programNotificationCount'],['provenance','provenanceCount'],['financialFacts','financialFactCount']] as const){
    if(Array.isArray(source[key]))summary[target]=source[key].length;
  }
  for(const key of ['partial','hasMore','conflictCount'] as const)if(['boolean','number'].includes(typeof source[key]))summary[key]=source[key];
  return summary;
}

function baseFields(context:OperationContext){
  return compact({
    operationId:context.operationId,
    tenantId:context.tenantId,
    module:context.module,
    action:context.action,
    trigger:context.trigger,
    actorId:context.actorId,
    clientRequestId:context.clientRequestId,
    parentOperationId:context.parentOperationId,
    year:context.year,
  });
}

export function cacheObservationFields(input:{cacheHit:boolean;cacheAgeMs:number|null;staleServed:boolean;refreshReason:string;refreshKey:string;sourceStatus:string;recordsRead:number;recordsWritten:number;durationMs:number}){
  return {cacheHit:input.cacheHit,cacheLayer:'firestore',cacheAgeMs:input.cacheAgeMs===null?null:Math.max(0,Math.floor(input.cacheAgeMs)),staleServed:input.staleServed,refreshReason:['monitor','manual','miss','stale','partial','fresh','refreshing'].includes(input.refreshReason)?input.refreshReason:'unknown',refreshKey:/^[a-f0-9]{64}$/.test(input.refreshKey)?input.refreshKey:'invalid',source:'materialized-amendments',sourceStatus:['miss','fresh','stale','partial','refreshing'].includes(input.sourceStatus)?input.sourceStatus:'unknown',recordsRead:Math.max(0,Math.floor(input.recordsRead)),recordsWritten:Math.max(0,Math.floor(input.recordsWritten)),durationMs:Math.max(0,Math.floor(input.durationMs))};
}

export function recordCacheObservation(input:Parameters<typeof cacheObservationFields>[0]){
  const context=operationStorage.getStore();if(!context)return;
  info('amendments.cache',{...baseFields(context),eventName:'amendments.cache',...cacheObservationFields(input)});
}

export function integrationFailureFields(input:IntegrationFailureObservation){
  const identifier=(value:string,max:number,pattern:RegExp)=>pattern.test(value)?value.slice(0,max):'invalid';
  return {
    source:identifier(input.source,80,/^[a-z0-9-]{1,80}$/),
    targetId:identifier(input.targetId,80,/^[a-zA-Z0-9:._-]{1,80}$/),
    failureId:identifier(input.failureId,64,/^[a-f0-9]{16,64}$/),
    failureCode:identifier(input.failureCode,80,/^[A-Z0-9_]{2,80}$/),
    reason:['not_linked','unauthorized','unavailable','contract','deferred'].includes(input.reason)?input.reason:'contract',
    connectorRunId:identifier(input.connectorRunId,180,/^[a-zA-Z0-9:._-]{1,180}$/),
    retryAfterAt:input.retryAfterAt&&Number.isFinite(input.retryAfterAt)?Math.floor(input.retryAfterAt):null,
    ...(input.apiCallId?{apiCallId:identifier(input.apiCallId,36,/^[a-f0-9-]{36}$/)}:{}),
    ...(input.stage?{stage:input.stage==='response-validation'?'response-validation':'invalid'}:{}),
  };
}

export async function recordIntegrationFailure(input:IntegrationFailureObservation){
  const context=operationStorage.getStore();if(!context)return;
  context.partial=true;
  const fields={...baseFields(context),eventName:'integration.failure',kind:'integration',...integrationFailureFields(input),status:'error',createdAt:Timestamp.now()};
  await writeStep(context,fields);
  warn('integration.failure',{...fields,createdAt:undefined});
}

export async function recordIntegrationDeferral(input:IntegrationFailureObservation){
  const context=operationStorage.getStore();if(!context)return;
  context.partial=true;
  const fields={...baseFields(context),eventName:'integration.deferred',kind:'integration',...integrationFailureFields(input),status:'partial',createdAt:Timestamp.now()};
  await writeStep(context,fields);
  info('integration.deferred',{...fields,createdAt:undefined});
}

async function writeRun(context:OperationContext,data:Record<string,unknown>,merge=true){
  try{await getFirestore().collection('operationRuns').doc(context.operationId).set(compact(data),{merge});}
  catch(cause){warn('observability.persistence_failed',{...baseFields(context),eventName:'observability.persistence_failed',errorCode:errorCode(cause)});}
}

async function writeStep(context:OperationContext,data:Record<string,unknown>){
  try{await getFirestore().collection('operationRuns').doc(context.operationId).collection('steps').doc(randomUUID()).create(compact(data));}
  catch(cause){warn('observability.step_persistence_failed',{...baseFields(context),eventName:'observability.step_persistence_failed',errorCode:errorCode(cause)});}
}

export function currentOperation(){return operationStorage.getStore();}

export async function runObservedOperation<T>(metadata:OperationMetadata,task:()=>Promise<T>):Promise<T>{
  if(operationStorage.getStore())return task();
  const now=Date.now(),operationId=randomUUID();
  const context:OperationContext={...metadata,parentOperationId:metadata.parentOperationId??callableAuditId(),operationId,startedAtMs:now,partial:false,action:String(metadata.action||'unknown').slice(0,120)};
  return operationStorage.run(context,async()=>{
    const fields=baseFields(context);
    await writeRun(context,{...fields,status:'running' satisfies OperationStatus,startedAt:Timestamp.fromMillis(now),expiresAt:Timestamp.fromMillis(now+90*24*60*60*1000)},false);
    info('operation.started',{...fields,eventName:'operation.started'});
    try{
      const result=await task(),durationMs=Date.now()-now,summary=resultSummary(result),status:OperationStatus=context.partial||summary.partial===true?'partial':'succeeded';
      await writeRun(context,{status,finishedAt:Timestamp.now(),durationMs,...summary});
      info('operation.completed',{...fields,eventName:'operation.completed',status,durationMs,...summary});
      return result;
    }catch(cause){
      const durationMs=Date.now()-now,code=errorCode(cause),message=sanitizeErrorMessage(cause);
      await writeRun(context,{status:'failed' satisfies OperationStatus,finishedAt:Timestamp.now(),durationMs,errorCode:code,errorMessage:message});
      logError('operation.failed',{...fields,eventName:'operation.failed',status:'failed',durationMs,errorCode:code,errorMessage:message});
      throw cause;
    }
  });
}

export async function recordLineageStep(step:LineageStep){
  const context=operationStorage.getStore();if(!context)return;
  if(step.status==='error'||(step.warnings||0)>0)context.partial=true;
  const fields={...baseFields(context),eventName:'data.lineage',kind:'lineage',...step,status:step.status||'ok',createdAt:Timestamp.now()};
  await writeStep(context,fields);
  debug('data.lineage',{...baseFields(context),eventName:'data.lineage',...step,status:step.status||'ok'});
}

function httpResultClass(status:number){
  if(status>=200&&status<300)return status===204?'empty':'success';
  if(status===401||status===403)return 'auth_error';
  if(status===408)return 'timeout';
  if(status===429)return 'rate_limited';
  if(status>=500)return 'unavailable';
  return 'http_error';
}

export async function observedFetch(url:string,init:RequestInit={},observation:HttpObservation={}):Promise<Response>{
  const context=operationStorage.getStore();
  if(!context)return fetch(url,init);
  const startedAt=Date.now(),provider=observation.provider||providerFromUrl(url),endpointKey=observation.endpointKey||endpointKeyFromUrl(url),method=String(init.method||'GET').toUpperCase();
  const apiCallId=randomUUID();
  const common={...baseFields(context),apiCallId,eventName:'api.request',kind:'api',provider,source:observation.source||provider,endpointKey,method,attempt:observation.attempt||1};
  debug('api.request.started',{...common,stage:'started'});
  try{
    const response=await fetch(url,init);
    httpObservations.set(response,{apiCallId,operationId:context.operationId});
    const durationMs=Date.now()-startedAt,resultClass=httpResultClass(response.status);
    const fields={...common,stage:'completed',status:response.ok?'ok':'error',httpStatus:response.status,durationMs,resultClass,providerRequestId:(()=>{const value=response.headers?.get?.('x-request-id')||response.headers?.get?.('x-correlation-id');return value?createHash('sha256').update(value).digest('hex'):undefined;})(),createdAt:Timestamp.now()};
    await writeStep(context,fields);
    (response.ok?info:warn)('api.request.completed',{...common,stage:'completed',status:response.ok?'ok':'error',httpStatus:response.status,durationMs,resultClass});
    return response;
  }catch(cause){
    const durationMs=Date.now()-startedAt,code=errorCode(cause),resultClass=code==='AbortError'?'timeout':'network_error';
    const fields={...common,stage:'failed',status:'error',durationMs,resultClass,errorCode:code,errorMessage:sanitizeErrorMessage(cause),createdAt:Timestamp.now()};
    await writeStep(context,fields);
    logError('api.request.failed',{...common,stage:'failed',status:'error',durationMs,resultClass,errorCode:code});
    throw cause;
  }
}

/** Observe non-HTTP transports without recording request or response bodies. */
export async function observedTransport<T>(endpointKey:string,task:()=>Promise<T>):Promise<T>{
  const context=operationStorage.getStore();if(!context)return task();
  const started=Date.now(),apiCallId=randomUUID();
  const common={...baseFields(context),apiCallId,eventName:'api.request',kind:'api',provider:'fnas-public',source:'fnas',endpointKey,method:'WS',attempt:1};
  try{const result=await task();await writeStep(context,{...common,status:'ok',stage:'completed',durationMs:Date.now()-started,createdAt:Timestamp.now()});return result;}
  catch(error){await writeStep(context,{...common,status:'error',stage:'failed',errorCode:errorCode(error),durationMs:Date.now()-started,createdAt:Timestamp.now()});throw error;}
}
