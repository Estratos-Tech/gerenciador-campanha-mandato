import type {AmendmentRow} from './amendments-core';
import {normalize} from './amendment-text-normalization';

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

function projectionSituation(row: AmendmentRow): ProposalSituation {
  if (row.operationKind === 'action_plan') {
    if (/impedid|cancelad|anulad/.test(normalize(row.status))) return 'not_current';
    if (row.workPlanStatus) return classifyProposalSituation(row.source, row.workPlanStatus, row.objectStage);
  }
  return classifyProposalSituation(row.source, row.status, row.objectStage);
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
  let conflict=false;
  for(const item of rows){
    const previous=seen.get(item.key);
    if(previous&&previous.value!==item.value)conflict=true;
    if(previous){excluded.push(memory(item.row,item.value,item.key,'Duplicata semântica excluída da soma.',coverage));continue;}
    seen.set(item.key,item);
  }
  const values=[...seen.values()];
  return {conflict,amount:values.length&&!conflict?values.reduce((sum,item)=>sum+item.value,0):null,included:values.map(item=>memory(item.row,item.value,item.key,reason,coverage)),excluded};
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

  const siopIndications=own.filter(row=>row.source==='siop'&&typeof row.beneficiaryAmount==='number');
  const partnershipIndications=own.filter(row=>row.source==='parcerias'&&typeof row.beneficiaryAmount==='number');
  const discretionaryIndications=own.filter(row=>row.source==='discricionarias'&&row.objectStage==='indication'&&typeof row.amount==='number'&&/^\d{14}$/.test(String(row.beneficiaryDocument||'')));
  const classification=(row:AmendmentRow)=>[row.budgetProgrammingCode||row.id.split('-')[1]||'',row.budgetClassificationCode||row.id.split('-')[2]||'',row.expenseGroup||''].join('|');
  const indicationFormula='Indicação vigente do SIOP por beneficiário e classificação, acrescida apenas de indicação distinta sem proposta publicada em Discricionárias e Legais. Parcerias não é somada; FNAS pode corroborar o vínculo.';
  const siopCandidates=siopIndications.map(row=>({row,value:row.beneficiaryAmount!,key:JSON.stringify([amendment,identity(row),row.beneficiaryAmount,classification(row)])}));
  const siopAggregate=aggregateUnique(siopCandidates,sourceCoverage,'Indicação vigente publicada pelo SIOP.');
  let indications:FinancialMetric;
  if(siopIndications.length){
    let unresolved=false;
    const siopByDocument=new Map<string,number>();
    for(const item of new Map(siopCandidates.map(candidate=>[candidate.key,candidate])).values())
      siopByDocument.set(identity(item.row),(siopByDocument.get(identity(item.row))||0)+Math.round(item.value*100));
    const fnasRows=own.filter(row=>row.source==='fnas'&&['fund_transfer','fund_programming'].includes(row.operationKind||'')&&typeof row.amount==='number');
    const fnasByDocument=new Map<string,number>();
    for(const row of fnasRows)if(/^\d{14}$/.test(String(row.beneficiaryDocument||'')))
      fnasByDocument.set(row.beneficiaryDocument!,(fnasByDocument.get(row.beneficiaryDocument!)||0)+Math.round(row.amount!*100));
    const fnasStatus=sourceCoverage.find(item=>item.source==='fnas')?.status;
    const fnasCorroborates=fnasRows.length>0&&['ok','partial'].includes(fnasStatus||'')&&fnasByDocument.size===siopByDocument.size&&fnasRows.every(row=>/^\d{14}$/.test(String(row.beneficiaryDocument||'')))&&
      [...siopByDocument].every(([document,cents])=>fnasByDocument.get(document)===cents);
    const discretionaryCandidates=discretionaryIndications.map(row=>({row,value:row.amount!,key:JSON.stringify([amendment,identity(row),row.transferProgramId||'',row.amount])}));
    const discretionaryAggregate=aggregateUnique(discretionaryCandidates,sourceCoverage,'Indicação distinta sem proposta publicada no arquivo oficial de Discricionárias e Legais.');
    const extraIndications:FinancialMemoryItem[]=[],discretionaryEvidence:FinancialMemoryItem[]=[];
    for(const item of discretionaryAggregate.included){
      const row=discretionaryIndications.find(candidate=>candidate.id===item.sourceRecordId)!;
      const matches=siopIndications.filter(other=>identity(other)===identity(row));
      if(!matches.length)extraIndications.push(item);
      else if(matches.some(other=>other.beneficiaryAmount===row.amount))discretionaryEvidence.push({...item,reason:'Mesmo beneficiário e valor já publicados pelo SIOP; não somados novamente.'});
      else{unresolved=true;discretionaryEvidence.push({...item,reason:'Valor do arquivo de Discricionárias e Legais diverge da indicação SIOP para o mesmo beneficiário.'});}
    }
    const parceriasEvidence=partnershipIndications.map(row=>{
      const matches=siopIndications.filter(other=>identity(other)===identity(row)&&other.beneficiaryAmount===row.beneficiaryAmount&&(!row.expenseGroup||row.expenseGroup===other.expenseGroup));
      const classes=[...new Set(matches.map(classification))];
      if(classes.length!==1&&!fnasCorroborates)unresolved=true;
      const reason=classes.length===1?'Beneficiário e valor coincidem com uma classificação única do SIOP; não somados novamente.':fnasCorroborates?'Valor de Parcerias não corresponde ao SIOP; programação FNAS corrobora a indicação SIOP por CNPJ e valor. Não somado.':classes.length>1?'Vínculo ambíguo: o mesmo valor aparece em mais de uma classificação do SIOP.':'Valor ou beneficiário de Parcerias sem correspondência segura na indicação vigente do SIOP.';
      return memory(row,row.beneficiaryAmount!,JSON.stringify([amendment,identity(row),row.transferProgramId||'',row.beneficiaryAmount]),reason,sourceCoverage);
    });
    const conflict=unresolved||siopAggregate.conflict||discretionaryAggregate.conflict;
    const amount=siopAggregate.amount===null||discretionaryAggregate.conflict?null:siopAggregate.amount+extraIndications.reduce((sum,item)=>sum+item.value!,0);
    const sources=extraIndications.length?['siop','discricionarias']:['siop'];
    const incompleteDiscretionary=extraIndications.length>0&&sourceCoverage.length>0&&!sourceCoverage.some(item=>item.source==='discricionarias'&&item.status==='ok');
    const coverage=conflict?'conflict':incompleteDiscretionary||fnasCorroborates&&fnasStatus==='partial'&&parceriasEvidence.some(item=>item.reason.startsWith('Valor de Parcerias não corresponde'))?'partial':sourceCoverageStatus(sources,sourceCoverage,amount!==null);
    indications=metric(conflict?null:amount,coverage,indicationFormula,[...siopAggregate.included,...extraIndications],[...siopAggregate.excluded,...discretionaryAggregate.excluded,...discretionaryEvidence,...parceriasEvidence]);
  }else{
    const fallback=aggregateUnique(partnershipIndications.map(row=>({row,value:row.beneficiaryAmount!,key:JSON.stringify([amendment,identity(row),row.transferProgramId||'',row.beneficiaryAmount,row.expenseGroup||''])})),sourceCoverage,'Indicação publicada em Parcerias; SIOP não disponível para confirmar vigência.');
    indications=metric(fallback.amount,fallback.conflict?'conflict':fallback.amount!==null?'partial':'unavailable',indicationFormula,fallback.included,fallback.excluded);
  }

  const proposalRows=own.filter(row=>row.objectStage==='proposal'&&!row.id.startsWith('public-plan-history-'));
  const proposalCandidates:{row:AmendmentRow;value:number;key:string}[]=[];
  const proposalExcluded:FinancialMemoryItem[]=[];
  for(const row of proposalRows){
    const linked=proposalRows.find(other=>other.source===row.source&&other.proposalId&&other.proposalId===row.proposalId&&other.id.startsWith('proposta-'));
    const situation=projectionSituation(linked || row);
    const attributed=typeof row.amendmentAttributedAmount==='number'?row.amendmentAttributedAmount:(row.source==='investsus-fns'||row.source==='transferegov')&&typeof row.amount==='number'?row.amount:null;
    const key=JSON.stringify([row.proposalNumber||row.proposalId||`${row.source}:${row.id}`]);
    if(row.id.startsWith('distribuicao-')&&typeof linked?.amendmentAttributedAmount==='number'){proposalExcluded.push(memory(row,attributed,key,'Distribuição incluída na parcela total da proposta; não somada novamente.',sourceCoverage));continue;}
    if(situation!=='current'){proposalExcluded.push(memory(row,attributed,key,situation==='unknown'?'Situação não classificada como vigente.':'Situação não vigente.',sourceCoverage));continue;}
    if(attributed===null){proposalExcluded.push(memory(row,null,key,'Valor global ou não atribuído à emenda; excluído.',sourceCoverage));continue;}
    proposalCandidates.push({row,value:attributed,key});
  }
  const proposalAggregate=aggregateUnique(proposalCandidates,sourceCoverage,'Proposta vigente com valor atribuído especificamente à emenda.');
  proposalAggregate.excluded.push(...proposalExcluded);
  const unknownProposal=proposalRows.some(row=>projectionSituation(row)==='unknown');
  const proposalSources=[...new Set(proposalRows.map(row=>row.source))];
  if(own.some(row=>String(row.budgetUnit||'').startsWith('36'))&&!proposalSources.includes('investsus-fns'))proposalSources.push('investsus-fns');
  if(own.some(row=>row.source==='siop' && ['30','40','50'].includes(row.applicationMode || '') && row.actionCode!=='0EC2' && row.budgetUnit!=='55901')){
    if(!proposalSources.includes('discricionarias'))proposalSources.push('discricionarias');
  }
  const missingDiscretionaryCoverage=proposalSources.includes('discricionarias') && sourceCoverage.length>0 && !sourceCoverage.some(item=>item.source==='discricionarias' && item.status==='ok');
  const proposals=metric(proposalAggregate.amount,proposalAggregate.conflict?'conflict':sourceCoverageStatus(proposalSources,sourceCoverage,proposalAggregate.amount!==null,unknownProposal||missingDiscretionaryCoverage),'Soma de propostas vigentes pelo valor atribuído à emenda; valor global não entra.',proposalAggregate.included,proposalAggregate.excluded);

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
  const reconciliationAlert=excessIndication.amount!==null&&excessIndication.amount>0?'As indicações publicadas excedem a dotação confirmada; a diferença não representa recurso disponível.':null;

  return {amendment,paidIncludesRemains:true,reconciliationAlert,sourceCoverage:[...sourceCoverage],metrics:{budget,indications,proposals,committed,paidInYear,remainsPaid,paid,withoutCommitment,withoutIndication,excessIndication,indicatedNotCommitted}};
}
