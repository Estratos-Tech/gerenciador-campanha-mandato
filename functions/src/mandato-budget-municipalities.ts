import type {FinancialCoverage} from './amendment-financial-projection';
import type {StateFinancialProjection} from './amendment-state-financials';
import {municipalityKey,stateByIbgeCode} from './amendment-territory';

const keys=['indications','committed','paid','withoutCommitment'] as const;
type Key=typeof keys[number];
type Metric={knownAmount:number|null;coverage:FinancialCoverage;unlocated:number;conflicts:number};
export type MunicipalBudgetParcel={uf:string;municipality:string;metrics:Record<Key,Metric>};
export type MunicipalBudgetInput={amendment:string;municipalBudgetParcels?:readonly MunicipalBudgetParcel[]};
type Contribution=MunicipalBudgetParcel&{amendment:string};
const place=(p:{uf:string;municipality:string})=>`${p.uf}:${municipalityKey(p.municipality)}`;
function cents(value:number){
  const result=Math.round(value*100);
  if(!Number.isFinite(value)||!Number.isSafeInteger(result))throw new Error('Parcela municipal acima do limite de precisão.');
  return result;
}

/** Reuse state-level decisions: copies and cross-municipality conflicts stay excluded. */
export function municipalBudgetParcels(states:readonly StateFinancialProjection[]):MunicipalBudgetParcel[]{
  return states.flatMap(state=>state.municipalities.map(municipality=>{
    const metrics={} as MunicipalBudgetParcel['metrics'];
    for(const key of keys){
      const entries=state.entries[key].filter(entry=>municipalityKey(entry.municipality)===municipalityKey(municipality));
      const included=entries.filter(entry=>entry.decision==='included'&&typeof entry.value==='number'&&Number.isFinite(entry.value));
      let total=0;
      for(const entry of included){total+=cents(entry.value!);if(!Number.isSafeInteger(total))throw new Error('Subtotal municipal acima do limite de precisão.');}
      const conflicts=new Set(entries.filter(entry=>entry.rule==='GEOGRAPHIC_CONFLICT'||
        (entry as typeof entry&{coverage?:FinancialCoverage}).coverage==='conflict').map(entry=>JSON.stringify([entry.source,entry.deduplicationKey]))).size;
      metrics[key]={knownAmount:included.length?total/100:null,coverage:conflicts?'conflict':included.length?'partial':'unavailable',
        unlocated:state.metrics[key].unlocated,conflicts};
    }
    return {uf:state.uf,municipality,metrics};
  }));
}

function aggregate(contributions:readonly Contribution[],amendments:number,withoutMunicipalProjection:number,scopeComplete:boolean){
  const groups=new Map<string,Contribution[]>();
  for(const item of contributions){const key=place(item);groups.set(key,[...(groups.get(key)??[]),item]);}
  const municipalities=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([key,own])=>{
    const metrics=keys.map(metricKey=>{
      const counts={confirmed:0,partial:0,unavailable:0,conflict:0};
      let total=0,known=0,unlocated=0,conflicts=0;
      for(const item of own){
        const metric=item.metrics[metricKey];counts[metric.coverage]++;unlocated+=metric.unlocated;conflicts+=metric.conflicts;
        // A conflicted parcel may still have separately proven included entries.
        if(metric.knownAmount!==null){total+=cents(metric.knownAmount);known++;if(!Number.isSafeInteger(total))throw new Error('Subtotal municipal acima do limite de precisão.');}
      }
      return {key:metricKey,amount:null,knownAmount:known?total/100:null,
        coverage:(conflicts||counts.conflict?'conflict':known?'partial':'unavailable') as FinancialCoverage,counts,unlocated,conflicts};
    });
    return {key,uf:own[0].uf,municipality:[...new Set(own.map(item=>item.municipality))].sort()[0],amendments:own.length,metrics,contributions:own};
  });
  return {version:1 as const,basis:'MUNICIPAL_PARCELS' as const,amendments,withoutMunicipalProjection,scopeComplete,municipalities};
}

export function projectMandatoBudgetMunicipalities(rows:readonly MunicipalBudgetInput[],scopeComplete:boolean){
  const seen=new Set<string>(),contributions:Contribution[]=[];
  let withoutMunicipalProjection=0;
  for(const row of rows){
    if(seen.has(row.amendment))throw new Error('Emenda municipal duplicada.');seen.add(row.amendment);
    if(!row.municipalBudgetParcels?.length)withoutMunicipalProjection++;
    const places=new Set<string>();
    for(const parcel of row.municipalBudgetParcels??[]){
      const key=place(parcel);
      if(!Object.values(stateByIbgeCode).includes(parcel.uf)||!municipalityKey(parcel.municipality)||places.has(key))
        throw new Error('Projeção municipal inválida ou duplicada.');
      places.add(key);contributions.push({...parcel,amendment:row.amendment});
    }
  }
  return aggregate(contributions,rows.length,withoutMunicipalProjection,scopeComplete);
}

export function combineMandatoBudgetMunicipalities(summaries:readonly ReturnType<typeof projectMandatoBudgetMunicipalities>[],scopeComplete:boolean){
  return aggregate(summaries.flatMap(summary=>summary.municipalities.flatMap(item=>item.contributions)),
    summaries.reduce((sum,item)=>sum+item.amendments,0),summaries.reduce((sum,item)=>sum+item.withoutMunicipalProjection,0),scopeComplete);
}
