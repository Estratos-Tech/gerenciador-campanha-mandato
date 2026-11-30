import type {AmendmentRow} from './amendments-core';
import type {FinancialCoverage,FinancialMemoryItem,FinancialSourceCoverage} from './amendment-financial-projection';
import {projectMunicipalityIndications,municipalBeneficiaryDocument,municipalTerritoryEvidenceRow} from './amendment-municipality-indications';
import {municipalityKey,publishedAmendmentLocation} from './amendment-territory';
export const MUNICIPAL_FINANCIAL_VERSION=1;
export type MunicipalExecutionKey='committed'|'paid'|'withoutCommitment';
export type MunicipalExecutionEntry=FinancialMemoryItem&{decision:'included'|'excluded';coverage:FinancialCoverage;rule:'SIOP_CLASSIFICATION'|'FNAS_PROGRAMMING'|'FNAS_TRANSFER'|'DOCUMENT_UNATTRIBUTED'|'DUPLICATE'|'CONFLICT'|'UNLOCATED'|'ALTERNATIVE_SOURCE'|'INCOMPATIBLE_OPERANDS'|'PARCEL_BALANCE'|'FNS_GLOBAL'|'POSSIBLE_OVERLAP';territorialAssociation:'direct'|'same_cnpj'|'unlocated'|'ambiguous';relatedOperations?:{source:string;sourceRecordId:string;relation:'same_full_document'|'unresolved_operation';samePosition:boolean}[];territoryEvidence:{source:string;sourceRecordId:string}[]};
export type MunicipalExecutionMetric={amount:number|null;coverage:FinancialCoverage;formula:string;entries:MunicipalExecutionEntry[];unlocated:number};
export type MunicipalFinancialProjection={version:number;uf:string;municipality:string;metrics:Record<MunicipalExecutionKey,MunicipalExecutionMetric>};
export type MunicipalFinancialSummary=Omit<MunicipalFinancialProjection,'metrics'>&{metrics:Record<MunicipalExecutionKey,Omit<MunicipalExecutionMetric,'entries'>>};
const key=(p:{uf:string;municipality:string})=>`${p.uf}:${municipalityKey(p.municipality)}`;
const numeric=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const sum=(entries:readonly FinancialMemoryItem[])=>entries.reduce((n,e)=>n+Math.round(e.value!*100),0)/100;
const parcel=(r:AmendmentRow)=>JSON.stringify([r.year||Number(r.amendment.slice(0,4)),r.amendment,municipalBeneficiaryDocument(r)||`record:${r.source}:${r.id}`,r.budgetProgrammingCode||r.id.split('-')[1]||'',r.budgetClassificationCode||r.id.split('-')[2]||'',r.expenseGroup||'']);
/** A full SIAFI document retains UG + management + year + type + number. Short OBs never infer UG. */
export function municipalOperationLinks(row:AmendmentRow,records:readonly AmendmentRow[]){
 const full=row.source==='transparencia'?row.documentCode:row.instrumentId;
 if(!full||!/^\d{15}OB\d{6}$/.test(full))return [];
 const doc=municipalBeneficiaryDocument(row);if(!doc)return [];
 return records.filter(other=>other.source!==row.source&&['fnas','transparencia'].includes(other.source)&&other.amendment===row.amendment&&(other.year||Number(other.amendment.slice(0,4)))===(row.year||Number(row.amendment.slice(0,4)))&&municipalBeneficiaryDocument(other)===doc&&(other.source==='transparencia'?other.documentCode:other.instrumentId)===full).map(other=>({source:other.source,sourceRecordId:other.id,relation:'same_full_document' as const,samePosition:!!row.sourcePublishedAt&&row.sourcePublishedAt===other.sourcePublishedAt}));
}
const cancelled=(r:AmendmentRow)=>/^(cancelad[ao]|anulad[ao]|estornad[ao])(?:\s|$)/i.test(r.status.trim());
/** All associations are restricted to this amendment/year; execution headquarters never supplies territory. */
export function projectMunicipalityFinancials(amendment:string,records:readonly AmendmentRow[],coverage:readonly FinancialSourceCoverage[]=[]):MunicipalFinancialProjection[]{
 if(!/^\d{12}$/.test(amendment))return [];
 const own=records.filter(r=>r.amendment===amendment&&(r.year===undefined||r.year===Number(amendment.slice(0,4))));
 const indications=projectMunicipalityIndications(amendment,own,coverage);
 const places=new Map<string,MunicipalFinancialProjection>();
 const ensure=(geo:{uf:string;municipality:string})=>{const k=key(geo);if(!places.has(k))places.set(k,{version:MUNICIPAL_FINANCIAL_VERSION,...geo,metrics:{committed:empty('Soma do empenho SIOP único por beneficiário, programação e classificação; FNAS é alternativa por programação/GND.'),paid:empty('Repasses FNAS por OB/programação. Documentos Portal exigem parcela exclusiva comprovada; vínculo e valor global não bastam. Não confirma crédito bancário.'),withoutCommitment:empty('Soma de max(indicado − empenhado, 0) por mesma parcela SIOP, apenas com operandos compatíveis e confirmados.')}});return places.get(k)!;};
 function empty(formula:string):MunicipalExecutionMetric{return {amount:null,coverage:'unavailable',formula,entries:[],unlocated:0};}
 for(const p of indications)ensure({uf:p.uf,municipality:p.municipality});
 const associate=(r:AmendmentRow)=>{
  const direct=r.source==='transparencia'?publishedAmendmentLocation({municipality:r.applicationMunicipality,uf:r.applicationUf}):publishedAmendmentLocation(r);
  if(direct?.municipality)return {geo:{uf:direct.uf,municipality:direct.municipality},refs:[r]};
  const doc=municipalBeneficiaryDocument(r);const refs=doc?own.filter(other=>municipalBeneficiaryDocument(other)===doc&&municipalTerritoryEvidenceRow(other)&&publishedAmendmentLocation(other)?.municipality):[];
  const locations=new Map(refs.map(other=>{const geo=publishedAmendmentLocation(other)!;return [key(geo),{uf:geo.uf,municipality:geo.municipality}];}));
  return {geo:locations.size===1?[...locations.values()][0]:null,refs};
 };
 const mem=(r:AmendmentRow,value:number|null,deduplicationKey:string,rule:MunicipalExecutionEntry['rule'],decision:'included'|'excluded',state:FinancialCoverage,refs:AmendmentRow[]):MunicipalExecutionEntry=>({source:r.source,sourceRecordId:r.id,value,deduplicationKey,snapshotAt:r.sourcePublishedAt||r.date||coverage.find(c=>c.source===r.source)?.successAt||null,status:r.status,reason:rule,rule,decision,coverage:state,relatedOperations:municipalOperationLinks(r,own),territorialAssociation:refs.length?refs.some(ref=>ref.id===r.id&&ref.source===r.source)?'direct':'same_cnpj':'unlocated',territoryEvidence:refs.map(ref=>({source:ref.source,sourceRecordId:ref.id}))});
 const groups=new Map<string,AmendmentRow[]>();
 for(const r of own.filter(r=>r.source==='siop'&&(r.committed!==undefined||r.beneficiaryAmount!==undefined))){const k=parcel(r);groups.set(k,[...(groups.get(k)||[]),r]);}
 let missingCommitted=0,missingPaid=0;const unlocated:{metric:MunicipalExecutionKey;entry:MunicipalExecutionEntry}[]=[];
 for(const [k,rows] of groups){
  const locations=rows.map(associate);const valid=locations.filter(a=>a.geo);const unique=new Set(valid.map(a=>key(a.geo!)));const conflict=new Set(rows.map(r=>r.committed)).size>1||unique.size>1;
  if(!valid.length){missingCommitted++;unlocated.push({metric:'committed',entry:mem(rows[0],numeric(rows[0].committed)?rows[0].committed:null,k,'UNLOCATED','excluded','unavailable',[])});continue;}
  if(unique.size>1){for(const linked of valid){const target=ensure(linked.geo!).metrics;for(const metric of ['committed','withoutCommitment'] as const)target[metric].entries.push(mem(rows[0],null,k,'CONFLICT','excluded','conflict',linked.refs));}continue;}
  const r=rows[0],linked=valid[0],target=ensure(linked.geo!).metrics;
  if(rows.some(row=>!numeric(row.committed))){for(const metric of ['committed','withoutCommitment'] as const)target[metric].entries.push(mem(r,null,k,'INCOMPATIBLE_OPERANDS','excluded','unavailable',linked.refs));continue;}
  const state:FinancialCoverage=conflict?'conflict':rows.some(row=>row.coverageStatus==='partial')||coverage.length&&!coverage.some(c=>c.source==='siop'&&c.status==='ok')?'partial':'confirmed';
  rows.forEach((row,i)=>target.committed.entries.push(mem(row,row.committed!,k,conflict?'CONFLICT':i?'DUPLICATE':'SIOP_CLASSIFICATION',conflict||i?'excluded':'included',state,linked.refs)));
  const locatedIndications=indications.find(p=>key(p)===key(linked.geo!));
  const included=locatedIndications?.entries.filter(e=>e.decision==='included'&&e.source==='siop'&&rows.some(row=>row.id===e.sourceRecordId))||[];
  const indicatedValues=[...new Set(rows.map(row=>row.beneficiaryAmount).filter(numeric))];
  const compatible=!conflict&&state==='confirmed'&&indicatedValues.length===1&&included.length>0&&included.every(e=>e.coverage==='confirmed');
  target.withoutCommitment.entries.push(mem(r,compatible?Math.max(Math.round(indicatedValues[0]*100)-Math.round(r.committed!*100),0)/100:null,k,compatible?'PARCEL_BALANCE':'INCOMPATIBLE_OPERANDS',compatible?'included':'excluded',compatible?'confirmed':'unavailable',linked.refs));
 }
 for(const p of indications){const target=ensure(p).metrics.withoutCommitment;for(const entry of p.entries.filter(e=>e.decision==='included'&&e.source!=='siop'))target.entries.push({...entry,value:null,decision:'excluded',coverage:'unavailable',rule:'INCOMPATIBLE_OPERANDS',reason:'INCOMPATIBLE_OPERANDS'});}
 // FNAS execution has its own published grain. Never add alternate source totals to SIOP.
 for(const metric of ['committed','paid'] as const){
  const candidates=own.filter(r=>r.source==='fnas'&&(metric==='paid'?r.operationKind==='fund_transfer':r.operationKind==='fund_programming'||r.operationKind==='fund_transfer'));
  const byOperation=new Map<string,AmendmentRow[]>();
  for(const r of candidates){const op=metric==='paid'?(r.instrumentId||''):r.proposalId||'';if(!op)continue;const k=JSON.stringify([amendment,r.year,municipalBeneficiaryDocument(r),r.proposalId,r.expenseGroup,op]);byOperation.set(k,[...(byOperation.get(k)||[]),r]);}
  for(const [k,rows] of byOperation){const r=rows[0],a=associate(r),values=rows.map(row=>metric==='paid'?row.amount:row.committed);if(!a.geo){if(metric==='paid')missingPaid++;else missingCommitted++;unlocated.push({metric,entry:mem(r,numeric(values[0])?values[0]:null,k,'UNLOCATED','excluded','unavailable',[])});continue;}const m=ensure(a.geo).metrics[metric];const doc=municipalBeneficiaryDocument(r);const alternate=metric==='committed'&&m.entries.some(e=>e.source==='siop'&&e.decision==='included'&&!!doc&&own.some(other=>other.source==='siop'&&other.id===e.sourceRecordId&&municipalBeneficiaryDocument(other)===doc));const sharedAcrossAmendments=metric==='paid'&&records.some(other=>other.source==='fnas'&&other.instrumentId===r.instrumentId&&other.amendment!==amendment);const sharedOperation=sharedAcrossAmendments||metric==='paid'&&candidates.some(other=>other.instrumentId===r.instrumentId&&(other.proposalId!==r.proposalId||other.expenseGroup!==r.expenseGroup||municipalBeneficiaryDocument(other)!==doc));const conflict=sharedOperation||values.some(v=>!numeric(v))||new Set(values).size>1||new Set(rows.map(row=>{const geo=associate(row).geo;return geo?key(geo):'unknown';})).size>1||rows.some(cancelled);
   rows.forEach((row,i)=>m.entries.push(mem(row,numeric(values[i])?values[i]:null,k,alternate?'POSSIBLE_OVERLAP':conflict?'CONFLICT':i?'DUPLICATE':metric==='paid'?'FNAS_TRANSFER':'FNAS_PROGRAMMING',alternate||conflict||i?'excluded':'included',conflict?'conflict':'partial',a.refs)));
  }
 }
 for(const r of own.filter(r=>r.source==='investsus-fns')){const a=associate(r);if(!a.geo)continue;for(const metric of ['committed','paid'] as const){const value=metric==='paid'?r.proposalPublishedPaid:r.proposalPublishedCommitted;if(!numeric(value))continue;ensure(a.geo).metrics[metric].entries.push(mem(r,value,JSON.stringify([amendment,'global-proposal',r.proposalId||r.id,metric]),'FNS_GLOBAL','excluded','unavailable',a.refs));}}
 for(const r of own.filter(r=>r.source==='transparencia'&&r.documentCode)){
  const a=associate(r);if(!a.geo)continue;
  for(const metric of ['committed','paid'] as const){const value=metric==='paid'?r.documentPaid:r.documentCommitted;if(!numeric(value))continue;const m=ensure(a.geo).metrics[metric];m.entries.push(mem(r,value,JSON.stringify([amendment,r.documentCode,metric]),'DOCUMENT_UNATTRIBUTED','excluded','unavailable',a.refs));}
 }
 for(const p of places.values())for(const missing of unlocated)p.metrics[missing.metric].entries.push(missing.entry);
 for(const p of places.values())for(const metric of ['committed','paid','withoutCommitment'] as const){const m=p.metrics[metric],included=m.entries.filter(e=>e.decision==='included');m.unlocated=metric==='paid'?missingPaid:missingCommitted;m.amount=included.length?sum(included):null;const unresolved=m.unlocated>0||m.entries.some(e=>['CONFLICT','INCOMPATIBLE_OPERANDS','POSSIBLE_OVERLAP'].includes(e.rule))||included.some(e=>e.coverage!=='confirmed');if(metric==='withoutCommitment'&&unresolved||metric==='paid'&&m.entries.some(e=>e.rule==='CONFLICT'))m.amount=null;m.coverage=m.amount===null?(m.entries.some(e=>e.rule==='CONFLICT')?'conflict':'unavailable'):unresolved?'partial':'confirmed';}
 return [...places.values()];
}
export function municipalFinancialSummaries(items:readonly MunicipalFinancialProjection[]):MunicipalFinancialSummary[]{return items.map(({metrics,...p})=>({...p,metrics:Object.fromEntries(Object.entries(metrics).map(([k,{entries:_,...m}])=>[k,m])) as MunicipalFinancialSummary['metrics']}));}
