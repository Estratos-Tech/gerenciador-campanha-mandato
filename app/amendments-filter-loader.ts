import type {Coverage,SearchResult,Unified} from './amendments-types';
import type {CollectiveSnapshot} from './amendments-collective-projection';
import {collectiveCards} from './amendments-collective-projection';
import {cachedAmendmentsRead,peekAmendmentsCache} from './amendments-dashboard-cache';
import {readAmendmentsSnapshot} from './amendments-snapshot';
import type {AdvancedAmendmentFilters} from './amendments-advanced-filter-model';
export type FilterRead=(action:string,extra:Record<string,unknown>)=>Promise<any>;
export type FilterScope={user:string;tenant:string;identity:string};
export function readIndividualFilterYear(scope:FilterScope,year:number,read:FilterRead){
 return cachedAmendmentsRead('snapshot',[scope.user,scope.tenant,scope.identity,year],()=>readAmendmentsSnapshot(year,page=>read('unifiedSearch',{dashboard:true,filter:{year,page,onlyPaid:false,programKey:'all'}}) as Promise<SearchResult>),{keep:value=>value.result.cacheStatus!=='miss'});
}
export function readCollectiveFilterYear(scope:FilterScope,year:number,read:FilterRead){
 const full=peekAmendmentsCache<CollectiveSnapshot>('collective',[scope.user,scope.tenant,scope.identity,year,'full']);
 if(full)return Promise.resolve(full);
 return cachedAmendmentsRead<CollectiveSnapshot>('collective-read',[scope.user,scope.tenant,scope.identity,year],()=>read('collectiveSnapshot',{filter:{year}}),{keep:value=>value.cacheStatus!=='miss'});
}
export type FilterSnapshot={rows:Unified[];sources:Coverage[];missingYears:number[];messages:string[];usable:number;partial:boolean;positions:{year:number;generatedAt:number|null;collectiveCheckedAt?:string|null}[];generatedAt:number|null;stale:boolean};
/** Same whole-year reader for consultation and export of the current query. Never invokes collectors. */
export async function loadAmendmentFilterSnapshot(scope:FilterScope,filter:Pick<AdvancedAmendmentFilters,'years'|'types'>,read:FilterRead):Promise<FilterSnapshot>{
 const jobs=filter.years.flatMap(year=>[...(filter.types.includes('RP6')?[{year,kind:'individual' as const,work:()=>readIndividualFilterYear(scope,year,read)}]:[]),...(filter.types.some(type=>type!=='RP6')?[{year,kind:'collective' as const,work:()=>readCollectiveFilterYear(scope,year,read)}]:[])]);
 const values=await Promise.allSettled(jobs.map(job=>job.work()));
 return combineFilterSnapshot(jobs,values);
}
type FilterJob={year:number;kind:'individual'|'collective'};
/** Aggregates already validated whole-year positions without performing another read. */
function combineFilterSnapshot(jobs:readonly FilterJob[],values:readonly PromiseSettledResult<any>[]):FilterSnapshot{
 const rows:Unified[]=[],sources:Coverage[]=[],missing=new Set<number>(),messages:string[]=[],positions=new Map<number,{year:number;generatedAt:number|null;collectiveCheckedAt?:string|null}>();let usable=0,partial=false,stale=false;
 values.forEach((value,index)=>{const job=jobs[index],position=positions.get(job.year)||{year:job.year,generatedAt:null};positions.set(job.year,position);
  if(value.status==='rejected'){missing.add(job.year);partial=true;messages.push(`${job.year}: retrato ${job.kind==='individual'?'individual (RP6)':'coletivo dos tipos selecionados'} indisponível; não equivale a zero.`);return;}
  if(job.kind==='individual'){const data=value.value as {rows:Unified[];result:SearchResult};if(data.result.cacheStatus==='miss'){missing.add(job.year);partial=true;messages.push(`${job.year}: nenhum retrato individual (RP6) materializado.`);return;}usable++;rows.push(...data.rows);sources.push(...data.result.sources.map(source=>({...source,year:job.year})));position.generatedAt=data.result.generatedAt;partial||=data.result.partial;stale||=data.result.stale;
  }else{const data=value.value as CollectiveSnapshot;if(data.cacheStatus==='miss'){missing.add(job.year);partial=true;messages.push(`${job.year}: nenhum retrato dos tipos coletivos selecionados salvo; consultar tipos não coleta fontes automaticamente.`);return;}usable++;rows.push(...collectiveCards(data,job.year));sources.push(...data.sources.map(source=>({...source,year:job.year})));position.collectiveCheckedAt=data.checkedAt||null;partial||=data.partial;}
 });
 const dates=[...positions.values()].map(p=>p.generatedAt).filter((date):date is number=>date!==null);
 return {rows:[...new Map(rows.map(row=>[row.amendment,row])).values()],sources,missingYears:[...missing].sort((a,b)=>b-a),messages,usable,partial:partial||missing.size>0,positions:[...positions.values()],generatedAt:dates.length?Math.min(...dates):null,stale};
}

export function loadedAmendmentFilterSnapshot(filter:Pick<AdvancedAmendmentFilters,'years'|'types'>,individual:readonly {year:number;rows:Unified[];result:SearchResult}[],collective:readonly {year:number;data:CollectiveSnapshot}[]):FilterSnapshot{
 const jobs:FilterJob[]=filter.years.flatMap(year=>[...(filter.types.includes('RP6')?[{year,kind:'individual' as const}]:[]),...(filter.types.some(type=>type!=='RP6')?[{year,kind:'collective' as const}]:[])]);
 const values=jobs.map(job=>{const value=job.kind==='individual'?individual.find(item=>item.year===job.year):collective.find(item=>item.year===job.year)?.data;return value?{status:'fulfilled' as const,value}:{status:'rejected' as const,reason:'unavailable'};});
 return combineFilterSnapshot(jobs,values);
}
