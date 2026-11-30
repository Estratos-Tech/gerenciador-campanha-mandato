import type {StateFinancialSummary} from './amendment-state-financials';
import type {MunicipalFinancialSummary} from './amendment-municipality-financials';
import type {MunicipalIndicationSummary} from './amendment-municipality-indications';
import {classifySectorMonitorFailure} from './amendments-sector';
import {publicImpediments} from './amendments-public-impediments';
import {hasSiopAccess} from './amendment-public-policy';
import {collectPublicPortal,withPublicPortalCollection} from './amendments-public-portal';
import {publicBeneficiaries} from './amendments-public-transfers';
import {isPaymentDocument, loadPaymentDates, paidAmendments, PaymentDates, PaymentDateCache} from './amendment-payments';
import {portalDocuments} from './amendment-documents';
import { reallocationHistory, Reallocation, BudgetSituation } from './amendment-reallocation';
import { createHash } from 'node:crypto';
import { AmendmentRow, MonitorConfig, SectorSource, json, money, formatMoney, portalAuthorName, portalBelongs, normalize, siop, transferPages, transferegov, captureSourcePayloads } from './amendments-core';
import { loaAuthors, budgetYears } from './budget-catalog';
import {reconcileAmendment, ReconciliationConflict} from './amendment-reconciliation';
import {canonicalizeFinancialFacts} from './amendment-financial-facts';
import {projectAmendmentFinancials,AmendmentFinancialProjection,FinancialSourceCoverage} from './amendment-financial-projection';
import {buildDossier,buildRoute} from './amendment-dossier';
import {parceriasForAmendment} from './amendments-parcerias';
import {obrasgovForFacts} from './amendments-obrasgov';
import {sectorForAmendment} from './amendments-sector';
import type {FnasMaterializedSnapshot} from './amendments-fnas';
export type Evidence = AmendmentRow & { paid?:number|null; remainsPaid?:number|null; committed?:number|null; settled?:number|null };
export type EssentialFields={rp:string|null;year:number;amendment:string;budgetUnits:string[];beneficiaries:string[];commitments:string[];liquidations:string[];payments:string[];totalPaid:number|null;clientAttributedPaid:number|null;clientAttributionStatus:string};
export type Unified = Partial<PaymentDates> & {stateFinancials?:StateFinancialSummary[];municipalFinancials?:MunicipalFinancialSummary[];municipalIndications?:MunicipalIndicationSummary[];id:string;amendment:string;rows:Evidence[];paymentStatus:string;reallocations?:Reallocation[];budgetSituation?:BudgetSituation;paid:number|null;committed:number|null;settled:number|null;financial:AmendmentFinancialProjection;essential:EssentialFields;conflicts:ReconciliationConflict[]};
export function mergeAmendments(rows:Evidence[],year:number,clientAuthorCode='',sourceCoverage:readonly FinancialSourceCoverage[]=[]):Unified[]{
 const map=new Map<string,Evidence[]>();
 for(const row of rows){
  // Only a complete official code in the requested year can establish a cross-source link.
  const key=new RegExp(`^${year}\\d{8}$`).test(row.amendment)?row.amendment:`${row.source}:${row.id}`;
  const list=map.get(key)||[];if(!list.some(r=>r.source===row.source&&r.id===row.id))list.push(row);map.set(key,list);
 }
 return [...map].map(([id,records])=>{
  const totals=records.filter(r=>r.source==='transparencia'&&r.paid!==undefined);
  const unique=(field:'paid'|'committed'|'settled')=>totals.length===1&&typeof totals[0][field]==='number'?totals[0][field]!:null;
  const financial=projectAmendmentFinancials(records[0].amendment,records,sourceCoverage);
  const paid=financial.metrics.paid.amount,committed=financial.metrics.committed.amount,restos=(financial.metrics.remainsPaid.amount||0)>0;
  const reconciliation=reconcileAmendment(records,year,records[0].amendment,clientAuthorCode);
  return {id,amendment:records[0].amendment,rows:records,paid,committed,settled:unique('settled'),financial,paymentStatus:paid!==null&&paid>0||restos?'Pagamento registrado':paid===0?'Sem pagamento registrado na fonte':'Pagamento não informado',...reconciliation};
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
 if(!c.portalKey){if(all)throw new Error('Consulta pública limitada ao autor autorizado.');return (await collectPublicPortal(c)).rows.filter(r=>!r.documentCode);}
 const out:Evidence[]=[];
 for(let page=1;page<=100;page++){
  const params=new URLSearchParams({ano:String(c.year),pagina:String(page)});if(!all)params.set('nomeAutor',portalAuthorName(c));
  const list=await json(`https://api.portaldatransparencia.gov.br/api-de-dados/emendas?${params}`,{headers:{'chave-api-dados':c.portalKey}});
  if(!Array.isArray(list))throw new Error('Formato inesperado do Portal.');if(!list.length)return out;
  for(const a of list){
   const code=String(a.codigoEmenda||'');if(!all&&!portalBelongs(c,a))continue;
   out.push({id:`emenda-${code}-${createHash('sha256').update(JSON.stringify(a)).digest('hex').slice(0,16)}`,source:'transparencia',amendment:code,beneficiary:String(a.localidadeDoGasto||''),status:String(a.tipoEmenda||'Emenda'),date:'',amount:null,payment:false,paid:money(a.valorPago),remainsPaid:money(a.valorRestoPago),committed:money(a.valorEmpenhado),settled:money(a.valorLiquidado),detail:`Autor: ${a.nomeAutor||'não informado'}. Empenhado: ${formatMoney(a.valorEmpenhado)}; liquidado: ${formatMoney(a.valorLiquidado)}; pago no exercício: ${formatMoney(a.valorPago)}; restos pagos: ${formatMoney(a.valorRestoPago)}. Não somar com valores das outras fontes.`});
  }
 }
 throw new Error('Consulta muito ampla no Portal. Escolha um parlamentar.');
}
export async function unifiedSearch(c:MonitorConfig,all:boolean,page:number,onlyPaid=false,dateCache?:PaymentDateCache){
 const adapters:Record<'transferegov'|'transparencia'|'siop',()=>Promise<Evidence[]>>={
  transferegov:async()=>{
   const plans=all?await yearPlans(c.year):await transferPages('planos-acao-especiais',{ano_emenda_parlamentar_plano_acao:String(c.year),...(c.authorCode?{codigo_parlamentar_emenda_plano_acao:c.authorCode}:{nome_parlamentar_emenda_plano_acao:c.name})});
   return plans.filter(p=>all||(c.authorCode?String(p.codigo_parlamentar_emenda_plano_acao)===c.authorCode:normalize(p.nome_parlamentar_emenda_plano_acao)===normalize(c.name))).map(p=>({id:`pa-${p.id_plano_acao}`,source:'transferegov',amendment:String(p.numero_emenda_parlamentar_plano_acao),beneficiary:String(p.nome_beneficiario_plano_acao||p.nome_beneficiario||''),status:String(p.situacao_plano_acao),date:'',amount:Number(p.valor_custeio_plano_acao||0)+Number(p.valor_investimento_plano_acao||0),payment:false,object:String(p.nome_objeto||p.detalhamento_objeto||'')||undefined,detail:`Autor: ${p.nome_parlamentar_emenda_plano_acao||'não informado'}. Plano ${p.codigo_plano_acao}. Objeto: ${p.nome_objeto||p.detalhamento_objeto||'não informado'}. ${p.motivo_impedimento_plano_acao||''} Valor previsto no plano, não pagamento.`}));
  },
  transparencia:()=>portalRows(c,all),
  siop:async()=>{if(all)throw new Error('O SIOP exige um autor autorizado; não oferece consulta geral neste acesso.');return siop(c);}
 };
 const sources=await Promise.all(Object.entries(adapters).map(async([source,load])=>{try{return {source,status:'ok',message:'Consulta concluída',rows:await load()};}catch(e){return {source,status:'pending',message:e instanceof Error?e.message:'Fonte indisponível.',rows:[] as Evidence[]};}}));
 const merged=mergeAmendments(sources.flatMap(s=>s.rows),c.year,c.authorCode,sources.map(({source,status,message})=>({source,status,message})));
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
export async function unifiedDetails(c:MonitorConfig,code:string,fnasSnapshot:FnasMaterializedSnapshot|null=null, discretionarySnapshot:Pick<FnasMaterializedSnapshot,'rows'|'message'|'status'>|null=null){
 return withPublicPortalCollection(async()=>{
 const captured=await captureSourcePayloads(async()=>{
 const baseSources=await Promise.all((['transferegov','transparencia','siop','parcerias','discricionarias','impedimentos-publicos'] as const).map(async source=>{
  if(source==='discricionarias')return {source,status:discretionarySnapshot?.status || 'never_checked',message:discretionarySnapshot?.message || 'Fonte ainda sem coleta para o exercício.',rows:discretionarySnapshot?.rows || []};
  if(source==='siop'&&!hasSiopAccess(c))return {source,status:'not_configured',message:'Complemento SIOP não ativado; consulta pública disponível.',rows:[] as Evidence[]};
  try{
   let rows:Evidence[]=[];
   if(source==='transferegov'){
    const plans=(await transferPages('planos-acao-especiais',{numero_emenda_parlamentar_plano_acao:code})).filter(p=>String(p.numero_emenda_parlamentar_plano_acao)===code);
    for(const p of plans)rows.push(...await transferegov(c,String(p.id_plano_acao)));
   }else if(source==='transparencia'&&!c.portalKey){
    rows=(await collectPublicPortal(c)).rows.filter(r=>r.amendment===code);
   }else if(source==='transparencia'){
    rows.push(...(await portalRows(c,false)).filter(r=>r.amendment===code));
    for(const d of await portalDocuments(c,code))rows.push({id:`doc-${d.id}-${d.codigoDocumento}`,source,amendment:code,year:c.year,documentCode:d.codigoDocumento,beneficiary:'',status:String(d.fase||''),date:String(d.data||''),amount:null,payment:isPaymentDocument(d),detail:`Documento ${d.codigoDocumento}; espécie ${d.especieTipo||''}. Não confirma crédito em conta.`});
   }else if(source==='siop')rows=(await siop({...c,authorCode:code.slice(4,8)})).filter(r=>r.amendment===code);
   else if(source==='impedimentos-publicos')rows=(await publicImpediments(c)).rows.filter(r=>r.amendment===code);
   else {rows=(await publicBeneficiaries(c)).filter(r=>r.amendment===code);try{rows.push(...await parceriasForAmendment(code));}catch{if(!rows.length)throw new Error('Detalhamento de Parcerias indisponível.');rows=rows.map(r=>({...r,coverageStatus:'partial' as const,coverageMessage:'Vínculos públicos consultados; propostas ou instrumentos indisponíveis nesta consulta.'}));}}
   return {source,status:rows.some(r=>r.coverageStatus==='partial')?'partial':'ok',message:rows.some(r=>r.coverageStatus==='partial')?'Cobertura parcial; vínculos confirmados preservados.':'Consulta concluída',rows};
  }catch(e){const message=e instanceof Error?e.message:'Indisponível.';return {source,status:/credencial|chave|token|cpf|senha|HTTP 40[13]|permissões/i.test(message)?'unauthorized':'unavailable',message,rows:[] as Evidence[]};}
 }));
 const baseRows=baseSources.flatMap(s=>s.rows);
 const preliminaryFacts=canonicalizeFinancialFacts(baseRows);
 const hasCommitment=preliminaryFacts.some(f=>f.phase==='COMMITMENT'&&f.documentType==='NE');
 let obras:{source:'obrasgov';status:string;message:string;rows:Evidence[]};
 if(!hasCommitment)obras={source:'obrasgov',status:'not_linked',message:'Nenhuma NE completa foi publicada nas fontes consultadas para cruzamento por UG e número.',rows:[]};
 else try{obras={source:'obrasgov',status:'ok',message:'Consulta por UG e número integral do empenho concluída.',rows:await obrasgovForFacts(code,preliminaryFacts)};}
 catch(e){obras={source:'obrasgov',status:'unavailable',message:e instanceof Error?e.message:'Obrasgov indisponível.',rows:[]};}
 const sector=buildRoute(baseRows,baseSources.map(({rows:_,...s})=>s)).sector;
 const sectorSource:SectorSource|undefined=fnasSnapshot?.rows.length?'fnas':sector==='health'?'investsus-fns':sector==='social'?'fnas':sector==='education'?'fnde':undefined;
 let sectorResult:{source:SectorSource;status:string;message:string;rows:Evidence[]}|undefined;
 if(sectorSource==='fnas')sectorResult=fnasSnapshot?{source:'fnas',status:fnasSnapshot.status,message:fnasSnapshot.message,rows:fnasSnapshot.rows}:{source:'fnas',status:c.year===2026?'never_checked':'not_connected',message:c.year===2026?'Nenhuma coleta pública FNAS materializada para esta emenda. Atualize todas as fontes; ausência de linha não confirma ausência de repasse.':'Integração pública FNAS ainda não validada para este exercício.',rows:[]};
 else if(sectorSource==='fnde')sectorResult={source:'fnde',status:'not_connected',message:'Fonte oficial sem contrato de API de emendas confirmado; nenhum registro setorial foi consultado.',rows:[]};
 else if(sectorSource)try{sectorResult={source:sectorSource,status:'partial',message:'Consulta pública de propostas FAF do exercício e município; cobertura parcial, sem confirmação de pagamento.',rows:await sectorForAmendment(sectorSource,code,c,baseRows)};}
 catch(e){const failure=classifySectorMonitorFailure(sectorSource,code,e);sectorResult={source:sectorSource,status:failure.reason==='unauthorized'?'unauthorized':failure.reason==='not_linked'?'not_linked':'unavailable',message:failure.message,rows:[]};}
 const sources=[...baseSources,obras,...(sectorResult?[sectorResult]:[])];
 const rows=sources.flatMap(s=>s.rows);
 const financialFacts=canonicalizeFinancialFacts(rows);
 const coverage=sources.map(({rows:_,...s})=>s);
 const portal=rows.filter(r=>r.source==='transparencia'&&r.paid!==undefined);
 const financial=projectAmendmentFinancials(code,rows,coverage);
 const summary={committed:financial.metrics.committed.amount,settled:portal.length===1?portal[0].settled??null:null,paid:financial.metrics.paid.amount};
 return {rows,financial,financialFacts,sources:coverage,dossier:buildDossier(rows,coverage,summary,financialFacts)};
 });
 if(captured.error)throw captured.error;
 return {...captured.result!,rawPayloads:captured.payloads};
 });
}
