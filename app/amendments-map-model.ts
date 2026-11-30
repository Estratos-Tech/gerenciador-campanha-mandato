import type { Unified } from "./amendments-types";

import {stateByIbgeCode,municipalityKey,publishedAmendmentLocation} from '../functions/src/amendment-territory';
export {stateByIbgeCode,municipalityKey,publishedAmendmentLocation};

function displayName(current: string, candidate: string) {
  const quality = (name: string) => Number(/[a-z]/.test(name)) * 2 + Number(/[À-ÿ’']/u.test(name));
  return quality(candidate) > quality(current) ? candidate : current;
}
export type AmendmentTerritorySelection = { uf: string; municipality: string };

/** Navigation follows geography, never the chronological order of municipality clicks. */
export function parentAmendmentTerritory(selection:AmendmentTerritorySelection):AmendmentTerritorySelection {
  return selection.uf&&selection.municipality?{uf:selection.uf,municipality:""}:{uf:"",municipality:""};
}

export type AmendmentTerritoryFilter={states:string[];municipalities:AmendmentTerritorySelection[]};
export type AmendmentTerritoryFilterInput=AmendmentTerritoryFilter|AmendmentTerritorySelection;
const validTerritoryStates=new Set(Object.values(stateByIbgeCode));
export function normalizeTerritoryFilter(input?:AmendmentTerritoryFilterInput):AmendmentTerritoryFilter{
 if(input===undefined)return {states:[],municipalities:[]};
 if(!input||typeof input!=='object')throw new Error('Seleção territorial inválida.');
 const multi='states' in input||'municipalities' in input;
 if(multi&&(!Array.isArray((input as AmendmentTerritoryFilter).states)||!Array.isArray((input as AmendmentTerritoryFilter).municipalities)))throw new Error('Seleção territorial inválida.');
 const value=multi?input as AmendmentTerritoryFilter:{states:(input as AmendmentTerritorySelection).uf&&!(input as AmendmentTerritorySelection).municipality?[(input as AmendmentTerritorySelection).uf]:[],municipalities:(input as AmendmentTerritorySelection).municipality?[input as AmendmentTerritorySelection]:[]};
 const states=value.states.map(uf=>typeof uf==='string'?uf.trim().toUpperCase():'');
 const municipalities=value.municipalities.map(item=>({uf:typeof item?.uf==='string'?item.uf.trim().toUpperCase():'',municipality:typeof item?.municipality==='string'?item.municipality.trim():''}));
 if(states.some(uf=>!validTerritoryStates.has(uf))||municipalities.some(item=>!validTerritoryStates.has(item.uf)||!municipalityKey(item.municipality)))throw new Error('Seleção territorial inválida.');
 return {states:[...new Set(states)],municipalities:[...new Map(municipalities.map(item=>[`${item.uf}:${municipalityKey(item.municipality)}`,item])).values()]};
}
export function hasTerritoryFilter(input?:AmendmentTerritoryFilterInput){try{const filter=normalizeTerritoryFilter(input);return !!(filter.states.length||filter.municipalities.length);}catch{return true;}}
export function territoryIncludesLocation(input:AmendmentTerritoryFilterInput,location:{uf:string;municipality?:string}|null){
 const filter=normalizeTerritoryFilter(input);if(!filter.states.length&&!filter.municipalities.length)return true;
 return !!location&&(filter.states.includes(location.uf)||filter.municipalities.some(item=>item.uf===location.uf&&municipalityKey(item.municipality)===municipalityKey(location.municipality||'Município não publicado')));
}
export function territoryFilterLabel(input?:AmendmentTerritoryFilterInput){try{const filter=normalizeTerritoryFilter(input);return [...filter.states.map(uf=>`${uf} inteiro`),...filter.municipalities.map(item=>`${item.municipality} · ${item.uf}`)].join('; ')||'todos';}catch{return 'Seleção territorial inválida';}}
export function toggleTerritoryState(input:AmendmentTerritoryFilter,uf:string){const filter=normalizeTerritoryFilter(input),state=normalizeTerritoryFilter({states:[uf],municipalities:[]}).states[0];return normalizeTerritoryFilter({...filter,states:filter.states.includes(state)?filter.states.filter(item=>item!==state):[...filter.states,state]});}
export function toggleTerritoryMunicipality(input:AmendmentTerritoryFilter,item:AmendmentTerritorySelection){const filter=normalizeTerritoryFilter(input),city=normalizeTerritoryFilter({states:[],municipalities:[item]}).municipalities[0],matches=(other:AmendmentTerritorySelection)=>other.uf===city.uf&&municipalityKey(other.municipality)===municipalityKey(city.municipality);return normalizeTerritoryFilter({...filter,municipalities:filter.municipalities.some(matches)?filter.municipalities.filter(other=>!matches(other)):[...filter.municipalities,city]});}
/** OR over published territories, always scoped to the amendment's own year. */
export function matchesAmendmentTerritory(row: Unified, selection:AmendmentTerritoryFilterInput) {
 try{const filter=normalizeTerritoryFilter(selection);if(!hasTerritoryFilter(filter))return true;
 return row.rows.some(record=>record.amendment===row.amendment&&(record.year===undefined||record.year===row.essential.year)&&territoryIncludesLocation(filter,publishedAmendmentLocation(record)));
 }catch{return false;}
}

export type AmendmentMapState = {
  uf: string;
  amendments: string[];
  municipalities: { name: string; amendments: string[] }[];
};

export const municipalityIndicatorKeys = [
  "budget",
  "indications",
  "proposals",
  "committed",
  "paid",
  "withoutCommitment",
  "excessIndication",
  "indicatedNotCommitted",
] as const;

/** Sums only confirmed amendment indicators; the result is not a municipal allocation. */
export function summarizeMunicipalityIndicators(
  amendments: readonly string[],
  rows: readonly Unified[],
) {
  const byAmendment = new Map(rows.map((row) => [row.amendment, row]));
  const unique = [...new Set(amendments)]
    .map((amendment) => byAmendment.get(amendment))
    .filter((row): row is Unified => !!row);
  return Object.fromEntries(
    municipalityIndicatorKeys.map((key) => {
      const confirmed = unique
        .map((row) => row.financial?.metrics[key])
        .filter(
          (metric) =>
            metric?.coverage === "confirmed" &&
            metric.amount !== null &&
            Number.isFinite(metric.amount),
        );
      return [
        key,
        {
          amount: confirmed.length
            ? confirmed.reduce((total, metric) => total + metric!.amount!, 0)
            : null,
          confirmed: confirmed.length,
          total: unique.length,
        },
      ];
    }),
  ) as Record<
    (typeof municipalityIndicatorKeys)[number],
    { amount: number | null; confirmed: number; total: number }
  >;
}

/** Only explicit geography published in a row is projected; names never imply a location. */
export function buildAmendmentMap(rows: readonly Unified[]) {
  const unique = [...new Map(rows.map((row) => [row.amendment, row])).values()];
  const states = new Map<string, Map<string, { name: string; amendments: Set<string> }>>();
  const mappedAmendments = new Set<string>();
  for (const row of unique) {
    for (const record of row.rows) {
      if (
        record.amendment !== row.amendment ||
        (record.year !== undefined && record.year !== row.essential.year)
      )
        continue;
      const location = publishedAmendmentLocation(record);
      if (!location) continue;
      mappedAmendments.add(row.amendment);
      const municipalities =
        states.get(location.uf) || new Map<string, { name: string; amendments: Set<string> }>();
      const locality = location.municipality || "Município não publicado";
      const key = municipalityKey(locality);
      const entry = municipalities.get(key) || { name: locality, amendments: new Set<string>() };
      entry.name = displayName(entry.name, locality);
      entry.amendments.add(row.amendment);
      municipalities.set(key, entry);
      states.set(location.uf, municipalities);
    }
  }
  const stateRows: AmendmentMapState[] = [...states].map(
    ([uf, municipalities]) => ({
      uf,
      amendments: [
        ...new Set([...municipalities.values()].flatMap((item) => [...item.amendments])),
      ],
      municipalities: [...municipalities]
        .map(([, item]) => ({ name: item.name, amendments: [...item.amendments] }))
        .sort(
          (left, right) =>
            right.amendments.length - left.amendments.length ||
            nameOrder(left.name, right.name),
        ),
    }),
  );
  stateRows.sort(
    (left, right) =>
      right.amendments.length - left.amendments.length ||
      nameOrder(left.uf, right.uf),
  );
  return {
    states: stateRows,
    mapped: mappedAmendments.size,
    unmapped: Math.max(0, unique.length - mappedAmendments.size),
    total: unique.length,
  };
}

function nameOrder(left: string, right: string) {
  return left.localeCompare(right, "pt-BR");
}


/** Sum the backend's territorial indications; never fall back to the amendment budget. */
export function summarizeMunicipalityIndications(uf:string,municipality:string,amendments:readonly string[],rows:readonly Unified[]){
  const byCode=new Map(rows.map(row=>[row.amendment,row]));
  const selected=[...new Set(amendments)].map(code=>byCode.get(code)).filter((row):row is Unified=>!!row);
  const items=selected.map(row=>({amendment:row.amendment,projection:row.municipalIndications?.find(item=>item.uf===uf&&municipalityKey(item.municipality)===municipalityKey(municipality))}));
  const known=items.filter(item=>item.projection?.amount!==null&&item.projection?.amount!==undefined&&Number.isFinite(item.projection.amount));
  const amount=known.length?known.reduce((sum,item)=>sum+Math.round(item.projection!.amount!*100),0)/100:null;
  const confirmedValues=items.filter(item=>item.projection?.confirmedAmount!==null&&item.projection?.confirmedAmount!==undefined&&Number.isFinite(item.projection.confirmedAmount));
  const confirmedAmount=confirmedValues.length?confirmedValues.reduce((sum,item)=>sum+Math.round(item.projection!.confirmedAmount!*100),0)/100:null;
  const complete=items.length>0&&items.every(item=>item.projection?.coverage==='confirmed');
  return {amount,confirmedAmount,coverage:amount===null?'unavailable':complete?'confirmed':'partial',known:known.length,confirmed:items.filter(item=>item.projection?.coverage==='confirmed').length,total:selected.length,
    unlocatedIndications:items.reduce((sum,item)=>sum+(item.projection?.unlocatedIndications||0),0),items};
}

/** Uses only backend municipal parcels. No fallback to linked amendment totals. */
export function summarizeMunicipalityExecution(uf:string,municipality:string,amendments:readonly string[],rows:readonly Unified[]){
 const selected=[...new Map(rows.filter(row=>amendments.includes(row.amendment)).map(row=>[row.amendment,row])).values()];
 return Object.fromEntries((['committed','paid','withoutCommitment'] as const).map(metric=>{
 const items=selected.map(row=>({amendment:row.amendment,projection:row.municipalFinancials?.find(p=>p.uf===uf&&municipalityKey(p.municipality)===municipalityKey(municipality))?.metrics[metric]}));
 const known=items.filter(item=>item.projection?.amount!=null&&Number.isFinite(item.projection.amount));
 const complete=items.length>0&&items.every(item=>item.projection?.coverage==='confirmed');
 return [metric,{amount:metric==='withoutCommitment'&&!complete?null:known.length?known.reduce((sum,item)=>sum+Math.round(item.projection!.amount!*100),0)/100:null,coverage:metric==='withoutCommitment'&&!complete?'unavailable':complete?'confirmed':known.length?'partial':'unavailable',confirmed:items.filter(item=>item.projection?.coverage==='confirmed').length,known:known.length,total:items.length,items}];
 })) as Record<'committed'|'paid'|'withoutCommitment',{amount:number|null;coverage:string;confirmed:number;known:number;total:number;items:{amendment:string;projection?:import('../functions/src/amendment-municipality-financials').MunicipalFinancialSummary['metrics']['committed']}[]}>;
}


/** Sum only backend state projections, whose entries were deduplicated before summarizing. */
export function summarizeStateFinancials(uf:string,amendments:readonly string[],rows:readonly Unified[]){
 const selected=[...new Map(rows.filter(row=>amendments.includes(row.amendment)).map(row=>[row.amendment,row])).values()];
 const projections=selected.map(row=>row.stateFinancials?.find(item=>item.uf===uf));
 const municipalities=new Set(projections.flatMap(item=>item?.municipalities.map(municipalityKey)||[]));
 const metrics=Object.fromEntries((['indications','committed','paid','withoutCommitment'] as const).map(key=>{const known=projections.map(p=>p?.metrics[key]).filter(p=>p?.amount!=null);const amount=key==='withoutCommitment'&&known.length!==selected.length?null:known.length?known.reduce((sum,p)=>sum+Math.round(p!.amount!*100),0)/100:null;return [key,{amount,coverage:amount===null?projections.some(p=>p?.metrics[key].coverage==='conflict')?'conflict':'unavailable':'partial',formula:known[0]?.formula||'Parcelas municipais identificadas no estado; informação indisponível não equivale a zero.'}];})) as Record<'indications'|'committed'|'paid'|'withoutCommitment',{amount:number|null;coverage:string;formula:string}>;
 const complete=projections.length>0&&projections.every(Boolean);
 return {uf,metrics,municipalities:complete?municipalities.size:null,amendments:selected.length,ufOnlyRecords:complete?projections.reduce((sum,p)=>sum+(p?.ufOnlyRecords||0),0):null};
}

/** Opening the last newly selected territory never changes the union used by the list/PDF. */
export function focusAfterTerritoryFilterChange(previous:AmendmentTerritoryFilter,next:AmendmentTerritoryFilter,current:AmendmentTerritorySelection):AmendmentTerritorySelection{
 const addedCity=next.municipalities.filter(city=>!previous.municipalities.some(old=>old.uf===city.uf&&municipalityKey(old.municipality)===municipalityKey(city.municipality))).at(-1);
 if(addedCity)return {...addedCity};
 const addedState=next.states.filter(uf=>!previous.states.includes(uf)).at(-1);
 return addedState?{uf:addedState,municipality:''}:current;
}
