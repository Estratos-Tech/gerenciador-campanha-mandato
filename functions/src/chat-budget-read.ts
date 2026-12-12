import type {Firestore} from 'firebase-admin/firestore';
import type {ChatActor,ReadToolResult} from './chat-engine';
import {assertChatActor} from './chat-authorization';
import {amendmentScopeHash,cacheFreshness} from './amendment-cache';
import {projectRecord} from './whatsapp-assistant-core';
export async function readChatBudgetFromStore(db:Firestore,actor:ChatActor,year:number,page?:number):Promise<ReadToolResult>{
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
