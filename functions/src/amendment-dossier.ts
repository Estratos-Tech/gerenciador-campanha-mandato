import {verifiedBudgetRows} from './amendment-public-policy';
import {AmendmentRow} from './amendments-core';
import {CanonicalFinancialFact} from './amendment-financial-facts';

type Evidence = AmendmentRow & {paid?:number|null;committed?:number|null;settled?:number|null};
export type SourceCoverage = {source:string;status:string;message:string};
export type RouteSource = SourceCoverage & {expected:boolean;reason:string};
export type Route = {sector:'health'|'social'|'education'|'general'|'undetermined';agency:string|null;actions:string[];applicationModes:string[];expenseGroups:string[];object:string|null;basis:string;coverage:RouteSource[]};
export type Calculation = {field:'committed'|'settled'|'paid';value:number|null;rule:string;included:{source:string;sourceRecordId:string;value:number|null;reason:string}[];excluded:{source:string;sourceRecordId:string;value:number|null;reason:string}[]};
export type DossierEvent = {id:string;date:string;stage:string;title:string;source:string;sourceRecordId:string;documentCode?:string};
export type DossierCoverageArea = {
  key:'identification'|'planning'|'financial'|'physical'|'accountability';
  label:string;
  percentage:number;
  covered:number;
  total:number;
  status:'complete'|'partial'|'unavailable';
  message:string;
  criteria:{key:string;label:string;covered:boolean}[];
};

const sectorSource:Record<Exclude<Route['sector'],'general'|'undetermined'>,string>={health:'investsus-fns',social:'fnas',education:'fnde'};
const agencySector=(unit:string):Route['sector']=>unit.startsWith('36')?'health':unit.startsWith('55')?'social':unit.startsWith('26')?'education':'general';
const statusFor=(source:string,sources:readonly SourceCoverage[]):SourceCoverage|undefined=>sources.find(s=>s.source===source);

export function buildRoute(rows:readonly Evidence[],sources:readonly SourceCoverage[]):Route {
  const siop=verifiedBudgetRows(rows);
  const units=[...new Set(siop.map(r=>r.budgetUnit||'').filter(Boolean))];
  const sectors=[...new Set(units.map(agencySector))];
  const sector:Route['sector']=sectors.length===1?sectors[0]:'undetermined';
  const actions=[...new Set(siop.map(r=>r.actionCode||'').filter(Boolean))];
  const applicationModes=[...new Set(siop.map(r=>r.applicationMode||'').filter(Boolean))];
  const directOnly=applicationModes.length>0&&applicationModes.every(mode=>mode==='90'||mode==='91');
  const specialOnly=actions.length>0&&actions.every(action=>action==='0EC2');
  const object=rows.find(r=>r.source==='transferegov'&&r.object)?.object||null;
  const expected=new Map<string,string>([['transparencia','Execução financeira federal']]);
  if(rows.some(r=>r.source==='siop'))expected.set('siop','Complemento de classificação e indicação orçamentária');
  if(directOnly)expected.set('execucao-direta','Modalidade 90/91: execução por órgão federal, documentada no Portal');
  if((!directOnly&&!specialOnly&&(applicationModes.length>0||actions.length>0))||rows.some(r=>r.source==='parcerias'))expected.set('parcerias','Distribuição, proposta e instrumento em gestão de parcerias');
  if(rows.some(r=>r.source==='discricionarias'))expected.set('discricionarias','Proposta vinculada pelo arquivo de emendas de Discricionárias e Legais');
  if(actions.includes('0EC2')||rows.some(r=>r.source==='transferegov'))expected.set('transferegov',actions.includes('0EC2')?'Ação 0EC2 de transferência especial no SIOP':'Plano de transferência especial identificado');
  if(sector!=='general'&&sector!=='undetermined')expected.set(sectorSource[sector],`Unidade orçamentária ${units.join(', ')} indica rota setorial`);
  if(rows.some(r=>r.documentCode?.includes('NE')||r.source==='obrasgov'||/obra|construc|reforma/i.test(r.object||'')))expected.set('obrasgov','Busca de projeto por UG e NE quando publicada; sem NE, o vínculo com obra permanece pendente');
  const coverage=[...expected].map(([source,reason]):RouteSource=>{
    const result=statusFor(source==='execucao-direta'?'transparencia':source,sources);
    return {source,expected:true,reason,status:result?.status||'not_connected',message:result?.message||'Conector ou vínculo oficial ainda não configurado; ausência de registro não foi concluída.'};
  });
  return {sector,agency:units.length===1?units[0]:null,actions,applicationModes,expenseGroups:[...new Set(siop.map(r=>r.expenseGroup||'').filter(Boolean))],object,basis:units.length?'Classificação por unidade orçamentária oficial; modalidade, GND e objeto refinam a rota quando publicados.':'Unidade orçamentária oficial ausente ou indisponível; rota setorial não confirmada.',coverage};
}

export function buildCalculations(summary:{committed:number|null;settled:number|null;paid:number|null},rows:readonly Evidence[]):Calculation[] {
  const portal=rows.filter(r=>r.source==='transparencia');
  return (['committed','settled','paid'] as const).map(field=>{
    const candidates=portal.filter(r=>typeof r[field]==='number');
    const included=candidates.length===1?[{source:'transparencia',sourceRecordId:candidates[0].id,value:candidates[0][field]??null,reason:'Valor consolidado da emenda no Portal'}]:[];
    const excluded=rows.filter(r=>!included.some(i=>i.sourceRecordId===r.id&&i.source===r.source)).map(r=>({source:r.source,sourceRecordId:r.id,value:r.amount,reason:r.source==='transparencia'?'Documento ou registro sem total consolidado único':'Outra etapa ou fonte; somar duplicaria a execução'}));
    return {field,value:summary[field],rule:included.length?'Usa um único total consolidado do Portal; documentos e planos não são somados.':'Sem total consolidado único confirmado pelo Portal; não foi calculada soma alternativa.',included,excluded};
  });
}

export function buildTimeline(rows:readonly Evidence[],facts:readonly CanonicalFinancialFact[]):DossierEvent[] {
  const factByCode=new Map(facts.map(f=>[f.documentCode,f]));
  return rows.filter(r=>r.date).map(r=>{
    const fact=r.documentCode?factByCode.get(r.documentCode):undefined;
    const stage=fact?.phase==='COMMITMENT'?'Empenho':fact?.phase==='LIQUIDATION'?'Liquidação':fact?.phase==='PAYMENT'?'Ordem de pagamento':r.source==='siop'?'Indicação':r.source==='transferegov'?'Plano / execução':'Registro';
    return {id:`${r.source}:${r.id}`,date:r.date,stage,title:r.status,source:r.source,sourceRecordId:r.id,...(r.documentCode?{documentCode:r.documentCode}:{})};
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}

function coverageArea(key:DossierCoverageArea['key'],label:string,message:string,criteria:DossierCoverageArea['criteria']):DossierCoverageArea {
  const covered=criteria.filter(item=>item.covered).length,total=criteria.length;
  const percentage=total?Math.round(covered*100/total):0;
  return {key,label,percentage,covered,total,status:percentage===100?'complete':percentage>0?'partial':'unavailable',message,criteria};
}

export function buildCoverageAreas(rows:readonly Evidence[],summary:{committed:number|null;settled:number|null;paid:number|null},facts:readonly CanonicalFinancialFact[],physicalExecution:{projects:{projectId:string;name:string|null;situation:string|null;percent:number|null}[]}):DossierCoverageArea[] {
  const has=(predicate:(row:Evidence)=>boolean)=>rows.some(predicate);
  const projects=physicalExecution.projects;
  return [
    coverageArea('identification','Identificação do beneficiário','Confere se as fontes publicaram parte, documento e território do destinatário.',[
      {key:'beneficiary',label:'Nome do beneficiário',covered:has(row=>Boolean(row.beneficiary.trim()))},
      {key:'document',label:'CNPJ do beneficiário',covered:has(row=>row.beneficiaryDocument?.replace(/\D/g,'').length===14)},
      {key:'territory',label:'Município e UF',covered:has(row=>Boolean((row.municipality||row.beneficiaryMunicipality||row.applicationMunicipality)&& (row.uf||row.beneficiaryUf||row.applicationUf)))},
    ]),
    coverageArea('planning','Planejamento e objeto','Mede a presença da classificação, do objeto e dos identificadores de proposta/plano e instrumento.',[
      {key:'classification',label:'Classificação orçamentária',covered:has(row=>Boolean(row.budgetUnit||row.actionCode||row.budgetClassificationCode))},
      {key:'object',label:'Objeto publicado',covered:has(row=>Boolean(row.object?.trim()))},
      {key:'proposal',label:'Proposta ou plano identificado',covered:has(row=>Boolean(row.proposalId||row.proposalNumber||row.operationKind==='action_plan'))},
      {key:'instrument',label:'Instrumento identificado',covered:has(row=>Boolean(row.instrumentId||row.objectStage==='instrument'))},
    ]),
    coverageArea('financial','Execução financeira','Mede valores confirmados por etapa e a existência de documento financeiro canônico.',[
      {key:'committed',label:'Empenhado confirmado',covered:typeof summary.committed==='number'},
      {key:'settled',label:'Liquidado confirmado',covered:typeof summary.settled==='number'},
      {key:'paid',label:'Pago ou repasse publicado',covered:typeof summary.paid==='number'},
      {key:'document',label:'Documento financeiro rastreável',covered:facts.some(fact=>fact.phase!=='OTHER'&&Boolean(fact.documentCode))},
    ]),
    coverageArea('physical','Execução física','Mede somente evidências de projeto e avanço físico publicadas; não presume entrega.',[
      {key:'project',label:'Projeto vinculado',covered:projects.length>0},
      {key:'status',label:'Situação do projeto',covered:projects.some(project=>Boolean(project.situation))},
      {key:'progress',label:'Percentual físico publicado',covered:projects.some(project=>typeof project.percent==='number')},
    ]),
    coverageArea('accountability','Prestação de contas','Mede conexão e resultado publicado da prestação de contas; o conector ainda não está disponível.',[
      {key:'submission',label:'Prestação de contas localizada',covered:false},
      {key:'decision',label:'Parecer ou decisão publicada',covered:false},
    ]),
  ];
}

export function buildDossier(rows:readonly Evidence[],sources:readonly SourceCoverage[],summary:{committed:number|null;settled:number|null;paid:number|null},facts:readonly CanonicalFinancialFact[]){
  const projectRows=rows.filter(r=>r.source==='obrasgov'&&r.projectId);
  const projects=[...new Set(projectRows.map(r=>r.projectId!))].map(projectId=>{
    const records=projectRows.filter(r=>r.projectId===projectId),project=records.find(r=>r.id.startsWith('projeto-'));
    const physical=records.filter(r=>r.physicalPercent!==undefined).sort((a,b)=>b.date.localeCompare(a.date))[0];
    return {projectId,name:project?.projectName||null,situation:project?.status||null,percent:physical?.physicalPercent??null,updatedAt:physical?.date||null,sourceRecordId:physical?.id||project?.id||records[0].id};
  });
  const obrasStatus=statusFor('obrasgov',sources)?.status;
  const physicalExecution={status:projects.length?'ok':obrasStatus||'not_linked',message:projects.length?'Quando publicado, o percentual se refere ao projeto vinculado por UG e NE; não representa a parcela da emenda.':obrasStatus==='ok'?'Nenhum projeto vinculado às NEs consultadas no Obrasgov.':statusFor('obrasgov',sources)?.message||'Execução física sem vínculo oficial confirmado.',projects};
  const accountability={status:'not_connected',message:'Prestação de contas requer vínculo oficial com instrumento ou órgão executor.'};
  return {route:buildRoute(rows,sources),coverageAreas:buildCoverageAreas(rows,summary,facts,physicalExecution),calculations:buildCalculations(summary,rows),timeline:buildTimeline(rows,facts),objects:rows.filter(r=>r.object).map(r=>({stage:r.objectStage||'proposal',value:r.object!,source:r.source,sourceRecordId:r.id})),physicalExecution,accountability};
}
