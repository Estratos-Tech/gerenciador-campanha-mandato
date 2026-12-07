import type {AmendmentRow} from './amendments-core';
import type {FinancialCoverage,FinancialMemoryItem,FinancialSourceCoverage} from './amendment-financial-projection';
import {projectMunicipalityIndications} from './amendment-municipality-indications';
import {projectMunicipalityFinancials} from './amendment-municipality-financials';
import {municipalityKey,publishedAmendmentLocation} from './amendment-territory';
export const STATE_FINANCIAL_VERSION=1;
export type StateMetricKey='indications'|'committed'|'paid'|'withoutCommitment';
type StateEntry=FinancialMemoryItem&{coverage?:FinancialCoverage;decision:'included'|'excluded';municipality:string;rule:'MUNICIPAL_PARCEL'|'DUPLICATE'|'GEOGRAPHIC_CONFLICT'|'SOURCE_METRIC_UNAVAILABLE'};
export type StateMetric={amount:number|null;coverage:FinancialCoverage;formula:string;unlocated:number;conflicts:number};
export type StateFinancialSummary={version:number;uf:string;municipalities:string[];ufOnlyRecords:number;metrics:Record<StateMetricKey,StateMetric>};
export type StateFinancialProjection=StateFinancialSummary&{entries:Record<StateMetricKey,StateEntry[]>};
/** Known municipal parcels only. A published UF without a municipal parcel is never allocated. */
export function projectStateFinancials(amendment:string,records:readonly AmendmentRow[],coverage:readonly FinancialSourceCoverage[]=[]):StateFinancialProjection[]{
 if(!/^\d{12}$/.test(amendment))return [];
 const own=records.filter(row=>row.amendment===amendment&&(row.year===undefined||row.year===Number(amendment.slice(0,4))));
 const indications=projectMunicipalityIndications(amendment,records,coverage),execution=projectMunicipalityFinancials(amendment,records,coverage);
 const sourceMetrics=[...indications.map(p=>({uf:p.uf,municipality:p.municipality,key:'indications' as StateMetricKey,amount:p.amount,coverage:p.coverage,unlocated:p.unlocatedIndications,entries:p.entries})),...execution.flatMap(p=>(['committed','paid','withoutCommitment'] as const).map(key=>({uf:p.uf,municipality:p.municipality,key,...p.metrics[key]})))];
 const ufs=new Set([...sourceMetrics.map(p=>p.uf),...own.map(p=>publishedAmendmentLocation(p)?.uf).filter((uf):uf is string=>!!uf)]);
 const keys=['indications','committed','paid','withoutCommitment'] as const;
 const result:StateFinancialProjection[]=[];
 for(const uf of ufs){
  const places=[...new Map(sourceMetrics.filter(p=>p.uf===uf).map(p=>[municipalityKey(p.municipality),p.municipality])).values()];
  const ufOnlyRecords=own.filter(row=>{const geo=publishedAmendmentLocation(row);return geo?.uf===uf&&!geo.municipality;}).length;
  const entries={} as StateFinancialProjection['entries'],metrics={} as StateFinancialSummary['metrics'];
  for(const key of keys){
   const candidates=sourceMetrics.filter(p=>p.key===key&&p.amount!==null).flatMap(p=>p.entries.filter(entry=>entry.decision==='included').map(entry=>({entry,uf:p.uf,municipality:p.municipality,coverage:p.coverage})));
   const groups=new Map<string,typeof candidates>();
   for(const candidate of candidates){const identity=JSON.stringify([amendment,key,candidate.entry.source,candidate.entry.deduplicationKey]);groups.set(identity,[...(groups.get(identity)||[]),candidate]);}
   const blocked=sourceMetrics.filter(p=>p.uf===uf&&p.key===key&&p.amount===null);
   const output:StateEntry[]=sourceMetrics.filter(p=>p.uf===uf&&p.key===key).flatMap(p=>p.entries.filter(entry=>p.amount===null||entry.decision==='excluded').map(entry=>({...entry,municipality:p.municipality,decision:'excluded' as const,rule:'SOURCE_METRIC_UNAVAILABLE' as const})));
   let conflicts=Math.max(blocked.filter(p=>p.coverage==='conflict').length,new Set(output.filter(entry=>entry.coverage==='conflict').map(entry=>JSON.stringify([entry.source,entry.deduplicationKey]))).size);
   for(const group of groups.values()){
    const local=group.filter(p=>p.uf===uf);if(!local.length)continue;
    const locations=new Set(group.map(p=>`${p.uf}:${municipalityKey(p.municipality)}`));
    const values=new Set(group.map(p=>p.entry.value));const conflict=locations.size>1||values.size>1;if(conflict)conflicts++;
    local.forEach((p,index)=>output.push({...p.entry,municipality:p.municipality,decision:conflict||index?'excluded':'included',rule:conflict?'GEOGRAPHIC_CONFLICT':index?'DUPLICATE':'MUNICIPAL_PARCEL'}));
   }
   const sources=sourceMetrics.filter(p=>p.uf===uf&&p.key===key),unlocated=Math.max(0,...sources.map(p=>p.unlocated));
   const included=output.filter(p=>p.decision==='included'&&typeof p.value==='number'&&Number.isFinite(p.value));
   const complete=sources.length>0&&sources.every(p=>p.coverage==='confirmed')&&!unlocated&&!ufOnlyRecords&&!conflicts;
   const amount=key==='withoutCommitment'&&!complete?null:included.length?included.reduce((sum,p)=>sum+Math.round(p.value!*100),0)/100:null;
   entries[key]=output;metrics[key]={amount,coverage:amount===null?(conflicts?'conflict':'unavailable'):'partial',formula:'Subtotal de parcelas municipais identificadas na UF, deduplicadas por emenda, métrica, fonte e chave canônica. Registros somente estaduais e geografias conflitantes não são atribuídos. Não representa total exclusivo de toda a UF.',unlocated,conflicts};
  }
  result.push({version:STATE_FINANCIAL_VERSION,uf,municipalities:places,ufOnlyRecords,metrics,entries});
 }
 return result;
}
export const stateFinancialSummaries=(items:readonly StateFinancialProjection[]):StateFinancialSummary[]=>items.map(({entries:_,...summary})=>summary);
