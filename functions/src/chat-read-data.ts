import {filterConsultation,consultationRows,type Query} from './whatsapp-query';
import {projectRecord} from './whatsapp-assistant-core';
import {chatFailure,type ChatActor,type ToolCall,type ReadToolResult} from './chat-engine';
import {randomUUID} from 'node:crypto';
type Data=Record<string,any>;
type Research={query:(owner:string,input:any)=>Promise<any>;close:(owner:string,cursor:any)=>Promise<unknown>;dispose:()=>void};
const fields=['id','title','name','description','summary','status','date','startsAt','endsAt','address','source','year','checkedAt','successAt','amount','totalValue','amountCents','totalCents','budgetAmount','beneficiaryAmount','committed','paid','remainsPaid','amendment','beneficiary','rp','payment','paymentStatus','documentCode','coverageStatus','coverageMessage','attributionType','url','sourceUrl','office','uf','party','votes','turn','percent','requestNumber','receiptAvailable','bankState','category','city','region','neighborhood','journeyStage','detail','id','number'];
const iso=()=>new Date().toISOString();
const instant=(v:any):string|null=>{const s=typeof v==='string'?v:v?.toDate?.().toISOString();return typeof s==='string'&&Number.isFinite(Date.parse(s))?s:null;};
function evidence(raw:Data){const rows=Array.isArray(raw.records)?raw.records:[];return rows.filter(r=>r.source).slice(0,20).map(r=>({source:String(r.source).slice(0,100),...(instant(r.checkedAt)?{checkedAt:instant(r.checkedAt)!}:{}),...(instant(r.successAt)?{successAt:instant(r.successAt)!}:{})}));}
function projectRows(rows:Data[],selected=fields){
 const records:Record<string,unknown>[]=[];let size=0,limited=rows.length>20;
 for(const row of rows.slice(0,20)){
  const record=projectRecord(String(row.id||''),row,selected);
  for(const key of Object.keys(record))if(typeof record[key]==='string'&&(record[key] as string).length>500){record[key]=(record[key] as string).slice(0,500);limited=true;}
  size+=JSON.stringify(record).length;if(size>22000){limited=true;break;}records.push(record);
 }
 return {records,limited};
}
export function createChatDataReader(deps:{records:(actor:ChatActor,query:Query)=>Promise<Data>;workspace:(actor:ChatActor)=>Promise<Data>;research:()=>Research;tracking:(input:any,signal:AbortSignal)=>Promise<any>;budget?:(actor:ChatActor,year:number,page?:number)=>Promise<ReadToolResult>},{maxBatches=2}: {maxBatches?:number}={}){
 return async(actor:ChatActor,call:ToolCall,signal:AbortSignal):Promise<ReadToolResult>=>{
  if(signal.aborted)throw chatFailure('cancelled','Consulta cancelada.');
  if(call.name==='get_my_workspace')return {status:'ok',data:await deps.workspace(actor),asOf:iso(),evidence:[{source:'Cadastro autorizado do próprio gabinete',checkedAt:iso()}],warnings:[]};
  if(call.name==='search_official_sources'){
   const service=deps.research(),owner=`${actor.tenantId}:${actor.uid}`,queryId=randomUUID();let cursor:string|undefined,result:any,closing:Promise<unknown>|undefined;const rows=new Map<string,any>();
   const close=()=>closing||=(async()=>service.close(owner,queryId))();
   const abort=()=>{void close().catch(()=>undefined);};signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
   try{
    for(let batch=0;batch<maxBatches;batch++){
     if(signal.aborted)throw chatFailure('cancelled','Consulta cancelada.');
     result=await service.query(owner,{...call.arguments,queryId,...(cursor?{cursor}:{})});cursor=result.cursor||undefined;
     for(const r of result.rows||[])rows.set(r.id,r);
     if(!result.canContinue||result.retryAfterMs)break;
    }
    const warnings=[result?.warning,...[...rows.values()].flatMap(r=>r.coverageWarnings||[])].filter(Boolean) as string[];
    if(result?.canContinue)warnings.push('Consulta parcial no limite do chat. Restrinja período/fontes ou use a pesquisa na tela para continuar uma nova consulta.');
    const {records,limited}=projectRows([...rows.values()],[...fields,'text']);
    if(limited)warnings.push('Registros ou trechos limitados nesta resposta. Consulte a pesquisa na tela para conferir o conteúdo disponível.');
    return {status:result?.canContinue||result?.status!=='ok'||limited?'partial':records.length?'ok':'empty',data:{records,matched:rows.size,shown:records.length},asOf:iso(),evidence:records.map(r=>({source:String(call.arguments.sourceId),url:String(r.url),checkedAt:iso()})),warnings:[...new Set(warnings)].slice(0,30)};
   }finally{signal.removeEventListener('abort',abort);try{await close();}finally{service.dispose();rows.clear();}}
  }
  if(call.name==='get_proposition'){
   const value=await deps.tracking(call.arguments,signal);
   const projected=projectRows((value.movements||[]).map((r:Data)=>({...r,id:String(r.officialId)})));
   return {status:value.status==='ok'&&!projected.limited?'ok':'partial',data:{proposition:projectRecord(String(value.proposition.id),value.proposition,fields),movements:projected.records,totalMovements:value.movements?.length||0},asOf:iso(),evidence:[{source:String(call.arguments.house),url:value.proposition.url,checkedAt:iso()}],warnings:[...(value.warnings||[]),...(projected.limited?['Movimentações ou trechos limitados nesta resposta. Abra a tramitação na tela para conferir o histórico disponível.']:[])]};
  }
  if(['get_budget_summary','search_amendments'].includes(call.name)){
   if(deps.budget)return deps.budget(actor,Number(call.arguments.year),call.name==='search_amendments'?Number(call.arguments.page):undefined);
   return {status:'unavailable',data:null,asOf:null,evidence:[],warnings:['A projeção orçamentária deste gabinete não está disponível; isso não significa valor zero.']};
  }
  if(call.name!=='consult_records'||call.arguments.module==='pesquisa')throw chatFailure('permission-denied','Operação de leitura não disponível.');
  const query=call.arguments as Query;
  let raw:Data;try{raw=await deps.records(actor,query);}catch(error){if(['permission-denied','unauthenticated','cancelled'].includes((error as {code?:string})?.code||''))throw error;return {status:'unavailable',data:null,asOf:null,evidence:[],warnings:['Os dados solicitados estão indisponíveis nesta consulta. Nenhuma ausência ou valor zero foi confirmado.']};}
  if(raw.unavailable)return {status:'unavailable',data:null,asOf:null,evidence:[],warnings:[String(raw.notice||'Dados indisponíveis nesta consulta. Isso não confirma ausência de registros.')]};
  const filtered=filterConsultation(raw,query),all=consultationRows(filtered),{records,limited}=projectRows(all);
  const warnings=[...(raw.warnings||[]),...(raw.notice?[String(raw.notice)]:[])];
  const sourceFailures=(raw.records||[]).filter((r:Data)=>r.status==='error');
  const partial=!!raw.partial||!!raw.warnings?.length||limited||sourceFailures.length>0;
  if(limited)warnings.push('Exibindo registros ou trechos limitados. Peça outro recorte/página ou confira o registro no sistema.');
  if(sourceFailures.length)warnings.push('Uma ou mais fontes não puderam ser consultadas. Isso não confirma ausência de registros.');
  return {status:raw.stale?'stale':partial?'partial':records.length?'ok':'empty',data:{records,matched:filtered.matched,shown:records.length,filters:query,...(all.length>records.length?{nextOffset:(query.offset||0)+records.length}:{})},asOf:instant(raw.checkedAt)||iso(),evidence:evidence(raw),warnings};
 };
}
