import {getApps,initializeApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
import {HttpsError,type CallableRequest} from 'firebase-functions/v2/https';
import {createReadChat,chatFailure,type ChatCaller,type ChatModel,type ChatActor,type ReadToolResult} from './chat-engine';
import {createChatAuthorization,assertChatActor} from './chat-authorization';
import {createGeminiChatModel} from './chat-gemini';
import {createChatDataReader} from './chat-read-data';
import {readMandatoAuthorization} from './mandato-authorization';
import {amendmentScopeHash,cacheFreshness} from './amendment-cache';
import {projectRecord} from './whatsapp-assistant-core';
import type {Module} from './whatsapp-assistant-core';
import type {Query} from './whatsapp-query';
import {createOfficialSourceSearch} from './official-source-search';
import {createResearchSources} from './official-source-runtime';
import {readLegislativeProposition} from './legislative-tracking';
import {withOfficialSourceRead} from './official-source-read-context';
if(!getApps().length)initializeApp();
const db=getFirestore();
export const readChatEnabled=()=>process.env.MANDATO_AI_CHAT_ENABLED==='true';
export const whatsappReadChatEnabled=()=>process.env.WHATSAPP_READ_CHAT_ENABLED==='true';
const busy=new Set<string>();
const authorize=createChatAuthorization({
 user:async uid=>(await db.doc(`users/${uid}`).get()).data(),tenant:async id=>(await db.doc(`tenants/${id}`).get()).data(),
 governance:async id=>(await db.doc(`mandatoGovernance/${id}`).get()).data(),contact:async id=>(await db.doc(`whatsappAssistantContacts/${id}`).get()).data(),
 userEnabled:async uid=>{try{return !(await getAuth().getUser(uid)).disabled;}catch{return false;}},
 operational:async uid=>db.runTransaction(async tx=>{const {actor}=await readMandatoAuthorization(db,tx,uid);return {permissions:[...('permissions' in actor?actor.permissions:[])],revision:JSON.stringify(actor)};}),
});

/** Read only an existing, identity-bound snapshot. This never refreshes/materializes data. */
export async function readChatBudget(actor:ChatActor,year:number,page?:number):Promise<ReadToolResult>{
 assertChatActor(actor);
 const code=actor.tenant.parliamentarian?.budgetAuthorCode;
 const unavailable=(warning:string):ReadToolResult=>({status:'unavailable',data:null,asOf:null,evidence:[],warnings:[warning]});
 if(!/^\d{1,8}$/.test(String(code||'')))return unavailable('Código oficial do autor não confirmado no cadastro. Nenhum valor zero foi confirmado.');
 const ref=db.doc(`amendmentMonitors/${actor.tenantId}/scopes/${amendmentScopeHash(year,String(code))}`),metadata=(await ref.get()).data();
 if(!metadata||metadata.schemaVersion!==1||metadata.year!==year||String(metadata.authorCode)!==String(code)||!metadata.generatedAt)return unavailable('Retrato orçamentário do exercício/autor indisponível. Isso não significa ausência de emendas.');
 const millis=(v:any)=>v?.toMillis?.()??(typeof v==='number'?v:typeof v==='string'?Date.parse(v):null);
 if(!Number.isFinite(millis(metadata.generatedAt)))return unavailable('A posição do retrato não tem data válida.');
 const freshness=cacheFreshness({...metadata,schemaVersion:Number(metadata.schemaVersion),generatedAt:millis(metadata.generatedAt),lastAttemptAt:millis(metadata.lastAttemptAt),lastSuccessAt:millis(metadata.lastSuccessAt)});
 const prefix=`${year}${code}`;
 const collection=ref.collection('amendments').where('active','==',true).where('__name__','>=',prefix+'0000').where('__name__','<=',prefix+'9999'),total=(await collection.count().get()).data().count;
 const warnings=['Posição do retrato materializado; não houve atualização das fontes. Pagamento registrado não comprova crédito bancário.'];
 if(page===undefined)warnings.push('Este resumo informa a contagem e a cobertura. Totais financeiros globais não são calculados neste adaptador; consulte os valores e a memória de cálculo na área de Emendas.');
 const rows=page?(await collection.orderBy('__name__').offset((page-1)*20).limit(20).get()).docs.map(d=>{
  const data=d.data();return projectRecord(d.id,{...data,year},['amendment','rp','year','committed','settled','paid','lastPaymentDate','paymentStatus','partial']);
 }):[];
 const incomplete=freshness.partial||freshness.cacheStatus==='miss'||Object.values(metadata.sourceStatuses||{}).some(s=>!['ok','empty'].includes(String(s)));
 if(incomplete)warnings.push('A posição tem cobertura parcial; a contagem não comprova o total de todas as fontes.');
 const asOf=new Date(millis(metadata.generatedAt)).toISOString();
 return {status:freshness.stale?'stale':incomplete?'partial':total?'ok':'empty',data:{year,total,...(page?{page,records:rows,hasMore:page*20<total}:{metrics:null})},asOf,evidence:Object.entries(metadata.sourceStatuses||{}).map(([source])=>({source,checkedAt:asOf})),warnings};
}

function runtime(model?:ChatModel){
 const provider=model||createGeminiChatModel({getConfig:async()=>{
  if(!readChatEnabled()&&!whatsappReadChatEnabled())throw chatFailure('failed-precondition','O chat está desativado neste ambiente.');
  return {apiKey:process.env.GEMINI_API_KEY||'',model:process.env.MANDATO_AI_CHAT_MODEL||''};
 }});
 const read=createChatDataReader({
  workspace:async actor=>{assertChatActor(actor);return {...projectRecord(actor.tenantId,actor.tenant,['name','clientName','systemMode','status']),parliamentarian:actor.tenant.parliamentarian?projectRecord('',actor.tenant.parliamentarian,['name','source','id']):null};},
  records:async(actor,query)=>{
   assertChatActor(actor);
   if(actor.profile.policyVersion===2){
    if(query.module!=='emendas'||!query.year)throw chatFailure('permission-denied','Use exercício e ferramentas de orçamento autorizadas.');
    const value=await readChatBudget(actor,query.year,1);return {...(value.data as object),partial:value.status!=='ok',warnings:value.warnings,checkedAt:value.asOf};
   }
   const {readChatRecords}=await import('./whatsapp-assistant');return readChatRecords(actor,query.module as Module,query as Query);
  },
  research:()=>createOfficialSourceSearch(createResearchSources()),
  tracking:async(input,signal)=>withOfficialSourceRead(signal,()=>readLegislativeProposition(input)),
  budget:readChatBudget,
 });
 return createReadChat({authorize,read,model:provider});
}
export async function askWorkspaceChat(caller:ChatCaller,input:unknown,model?:ChatModel,signal?:AbortSignal){
 const key=caller.uid;if(busy.has(key)||busy.size>=8)throw chatFailure('resource-exhausted','Aguarde a consulta em andamento.');
 busy.add(key);try{return await runtime(model).ask(caller,input,signal);}finally{busy.delete(key);}
}
export async function handleReadChat(request:CallableRequest,model?:ChatModel){
 if(!request.auth)throw new HttpsError('unauthenticated','Entre no sistema.');
 return askWorkspaceChat({uid:request.auth.uid,channel:'site'},request.data,model);
}
export function renderReadChatWhatsApp(response:Awaited<ReturnType<typeof askWorkspaceChat>>){
 const warnings=[...new Set(response.toolResults.flatMap(r=>r.result.warnings))].slice(0,5);
 const evidence=response.toolResults.flatMap(r=>r.result.evidence).slice(0,5);
 return [response.answer.slice(0,1900),...response.toolResults.map(r=>`Consulta: ${r.tool} · cobertura: ${r.result.status} · posição: ${r.result.asOf||'não informada'}`),...warnings.map(w=>`Aviso: ${w.slice(0,220)}`),...evidence.map(e=>`Fonte: ${e.source}${e.url?' · '+e.url:''}`)].join('\n\n').slice(0,4000);
}
/** Recheck immediately before a factual answer is sent to Meta; never serialized. */
export async function createReadChatDeliveryGuard(caller:ChatCaller){
 const initial=await authorize(caller);
 return async()=>{const current=await authorize(caller);if(current.scope!==initial.scope)throw chatFailure('permission-denied','O acesso mudou antes do envio.');};
}
