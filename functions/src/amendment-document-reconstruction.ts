import {createHash} from 'node:crypto';
import type {DocumentReference} from 'firebase-admin/firestore';
import type {AmendmentRow,MonitorConfig} from './amendments-core';
import {sourcePayloadHashMatches} from './amendments-core';
import {normalizePublicDocuments,publicDocumentsUrl,PUBLIC_PORTAL_VERSION} from './amendments-public-portal';
export type DocumentReconstructionStatus={origin:'saved-evidence-reconstruction';status:'available'|'unavailable';reason:'matched_saved_position'|'position_or_scope_unavailable'|'matching_version_not_found'|'read_failed';normalizerVersion:string;positionAt:string|null;payloadHash:string|null;boundedCandidates:number};
const states=new WeakMap<AmendmentRow[],DocumentReconstructionStatus>();
export const documentReconstructionStatus=(rows:AmendmentRow[]):DocumentReconstructionStatus=>states.get(rows)||{origin:'saved-evidence-reconstruction',status:'unavailable',reason:'position_or_scope_unavailable',normalizerVersion:PUBLIC_PORTAL_VERSION,positionAt:null,payloadHash:null,boundedCandidates:24};
const cache=new Map<string,{expires:number;promise:Promise<AmendmentRow[]>}>();
/** Bounded, tenant-scoped evidence read. No source HTTP, writes, or replacement of consolidated totals. */
export function reconstructPortalDocuments(parent:DocumentReference,config:MonitorConfig,source:{sourceVersions?:Record<string,string>;contentHash?:string}|undefined):Promise<AmendmentRow[]>{
 const empty=(reason:DocumentReconstructionStatus['reason'])=>{const rows:AmendmentRow[]=[];states.set(rows,{...documentReconstructionStatus(rows),reason});return rows;};
 return resolve().catch(()=>empty('read_failed'));
 async function resolve(){
 const rootSources=await Promise.all([`${config.year}-transparencia`,'transparencia'].map(id=>parent.collection('sources').doc(id).get().then(doc=>doc.data())));
 const rootSource=rootSources.find(value=>value?.year===config.year&&Array.isArray(value.rows)&&(!source?.contentHash||createHash('sha256').update(JSON.stringify(value.rows.map(({diagnosticProvenance:_,...row}:AmendmentRow)=>row))).digest('hex')===source.contentHash));
 const semanticRows=(rootSource?.rows||[]).map(({diagnosticProvenance:_,...row}:AmendmentRow)=>row);
 const rowsHash=createHash('sha256').update(JSON.stringify(semanticRows)).digest('hex');
 const scopeHash=createHash('sha256').update(JSON.stringify([config.name,config.year,config.authorCode])).digest('hex');
 if(!rootSource||rootSource.year!==config.year||!Array.isArray(rootSource.rows)||rootSource.rows.some((r:AmendmentRow)=>!new RegExp(`^${config.year}${config.authorCode}\\d{4}$`).test(r.amendment))||!(source?.contentHash?source.contentHash===rowsHash:config.name&&rootSource.scope===scopeHash))return [];
 const expected=rootSource.sourceVersions?.documents;if(!expected)return [];
 const cacheKey=JSON.stringify([parent.path,config.year,config.authorCode,rowsHash,expected,PUBLIC_PORTAL_VERSION]);
 const previous=cache.get(cacheKey);if(previous&&previous.expires>Date.now())return previous.promise;
 const promise=(async()=>{
  // Legacy captures have no scope field. The exact URL limits the read; envelope, version and every row verify scope.
  const codes=[...new Set(rootSource.rows.map((r:AmendmentRow)=>r.amendment))].slice(0,20) as string[];
  const dossiers=await Promise.all(codes.map(async code=>{try{return (await parent.collection('canonicalAmendments').doc(code).get()).data();}catch{return undefined;}}));
  const rawIds=[...new Set(dossiers.flatMap(doc=>(Array.isArray(doc?.rawReferences)?doc.rawReferences:[]).filter((ref:any)=>ref.source==='transparencia'&&typeof ref.rawId==='string'&&/^[a-zA-Z0-9-]{1,120}$/.test(ref.rawId)).map((ref:any)=>ref.rawId as string)))].slice(0,16);
  const referenced=await Promise.all(rawIds.map(id=>parent.collection('rawPayloads').doc(id).get()));
  const metadata=await parent.collection('rawPayloads').where('url','==',publicDocumentsUrl(config.year)).limit(8).get();
  const candidates=[...new Map([...referenced,...metadata.docs].filter(doc=>doc.data()?.url===publicDocumentsUrl(config.year)||!doc.data()?.url).map((doc,index)=>[doc.id||String(index),doc])).values()];
  for(const doc of candidates){
   const meta=doc.data();if(!meta)continue;if(meta.encoding!=='base64-json-utf8'||!Number.isInteger(meta.parts)||meta.parts<1||meta.parts>16||!/^[a-f0-9]{64}$/.test(meta.payloadHash||''))continue;
   const parts=await doc.ref.collection('parts').orderBy('index').limit(17).get();
   if(parts.size!==meta.parts)continue;
   const encoded=parts.docs.map((part,index)=>part.data().index===index&&typeof part.data().data==='string'?part.data().data:'').join('');if(encoded.length>8_000_000)continue;
   const body=Buffer.from(encoded,'base64').toString('utf8');if(!sourcePayloadHashMatches(body,meta.payloadHash))continue;
   let data:any;try{data=JSON.parse(body);}catch{continue;}
   if(data.format!=='official-csv-extract-v1'||data.year!==config.year||data.authorCode!==config.authorCode||data.archiveVersion!==expected||!Array.isArray(data.records)||data.records.length>20000)continue;
   try{const rows=normalizePublicDocuments(data.records,config,data.publishedAt||null).map(row=>({...row,diagnosticProvenance:{...(typeof meta.connectorRunId==='string'?{connectorRunId:meta.connectorRunId}:{}),...(typeof meta.operationId==='string'?{operationId:meta.operationId}:{}),evidence:[{payloadHash:meta.payloadHash,...(typeof meta.apiCallId==='string'?{apiCallId:meta.apiCallId}:{}),association:'source-batch' as const}]}}));states.set(rows,{origin:'saved-evidence-reconstruction',status:'available',reason:'matched_saved_position',normalizerVersion:PUBLIC_PORTAL_VERSION,positionAt:data.publishedAt||meta.capturedAt?.toDate?.().toISOString()||null,payloadHash:meta.payloadHash,boundedCandidates:24});return rows;}catch{continue;}
  }
  return empty('matching_version_not_found');
 })().catch(()=>empty('read_failed'));
 if(cache.size>=30)cache.delete(cache.keys().next().value!);
 cache.set(cacheKey,{expires:Date.now()+5*60_000,promise});return promise;
 }
}
export function withReconstructedDocuments(rows:readonly AmendmentRow[],documents:readonly AmendmentRow[]):AmendmentRow[]{
 const codes=new Set(rows.map(row=>row.amendment));
 const own=documents.filter(row=>codes.has(row.amendment));
 // Keep original financial records; reconstructed document rows are separate, document-grain evidence.
 const reconstructedDocuments=new Set(own.map(row=>row.documentCode));
 return [...rows.filter(row=>!(row.source==='transparencia'&&row.documentCode&&reconstructedDocuments.has(row.documentCode))),...own];
}
