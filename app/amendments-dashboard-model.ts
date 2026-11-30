import type {Coverage,Unified} from './amendments-types';
import {reportCnpj} from './amendment-report-projection';
import {prototypeAmendment, proposalSummary, allAmendmentProposalSections} from './amendment-prototype-model';
import {buildAmendmentMap, municipalityKey, publishedAmendmentLocation, summarizeMunicipalityIndicators, summarizeMunicipalityIndications, summarizeMunicipalityExecution} from './amendments-map-model';

export const dashboardFields=[['budget','Dotação atual'],['committed','Empenhado'],['paid','Pago'],['withoutCommitment','Sem empenho']] as const;
const uniqueAmendments=(rows:readonly Unified[])=>[...new Map(rows.map(row=>[row.amendment,row])).values()];
const confirmedAmount=(row:Unified,key:keyof NonNullable<Unified['financial']>['metrics'])=>{
  const metric=row.financial?.metrics[key];
  return metric?.coverage==='confirmed'&&metric.amount!==null&&Number.isFinite(metric.amount)&&metric.amount>=0
    ? metric.amount:null;
};
export function rankUncommittedAmendments(rows: readonly Unified[], limit = 5) {
  const unique = uniqueAmendments(rows);
  const confirmed = unique.flatMap(row => {
    const metric = row.financial?.metrics.withoutCommitment;
    return metric?.coverage === 'confirmed' && metric.amount !== null &&
      Number.isFinite(metric.amount) && metric.amount >= 0
      ? [{amendment: row.amendment, amount: metric.amount}]
      : [];
  });
  const positive = confirmed.filter(item => item.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.amendment.localeCompare(b.amendment));
  return {items: positive.slice(0, Math.max(0, limit)), positiveCount: positive.length,
    covered: confirmed.length, total: unique.length};
}
export function amendmentExecutionStages(rows:readonly Unified[]){
  const unique=uniqueAmendments(rows);
  const counts={paid:0,committed:0,budget:0,zero:0,unavailable:0};
  for(const row of unique){
    const budget=confirmedAmount(row,'budget');
    const committed=confirmedAmount(row,'committed');
    const paid=confirmedAmount(row,'paid');
    if(budget===null||committed===null||paid===null){counts.unavailable++;continue;}
    if(paid>0)counts.paid++;
    else if(committed>0)counts.committed++;
    else if(budget>0)counts.budget++;
    else counts.zero++;
  }
  return {counts,total:unique.length,classified:unique.length-counts.unavailable};
}
export function rankIndicationPressure(rows:readonly Unified[],limit=5){
  const unique=uniqueAmendments(rows);
  const items=unique.map(row=>({
    amendment:row.amendment,
    aboveBudget:confirmedAmount(row,'excessIndication'),
    notCommitted:confirmedAmount(row,'indicatedNotCommitted'),
  })).filter(item=>(item.aboveBudget??0)>0||(item.notCommitted??0)>0)
    .sort((a,b)=>Math.max(b.aboveBudget??0,b.notCommitted??0)-Math.max(a.aboveBudget??0,a.notCommitted??0)||a.amendment.localeCompare(b.amendment));
  return {items:items.slice(0,Math.max(0,limit)),positiveCount:items.length,total:unique.length,
    aboveBudgetCovered:unique.filter(row=>confirmedAmount(row,'excessIndication')!==null).length,
    notCommittedCovered:unique.filter(row=>confirmedAmount(row,'indicatedNotCommitted')!==null).length};
}

export const insightMetricKeys=['budget','indications','proposals','committed','paid'] as const;
export function amendmentCoverageMatrix(rows:readonly Unified[]){
  return uniqueAmendments(rows).map(row=>({
    amendment:row.amendment,
    programs:[...new Set([...(row.programIdentities||[]).map(program=>program.name?.trim()).filter((name):name is string=>Boolean(name)),...row.rows.map(record=>record.budgetProgramName?.trim()).filter((name):name is string=>Boolean(name))])],
    ministries:[...new Set((row.programIdentities||[]).map(program=>program.ministry?.trim()).filter((name):name is string=>Boolean(name)))],
    areas:[...new Set(row.rows.map(record=>record.budgetUnitName?.trim()).filter((name):name is string=>Boolean(name)))],
    actions:[...new Set(row.rows.map(record=>record.actionName?.trim()).filter((name):name is string=>Boolean(name)))],
    cells:insightMetricKeys.map(key=>({key,coverage:row.financial?.metrics[key]?.coverage==='confirmed'&&row.financial.metrics[key].amount===null?'unavailable':row.financial?.metrics[key]?.coverage||'unavailable',amount:row.financial?.metrics[key]?.amount??null})),
  }));
}

export function amendmentExecutionComparison(rows:readonly Unified[]){
  return uniqueAmendments(rows).map(row=>({
    amendment:row.amendment,
    budget:confirmedAmount(row,'budget'),
    committed:confirmedAmount(row,'committed'),
    paid:confirmedAmount(row,'paid'),
  })).sort((a,b)=>(b.budget??-1)-(a.budget??-1)||a.amendment.localeCompare(b.amendment));
}

export const proposalSituationLabels={
  complementation:'Em complementação',
  overdue:'Atrasada',
  analysis:'Em análise',
  formalization:'Aguardando formalização',
  approved:'Aprovada',
  awaitingPayment:'Aguardando pagamento',
  paid:'Pagamento publicado',
  other:'Outras situações publicadas',
} as const;
export type ProposalSituation=keyof typeof proposalSituationLabels;
export function amendmentProposalSituations(rows:readonly Unified[],sources:readonly Coverage[]=[]){
  const counts:Record<ProposalSituation,number>={complementation:0,overdue:0,analysis:0,formalization:0,approved:0,awaitingPayment:0,paid:0,other:0};
  let proposals=0,covered=0,unrepresented=0;
  const unique=uniqueAmendments(rows);
  for(const row of unique){
    const financial=row.financial?{...row.financial,sourceCoverage:row.financial.sourceCoverage?.length?row.financial.sourceCoverage:sources.filter(source=>source.year===undefined||source.year===row.essential.year)}:undefined;
    if(financial?.metrics.proposals&&proposalSummary(row.rows,financial,row.essential?.budgetUnits||[]).coverageComplete)covered++;
    const register=allAmendmentProposalSections(prototypeAmendment(row.financial?.metrics.proposals?row:{...row,financial:undefined})).filter(proposal=>proposal.current);
    const proposalAmount=confirmedAmount(row,'proposals');
    if(!register.length&&proposalAmount!==null&&proposalAmount>0)unrepresented++;
    for(const proposal of register){
      if(!proposal.current)continue;
      proposals++;
      const {owner,tone}=proposal.status;
      const key:ProposalSituation=owner==='Atrasada'?'overdue'
        :owner==='Aguardando resposta do proponente'||/complementa/i.test(proposal.status.primary)?'complementation'
        :owner==='Aguardando pagamento'||owner==='Pagamento parcial publicado'?'awaitingPayment'
        :owner==='Com o órgão responsável'?'formalization'
        :owner==='Com o ministério'?'analysis'
        :tone==='success'?'paid':'other';
      const resolved=key==='other'&&/aprovad|aceit/i.test(proposal.status.primary)?'approved':key;
      counts[resolved]++;
    }
  }
  return {counts,proposals,covered,total:unique.length,unrepresented};
}

export function amendmentTerritoryRanking(rows:readonly Unified[],limit=Number.MAX_SAFE_INTEGER){
  const map=buildAmendmentMap(rows);
  const beneficiaries=new Map<string,Set<string>>();
  for(const row of uniqueAmendments(rows))for(const record of row.rows){
    if(record.amendment!==row.amendment||(record.year!==undefined&&record.year!==row.essential?.year))continue;
    if(!['indication','proposal'].includes(record.objectStage||'')&&!['indication','proposal_recipient','plan_beneficiary'].includes(record.beneficiaryRole||''))continue;
    const location=publishedAmendmentLocation(record);
    const cnpj=reportCnpj(record.beneficiaryDocument||'')||reportCnpj(record.beneficiary||'');
    if(!location?.municipality||!cnpj)continue;
    const key=`${location.uf}:${municipalityKey(location.municipality)}`;
    const set=beneficiaries.get(key)||new Set<string>();set.add(cnpj);beneficiaries.set(key,set);
  }
  const items=map.states.flatMap(state=>state.municipalities.filter(item=>item.name!=='Município não publicado').map(item=>({
    uf:state.uf,name:item.name,amendments:item.amendments,
    beneficiaries:beneficiaries.get(`${state.uf}:${municipalityKey(item.name)}`)?.size||0,
    metrics:{...summarizeMunicipalityIndicators(item.amendments,rows),...summarizeMunicipalityExecution(state.uf,item.name,item.amendments,rows),municipalIndications:summarizeMunicipalityIndications(state.uf,item.name,item.amendments,rows)},
  }))).sort((a,b)=>b.amendments.length-a.amendments.length||b.beneficiaries-a.beneficiaries||a.name.localeCompare(b.name,'pt-BR'));
  return {items:items.slice(0,Math.max(0,limit)),places:items.length,mapped:map.mapped,total:map.total};
}
export function dashboardModel(rows:readonly Unified[]){
  const unique=uniqueAmendments(rows);
  const metrics=dashboardFields.map(([key,label])=>{
    const confirmed=unique.map(row=>row.financial?.metrics[key]).filter(metric=>metric?.coverage==='confirmed'&&metric.amount!==null&&Number.isFinite(metric.amount));
    return {key,label,amount:confirmed.length?confirmed.reduce((sum,metric)=>sum+metric!.amount!,0):null,covered:confirmed.length,total:unique.length};
  });
  const beneficiaries=new Map<string,{key:string;document:string|null;names:Set<string>;amendments:Map<string,Unified>}>();
  for(const row of unique)for(const record of row.rows||[]){
    if(record.amendment!==row.amendment||(record.year!==undefined&&record.year!==row.essential?.year))continue;
    const document=reportCnpj(record.beneficiaryDocument||'')||reportCnpj(record.beneficiary||'');
    if(record.officialClassification&&!document)continue;
    if(!document&&!record.beneficiary?.trim())continue;
    // Without a full CNPJ, names never unite identities across records or sources.
    const key=document||JSON.stringify([row.amendment,record.source,record.id]);
    const item=beneficiaries.get(key)||{key,document,names:new Set<string>(),amendments:new Map<string,Unified>()};
    if(record.beneficiary&&!reportCnpj(record.beneficiary))item.names.add(record.beneficiary);
    item.amendments.set(row.amendment,row);beneficiaries.set(key,item);
  }
  const paid=unique.filter(row=>{const metric=row.financial?.metrics.paid;return metric?.coverage==='confirmed'&&metric.amount!==null&&metric.amount>0;}).length;
  const pending=unique.filter(row=>{const metric=row.financial?.metrics.withoutCommitment;return metric?.coverage==='confirmed'&&metric.amount!==null&&metric.amount>0;}).length;
  const incomplete=unique.filter(row=>dashboardFields.some(([key])=>row.financial?.metrics[key]?.coverage!=='confirmed'||row.financial.metrics[key].amount===null)).length;
  return {metrics,beneficiaries:[...beneficiaries.values()],total:unique.length,paid,pending,incomplete};
}
