import { HttpsError } from 'firebase-functions/v2/https';
import { parseQuery } from './whatsapp-query';

export type ChatActor={uid:string;tenantId:string;scope:string;modules:readonly string[];recordModules?:readonly string[]};
export type ChatCaller={uid:string;channel:'site'|'whatsapp';contactId?:string};
export type ReadToolResult={status:'ok'|'empty'|'partial'|'stale'|'unavailable';data:unknown;asOf:string|null;evidence:Array<{source:string;url?:string;checkedAt?:string;successAt?:string}>;warnings:string[]};
export type ToolCall={id:string;name:string;arguments:Record<string,unknown>};
export type ChatPlan={calls:ToolCall[];steps:unknown[]};
export type ChatToolResult={tool:string;result:ReadToolResult};
export interface ChatModel {
 plan(message:string,actor:ChatActor,signal:AbortSignal):Promise<ChatPlan>;
 answer(message:string,plan:ChatPlan,results:ChatToolResult[],signal:AbortSignal):Promise<string>;
}
export const chatFailure=(code:'invalid-argument'|'permission-denied'|'failed-precondition'|'unavailable'|'cancelled'|'resource-exhausted',message:string)=>new HttpsError(code,message);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).every(k=>keys.includes(k));
const year=(v:unknown)=>Number.isInteger(v)&&Number(v)>=2009&&Number(v)<=new Date().getFullYear();
const validDay=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;

export function validateChatTool(call:ToolCall,actor:ChatActor) {
 if(!record(call)||typeof call.id!=='string'||!/^[-\w]{1,150}$/.test(call.id)||typeof call.name!=='string'||!record(call.arguments))throw chatFailure('invalid-argument','A IA não selecionou uma consulta válida.');
 const a=call.arguments,allowed=(module:string)=>actor.modules.includes(module);
 if(call.name==='get_my_workspace'&&exact(a,[]) )return;
 if(call.name==='get_budget_summary'&&allowed('emendas')&&exact(a,['year'])&&year(a.year))return;
 if(call.name==='search_amendments'&&allowed('emendas')&&exact(a,['year','page'])&&year(a.year)&&Number.isInteger(a.page)&&Number(a.page)>0&&Number(a.page)<=500)return;
 if(call.name==='consult_records'&&parseQuery(JSON.stringify(a),actor.recordModules||actor.modules)&&a.module!=='pesquisa'&&!(a.module==='agenda'&&(a.source&&a.source!=='parlamentar'||['votes','laws'].includes(String(a.view)))))return;
 if(call.name==='get_proposition'&&allowed('pesquisa')&&exact(a,['house','id'])&&['camara','senado'].includes(String(a.house))&&typeof a.id==='string'&&/^\d{1,12}$/.test(a.id))return;
 if(call.name==='search_official_sources'&&allowed('pesquisa')&&exact(a,['sourceId','terms','start','end'])&&typeof a.sourceId==='string'&&/^[-\w]{1,50}$/.test(a.sourceId)&&Array.isArray(a.terms)&&a.terms.length>0&&a.terms.length<=50&&a.terms.every(t=>typeof t==='string'&&!!t.trim()&&t.length<=100)&&validDay(a.start)&&validDay(a.end)&&String(a.start)<=String(a.end)&&Date.parse(String(a.end))-Date.parse(String(a.start))<=31*86400000)return;
 throw chatFailure('permission-denied','Consulta não autorizada ou argumentos inválidos. Apenas ferramentas de leitura estão disponíveis.');
}

export function createReadChat(deps:{authorize:(caller:ChatCaller)=>Promise<ChatActor>;read:(actor:ChatActor,call:ToolCall,signal:AbortSignal)=>Promise<ReadToolResult>;model:ChatModel}) {
 return {async ask(caller:ChatCaller,input:unknown,cancel?:AbortSignal){
  if(!record(input)||!exact(input,['message'])||typeof input.message!=='string'||!input.message.trim()||input.message.length>2000)throw chatFailure('invalid-argument','Informe uma pergunta com até 2.000 caracteres.');
  if(!caller.uid||!['site','whatsapp'].includes(caller.channel))throw chatFailure('permission-denied','Identidade não autorizada.');
  const signal=cancel?AbortSignal.any([cancel,AbortSignal.timeout(120000)]):AbortSignal.timeout(120000);
  const live=()=>{if(signal.aborted)throw chatFailure('cancelled','Consulta cancelada ou prazo esgotado.');};
  live();const actor=await deps.authorize(caller);
  const check=async()=>{live();const current=await deps.authorize(caller);if(current.uid!==actor.uid||current.tenantId!==actor.tenantId||current.scope!==actor.scope)throw chatFailure('permission-denied','O acesso mudou durante a consulta. Faça uma nova pergunta.');live();};
  const plan=await deps.model.plan(input.message.trim(),actor,signal);live();
  if(!record(plan)||!Array.isArray(plan.calls)||plan.calls.length>3||!Array.isArray(plan.steps))throw chatFailure('invalid-argument','A IA não selecionou uma consulta válida.');
  const ids=new Set<string>();for(const call of plan.calls){validateChatTool(call,actor);if(ids.has(call.id))throw chatFailure('invalid-argument','A IA repetiu uma chamada de ferramenta.');ids.add(call.id);}
  const toolResults:ChatToolResult[]=[];
  for(const call of plan.calls){await check();const result=await deps.read(actor,call,signal);live();toolResults.push({tool:call.name,result});}
  let answer=plan.calls.length?await deps.model.answer(input.message.trim(),plan,toolResults,signal):'Posso consultar dados autorizados do seu gabinete. Qual informação e período deseja consultar?';
  await check();
  if(typeof answer!=='string'||!answer.trim()||answer.length>8000)throw chatFailure('unavailable','A IA não concluiu uma resposta válida.');
  if(toolResults.length&&toolResults.every(r=>r.result.status==='unavailable'))answer='Não foi possível consultar os dados solicitados. Confira os avisos das fontes e tente novamente.';
  const primary=[...toolResults].reverse().find(r=>r.tool!=='get_my_workspace')||toolResults[0]||{tool:'none',result:{status:'empty' as const,data:null,asOf:null,evidence:[],warnings:['Nenhuma consulta foi executada.']}};
  return {version:1 as const,answer,tool:primary.tool,result:primary.result,toolResults};
 }};
}
