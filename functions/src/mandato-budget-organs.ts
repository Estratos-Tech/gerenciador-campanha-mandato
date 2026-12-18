import {createHash} from 'node:crypto';
import snapshots from './reference/budget-organs.json';
import type {AmendmentFinancialProjection,FinancialCoverage} from './amendment-financial-projection';
import type {AmendmentRow} from './amendments-core';

const keys=['budget','indications','committed','settled','paid'] as const;
type Key=typeof keys[number];
export type BudgetOrganInput={amendment:string;rows?:readonly AmendmentRow[];financial?:AmendmentFinancialProjection};
type Contribution={amendment:string;year:number;code:string;name:string;metrics:{key:Key;knownAmount:number|null;coverage:FinancialCoverage}[]};
const catalogs=new Map<number,Map<string,{code:string;name:string}>>();
export function budgetOrganCatalog(year:number){
  if(catalogs.has(year))return catalogs.get(year)!;
  const snapshot=(snapshots as Record<string,{raw:string;sha256:string}>)[String(year)];
  const catalog=new Map<string,{code:string;name:string}>();
  if(snapshot){
    if(createHash('sha256').update(snapshot.raw).digest('hex')!==snapshot.sha256)throw new Error('Integridade do catálogo orçamentário inválida.');
    const rows=JSON.parse(snapshot.raw).results.bindings;
    for(const row of rows){
      const unit=row.uo.value,code=row.orgao.value,name=row.nome.value;
      if(!/^\d{5}$/.test(unit)||!/^\d{5}$/.test(code)||typeof name!=='string'||!name.trim()||catalog.has(unit))
        throw new Error('Catálogo orçamentário incompleto ou ambíguo.');
      catalog.set(unit,{code,name});
    }
  }
  catalogs.set(year,catalog);return catalog;
}
const cents=(value:number)=>{const result=Math.round(value*100);if(!Number.isFinite(value)||!Number.isSafeInteger(result))throw new Error('Valor por órgão acima da precisão segura.');return result;};

function aggregate(contributions:readonly Contribution[],amendments:number,unclassifiedAmendments:number,scopeComplete:boolean){
  const groups=new Map<string,Contribution[]>();
  for(const item of contributions){const key=`${item.year}:${item.code}`;groups.set(key,[...(groups.get(key)??[]),item]);}
  const organs=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([key,own])=>({key,year:own[0].year,code:own[0].code,name:own[0].name,amendments:own.length,
    metrics:keys.map(metricKey=>{
      const values=own.map(item=>item.metrics.find(metric=>metric.key===metricKey)!);
      let total=0,known=0;for(const metric of values)if(metric.knownAmount!==null){total+=cents(metric.knownAmount);known++;if(!Number.isSafeInteger(total))throw new Error('Subtotal por órgão acima da precisão segura.');}
      return {key:metricKey,amount:null,knownAmount:known?total/100:null,
        coverage:(values.some(metric=>metric.coverage==='conflict')?'conflict':known?'partial':'unavailable') as FinancialCoverage};
    }),contributions:own}));
  const years=[...new Set(contributions.map(item=>item.year))].sort();
  return {version:1 as const,basis:'BUDGET_ORGAN' as const,scopeComplete,amendments,unclassifiedAmendments,organs,
    catalogs:years.flatMap(year=>{const reference=(snapshots as Record<string,{source:string;graph:string;capturedAt:string;sha256:string}>)[String(year)];
      return reference?[{year,source:reference.source,graph:reference.graph,capturedAt:reference.capturedAt,sha256:reference.sha256}]:[];})};
}

/** Partition canonical monetary entries; no prefix, programme title or proportional allocation. */
export function projectMandatoBudgetOrgans(rows:readonly BudgetOrganInput[],scopeComplete:boolean){
  const contributions:Contribution[]=[];
  let unclassified=0;
  for(const row of rows){
    const year=Number(row.amendment.slice(0,4)),catalog=budgetOrganCatalog(year);
    const own=(row.rows??[]).filter(record=>record.amendment===row.amendment&&(record.year===undefined||record.year===year));
    const classified=own.filter(record=>record.source==='siop'||record.source==='transparencia'&&record.officialClassification===true);
    const organs=new Map(classified.flatMap(record=>{const organ=catalog.get(record.budgetUnit??'');return organ?[[organ.code,organ] as const]:[];}));
    const complete=classified.length>0&&classified.every(record=>catalog.has(record.budgetUnit??''));
    if(!complete)unclassified++;
    const single=complete&&organs.size===1?[...organs.keys()][0]:null;
    for(const organ of organs.values()){
      const metrics=keys.map(key=>{
        const metric=key==='settled'?undefined:row.financial?.metrics[key];
        let value:number|null=null;
        if(metric?.coverage!=='conflict'){
          if(single===organ.code&&scopeComplete&&metric?.coverage==='confirmed'&&metric.amount!==null)value=metric.amount;
          else if(metric){
            const entries=metric.included.filter(entry=>{
              const equivalent=[...metric.included,...metric.excluded].filter(candidate=>candidate.source===entry.source&&candidate.deduplicationKey===entry.deduplicationKey);
              const matches=own.filter(record=>equivalent.some(candidate=>record.source===candidate.source&&record.id===candidate.sourceRecordId));
              return matches.length>0&&matches.every(record=>(record.source==='siop'||record.source==='transparencia'&&record.officialClassification===true)&&catalog.get(record.budgetUnit??'')?.code===organ.code);
            });
            let total=0,known=0;for(const entry of entries)if(typeof entry.value==='number'&&Number.isFinite(entry.value)){
              total+=cents(entry.value);known++;if(!Number.isSafeInteger(total))throw new Error('Parcela por órgão acima da precisão segura.');
            }
            if(known)value=total/100;
          }
        }
        return {key,knownAmount:value,coverage:(metric?.coverage==='conflict'?'conflict':value!==null?'partial':'unavailable') as FinancialCoverage};
      });
      contributions.push({amendment:row.amendment,year,...organ,metrics});
    }
  }
  return aggregate(contributions,rows.length,unclassified,scopeComplete);
}

export function combineMandatoBudgetOrgans(summaries:readonly ReturnType<typeof projectMandatoBudgetOrgans>[],scopeComplete:boolean){
  return aggregate(summaries.flatMap(summary=>summary.organs.flatMap(organ=>organ.contributions)),
    summaries.reduce((sum,item)=>sum+item.amendments,0),summaries.reduce((sum,item)=>sum+item.unclassifiedAmendments,0),scopeComplete);
}
