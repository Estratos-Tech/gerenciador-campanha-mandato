import {AmendmentRow, normalize} from './amendments-core';

export type FinancialCoverage='confirmed'|'partial'|'unavailable'|'conflict';
export type FinancialMetricKey='budget'|'indications'|'proposals'|'committed'|'paidInYear'|'remainsPaid'|'paid'|'withoutCommitment'|'withoutIndication'|'excessIndication'|'indicatedNotCommitted';
export type FinancialSourceCoverage={source:string;status:string;message?:string;checkedAt?:string|null;successAt?:string|null;sourcePublishedAt?:string|null};
export type FinancialMemoryItem={
  source:string;sourceRecordId:string;value:number|null;deduplicationKey:string;
  snapshotAt:string|null;status:string;reason:string;
};
export type FinancialMetric={
  amount:number|null;coverage:FinancialCoverage;formula:string;
  included:FinancialMemoryItem[];excluded:FinancialMemoryItem[];
};
export type AmendmentFinancialProjection={
  amendment:string;paidIncludesRemains:true;reconciliationAlert:string|null;
  sourceCoverage:FinancialSourceCoverage[];
  metrics:Record<FinancialMetricKey,FinancialMetric>;
};

export type ProposalSituation='current'|'not_current'|'unknown'|'not_applicable';

const currentProposalStatus=[
  'distribuicao de recurso a proposta','cadastrad','enviad','em analise','analise','aceit','aprova',
  'autoriza','qualificad','em complementacao','aguardando','celebrad','em execucao','empenhad','paga',
  'plano de acao autorizado','plano de acao em complementacao',
];
const endedProposalStatus=['cancelad','rejeitad','retirad','excluid','arquivad','desist','anulad','nao aprovad','inativ','encerrad'];

/** Pure, source-explicit classification. Unknown situations never become current by default. */
export function classifyProposalSituation(source:string,status:string,objectStage?:AmendmentRow['objectStage']):ProposalSituation{
  if(objectStage!=='proposal')return 'not_applicable';
  const value=normalize(status);
  if(endedProposalStatus.some(token=>value.includes(normalize(token))))return 'not_current';
  if(source==='parcerias'&&value===normalize('distribuicao de recurso a proposta'))return 'current';
  if(currentProposalStatus.some(token=>value.includes(normalize(token))))return 'current';
  return 'unknown';
}

function snapshot(row:AmendmentRow,coverage:readonly FinancialSourceCoverage[]){
  const source=coverage.find(item=>item.source===row.source);
  return row.sourcePublishedAt||row.date||source?.sourcePublishedAt||source?.successAt||source?.checkedAt||null;
}
function memory(row:AmendmentRow,value:number|null,key:string,reason:string,coverage:readonly FinancialSourceCoverage[]):FinancialMemoryItem{
  return {source:row.source,sourceRecordId:row.id,value,deduplicationKey:key,snapshotAt:snapshot(row,coverage),status:row.status,reason};
}
function sourceCoverageStatus(sources:readonly string[],coverage:readonly FinancialSourceCoverage[],hasValue:boolean,extraPartial=false):FinancialCoverage{
  if(!coverage.length)return hasValue?(extraPartial?'partial':'confirmed'):'unavailable';
  const relevant=coverage.filter(item=>sources.includes(item.source));
  if(!relevant.length)return hasValue?'partial':'unavailable';
  const failed=relevant.some(item=>!['ok','partial'].includes(item.status));
  const partial=extraPartial||failed||relevant.some(item=>item.status==='partial');
  return hasValue?(partial?'partial':'confirmed'):'unavailable';
}
function metric(amount:number|null,coverage:FinancialCoverage,formula:string,included:FinancialMemoryItem[]=[],excluded:FinancialMemoryItem[]=[]):FinancialMetric{
  return {amount,coverage,formula,included,excluded};
}
function identity(row:AmendmentRow){
  const document=String(row.beneficiaryDocument||row.beneficiary||'').replace(/\D/g,'');
  return document.length>=11?document:normalize(row.beneficiary)||'sem-beneficiario';
}
function aggregateUnique(rows:readonly {row:AmendmentRow;value:number;key:string}[],coverage:readonly FinancialSourceCoverage[],reason:string){
  const seen=new Map<string,{row:AmendmentRow;value:number;key:string}>(),excluded:FinancialMemoryItem[]=[];
  for(const item of rows){
    const previous=seen.get(item.key);
    if(previous){excluded.push(memory(item.row,item.value,item.key,'Duplicata semântica excluída da soma.',coverage));continue;}
    seen.set(item.key,item);
  }
  const values=[...seen.values()];
  return {amount:values.length?values.reduce((sum,item)=>sum+item.value,0):null,included:values.map(item=>memory(item.row,item.value,item.key,reason,coverage)),excluded};
}

export function projectAmendmentFinancials(amendment:string,rows:readonly AmendmentRow[],sourceCoverage:readonly FinancialSourceCoverage[]=[]):AmendmentFinancialProjection{
  const own=rows.filter(row=>row.amendment===amendment);

  const budgetCandidates=own.filter(row=>row.source==='siop'&&typeof row.budgetAmount==='number').map(row=>{
    const legacy=row.id.split('-');
    return {row,value:row.budgetAmount!,key:JSON.stringify([row.year||Number(amendment.slice(0,4)),amendment,row.budgetProgrammingCode||legacy[1]||'',row.budgetClassificationCode||legacy[2]||''])};
  });
  const budgetGroups=new Map<string,typeof budgetCandidates>();
  for(const candidate of budgetCandidates){const group=budgetGroups.get(candidate.key)||[];group.push(candidate);budgetGroups.set(candidate.key,group);}
  const budgetIncluded:FinancialMemoryItem[]=[],budgetExcluded:FinancialMemoryItem[]=[];let budgetAmount=0,budgetConflict=false;
  for(const [key,group] of budgetGroups){
    const values=[...new Set(group.map(item=>item.value))];
    if(values.length!==1){budgetConflict=true;budgetExcluded.push(...group.map(item=>memory(item.row,item.value,key,'Valores divergentes para a mesma classificação de dotação.',sourceCoverage)));continue;}
    budgetAmount+=values[0];budgetIncluded.push(memory(group[0].row,values[0],key,'Dotação única por exercício, emenda, programação e classificação.',sourceCoverage));
    budgetExcluded.push(...group.slice(1).map(item=>memory(item.row,item.value,key,'Dotação repetida por beneficiário; não somada novamente.',sourceCoverage)));
  }
  const budgetValue=budgetGroups.size&&!budgetConflict?budgetAmount:null;
  const budget=metric(budgetValue,budgetConflict?'conflict':sourceCoverageStatus(['siop'],sourceCoverage,budgetValue!==null),'Soma das classificações únicas da dotação vigente.',budgetIncluded,budgetExcluded);

  const indicationCandidates=own.filter(row=>['siop','parcerias'].includes(row.source)&&typeof row.beneficiaryAmount==='number').map(row=>({
    row,value:row.beneficiaryAmount!,key:JSON.stringify([amendment,identity(row),row.beneficiaryAmount]),
  }));
  const indicationsAggregate=aggregateUnique(indicationCandidates,sourceCoverage,'Indicação publicada e vinculada à emenda.');
  const indications=metric(indicationsAggregate.amount,sourceCoverageStatus(['siop','parcerias'],sourceCoverage,indicationsAggregate.amount!==null),'Soma de indicações publicadas únicas; coincidências entre fontes não são repetidas.',indicationsAggregate.included,indicationsAggregate.excluded);

  const proposalRows=own.filter(row=>row.objectStage==='proposal');
  const proposalCandidates:{row:AmendmentRow;value:number;key:string}[]=[];
  const proposalExcluded:FinancialMemoryItem[]=[];
  for(const row of proposalRows){
    const situation=classifyProposalSituation(row.source,row.status,row.objectStage);
    const attributed=typeof row.amendmentAttributedAmount==='number'?row.amendmentAttributedAmount:(row.source==='investsus-fns'||row.source==='transferegov')&&typeof row.amount==='number'?row.amount:null;
    const key=JSON.stringify([row.proposalId||`${row.source}:${row.transferProgramId||row.id}`]);
    if(situation!=='current'){proposalExcluded.push(memory(row,attributed,key,situation==='unknown'?'Situação não classificada como vigente.':'Situação não vigente.',sourceCoverage));continue;}
    if(attributed===null){proposalExcluded.push(memory(row,null,key,'Valor global ou não atribuído à emenda; excluído.',sourceCoverage));continue;}
    proposalCandidates.push({row,value:attributed,key});
  }
  const proposalAggregate=aggregateUnique(proposalCandidates,sourceCoverage,'Proposta vigente com valor atribuído especificamente à emenda.');
  proposalAggregate.excluded.push(...proposalExcluded);
  const unknownProposal=proposalRows.some(row=>classifyProposalSituation(row.source,row.status,row.objectStage)==='unknown');
  const proposals=metric(proposalAggregate.amount,sourceCoverageStatus(['transferegov','parcerias','investsus-fns'],sourceCoverage,proposalAggregate.amount!==null,unknownProposal),'Soma de propostas vigentes pelo valor atribuído à emenda; valor global não entra.',proposalAggregate.included,proposalAggregate.excluded);

  const portal=own.filter(row=>row.source==='transparencia'&&(row.committed!==undefined||row.paid!==undefined||row.remainsPaid!==undefined));
  const execution=(field:'committed'|'paid'|'remainsPaid',label:string)=>{
    const candidates=portal.filter(row=>typeof row[field]==='number');
    const values=[...new Set(candidates.map(row=>row[field] as number))];
    const conflict=values.length>1,amount=values.length===1?values[0]:null;
    return metric(amount,conflict?'conflict':sourceCoverageStatus(['transparencia'],sourceCoverage,amount!==null),label,
      !conflict&&candidates.length?[memory(candidates[0],amount,`${amendment}:${field}`,'Total consolidado publicado pelo Portal da Transparência.',sourceCoverage)]:[],
      candidates.slice(conflict?0:1).map(row=>memory(row,row[field] as number,`${amendment}:${field}`,conflict?'Totais divergentes publicados para a mesma etapa.':'Total repetido; não somado novamente.',sourceCoverage)));
  };
  const committed=execution('committed','Total empenhado consolidado pelo Portal da Transparência.');
  const paidInYear=execution('paid','Total pago no exercício publicado pelo Portal da Transparência.');
  const remainsPaid=execution('remainsPaid','Total de restos a pagar pagos publicado pelo Portal da Transparência.');
  const paidConfirmed=paidInYear.coverage==='confirmed'&&remainsPaid.coverage==='confirmed'&&paidInYear.amount!==null&&remainsPaid.amount!==null;
  const paid=metric(paidConfirmed?paidInYear.amount!+remainsPaid.amount!:null,paidConfirmed?'confirmed':paidInYear.coverage==='conflict'||remainsPaid.coverage==='conflict'?'conflict':paidInYear.amount!==null||remainsPaid.amount!==null?'partial':'unavailable','Pago = pago no exercício + restos a pagar pagos.',[...paidInYear.included,...remainsPaid.included],[...paidInYear.excluded,...remainsPaid.excluded]);

  const derived=(right:FinancialMetric,label:string,formula:string)=>{
    const confirmed=budget.coverage==='confirmed'&&right.coverage==='confirmed'&&budget.amount!==null&&right.amount!==null;
    return metric(confirmed?Math.max(budget.amount!-right.amount!,0):null,confirmed?'confirmed':budget.coverage==='conflict'||right.coverage==='conflict'?'conflict':budget.amount!==null||right.amount!==null?'partial':'unavailable',formula,confirmed?[...budget.included,...right.included]:[],confirmed?[]:[...budget.excluded,...right.excluded,{source:'projection',sourceRecordId:amendment,value:null,deduplicationKey:label,snapshotAt:null,status:'not_calculated',reason:'Cálculo não executado porque todos os operandos não estão confirmados.'}]);
  };
  const withoutCommitment=derived(committed,'withoutCommitment','Sem empenho = máximo(dotação − empenhado, 0).');
  const withoutIndication=derived(indications,'withoutIndication','Sem indicação = máximo(dotação − indicação vigente, 0).');
  const excessConfirmed=budget.coverage==='confirmed'&&indications.coverage==='confirmed'&&budget.amount!==null&&indications.amount!==null;
  const excessIndication=metric(excessConfirmed?Math.max(indications.amount!-budget.amount!,0):null,excessConfirmed?'confirmed':budget.coverage==='conflict'||indications.coverage==='conflict'?'conflict':budget.amount!==null||indications.amount!==null?'partial':'unavailable','Excesso indicado = máximo(indicação vigente − dotação, 0).',excessConfirmed?[...indications.included,...budget.included]:[],[]);
  const commitmentGapConfirmed=indications.coverage==='confirmed'&&committed.coverage==='confirmed'&&indications.amount!==null&&committed.amount!==null;
  const indicatedNotCommitted=metric(commitmentGapConfirmed?Math.max(indications.amount!-committed.amount!,0):null,commitmentGapConfirmed?'confirmed':indications.coverage==='conflict'||committed.coverage==='conflict'?'conflict':indications.amount!==null||committed.amount!==null?'partial':'unavailable','Indicado ainda não empenhado = máximo(indicação vigente − empenhado, 0).',commitmentGapConfirmed?[...indications.included,...committed.included]:[],commitmentGapConfirmed?[]:[...indications.excluded,...committed.excluded,{source:'projection',sourceRecordId:amendment,value:null,deduplicationKey:'indicatedNotCommitted',snapshotAt:null,status:'not_calculated',reason:'Cálculo não executado porque indicação e empenhado não estão ambos confirmados.'}]);
  const reconciliationAlert=excessIndication.amount!==null&&excessIndication.amount>0?'As indicações publicadas excedem a dotação confirmada. O excesso é não reconciliado e não representa recurso disponível.':null;

  return {amendment,paidIncludesRemains:true,reconciliationAlert,sourceCoverage:[...sourceCoverage],metrics:{budget,indications,proposals,committed,paidInYear,remainsPaid,paid,withoutCommitment,withoutIndication,excessIndication,indicatedNotCommitted}};
}
