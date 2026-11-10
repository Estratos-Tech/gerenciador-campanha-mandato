import {isPaymentDocument, loadPaymentDates, paidAmendments, PaymentDates, PaymentDateCache} from './amendment-payments';
import {portalDocuments} from './amendment-documents';
import { reallocationHistory, Reallocation, BudgetSituation } from './amendment-reallocation';
import { createHash } from 'node:crypto';
import { AmendmentRow, MonitorConfig, Source, json, money, portalAuthorName, portalBelongs, normalize, siop, transferPages, transferegov } from './amendments-core';
import { loaAuthors, budgetYears } from './budget-catalog';
import {reconcileAmendment, ReconciliationConflict} from './amendment-reconciliation';
export type Evidence = AmendmentRow & { paid?:number|null; remainsPaid?:number|null; committed?:number|null; settled?:number|null };
export type EssentialFields={rp:string|null;year:number;amendment:string;budgetUnits:string[];beneficiaries:string[];commitments:string[];payments:string[];totalPaid:number|null;clientAttributedPaid:number|null;clientAttributionStatus:string};
export type Unified = Partial<PaymentDates> & {id:string;amendment:string;rows:Evidence[];paymentStatus:string;reallocations?:Reallocation[];budgetSituation?:BudgetSituation;paid:number|null;committed:number|null;settled:number|null;essential:EssentialFields;conflicts:ReconciliationConflict[]};
export function mergeAmendments(rows:Evidence[],year:number,clientAuthorCode=''):Unified[]{
 const map=new Map<string,Evidence[]>();
 for(const row of rows){
  // Only a complete official code in the requested year can establish a cross-source link.
  const key=new RegExp(`^${year}\\d{8}$`).test(row.amendment)?row.amendment:`${row.source}:${row.id}`;
  const list=map.get(key)||[];if(!list.some(r=>r.source===row.source&&r.id===row.id))list.push(row);map.set(key,list);
 }
 return [...map].map(([id,records])=>{
  const totals=records.filter(r=>r.source==='transparencia'&&r.paid!==undefined);
  const unique=(field:'paid'|'committed'|'settled')=>totals.length===1&&typeof totals[0][field]==='number'?totals[0][field]!:null;
  const paid=unique('paid'),restos=totals.some(r=>(r.remainsPaid||0)>0);
  const reconciliation=reconcileAmendment(records,year,records[0].amendment,clientAuthorCode);
  return {id,amendment:records[0].amendment,rows:records,paid,committed:unique('committed'),settled:unique('settled'),paymentStatus:totals.some(r=>(r.paid||0)>0)||restos?'Pagamento registrado':paid===0&&totals.every(r=>r.remainsPaid===0)?'Sem pagamento registrado na fonte':'Pagamento não informado',...reconciliation};
 }).sort((a,b)=>a.id.localeCompare(b.id));
}
const publicCache=new Map<number,{until:number;plans:any[]}>();
const pendingPlans=new Map<number,Promise<any[]>>();
export async function yearPlans(year:number):Promise<any[]>{
 const old=publicCache.get(year);if(old&&old.until>Date.now())return old.plans;
 const pending=pendingPlans.get(year);if(pending)return pending;
 const work=(async()=>{
  const read=(page:number)=>json(`https://api-publica.transferegov.gestao.gov.br/especiais/planos-acao-especiais?${new URLSearchParams({ano_emenda_parlamentar_plano_acao:String(year),pagina:String(page),tamanho_da_pagina:'200'})}`);
  const first=await read(1);
  if(!Array.isArray(first.data)||!Number.isInteger(first.total_pages)||first.total_pages>100)throw new Error('Catálogo anual incompleto ou acima do limite.');
  const plans=[...first.data];
  for(let start=2;start<=first.total_pages;start+=8){
   const batch=await Promise.all(Array.from({length:Math.min(8,first.total_pages-start+1)},(_,i)=>read(start+i)));
   for(const result of batch){if(!Array.isArray(result.data)||result.total_items!==first.total_items||result.total_pages!==first.total_pages)throw new Error('Catálogo alterado durante a leitura. Pesquise novamente.');plans.push(...result.data);}
  }
  if(plans.length!==first.total_items||new Set(plans.map(p=>p.id_plano_acao)).size!==plans.length)throw new Error('Catálogo incompleto. Pesquise novamente.');
  if(publicCache.size>3)publicCache.clear();publicCache.set(year,{until:Date.now()+300000,plans});return plans;
 })();pendingPlans.set(year,work);try{return await work;}finally{pendingPlans.delete(year);}
}
async function transferAuthors(year:number){
 const plans=await yearPlans(year),authors=new Map<string,{name:string;code:string}>();
 for(const p of plans){const name=String(p.nome_parlamentar_emenda_plano_acao||''),code=String(p.codigo_parlamentar_emenda_plano_acao||'');if(name&&/^\d{4}$/.test(code))authors.set(`${code}:${name}`,{name,code});}
 return [...authors.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}
export async function authorCatalog(year:number) {
 const [loa, transfers, years] = await Promise.allSettled([loaAuthors(year), transferAuthors(year), budgetYears()]);
 if(loa.status==='rejected'&&transfers.status==='rejected')throw new Error('As fontes de autores estão indisponíveis. Tente novamente.');
 const rows=new Map<string,{name:string;code:string;source:string;year:number}>();
 if(transfers.status==='fulfilled')for(const a of transfers.value)rows.set(a.code,{...a,source:'transferegov',year});
 if(loa.status==='fulfilled')for(const a of loa.value)rows.set(a.code,a);
 return {
  rows:[...rows.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')),
  years:years.status==='fulfilled'?[...years.value.keys()].filter(y=>y>=2015).sort((a,b)=>b-a):[],
  partial:loa.status==='rejected'||transfers.status==='rejected',
  sources:[
   {source:'camara-loa',status:loa.status==='fulfilled'?'ok':'unavailable',message:loa.status==='fulfilled'?'Autores de emendas apresentadas à LOA do exercício.':String(loa.reason?.message||'Câmara indisponível.')},
   {source:'transferegov',status:transfers.status==='fulfilled'?'ok':'unavailable',message:transfers.status==='fulfilled'?'Autores de transferências especiais do exercício.':'Transferências especiais indisponíveis.'}
  ],
 };
}
export async function budgetAuthors(year:number){return (await authorCatalog(year)).rows;}
export async function resolveBudgetCode(name:string,year:number){
 const matches=(await budgetAuthors(year)).filter(a=>normalize(a.name)===normalize(name));
 const codes=[...new Set(matches.map(a=>a.code))];return codes.length===1?codes[0]:'';
}
async function portalRows(c:MonitorConfig,all:boolean):Promise<Evidence[]>{
 if(!c.portalKey)throw new Error('Chave do Portal da Transparência ainda não configurada.');
 const out:Evidence[]=[];
 for(let page=1;page<=100;page++){
  const params=new URLSearchParams({ano:String(c.year),pagina:String(page)});if(!all)params.set('nomeAutor',portalAuthorName(c));
  const list=await json(`https://api.portaldatransparencia.gov.br/api-de-dados/emendas?${params}`,{headers:{'chave-api-dados':c.portalKey}});
  if(!Array.isArray(list))throw new Error('Formato inesperado do Portal.');if(!list.length)return out;
  for(const a of list){
   const code=String(a.codigoEmenda||'');if(!all&&!portalBelongs(c,a))continue;
   out.push({id:`emenda-${code}-${createHash('sha256').update(JSON.stringify(a)).digest('hex').slice(0,16)}`,source:'transparencia',amendment:code,beneficiary:String(a.localidadeDoGasto||''),status:String(a.tipoEmenda||'Emenda'),date:'',amount:null,payment:false,paid:money(a.valorPago),remainsPaid:money(a.valorRestoPago),committed:money(a.valorEmpenhado),settled:money(a.valorLiquidado),detail:`Autor: ${a.nomeAutor||'não informado'}. Empenhado: ${a.valorEmpenhado}; liquidado: ${a.valorLiquidado}; pago no exercício: ${a.valorPago}; restos pagos: ${a.valorRestoPago}. Não somar com valores das outras fontes.`});
  }
 }
 throw new Error('Consulta muito ampla no Portal. Escolha um parlamentar.');
}
export async function unifiedSearch(c:MonitorConfig,all:boolean,page:number,onlyPaid=false,dateCache?:PaymentDateCache){
 const adapters:Record<Exclude<Source,'coletivas'>,()=>Promise<Evidence[]>>={
  transferegov:async()=>{
   const plans=all?await yearPlans(c.year):await transferPages('planos-acao-especiais',{ano_emenda_parlamentar_plano_acao:String(c.year),...(c.authorCode?{codigo_parlamentar_emenda_plano_acao:c.authorCode}:{nome_parlamentar_emenda_plano_acao:c.name})});
   return plans.filter(p=>all||(c.authorCode?String(p.codigo_parlamentar_emenda_plano_acao)===c.authorCode:normalize(p.nome_parlamentar_emenda_plano_acao)===normalize(c.name))).map(p=>({id:`pa-${p.id_plano_acao}`,source:'transferegov',amendment:String(p.numero_emenda_parlamentar_plano_acao),beneficiary:String(p.nome_beneficiario_plano_acao||p.nome_beneficiario||''),status:String(p.situacao_plano_acao),date:'',amount:Number(p.valor_custeio_plano_acao||0)+Number(p.valor_investimento_plano_acao||0),payment:false,detail:`Autor: ${p.nome_parlamentar_emenda_plano_acao||'não informado'}. Plano ${p.codigo_plano_acao}. Objeto: ${p.nome_objeto||p.detalhamento_objeto||'não informado'}. ${p.motivo_impedimento_plano_acao||''} Valor previsto no plano, não pagamento.`}));
  },
  transparencia:()=>portalRows(c,all),
  siop:async()=>{if(all)throw new Error('O SIOP exige um autor autorizado; não oferece consulta geral neste acesso.');return siop(c);}
 };
 const sources=await Promise.all(Object.entries(adapters).map(async([source,load])=>{try{return {source,status:'ok',message:'Consulta concluída',rows:await load()};}catch(e){return {source,status:'pending',message:e instanceof Error?e.message:'Fonte indisponível.',rows:[] as Evidence[]};}}));
 const merged=mergeAmendments(sources.flatMap(s=>s.rows),c.year,c.authorCode);
 if(!all&&merged.some(r=>r.paymentStatus!=='Pagamento registrado'&&r.rows.some(x=>x.source==='siop'))){
  try{
   const history=await reallocationHistory(c);
   for(const row of merged)if(row.paymentStatus!=='Pagamento registrado'){
    row.budgetSituation=history.situations.get(row.amendment);
    if(history.reallocations.has(row.amendment)){
     row.paymentStatus='Recursos remanejados';row.reallocations=history.reallocations.get(row.amendment);
    }
   }
  }catch{
   sources.push({source:'siop-historico',status:'pending',message:'Histórico de remanejamentos indisponível. Nenhum motivo foi presumido para a ausência de pagamento.',rows:[]});
  }
 }

 const dates=await loadPaymentDates(merged.filter(r=>c.portalKey&&new RegExp(`^${c.year}${c.authorCode}\\d{4}$`).test(r.amendment)).map(r=>r.amendment),code=>portalDocuments(c,code),dateCache);
 for(const row of merged)Object.assign(row,dates.get(row.amendment)||{lastPaymentDate:null,paymentDates:[],paymentDocumentCount:0,paymentDateStatus:'unavailable',paymentDateMessage:'O Portal não retornou documentos desta emenda.'});
 const ordered=paidAmendments(merged,r=>r.paymentStatus==='Pagamento registrado'||(r.paymentDocumentCount||0)>0,onlyPaid);
 const dateFailures=merged.filter(r=>r.paymentDateStatus==='unavailable'&&r.rows.some(x=>x.source==='transparencia'));
 if(dateFailures.length)sources.push({source:'datas-pagamentos',status:'pending',message:`Data de pagamento incompleta em ${dateFailures.length} emenda(s). As datas disponíveis vêm dos documentos do Portal da Transparência.`,rows:[]});
 const conflicts=merged.flatMap(row=>row.conflicts);
 return {rows:ordered.slice((page-1)*20,page*20),page,total:ordered.length,hasMore:page*20<ordered.length,sources:sources.map(({rows,...s})=>s),partial:sources.some(s=>s.status!=='ok'),conflictCount:conflicts.length,conflicts};
}
export async function unifiedDetails(c:MonitorConfig,code:string){
 const sources=await Promise.all((['transferegov','transparencia','siop'] as const).map(async source=>{
  try{
   let rows:Evidence[]=[];
   if(source==='transferegov'){
    const plans=(await yearPlans(c.year)).filter(p=>String(p.numero_emenda_parlamentar_plano_acao)===code);
    for(const p of plans)rows.push(...await transferegov(c,String(p.id_plano_acao)));
   }else if(source==='transparencia'){
    for(const d of await portalDocuments(c,code))rows.push({id:`doc-${d.id}-${d.codigoDocumento}`,source,amendment:code,year:c.year,documentCode:d.codigoDocumento,beneficiary:'',status:String(d.fase||''),date:String(d.data||''),amount:null,payment:isPaymentDocument(d),detail:`Documento ${d.codigoDocumento}; espécie ${d.especieTipo||''}. Não confirma crédito em conta.`});
   }else rows=(await siop({...c,authorCode:code.slice(4,8)})).filter(r=>r.amendment===code);
   return {source,status:'ok',message:'Consulta concluída',rows};
  }catch(e){return {source,status:'pending',message:e instanceof Error?e.message:'Indisponível.',rows:[] as Evidence[]};}
 }));
 return {rows:sources.flatMap(s=>s.rows),sources:sources.map(({rows,...s})=>s)};
}
