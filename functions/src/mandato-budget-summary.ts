import type {FinancialCoverage,FinancialMetricKey} from './amendment-financial-projection';
import {projectMandatoBudgetBands,type BudgetBandInput} from './mandato-budget-bands';
import {projectMandatoBudgetTerritory,combineMandatoBudgetTerritories,type BudgetTerritoryInput} from './mandato-budget-territory';

import {projectMandatoBudgetMunicipalities,combineMandatoBudgetMunicipalities,type MunicipalBudgetInput} from './mandato-budget-municipalities';

import {projectMandatoBudgetOrgans,combineMandatoBudgetOrgans,type BudgetOrganInput} from './mandato-budget-organs';

const metricKeys=['budget','indications','proposals','committed','settled','paidInYear','remainsPaid','paid',
  'withoutCommitment','withoutIndication','excessIndication','indicatedNotCommitted'] as const;
type SummaryKey=typeof metricKeys[number];
type InputRow=BudgetBandInput&BudgetTerritoryInput&MunicipalBudgetInput&BudgetOrganInput;

function metricFor(row:InputRow,key:SummaryKey){
  return key==='settled'?undefined:row.financial?.metrics?.[key satisfies FinancialMetricKey];
}

type SummaryMetric={
  key:SummaryKey;amount:number|null;knownAmount:number|null;coverage:FinancialCoverage;
  contributions:{amendment:string;coverage:FinancialCoverage;amount:number|null}[];
};
function aggregateMetric(key:SummaryKey,contributions:SummaryMetric['contributions'],scopeComplete:boolean){
  const counts={confirmed:0,partial:0,unavailable:0,conflict:0};
  let cents=0;
  for(const item of contributions){
    counts[item.coverage]++;
    if(item.coverage==='confirmed'&&item.amount!==null){
      const addition=Math.round(item.amount*100);
      if(!Number.isSafeInteger(addition)||!Number.isSafeInteger(cents+addition))
        throw new Error('Valor orçamentário acima do limite de precisão.');
      cents+=addition;
    }
  }
  const coverage:FinancialCoverage=counts.conflict?'conflict':
    !counts.confirmed?'unavailable':scopeComplete&&counts.confirmed===contributions.length?'confirmed':'partial';
  const knownAmount=counts.confirmed?cents/100:null;
  return {key,amount:coverage==='confirmed'?knownAmount:null,knownAmount,coverage,counts,contributions};
}
function budgetFunnel(metrics:readonly SummaryMetric[],total:number,scopeComplete:boolean){
  const stages=['budget','indications','committed','settled','paid'].map(key=>{
    const metric=metrics.find(item=>item.key===key)!;
    return {key,amount:metric.amount,knownAmount:metric.knownAmount,coverage:metric.coverage};
  });
  const comparisons=([['budget','indications'],['indications','committed'],['committed','paid']] as const).map(([base,key])=>{
    const denominator=metrics.find(metric=>metric.key===base)!;
    const numerator=metrics.find(metric=>metric.key===key)!;
    const baseValues=new Map(denominator.contributions.map(item=>[item.amendment,item]));
    let numeratorCents=0,denominatorCents=0;
    const amendments:string[]=[];
    for(const item of numerator.contributions){
      const other=baseValues.get(item.amendment);
      if(item.coverage!=='confirmed'||other?.coverage!=='confirmed'||item.amount===null||other.amount===null)continue;
      numeratorCents+=Math.round(item.amount*100);
      denominatorCents+=Math.round(other.amount*100);
      if(!Number.isSafeInteger(numeratorCents)||!Number.isSafeInteger(denominatorCents))
        throw new Error('Base do funil acima do limite de precisão.');
      amendments.push(item.amendment);
    }
    const reason=!amendments.length?'NO_COMPARABLE_AMENDMENTS':
      !scopeComplete||amendments.length!==total?'INCOMPLETE_COVERAGE':
      denominatorCents<=0?'NO_POSITIVE_BASE':'CALCULATED';
    return {base,key,amendments,total,
      numerator:amendments.length?numeratorCents/100:null,
      denominator:amendments.length?denominatorCents/100:null,
      ratePercent:reason==='CALCULATED'?Number((numeratorCents/denominatorCents*100).toFixed(2)):null,reason};
  });
  return {version:1 as const,stages,comparisons};
}

function attentionIndications(rows:readonly InputRow[]){
  const items=rows.flatMap(row=>{
    const excess=metricFor(row,'excessIndication');
    const gap=metricFor(row,'indicatedNotCommitted');
    const confirmed=(value:typeof excess)=>value?.coverage==='confirmed'&&typeof value.amount==='number'&&Number.isFinite(value.amount)?value.amount:null;
    const excessAmount=confirmed(excess),gapAmount=confirmed(gap);
    const priority=Math.max(excessAmount??0,gapAmount??0);
    if(priority<=0)return [];
    return [{amendment:row.amendment,priority,
      excessIndication:{amount:excessAmount,coverage:excess?.coverage??'unavailable'},
      indicatedNotCommitted:{amount:gapAmount,coverage:gap?.coverage??'unavailable'}}];
  });
  items.sort((a,b)=>b.priority-a.priority||a.amendment.localeCompare(b.amendment));
  return {version:1 as const,basis:'MAX_CONFIRMED_INDIVIDUAL_BALANCE' as const,
    limit:5,eligible:items.length,items:items.slice(0,5)};
}

function ministerialAxes(ministries:{organs:{key:string;year:number;code:string;name:string}[];unclassifiedAmendments:number}){
  return {version:1 as const,basis:'SIOP_BUDGET_ORGAN' as const,
    options:ministries.organs.map(({key,year,code,name})=>({key,year,code,name})),
    unclassifiedAmendments:ministries.unclassifiedAmendments};
}

function temporalExecution(year:number){
  const points=Array.from({length:12},(_,index)=>({month:index+1,paid:null as number|null,budget:null as number|null,
    ratePercent:null as number|null,coverage:'unavailable' as const}));
  return {version:1 as const,year,basis:'CUMULATIVE_PAID_OVER_MONTHLY_DOTATION' as const,
    series:[
      {key:'mandate' as const,status:'unavailable' as const,reason:'MONTHLY_HISTORY_NOT_MATERIALIZED' as const,points},
      {key:'caucus' as const,status:'unavailable' as const,reason:'COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED' as const,points:[]},
      {key:'chamber' as const,status:'unavailable' as const,reason:'COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED' as const,points:[]},
    ]};
}

function budgetStageProgress(metrics:readonly SummaryMetric[]){
  const budget=metrics.find(item=>item.key==='budget');
  const keys=['budget','indications','committed','paid'] as const;
  return {version:1 as const,basis:'DOTATION' as const,stages:keys.map(key=>{
    const stage=metrics.find(item=>item.key===key);
    const reason=!budget||!stage||!budget.contributions.length?'NO_COMPARABLE_AMENDMENTS':
      budget.coverage==='conflict'||stage.coverage==='conflict'?'CONFLICT':
      budget.coverage!=='confirmed'||stage.coverage!=='confirmed'||budget.amount===null||stage.amount===null?'INCOMPLETE_COVERAGE':
      budget.amount<=0?'NO_POSITIVE_BASE':'CALCULATED';
    return {key,coverage:stage?.coverage??'unavailable',ratePercent:reason==='CALCULATED'?
      Number((stage!.amount!/budget!.amount!*100).toFixed(2)):null,reason};
  })};
}

/** Aggregates one authorized exercise after the existing financial projection. */
export function projectMandatoBudgetSummary(
  scope:{year:number;authorCode:string},rows:readonly InputRow[],scopeComplete:boolean,
){
  if(!Number.isInteger(scope.year)||scope.year<2009||!/^\d{1,8}$/.test(scope.authorCode))
    throw new Error('Recorte orçamentário inválido.');
  const seen=new Set<string>();
  const pattern=new RegExp(`^${scope.year}${scope.authorCode}\\d{${8-scope.authorCode.length}}$`);
  for(const row of rows){
    if(!pattern.test(row.amendment)||seen.has(row.amendment)||
      (row.financial&&row.financial.amendment!==row.amendment))
      throw new Error('Projeções orçamentárias ambíguas ou fora do recorte.');
    seen.add(row.amendment);
  }
  const metrics=metricKeys.map(key=>{
      const contributions=rows.map(row=>{
        const metric=metricFor(row,key);
        let coverage:FinancialCoverage='unavailable';
        if(metric?.coverage==='conflict')coverage='conflict';
        else if((metric?.coverage==='confirmed'||metric?.coverage==='partial')&&
          typeof metric.amount==='number'&&Number.isFinite(metric.amount))coverage=metric.coverage;
        const amount=coverage==='confirmed'?metric!.amount:null;
        return {amendment:row.amendment,coverage,amount};
      });
      return aggregateMetric(key,contributions,scopeComplete);
    });
  const ministries=projectMandatoBudgetOrgans(rows,scopeComplete);
  return {
    version:1 as const,year:scope.year,amendments:rows.length,scopeComplete,bands:projectMandatoBudgetBands(rows),
    metrics,funnel:budgetFunnel(metrics,rows.length,scopeComplete),
    extensions:{version:2 as const,attentionIndications:attentionIndications(rows),
      ministerialAxes:ministerialAxes(ministries),temporalExecution:temporalExecution(scope.year),
      budgetStageProgress:budgetStageProgress(metrics)},
    territory:projectMandatoBudgetTerritory(rows,scopeComplete),
    municipalTerritory:projectMandatoBudgetMunicipalities(rows,scopeComplete),
    ministries,
  };
}

export function combineMandatoBudgetSummaries(summaries:readonly ReturnType<typeof projectMandatoBudgetSummary>[],years:readonly number[]){
  if(!years.length||new Set(years).size!==years.length||years.some(year=>!Number.isInteger(year)||year<2009))
    throw new Error('Exercícios do consolidado inválidos.');
  const seen=new Set<number>();
  for(const summary of summaries){
    if(!years.includes(summary.year)||seen.has(summary.year))throw new Error('Exercícios duplicados ou fora do recorte.');
    seen.add(summary.year);
  }
  const unavailableYears=years.filter(year=>!seen.has(year));
  const scopeComplete=!unavailableYears.length&&summaries.every(summary=>summary.scopeComplete);
  const metrics=metricKeys.map(key=>aggregateMetric(key,
    summaries.flatMap(summary=>summary.metrics.find(metric=>metric.key===key)!.contributions),scopeComplete));
  const amendments=summaries.reduce((sum,summary)=>sum+summary.amendments,0);
  const firstBands=projectMandatoBudgetBands([]);
  const assignments=summaries.flatMap(summary=>summary.bands.assignments);
  for(const assignment of assignments)firstBands.counts[assignment.band]++;
  const attentionItems=summaries.flatMap(summary=>summary.extensions.attentionIndications.items);
  attentionItems.sort((a,b)=>b.priority-a.priority||a.amendment.localeCompare(b.amendment));
  const attentionIndications={version:1 as const,basis:'MAX_CONFIRMED_INDIVIDUAL_BALANCE' as const,limit:5,
    eligible:summaries.reduce((sum,summary)=>sum+summary.extensions.attentionIndications.eligible,0),items:attentionItems.slice(0,5)};
  const ministries=combineMandatoBudgetOrgans(summaries.map(summary=>summary.ministries),scopeComplete);
  return {version:1 as const,year:null,years:[...years],unavailableYears,amendments,scopeComplete,metrics,
    bands:{...firstBands,assignments},funnel:budgetFunnel(metrics,amendments,scopeComplete),
    yearComparisons:compareBudgetYears(summaries,years),
    territory:combineMandatoBudgetTerritories(summaries.map(summary=>summary.territory),scopeComplete),
    municipalTerritory:combineMandatoBudgetMunicipalities(summaries.map(summary=>summary.municipalTerritory),scopeComplete),
    ministries,extensions:{version:2 as const,attentionIndications,ministerialAxes:ministerialAxes(ministries),
      budgetStageProgress:budgetStageProgress(metrics),
      temporalExecution:{version:1 as const,basis:'CUMULATIVE_PAID_OVER_MONTHLY_DOTATION' as const,year:null,years:[...years],series:years.flatMap(year=>
        temporalExecution(year).series.map(series=>({...series,year})))}}};
}

function compareBudgetYears(summaries:readonly ReturnType<typeof projectMandatoBudgetSummary>[],years:readonly number[]){
  const byYear=new Map(summaries.map(summary=>[summary.year,summary]));
  const chronology=[...years].sort((a,b)=>a-b);
  return chronology.slice(1).map((year,index)=>{
    const previousYear=chronology[index];
    const previous=byYear.get(previousYear),current=byYear.get(year);
    const metrics=(['budget','indications','committed','settled','paid'] as const).map(key=>{
      const before=previous?.metrics.find(metric=>metric.key===key);
      const after=current?.metrics.find(metric=>metric.key===key);
      const values={key,previousAmount:before?.amount??null,currentAmount:after?.amount??null};
      if(!previous||!current)return {...values,amountChange:null,changePercent:null,reason:'MISSING_EXERCISE'};
      if(before?.coverage==='conflict'||after?.coverage==='conflict')
        return {...values,amountChange:null,changePercent:null,reason:'CONFLICT'};
      if(!previous.scopeComplete||!current.scopeComplete||before?.amount==null||after?.amount==null||
        before.coverage!=='confirmed'||after.coverage!=='confirmed')
        return {...values,amountChange:null,changePercent:null,reason:'INCOMPLETE_COVERAGE'};
      const base=Math.round(before.amount*100),value=Math.round(after.amount*100),change=value-base;
      if(!Number.isSafeInteger(change))return {...values,amountChange:null,changePercent:null,reason:'PRECISION_LIMIT'};
      return {...values,amountChange:change/100,changePercent:base>0?Number((change/base*100).toFixed(2)):null,
        reason:base>0?'CALCULATED':'NO_POSITIVE_BASE'};
    });
    return {previousYear,year,previousAmendments:previous?.amendments??null,currentAmendments:current?.amendments??null,metrics};
  });
}
