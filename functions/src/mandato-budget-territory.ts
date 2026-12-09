import type {FinancialCoverage} from './amendment-financial-projection';
import type {StateFinancialSummary,StateMetric} from './amendment-state-financials';
import {stateByIbgeCode} from './amendment-territory';

const keys=['indications','committed','paid','withoutCommitment'] as const;
const validStates=new Set(Object.values(stateByIbgeCode));
type Contribution={amendment:string;uf:string;ufOnlyRecords:number;
  metrics:Record<typeof keys[number],Pick<StateMetric,'amount'|'coverage'|'unlocated'|'conflicts'>>};
export type BudgetTerritoryInput={amendment:string;stateFinancials?:readonly StateFinancialSummary[]};

function aggregateStates(contributions:readonly Contribution[],amendments:number,withoutStateProjection:number,scopeComplete:boolean){
  const ufs=[...new Set(contributions.map(item=>item.uf))].sort();
  const states=ufs.map(uf=>{
    const own=contributions.filter(item=>item.uf===uf);
    const metrics=keys.map(key=>{
      const counts={confirmed:0,partial:0,unavailable:0,conflict:0};
      let cents=0,known=0,unlocated=0,conflicts=0;
      for(const item of own){
        const metric=item.metrics[key];
        counts[metric.coverage]++;
        unlocated+=metric.unlocated;
        conflicts+=metric.conflicts;
        if((metric.coverage==='confirmed'||metric.coverage==='partial')&&
          typeof metric.amount==='number'&&Number.isFinite(metric.amount)){
          const value=Math.round(metric.amount*100);
          if(!Number.isSafeInteger(value)||!Number.isSafeInteger(cents+value))
            throw new Error('Subtotal territorial acima do limite de precisão.');
          cents+=value;known++;
        }
      }
      const coverage:FinancialCoverage=counts.conflict||conflicts?'conflict':known?'partial':'unavailable';
      return {key,amount:null,knownAmount:known?cents/100:null,coverage,counts,unlocated,conflicts};
    });
    return {uf,amendments:own.length,ufOnlyRecords:own.reduce((sum,item)=>sum+item.ufOnlyRecords,0),
      metrics,contributions:own};
  });
  return {version:1 as const,basis:'MUNICIPAL_PARCELS' as const,amendments,withoutStateProjection,scopeComplete,states};
}

/** Reuses municipal parcels already deduplicated with the full authorized exercise as context. */
export function projectMandatoBudgetTerritory(rows:readonly BudgetTerritoryInput[],scopeComplete:boolean){
  const seen=new Set<string>();
  const contributions:Contribution[]=[];
  let withoutStateProjection=0;
  for(const row of rows){
    if(seen.has(row.amendment))throw new Error('Emenda duplicada no resumo territorial.');
    seen.add(row.amendment);
    const states=new Set<string>();
    if(!row.stateFinancials?.length)withoutStateProjection++;
    for(const projection of row.stateFinancials??[]){
      if(projection.version!==1||!validStates.has(projection.uf)||states.has(projection.uf))
        throw new Error('Projeção estadual ambígua ou incompatível.');
      states.add(projection.uf);
      const metrics={} as Contribution['metrics'];
      for(const key of keys){
        const {amount,coverage,unlocated,conflicts}=projection.metrics[key];
        metrics[key]={amount,coverage,unlocated,conflicts};
      }
      contributions.push({amendment:row.amendment,uf:projection.uf,ufOnlyRecords:projection.ufOnlyRecords,metrics});
    }
  }
  return aggregateStates(contributions,rows.length,withoutStateProjection,scopeComplete);
}

export function combineMandatoBudgetTerritories(summaries:readonly ReturnType<typeof projectMandatoBudgetTerritory>[],scopeComplete:boolean){
  return aggregateStates(summaries.flatMap(summary=>summary.states.flatMap(state=>state.contributions)),
    summaries.reduce((sum,summary)=>sum+summary.amendments,0),
    summaries.reduce((sum,summary)=>sum+summary.withoutStateProjection,0),scopeComplete);
}
