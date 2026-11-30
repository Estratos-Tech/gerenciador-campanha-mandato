import type {Unified} from './amendments-types';
import {prototypeAmendment,officialMinistryForBudgetUnit} from './amendment-prototype-model';
import {hasTerritoryFilter,matchesAmendmentTerritory,normalizeTerritoryFilter,type AmendmentTerritoryFilter} from './amendments-map-model';
export const amendmentTypes=[{value:'RP6',label:'Individuais · RP6'},{value:'RP7',label:'Bancada · RP7'},{value:'RP8',label:'Comissão · RP8'},{value:'RP9',label:'Relator · RP9'},{value:'RP3',label:'Programação · RP3'},{value:'RP5',label:'Programação · RP5'}];
export type AdvancedAmendmentFilters={years:number[];types:string[];ministries:string[];programs:string[];badges:string[];search:string;territory:AmendmentTerritoryFilter};
export const defaultAdvancedFilters=(years:number[]=[]):AdvancedAmendmentFilters=>({years:[...years],types:['RP6'],ministries:[],programs:[],badges:[],search:'',territory:{states:[],municipalities:[]}});
export const badgeOptions=[
 ['op:complementation','Em complementação','Operacionais'],['op:overdue','Atrasada','Operacionais'],['op:critical','Situação crítica','Operacionais'],['op:awaiting-payment','Aguardando pagamento','Operacionais'],['op:formalization','Aguardando formalização','Operacionais'],['op:analysis','Em análise','Operacionais'],
 ['kind:fund-paid','Fundo com repasse publicado por OB','Composição'],['kind:bank-order','Ordem bancária publicada','Composição'],['kind:fnas-programming','Programação FNAS sem OB','Composição'],['kind:proposal','Proposta vigente / vinculada','Composição'],['kind:action-plan','Plano de ação','Composição'],['kind:impeded-plan','Plano impedido','Composição'],['kind:direct','Aplicação direta','Composição'],['kind:without-proposal-confirmed','Valor sem proposta — ausência confirmada','Composição'],['kind:proposal-not-located','Indicação com proposta não localizada — cobertura incompleta','Composição'],['kind:instrument','Instrumento publicado','Composição'],
 ['coverage:confirmed','Cobertura confirmada da ficha','Cobertura'],['coverage:partial','Cobertura parcial da ficha','Cobertura'],['coverage:conflict','Conferência necessária','Cobertura'],['metric:unavailable','Indicador indisponível','Cobertura'],['tracking:tracked','Em acompanhamento','Acompanhamento'],
].map(([value,label,group])=>({value,label,group}));
export type FilterTracking={ready:boolean;codes:ReadonlySet<string>;unavailableYears?:ReadonlySet<number>;message?:string};
const key=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();
export function amendmentFacetIdentities(row:Unified){
 const ministries=new Map<string,string>(),programs=new Map<string,string>();
 for(const identity of row.programIdentities||[]){
  if(identity.ministry){const id=identity.ministryCode?`ministry:${identity.ministryCode}`:`ministry-name:${key(identity.ministry)}`;ministries.set(id,identity.ministryCode?`${identity.ministryCode} · ${identity.ministry}`:`${identity.ministry} (nome publicado)`);}
  if(identity.key)programs.set(identity.key,[identity.code,identity.name].filter(Boolean).join(' · ')+` · ${row.essential.year} / ${identity.source}`);
 }
 for(const record of row.rows){
  if(record.amendment!==row.amendment||record.year!==undefined&&record.year!==row.essential.year)continue;
  if(record.budgetUnit)ministries.set(`uo:${record.budgetUnit}`,[record.budgetUnit,record.budgetUnitName||'Unidade orçamentária'].join(' · '));
  else if(record.budgetUnitName)ministries.set(`org-name:${record.source}:${key(record.budgetUnitName)}`,record.budgetUnitName+' (órgão; nome publicado)');
  if(record.budgetUnit&&(record.source==='siop'||record.officialClassification)){const ministry=officialMinistryForBudgetUnit(row.essential.year,record.budgetUnit);if(ministry)ministries.set(`ministry:${ministry.code}`,`${ministry.code} · ${ministry.name}`);}
  if(record.budgetProgramCode){const source=['siop','transparencia'].includes(record.source)?'siop':record.source,id=`${source}:${row.essential.year}:${record.budgetProgramCode}`;if(!programs.has(id))programs.set(id,[record.budgetProgramCode,record.budgetProgramName||'Programa publicado',String(row.essential.year),source].join(' · '));}
 }
 return {ministries,programs};
}
const badgeProjectionCache=new WeakMap<Unified,{day:string;keys:Set<string>}>();
export function amendmentBadgeKeys(row:Unified,now?:Date){
 const day=(now||new Date()).toISOString().slice(0,10),cached=badgeProjectionCache.get(row);if(!now&&cached?.day===day)return new Set(cached.keys);
 const view=prototypeAmendment(row,[],now),keys=new Set<string>([...view.warningBadges.map(badge=>badge.id),...view.proposal.badgeKeys,`coverage:${view.coverageCode}`]);
 if(view.metrics.some(metric=>metric.coverage==='unavailable'))keys.add('metric:unavailable');
 if(!now)badgeProjectionCache.set(row,{day,keys});
 return new Set(keys);
}
/** true/false/unknown: unavailable tracking never becomes untracked or a false zero. */
export function matchesAdvancedAmendment(row:Unified,filter:AdvancedAmendmentFilters,tracking:FilterTracking,includeTerritory=true):boolean|null{
 if(!filter.years.includes(row.essential.year)||!filter.types.includes(row.essential.rp||''))return false;
 const identities=amendmentFacetIdentities(row);
 if(filter.ministries.length&&!filter.ministries.some(id=>identities.ministries.has(id))||filter.programs.length&&!filter.programs.some(id=>identities.programs.has(id)))return false;
 const search=key(filter.search);if(search&&!key([row.amendment,...(row.programIdentities||[]).flatMap(p=>[p.code,p.name||'']),...row.rows.flatMap(r=>[r.actionCode||'',r.actionName||'',r.budgetProgramName||'',r.beneficiary])].join(' ')).includes(search))return false;
 if(includeTerritory&&hasTerritoryFilter(filter.territory)&&!matchesAmendmentTerritory(row,filter.territory))return false;
 if(!filter.badges.length)return true;
 const badges=amendmentBadgeKeys(row);const values=filter.badges.map(id=>id==='tracking:tracked'?tracking.ready?tracking.codes.has(row.amendment)?true:tracking.unavailableYears?.has(row.essential.year)?null:false:null:badges.has(id));
 return values.includes(true)?true:values.includes(null)?null:false;
}
export function applyAdvancedAmendmentFilters(rows:readonly Unified[],filter:AdvancedAmendmentFilters,tracking:FilterTracking,includeTerritory=true){
 const unique=[...new Map(rows.map(row=>[row.amendment,row])).values()],matched:Unified[]=[],unknown:Unified[]=[];
 for(const row of unique){const result=matchesAdvancedAmendment(row,filter,tracking,includeTerritory);if(result===true)matched.push(row);else if(result===null)unknown.push(row);}
 return {rows:matched,unknownCount:unknown.length,messages:unknown.length?[tracking.message||'Acompanhamento indisponível: parte das emendas não pôde ser classificada pelas badges selecionadas.']:[]};
}
export function advancedFilterFacets(rows:readonly Unified[],tracking:FilterTracking){
 const ministries=new Map<string,{value:string;label:string;count:number}>(),programs=new Map<string,{value:string;label:string;count:number}>(),badges=new Map(badgeOptions.map(option=>[option.value,{...option,count:0}]));
 for(const row of new Map(rows.map(row=>[row.amendment,row])).values()){const ids=amendmentFacetIdentities(row);for(const [id,label] of ids.ministries){const value=ministries.get(id)||{value:id,label,count:0};value.count++;ministries.set(id,value);}for(const [id,label] of ids.programs){const value=programs.get(id)||{value:id,label,count:0};value.count++;programs.set(id,value);}const keys=amendmentBadgeKeys(row);if(tracking.ready&&tracking.codes.has(row.amendment))keys.add('tracking:tracked');for(const id of keys){const badge=badges.get(id);if(badge)badge.count++;}}
 return {ministries:[...ministries.values()].sort((a,b)=>a.label.localeCompare(b.label,'pt-BR')),programs:[...programs.values()].sort((a,b)=>a.label.localeCompare(b.label,'pt-BR')),badges:[...badges.values()]};
}
export const cloneAdvancedFilters=(value:AdvancedAmendmentFilters):AdvancedAmendmentFilters=>({...value,years:[...value.years],types:[...value.types],ministries:[...value.ministries],programs:[...value.programs],badges:[...value.badges],territory:normalizeTerritoryFilter(value.territory)});

/** Human labels only; predicates continue using canonical keys. */
export function advancedFilterLabels(filter:AdvancedAmendmentFilters,rows:readonly Unified[],tracking:FilterTracking){
 const facets=advancedFilterFacets(rows,tracking),label=(items:{value:string;label:string}[],id:string)=>items.find(item=>item.value===id)?.label||'Opção selecionada indisponível neste retrato';
 return [...filter.ministries.map(id=>'Órgão: '+label(facets.ministries,id)),...filter.programs.map(id=>'Programa: '+label(facets.programs,id)),...filter.badges.map(id=>'Badge: '+label(badgeOptions,id)),...(filter.badges.length?['Badges: qualquer selecionada']:[])];
}

export type AdvancedFilterDraft={scope:string;basis:string;value:AdvancedAmendmentFilters};
export const advancedFiltersKey=(filters:AdvancedAmendmentFilters)=>JSON.stringify(filters);
/** Drafts never alter applied state and cannot survive a different owner or applied navigation. */
export function stageAdvancedFilters(applied:AdvancedAmendmentFilters,next:AdvancedAmendmentFilters,scope:string):AdvancedFilterDraft{
 return {scope,basis:advancedFiltersKey(applied),value:cloneAdvancedFilters(next)};
}
export function editableAdvancedFilters(applied:AdvancedAmendmentFilters,draft:AdvancedFilterDraft|null,scope:string){
 return draft?.scope===scope&&draft.basis===advancedFiltersKey(applied)?draft.value:applied;
}
