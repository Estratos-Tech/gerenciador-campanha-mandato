import type {AmendmentRow} from './amendments-core';
import {projectAmendmentFinancials,FinancialCoverage,FinancialMemoryItem,FinancialSourceCoverage} from './amendment-financial-projection';
import {municipalityKey,publishedAmendmentLocation,municipalBeneficiaryDocument,municipalTerritoryEvidenceRow,municipalIndicationRow as indication} from './amendment-territory';
export {municipalBeneficiaryDocument,municipalTerritoryEvidenceRow} from './amendment-territory';

export const MUNICIPAL_INDICATION_VERSION=1;
export type MunicipalIndicationSummary={version:number;uf:string;municipality:string;amount:number|null;confirmedAmount:number|null;coverage:FinancialCoverage;knownIndications:number;unlocatedIndications:number;unavailableIdentities:number;conflicts:number;formula:string};
export type MunicipalIndicationEntry=FinancialMemoryItem&{decision:'included'|'excluded';coverage:FinancialCoverage;territorialAssociation:'direct'|'same_cnpj'|'unlocated'|'ambiguous';territoryEvidence:{source:string;sourceRecordId:string}[];territorialReason:'CANONICAL_INDICATION'|'ALTERNATIVE_SOURCE'|'NOT_INDICATION'|'UNLOCATED'|'AMBIGUOUS_LOCATION'|'INDICATION_CONFLICT'|'VALUE_UNAVAILABLE'};
export type MunicipalIndicationProjection=MunicipalIndicationSummary&{entries:MunicipalIndicationEntry[]};
const formula='Indicações canônicas por beneficiário e classificação, atribuídas ao município/UF publicados no próprio registro ou por CNPJ completo unívoco na mesma emenda e exercício. Propostas, programações e repasses não são somados como indicação.';
const centsSum=(entries:readonly {value:number|null}[])=>entries.reduce((sum,entry)=>sum+Math.round(entry.value!*100),0)/100;
const locationKey=(location:{uf:string;municipality:string})=>`${location.uf}:${municipalityKey(location.municipality)}`;
const location=(row:AmendmentRow)=>{const result=publishedAmendmentLocation(row);return result?.municipality?result:null;};

/** Financial priorities remain in projectAmendmentFinancials; this function only scopes identities and territory. */
export function projectMunicipalityIndications(amendment:string,records:readonly AmendmentRow[],coverage:readonly FinancialSourceCoverage[]=[]):MunicipalIndicationProjection[]{
  const year=Number(amendment.slice(0,4));if(!/^\d{12}$/.test(amendment))return [];
  const own=records.filter(row=>row.amendment===amendment&&(row.year===undefined||row.year===year));
  const places=new Map<string,MunicipalIndicationProjection>();
  for(const row of own){const geo=location(row);if(!geo)continue;const key=locationKey(geo);if(!places.has(key))places.set(key,{version:MUNICIPAL_INDICATION_VERSION,uf:geo.uf,municipality:geo.municipality,amount:null,confirmedAmount:null,coverage:'unavailable',knownIndications:0,unlocatedIndications:0,unavailableIdentities:0,conflicts:0,formula,entries:[]});}
  const groups=new Map<string,AmendmentRow[]>();
  for(const row of own.filter(indication)){
    const doc=municipalBeneficiaryDocument(row),key=doc?`document:${doc}`:`record:${row.source}:${row.id}`;
    if(!groups.has(key))groups.set(key,doc?own.filter(candidate=>municipalBeneficiaryDocument(candidate)===doc):own.filter(candidate=>candidate.source===row.source&&candidate.id===row.id));
  }
  let unlocated=0;const unlocatedEntries:MunicipalIndicationEntry[]=[];
  for(const group of groups.values()){
    const metric=projectAmendmentFinancials(amendment,group,coverage).metrics.indications;
    const refs=group.filter(row=>municipalTerritoryEvidenceRow(row)&&location(row));
    const uniqueLocations=new Map(refs.map(row=>[locationKey(location(row)!),location(row)!]));
    const association=(row:AmendmentRow)=>{
      const direct=location(row);if(direct)return {geo:direct,kind:'direct' as const,refs:[row]};
      if(municipalBeneficiaryDocument(row)&&uniqueLocations.size===1)return {geo:[...uniqueLocations.values()][0],kind:'same_cnpj' as const,refs};
      return {geo:null,kind:uniqueLocations.size>1?'ambiguous' as const:'unlocated' as const,refs};
    };
    if(metric.amount===null){
      for(const geo of uniqueLocations.values()){const target=places.get(locationKey(geo));if(target){if(metric.coverage==='conflict')target.conflicts++;else target.unavailableIdentities++;}}
      if(!uniqueLocations.size&&!metric.included.length)unlocated++;
    }
    for(const [decision,items] of [['included',metric.included],['excluded',metric.excluded]] as const){
      for(const item of items){
        const record=group.find(row=>row.source===item.source&&row.id===item.sourceRecordId);if(!record)continue;
        const sameKey=[...metric.included,...metric.excluded].filter(candidate=>candidate.source===item.source&&candidate.deduplicationKey===item.deduplicationKey);
        const duplicates=group.filter(candidate=>sameKey.some(memory=>memory.source===candidate.source&&memory.sourceRecordId===candidate.id));
        const directPlaces=new Map(duplicates.filter(municipalTerritoryEvidenceRow).map(location).filter((geo):geo is {uf:string;municipality:string}=>!!geo).map(geo=>[locationKey(geo),geo]));
        if(directPlaces.size>1){
          if(decision==='included')unlocated++;
          for(const geo of directPlaces.values()){const target=places.get(locationKey(geo));if(!target)continue;target.conflicts++;
            target.entries.push({...item,decision:'excluded',coverage:'conflict',territorialAssociation:'ambiguous',territoryEvidence:duplicates.map(row=>({source:row.source,sourceRecordId:row.id})),territorialReason:'AMBIGUOUS_LOCATION'});}
          continue;
        }
        const linked=!location(record)&&directPlaces.size===1?{geo:[...directPlaces.values()][0],kind:'same_cnpj' as const,refs:duplicates}:association(record);
        const numeric=typeof item.value==='number'&&Number.isFinite(item.value);
        if(!linked.geo){if(decision==='included'){unlocated++;unlocatedEntries.push({...item,decision:'excluded',coverage:metric.coverage,territorialAssociation:linked.kind,territoryEvidence:linked.refs.map(row=>({source:row.source,sourceRecordId:row.id})),territorialReason:linked.kind==='ambiguous'?'AMBIGUOUS_LOCATION':'UNLOCATED'});}continue;}
        const target=places.get(locationKey(linked.geo));if(!target)continue;
        const include=decision==='included'&&metric.amount!==null&&metric.coverage!=='conflict'&&numeric;
        target.entries.push({...item,decision:include?'included':'excluded',coverage:metric.coverage,territorialAssociation:linked.kind,territoryEvidence:linked.refs.map(row=>({source:row.source,sourceRecordId:row.id})),territorialReason:metric.coverage==='conflict'?'INDICATION_CONFLICT':!numeric?'VALUE_UNAVAILABLE':include?'CANONICAL_INDICATION':'ALTERNATIVE_SOURCE'});
      }
    }
  }
  // Explain why a territorial proposal, programming or transfer does not become an indication.
  for(const row of own.filter(row=>!indication(row))){
    const geo=location(row);if(!geo||!['proposal','instrument'].includes(row.objectStage||'')&&!['fund_transfer','fund_programming'].includes(row.operationKind||''))continue;
    const target=places.get(locationKey(geo));if(!target)continue;
    target.entries.push({source:row.source,sourceRecordId:row.id,value:row.amount,deduplicationKey:JSON.stringify([amendment,'not-indication',row.source,row.id]),snapshotAt:row.sourcePublishedAt||row.date||null,status:row.status,reason:'Registro de outra etapa: não é somado como indicação municipal.',decision:'excluded',coverage:'unavailable',territorialAssociation:'direct',territoryEvidence:[{source:row.source,sourceRecordId:row.id}],territorialReason:'NOT_INDICATION'});
  }
  for(const target of places.values()){
    target.entries.push(...unlocatedEntries);
    const included=[...new Map(target.entries.filter(entry=>entry.decision==='included').map(entry=>[entry.deduplicationKey,entry])).values()];
    target.knownIndications=included.length;target.unlocatedIndications=unlocated;
    target.amount=included.length?centsSum(included):null;
    const confirmed=included.filter(entry=>entry.coverage==='confirmed');target.confirmedAmount=confirmed.length?centsSum(confirmed):null;
    const incomplete=unlocated>0||target.unavailableIdentities>0||target.conflicts>0||included.some(entry=>entry.coverage!=='confirmed');
    target.coverage=target.amount===null?(target.conflicts?'conflict':'unavailable'):incomplete?'partial':'confirmed';
  }
  return [...places.values()];
}
export function municipalIndicationSummaries(projections:readonly MunicipalIndicationProjection[]):MunicipalIndicationSummary[]{return projections.map(({entries:_,...summary})=>summary);}
