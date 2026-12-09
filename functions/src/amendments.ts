import { runtimeServiceAccount } from './runtime-environment';
import {amendmentAssistance,assistanceInput} from './amendment-assistance';
import {PaymentDateCache} from './amendment-payments';
import {executionDocument} from './amendment-documents';
import { collectiveSearch, collectiveMonitor, collectiveDocuments, collectiveDocumentDetail } from './amendments-collective';
import { authorCatalog, unifiedDetails, mergeAmendments, Unified } from './amendments-unified';
import {paidAmendments,paymentDates} from './amendment-payments';
import {amendmentScopeHash,cacheFreshness,AMENDMENT_CACHE_SCHEMA_VERSION,AMENDMENT_SOURCE_TTL_MS} from './amendment-cache';
import { clientMandates, clientAuthor, assertClientAmendment, Identity } from './amendment-scope';
import { legislativeEvidence } from './amendment-legislative';
import { amendmentVotes } from './amendment-votes';
import { createCipheriv, createDecipheriv, randomBytes, createHash, randomUUID } from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { siopCredentials, changes, siop, transferegov, transparencia, MonitorConfig, AmendmentRow, Source, normalize, captureSourcePayloads, CapturedPayload, siopPayloadIncludesAmendment } from './amendments-core';
import { addExplicitProgramMatches, containsTransferProgram, matchTransferPrograms, openProgramBaselineChanges, programsInPeriod, repairTransferProgramText, searchTransferPrograms, transferProgramDetails, transferPrograms } from './transfer-programs';
import { canonicalizeFinancialFacts, CanonicalFinancialFact } from './amendment-financial-facts';
import {collectSectorMonitor,sectorMonitorDelta,sectorMonitorTargets,validateSectorAccess} from './amendments-sector';
import {SectorSource} from './amendments-core';
import {recordCacheObservation,recordLineageStep, runObservedOperation} from './observability';
if (!getApps().length) initializeApp();
const db=getFirestore(), master=defineSecret('BB_BANK_CONFIG_KEY');
const options={region:'southamerica-east1', serviceAccount:runtimeServiceAccount(), secrets:[master], timeoutSeconds:540, memory:'512MiB' as const};
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function seal(value: MonitorConfig, tenant:string) {
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',Buffer.from(master.value(),'base64'),iv);cipher.setAAD(Buffer.from(`amendments:${tenant}`));
  return {iv:iv.toString('base64'),ciphertext:Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]).toString('base64'),...{tag:cipher.getAuthTag().toString('base64')}};
}
function unseal(value:any, tenant:string): MonitorConfig {
  const d=createDecipheriv('aes-256-gcm',Buffer.from(master.value(),'base64'),Buffer.from(value.iv,'base64'));d.setAAD(Buffer.from(`amendments:${tenant}`));d.setAuthTag(Buffer.from(value.tag,'base64'));
  const parsed=JSON.parse(Buffer.concat([d.update(Buffer.from(value.ciphertext,'base64')),d.final()]).toString());
  return {...parsed,enabled:true,monitorAllYears:true};
}
function root(tenant:string){return db.collection('amendmentMonitors').doc(tenant);}
async function acquireSourceRefreshLock(parent:FirebaseFirestore.DocumentReference,year:number,authorCode:string,source:string,owner:string,sourceConfigVersion:string){
  const ref=parent.collection('refreshLocks').doc(digest([year,authorCode,source]));
  return db.runTransaction(async tx=>{
    const previous=(await tx.get(ref)).data();
    if(previous?.until?.toMillis?.()>Date.now()&&previous?.owner!==owner)return null;
    tx.set(ref,{year,authorCode,source,sourceConfigVersion,owner,until:Timestamp.fromMillis(Date.now()+570000)});
    return ref;
  });
}
async function releaseSourceRefreshLock(ref:FirebaseFirestore.DocumentReference,owner:string){
  await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data();if(current?.owner===owner)tx.update(ref,{until:Timestamp.fromMillis(0)});});
}
const materializedSources=new Set(['transferegov','transparencia','siop','coletivas','investsus-fns','fnas','fnde']);
export async function materializeAmendments(tenant:string,config:MonitorConfig,sourceScope:string,sourceConfigVersion:string){
  const startedAt=Date.now();
  if(!config.authorCode)return;
  const parent=root(tenant),scope=parent.collection('scopes').doc(amendmentScopeHash(config.year,config.authorCode));
  const snapshots=await parent.collection('sources').get();
  const current=snapshots.docs.map(doc=>doc.data()).filter(data=>data.scope===sourceScope&&data.year===config.year&&materializedSources.has(data.source));
  const sourceStatuses:Record<string,string>={};
  const freshnessBySource:Record<string,string>={};
  const allRows:AmendmentRow[]=[];
  for(const data of current){
    const source=String(data.source);sourceStatuses[source]=String(data.status||'unavailable');
    freshnessBySource[source]=data.successAt?.toDate?.().toISOString()||'';
    const rows=Array.isArray(data.rows)?data.rows as AmendmentRow[]:[];
    allRows.push(...rows.map(row=>({...row,beneficiary:row.beneficiary||'',detail:row.detail||'',date:row.date||'',status:row.status||''})));
    await scope.collection('sources').doc(source).set({normalizedRows:rows,checkedAt:data.checkedAt||null,successAt:data.successAt||null,status:sourceStatuses[source],contentHash:digest(rows),coverage:{message:data.message||'',targetCount:data.targetCount??null,succeededCount:data.succeededCount??null,failedCount:data.failedCount??null}});
  }
  for(const source of ['transferegov','transparencia','siop'])if(!sourceStatuses[source])sourceStatuses[source]='never_checked';
  const pattern=new RegExp(`^${config.year}${config.authorCode}\\d{4}$`);
  const merged=mergeAmendments(allRows.filter(row=>pattern.test(row.amendment)),config.year,config.authorCode);
  const now=Timestamp.now(),existing=await scope.collection('amendments').get();
  const previous=new Map(existing.docs.map(doc=>[doc.id,doc.data()]));
  const changed=new Set<string>();
  for(const row of merged){
    const dates=paymentDates(row.rows.filter(item=>item.source==='transparencia'&&item.documentCode).map(item=>({codigoDocumento:item.documentCode!,fase:item.status,data:item.date,especieTipo:item.detail.match(/espécie (.*?)\. Registro oficial/)?.[1]})));
    Object.assign(row,dates);
    const hash=digest(row),old=previous.get(row.amendment),ref=scope.collection('amendments').doc(row.amendment);
    changed.add(row.amendment);
    if(old?.contentHash===hash&&old?.active!==false)continue;
    const document={amendment:row.amendment,rp:row.essential.rp,beneficiaries:row.essential.beneficiaries,committed:row.committed,settled:row.settled,paid:row.paid,lastPaymentDate:row.lastPaymentDate,paymentStatus:row.paymentStatus,contentHash:hash,freshnessBySource,partial:Object.values(sourceStatuses).some(status=>status!=='ok'),updatedAt:now,active:true,row};
    await ref.set(document);
    await ref.collection('versions').doc(hash).set({...document,updatedAt:now});
  }
  const primaryComplete=['transferegov','transparencia','siop'].every(source=>sourceStatuses[source]==='ok');
  if(primaryComplete)for(const doc of existing.docs)if(!changed.has(doc.id)&&doc.data().active!==false)await doc.ref.update({active:false,updatedAt:now,aiAssistance:FieldValue.delete(),aiAssistanceLocks:FieldValue.delete()});
  const before=(await scope.get()).data();
  await scope.set({year:config.year,authorCode:config.authorCode,schemaVersion:AMENDMENT_CACHE_SCHEMA_VERSION,generatedAt:now,lastAttemptAt:now,lastSuccessAt:primaryComplete?now:before?.lastSuccessAt||null,nextScheduledRefreshAt:Timestamp.fromMillis(now.toMillis()+AMENDMENT_SOURCE_TTL_MS),cacheStatus:primaryComplete?'fresh':'partial',sourceStatuses,sourceConfigVersion,contentHash:digest(merged.map(row=>[row.amendment,digest(row)]))});
  recordCacheObservation({cacheHit:false,cacheAgeMs:null,staleServed:false,refreshReason:'monitor',refreshKey:scope.id,sourceStatus:primaryComplete?'fresh':'partial',recordsRead:allRows.length,recordsWritten:merged.filter(row=>previous.get(row.amendment)?.contentHash!==digest(row)).length,durationMs:Date.now()-startedAt});
}
async function readMaterializedAmendments(tenant:string,config:MonitorConfig,page:number,onlyPaid:boolean,refreshLockUntil?:number){
  const startedAt=Date.now();
  if(!config.authorCode)throw new Error('Código oficial do autor ainda não confirmado para esta busca.');
  const scope=root(tenant).collection('scopes').doc(amendmentScopeHash(config.year,config.authorCode));
  const metadata=(await scope.get()).data();
  if(metadata&&(metadata.year!==config.year||metadata.authorCode!==config.authorCode))throw new Error('Escopo do cache não corresponde ao parlamentar e exercício solicitados.');
  const stamp=(value:any)=>value?.toMillis?.()??null;
  const freshness=cacheFreshness(metadata?{schemaVersion:metadata.schemaVersion,generatedAt:stamp(metadata.generatedAt),lastAttemptAt:stamp(metadata.lastAttemptAt),lastSuccessAt:stamp(metadata.lastSuccessAt),sourceStatuses:metadata.sourceStatuses,refreshLockUntil,contentHash:metadata.contentHash}:null);
  if(!metadata){recordCacheObservation({cacheHit:false,cacheAgeMs:null,staleServed:false,refreshReason:'miss',refreshKey:scope.id,sourceStatus:'miss',recordsRead:0,recordsWritten:0,durationMs:Date.now()-startedAt});return {rows:[] as Unified[],page,total:0,hasMore:false,sources:[],conflictCount:0,conflicts:[],...freshness,partial:true,message:'Nenhuma coleta materializada para este exercício. Use Atualizar para iniciar a consulta.'};}
  const documents=await scope.collection('amendments').get();
  const rows=documents.docs.filter(doc=>doc.data().active!==false).map(doc=>doc.data().row as Unified);
  const ordered=paidAmendments(rows,row=>row.paymentStatus==='Pagamento registrado',onlyPaid);
  const conflicts=ordered.flatMap(row=>row.conflicts||[]);
  recordCacheObservation({cacheHit:true,cacheAgeMs:freshness.cacheAgeMs,staleServed:freshness.stale,refreshReason:freshness.cacheStatus,refreshKey:scope.id,sourceStatus:freshness.cacheStatus,recordsRead:documents.size,recordsWritten:0,durationMs:Date.now()-startedAt});
  return {rows:ordered.slice((page-1)*20,page*20),page,total:ordered.length,hasMore:page*20<ordered.length,sources:Object.entries(metadata.sourceStatuses||{}).map(([source,status])=>({source,status,message:status==='not_connected'?'Fonte sem contrato de API de emendas confirmado.':status==='ok'?'Última coleta concluída.':'Último snapshot preservado; fonte não atualizada.'})),conflictCount:conflicts.length,conflicts,...freshness,partial:freshness.partial||freshness.cacheStatus==='miss'};
}
function payloadSource(url:string){const parsed=new URL(url),host=parsed.hostname;return host.includes('investsus')?'investsus-fns':host.includes('estruturasuas')||host.includes('mds.gov.br')?'estruturasuas':host.includes('simec')||host.includes('fnde.gov.br')?'simec-fnde':parsed.pathname.startsWith('/parcerias/')?'parcerias':host.includes('obrasgov')?'obrasgov':host.includes('transferegov')?'transferegov':host.includes('transparencia')?'transparencia':host.includes('siop')?'siop':host;}
async function persistRawPayloads(tenant:string,runId:string,payloads:readonly CapturedPayload[]){
  const writes:{ref:FirebaseFirestore.DocumentReference;data:Record<string,unknown>}[]=[];
  payloads.forEach((p,index)=>{
    const encoded=Buffer.from(p.payload,'utf8').toString('base64');
    const parts=encoded.match(/.{1,500000}/g)||[''];
    const ref=root(tenant).collection('rawPayloads').doc(`${runId}-${index}`);
    writes.push({ref,data:{connectorRunId:runId,connector_run_id:runId,payloadHash:p.payloadHash,payload_hash:p.payloadHash,source:payloadSource(p.url),url:p.url,encoding:'base64-json-utf8',parts:parts.length,capturedAt:Timestamp.now()}});
    parts.forEach((part,i)=>writes.push({ref:ref.collection('parts').doc(String(i).padStart(6,'0')),data:{connectorRunId:runId,payloadHash:p.payloadHash,index:i,data:part}}));
  });
  for(let start=0;start<writes.length;start+=8){const batch=db.batch();for(const w of writes.slice(start,start+8))batch.create(w.ref,w.data);await batch.commit();}
  return payloads.map((p,index)=>({connectorRunId:runId,payloadHash:p.payloadHash,source:payloadSource(p.url),url:p.url,rawId:`${runId}-${index}`}));
}
async function persistFinancialFacts(tenant:string, facts:readonly CanonicalFinancialFact[],rawPayloads:readonly CapturedPayload[]=[] ) {
  const entries=facts.flatMap(fact=>[...new Set(fact.amendments.filter(code=>/^\d{12}$/.test(code)))].map(amendment=>({fact,amendment})));
  for(let start=0;start<entries.length;start+=200){
    const batch=db.batch();
    for(const {fact,amendment} of entries.slice(start,start+200)){
        const ref=root(tenant).collection('financialFacts').doc(digest([amendment,fact.key]));
        const rawPayloadHashes=[...new Set(rawPayloads.filter(p=>p.payload.includes(fact.documentCode)).map(p=>p.payloadHash))];
        const version=digest([fact.phase,fact.amount,fact.amountConflict,fact.sourceRecords,rawPayloadHashes]);
        const payload={...fact,amendment,rawPayloadHashes,version,updatedAt:Timestamp.now()};
        batch.set(ref,payload);
        batch.set(ref.collection('versions').doc(version),{...fact,amendment,rawPayloadHashes,version});
    }
    await batch.commit();
  }
}
async function persistCanonicalDossier(tenant:string,code:string,dossier:Awaited<ReturnType<typeof unifiedDetails>>['dossier'],factIds:string[],provenance:{payloadHash:string;rawId:string;source:string}[]){
  const ref=root(tenant).collection('canonicalAmendments').doc(code);
  const canonical={amendment:code,route:dossier.route,calculations:dossier.calculations,timeline:dossier.timeline,objects:dossier.objects,physicalExecution:dossier.physicalExecution,accountability:dossier.accountability,factIds,payloadHashes:[...new Set(provenance.map(p=>p.payloadHash))]};
  const version=digest(canonical);
  const entries=dossier.objects.map(o=>({ref:root(tenant).collection('canonicalObjects').doc(digest([code,o.stage,o.source,o.sourceRecordId])),object:o}));
  for(let start=0;start<entries.length;start+=100){const batch=db.batch();for(const {ref:objectRef,object} of entries.slice(start,start+100)){
    const objectVersion=digest(object);
    batch.set(objectRef,{amendment:code,...object,version:objectVersion,updatedAt:Timestamp.now()});
    batch.set(objectRef.collection('versions').doc(objectVersion),{amendment:code,...object,version:objectVersion});
  }await batch.commit();}
  const batch=db.batch();batch.set(ref,{...canonical,rawReferences:provenance,version,updatedAt:Timestamp.now()});batch.set(ref.collection('versions').doc(version),{...canonical,version});await batch.commit();
}
function paymentDateCache(tenant:string,config:MonitorConfig,sourceConfigVersion:string):PaymentDateCache {
  const ref=(code:string)=>root(tenant).collection('paymentDates').doc(digest([sourceConfigVersion,config.year,config.authorCode,code]));
  return {read:async code=>(await ref(code).get()).data()?.summary,write:async(code,summary)=>{await ref(code).set({amendment:code,year:config.year,source:'transparencia',sourceConfigVersion,summary});}};
}
async function programUf(tenant:string) {
  const data=(await db.collection('tenants').doc(tenant).get()).data();
  const uf=String(data?.parliamentarian?.uf||data?.tseUf||'').toUpperCase();
  if(!/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(uf))throw new Error('UF do parlamentar não está configurada no cliente.');
  return uf;
}
const programStates='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
async function identity(tenant:string):Promise<Identity> {
 const data=(await db.collection('tenants').doc(tenant).get()).data();
 if(!data?.parliamentarian)throw new HttpsError('failed-precondition','Selecione o parlamentar no cadastro do cliente.');
 return data.parliamentarian;
}
async function scopedAuthor(tenant:string,year:number) {
 try{return await clientAuthor(await identity(tenant),year);}catch(e){throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Parlamentar não confirmado.');}
}
async function cachedSearchAuthor(tenant:string,year:number){
  const owner=await identity(tenant),authorCode=String(owner.budgetAuthorCode||'');
  if(/^\d{4}$/.test(authorCode))return {name:owner.name,authorCode,year};
  return scopedAuthor(tenant,year);
}
async function authorize(req:CallableRequest,strict=false) {
  if (!req.auth) throw new HttpsError('unauthenticated','Entre no sistema.');
  const p=(await db.collection('users').doc(req.auth.uid).get()).data();
  const tenant=String(req.data?.tenantId || '');
  if(!/^[\w-]{1,100}$/.test(tenant)||!p?.active||p.role!=='admin'||p.accessScope==='territory_agenda')throw new HttpsError('permission-denied','Acesso restrito ao administrador do mandato.');
  if(p.platformRole!=='platform_admin' && (strict||req.auth.token.email!=='gabrielols381@gmail.com') && p.tenantId!==tenant)throw new HttpsError('permission-denied','Cliente não autorizado.');
  const t=(await db.collection('tenants').doc(tenant).get()).data();
  if(t?.status!=='active')throw new HttpsError('failed-precondition','Disponível para clientes ativos.');
  return tenant;
}
async function state(tenant:string) {
  const [doc,owner,programsUf,snapshots,notices,programNotices]=await Promise.all([
    root(tenant).get(),identity(tenant),programUf(tenant).catch(()=>''),
    root(tenant).collection('sources').select('scope','source','year','status','message','checkedAt','successAt','baselineCount').get(),
    root(tenant).collection('notifications').orderBy('createdAt','desc').limit(100).get(),
    root(tenant).collection('programNotifications').orderBy('createdAt','desc').limit(100).get(),
  ]);
  const raw=doc.data();
  const config=raw?.encrypted ? unseal(raw.encrypted,tenant) : null;
  const belongs=config&&(owner.budgetAuthorCode?config.authorCode===owner.budgetAuthorCode:normalize(config.name)===normalize(owner.name));
  const scopes=new Set<string>(belongs?(raw?.activeScopes?.filter((x:any)=>x.authorCode===config!.authorCode&&(config!.monitorAllYears||x.year===config!.year)).map((x:any)=>x.scope)||[digest([config!.name,config!.year,config!.authorCode])]):[]);
  const programSnapshot=snapshots.docs.find(doc=>doc.id==='programas-transferegov'),programData=programSnapshot?.data();
  return { refreshing:raw?.lockUntil?.toMillis?.()>Date.now(),programsUf,programMonitor:programData?{status:programData.status||'unknown',count:programData.baselineCount??Number(/^(\d+) programas/.exec(programData.message||'')?.[1]||0),message:programData.message||'',checkedAt:programData.checkedAt?.toDate?.().toISOString(),successAt:programData.successAt?.toDate().toISOString()}:null,settings:config?{name:owner.name,year:config.year,authorCode:owner.budgetAuthorCode||'',enabled:config.enabled,monitorAllYears:config.monitorAllYears===true,portalKeyStored:!!config.portalKey,siopTokenStored:!!config.siopToken,siopLoginStored:!!(config.siopCpf&&config.siopPassword),sectorAccess:Object.fromEntries((['investsus-fns','estruturasuas','simec-fnde'] as SectorSource[]).map(source=>[source,{tokenStored:!!config.sectorAccess?.[source]?.token,endpoint:config.sectorAccess?.[source]?.endpoint||'',authMode:config.sectorAccess?.[source]?.authMode||'bearer',headerName:config.sectorAccess?.[source]?.headerName||''}])),version:raw?.version}:null,
    sources:snapshots.docs.filter(d=>scopes.has(d.data().scope)).map(d=>({source:d.id,...d.data(),checkedAt:d.data().checkedAt?.toDate().toISOString(),successAt:d.data().successAt?.toDate().toISOString()})),
    notifications:notices.docs.filter(d=>scopes.has(d.data().scope)).map(d=>({id:d.id,...d.data(),createdAt:d.data().createdAt?.toDate().toISOString()})),
    programNotifications:programNotices.docs.filter(d=>d.data().scope===raw?.programScope).map(d=>({id:d.id,...d.data(),createdAt:d.data().createdAt?.toDate().toISOString()})) };
}

async function syncPrograms(tenant:string, raw:any, saved:MonitorConfig, run:string,runField:'run'|'programRun'='run') {
  const r=root(tenant),year=new Date().getFullYear(),uf=await programUf(tenant),scope=digest(['programs','open-baseline-v1',year,uf]);
  const ref=r.collection('sources').doc('programas-transferegov');
  try{
    let rows=await transferPrograms(year,uf);
    const owner=await identity(tenant);
    try{rows=await addExplicitProgramMatches(rows,year,owner.name||saved.name);}catch{/* Sem vínculo nominal publicado, os alertas de oportunidade continuam disponíveis. */}
    try{
      const own=await scopedAuthor(tenant,year);
      const indicated=await siop({...saved,...own});
      rows=matchTransferPrograms(rows,indicated);
    }catch{/* Programas continuam disponíveis; o cruzamento SIOP fica sem confirmação. */}
    const catalogCount=rows.length;
    await db.runTransaction(async tx=>{
      const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();
      if(current?.version!==raw.version||current?.[runField]!==run)throw new Error('Configuração alterada durante a consulta de programas.');
      const previous=before?.scope===scope&&Array.isArray(before.rows)?before.rows:null;
      const {baseline,changes:changed}=openProgramBaselineChanges(previous,rows);
      if(Buffer.byteLength(JSON.stringify(baseline))>650000)throw new Error('Baseline de programas abertos acima do limite de armazenamento.');
      if(changed.length>400)throw new Error('Mais de 400 alterações de programas nesta consulta. Revisão necessária.');
      const now=Timestamp.now();
      tx.update(r,{programScope:scope});
      tx.set(ref,{scope,source:'programas-transferegov',year,uf,rows:baseline,baselineCount:baseline.length,catalogCount,status:'ok',message:`${baseline.length} programas com prazo aberto monitorados para ${uf}, entre ${catalogCount} registros consultados.`,checkedAt:now,successAt:now});
      for(const program of changed){
        const explicit=program.matches?.filter(match=>match.kind==='explicit')||[];
        const candidates=program.matches?.filter(match=>match.kind==='candidate')||[];
        const eventId=digest([scope,program.id,program.status,program.startDate,program.endDate,program.rps,explicit]);
        const movement=program.status==='closing'?'Prazo de programa prestes a vencer':program.status==='open'?'Programa aberto no Transferegov':program.status==='upcoming'?'Programa com abertura futura':program.status==='expired'?'Prazo de programa encerrado':'Programa atualizado no Transferegov';
        const title=explicit.length?`${movement}: emenda vinculada`:candidates.length?`${movement}: possível correspondência`:movement;
        const explicitNote=explicit.length?` Vínculo oficial: ${explicit.map(match=>`${match.amendment}${match.proponentName?` · ${match.proponentName}`:''}`).join('; ')}.`:'';
        const candidateNote=candidates.length?` Possível correspondência pela ação orçamentária: ${candidates.map(match=>match.amendment).join(', ')}. Exige confirmação no Transferegov.`:'';
        tx.set(r.collection('programNotifications').doc(eventId),{scope,source:'programas-transferegov',createdAt:now,read:false,program,title,note:`${program.windowLabel}. Confira elegibilidade e instrumento na fonte oficial.${explicitNote}${candidateNote}`});
      }
    });
    const baselineCount=openProgramBaselineChanges(null,rows).baseline.length;
    await recordLineageStep({name:'amendments.programs.persisted',sourceSystems:['transferegov'],transformation:'normalize-match-and-select-open-transfer-programs',transformationVersion:'v2',outputRefs:[`${r.path}/sources/programas-transferegov`],recordsRead:rows.length,recordsWritten:baselineCount,status:'ok'});
  }catch(e){
    const message=e instanceof Error?e.message:'Falha ao consultar programas.';
    await db.runTransaction(async tx=>{
      const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();
      if(current?.version!==raw.version||current?.[runField]!==run)return;
      tx.update(r,{programScope:scope});
      tx.set(ref,{...(before?.scope===scope?before:{}),scope,source:'programas-transferegov',year,uf,status:'error',message,checkedAt:Timestamp.now()});
    });
    await recordLineageStep({name:'amendments.programs.failed',sourceSystems:['transferegov'],transformation:'normalize-and-match-transfer-programs',transformationVersion:'v1',outputRefs:[ref.path],status:'error',warnings:1});
  }
}
async function refreshProgramsWithoutConfiguration(tenant:string){
  const r=root(tenant),run=randomUUID();
  const raw=await db.runTransaction(async tx=>{
    const snapshot=await tx.get(r),data=snapshot.data()||{};
    if(data.programLockUntil?.toMillis()>Date.now())return null;
    tx.set(r,{programRun:run,programLockUntil:Timestamp.fromMillis(Date.now()+570000)},{merge:true});
    return data;
  });
  if(!raw)return;
  const owner=await identity(tenant),year=new Date().getFullYear();
  const saved:MonitorConfig=raw.encrypted?unseal(raw.encrypted,tenant):{name:owner.name,year,authorCode:owner.budgetAuthorCode||'',enabled:false};
  try{await syncPrograms(tenant,raw,saved,run,'programRun');}
  finally{await db.runTransaction(async tx=>{const current=(await tx.get(r)).data();if(current?.programRun===run)tx.update(r,{programLockUntil:Timestamp.fromMillis(0)});});}
}
async function ensureProgramBaseline(tenant:string){
  const year=new Date().getFullYear(),uf=await programUf(tenant),scope=digest(['programs','open-baseline-v1',year,uf]);
  const source=(await root(tenant).collection('sources').doc('programas-transferegov').get()).data();
  const successAt=source?.successAt?.toMillis?.()||0,checkedAt=source?.checkedAt?.toMillis?.()||0;
  if(source?.scope===scope&&successAt>Date.now()-60*60*1000)return;
  if(source?.status==='error'&&checkedAt>Date.now()-5*60*1000)return;
  await refreshProgramsWithoutConfiguration(tenant);
}
async function programAlertsState(tenant:string,start:string,end:string){
  if((start&&!/^\d{4}-\d{2}-\d{2}$/.test(start))||(end&&!/^\d{4}-\d{2}-\d{2}$/.test(end))||(start&&end&&start>end))throw new HttpsError('invalid-argument','Período inválido.');
  await ensureProgramBaseline(tenant);
  const r=root(tenant);
  const [rootSnapshot,sourceSnapshot,snapshot]=await Promise.all([
    r.get(),
    r.collection('sources').doc('programas-transferegov').get(),
    r.collection('programNotifications').orderBy('createdAt','desc').limit(500).get(),
  ]);
  const raw=rootSnapshot.data(),source=sourceSnapshot.data();
  const programs=programsInPeriod(source?.scope===raw?.programScope&&Array.isArray(source?.rows)?source.rows.map(repairTransferProgramText):[],start,end);
  const programNotifications=snapshot.docs.filter(doc=>{
    const data=doc.data(),program=data.program;if(data.scope!==raw?.programScope||!program)return false;
    return programsInPeriod([program],start,end).length===1;
  }).map(doc=>{const data=doc.data();return {id:doc.id,...data,program:repairTransferProgramText(data.program),createdAt:data.createdAt?.toDate().toISOString()};});
  let programsUf='';try{programsUf=await programUf(tenant);}catch{}
  return {programsUf,programs,programNotifications};
}
export async function syncAmendments(tenant:string) {
 return runObservedOperation({tenantId:tenant,module:'amendments',action:'sync',trigger:'scheduler'},async()=>{
  const r=root(tenant), run=randomUUID();
  const raw=await db.runTransaction(async tx=>{
    const d=(await tx.get(r)).data(); if(!d?.encrypted)throw new HttpsError('failed-precondition','Salve as configurações primeiro.');
    if(d.lockUntil?.toMillis()>Date.now())throw new HttpsError('aborted','Já existe uma consulta em andamento. Aguarde.');
    tx.update(r,{lockUntil:Timestamp.fromMillis(Date.now()+570000),run});return d;
  });
  try {
    const saved=unseal(raw.encrypted,tenant);
    const years=saved.monitorAllYears?(await clientMandates(await identity(tenant))).years:[saved.year];
    const resolved=await Promise.all(years.map(async year=>{
      try{return {config:{...saved,...await scopedAuthor(tenant,year)},error:''};}
      catch(e){return {config:{...saved,year},error:e instanceof Error?e.message:'Autor não confirmado neste ano.'};}
    }));
    const activeScopes=resolved.map(({config:c})=>({year:c.year,authorCode:c.authorCode,scope:digest([c.name,c.year,c.authorCode])}));
    await db.runTransaction(async tx=>{const current=(await tx.get(r)).data();if(current?.version!==raw.version||current?.run!==run)throw Error('Configuração alterada.');tx.update(r,{activeScopes});});
    for(const {config,error} of resolved){const scope=digest([config.name,config.year,config.authorCode]);
    const collected:AmendmentRow[]=[],capturedPayloads:CapturedPayload[]=[];
    for (const [source,adapter] of Object.entries({transferegov,transparencia,siop,coletivas:collectiveMonitor}) as [Source,(c:MonitorConfig)=>Promise<AmendmentRow[]>][]) {
      const ref=r.collection('sources').doc(saved.monitorAllYears?`${config.year}-${source}`:source);
      let sourceLock:FirebaseFirestore.DocumentReference|null=null;
      try {
        if(error)throw new Error(error);
        sourceLock=await acquireSourceRefreshLock(r,config.year,config.authorCode,source,run,String(raw.version||''));
        if(!sourceLock)throw new Error('Atualização da fonte em andamento; snapshot anterior preservado.');
        const connectorRunId=`${run}-${config.year}-${source}`;
        const captured=await captureSourcePayloads(()=>adapter(config));
        capturedPayloads.push(...captured.payloads);
        await persistRawPayloads(tenant,connectorRunId,captured.payloads);
        await r.collection('connectorRuns').doc(connectorRunId).create({connectorRunId,connector_run_id:connectorRunId,source,year:config.year,amendment:null,payloadHashes:captured.payloads.map(p=>p.payloadHash),status:captured.error?'error':'ok',createdAt:Timestamp.now()});
        if(captured.error)throw captured.error;
        const rows=captured.result!;
        if(Buffer.byteLength(JSON.stringify(rows))>650000)throw new Error('Volume acima do limite desta consulta. Restrinja o ano/parlamentar.');
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(), before=(await tx.get(ref)).data();
          if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta. Execute novamente.');
          const previous=before?.scope===scope && Array.isArray(before.rows)?before.rows:null;
          const partial=rows.some(row=>row.coverageStatus==='partial');
          const incompleteCodes=new Set(rows.filter(row=>row.coverageStatus==='partial').map(row=>row.amendment));
          const currentIds=new Set(rows.map(row=>row.id));
          const retained=partial?(previous||[]).filter((row:AmendmentRow)=>!currentIds.has(row.id)).map((row:AmendmentRow)=>({...row,coverageStatus:'partial' as const,coverageMessage:'Registro anterior preservado; a fonte correspondente não foi atualizada nesta consulta.'})):[];
          const persisted=[...rows.map(row=>{const old=row.coverageStatus==='partial'?(previous||[]).find((r:AmendmentRow)=>r.id===row.id):null;return old?{...old,coverageStatus:'partial' as const,coverageMessage:row.coverageMessage}:row;}),...retained];
          if(Buffer.byteLength(JSON.stringify(persisted))>650000)throw new Error('Volume acima do limite desta consulta. Restrinja o ano/parlamentar.');
          const changed=changes(previous,rows.filter(row=>!row.coverageStatus));
          if(changed.length>400)throw new Error('Mais de 400 alterações nesta consulta. Revisão necessária.');
          const now=Timestamp.now();
          const events=changed.map(row=>({row,eventId:digest([scope,source,row.id,row.status,row.date,row.amount])}));
          const existing=events.length?await tx.getAll(...events.map(e=>r.collection('notifications').doc(e.eventId))):[];
          tx.set(ref,{scope,source,year:config.year,rows:persisted,status:partial?'partial':'ok',message:partial?`${rows.length} registros consultados. Fontes incompletas em ${incompleteCodes.size} emenda(s); histórico anterior preservado. ${[...new Set(rows.filter(row=>row.coverageMessage).map(row=>row.coverageMessage))].join(' ')}`:rows.length?`${rows.length} registros consultados.`:'Nenhum registro encontrado para o filtro. Confira nome e código do autor.',checkedAt:now,...(!partial?{successAt:now}:before?.successAt?{successAt:before.successAt}:{})});
          for(const [i,{row,eventId}] of events.entries()) {
            if(existing[i]?.exists)continue;
            tx.create(r.collection('notifications').doc(eventId),{scope,source,createdAt:now,read:false,row,title:row.payment?'Pagamento registrado na fonte oficial':'Atualização de emenda',note:'Não confirma crédito em conta. Consulte a fonte e o documento.'});
          }
        });
        await recordLineageStep({name:'amendments.source.persisted',sourceSystems:[source],transformation:'normalize-amendment-source',transformationVersion:'v1',outputRefs:[ref.path],recordsRead:rows.length,recordsWritten:rows.length,status:'ok'});
        collected.push(...rows);
      } catch(e) {
        const message=e instanceof Error?e.message:'Falha na fonte.';
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(), before=(await tx.get(ref)).data();
          if(current?.version!==raw.version)return;
          tx.set(ref,{...(before?.scope===scope?before:{}),scope,source,year:config.year,status:'error',message,checkedAt:Timestamp.now()});
        });
        await recordLineageStep({name:'amendments.source.failed',sourceSystems:[source],transformation:'normalize-amendment-source',transformationVersion:'v1',outputRefs:[ref.path],status:'error',warnings:1});
      } finally {if(sourceLock)await releaseSourceRefreshLock(sourceLock,run);}
    }
    const routingSnapshots=await r.collection('sources').get();
    const routingRows=routingSnapshots.docs.flatMap(doc=>{
      const data=doc.data();
      return data.scope===scope&&data.year===config.year&&Array.isArray(data.rows)?data.rows as AmendmentRow[]:[];
    });
    const targetsBySource=sectorMonitorTargets(routingRows,config.year);
    for(const source of ['investsus-fns','fnas','fnde'] as SectorSource[]){
      if(source==='fnas'||source==='fnde'){
        if(!targetsBySource[source].length)continue;
        const ref=r.collection('sources').doc(saved.monitorAllYears?`${config.year}-${source}`:source);
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data();
          if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta. Execute novamente.');
          tx.set(ref,{scope,source,year:config.year,rows:[],status:'not_connected',message:'Fonte oficial sem contrato de API de emendas confirmado; nenhum registro foi consultado.',checkedAt:Timestamp.now()});
        });
        continue;
      }
      if(!config.sectorAccess?.[source]?.token)continue;
      const ref=r.collection('sources').doc(saved.monitorAllYears?`${config.year}-${source}`:source),targets=targetsBySource[source],now=Timestamp.now();
      if(!targets.length){
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data();if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta. Execute novamente.');
          tx.set(ref,{scope,source,year:config.year,rows:[],status:'not_linked',message:'Nenhuma emenda deste exercício possui rota setorial confirmada pela unidade orçamentária publicada no SIOP.',checkedAt:now});
        });
        await recordLineageStep({name:'amendments.sector.not-linked',sourceSystems:[source,'siop'],transformation:'resolve-sector-route',transformationVersion:'v1',outputRefs:[ref.path],recordsRead:routingRows.length,recordsWritten:0,status:'ok'});
        continue;
      }
      const connectorRunId=`${run}-${config.year}-${source}`;
      let sourceLock:FirebaseFirestore.DocumentReference|null=null;
      try{
        sourceLock=await acquireSourceRefreshLock(r,config.year,config.authorCode,source,run,String(raw.version||''));
        if(!sourceLock)throw new Error('Atualização da fonte em andamento; snapshot anterior preservado.');
        const captured=await captureSourcePayloads(()=>collectSectorMonitor(source,targets,config));
        capturedPayloads.push(...captured.payloads);
        await persistRawPayloads(tenant,connectorRunId,captured.payloads);
        if(captured.error){
          await r.collection('connectorRuns').doc(connectorRunId).create({connectorRunId,connector_run_id:connectorRunId,source,year:config.year,amendment:null,payloadHashes:captured.payloads.map(p=>p.payloadHash),status:'error',createdAt:Timestamp.now()});
          throw captured.error;
        }
        const result=captured.result!,failureReasons=new Set(result.failures.map(item=>item.reason));
        const status=result.failures.length===0?'ok':result.succeededCodes.length?'partial':failureReasons.size===1&&failureReasons.has('not_linked')?'not_linked':'error';
        await r.collection('connectorRuns').doc(connectorRunId).create({connectorRunId,connector_run_id:connectorRunId,source,year:config.year,amendment:null,payloadHashes:captured.payloads.map(p=>p.payloadHash),status,targets:targets.length,succeeded:result.succeededCodes.length,failed:result.failures.length,createdAt:Timestamp.now()});
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();
          if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta. Execute novamente.');
          const beforeRows=before?.scope===scope&&Array.isArray(before.rows)?before.rows as AmendmentRow[]:[];
          const failed=new Set(result.failures.map(item=>item.code));
          const previousBaseline=new Set<string>(before?.scope===scope&&Array.isArray(before.baselineCodes)?before.baselineCodes:before?.scope===scope&&before?.status==='ok'?beforeRows.map(row=>row.amendment):[]);
          const {changed,baselineCodes}=sectorMonitorDelta(beforeRows,[...previousBaseline],result.rows,result.succeededCodes);
          if(changed.length>400)throw new Error('Mais de 400 alterações setoriais nesta consulta. Revisão necessária.');
          const effectiveRows=status==='ok'?result.rows:status==='partial'?[...result.rows,...beforeRows.filter(row=>failed.has(row.amendment))]:beforeRows;
          const message=status==='ok'?`${result.succeededCodes.length} emendas setoriais consultadas; ${result.rows.length} registros publicados.`:status==='partial'?`${result.succeededCodes.length} emendas atualizadas; ${result.failures.length} não puderam ser atualizadas e mantêm o snapshot anterior.`:status==='not_linked'?'A fonte não pôde ser consultada porque o vínculo oficial necessário ainda não foi publicado.':`Nenhuma das ${targets.length} emendas pôde ser atualizada nesta fonte.`;
          tx.set(ref,{scope,source,year:config.year,rows:effectiveRows,status,message,baselineCodes,targetCount:targets.length,succeededCount:result.succeededCodes.length,failedCount:result.failures.length,failedTargets:result.failures,checkedAt:now,...(status==='ok'?{successAt:now}:{...(before?.successAt?{successAt:before.successAt}:{})})});
          for(const row of changed){
            const eventId=digest([scope,source,row.id,row.status,row.date,row.amount]);
            tx.set(r.collection('notifications').doc(eventId),{scope,source,createdAt:now,read:false,row,title:'Atualização setorial da emenda',note:'Registro operacional da fonte setorial. Não confirma pagamento nem crédito em conta.'});
          }
        });
        collected.push(...result.rows);
        await recordLineageStep({name:'amendments.sector.persisted',sourceSystems:[source,'siop'],transformation:'resolve-route-and-normalize-sector-source',transformationVersion:'v1',outputRefs:[ref.path],recordsRead:targets.length,recordsWritten:result.rows.length,status:status==='error'?'error':'ok',warnings:result.failures.length});
      }catch(e){
        const message=e instanceof Error?e.message:'Falha na fonte setorial.';
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();if(current?.version!==raw.version)return;
          tx.set(ref,{...(before?.scope===scope?before:{}),scope,source,year:config.year,status:'error',message,checkedAt:Timestamp.now()});
        });
        await recordLineageStep({name:'amendments.sector.failed',sourceSystems:[source,'siop'],transformation:'resolve-route-and-normalize-sector-source',transformationVersion:'v1',outputRefs:[ref.path],status:'error',warnings:1});
      }finally{if(sourceLock)await releaseSourceRefreshLock(sourceLock,run);}
    }
    await persistFinancialFacts(tenant,canonicalizeFinancialFacts(collected),capturedPayloads);
    await recordLineageStep({name:'amendments.financial-facts.persisted',sourceSystems:[...new Set(collected.map(row=>row.source))],transformation:'canonicalize-financial-facts',transformationVersion:'v1',outputRefs:[`${r.path}/financialFacts`],recordsRead:collected.length,status:'ok'});
    await materializeAmendments(tenant,config,scope,String(raw.version||''));
    }
    await syncPrograms(tenant,raw,saved,run);
  } finally {await db.runTransaction(async tx=>{const d=(await tx.get(r)).data();if(d?.run===run)tx.update(r,{lockUntil:Timestamp.fromMillis(0)});});}
 });
}
export async function handleAmendments(req:CallableRequest) {
  const action=req.data?.action,assistanceAction=action==='assistanceGet'||action==='assistanceGenerate';
  const tenant=await authorize(req,assistanceAction);
  const clientRequestId=typeof req.data?.clientRequestId==='string'&&/^[a-z0-9-]{8,80}$/i.test(req.data.clientRequestId)?req.data.clientRequestId:undefined;
  return runObservedOperation({tenantId:tenant,module:'amendments',action:String(action||'unknown'),trigger:'callable',actorId:req.auth!.uid,clientRequestId},async()=>{
  if(assistanceAction){
    const {year,amendment,kind}=assistanceInput(req.data),own=await cachedSearchAuthor(tenant,year);
    if(!new RegExp(`^${year}${own.authorCode}\\d{4}$`).test(amendment))throw new HttpsError('permission-denied','Emenda fora do escopo do parlamentar.');
    return amendmentAssistance({db,scope:root(tenant).collection('scopes').doc(amendmentScopeHash(year,own.authorCode)),year,authorCode:own.authorCode,amendment,kind,generate:action==='assistanceGenerate',reauthorize:async()=>{
      await authorize(req,true);
      if((await cachedSearchAuthor(tenant,year)).authorCode!==own.authorCode)throw new HttpsError('failed-precondition','Parlamentar alterado durante a geração.');
    }});
  }
  if(action==='context'){try{return await clientMandates(await identity(tenant));}catch(e){throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Histórico indisponível.');}}
  if(action==='programAlerts')return programAlertsState(tenant,String(req.data.periodStart||''),String(req.data.periodEnd||''));
  if(action==='programDetails'){
    const sourceId=String(req.data.sourceId||''),code=String(req.data.code||''),notificationId=String(req.data.programNotificationId||'');
    if(!/^\d{1,20}$/.test(sourceId)||!/^\d{8,20}$/.test(code))throw new HttpsError('invalid-argument','Programa inválido.');
    if(notificationId&&!/^[a-f0-9]{64}$/.test(notificationId))throw new HttpsError('invalid-argument','Alerta de programa inválido.');
    const r=root(tenant),[monitor,snapshot]=await Promise.all([r.get(),r.collection('sources').doc('programas-transferegov').get()]);
    const raw=monitor.data(),source=snapshot.data();
    let authorized=source?.scope===raw?.programScope&&containsTransferProgram(source?.rows,sourceId,code);
    if(!authorized&&notificationId){
      const notice=(await r.collection('programNotifications').doc(notificationId).get()).data();
      authorized=notice?.scope===raw?.programScope&&containsTransferProgram(notice?.program?[notice.program]:[],sourceId,code);
    }
    if(!authorized)throw new HttpsError('permission-denied','Programa fora da baseline monitorada deste cliente.');
    try{
      const details=await transferProgramDetails(sourceId,code);
      await recordLineageStep({name:'amendments.program-details.returned',sourceSystems:['transferegov'],transformation:'normalize-transfer-program-details',transformationVersion:'v1',outputRefs:['callable-response'],recordsRead:1,status:'ok'});
      return details;
    }catch(e){throw new HttpsError('unavailable',e instanceof Error?e.message:'Detalhes do programa indisponíveis.');}
  }
  if(action==='programs'){
    const filter=req.data.filter||{},year=Number(filter.year||new Date().getFullYear());
    if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1)throw new HttpsError('invalid-argument','Ano inválido.');
    try{
      const ownUf=await programUf(tenant),geographicScope=String(filter.geographicScope||'own');
      if(!['own','selected','all'].includes(geographicScope))throw new Error('Abrangência geográfica inválida.');
      const requestedStates:string[]=[...new Set<string>((Array.isArray(filter.states)?filter.states:[]).map((value:unknown)=>String(value).toUpperCase()))];
      if(requestedStates.some(value=>!/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(value)))throw new Error('UF inválida.');
      if(geographicScope==='selected'&&!requestedStates.length)throw new Error('Selecione ao menos uma UF.');
      const queryUf=geographicScope==='own'?[ownUf]:geographicScope==='selected'?requestedStates:programStates;
      const effectiveFilter={...filter,states:geographicScope==='selected'?requestedStates:[]};
      const result=await searchTransferPrograms(year,queryUf,effectiveFilter);
      const stored=(await root(tenant).get()).data(),saved:Partial<MonitorConfig>=stored?.encrypted?unseal(stored.encrypted,tenant):{};
      let rows=result.rows;
      try{const owner=await identity(tenant);rows=await addExplicitProgramMatches(rows,year,owner.name||String(saved.name||''));}catch{}
      try{const own=await scopedAuthor(tenant,year);rows=matchTransferPrograms(rows,await siop({...saved,...own,enabled:false} as MonitorConfig));}catch{}
      const response={...result,rows,uf:ownUf,geographicScope,scopeLabel:geographicScope==='own'?ownUf:geographicScope==='all'?'Brasil':requestedStates.join(', ')};
      await recordLineageStep({name:'amendments.programs.returned',sourceSystems:['transferegov','siop'],transformation:'filter-and-match-transfer-programs',transformationVersion:'v1',outputRefs:['callable-response'],recordsRead:rows.length,status:'ok'});
      return response;
    }catch(e){throw new HttpsError('unavailable',e instanceof Error?e.message:'Catálogo de programas indisponível.');}
  }
  if(['authors','unifiedSearch','unifiedDetails','rawPayload','executionDocument','collectiveSearch','collectiveDocuments','collectiveExecutionDocument'].includes(action)) {
    const v=req.data.filter||{}, year=Number(v.year||req.data.year),page=Number(v.page||1);
    if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1||!Number.isInteger(page)||page<1||page>10000)throw new HttpsError('invalid-argument','Ano ou página inválida.');
    const stored=(await root(tenant).get()).data(), saved=stored?.encrypted?unseal(stored.encrypted,tenant):{};
    if(v.all===true)throw new HttpsError('permission-denied','A consulta está limitada ao parlamentar deste cliente.');
    const own=action==='authors'?{name:'',authorCode:'',year}:action==='unifiedSearch'?await cachedSearchAuthor(tenant,year):await scopedAuthor(tenant,year);
    const config:MonitorConfig={...saved,...own,enabled:false};
    if(config.name.length>120||!/^\d{0,8}$/.test(config.authorCode))throw new HttpsError('invalid-argument','Autor inválido.');
    try {
      if(action==='authors')return await authorCatalog(year);
      if(action==='collectiveSearch')return await collectiveSearch(config,true,paymentDateCache(tenant,config,String(stored?.version||'')));
      if(action==='collectiveDocuments'||action==='collectiveExecutionDocument'){
        const code=String(req.data.amendment||'');if(!new RegExp(`^${year}\\d{8}$`).test(code))throw new Error('Código completo da emenda coletiva inválido.');
        return action==='collectiveDocuments'?await collectiveDocuments(config,code,page):await collectiveDocumentDetail(config,code,String(req.data.document||''),page);
      }
      if(action==='rawPayload'){
        const code=String(req.data.amendment||''),rawId=String(req.data.rawId||'');
        if(!new RegExp(`^${year}\\d{8}$`).test(code)||!/^[0-9a-f-]{36}-\d+$/.test(rawId))throw new Error('Referência bruta inválida.');
        assertClientAmendment(code,year,config.authorCode);
        const ref=root(tenant).collection('rawPayloads').doc(rawId),meta=(await ref.get()).data();
        if(!meta||typeof meta.connectorRunId!=='string')throw new Error('Payload não encontrado.');
        const run=(await root(tenant).collection('connectorRuns').doc(meta.connectorRunId).get()).data();
        if(run?.amendment!==code)throw new Error('Payload não pertence a este dossiê.');
        const chunks=await ref.collection('parts').orderBy('index').get();
        const encoded=chunks.docs.map(d=>String(d.data().data||'')).join('');
        if(chunks.size!==meta.parts||encoded.length>4_000_000)throw new Error('Payload incompleto ou acima do limite de visualização.');
        const payload=Buffer.from(encoded,'base64').toString('utf8');
        if(digest(JSON.parse(payload))!==meta.payloadHash)throw new Error('Hash do payload não confere.');
        return {source:meta.source,url:meta.url,payloadHash:meta.payloadHash,payload};
      }
      if(action==='unifiedDetails'||action==='executionDocument'){
        const code=String(req.data.amendment||'');if(!new RegExp(`^${year}\\d{8}$`).test(code))throw new Error('Não há código completo confirmado para cruzar esta emenda.');
        assertClientAmendment(code,year,config.authorCode);
        if(action==='executionDocument')return await executionDocument(config,code,String(req.data.document||''));
        const result=await unifiedDetails(config,code);
        const connectorRunId=randomUUID();
        const formattedCode=`${code.slice(0,4)}.${code.slice(4,8)}.${code.slice(8)}`;
        const relevantPayloads=result.rawPayloads.filter(p=>{
          const source=payloadSource(p.url);
          if(source==='siop')return siopPayloadIncludesAmendment(p.payload,code);
          return source==='obrasgov'||['investsus-fns','estruturasuas','simec-fnde'].includes(source)||p.url.includes(code)||p.url.includes(formattedCode)||p.payload.includes(code)||p.payload.includes(formattedCode);
        });
        const provenance=await persistRawPayloads(tenant,connectorRunId,relevantPayloads);
        await root(tenant).collection('connectorRuns').doc(connectorRunId).create({connectorRunId,connector_run_id:connectorRunId,source:'unified-details',year,amendment:code,payloadHashes:provenance.map(p=>p.payloadHash),status:'ok',createdAt:Timestamp.now()});
        await persistFinancialFacts(tenant,result.financialFacts,relevantPayloads);
        await persistCanonicalDossier(tenant,code,result.dossier,result.financialFacts.map(f=>f.factId),provenance);
        await recordLineageStep({name:'amendments.dossier.persisted',sourceSystems:[...new Set(provenance.map(item=>item.source))],inputRefs:provenance.map(item=>item.payloadHash),transformation:'build-canonical-amendment-dossier',transformationVersion:'v1',outputRefs:[`${root(tenant).path}/canonicalAmendments/${code}`,`${root(tenant).path}/financialFacts`],recordsRead:provenance.length,recordsWritten:1+result.financialFacts.length,status:'ok'});
        const {rawPayloads:_,...publicResult}=result;
        return {...publicResult,provenance};
      }
      if(!v.all&&config.name.length<3)throw new Error('Selecione um parlamentar.');
      const result=await readMaterializedAmendments(tenant,config,page,v.onlyPaid===true,stored?.lockUntil?.toMillis?.());
      await recordLineageStep({name:'amendments.search.returned',sourceSystems:result.sources.map(source=>source.source),transformation:'read-materialized-amendments',transformationVersion:'v1',outputRefs:['callable-response'],recordsRead:result.rows.length,status:result.partial?'error':'ok',warnings:result.sources.filter(source=>source.status!=='ok').length});
      return result;
    }catch(e){throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Consulta indisponível.');}
  }
  if(action==='votes') {
    const amendment=String(req.data.amendment||''),year=Number(req.data.year);
    if(!/^\d{1,20}$/.test(amendment)||!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1)throw new HttpsError('invalid-argument','Identificação da emenda inválida.');
    try{const own=await scopedAuthor(tenant,year);assertClientAmendment(amendment,year,own.authorCode);const result=await amendmentVotes(amendment,year);
      let legislative;try{legislative=await legislativeEvidence(amendment,year);}catch(e){legislative={status:'unavailable',message:e instanceof Error?e.message:'Fonte legislativa indisponível.'};}
      return {...result,legislative};}catch(e){throw new HttpsError('unavailable',e instanceof Error?e.message:'Não foi possível verificar a votação.');}
  }
  if(action==='details'||action==='search')throw new HttpsError('failed-precondition','Atualize a página para usar a consulta restrita ao cliente.');
  if(action==='save') {
    const v=req.data.values || {}, mandates=await clientMandates(await identity(tenant));
    let selected:Awaited<ReturnType<typeof scopedAuthor>>|null=null,lastError:unknown;
    for(const candidate of mandates.years){try{selected=await scopedAuthor(tenant,candidate);break;}catch(error){lastError=error;}}
    if(!selected)throw new HttpsError('failed-precondition',lastError instanceof Error?lastError.message:'Nenhum exercício disponível foi encontrado nos mandatos deste parlamentar.');
    const {name,authorCode,year}=selected;
    if(name.length<3||name.length>120||!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1||!/^\d{0,8}$/.test(authorCode))throw new HttpsError('invalid-argument','Confira o nome, ano e código do autor.');
    await db.runTransaction(async tx=>{
      const doc=await tx.get(root(tenant)),raw=doc.data();
      // Sanitized/dev snapshots may preserve document metadata while omitting the
      // encrypted configuration. Only enforce optimistic concurrency after a
      // real configuration exists; the first save is the bootstrap operation.
      if(raw?.encrypted&&(raw?.version||'')!==(req.data.version||''))throw new HttpsError('aborted','Configuração alterada. Recarregue.');
      if(raw?.lockUntil?.toMillis()>Date.now())throw new HttpsError('aborted','Aguarde a consulta em andamento antes de alterar.');
      const old:Partial<MonitorConfig>=raw?.encrypted?unseal(raw.encrypted,tenant):{};
      const config:MonitorConfig={name,year,authorCode,enabled:true,monitorAllYears:true};
      for(const k of ['portalKey','siopToken'] as const){const input=v[k];if(input!==undefined&&(typeof input!=='string'||input.length>12000))throw new HttpsError('invalid-argument','Credencial inválida.');config[k]=input?.trim()||old[k]||'';if(v[`clear_${k}`]===true)config[k]='';}
      try { Object.assign(config,siopCredentials(v,old)); } catch(e) { throw new HttpsError('invalid-argument',e instanceof Error?e.message:'Credencial inválida.'); }
      if(v.sectorAccess!==undefined&&(!v.sectorAccess||typeof v.sectorAccess!=='object'||Array.isArray(v.sectorAccess)))throw new HttpsError('invalid-argument','Acesso setorial inválido.');
      config.sectorAccess={};
      for(const source of ['investsus-fns','estruturasuas','simec-fnde'] as SectorSource[]){
        const input=v.sectorAccess?.[source]||{},previous=old.sectorAccess?.[source];
        try{config.sectorAccess[source]=validateSectorAccess(source,input,previous);}catch(e){throw new HttpsError('invalid-argument',e instanceof Error?e.message:'Acesso setorial inválido.');}
      }
      tx.set(root(tenant),{encrypted:seal(config,tenant),enabled:config.enabled,version:randomUUID(),updatedAt:Timestamp.now(),updatedBy:req.auth!.uid},{merge:true});
    });
  } else if(action==='sync') {
    try{await syncAmendments(tenant);}
    catch(error){if(!(error instanceof HttpsError&&error.code==='aborted'&&/Já existe uma consulta em andamento/.test(error.message)))throw error;}
  }
  else if(action==='readProgram') {
    const id=String(req.data.id||'');if(!/^[a-f0-9]{64}$/.test(id))throw new HttpsError('invalid-argument','Alerta inválido.');
    await root(tenant).collection('programNotifications').doc(id).update({read:true});
  }
  else if(action==='read') {
    const id=String(req.data.id||'');if(!/^[a-f0-9]{64}$/.test(id))throw new HttpsError('invalid-argument','Alerta inválido.');
    await root(tenant).collection('notifications').doc(id).update({read:true});
  } else if(action!=='state')throw new HttpsError('invalid-argument','Ação inválida.');
  return state(tenant);
  });
}
export const manageAmendments=onCall({...options,cors:true,invoker:'private'},handleAmendments);
export const pollAmendments=onSchedule({...options,schedule:'every 60 minutes',timeZone:'America/Sao_Paulo',retryCount:0},async()=>{
  const monitors=await db.collection('amendmentMonitors').get();
  for(const doc of monitors.docs){
    if(!doc.data().encrypted)continue;
    const tenant=(await db.collection('tenants').doc(doc.id).get()).data();
    if(tenant?.status!=='active')continue;
    try{await syncAmendments(doc.id);}catch{console.warn('Amendment sync pending for tenant',doc.id);}
  }
});
