import {requireLegacyMandatoBoundary} from './mandato-authorization';
import {isMandatoPlatformAdmin} from './mandato-access';
import {projectStateFinancials} from './amendment-state-financials';
import {projectMunicipalityFinancials} from './amendment-municipality-financials';
import {reconstructPortalDocuments,withReconstructedDocuments,documentReconstructionStatus} from './amendment-document-reconstruction';
import {projectMunicipalityIndications} from './amendment-municipality-indications';
import {municipalityKey} from './amendment-territory';
import {createHash} from 'node:crypto';
import {getFirestore,FieldPath} from 'firebase-admin/firestore';
import {HttpsError,CallableRequest} from 'firebase-functions/v2/https';
import {coverageForAmendment} from './amendment-source-coverage';
import {amendmentScopeHash} from './amendment-cache';
import {projectAmendmentFinancials} from './amendment-financial-projection';

const sources=new Set(['transparencia','siop','transferegov','parcerias','discricionarias','fnas','fnde','investsus-fns','coletivas','impedimentos-publicos','obrasgov']);
const enumValue=(value:unknown,allowed:readonly string[],fallback='unknown')=>typeof value==='string'&&allowed.includes(value)?value:fallback;
const finite=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:null;
export const diagnosticHash=(tenant:string,value:unknown)=>createHash('sha256').update(JSON.stringify([tenant,value])).digest('hex');
const uuid=(value:unknown)=>typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value)?value:null;
const hash=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)?value:null;
const connector=(value:unknown)=>typeof value==='string'&&/^[a-f0-9-]{36}(?:-\d{4}-[a-z][a-z0-9-]{0,60})?$/i.test(value)?value:null;
const timestamp=(value:any)=>{const time=value?.toMillis?.()??(typeof value==='string'?Date.parse(value):null);return typeof time==='number'&&Number.isFinite(time)&&Math.abs(time)<=8640000000000000?new Date(time).toISOString():null;};
export function diagnosticAccess(env:NodeJS.ProcessEnv,profile:any,tenantId:string,tenant:any){
  return env.FUNCTIONS_EMULATOR==='true'&&profile?.active===true&&profile.role==='admin'&&profile.accessScope!=='territory_agenda'&&
    (isMandatoPlatformAdmin(profile)||profile.tenantId===tenantId)&&tenant?.status==='active';
}
export function diagnosticEndpoint(value:unknown){
  if(typeof value!=='string')return null;
  try{const url=new URL(value.includes('://')?value:`https://${value}`);
    const hosts=['api.portaldatransparencia.gov.br','dadosabertos-download.cgu.gov.br','api-publica.transferegov.gestao.gov.br','www.siop.planejamento.gov.br','consultafns.saude.gov.br','paineis.mds.gov.br','www.gov.br','dadosabertos.camara.leg.br','www.camara.leg.br','legis.senado.leg.br'];
    if(!hosts.includes(url.hostname))return 'endpoint não catalogado';
    return url.hostname+'/rota#'+createHash('sha256').update(url.pathname).digest('hex').slice(0,16);
  }catch{return null;}
}
export function diagnosticAuthor(owner:any,monitor:any,year:number){
  const fingerprint=createHash('sha256').update(JSON.stringify([owner?.source,owner?.id,owner?.name,owner?.budgetAuthorCode||''])).digest('hex');
  const current=String(owner?.budgetAuthorCode||'');
  const matches=Array.isArray(monitor?.activeScopes)?monitor.activeScopes.filter((scope:any)=>scope.year===year&&/^\d{4}$/.test(String(scope.authorCode||''))&&(monitor.identityFingerprint===fingerprint||scope.authorCode===current)):[];
  const authors=[...new Set(matches.map((scope:any)=>String(scope.authorCode)))];
  if(authors.length!==1)throw new HttpsError('failed-precondition','Exercício sem autoria materializada autorizada.');
  return authors[0] as string;
}
export function semanticDiagnosticContent(value:unknown):unknown{
  if(Array.isArray(value))return value.map(semanticDiagnosticContent);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>key!=='diagnosticProvenance').map(([key,item])=>[key,semanticDiagnosticContent(item)]));
  return value;
}
function recordedSource(data:any){
  const aliases:Record<string,string>={'portal-transparencia':'transparencia','dadosabertos-download.cgu.gov.br':'transparencia','fns-public':'investsus-fns','fnas-public':'fnas'};
  if(sources.has(data.source))return data.source;
  if(aliases[data.source])return aliases[data.source];
  return Array.isArray(data.sourceSystems)&&data.sourceSystems.length===1&&sources.has(data.sourceSystems[0])?data.sourceSystems[0]:null;
}
const stageNames=['api','lineage','integration'];
export function diagnosticStep(tenant:string,id:string,data:any){
  return {id:diagnosticHash(tenant,id),origin:'recorded',kind:enumValue(data.kind,stageNames),
    stage:enumValue(data.stage,['started','completed','failed']),source:recordedSource(data),
    event:enumValue(data.eventName,['api.request','data.lineage','integration.failure','integration.deferred']),
    status:enumValue(data.status,['ok','error','partial']),provider:enumValue(data.provider,['portal-transparencia','transferegov','siop','fnas-public','fns-public','investsus-fns','estruturasuas','simec-fnde','camara','senado']),endpoint:diagnosticEndpoint(data.endpointKey),
    method:enumValue(data.method,['GET','HEAD','POST','PUT','PATCH','DELETE','WS']),apiCallId:uuid(data.apiCallId),
    operationId:uuid(data.operationId),connectorRunId:connector(data.connectorRunId),
    timestamp:timestamp(data.createdAt),durationMs:finite(data.durationMs),httpStatus:finite(data.httpStatus),
    recordsRead:finite(data.recordsRead),recordsWritten:finite(data.recordsWritten),
    // Free text, arbitrary paths, error messages and payloads never enter the diagnostic DTO.
    rule:enumValue(data.transformation,['normalize-amendment-source','resolve-route-and-normalize-sector-source','canonicalize-financial-facts','build-canonical-amendment-dossier','read-materialized-amendments','read-materialized-amendments-v2-program-filter','read-materialized-collective-snapshot','exact-programming-gnd-municipality-join','resolve-sector-route'], 'OTHER_RECORDED_TRANSFORMATION')};
}
export function diagnosticProjection(tenant:string,row:any,coverage:any[],snapshot:any,fnsHealth?:any,memoryPage=0,selectedMetric='all',territory:{uf?:string;municipality?:string}={}){
  const financial=projectAmendmentFinancials(row.amendment,row.rows,coverageForAmendment(coverage,row.amendment,fnsHealth));
  const records=new Map(row.rows.map((record:any)=>[`${record.source}:${record.id}`,record]));
  const municipal=selectedMetric==='municipalIndications'?projectMunicipalityIndications(row.amendment,row.rows,coverageForAmendment(coverage,row.amendment,fnsHealth)).filter(place=>(!territory.uf||place.uf===territory.uf)&&(!territory.municipality||municipalityKey(place.municipality)===municipalityKey(territory.municipality))):[];
  const bases:{metric:string;value:{amount:number|null;coverage:string;formula:string;included:any[];excluded:any[]};place?:{uf:string;municipality:string;unlocatedIndications:number}}[]=selectedMetric==='municipalIndications'?municipal.map(place=>({metric:'municipalIndications',value:{...place,included:place.entries.filter(entry=>entry.decision==='included'),excluded:place.entries.filter(entry=>entry.decision==='excluded')},place})):Object.entries(financial.metrics).filter(([key])=>selectedMetric==='all'||selectedMetric===key).map(([metric,value])=>({metric,value}));
  const executionMetric=({municipalCommitted:'committed',municipalPaid:'paid',municipalWithoutCommitment:'withoutCommitment'} as const)[selectedMetric as 'municipalCommitted'];
  if(executionMetric){bases.length=0;for(const place of projectMunicipalityFinancials(row.amendment,row.rows,coverageForAmendment(coverage,row.amendment,fnsHealth)).filter(place=>(!territory.uf||place.uf===territory.uf)&&(!territory.municipality||municipalityKey(place.municipality)===municipalityKey(territory.municipality)))){const value=place.metrics[executionMetric];bases.push({metric:selectedMetric,place:{uf:place.uf,municipality:place.municipality,unlocatedIndications:value.unlocated},value:{...value,included:value.entries.filter(e=>e.decision==='included'),excluded:value.entries.filter(e=>e.decision==='excluded')}});}}
  const stateMetric=({stateIndications:'indications',stateCommitted:'committed',statePaid:'paid',stateWithoutCommitment:'withoutCommitment'} as const)[selectedMetric as 'stateIndications'];
  if(stateMetric){bases.length=0;for(const place of projectStateFinancials(row.amendment,row.rows,coverageForAmendment(coverage,row.amendment,fnsHealth)).filter(place=>!territory.uf||place.uf===territory.uf)){const value=place.metrics[stateMetric],entries=place.entries[stateMetric];bases.push({metric:selectedMetric,place:{uf:place.uf,municipality:'',unlocatedIndications:value.unlocated},value:{...value,included:entries.filter(e=>e.decision==='included'),excluded:entries.filter(e=>e.decision==='excluded')}});}}
  const metrics=bases.map(({metric,value,place})=>({metric,...(place?{uf:place.uf,municipality:place.municipality,unlocatedIndications:place.unlocatedIndications}:{}),amount:value.amount,coverage:value.coverage,entriesTotal:value.included.length+value.excluded.length,memoryPage,memoryHasMore:(memoryPage+1)*50<value.included.length+value.excluded.length,
    formula:value.formula,origin:'snapshot-reconstruction',entries:[...value.included.map(item=>({...item,decision:'included'})),...value.excluded.map(item=>({...item,decision:'excluded'}))].slice(memoryPage*50,(memoryPage+1)*50).map(item=>{
      const record:any=records.get(`${item.source}:${item.sourceRecordId}`),provenance=record?.diagnosticProvenance;
      const municipal=String(record?.municipality||'').trim();
      return {id:diagnosticHash(tenant,[row.amendment,metric,place?.uf||null,place?.municipality||null,item.source,item.sourceRecordId,item.decision,item.deduplicationKey,item.value]),
        recordRef:diagnosticHash(tenant,[item.source,item.sourceRecordId]),source:sources.has(item.source)?item.source:'projection',
        value:item.value,decision:item.decision,deduplicationRef:diagnosticHash(tenant,item.deduplicationKey),
        reason:item.territorialReason||item.rule||reasonCode(item.reason),relatedOperations:(item.relatedOperations||[]).map((ref:any)=>({source:sources.has(ref.source)?ref.source:null,recordRef:diagnosticHash(tenant,[ref.source,ref.sourceRecordId]),relation:enumValue(ref.relation,['same_full_document','unresolved_operation']),samePosition:ref.samePosition===true})),territorialAssociation:enumValue(item.territorialAssociation,['direct','same_cnpj','unlocated','ambiguous']),territoryEvidence:(item.territoryEvidence||[]).map((ref:any)=>({source:sources.has(ref.source)?ref.source:null,recordRef:diagnosticHash(tenant,[ref.source,ref.sourceRecordId])})),timestamp:timestamp(item.snapshotAt),
        uf:place&&!['unlocated','ambiguous'].includes(item.territorialAssociation)?place.uf:/^[A-Z]{2}$/.test(record?.uf||'')?record.uf:null,
        municipality:place&&!['unlocated','ambiguous'].includes(item.territorialAssociation)?place.municipality:municipal&&municipal.length<=150&&!/\d|@/.test(municipal)?municipal:null,
        operationId:uuid(provenance?.operationId),connectorRunId:connector(provenance?.connectorRunId),
        evidence:(provenance?.evidence||[]).slice(0,30).map((e:any)=>({payloadHash:hash(e.payloadHash),apiCallId:uuid(e.apiCallId),association:enumValue(e.association,['record','source-batch'])})).filter((e:any)=>e.payloadHash),
        association:provenance?'recorded':'not-recorded',
        inputs: {recordRef:diagnosticHash(tenant,[item.source,item.sourceRecordId]),deduplicationRef:diagnosticHash(tenant,item.deduplicationKey)},
      };
    })}));
  return {amendment:row.amendment,year:Number(row.amendment.slice(0,4)),snapshotHash:hash(snapshot.contentHash),generatedAt:timestamp(snapshot.generatedAt),lastSuccessAt:timestamp(snapshot.lastSuccessAt),origin:'snapshot-reconstruction',documentEvidence:snapshot.documentEvidence||null,metrics};
}
export function reasonCode(value:string){
  if(/duplic|repetid|não somad|não somar/i.test(value))return 'DEDUPLICATED';
  if(/divergen|conflit|ambígu/i.test(value))return 'CONFLICT';
  if(/global|não atribuído/i.test(value))return 'NOT_ATTRIBUTABLE';
  if(/não vigente|não classificada/i.test(value))return 'NOT_CURRENT_OR_UNKNOWN';
  if(/não executado|não confirmado|ausente/i.test(value))return 'INSUFFICIENT_EVIDENCE';
  return 'PROJECTION_RULE';
}
function cursor(value:unknown){if(value===undefined||value==='')return null;if(typeof value!=='string'||!/^[-a-zA-Z0-9]{1,100}$/.test(value))throw new HttpsError('invalid-argument','Cursor inválido.');return value;}
export async function handleAmendmentDiagnostics(req:CallableRequest){
  if(process.env.FUNCTIONS_EMULATOR!=='true')throw new HttpsError('permission-denied','Diagnóstico disponível somente nas Functions locais.');
  if(!req.auth)throw new HttpsError('unauthenticated','Entre no sistema.');
  const tenantId=String(req.data?.tenantId||'');if(!/^[\w-]{1,100}$/.test(tenantId))throw new HttpsError('invalid-argument','Cliente inválido.');
  const db=getFirestore(),[profile,tenant]=await Promise.all([db.collection('users').doc(req.auth.uid).get(),db.collection('tenants').doc(tenantId).get()]);
  await requireLegacyMandatoBoundary(db,req.auth.uid,tenantId);
  if(!diagnosticAccess(process.env,profile.data(),tenantId,tenant.data()))throw new HttpsError('permission-denied','Diagnóstico restrito ao administrador autorizado.');
  const input=req.data||{},kind=String(input.kind||'values'),year=Number(input.year);
  const parent=db.collection('amendmentMonitors').doc(tenantId),monitor=(await parent.get()).data();
  const author=diagnosticAuthor(tenant.data()?.parliamentarian,monitor,year);
  if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1||!/^\d{4}$/.test(author))throw new HttpsError('failed-precondition','Exercício ou código oficial persistido indisponível.');
  let scope=parent.collection('scopes').doc(amendmentScopeHash(year,author)),meta=(await scope.get()).data();
  if(!meta){scope=parent.collection('scopes').doc(amendmentScopeHash(year,author,1));meta=(await scope.get()).data();}
  if(meta&&(meta.year!==year||meta.authorCode!==author))throw new HttpsError('permission-denied','Escopo não autorizado.');
  const after=cursor(input.after),amendment=String(input.amendment||'');
  if(amendment&&!new RegExp(`^${year}${author}\\d{4}$`).test(amendment))throw new HttpsError('permission-denied','Emenda fora do escopo autorizado.');
  if(kind==='values'){
    const selectedMetric=typeof input.metric==='string'?input.metric:'all',memoryPage=Number(input.memoryPage||0);
    if(!['all','budget','indications','proposals','committed','paidInYear','remainsPaid','paid','withoutCommitment','withoutIndication','excessIndication','indicatedNotCommitted','municipalIndications','municipalCommitted','municipalPaid','municipalWithoutCommitment','stateIndications','stateCommitted','statePaid','stateWithoutCommitment'].includes(selectedMetric)||!Number.isInteger(memoryPage)||memoryPage<0||memoryPage>2000)throw new HttpsError('invalid-argument','Página de memória ou métrica inválida.');
    const collection=scope.collection('amendments');let query=collection.orderBy(FieldPath.documentId()).limit(21);
    if(after){const c=await collection.doc(after).get();if(!c.exists)throw new HttpsError('invalid-argument','Cursor não pertence ao escopo.');query=query.startAfter(c);}
    const docs=amendment?[await collection.doc(amendment).get()]:(await query.get()).docs;
    const page=docs.slice(0,20),sourceMeta=meta?(await scope.collection('sources').get()).docs:[];
    const coverage=sourceMeta.map(doc=>({source:doc.id,status:String(doc.data().status||'unknown'),sourcePublishedAt:timestamp(doc.data().sourcePublishedAt),successAt:timestamp(doc.data().successAt),checkedAt:timestamp(doc.data().checkedAt),message:String(doc.data().coverage?.message||'')}));
    const reconstructed=await reconstructPortalDocuments(parent,{year,authorCode:author} as any,sourceMeta.find(item=>item.id==='transparencia')?.data());
    const values=page.filter(doc=>doc.exists&&doc.data()?.active!==false).map(doc=>doc.data()!).filter(doc=>doc.row?.amendment===doc.amendment&&new RegExp(`^${year}${author}\\d{4}$`).test(doc.amendment)).map(doc=>diagnosticProjection(tenantId,{...doc.row,rows:withReconstructedDocuments([...doc.row.rows,...(sourceMeta.find(item=>item.id==='fnas')?.data().normalizedRows||[]).filter((record:any)=>record.amendment!==doc.row.amendment)],reconstructed)},coverage,{...meta,...doc,documentEvidence:documentReconstructionStatus(reconstructed)},sourceMeta.find(item=>item.id==='investsus-fns')?.data().coverage,memoryPage,selectedMetric,{uf:String(input.uf||''),municipality:String(input.municipality||'')}));
    if(!amendment)for(const value of values)for(const metric of value.metrics)metric.entries=[];
    // Batch references live once in connectorRuns, not copied into every normalized row.
    const runIds=[...new Set(values.flatMap(value=>value.metrics.flatMap(metric=>metric.entries.map(entry=>entry.connectorRunId).filter((id):id is string=>!!id))))].slice(0,12);
    const batches=new Map<string,{operationId:string|null;evidence:{payloadHash:string;apiCallId:string|null;association:string}[]}>();
    await Promise.all(runIds.map(async id=>{
      const run=(await parent.collection('connectorRuns').doc(id).get()).data();
      if(!run||run.year!==year)return;
      const hashes=Array.isArray(run.payloadHashes)?run.payloadHashes.filter((value:unknown)=>hash(value)).slice(0,4):[];
      const evidence=await Promise.all(hashes.map(async (payloadHash:string,index:number)=>{
        const raw=(await parent.collection('rawPayloads').doc(`${id}-${index}`).get()).data();
        return {payloadHash,apiCallId:raw?.payloadHash===payloadHash?uuid(raw.apiCallId):null,association:'source-batch'};
      }));
      batches.set(id,{operationId:uuid(run.operationId),evidence});
    }));
    for(const value of values)for(const metric of value.metrics)for(const entry of metric.entries){
      const batch=entry.connectorRunId?batches.get(entry.connectorRunId):undefined;
      if(batch&&!entry.evidence.length){entry.evidence=batch.evidence;entry.operationId ||= batch.operationId;entry.association='source-batch';}
    }
    return {kind,values,hasMore:docs.length>20,nextCursor:docs.length>20?page.at(-1)?.id:null,scope:'Filtros de métrica, fonte, território e decisão aplicam-se à página de até 20 emendas. A busca por código consulta a emenda exata. A memória detalhada exige código exato e possui páginas de até 50 entradas por métrica.',generatedAt:timestamp(meta?.generatedAt)};
  }
  if(kind!=='operations'&&kind!=='steps')throw new HttpsError('invalid-argument','Tipo de diagnóstico inválido.');
  const operations=db.collection('operationRuns');
  const opId=uuid(input.operationId);
  if(input.operationId&&!opId)throw new HttpsError('invalid-argument','Operação inválida.');
  if(kind==='steps'){
    if(!opId)throw new HttpsError('invalid-argument','Operação inválida.');
    const operation=await operations.doc(opId).get();if(operation.data()?.tenantId!==tenantId||operation.data()?.module!=='amendments')throw new HttpsError('permission-denied','Operação não autorizada.');
    const collection=operation.ref.collection('steps'),apiCallId=uuid(input.apiCallId);
    if(input.apiCallId&&!apiCallId)throw new HttpsError('invalid-argument','Chamada API inválida.');
    let query=apiCallId?collection.where('apiCallId','==',apiCallId).orderBy(FieldPath.documentId()).limit(51):collection.orderBy('createdAt').orderBy(FieldPath.documentId()).limit(51);
    if(after){const c=await collection.doc(after).get();if(!c.exists||apiCallId&&c.data()?.apiCallId!==apiCallId)throw new HttpsError('invalid-argument','Cursor não pertence à operação ou chamada.');query=query.startAfter(c);}
    const docs=(await query.get()).docs,page=docs.slice(0,50);
    return {kind,steps:page.map(doc=>diagnosticStep(tenantId,doc.id,doc.data())),hasMore:docs.length>50,nextCursor:docs.length>50?page.at(-1)?.id:null,scope:'Etapas registradas desta operação, até 50 por página; cronologia por instante e identificador (busca exata por chamada usa identificador). Eventos não registrados não são reconstruídos como chamadas de API.'};
  }
  let query=operations.where('tenantId','==',tenantId).orderBy(FieldPath.documentId()).limit(51);
  if(after){const c=await operations.doc(after).get();if(c.data()?.tenantId!==tenantId)throw new HttpsError('invalid-argument','Cursor não pertence ao cliente.');query=query.startAfter(c);}
  const docs=opId?[await operations.doc(opId).get()]:(await query.get()).docs,page=docs.slice(0,50);
  return {kind,operations:page.filter(doc=>doc.data()?.tenantId===tenantId&&doc.data()?.module==='amendments').map(doc=>{const data=doc.data()!;return {id:doc.id,status:enumValue(data.status,['running','succeeded','partial','failed']),action:enumValue(data.action,['sync','savedDashboard','unifiedSearch','unifiedDetails','context','state','rawPayload','collectiveSearch','executionDocument','programAlerts','programDetails']),timestamp:timestamp(data.startedAt),finishedAt:timestamp(data.finishedAt),durationMs:finite(data.durationMs),origin:'recorded'};}),hasMore:docs.length>50,nextCursor:docs.length>50?page.at(-1)?.id:null,scope:'Até 50 operações do tenant por página, ordenadas por identificador; páginas de outros módulos podem ser atravessadas, mas somente o módulo Emendas é exibido. Filtros de período e status aplicam-se à página. O exercício não é registrado em operações antigas.'};
}
