import {projectAmendmentCoverage,coverageFilter,selectCoverage,coveragePdfBody,safeCoverageMessage,type CoverageSource} from "./amendment-coverage";
import {readSavedCoverage} from "./amendment-coverage-store";
import {renderMandatoBriefPdf} from "./mandato-brief-pdf";
import {dashboardObservation,mergeDashboardObservations,enrichDashboard} from "./amendment-dashboard-indicators";
import {compactDashboard,dashboardProjection} from "./amendment-dashboard";
import {stageSavedRevision,savedAuthorCode,readScope,searchFilters,searchSaved,readSavedDetail,readSavedDashboard,readPreviousSiopDashboard,readPreviousSiopReferences} from './amendment-saved-read';
import {authorizeMandatoLegacyBoundary,mandatoAuthorizationError} from './mandato-authorization';
import {handleCollectiveSnapshot} from './amendment-collective-snapshot';
import {recordMandatoSourceObservation} from './mandato-integration-health';
import {reconstructPortalDocuments,documentReconstructionStatus} from './amendment-document-reconstruction';
import {handleAmendmentDiagnostics,semanticDiagnosticContent} from './amendment-diagnostics';
import {collectDiscretionaryProposals} from './amendments-discricionarias';
import {operationalParcerias,PARCERIAS_OPERATIONAL_VERSION} from './amendments-parcerias';
import {projectAmendmentFinancials} from './amendment-financial-projection';
import {projectMandatoBudgetSummary} from './mandato-budget-summary';
import {publicImpediments,PUBLIC_IMPEDIMENT_VERSION} from './amendments-public-impediments';
import {markAllNotificationsRead,notificationPage,unreadNotificationCounts,type NotificationScope} from './amendment-notifications';
import {individualReadFlags,markIndividualRead} from './alert-read-state';
import {collectPublicPortal,PUBLIC_PORTAL_VERSION} from './amendments-public-portal';
import {publicPlanHistory,PUBLIC_TRANSFER_VERSION} from './amendments-public-transfers';
import {PUBLIC_SOURCE_POLICY_VERSION,sourceFailureRetry,sourceRefreshDeferred,publicRow,hasSiopAccess,publicSourcesComplete,sourceIsPartial,publicMonitorDelta,publicEventId} from './amendment-public-policy';
import {transferPages,json as publicJson} from './amendments-core';
import { amendmentConfigurationAad, configurationEncryptionKey, assertCredentialFirestoreProject, openProtectedConfiguration, sealProtectedConfiguration } from './integration-credentials';
import {amendmentProgramPage,validateAmendmentProgramKey,type AmendmentProgramIdentity} from './amendment-program';
import {PaymentDateCache} from './amendment-payments';
import {executionDocument} from './amendment-documents';
import { collectiveSearch, collectiveMonitor, collectiveMonitorSnapshot, collectiveDocuments, collectiveDocumentDetail } from './amendments-collective';
import { authorCatalog, unifiedDetails, mergeAmendments, Unified } from './amendments-unified';
import {paidAmendments,paymentDates} from './amendment-payments';
import {amendmentIdentityFingerprint,amendmentScopeHash,cacheFreshness,quotaSnapshotCompatible,verifiedAmendmentAuthorScope,AMENDMENT_CACHE_SCHEMA_VERSION,AMENDMENT_SOURCE_TTL_MS} from './amendment-cache';
import {beneficiaryFinancialSummary,companyProfileForTenant,matchingBeneficiaryAmendments,normalizeCnpj,cachedBeneficiaryFinancial,cachedBeneficiaryScopeRows} from './amendment-company-profile';
import { clientMandates, clientAuthor, assertClientAmendment, materializedMandateContext, materializedMandateAuthor, Identity } from './amendment-scope';
import { legislativeEvidence } from './amendment-legislative';
import { amendmentVotes } from './amendment-votes';
import {housePosition,unavailableHousePosition} from './amendments-house-position';
import {changeTrackedNote,addTrackedNote,inspectTrackedOperation,moveTrackedAmendment,readDossierTracking,setTrackedAmendment,trackedAmendmentCode,trackedAmendments,trackedExpectedRevision,trackedFields,trackedHistory,trackedNotes,trackedNoteText,trackedOperationId,trackedPage,trackedStage,trackedSummary,updateTrackedAmendment} from './amendment-tracking';
import { createHash, randomUUID } from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { siopCredentials, siop, SiopSemanticError, transferegov, transparencia, MonitorConfig, AmendmentRow, Source, normalize, captureSourcePayloads, CapturedPayload, sourcePayloadHashMatches, siopPayloadIncludesAmendment, validAmendmentRawId } from './amendments-core';
import { addExplicitProgramMatches, containsTransferProgram, failedProgramSnapshot, matchTransferPrograms, openProgramBaselineChanges, previousProgramBaseline, programsInPeriod, repairTransferProgramText, repairSourceText, searchTransferPrograms, transferProgramDetails, transferPrograms } from './transfer-programs';
import { readSiopUserCredentials } from './siop-user-credentials';
import {amendmentAlertReason,isAmendmentChangeAlert} from './amendment-alert-change';
import { canonicalizeFinancialFacts, CanonicalFinancialFact } from './amendment-financial-facts';
import {classifySectorMonitorFailure,collectSectorMonitor,sectorForAmendment,sectorMonitorDelta,sectorMonitorTargets,validateSectorAccess} from './amendments-sector';
import {FNS_CONNECTOR_VERSION,mergeFnsSnapshot,shouldSkipFreshFnsSnapshot,withFnsCollection,type FnsResponseCheckpoint} from './amendments-fns';
import {collectFnas,FNAS_CONNECTOR_VERSION,mergeFnasRows,selectFnasSnapshot} from './amendments-fnas';
import {SectorSource} from './amendments-core';
import {currentOperation,recordCacheObservation,recordIntegrationDeferral,recordIntegrationFailure,recordLineageStep, runObservedOperation} from './observability';
import {isDisplayedAmendmentSource} from './amendment-card/source-visibility';
if (!getApps().length) initializeApp();
const db=getFirestore(), master=defineSecret('BB_BANK_CONFIG_KEY');
const options={region:'southamerica-east1', serviceAccount:'firebase-adminsdk-fbsvc@campanha-ulissis-lima-hml.iam.gserviceaccount.com', secrets:[master], timeoutSeconds:540, memory:'512MiB' as const};
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function seal(value: MonitorConfig, tenant:string) {
  return sealProtectedConfiguration(value,configurationEncryptionKey(master),amendmentConfigurationAad(tenant));
}
function unseal(value:any, tenant:string): MonitorConfig {
  const parsed=openProtectedConfiguration<MonitorConfig>(value,configurationEncryptionKey(master),amendmentConfigurationAad(tenant));
  return {...parsed,enabled:true,monitorAllYears:true};
}

function root(tenant:string){assertCredentialFirestoreProject(db);return db.collection('amendmentMonitors').doc(tenant);}
async function confirmedIndividualQuota(tenant:string,year:number,authorCode:string){
  const parent=root(tenant);
  let scope=parent.collection('scopes').doc(amendmentScopeHash(year,authorCode));
  let metadata=(await scope.get()).data();
  if(!metadata){
    const legacy=parent.collection('scopes').doc(amendmentScopeHash(year,authorCode,1));
    const previous=(await legacy.get()).data();
    if(previous?.schemaVersion===1){scope=legacy;metadata=previous;}
  }
  if(!metadata||!quotaSnapshotCompatible({year:metadata.year,authorCode:metadata.authorCode,schemaVersion:metadata.schemaVersion,generatedAt:metadata.generatedAt?.toMillis?.()},year,authorCode))
    throw new Error('A cota individual exige retrato compatível com autoria e exercício.');
  const [documents,sources]=await Promise.all([scope.collection('amendments').get(),scope.collection('sources').get()]);
  const coverage=sources.docs.map(doc=>({source:doc.id,status:String(doc.data().status||'unavailable')}));
  const siopSuccessAt=sources.docs.find(doc=>doc.id==='siop')?.data().successAt?.toDate?.().toISOString();
  let quotaCents=0,covered=0,total=0;
  const seen=new Set<string>();
  for(const document of documents.docs){
    if(document.data().active===false)continue;
    const row=document.data().row as Unified;
    if(!row||!new RegExp(`^${year}${authorCode}\\d{4}$`).test(row.amendment)||seen.has(row.amendment))
      throw new Error('Emendas fora da autoria ou duplicadas na base da cota.');
    seen.add(row.amendment);
    const rp=row.essential?.rp;
    if(!rp)throw new Error('Tipo de emenda indisponível na base da cota.');
    if(rp!=='RP6')continue;
    total++;
    const metric=projectAmendmentFinancials(row.amendment,row.rows,coverage).metrics.budget;
    if(metric.coverage==='confirmed'&&typeof metric.amount==='number'&&Number.isFinite(metric.amount)){
      const value=Math.round(metric.amount*100);
      if(!Number.isSafeInteger(value)||!Number.isSafeInteger(quotaCents+value))throw new Error('Cota acima da precisão segura.');
      quotaCents+=value;covered++;
    }
  }
  if(!total||covered!==total||quotaCents<=0)throw new Error(`A cota individual tem cobertura parcial (${covered}/${total} emendas confirmadas).`);
  return {amount:quotaCents/100,generatedAt:siopSuccessAt||metadata.generatedAt.toDate().toISOString()};
}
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
const materializedSources=new Set(['camara-loa','transferegov','transparencia','siop','parcerias','discricionarias','impedimentos-publicos','coletivas','investsus-fns','fnas']);
export async function materializeAmendments(tenant:string,config:MonitorConfig,sourceScope:string,sourceConfigVersion:string,successfulRunId?:string){
  const startedAt=Date.now();
  if(!config.authorCode)return;
  const parent=root(tenant),scope=parent.collection('scopes').doc(amendmentScopeHash(config.year,config.authorCode));
  const snapshots=await parent.collection('sources').get();
  const current=snapshots.docs.map(doc=>doc.data()).filter(data=>data.scope===sourceScope&&data.year===config.year&&materializedSources.has(data.source));
  const priorScope=(await scope.get()).data();
  const priorGeneratedAt=priorScope?.generatedAt?.toMillis?.()??0;
  const restoredSiop=priorScope?.sourceStatuses?.siop!=='ok'&&current.some(source=>source.source==='siop'&&source.status==='ok'&&
    Array.isArray(source.rows)&&source.rows.length>0&&source.successAt?.toMillis?.()>0&&
    source.mandatoHealth?.lastGoodSnapshot?.successAt?.toMillis?.()===source.successAt.toMillis());
  // An attempted refresh must not replace a usable portrait with a new revision
  // assembled solely from old successes and failed or skipped source attempts.
  // Success may belong to a previous run whose materialization did not finish.
  // Its original observation can still be published if it is newer than the portrait.
  if(priorGeneratedAt && successfulRunId && !restoredSiop && !current.some(source=>['ok','empty','partial'].includes(source.status)&&
    (source.status!=='partial'||source.rows?.length)&&source.successAt?.toMillis?.()>priorGeneratedAt)){
    const sourceStatuses=Object.fromEntries(current.map(source=>[String(source.source),String(source.status||'unavailable')]));
    await scope.set({lastAttemptAt:Timestamp.now(),sourceStatuses,consultationSources:current.map(source=>({source:String(source.source),status:String(source.status||'unavailable'),message:String(source.message||''),checkedAt:source.checkedAt?.toDate?.().toISOString()||null,successAt:source.successAt?.toDate?.().toISOString()||null,sourcePublishedAt:source.sourcePublishedAt?.toDate?.().toISOString?.()||source.sourcePublishedAt||null}))},{merge:true});
    return;
  }
  // A failed collection is an attempt, never a new observation of the portfolio.
  if (!current.some(source => ['ok','empty','partial'].includes(source.status) && (source.status !== 'partial' || source.rows?.length))) {
    return;
  }
  const sourceStatuses:Record<string,string>={};
  const freshnessBySource:Record<string,string>={};
  const coverageBySource=new Map<string,Omit<CoverageSource,"source"|"status">&{connectorRunId:string|null;operationId:string|null;retryAfterAt:string|null}>();
  const allRows:AmendmentRow[]=[];
  for(const data of current){
    const source=String(data.source);sourceStatuses[source]=String(data.status||'unavailable');
    freshnessBySource[source]=data.successAt?.toDate?.().toISOString()||'';
    coverageBySource.set(source,{message:String(data.message||''),checkedAt:data.checkedAt?.toDate?.().toISOString()||null,successAt:data.successAt?.toDate?.().toISOString()||null,sourcePublishedAt:data.sourcePublishedAt?.toDate?.().toISOString?.()||data.sourcePublishedAt||null,connectorRunId:data.connectorRunId||null,operationId:data.operationId||null,retryAfterAt:data.retryAfterAt?.toDate?.().toISOString()||null,failedTargets:Array.isArray(data.failedTargets)?data.failedTargets:[],deferredTargets:Array.isArray(data.deferredTargets)?data.deferredTargets:[],coverageSources:Array.isArray(data.coverageSources)?data.coverageSources:[]});
    const rows=Array.isArray(data.rows)?data.rows as AmendmentRow[]:[];
    allRows.push(...rows.map(row=>({...row,beneficiary:row.beneficiary||'',detail:row.detail||'',date:row.date||'',status:row.status||''})));
    await scope.collection('sources').doc(source).set({normalizedRows:rows,checkedAt:data.checkedAt||null,successAt:data.successAt||null,status:sourceStatuses[source],contentHash:digest(semanticDiagnosticContent(rows)),sourcePublishedAt:data.sourcePublishedAt||null,coverage:{message:data.message||'',targetCount:data.targetCount??null,succeededCount:data.succeededCount??null,failedCount:data.failedCount??null,deferredCount:data.deferredCount??null,failedTargets:Array.isArray(data.failedTargets)?data.failedTargets:[],deferredTargets:Array.isArray(data.deferredTargets)?data.deferredTargets:[],connectorRunId:data.connectorRunId||null,operationId:data.operationId||null,retryAfterAt:data.retryAfterAt||null,coverageSources:Array.isArray(data.coverageSources)?data.coverageSources:[]}});
  }
  for(const source of ['transferegov','transparencia','parcerias'])if(!sourceStatuses[source])sourceStatuses[source]='never_checked';
  const pattern=new RegExp(`^${config.year}${config.authorCode}\\d{4}$`);
  const projectionCoverage=Object.entries(sourceStatuses).map(([source,status])=>({source,status,...(coverageBySource.get(source)||{message:'Fonte ainda não consultada para este exercício.',checkedAt:null,successAt:null,sourcePublishedAt:null,connectorRunId:null,operationId:null,retryAfterAt:null,failedTargets:[],deferredTargets:[]})}));
  const merged=mergeAmendments(allRows.filter(row=>pattern.test(row.amendment)),config.year,config.authorCode,projectionCoverage);
  const now=Timestamp.now(),existing=await scope.collection('amendments').get();
  const previous=new Map(existing.docs.map(doc=>[doc.id,doc.data()]));
  const changed=new Set<string>();let traceWrites=0;
  for(const row of merged){
    const dates=paymentDates(row.rows.filter(item=>item.source==='transparencia'&&item.documentCode).map(item=>({codigoDocumento:item.documentCode!,fase:item.status,data:item.date,especieTipo:item.detail.match(/espécie (.*?)\. Registro oficial/)?.[1]})));
    Object.assign(row,dates);
    const hash=digest(semanticDiagnosticContent(row)),old=previous.get(row.amendment),ref=scope.collection('amendments').doc(row.amendment);
    changed.add(row.amendment);
    if(old?.contentHash===hash&&old?.active!==false){if(digest((old.row?.rows||[]).map((item:AmendmentRow)=>item.diagnosticProvenance||null))!==digest(row.rows.map(item=>item.diagnosticProvenance||null))){await ref.update({row});traceWrites++;}continue;}
    const document={amendment:row.amendment,rp:row.essential.rp,beneficiaries:row.essential.beneficiaries,committed:row.committed,settled:row.settled,paid:row.paid,lastPaymentDate:row.lastPaymentDate,paymentStatus:row.paymentStatus,contentHash:hash,freshnessBySource,partial:Object.values(sourceStatuses).some(sourceIsPartial),updatedAt:now,active:true,row};
    await ref.set(document);
    await ref.collection('versions').doc(hash).set({...document,updatedAt:now});
  }
  const primaryComplete=publicSourcesComplete(sourceStatuses)&&sourceStatuses['camara-loa']!=='partial';
  if(primaryComplete)for(const doc of existing.docs)if(!changed.has(doc.id)&&doc.data().active!==false)await doc.ref.update({active:false,updatedAt:now});
  const priorRows = primaryComplete ? [] : existing.docs.filter(d=>!changed.has(d.id)&&d.data().active!==false).map(d=>d.data().row as Unified);
  const monitor=(await parent.get()).data();
  const catalog=snapshots.docs.find(d=>d.id==='programas-transferegov')?.data();
  const programs=typeof monitor?.programScope==='string'&&catalog?.scope===monitor.programScope&&Array.isArray(catalog.rows)?catalog.rows.map(repairTransferProgramText):[];
  const portalMetadata=(await scope.collection('sources').doc('transparencia').get()).data();
  const reconstructed=await reconstructPortalDocuments(parent,config,portalMetadata);
  const dashboardRows=dashboardProjection([...merged,...priorRows],projectionCoverage,reconstructed,coverageBySource.get('investsus-fns') as Parameters<typeof dashboardProjection>[3]);
  const dashboard=compactDashboard(projectMandatoBudgetSummary(config,dashboardRows,!Object.values(sourceStatuses).some(sourceIsPartial)));
  const coverage=projectAmendmentCoverage({year:config.year,authorCode:config.authorCode,generatedAt:now.toDate(),records:allRows,rows:dashboardRows,sources:projectionCoverage});
  const revision=await stageSavedRevision(scope,[...merged,...priorRows],programs,projectionCoverage,now.toDate(),dashboard,coverage);
  await db.runTransaction(async tx=>{
    const current=await tx.get(scope);
    if((current.data()?.consultationStartedAt??0)>startedAt)return;
    const lastSiopRevision=sourceStatuses.siop==='ok'&&dashboard.metrics.some(metric=>metric.key==='budget'&&metric.contributions.some(item=>item.coverage==='confirmed'&&item.amount!==null))?revision:current.data()?.lastSiopRevision||null;
    tx.set(scope,{year:config.year,authorCode:config.authorCode,schemaVersion:AMENDMENT_CACHE_SCHEMA_VERSION,generatedAt:now,lastAttemptAt:now,lastSuccessAt:primaryComplete?now:current.data()?.lastSuccessAt||null,nextScheduledRefreshAt:Timestamp.fromMillis(now.toMillis()+AMENDMENT_SOURCE_TTL_MS),cacheStatus:primaryComplete?'fresh':'partial',sourceStatuses,sourceConfigVersion,sourcePolicyVersion:PUBLIC_SOURCE_POLICY_VERSION,contentHash:digest(merged.map(row=>[row.amendment,digest(semanticDiagnosticContent(row))])),consultationStartedAt:startedAt,consultationRevision:revision,lastSiopRevision,consultationSources:projectionCoverage,dashboardObservations:mergeDashboardObservations(current.data()?.dashboardObservations,dashboardObservation(dashboard,now.toMillis(),revision),config.year)});
  });
  recordCacheObservation({cacheHit:false,cacheAgeMs:null,staleServed:false,refreshReason:'monitor',refreshKey:scope.id,sourceStatus:primaryComplete?'fresh':'partial',recordsRead:allRows.length,recordsWritten:traceWrites+merged.filter(row=>previous.get(row.amendment)?.contentHash!==digest(semanticDiagnosticContent(row))).length,durationMs:Date.now()-startedAt});
}
export async function readMaterializedAmendments(tenant:string,config:MonitorConfig,page:number,onlyPaid:boolean,refreshLockUntil?:number,programKey='all',programScope?:string){
  const startedAt=Date.now();
  if(!config.authorCode)throw new Error('Código oficial do autor ainda não confirmado para esta busca.');
  let scope=root(tenant).collection('scopes').doc(amendmentScopeHash(config.year,config.authorCode));
  let metadata=(await scope.get()).data();
  let legacy=false;
  if(!metadata){
    const prior=root(tenant).collection('scopes').doc(amendmentScopeHash(config.year,config.authorCode,1));
    const previous=(await prior.get()).data();
    if(previous?.schemaVersion===1){scope=prior;metadata=previous;legacy=true;}
  }
  if(metadata&&(metadata.year!==config.year||metadata.authorCode!==config.authorCode))throw new Error('Escopo do cache não corresponde ao parlamentar e exercício solicitados.');
  const stamp=(value:any)=>value?.toMillis?.()??null;
  const freshness=cacheFreshness(metadata?{schemaVersion:metadata.schemaVersion,generatedAt:stamp(metadata.generatedAt),lastAttemptAt:stamp(metadata.lastAttemptAt),lastSuccessAt:stamp(metadata.lastSuccessAt),sourceStatuses:metadata.sourceStatuses,refreshLockUntil,contentHash:metadata.contentHash}:null);
  if(legacy)Object.assign(freshness,{cacheStatus:'partial',partial:true,stale:true});
  if(!metadata){recordCacheObservation({cacheHit:false,cacheAgeMs:null,staleServed:false,refreshReason:'miss',refreshKey:scope.id,sourceStatus:'miss',recordsRead:0,recordsWritten:0,durationMs:Date.now()-startedAt});return {executiveSummary:projectMandatoBudgetSummary(config,[],false),rows:[] as Unified[],page:1,programFilterVersion:1,programKey,programOptions:[] as AmendmentProgramIdentity[],programCatalogAvailable:false,total:0,hasMore:false,sources:[],conflictCount:0,conflicts:[],...freshness,partial:true,message:'Nenhuma coleta materializada para este exercício. Use Atualizar para iniciar a consulta.'};}
  const [documents,programSource,sourceMetadata]=await Promise.all([
    scope.collection('amendments').get(),
    root(tenant).collection('sources').doc('programas-transferegov').get().then(snapshot=>snapshot.data()).catch(()=>undefined),
    scope.collection('sources').get(),
  ]);
  const sourceInfo=new Map(sourceMetadata.docs.map(doc=>[doc.id,doc.data()]));
  const projectionCoverage=sourceMetadata.docs.filter(doc=>isDisplayedAmendmentSource(doc.id)).map(doc=>({source:doc.id,status:String(doc.data().status||'unavailable'),message:doc.data().coverage?.message||'',successAt:doc.data().successAt?.toDate?.().toISOString()||null,checkedAt:doc.data().checkedAt?.toDate?.().toISOString()||null,sourcePublishedAt:doc.data().sourcePublishedAt?.toDate?.().toISOString?.()||doc.data().sourcePublishedAt||null}));
  const reconstructed=await reconstructPortalDocuments(root(tenant),config,sourceInfo.get('transparencia'));
  const rows=dashboardProjection(documents.docs.filter(doc=>doc.data().active!==false).map(doc=>doc.data().row as Unified),projectionCoverage,reconstructed,sourceInfo.get('investsus-fns'));
  freshness.contentHash=digest([metadata.contentHash,semanticDiagnosticContent(rows)]);
  const programCatalogAvailable=typeof programScope==='string'&&programSource?.scope===programScope&&Array.isArray(programSource.rows);
  if(programKey.startsWith('transferegov')&&!programCatalogAvailable)throw new Error('Os vínculos dos programas de transferência estão indisponíveis. Tente novamente ou selecione Todos os programas.');
  const programs=programCatalogAvailable?programSource!.rows.map(repairTransferProgramText):[];
  const ordered=paidAmendments(rows,row=>row.paymentStatus==='Pagamento registrado',false);
  const {matchedRows,...selected}=amendmentProgramPage(ordered,programs,{programKey,page,onlyPaid});
  const conflicts=matchedRows.flatMap(row=>row.conflicts||[]);
  recordCacheObservation({cacheHit:true,cacheAgeMs:freshness.cacheAgeMs,staleServed:freshness.stale,refreshReason:freshness.cacheStatus,refreshKey:scope.id,sourceStatus:freshness.cacheStatus,recordsRead:documents.size,recordsWritten:0,durationMs:Date.now()-startedAt});
  const executiveSummary=projectMandatoBudgetSummary(config,matchedRows,!freshness.partial);
  return {...selected,revision:metadata.consultationRevision||'legacy-'+stamp(metadata.generatedAt),executiveSummary,stateFinancialVersion:1,municipalFinancialVersion:1,documentEvidence:documentReconstructionStatus(reconstructed),programFilterVersion:1,programKey,programCatalogAvailable,sources:Object.entries(metadata.sourceStatuses||{}).filter(([source])=>isDisplayedAmendmentSource(source)).map(([source,status])=>{
    const snapshot=sourceInfo.get(source),coverage=snapshot?.coverage||{};
    return {source,status,checkedAt:snapshot?.checkedAt?.toDate?.().toISOString()||null,successAt:snapshot?.successAt?.toDate?.().toISOString()||null,sourcePublishedAt:snapshot?.sourcePublishedAt||null,message:coverage.message||snapshot?.message||(status==='not_configured'?'Complemento não ativado; a consulta pública permanece disponível.':status==='not_connected'?'Fonte sem contrato de API de emendas confirmado.':status==='ok'?'Última coleta concluída.':source==='investsus-fns'&&status==='partial'?'Coleta pública com cobertura parcial; propostas anteriores podem estar preservadas.':'Último snapshot preservado; fonte não atualizada.'),failedTargets:Array.isArray(coverage.failedTargets)?coverage.failedTargets:[],deferredTargets:Array.isArray(coverage.deferredTargets)?coverage.deferredTargets:[],connectorRunId:coverage.connectorRunId||null,operationId:coverage.operationId||null,retryAfterAt:coverage.retryAfterAt?.toDate?.().toISOString?.()||coverage.retryAfterAt||null};
  }),conflictCount:conflicts.length,conflicts,...freshness,partial:freshness.partial||freshness.cacheStatus==='miss'};
}
function payloadSource(url:string){const parsed=new URL(url),host=parsed.hostname;if(host==='api-publica.transferegov.gestao.gov.br'&&(parsed.pathname.startsWith('/discricionarias/')||parsed.pathname==='/downloads/dadosgov/siconv_emenda.zip'))return 'discricionarias';return host==='dadosabertos-download.cgu.gov.br'?'transparencia':host==='www.gov.br'&&parsed.pathname.startsWith('/planejamento/')&&parsed.pathname.includes('impediment')?'impedimentos-publicos':host==='paineis.mds.gov.br'&&parsed.pathname.startsWith('/public/tempcontent/')||host==='fnas.mds.gov.br'&&parsed.pathname.includes('/ENTES-PENDENTES_')?'fnas':(host.includes('investsus')||host==='consultafns.saude.gov.br')?'investsus-fns':host.includes('estruturasuas')||host.includes('mds.gov.br')?'estruturasuas':host.includes('simec')||host.includes('fnde.gov.br')?'simec-fnde':parsed.pathname.startsWith('/parcerias/')?'parcerias':host.includes('obrasgov')?'obrasgov':host.includes('transferegov')?'transferegov':host.includes('transparencia')?'transparencia':host.includes('siop')?'siop':host;}
async function persistRawPayloads(tenant:string,runId:string,payloads:readonly CapturedPayload[]){
  const writes:{ref:FirebaseFirestore.DocumentReference;data:Record<string,unknown>}[]=[];
  payloads.forEach((p,index)=>{
    const encoded=Buffer.from(p.payload,'utf8').toString('base64');
    const parts=encoded.match(/.{1,500000}/g)||[''];
    const ref=root(tenant).collection('rawPayloads').doc(`${runId}-${index}`);
    writes.push({ref,data:{connectorRunId:runId,connector_run_id:runId,payloadHash:p.payloadHash,payload_hash:p.payloadHash,source:payloadSource(p.url),...(p.operationId?{operationId:p.operationId}:{}),...(p.apiCallId?{apiCallId:p.apiCallId}:{}),url:p.url,encoding:'base64-json-utf8',parts:parts.length,capturedAt:p.capturedAt?Timestamp.fromDate(new Date(p.capturedAt)):Timestamp.now()}});
    parts.forEach((part,i)=>writes.push({ref:ref.collection('parts').doc(String(i).padStart(6,'0')),data:{connectorRunId:runId,payloadHash:p.payloadHash,index:i,data:part}}));
  });
  for(let start=0;start<writes.length;start+=8){const batch=db.batch();for(const w of writes.slice(start,start+8))batch.create(w.ref,w.data);await batch.commit();}
  return payloads.map((p,index)=>({connectorRunId:runId,payloadHash:p.payloadHash,source:payloadSource(p.url),url:p.url,rawId:`${runId}-${index}`}));
}
const FNS_REQUESTS_PER_SLICE=60,FNS_REQUESTS_PER_RUN=240,FNS_RUN_BUDGET_MS=180000,FNS_CHECKPOINT_TTL_MS=7*24*60*60*1000,FNS_CHECKPOINT_MAX_BYTES=700000;
type FnsWork={ref:FirebaseFirestore.DocumentReference;code:string;cycleId:string;resumable:boolean;checkpoint:FnsResponseCheckpoint};
async function fnsWork(tenant:string,scope:string,year:number,code:string,connectorRunId:string):Promise<FnsWork>{
  const parent=root(tenant),ref=parent.collection('fnsWork').doc(digest([scope,year,code]));
  const before=(await ref.get()).data();
  const resumable=before?.scope===scope&&before?.year===year&&before?.code===code&&before?.connectorVersion===FNS_CONNECTOR_VERSION&&before?.status==='deferred'&&typeof before?.cycleId==='string';
  const cycleId=resumable?before.cycleId:digest([connectorRunId,code]);
  await ref.set({scope,year,code,source:'investsus-fns',connectorVersion:FNS_CONNECTOR_VERSION,cycleId,status:'collecting',attemptedAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+FNS_CHECKPOINT_TTL_MS)},{merge:true}).catch(()=>recordIntegrationFailure({source:'investsus-fns',targetId:code,failureId:digest([connectorRunId,code,'work-state-start']),failureCode:'WORK_STATE_PERSISTENCE_FAILED',reason:'contract',connectorRunId}));
  const responseRef=(url:string)=>parent.collection('fnsWorkResponses').doc(digest([scope,year,code,digest(url)]));
  const observation=async(kind:'read'|'write')=>recordIntegrationFailure({source:'investsus-fns',targetId:code,failureId:digest([connectorRunId,code,`checkpoint-${kind}`]),failureCode:`CHECKPOINT_${kind.toUpperCase()}_FAILED`,reason:'contract',connectorRunId});
  const checkpoint:FnsResponseCheckpoint={
    read:async url=>{
      try{
        const data=(await responseRef(url).get()).data();
        if(!data||data.cycleId!==cycleId||data.urlHash!==digest(url)||data.expiresAt?.toMillis?.()<=Date.now()||typeof data.compressedBody!=='string')return null;
        const body=gunzipSync(Buffer.from(data.compressedBody,'base64')).toString('utf8');
        return digest(body)===data.payloadHash?body:null;
      }catch{await observation('read');return null;}
    },
    write:async(url,body)=>{
      try{
        const compressedBody=gzipSync(body).toString('base64');
        if(Buffer.byteLength(compressedBody)>FNS_CHECKPOINT_MAX_BYTES)return;
        await responseRef(url).set({scope,year,code,cycleId,urlHash:digest(url),payloadHash:digest(body),encoding:'gzip-base64-json-utf8',compressedBody,capturedAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+FNS_CHECKPOINT_TTL_MS)});
      }catch{await observation('write');}
    },
  };
  return {ref,code,cycleId,resumable,checkpoint};
}
async function finishFnsWork(work:FnsWork,status:'complete'|'deferred'|'failed',connectorRunId:string){
  await work.ref.set({cycleId:work.cycleId,status,connectorRunId,updatedAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+FNS_CHECKPOINT_TTL_MS)},{merge:true}).catch(()=>recordIntegrationFailure({source:'investsus-fns',targetId:work.code,failureId:digest([connectorRunId,work.code,'work-state-finish']),failureCode:'WORK_STATE_PERSISTENCE_FAILED',reason:'contract',connectorRunId}));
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
  const canonical={amendment:code,route:dossier.route,coverageAreas:dossier.coverageAreas,calculations:dossier.calculations,timeline:dossier.timeline,objects:dossier.objects,physicalExecution:dossier.physicalExecution,accountability:dossier.accountability,factIds,payloadHashes:[...new Set(provenance.map(p=>p.payloadHash))]};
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
const trackingWrites=new Set(['trackAmendment','updateTrackedAmendment','moveTrackedAmendment','addTrackedNote','updateTrackedNote','deleteTrackedNote']);
const budgetReads=new Set(['markNotificationRead','markAllNotificationsRead','context','refreshProgress','trackedList','dossierTracking','trackedPage','trackedSummary','trackedOperation','trackedNotes','trackedHistory','housePosition','beneficiaryProfile','notificationPage','programAlerts','programDetails','programs','authors','searchSummaries','savedDetail','savedDashboard','coveragePage','unifiedSearch','collectiveSearch','collectiveDocuments','collectiveExecutionDocument','rawPayload','unifiedDetails','executionDocument','votes']);
function amendmentPermissions(action:unknown):readonly string[]|undefined {
  if(typeof action!=='string')return undefined;
  if(trackingWrites.has(action))return ['orcamento.emendas.read','orcamento.registros.write'];
  if(action==='coveragePdf')return ['orcamento.emendas.read','orcamento.relatorios.export'];
  if(action==='state')return ['orcamento.emendas.read','gabinete.integracoes.read'];
  if(action==='sync')return ['orcamento.emendas.read','gabinete.integracoes.manage'];
  return budgetReads.has(action)?['orcamento.emendas.read']:undefined;
}
async function authorize(req:CallableRequest,tx?:FirebaseFirestore.Transaction):Promise<{tenant:string;owner:any;policyVersion:1|2}> {
  if(!tx)return db.runTransaction(transaction=>authorize(req,transaction),{readOnly:true});
  if (!req.auth) throw new HttpsError('unauthenticated','Entre no sistema.');
  assertCredentialFirestoreProject(db);
  const userRef=db.collection('users').doc(req.auth.uid);
  const p=(tx?(await tx.getAll(userRef,{fieldMask:['active','role','accessScope','platformRole','tenantId','policyVersion']}))[0]:await userRef.get()).data();
  const tenant=String(req.data?.tenantId || '');
  if(!/^[\w-]{1,100}$/.test(tenant))throw new HttpsError('permission-denied','Cliente não autorizado.');
  try{
    const managed=await authorizeMandatoLegacyBoundary(db,tx,req.auth.uid,tenant,amendmentPermissions(req.data?.action));
    if(managed)return {tenant,owner:managed.tenant.parliamentarian,policyVersion:2};
  }catch(error){mandatoAuthorizationError(error);}
  if(!/^[\w-]{1,100}$/.test(tenant)||!p?.active||p.role!=='admin'||p.accessScope==='territory_agenda')throw new HttpsError('permission-denied','Acesso restrito ao administrador do mandato.');
  if(p.tenantId!==tenant)throw new HttpsError('permission-denied','Cliente não autorizado.');
  const tenantRef=db.collection('tenants').doc(tenant);
  const t=(tx?(await tx.getAll(tenantRef,{fieldMask:['status','parliamentarian.source','parliamentarian.id','parliamentarian.name','parliamentarian.budgetAuthorCode']}))[0]:await tenantRef.get()).data();
  if(t?.status!=='active')throw new HttpsError('failed-precondition','Disponível para clientes ativos.');
  return {tenant,owner:t.parliamentarian,policyVersion:1};
}
async function monitorConfig(tenant:string,raw:any,uid?:string,withPortalKey=false):Promise<MonitorConfig>{
  if(raw?.sourceMode==='enriched'){
    if(!raw.encrypted)throw new HttpsError('failed-precondition','Configure o complemento autenticado antes de ativá-lo.');
    const shared=unseal(raw.encrypted,tenant);
    const personalScope=raw.siopCredentialScope==='user'||
      (await db.doc(`mandatoGovernance/${tenant}`).get())?.get?.('policyVersion')===2;
    if(!personalScope)return shared;
    const {siopCpf:_cpf,siopPassword:_password,siopToken:_token,...withoutSiop}=shared;
    return {...withoutSiop,...(uid?await readSiopUserCredentials(db,tenant,uid):{})};
  }
  const owner=await identity(tenant);
  const portalKey=withPortalKey&&raw?.encrypted
    ? unseal(raw.encrypted,tenant).portalKey||'' : '';
  return {name:owner.name,year:new Date().getFullYear(),authorCode:owner.budgetAuthorCode||'',enabled:true,monitorAllYears:true,portalKey};
}
function temporaryCamaraFailure(error:unknown){
  const message=error instanceof Error?error.message:'';
  return /Consulta da Câmara indisponível \(HTTP 5\d\d\)|catálogo oficial.*temporariamente indisponível|fetch failed|TimeoutError|AbortError/i.test(message);
}
async function confirmedSyncAuthor(owner:Identity,raw:any,saved:MonitorConfig,year:number,onFallback:()=>void=()=>{}){
  try{return await clientAuthor(owner,year);}
  catch(error){
    if(!temporaryCamaraFailure(error))throw error;
    const author=materializedMandateAuthor(owner,raw?.activeScopes,raw?.identityFingerprint===amendmentIdentityFingerprint(owner),String(saved.authorCode||''),year);
    onFallback();return author;
  }
}
async function mandateContext(tenant:string,onFallback:()=>void=()=>{}){
  const owner=await identity(tenant);
  try{return await clientMandates(owner);}
  catch(error){
    if(!temporaryCamaraFailure(error))throw error;
    const raw=(await root(tenant).get()).data();
    let authorCode=String(owner.budgetAuthorCode||'');
    try{authorCode=String((await monitorConfig(tenant,raw)).authorCode||authorCode);}catch{}
    try{const context=materializedMandateContext(owner,raw?.activeScopes,raw?.identityFingerprint===amendmentIdentityFingerprint(owner),authorCode);onFallback();return context;}
    catch{throw error;}
  }
}
function notificationScopes(raw:any,owner:Identity,config:MonitorConfig|null|undefined):NotificationScope {
  const identityFingerprint=digest([owner.source,owner.id,owner.name,owner.budgetAuthorCode||'']);
  const belongs=config&&(owner.budgetAuthorCode?config.authorCode===owner.budgetAuthorCode:normalize(config.name)===normalize(owner.name));
  const amendments:string[]=belongs?(raw?.activeScopes?.filter((x:any)=>(raw?.identityFingerprint===identityFingerprint||x.authorCode===config!.authorCode)&&(config!.monitorAllYears||x.year===config!.year)).map((x:any)=>x.scope)||[digest([config!.name,config!.year,config!.authorCode])]):[];
  return {amendments:[...new Set(amendments)],programs:typeof raw?.programScope==='string'?[raw.programScope]:[]};
}
function publicRefreshProgress(raw:any){
  const value=raw?.refreshProgress;
  if(!value||typeof value!=='object')return null;
  const total=Math.max(1,Math.min(100,Number(value.total)||1)),completed=Math.max(0,Math.min(total,Number(value.completed)||0));
  return {status:['running','complete','error'].includes(value.status)?value.status:'running',year:Number.isInteger(value.year)?value.year:null,source:typeof value.source==='string'&&/^[a-z0-9-]{2,40}$/.test(value.source)?value.source:'unknown',statusLabel:typeof value.statusLabel==='string'?value.statusLabel.slice(0,100):'',completed,total,updatedAt:value.updatedAt?.toDate?.().toISOString()||null};
}
async function state(tenant:string,uid:string) {
  const [doc,owner,programsUf,snapshots,notices,programNotices]=await Promise.all([
    root(tenant).get(),identity(tenant),programUf(tenant).catch(()=>''),
    root(tenant).collection('sources').select('scope','source','year','status','message','checkedAt','successAt','baselineCount','sourcePublishedAt','connectorVersion','attemptedStatus','attemptedMessage','attemptedAt','attemptedYear','attemptedUf','attemptedScope').get(),
    root(tenant).collection('notifications').orderBy('createdAt','desc').limit(100).get(),
    root(tenant).collection('programNotifications').orderBy('createdAt','desc').limit(100).get(),
  ]);
  const raw=doc.data();
  const config=await monitorConfig(tenant,raw,uid);
  const access=notificationScopes(raw,owner,config),scopes=new Set(access.amendments);
  const unreadCounts=await unreadNotificationCounts(root(tenant),uid,access);
  const amendmentDocuments=notices.docs.filter(d=>scopes.has(d.data().scope)&&isAmendmentChangeAlert(d.data()));
  const programDocuments=programNotices.docs.filter(d=>access.programs.includes(d.data().scope));
  const [amendmentReads,programReads]=await Promise.all([
    individualReadFlags(db,tenant,uid,'amendments',amendmentDocuments),
    individualReadFlags(db,tenant,uid,'programs',programDocuments),
  ]);
  const programSnapshot=snapshots.docs.find(doc=>doc.id==='programas-transferegov'),programData=programSnapshot?.data();
  return { refreshing:raw?.lockUntil?.toMillis?.()>Date.now(),refreshProgress:publicRefreshProgress(raw),programsUf,programMonitor:programData?{status:programData.attemptedStatus||programData.status||'unknown',count:programData.baselineCount??Number(/^(\d+) programas/.exec(programData.message||'')?.[1]||0),message:programData.attemptedMessage||programData.message||'',checkedAt:(programData.attemptedAt||programData.checkedAt)?.toDate?.().toISOString(),successAt:programData.successAt?.toDate().toISOString()}:null,settings:config?{sourceMode:raw?.sourceMode==='enriched'?'enriched':'public',name:owner.name,year:config.year,authorCode:owner.budgetAuthorCode||'',enabled:config.enabled,monitorAllYears:config.monitorAllYears===true,portalKeyStored:!!config.portalKey,siopTokenStored:!!config.siopToken,siopLoginStored:!!(config.siopCpf&&config.siopPassword),sectorAccess:Object.fromEntries((['estruturasuas','simec-fnde'] as SectorSource[]).map(source=>[source,{tokenStored:!!config.sectorAccess?.[source]?.token,endpoint:config.sectorAccess?.[source]?.endpoint||'',authMode:config.sectorAccess?.[source]?.authMode||'bearer',headerName:config.sectorAccess?.[source]?.headerName||''}])),version:raw?.version}:null,
    sources:snapshots.docs.filter(d=>scopes.has(d.data().scope)&&isDisplayedAmendmentSource(d.data().source||d.id)).map(d=>({source:d.id,...d.data(),checkedAt:d.data().checkedAt?.toDate().toISOString(),successAt:d.data().successAt?.toDate().toISOString()})),
    unreadCounts,
    notifications:amendmentDocuments.map(d=>({id:d.id,...d.data(),read:d.data().read===true||amendmentReads.has(d.id),createdAt:d.data().createdAt?.toDate().toISOString()})),
    programNotifications:programDocuments.map(d=>({id:d.id,...d.data(),title:repairSourceText(d.data().title),note:repairSourceText(d.data().note),program:d.data().program?repairTransferProgramText(d.data().program):undefined,read:d.data().read===true||programReads.has(d.id),createdAt:d.data().createdAt?.toDate().toISOString()})) };
}

async function syncPrograms(tenant:string, raw:any, saved:MonitorConfig, run:string,runField:'run'|'programRun'='run') {
  const r=root(tenant),year=new Date().getFullYear(),uf=await programUf(tenant),scope=digest(['programs','open-and-linked-baseline-v2',year,uf]);
  const ref=r.collection('sources').doc('programas-transferegov');
  try{
    let rows=await transferPrograms(year,uf);
    const owner=await identity(tenant);
    rows=await addExplicitProgramMatches(rows,year,owner.name||saved.name);
    try{
      const own=await scopedAuthor(tenant,year);
      const indicated=await siop({...saved,...own});
      rows=matchTransferPrograms(rows,indicated);
    }catch{/* Programas continuam disponíveis; o cruzamento SIOP fica sem confirmação. */}
    const catalogCount=rows.length;
    await db.runTransaction(async tx=>{
      const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();
      if(current?.version!==raw.version||current?.[runField]!==run)throw new Error('Configuração alterada durante a consulta de programas.');
      const previous=previousProgramBaseline(before,{scope,year,uf});
      const {baseline,changes:changed}=openProgramBaselineChanges(previous,rows);
      if(Buffer.byteLength(JSON.stringify(baseline))>650000)throw new Error('Baseline de programas abertos acima do limite de armazenamento.');
      if(changed.length>400)throw new Error('Mais de 400 alterações de programas nesta consulta. Revisão necessária.');
      const now=Timestamp.now();
      tx.set(ref,{scope,source:'programas-transferegov',year,uf,rows:baseline,baselineCount:baseline.length,catalogCount,status:'ok',message:`${baseline.length} programas com prazo aberto ou vínculo explícito monitorados para ${uf}, entre ${catalogCount} registros consultados.`,checkedAt:now,successAt:now});
      tx.update(r,{programScope:scope});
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
      tx.set(ref,failedProgramSnapshot(before,{scope,source:'programas-transferegov',year,uf,message,checkedAt:Timestamp.now()}));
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
  const saved=await monitorConfig(tenant,raw);
  try{await syncPrograms(tenant,raw,saved,run,'programRun');}
  finally{await db.runTransaction(async tx=>{const current=(await tx.get(r)).data();if(current?.programRun===run)tx.update(r,{programLockUntil:Timestamp.fromMillis(0)});});}
}
async function ensureProgramBaseline(tenant:string){
  const year=new Date().getFullYear(),uf=await programUf(tenant),scope=digest(['programs','open-and-linked-baseline-v2',year,uf]);
  const source=(await root(tenant).collection('sources').doc('programas-transferegov').get()).data();
  const successAt=source?.successAt?.toMillis?.()||0,attemptedAt=source?.attemptedAt?.toMillis?.()||0;
  if(source?.scope===scope&&successAt>Date.now()-60*60*1000)return;
  if(source?.attemptedStatus==='error'&&attemptedAt>Date.now()-5*60*1000)return;
  await refreshProgramsWithoutConfiguration(tenant);
}
async function programAlertsState(tenant:string,uid:string,start:string,end:string){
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
  const selected=snapshot.docs.filter(doc=>{
    const data=doc.data(),program=data.program;if(data.scope!==raw?.programScope||!program)return false;
    return programsInPeriod([program],start,end).length===1;
  });
  const read=await individualReadFlags(db,tenant,uid,'programs',selected);
  const programNotifications=selected.map(doc=>{const data=doc.data();return {id:doc.id,...data,title:repairSourceText(data.title),note:repairSourceText(data.note),read:data.read===true||read.has(doc.id),program:repairTransferProgramText(data.program),createdAt:data.createdAt?.toDate().toISOString()};});
  let programsUf='';try{programsUf=await programUf(tenant);}catch{}
  return {programsUf,programs,programNotifications};
}
export async function syncAmendments(tenant:string,requestedYear?:number,options:{forceFnsRefresh?:boolean;forceSourceRefresh?:boolean;actorUid?:string;revalidateSiopAccess?:()=>Promise<void>}={}) {
 return runObservedOperation({tenantId:tenant,module:'amendments',action:'sync',trigger:'scheduler'},async()=>{
  const r=root(tenant), run=randomUUID();
  let progressTotal=1,progressCompleted=0,progressFailed=false;
  const publishProgress=async(year:number|null,source:string,status:'running'|'complete'|'error'='running')=>{
    try{await r.set({refreshProgress:{run,status,year,source,statusLabel:status==='running'?'Consultando fontes':status==='complete'?'Atualização concluída':'Atualização interrompida',completed:status==='complete'?progressTotal:progressCompleted,total:progressTotal,updatedAt:Timestamp.now()}},{merge:true});}
    catch{console.warn('Amendment refresh progress unavailable',tenant,source);}
  };
  const raw=await db.runTransaction(async tx=>{
    const existing=(await tx.get(r)).data();const d:any={...existing,version:existing?.version||randomUUID()};
    if(d.lockUntil?.toMillis()>Date.now())throw new HttpsError('aborted','Já existe uma consulta em andamento. Aguarde.');
    tx.set(r,{version:d.version,sourceMode:existing?.sourceMode||'public',publicMonitoring:true,lockUntil:Timestamp.fromMillis(Date.now()+570000),run,refreshProgress:{run,status:'running',year:requestedYear||null,source:'preparing',statusLabel:'Preparando atualização',completed:0,total:1,updatedAt:Timestamp.now()}},{merge:true});return d;
  });
  try {
    const saved=await monitorConfig(tenant,raw,options.actorUid);
    let contextFallback=false;
    const years=saved.monitorAllYears?(await mandateContext(tenant,()=>{contextFallback=true;})).years:[saved.year];
    const freshness=await r.collection('sources').select('year','source','checkedAt','connectorVersion','attemptedConnectorVersion').get();
    const checked=new Map<number,number>();
    for(const item of freshness.docs){const data=item.data();if(data.source==='transparencia'&&(data.connectorVersion===PUBLIC_PORTAL_VERSION||data.attemptedConnectorVersion===PUBLIC_PORTAL_VERSION))checked.set(data.year,data.checkedAt?.toMillis?.()||0);}
    const latest=Math.max(...years),backfill=years.filter(year=>year!==latest&&(checked.get(year)||0)<Date.now()-24*60*60_000).sort((a,b)=>(checked.get(a)||0)-(checked.get(b)||0)||b-a)[0];
    if(requestedYear!==undefined&&!years.includes(requestedYear))throw new HttpsError('permission-denied','Ano fora dos mandatos autorizados.');
    const selectedYears=years.filter(year=>year===latest||year===(requestedYear&&requestedYear!==latest?requestedYear:backfill));
    const publicAdapters=Object.entries({transferegov,transparencia,parcerias:(c:MonitorConfig)=>operationalParcerias(c,[]),discricionarias:collectDiscretionaryProposals,'impedimentos-publicos':async()=>[],siop,coletivas:collectiveMonitor}) as [Source,(c:MonitorConfig)=>Promise<AmendmentRow[]>][];
    const sectorSources=['investsus-fns','fnas'] as SectorSource[];
    progressTotal=selectedYears.length*(publicAdapters.length+sectorSources.length+1)+1;
    await publishProgress(selectedYears[0]||null,'preparing');
    const deadline=Date.now()+420000;
    const owner=await identity(tenant),identityFingerprint=amendmentIdentityFingerprint(owner);
    const resolved=await Promise.all(years.map(async year=>{
      let authorFallback=false;
      try{return {config:{...saved,...await confirmedSyncAuthor(owner,raw,saved,year,()=>{authorFallback=true;})},error:'',authorFallback};}
      catch(e){return {config:{...saved,year},error:e instanceof Error?e.message:'Autor não confirmado neste ano.',authorFallback};}
    }));
    await db.runTransaction(async tx=>{
      const current=(await tx.get(r)).data();
      if(current?.version!==raw.version||current?.run!==run)throw Error('Configuração alterada.');
      const priorScopes=current.identityFingerprint===identityFingerprint&&Array.isArray(current.activeScopes)?current.activeScopes:[];
      const activeScopes=resolved.map(({config:c,error})=>{
        const entry={year:c.year,authorCode:c.authorCode,scope:digest([c.name,c.year,c.authorCode]),verified:!error};
        if(!error)return entry;
        const previous=priorScopes.filter(scope=>scope?.year===c.year&&scope.verified===true);
        return previous.length===1?previous[0]:entry;
      });
      tx.update(r,{activeScopes,identityFingerprint});
    });
    for(const {config,error,authorFallback} of resolved){
      if(error||!selectedYears.includes(config.year))continue;
      const partial=contextFallback||authorFallback;
      const connectorRunId=`${run}-${config.year}-camara-loa`;
      await r.collection('sources').doc(saved.monitorAllYears?`${config.year}-camara-loa`:'camara-loa').set({
        scope:digest([config.name,config.year,config.authorCode]),source:'camara-loa',year:config.year,rows:[],
        status:partial?'partial':'ok',message:partial?'Catálogo LOA temporariamente indisponível; autoria e exercício mantidos pelo escopo oficial previamente verificado.':'Autoria e exercício confirmados no catálogo oficial da Câmara.',
        checkedAt:Timestamp.now(),operationId:currentOperation()?.operationId||null,connectorRunId,
      },{merge:true});
      if(partial)await recordIntegrationFailure({source:'camara-loa',targetId:String(config.year),failureId:digest([run,config.year,'camara-loa']),failureCode:'CAMARA_CATALOG_UNAVAILABLE',reason:'unavailable',connectorRunId});
    }
    for(const {config,error} of resolved){if(!selectedYears.includes(config.year)||Date.now()>deadline)continue;const scope=digest([config.name,config.year,config.authorCode]);
    const collected:AmendmentRow[]=[],capturedPayloads:CapturedPayload[]=[];
    const adapters=publicAdapters.map(([source,adapter])=>[source,source==='parcerias'?(c:MonitorConfig)=>operationalParcerias(c,collected):adapter] as [Source,(c:MonitorConfig)=>Promise<AmendmentRow[]>]);
    const publicProgressStart=progressCompleted;
    for (const [sourceIndex,[source,adapter]] of adapters.entries()) {
      progressCompleted=publicProgressStart+sourceIndex;await publishProgress(config.year,source);
      const ref=r.collection('sources').doc(saved.monitorAllYears?`${config.year}-${source}`:source);
      let sourceLock:FirebaseFirestore.DocumentReference|null=null;
      let attempted=false;
      let publicMetadata:Record<string,unknown>={};
      const connectorVersion=source==='discricionarias'?'discricionarias-csv-v1':source==='parcerias'?PARCERIAS_OPERATIONAL_VERSION:source==='transparencia'?PUBLIC_PORTAL_VERSION:source==='siop'?'siop-optional-v1':source==='impedimentos-publicos'?PUBLIC_IMPEDIMENT_VERSION:PUBLIC_TRANSFER_VERSION;
      try {
        if(error)throw new Error(error);
        if((source==='siop'||source==='coletivas')&&options.revalidateSiopAccess)await options.revalidateSiopAccess();
        sourceLock=await acquireSourceRefreshLock(r,config.year,config.authorCode,source,run,String(raw.version||''));
        if(!sourceLock)throw new Error('Atualização da fonte em andamento; snapshot anterior preservado.');
        const connectorRunId=`${run}-${config.year}-${source}`;
        const prior=(await ref.get()).data();
        if((source==='siop'&&!hasSiopAccess(config))||(source==='coletivas'&&raw.sourceMode!=='enriched')){
          await db.runTransaction(async tx=>{
            const current=(await tx.get(r)).data(), before=(await tx.get(ref)).data();
            if(current?.version!==raw.version||current?.run!==run)return;
            const now=Timestamp.now();
            const mandatoHealth=recordMandatoSourceObservation(scope,identityFingerprint,'not_linked',now,before);
            const retainedRows = source === 'siop' && before?.scope === scope && Array.isArray(before.rows) ? before.rows : [];
            const priorSuccess=before?.successAt?.toMillis?.();
            const lastGood=before?.mandatoHealth?.lastGoodSnapshot?.successAt?.toMillis?.();
            const preserveSiopSuccess=source==='siop'&&raw.sourceMode==='enriched'&&retainedRows.length>0&&Number.isFinite(priorSuccess)&&priorSuccess>0&&
              (before?.status==='ok'||before?.status==='not_configured'&&lastGood===priorSuccess);
            const attemptedMessage='O SIOP não foi consultado nesta execução: a credencial é pessoal. Atualize manualmente com uma conta que tenha acesso configurado.';
            tx.set(ref,{...(before?.scope===scope?before:{}),scope,source,year:config.year,
              status:preserveSiopSuccess?'ok':'not_configured',
              message:preserveSiopSuccess?'Última coleta SIOP autenticada preservada; esta execução não consultou a fonte.':retainedRows.length?'Registros da última coleta SIOP preservados, com cobertura parcial. Atualize manualmente com uma conta que tenha acesso configurado.':'Complemento autenticado não disponível nesta execução. A configuração pertence à conta logada; a coleta agendada usa fontes públicas.',
              checkedAt:preserveSiopSuccess?(before.checkedAt||before.successAt):now,rows:retainedRows,connectorVersion,mandatoHealth,
              attemptedStatus:'not_configured',attemptedAt:now,attemptedMessage});
          });
          continue;
        }
        const cooldown=source==='impedimentos-publicos'?24*60*60_000:prior?.status==='error'?5*60_000:config.year===latest?AMENDMENT_SOURCE_TTL_MS:24*60*60_000;
        const effectiveCooldown=config.year===requestedYear?60000:cooldown;
        if(sourceRefreshDeferred({scopeMatches:prior?.scope===scope,connectorMatches:prior?.connectorVersion===connectorVersion,configMatches:prior?.sourceConfigVersion===String(raw.version||''),retryAfterAt:prior?.retryAfterAt?.toMillis?.()??null,checkedAt:prior?.checkedAt?.toMillis?.()??null,message:String(prior?.message||'')},Date.now(),effectiveCooldown,options.forceSourceRefresh===true))continue;
        attempted=true;
        const captured=await captureSourcePayloads(async()=>{
          if(source==='transparencia'){
            const result=await collectPublicPortal(config,prior?.scope===scope?prior:undefined);
            publicMetadata={sourceVersions:result.sourceVersions,sourcePublishedAt:result.sourcePublishedAt};return result.rows;
          }
          if(source==='impedimentos-publicos'){const result=await publicImpediments(config);publicMetadata={sourcePublishedAt:result.sourcePublishedAt,reportUrl:result.reportUrl,historical:true};return result.rows;}
          if(source==='transferegov'||source==='parcerias'){try{const version=await publicJson(`https://api-publica.transferegov.gestao.gov.br/${source==='parcerias'?'parcerias':'especiais'}/data-atualizacao`);if(typeof version.data_ultima_atualizacao==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(version.data_ultima_atualizacao))publicMetadata={sourcePublishedAt:version.data_ultima_atualizacao};}catch{/* A posição permanece não informada; não fabricamos uma data de publicação. */}}
          if(source==='coletivas'){
            const collected=await collectiveMonitorSnapshot(config);
            publicMetadata={...publicMetadata,coveragePartial:collected.partial,coverageSources:collected.sources.map(part=>({source:part.source,status:part.status,message:part.status==='ok'?'Consulta concluída.':safeCoverageMessage(part.message)}))};
            return collected.rows;
          }
          const found=await adapter(config);
          if(source==='transferegov'){
            const plans=await transferPages('planos-acao-especiais',{ano_emenda_parlamentar_plano_acao:String(config.year),codigo_parlamentar_emenda_plano_acao:config.authorCode});
            found.push(...await publicPlanHistory(config,plans));
          }
          return found;
        });
        capturedPayloads.push(...captured.payloads);
        if(source==='siop'&&captured.error instanceof SiopSemanticError)
          await recordIntegrationFailure({source,targetId:String(config.year),failureId:digest([connectorRunId,captured.error.failureCode]),failureCode:captured.error.failureCode,reason:captured.error.failureCode==='SIOP_TOKEN_NOT_READY'?'unavailable':'contract',connectorRunId,apiCallId:captured.payloads.at(-1)?.apiCallId,stage:'response-validation'});
        await persistRawPayloads(tenant,connectorRunId,captured.payloads);
        await r.collection('connectorRuns').doc(connectorRunId).create({connectorRunId,connector_run_id:connectorRunId,source,year:config.year,operationId:currentOperation()?.operationId,amendment:null,payloadHashes:captured.payloads.map(p=>p.payloadHash),status:captured.error?'error':'ok',createdAt:Timestamp.now()});
        if(captured.error)throw captured.error;
        const rows=captured.result!.map(row=>publicRow({...row,diagnosticProvenance:{...row.diagnosticProvenance,...(currentOperation()?{operationId:currentOperation()!.operationId}:{}),connectorRunId,evidence:row.diagnosticProvenance?.evidence||[]}}));
        if(Buffer.byteLength(JSON.stringify(rows))>650000)throw new Error('Volume acima do limite desta consulta. Restrinja o ano/parlamentar.');
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(), before=(await tx.get(ref)).data();
          if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta. Execute novamente.');
          const preserved=before?.scope===scope&&Array.isArray(before.rows)?before.rows:null;
          const previous=before?.connectorVersion===connectorVersion?preserved:null;
          const partial=rows.some(row=>row.coverageStatus==='partial')||publicMetadata.coveragePartial===true;
          const incompleteCodes=new Set(rows.filter(row=>row.coverageStatus==='partial').map(row=>row.amendment));
          const currentIds=new Set(rows.map(row=>row.id));
          const retained=partial?(preserved||[]).filter((row:AmendmentRow)=>!currentIds.has(row.id)).map((row:AmendmentRow)=>({...row,coverageStatus:'partial' as const,coverageMessage:'Registro anterior preservado; a fonte correspondente não foi atualizada nesta consulta.'})):[];
          const persisted=[...rows.map(row=>{const old=row.coverageStatus==='partial'?(previous||[]).find((r:AmendmentRow)=>r.id===row.id):null;return old?{...old,coverageStatus:'partial' as const,coverageMessage:row.coverageMessage,...(row.coverageProvider?{coverageProvider:row.coverageProvider}:{}),...(row.coverageDetails?{coverageDetails:row.coverageDetails}:{})}:row;}),...retained];
          if(Buffer.byteLength(JSON.stringify(persisted))>650000)throw new Error('Volume acima do limite desta consulta. Restrinja o ano/parlamentar.');
          const delta=publicMonitorDelta(previous,rows.filter(row=>!row.coverageStatus),new Date().toISOString());
          const changed=delta.changed;
          if(changed.length>400)throw new Error('Mais de 400 alterações nesta consulta. Revisão necessária.');
          const now=Timestamp.now();
          const revision=(before?.revision||0)+(changed.length?1:0);
          const events=changed.map(row=>{const prior=(previous||[]).find((old:AmendmentRow)=>old.id===row.id);return {row,eventId:publicEventId(scope,source,row,prior,revision),reason:amendmentAlertReason(prior,row)};}).filter(isAmendmentChangeAlert);
          const existing=events.length?await tx.getAll(...events.map(e=>r.collection('notifications').doc(e.eventId))):[];
          const mandatoHealth=recordMandatoSourceObservation(scope,identityFingerprint,partial?'partial':'ok',now,before,publicMetadata.sourcePublishedAt);
          tx.set(ref,{scope,source,year:config.year,sourceConfigVersion:String(raw.version||''),operationId:currentOperation()?.operationId,failureCount:0,retryAfterAt:null,connectorVersion,connectorRunId,revision,...publicMetadata,rows:partial?persisted:delta.rows,status:partial?'partial':'ok',message:source==='impedimentos-publicos'?`Relatório histórico publicado para a posição ${String(publicMetadata.sourcePublishedAt||'').slice(0,10)}; não representa o estado atual.`:partial&&source==='coletivas'?`${rows.length} vínculos coletivos consultados. Cobertura parcial das subfontes; ${incompleteCodes.size?`${incompleteCodes.size} emenda(s) com pendência individualizada.`:'Impacto individual não confirmado para as falhas gerais.'} Consulte o diagnóstico de cobertura por emenda.`:partial?`${rows.length} registros consultados. Fontes incompletas em ${incompleteCodes.size} emenda(s); histórico anterior preservado. ${[...new Set(rows.filter(row=>row.coverageMessage).map(row=>row.coverageMessage))].join(' ')}`:rows.length?`${rows.length} registros consultados.`:'Nenhum registro encontrado para o filtro. Confira nome e código do autor.',checkedAt:now,mandatoHealth,...(!partial?{successAt:now}:before?.scope===scope&&before.successAt?{successAt:before.successAt}:{})});
          for(const [i,{row,eventId,reason}] of events.entries()) {
            if(existing[i]?.exists)continue;
            tx.create(r.collection('notifications').doc(eventId),{scope,source,createdAt:now,read:false,row,title:reason.title,reason,note:'Não confirma crédito em conta. Consulte a fonte e o documento.'});
          }
        });
        await recordLineageStep({name:'amendments.source.persisted',sourceSystems:[source],transformation:'normalize-amendment-source',transformationVersion:'v1',outputRefs:[ref.path],recordsRead:rows.length,recordsWritten:rows.length,status:'ok'});
        collected.push(...rows);
      } catch(e) {
        const message=e instanceof Error?e.message:'Falha na fonte.';
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(), before=(await tx.get(ref)).data();
          if(current?.version!==raw.version||current?.run!==run)return;
          // Author resolution failures happen before any request to the source.
          if(error)return;
          const failureCount=(before?.scope===scope?Number(before.failureCount)||0:0)+1;
          const retryAfterAt=Timestamp.fromMillis(sourceFailureRetry(failureCount,Number((e as any)?.retryAfterAt)||0));
          const now=Timestamp.now();
          const health=attempted?{mandatoHealth:recordMandatoSourceObservation(scope,identityFingerprint,'error',now,before)}:{};
          tx.set(ref,{...(before?.scope===scope?before:{}),failureCount,retryAfterAt,scope,source,year:config.year,attemptedSourceConfigVersion:String(raw.version||''),attemptedConnectorVersion:connectorVersion,status:'error',message,checkedAt:now,...health});
        });
        await recordLineageStep({name:'amendments.source.failed',sourceSystems:[source],transformation:'normalize-amendment-source',transformationVersion:'v1',outputRefs:[ref.path],status:'error',warnings:1});
      } finally {if(sourceLock)await releaseSourceRefreshLock(sourceLock,run);}
    }
    progressCompleted=publicProgressStart+adapters.length;
    const routingSnapshots=await r.collection('sources').get();
    const routingRows=routingSnapshots.docs.flatMap(doc=>{
      const data=doc.data();
      return data.scope===scope&&data.year===config.year&&Array.isArray(data.rows)?data.rows as AmendmentRow[]:[];
    });
    const targetsBySource=sectorMonitorTargets(routingRows,config.year);
    const siopSource=routingSnapshots.docs.map(doc=>doc.data()).find(data=>data.scope===scope&&data.year===config.year&&data.source==='siop');
    let historicalFnsRouting:{revision:string;successAt:string}|null=null;
    if(siopSource?.status!=='ok'&&!routingRows.some(row=>row.source==='siop')){
      try{
        const archive=await db.runTransaction(async tx=>{
          const [monitor,tenantDoc]=await tx.getAll(r,db.collection('tenants').doc(tenant));
          const current=monitor.data(),currentOwner=tenantDoc.data()?.parliamentarian;
          if(current?.run!==run||current?.version!==raw.version||!currentOwner||amendmentIdentityFingerprint(currentOwner)!==identityFingerprint)return null;
          const savedScope=await readScope(tx,r,currentOwner,current,config.year,true);
          if(!savedScope||savedScope.code!==config.authorCode)return null;
          return readPreviousSiopReferences(tx,savedScope);
        },{readOnly:true});
        if(archive){
          // Old CNPJs only guide discovery. FNS still checks the complete amendment and exact CNPJ in its own response.
          targetsBySource['investsus-fns']=sectorMonitorTargets([...routingRows,...archive.rows],config.year)['investsus-fns'];
          historicalFnsRouting={revision:archive.revision,successAt:archive.successAt};
        }
      }catch{
        await recordLineageStep({name:'amendments.sector.historical-routing-unavailable',sourceSystems:['siop','investsus-fns'],transformation:'recover-prior-siop-references',transformationVersion:'v1',status:'error',warnings:1});
      }
    }
    const sectorProgressStart=progressCompleted;
    for(const [sourceIndex,source] of sectorSources.entries()){
      progressCompleted=sectorProgressStart+sourceIndex;await publishProgress(config.year,source);
      if(source==='fnas'&&config.year===2026&&targetsBySource.fnas.length){
        const ref=r.collection('sources').doc(saved.monitorAllYears?`${config.year}-fnas`:'fnas');
        const connectorRunId=`${run}-${config.year}-fnas`;
        let sourceLock:FirebaseFirestore.DocumentReference|null=null;
        try{
          sourceLock=await acquireSourceRefreshLock(r,config.year,config.authorCode,'fnas',run,String(raw.version||''));
          if(!sourceLock)throw new Error('Atualização FNAS em andamento; snapshot anterior preservado.');
          const before=(await ref.get()).data();
          if(before?.scope===scope&&before.connectorVersion===FNAS_CONNECTOR_VERSION&&before.successAt?.toMillis?.()>Date.now()-AMENDMENT_SOURCE_TTL_MS)continue;
          const captured=await captureSourcePayloads(()=>collectFnas(config,targetsBySource.fnas.map(target=>target.code)));
          const provenance=await persistRawPayloads(tenant,connectorRunId,captured.payloads);
          if(captured.error)throw captured.error;
          const result=captured.result!,now=Timestamp.now();
          await r.collection('connectorRuns').doc(connectorRunId).create({connectorRunId,connector_run_id:connectorRunId,source:'fnas',year:config.year,amendment:null,amendments:[...new Set(result.rows.map(row=>row.amendment))],payloadHashes:provenance.map(item=>item.payloadHash),status:'partial',createdAt:now});
          const previous=before?.scope===scope&&Array.isArray(before.rows)?before.rows as AmendmentRow[]:[];
          const rows=mergeFnasRows(result.rows.map(row=>({...row,diagnosticProvenance:{...(currentOperation()?{operationId:currentOperation()!.operationId}:{}),connectorRunId,evidence:[]}})),previous);
          await db.runTransaction(async tx=>{
            const current=(await tx.get(r)).data();
            if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta FNAS. Execute novamente.');
            tx.set(ref,{scope,source:'fnas',year:config.year,operationId:currentOperation()?.operationId,rows,status:'partial',message:`${result.transferCount} repasses com OB conciliados entre o painel EstruturaSUAS e a exportação FNAS; ${result.pendingCount} programações vinculadas à emenda sem OB publicada. Cobertura limitada à exportação pública atual.`,checkedAt:now,successAt:now,sourcePublishedAt:result.reloadAt,repasseSourcePublishedAt:result.repasseReloadAt,connectorVersion:FNAS_CONNECTOR_VERSION,connectorRunId,targetCount:targetsBySource.fnas.length,linkedProgramCount:result.linkedPrograms,exportRows:result.exportRows,programExportRows:result.programExportRows,workbookHash:result.workbookHash,publicationHash:result.publicationHash,unmatchedProgramming:result.unmatchedProgramming});
          });
          await recordLineageStep({name:'amendments.fnas.persisted',sourceSystems:['fnas'],transformation:'exact-programming-gnd-municipality-join',transformationVersion:FNAS_CONNECTOR_VERSION,outputRefs:[ref.path],recordsRead:result.exportRows,recordsWritten:rows.length,status:'ok',warnings:1});
        }catch(e){
          const message=e instanceof Error?e.message:'Falha na consulta FNAS.';
          await db.runTransaction(async tx=>{
            const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();
            if(current?.version!==raw.version||current?.run!==run)return;
            tx.set(ref,{...(before?.scope===scope?before:{}),scope,source:'fnas',year:config.year,rows:before?.scope===scope&&Array.isArray(before.rows)?before.rows:[],status:'error',message:`Coleta FNAS falhou: ${message} Snapshot anterior preservado.`,checkedAt:Timestamp.now(),attemptedConnectorVersion:FNAS_CONNECTOR_VERSION});
          });
          await recordLineageStep({name:'amendments.fnas.failed',sourceSystems:['fnas'],transformation:'exact-programming-gnd-municipality-join',transformationVersion:FNAS_CONNECTOR_VERSION,outputRefs:[ref.path],status:'error',warnings:1});
        }finally{if(sourceLock)await releaseSourceRefreshLock(sourceLock,run);}
        continue;
      }
      if(source==='fnas'){
        if(!targetsBySource[source].length)continue;
        const ref=r.collection('sources').doc(saved.monitorAllYears?`${config.year}-${source}`:source);
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();
          if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta. Execute novamente.');
          tx.set(ref,{...(before?.scope===scope?before:{}),scope,source,year:config.year,rows:before?.scope===scope&&Array.isArray(before.rows)?before.rows:[],status:'not_connected',message:'Fonte oficial sem contrato de API de emendas confirmado; registros anteriores preservados, se houver.',checkedAt:Timestamp.now()});
        });
        continue;
      }
      const ref=r.collection('sources').doc(saved.monitorAllYears?`${config.year}-${source}`:source),targets=targetsBySource[source],now=Timestamp.now();
      if(!targets.length){
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta. Execute novamente.');
          tx.set(ref,{...(before?.scope===scope?before:{}),scope,source,year:config.year,rows:before?.scope===scope?before.rows||[]:[],status:'not_linked',message:'Nenhuma emenda deste exercício possui rota setorial confirmada por classificação orçamentária oficial.',checkedAt:now});
        });
        await recordLineageStep({name:'amendments.sector.not-linked',sourceSystems:[source,'siop'],transformation:'resolve-sector-route',transformationVersion:'v1',outputRefs:[ref.path],recordsRead:routingRows.length,recordsWritten:0,status:'ok'});
        continue;
      }
      const connectorRunId=`${run}-${config.year}-${source}`;
      const operationId=currentOperation()?.operationId||null;
      let rateLimitRetryAfter:number|undefined;
      let sourceLock:FirebaseFirestore.DocumentReference|null=null;
      let fnsWorks=new Map<string,FnsWork>();
      try{
        sourceLock=await acquireSourceRefreshLock(r,config.year,config.authorCode,source,run,String(raw.version||''));
        if(!sourceLock)throw new Error('Atualização da fonte em andamento; snapshot anterior preservado.');
        const cached=(await ref.get()).data();
        const cooldown=cached?.failedCount||cached?.deferredCount||cached?.status==='error'||cached?.status==='not_linked'?300000:AMENDMENT_SOURCE_TTL_MS;
        // A partial write can preserve Retry-After before migrating connectorVersion.
        if(cached?.scope===scope&&cached?.retryAfterAt?.toMillis?.()>Date.now())continue;
        if(cached?.scope===scope&&cached?.connectorVersion===FNS_CONNECTOR_VERSION&&shouldSkipFreshFnsSnapshot(cached?.checkedAt?.toMillis?.(),cooldown,options.forceFnsRefresh))continue;
        const incompleteCodes=cached?.scope===scope&&cached?.connectorVersion===FNS_CONNECTOR_VERSION
          ?new Set<string>([...(cached.deferredTargets||[]),...(cached.failedTargets||[])].map((item:{code?:string})=>item.code).filter((code:unknown):code is string=>typeof code==='string'))
          :new Set<string>();
        // Finish an incomplete cycle before forcing a new pass over successful targets.
        const pendingTargets=incompleteCodes.size?targets.filter(target=>incompleteCodes.has(target.code)):[];
        const runTargets=pendingTargets.length?pendingTargets:targets;
        fnsWorks=new Map(await Promise.all(runTargets.map(async target=>[target.code,await fnsWork(tenant,scope,config.year,target.code,connectorRunId)] as const)));
        const orderedTargets=[...runTargets].sort((a,b)=>Number(fnsWorks.get(b.code)?.resumable)-Number(fnsWorks.get(a.code)?.resumable));
        // Keep time for snapshot persistence, materialization and the remaining sources
        // before the 540-second Callable limit. Unfinished FNS targets are checkpointed
        // and reported as deferred by collectSectorMonitor.
        const globalDeadline=Math.min(Date.now()+FNS_RUN_BUDGET_MS,deadline-120000),requestBudget={remaining:FNS_REQUESTS_PER_RUN,take(){if(this.remaining<=0)return false;this.remaining--;return true;}};
        const loader:typeof sectorForAmendment=(requestedSource,code,monitorConfig,rows)=>withFnsCollection(()=>sectorForAmendment(requestedSource,code,monitorConfig,rows),{maxRequests:FNS_REQUESTS_PER_SLICE,deadlineAt:Math.min(globalDeadline,Date.now()+90000),checkpoint:fnsWorks.get(code)?.checkpoint,requestBudget});
        const captured=await captureSourcePayloads(()=>collectSectorMonitor(source,orderedTargets,config,loader));
        rateLimitRetryAfter=captured.result?.retryAfterAt;
        capturedPayloads.push(...captured.payloads);
        await persistRawPayloads(tenant,connectorRunId,captured.payloads);
        if(captured.error){
          await Promise.all([...fnsWorks.values()].map(work=>finishFnsWork(work,'failed',connectorRunId)));
          try{await r.collection('connectorRuns').doc(connectorRunId).create({connectorRunId,connector_run_id:connectorRunId,operationId,source,year:config.year,amendment:null,payloadHashes:captured.payloads.map(p=>p.payloadHash),status:'error',createdAt:Timestamp.now()});}
          catch{await recordIntegrationFailure({source,targetId:String(config.year),failureId:digest([connectorRunId,'connector-run-persistence']),failureCode:'CONNECTOR_RUN_PERSISTENCE_FAILED',reason:'contract',connectorRunId});}
          throw captured.error;
        }
        const result=captured.result!,failureReasons=new Set(result.failures.map(item=>item.reason));
        const deferredTargets=result.failures.filter(item=>item.reason==='deferred'),failedTargets=result.failures.filter(item=>item.reason!=='deferred'),onlyDeferred=deferredTargets.length===result.failures.length&&deferredTargets.length>0;
        const status=result.failures.length===0?(result.coveragePartial?'partial':'ok'):result.succeededCodes.length||onlyDeferred?'partial':failureReasons.size===1&&failureReasons.has('not_linked')?'not_linked':'error';
        await Promise.all(runTargets.map(target=>finishFnsWork(fnsWorks.get(target.code)!,result.succeededCodes.includes(target.code)?'complete':deferredTargets.some(item=>item.code===target.code)?'deferred':'failed',connectorRunId)));
        try{await r.collection('connectorRuns').doc(connectorRunId).create({connectorRunId,connector_run_id:connectorRunId,operationId,source,year:config.year,amendment:null,payloadHashes:captured.payloads.map(p=>p.payloadHash),status,targets:targets.length,succeeded:result.succeededCodes.length,failed:failedTargets.length,deferred:deferredTargets.length,failures:failedTargets,deferrals:deferredTargets,retryAfterAt:result.retryAfterAt?Timestamp.fromMillis(result.retryAfterAt):null,createdAt:Timestamp.now()});}
        catch{await recordIntegrationFailure({source,targetId:String(config.year),failureId:digest([connectorRunId,'connector-run-persistence']),failureCode:'CONNECTOR_RUN_PERSISTENCE_FAILED',reason:'contract',connectorRunId,retryAfterAt:result.retryAfterAt});}
        for(const failure of failedTargets)await recordIntegrationFailure({source,targetId:failure.code,failureId:failure.failureId,failureCode:failure.failureCode,reason:failure.reason,connectorRunId,retryAfterAt:result.retryAfterAt});
        for(const deferral of deferredTargets)await recordIntegrationDeferral({source,targetId:deferral.code,failureId:deferral.failureId,failureCode:deferral.failureCode,reason:deferral.reason,connectorRunId,retryAfterAt:result.retryAfterAt});
        let financialRows=result.rows;
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();
          if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta. Execute novamente.');
          const beforeRows=before?.scope===scope&&Array.isArray(before.rows)?before.rows as AmendmentRow[]:[];
          const failed=new Set(result.failures.map(item=>item.code));
          const previousBaseline=new Set<string>(before?.connectorVersion!==FNS_CONNECTOR_VERSION?[]:before?.scope===scope&&Array.isArray(before.baselineCodes)?before.baselineCodes:before?.scope===scope&&before?.status==='ok'?beforeRows.map(row=>row.amendment):[]);
          const {changed,baselineCodes}=sectorMonitorDelta(beforeRows,[...previousBaseline],result.rows,result.succeededCodes);
          const completedTargetCount=targets.filter(target=>baselineCodes.includes(target.code)).length;
          // Public discovery has limited historical coverage; do not alert as a full comparison.
          if(result.coveragePartial)changed.splice(0);
          if(changed.length>400)throw new Error('Mais de 400 alterações setoriais nesta consulta. Revisão necessária.');
          const revision=(Number(before?.revision)||0)+(changed.length?1:0);
          result.rows=result.rows.map(row=>({...row,diagnosticProvenance:{...row.diagnosticProvenance,...(operationId?{operationId}:{}),connectorRunId,evidence:row.diagnosticProvenance?.evidence||[]}}));
          const effectiveRows=result.coveragePartial&&result.succeededCodes.length?mergeFnsSnapshot(beforeRows,result.rows,result.succeededCodes):status==='ok'?result.rows:status==='partial'?[...result.rows,...beforeRows.filter(row=>failed.has(row.amendment))]:beforeRows;
          financialRows=effectiveRows;
          const deferredMessage=deferredTargets.length===1?'1 emenda teve a coleta adiada pelo orçamento interno e continuará na próxima execução; snapshot anterior preservado.':`${deferredTargets.length} emendas tiveram a coleta adiada pelo orçamento interno e continuarão na próxima execução; snapshot anterior preservado.`;
          const message=result.coveragePartial&&result.failures.length===0?`${completedTargetCount} emendas consultadas no portal público FNS; ${effectiveRows.length} propostas vinculadas. Cobertura limitada às propostas FAF do exercício e município; não confirma ausência de repasses nem pagamento.`:onlyDeferred?deferredMessage:status==='ok'?`${result.succeededCodes.length} emendas setoriais consultadas; ${result.rows.length} registros publicados.`:status==='partial'?`${result.succeededCodes.length} emendas atualizadas; ${failedTargets.length} falharam e ${deferredTargets.length} ficaram pendentes; snapshot anterior preservado para as demais.`:status==='not_linked'?'A fonte não pôde ser consultada porque o vínculo oficial necessário ainda não foi publicado.':`Nenhuma das ${targets.length} emendas pôde ser atualizada no FNS (${[...failureReasons].map(reason=>reason==='unavailable'?'portal indisponível ou limite de tempo':reason==='unauthorized'?'acesso público recusado':reason==='not_linked'?'vínculo oficial insuficiente':reason==='deferred'?'continuação pendente por orçamento interno':'contrato da coleta').join('; ')}); snapshot anterior preservado.`;
          if(beforeRows.some(row=>row.id.startsWith('recurso-'))&&before?.connectorVersion!==FNS_CONNECTOR_VERSION)tx.set(ref.collection('legacySnapshots').doc('investsus-token-v1'),{...before,preservedAt:now,replacedBy:FNS_CONNECTOR_VERSION});
          const routingMessage=historicalFnsRouting?' A descoberta utilizou referências do último SIOP recuperado; os vínculos das propostas são verificados no FNS.':'';
          tx.set(ref,{scope,source,year:config.year,revision,rows:effectiveRows,status,message:(result.retryAfterAt?`${message} Limite HTTP 429: novas consultas após ${new Date(result.retryAfterAt).toISOString()}.`:message)+routingMessage,historicalSiopRouting:historicalFnsRouting,baselineCodes,retryAfterAt:result.retryAfterAt?Timestamp.fromMillis(result.retryAfterAt):null,connectorVersion:FNS_CONNECTOR_VERSION,connectorRunId,operationId,targetCount:targets.length,succeededCount:completedTargetCount,failedCount:failedTargets.length,deferredCount:deferredTargets.length,failedTargets,deferredTargets,checkedAt:now,...((status==='ok'||result.failures.length===0)?{successAt:now}:{...(before?.successAt?{successAt:before.successAt}:{})})});
          for(const row of changed){
            const prior=beforeRows.find((old:AmendmentRow)=>old.id===row.id);
            const eventId=publicEventId(scope,source,row,prior,revision);
            const reason=amendmentAlertReason(prior,row);
            if(!isAmendmentChangeAlert({row,reason}))continue;
            tx.create(r.collection('notifications').doc(eventId),{scope,source,createdAt:now,read:false,row,title:reason.title,reason,note:'Registro operacional da fonte setorial. Não confirma pagamento nem crédito em conta.'});
          }
        });
        collected.push(...financialRows);
        await recordLineageStep({name:'amendments.sector.persisted',sourceSystems:[source,'siop'],transformation:'resolve-route-and-normalize-sector-source',transformationVersion:'v1',outputRefs:[ref.path],recordsRead:targets.length,recordsWritten:result.rows.length,status:status==='error'?'error':'ok',warnings:result.failures.length});
      }catch(e){
        const failure=classifySectorMonitorFailure(source,`${config.year}:all`,e);
        await Promise.all([...fnsWorks.values()].map(work=>finishFnsWork(work,failure.reason==='deferred'?'deferred':'failed',connectorRunId)));
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();if(current?.version!==raw.version)return;
          const deferred=failure.reason==='deferred';
          tx.set(ref,{...(before?.scope===scope?before:{}),scope,source,year:config.year,status:deferred?'partial':'error',message:failure.message,connectorRunId,operationId,failedCount:deferred?0:1,deferredCount:deferred?1:0,failedTargets:deferred?[]:[failure],deferredTargets:deferred?[failure]:[],retryAfterAt:rateLimitRetryAfter?Timestamp.fromMillis(rateLimitRetryAfter):before?.retryAfterAt||null,checkedAt:Timestamp.now()});
        });
        await r.collection('connectorRuns').doc(connectorRunId).set({connectorRunId,connector_run_id:connectorRunId,operationId,source,year:config.year,amendment:null,status:failure.reason==='deferred'?'partial':'error',failed:failure.reason==='deferred'?0:1,deferred:failure.reason==='deferred'?1:0,failures:failure.reason==='deferred'?[]:[failure],deferrals:failure.reason==='deferred'?[failure]:[],retryAfterAt:rateLimitRetryAfter?Timestamp.fromMillis(rateLimitRetryAfter):null,createdAt:Timestamp.now()},{merge:true}).catch(()=>{});
        if(failure.reason==='deferred')await recordIntegrationDeferral({source,targetId:failure.code,failureId:failure.failureId,failureCode:failure.failureCode,reason:failure.reason,connectorRunId,retryAfterAt:rateLimitRetryAfter});
        else await recordIntegrationFailure({source,targetId:failure.code,failureId:failure.failureId,failureCode:failure.failureCode,reason:failure.reason,connectorRunId,retryAfterAt:rateLimitRetryAfter});
        await recordLineageStep({name:'amendments.sector.failed',sourceSystems:[source,'siop'],transformation:'resolve-route-and-normalize-sector-source',transformationVersion:'v1',outputRefs:[ref.path],status:'error',warnings:1});
      }finally{if(sourceLock)await releaseSourceRefreshLock(sourceLock,run);}
    }
    progressCompleted=sectorProgressStart+sectorSources.length;
    await publishProgress(config.year,'materialize');
    await persistFinancialFacts(tenant,canonicalizeFinancialFacts(collected),capturedPayloads);
    await recordLineageStep({name:'amendments.financial-facts.persisted',sourceSystems:[...new Set(collected.map(row=>row.source))],transformation:'canonicalize-financial-facts',transformationVersion:'v1',outputRefs:[`${r.path}/financialFacts`],recordsRead:collected.length,status:'ok'});
    await materializeAmendments(tenant,config,scope,String(raw.version||''),run);
    progressCompleted++;
    }
    await publishProgress(null,'programas-transferegov');
    if(options.revalidateSiopAccess)await options.revalidateSiopAccess();
    await syncPrograms(tenant,raw,saved,run);
    progressCompleted++;
  } catch(error) {progressFailed=true;throw error;
  } finally {
    if(progressFailed)await publishProgress(null,'failed','error').catch(()=>{});
    else await publishProgress(null,'complete','complete').catch(()=>{});
    await db.runTransaction(async tx=>{const d=(await tx.get(r)).data();if(d?.run===run)tx.update(r,{lockUntil:Timestamp.fromMillis(0)});});
  }
 });
}
export async function handleAmendments(req:CallableRequest) {
  if(req.data?.action==='collectiveSnapshot')return handleCollectiveSnapshot(req);
  if(req.data?.action==='diagnostics')return handleAmendmentDiagnostics(req);
  const {tenant,owner:authorizedOwner,policyVersion:authorizationVersion}=await authorize(req), action=req.data?.action;
  const clientRequestId=typeof req.data?.clientRequestId==='string'&&/^[a-z0-9-]{8,80}$/i.test(req.data.clientRequestId)?req.data.clientRequestId:undefined;
  const result=await runObservedOperation({tenantId:tenant,module:'amendments',action:String(action||'unknown'),trigger:'callable',actorId:req.auth!.uid,clientRequestId,year:Number.isInteger(Number(req.data?.year||req.data?.filter?.year))?Number(req.data?.year||req.data?.filter?.year):undefined},async()=>{
  if(action==='markNotificationRead'||action==='markAllNotificationsRead'){
    const kind=req.data?.kind;
    if(Object.keys(req.data??{}).some(key=>!['action','tenantId','kind','id','clientRequestId'].includes(key))||
     kind!==undefined&&kind!=='amendments'&&kind!=='programs'||action==='markNotificationRead'&&(kind===undefined||typeof req.data.id!=='string'||!/^[a-f0-9]{64}$/.test(req.data.id)))
      throw new HttpsError('invalid-argument','Marcação inválida.');
    const [snapshot,owner]=await Promise.all([root(tenant).get(),identity(tenant)]),raw=snapshot.data(),config=await monitorConfig(tenant,raw),scopes=notificationScopes(raw,owner,config);
    const revalidate=async(tx:FirebaseFirestore.Transaction)=>{
      const current=await authorize(req,tx);
      if(current.tenant!==tenant||amendmentIdentityFingerprint(current.owner||{})!==amendmentIdentityFingerprint(authorizedOwner||{}))
        throw new HttpsError('aborted','A identidade do gabinete mudou.',{reason:'SCOPE_UNAVAILABLE'});
    };
    if(action==='markNotificationRead'){
      await markIndividualRead(db,tenant,req.auth!.uid,kind,root(tenant).collection(kind==='programs'?'programNotifications':'notifications'),req.data.id,scopes[kind as 'amendments'|'programs'],'scope',revalidate);
      return {version:1,kind,id:req.data.id,read:true};
    }
    await markAllNotificationsRead(root(tenant),req.auth!.uid,scopes,kind,revalidate);
    return {version:1,kind:kind??'all',read:true};
  }
  if(action==='coveragePage'||action==='coveragePdf'){
    const year=req.data.year,filter=coverageFilter(req.data.filter),page=req.data.page??1,expected=req.data.revision;
    if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1||!Number.isInteger(page)||page<1||page>10000||expected!==undefined&&(typeof expected!=='string'||!(/^(?:[a-f0-9]{64}|legacy-\d+)$/.test(expected)))||action==='coveragePdf'&&!expected)throw new HttpsError('invalid-argument','Pedido de cobertura inválido.');
    const load=()=>db.runTransaction(async tx=>{
      const current=await authorize(req,tx),monitor=root(current.tenant),stored=(await tx.get(monitor)).data();
      const scope=await readScope(tx,monitor,current.owner,stored,year);
      if(!scope)throw new HttpsError('failed-precondition','Retrato indisponível para este exercício. Atualize as emendas.');
      if(expected&&scope.revision!==expected)throw new HttpsError('failed-precondition','O retrato mudou. Atualize o diagnóstico de cobertura.',{reason:'COVERAGE_REVISION_CHANGED'});
      const saved=await readSavedCoverage(tx,scope);
      return {...saved,revision:scope.revision,ownerName:typeof current.owner?.name==='string'?current.owner.name:'Gabinete autorizado'};
    },{readOnly:true});
    const saved=await load(),selected=selectCoverage(saved.report,filter);
    if(action==='coveragePage')return {version:1,year,revision:saved.revision,generatedAt:saved.report.generatedAt,readMode:saved.readMode,compatibility:saved.report.compatibility,page,pageSize:20,total:selected.total,issueCount:selected.issues,totalAmendments:saved.report.totalAmendments,items:selected.items.slice((page-1)*20,page*20),general:selected.general,options:selected.options,hasMore:page*20<selected.total};
    const body=coveragePdfBody(saved.report,filter,saved.revision),contentHash=digest([saved.revision,filter,body]),createdAt=new Date().toISOString();
    const output=await renderMandatoBriefPdf({reportId:contentHash,contentHash,createdAt,years:[year],scopeLabel:`Cobertura das emendas - Gabinete de ${saved.ownerName}`,body,notice:'Ausência de informação não equivale a zero. Pendências de propostas e documentos não invalidam indicadores financeiros confirmados. Vínculos coletivos não são parcelas pessoais do parlamentar.'});
    const current=await load();
    if(current.revision!==saved.revision||digest([current.revision,filter,coveragePdfBody(current.report,filter,current.revision)])!==contentHash)throw new HttpsError('failed-precondition','O retrato mudou. Atualize o diagnóstico de cobertura.',{reason:'COVERAGE_REVISION_CHANGED'});
    return {version:1,year,revision:saved.revision,mime:'application/pdf',filename:`cobertura-emendas-${year}.pdf`,base64:Buffer.from(output.bytes).toString('base64'),pages:output.pages,sha256:createHash('sha256').update(output.bytes).digest('hex'),sourceContentHash:contentHash};
  }
  if(action==='searchSummaries'||action==='savedDetail'||action==='savedDashboard'){
    const years:unknown=action==='searchSummaries'?req.data.years:[req.data.filter?.year];
    if(!Array.isArray(years)||!years.length||years.length>40||new Set(years).size!==years.length||
      years.some(y=>!Number.isInteger(y)||y<2009||y>new Date().getFullYear()+1))throw new HttpsError('invalid-argument','Exercícios inválidos.');
    return db.runTransaction(async tx=>{
      const current=await authorize(req,tx),monitor=root(current.tenant),stored=(await tx.get(monitor)).data();
      const scopes=await Promise.all(years.map(year=>readScope(tx,monitor,current.owner,stored,year)));
      if(action==='savedDashboard'){
        const scope=scopes[0];
        if(!scope)return {rows:[],page:1,total:0,hasMore:false,cacheStatus:'miss',generatedAt:null,partial:true,stale:true,sources:[],executiveSummary:compactDashboard(projectMandatoBudgetSummary({year:years[0],authorCode:savedAuthorCode(current.owner,stored,years[0])||'0'},[],false))};
        const recovered=await readPreviousSiopDashboard(tx,scope);
        if(recovered)return recovered;
        const dashboard=await readSavedDashboard(tx,scope);
        if(dashboard)return dashboard;
        // Previous revisions retain their original C05 projection until the next successful update.
        const previous=await readMaterializedAmendments(current.tenant,{enabled:true,year:scope.year,authorCode:scope.code,name:current.owner.name},1,false,undefined,'all',stored?.programScope);
        return {...previous,rows:[],page:1,hasMore:false,revision:'revision' in previous?previous.revision:scope.revision,readMode:'compatibility',executiveSummary:enrichDashboard(compactDashboard(previous.executiveSummary),scope.meta.generatedAt!,scope.revision,scope.dashboardObservations)};
      }
      if(action==='savedDetail')return readSavedDetail(tx,scopes[0],String(req.data.amendment),req.data.revision,stored?.programScope);
      const result=await searchSaved(tx,scopes.filter(s=>s!==null),searchFilters(req.data.filter),req.data.page??1,stored?.programScope);
      const missing=years.filter((_,i)=>!scopes[i]);
      return {...result,budget:missing.length?null:result.budget,snapshots:[...result.snapshots,...missing.map(year=>({year,cacheStatus:'miss',partial:true,stale:true,generatedAt:null,sources:[]}))]};
    },{readOnly:true});
  }
  if(req.data.savedOnly===true && (action==='context'||action==='trackedList')){
    return db.runTransaction(async tx=>{
      const current=await authorize(req,tx), owner=current.owner, monitor=root(current.tenant);
      if(!owner || owner.source!=='camara' || !owner.id)throw new HttpsError('failed-precondition','Selecione o parlamentar no cadastro do gabinete.');
      const [snapshot]=await tx.getAll(monitor,{fieldMask:['identityFingerprint','activeScopes']});
      const stored=snapshot.data(), authors=new Map<number,string>();
      for(const entry of Array.isArray(stored?.activeScopes)?stored.activeScopes:[]){
        if(!Number.isInteger(entry?.year))continue;
        const code=savedAuthorCode(owner,stored,entry.year);
        if(code)authors.set(entry.year,code);
      }
      if(action==='context'){
        const years=[...authors.keys()].sort((a,b)=>b-a);
        // A new monitor can request its first collection. Sync validates the mandate.
        if(!years.length)years.push(new Date().getFullYear());
        return {name:owner.name,years,identityKey:digest([owner.source,owner.id,owner.budgetAuthorCode||''])};
      }
      if(!authors.size)return {items:[],unavailableYears:[]};
      const tracked=await tx.get(monitor.collection('trackedAmendments').where('active','==',true).select('authorCode','year'));
      const items=tracked.docs.filter(d=>{
        const year=d.get('year'), author=authors.get(year);
        return author && d.get('authorCode')===author && /^\d{12}$/.test(d.id) && d.id.startsWith(String(year)+author);
      }).map(d=>({amendment:d.id}));
      return {items,unavailableYears:[]};
    },{readOnly:true});
  }
  if(action==='context'){try{const owner=await identity(tenant);return {...await mandateContext(tenant),identityKey:digest([owner.source,owner.id,owner.budgetAuthorCode||''])};}catch(e){throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Histórico indisponível.');}}
  if(action==='refreshProgress'){const raw=(await root(tenant).get()).data();return {refreshing:raw?.lockUntil?.toMillis?.()>Date.now(),progress:publicRefreshProgress(raw)};}
  if(action==='trackedList'){
    const owner=await identity(tenant),mandates=await mandateContext(tenant);
    const resolved=await Promise.allSettled(mandates.years.map(async year=>[year,(await scopedAuthor(tenant,year)).authorCode] as const));
    const available=resolved.flatMap(result=>result.status==='fulfilled'?[result.value]:[]);
    const unavailableYears=mandates.years.filter((_,index)=>resolved[index].status==='rejected');
    return trackedAmendments(root(tenant),new Map(available),unavailableYears);
  }
  if(action==='dossierTracking'||action==='trackedPage'||action==='trackedSummary'||action==='trackedOperation'){
    const forAmendment=action==='dossierTracking'||action==='trackedOperation';
    const code=req.data.amendment;
    if(forAmendment&&(typeof code!=='string'||!/^\d{12}$/.test(code)))throw new HttpsError('invalid-argument','Código completo da emenda inválido.');
    const year=forAmendment?Number(code.slice(0,4)):req.data.year;
    if(typeof year!=='number'||!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1)
      throw new HttpsError('invalid-argument','Exercício da emenda inválido.');
    return db.runTransaction(async tx=>{
      const {tenant:authorizedTenant,owner}=await authorize(req,tx);
      const monitor=root(authorizedTenant);
      const [stored]=await tx.getAll(monitor,{fieldMask:['identityFingerprint','activeScopes']});
      const scope=verifiedAmendmentAuthorScope(owner,stored.data(),year);
      if(!scope)throw new HttpsError('failed-precondition','Autoria indisponível para o exercício.',{reason:'SCOPE_UNAVAILABLE'});
      if(action==='trackedSummary')return trackedSummary(tx,monitor,year,scope.authorCode);
      if(action==='trackedPage')return trackedPage(tx,monitor,year,scope.authorCode,req.data.after);
      trackedAmendmentCode(code,year,scope.authorCode);
      if(action==='trackedOperation')return inspectTrackedOperation(tx,monitor,code,req.auth!.uid,scope.identityFingerprint,req.data.operationId);
      return readDossierTracking(tx,monitor,code,year,scope.authorCode);
    },{readOnly:true});
  }
  if(['trackAmendment','updateTrackedAmendment','moveTrackedAmendment','trackedNotes','trackedHistory','addTrackedNote','updateTrackedNote','deleteTrackedNote'].includes(action)){
    const code=String(req.data.amendment||''),year=Number(code.slice(0,4));
    let author:Awaited<ReturnType<typeof clientAuthor>>;
    const parent=root(tenant);
    const savedTrackingScope=action==='trackAmendment'
      ?verifiedAmendmentAuthorScope(authorizedOwner,(await parent.get()).data(),year):null;
    try{author=savedTrackingScope
      ?{name:savedTrackingScope.ownerName,authorCode:savedTrackingScope.authorCode,year}
      :await clientAuthor(authorizedOwner,year);}
    catch(e){throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Parlamentar não confirmado.');}
    trackedAmendmentCode(code,year,author.authorCode);
    const identityFingerprint=amendmentIdentityFingerprint(authorizedOwner||{});
    const authorizeTracking=async(tx:FirebaseFirestore.Transaction)=>{
      const current=await authorize(req,tx);
      if(current.tenant!==tenant||amendmentIdentityFingerprint(current.owner||{})!==identityFingerprint)
        throw new HttpsError('aborted','A identidade do gabinete mudou. Atualize antes de continuar.',{reason:'SCOPE_UNAVAILABLE'});
      if(savedTrackingScope){
        const stored=await tx.get(parent),scope=verifiedAmendmentAuthorScope(current.owner,stored.data(),year);
        if(!scope||scope.authorCode!==savedTrackingScope.authorCode||scope.sourceScope!==savedTrackingScope.sourceScope)
          throw new HttpsError('aborted','A autoria do retrato mudou. Recarregue o acompanhamento.',{reason:'SCOPE_UNAVAILABLE'});
      }
    };
    if(action==='trackedNotes')return trackedNotes(parent,code,year,author.authorCode,req.data.after,authorizeTracking);
    if(action==='trackedHistory')return trackedHistory(parent,code,year,author.authorCode,req.data.after,authorizeTracking);
    const profile=(await db.collection('users').doc(req.auth!.uid).get()).data();
    const operationId=action==='addTrackedNote'?undefined:trackedOperationId(req.data.operationId,req.data.expectedRevision);
    const actor={id:req.auth!.uid,name:String(profile?.name||profile?.displayName||req.auth!.token.name||'Usuário do mandato').slice(0,100),operationId,identityFingerprint,
      authorize:authorizeTracking};
    if(action==='trackAmendment'){
      if(typeof req.data.active!=='boolean')throw new HttpsError('invalid-argument','Informe se a emenda deve ser acompanhada.');
      return setTrackedAmendment(parent,code,year,author.authorCode,req.data.active,actor,trackedExpectedRevision(req.data.expectedRevision));
    }
    if(action==='updateTrackedAmendment')return updateTrackedAmendment(parent,code,year,author.authorCode,trackedFields(req.data.fields),actor,trackedExpectedRevision(req.data.expectedRevision));
    if(action==='moveTrackedAmendment')return moveTrackedAmendment(parent,code,year,author.authorCode,trackedStage(req.data.stage),actor,trackedExpectedRevision(req.data.expectedRevision));
    if(action==='updateTrackedNote'||action==='deleteTrackedNote')return changeTrackedNote(parent,code,year,author.authorCode,String(req.data.noteId||''),action==='deleteTrackedNote'?null:trackedNoteText(req.data.text),trackedExpectedRevision(req.data.expectedRevision)!,actor);
    return addTrackedNote(parent,code,year,author.authorCode,trackedNoteText(req.data.text),String(req.data.noteId||''),actor);
  }
  if(action==='housePosition'){
    const year=Number(req.data.year),executionYear=new Date().getFullYear();
    if(!Number.isInteger(year)||year<2009||year>executionYear)throw new HttpsError('invalid-argument','Exercício inválido para a comparação da Câmara.');
    const identityBefore=digest((await db.collection('tenants').doc(tenant).get()).data()?.parliamentarian??null);
    let result;
    try{
      const author=await cachedSearchAuthor(tenant,year);
      const quota=year===executionYear?await confirmedIndividualQuota(tenant,year,author.authorCode).catch(()=>null):null;
      result={...await housePosition(year,executionYear,author.authorCode,quota?.amount??0),quotaGeneratedAt:quota?.generatedAt??null};
    }catch(error){result=unavailableHousePosition(year,executionYear,error instanceof Error?error.message:'Comparação da Câmara indisponível.');}
    await authorize(req);
    if(identityBefore!==digest((await db.collection('tenants').doc(tenant).get()).data()?.parliamentarian??null))
      throw new HttpsError('failed-precondition','A identidade do gabinete mudou durante a comparação. Consulte novamente.');
    return result;
  }
  if(action==='beneficiaryProfile'){
    const cnpj=normalizeCnpj(req.data.cnpj),year=Number(req.data.year);
    if(!/^\d{14}$/.test(cnpj)||!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1)
      throw new HttpsError('invalid-argument','Informe um CNPJ de 14 dígitos e um exercício válido.');
    const author=await cachedSearchAuthor(tenant,year);
    const parent=root(tenant);
    let scope=parent.collection('scopes').doc(amendmentScopeHash(year,author.authorCode));
    let metadata=(await scope.get()).data();
    if(!metadata){
      const legacy=parent.collection('scopes').doc(amendmentScopeHash(year,author.authorCode,1));
      const previous=(await legacy.get()).data();
      if(previous?.schemaVersion===1){scope=legacy;metadata=previous;}
    }
    if(metadata&&(metadata.year!==year||metadata.authorCode!==author.authorCode))
      throw new HttpsError('failed-precondition','Escopo da consulta não corresponde ao parlamentar.');
    const scopeGeneratedAt=metadata?.generatedAt?.toDate?.().toISOString()||null;
    const rows=metadata?await cachedBeneficiaryScopeRows(tenant,year,author.authorCode,scope.path,
      JSON.stringify([scopeGeneratedAt,metadata.contentHash||null,metadata.cacheStatus||null]),async()=>{
        const docs=await scope.collection('amendments').get();
        return docs.docs.filter(doc=>doc.data().active!==false).map(doc=>doc.data().row as Unified).filter(Boolean);
      }):[];
    const scopePartial=!metadata||metadata.cacheStatus!=='fresh'||Object.values(metadata.sourceStatuses||{}).some(status=>status!=='ok');
    const amendments=matchingBeneficiaryAmendments(rows,cnpj,year,author.authorCode);
    const company=await companyProfileForTenant(parent,cnpj);
    return {cnpj,year,amendments,
      summary:beneficiaryFinancialSummary(rows,cnpj,year,author.authorCode,scopePartial),
      modalSummary:cachedBeneficiaryFinancial(tenant,metadata?JSON.stringify([scopeGeneratedAt,metadata.contentHash||null,metadata.cacheStatus||null]):null,rows,cnpj,year,author.authorCode,scopePartial),
      company:company.profile,companyStatus:company.status,companyMessage:company.message,
      scopeStatus:metadata?'materialized':'not_collected',scopePartial,scopeGeneratedAt};
  }
  if(action==='notificationPage'){
    const [snapshot,owner]=await Promise.all([root(tenant).get(),identity(tenant)]);
    const raw=snapshot.data(),config=await monitorConfig(tenant,raw);
    return notificationPage(root(tenant),req.auth!.uid,notificationScopes(raw,owner,config),req.data.kind,req.data.after);
  }
  if(action==='programAlerts')return programAlertsState(tenant,req.auth!.uid,String(req.data.periodStart||''),String(req.data.periodEnd||''));
  if(action==='programDetails'){
    const sourceId=String(req.data.sourceId||''),code=String(req.data.code||''),notificationId=String(req.data.programNotificationId||'');
    if(!/^\d{1,20}$/.test(sourceId)||!/^\d{8,20}$/.test(code))throw new HttpsError('invalid-argument','Programa inválido.');
    if(notificationId&&!/^[a-f0-9]{64}$/.test(notificationId))throw new HttpsError('invalid-argument','Alerta de programa inválido.');
    const r=root(tenant);
    async function linkedProgram(){
      const [monitor,snapshot]=await Promise.all([r.get(),r.collection('sources').doc('programas-transferegov').get()]);
      const raw=monitor.data(),source=snapshot.data();
      if(source?.scope===raw?.programScope&&containsTransferProgram(source?.rows,sourceId,code))return true;
      if(!notificationId)return false;
      const notice=(await r.collection('programNotifications').doc(notificationId).get()).data();
      return notice?.scope===raw?.programScope&&containsTransferProgram(notice?.program?[notice.program]:[],sourceId,code);
    }
    if(!await linkedProgram())throw new HttpsError('permission-denied','Programa fora da baseline monitorada deste cliente.');
    try{
      const details=await transferProgramDetails(sourceId,code);
      await authorize(req);
      if(!await linkedProgram())throw new HttpsError('permission-denied','O vínculo do programa mudou durante a consulta.');
      await recordLineageStep({name:'amendments.program-details.returned',sourceSystems:['transferegov'],transformation:'normalize-transfer-program-details',transformationVersion:'v1',outputRefs:['callable-response'],recordsRead:1,status:'ok'});
      return details;
    }catch(e){if(e instanceof HttpsError)throw e;throw new HttpsError('unavailable',e instanceof Error?e.message:'Detalhes do programa indisponíveis.');}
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
      const stored=(await root(tenant).get()).data(),saved=await monitorConfig(tenant,stored,req.auth!.uid);
      let rows=result.rows;
      const owner=await identity(tenant);rows=await addExplicitProgramMatches(rows,year,owner.name||String(saved.name||''));
      try{const own=await scopedAuthor(tenant,year);rows=matchTransferPrograms(rows,await siop({...saved,...own,enabled:false} as MonitorConfig));}catch{}
      const response={...result,rows,uf:ownUf,geographicScope,scopeLabel:geographicScope==='own'?ownUf:geographicScope==='all'?'Brasil':requestedStates.join(', ')};
      await recordLineageStep({name:'amendments.programs.returned',sourceSystems:['transferegov','siop'],transformation:'filter-and-match-transfer-programs',transformationVersion:'v1',outputRefs:['callable-response'],recordsRead:rows.length,status:'ok'});
      return response;
    }catch(e){throw new HttpsError('unavailable',e instanceof Error?e.message:'Catálogo de programas indisponível.');}
  }
  if(['authors','unifiedSearch','unifiedDetails','rawPayload','executionDocument','collectiveSearch','collectiveDocuments','collectiveExecutionDocument'].includes(action)) {
    const v=req.data.filter||{}, year=Number(v.year||req.data.year),page=Number(v.page||1);
    if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1||!Number.isInteger(page)||page<1||page>10000)throw new HttpsError('invalid-argument','Ano ou página inválida.');
    let programKey='all';try{programKey=validateAmendmentProgramKey(v.programKey,year);}catch{throw new HttpsError('invalid-argument','Filtro de programa inválido para este exercício.');}
    const stored=(await root(tenant).get()).data(), saved=await monitorConfig(tenant,stored,req.auth!.uid,
      ['executionDocument','collectiveExecutionDocument'].includes(action));
    if(v.all===true)throw new HttpsError('permission-denied','A consulta está limitada ao parlamentar deste cliente.');
    const own=action==='authors'?{name:'',authorCode:'',year}:action==='unifiedSearch'?await cachedSearchAuthor(tenant,year):await scopedAuthor(tenant,year);
    const config:MonitorConfig={...saved,...own,enabled:false};
    if(config.name.length>120||!/^\d{0,8}$/.test(config.authorCode))throw new HttpsError('invalid-argument','Autor inválido.');
    try {
      if(action==='authors')return await authorCatalog(year);
      if(action==='collectiveSearch'){
        const selected=typeof v.amendment==='string'&&new RegExp(`^${year}\\d{8}$`).test(v.amendment)?v.amendment:undefined;
        if(v.amendment!==undefined&&!selected)throw new HttpsError('invalid-argument','Código de emenda coletiva inválido.');
        return await collectiveSearch(config,true,paymentDateCache(tenant,config,String(stored?.version||'')),selected);
      }
      if(action==='collectiveDocuments'||action==='collectiveExecutionDocument'){
        const code=String(req.data.amendment||'');if(!new RegExp(`^${year}\\d{8}$`).test(code))throw new Error('Código completo da emenda coletiva inválido.');
        return action==='collectiveDocuments'?await collectiveDocuments(config,code,page):await collectiveDocumentDetail(config,code,String(req.data.document||''),page);
      }
      if(action==='rawPayload'){
        const code=String(req.data.amendment||''),rawId=String(req.data.rawId||'');
        if(!new RegExp(`^${year}\\d{8}$`).test(code)||!validAmendmentRawId(rawId))throw new Error('Referência bruta inválida.');
        assertClientAmendment(code,year,config.authorCode);
        const ref=root(tenant).collection('rawPayloads').doc(rawId),meta=(await ref.get()).data();
        if(!meta||typeof meta.connectorRunId!=='string')throw new Error('Payload não encontrado.');
        const run=(await root(tenant).collection('connectorRuns').doc(meta.connectorRunId).get()).data();
        if(run?.amendment!==code&&!(Array.isArray(run?.amendments)&&run.amendments.includes(code)))throw new Error('Payload não pertence a este dossiê.');
        const chunks=await ref.collection('parts').orderBy('index').get();
        const encoded=chunks.docs.map(d=>String(d.data().data||'')).join('');
        if(chunks.size!==meta.parts||encoded.length>8_000_000)throw new Error('Payload incompleto ou acima do limite de visualização.');
        const payload=Buffer.from(encoded,'base64').toString('utf8');
        if(!sourcePayloadHashMatches(payload,meta.payloadHash))throw new Error('Hash do payload não confere.');
        return {source:meta.source,url:meta.url,payloadHash:meta.payloadHash,payload};
      }
      if(action==='unifiedDetails'||action==='executionDocument'){
        const code=String(req.data.amendment||'');if(!new RegExp(`^${year}\\d{8}$`).test(code))throw new Error('Não há código completo confirmado para cruzar esta emenda.');
        assertClientAmendment(code,year,config.authorCode);
        if(action==='executionDocument'){
          const sourceScope=digest([config.name,config.year,config.authorCode]);
          const sourceDocs=await Promise.all([`${year}-transparencia`,'transparencia'].map(id=>root(tenant).collection('sources').doc(id).get()));
          const publicSnapshot=sourceDocs.map(doc=>doc.data()).find(data=>data?.source==='transparencia'&&data.year===year&&data.scope===sourceScope&&Array.isArray(data.rows));
          return await executionDocument(config,code,String(req.data.document||''),publicSnapshot?.rows);
        }
        const fnasScope=digest([config.name,config.year,config.authorCode]);
        const fnasSources=await Promise.all([`${year}-fnas`,'fnas'].map(id=>root(tenant).collection('sources').doc(id).get()));
        const fnasSnapshot=fnasSources.map(snapshot=>selectFnasSnapshot(snapshot.data(),fnasScope,year,code)).find(Boolean)||null;
        const discretionaryDocs=await Promise.all([`${year}-discricionarias`,'discricionarias'].map(id=>root(tenant).collection('sources').doc(id).get()));
        const found=discretionaryDocs.map(doc=>doc.data()).find(data=>data?.source==='discricionarias' && data.scope===fnasScope && data.year===year);
        const discretionary=found?{status:String(found.status || 'unavailable'),message:String(found.message || ''),
          rows:(Array.isArray(found.rows)?found.rows:[]).filter((row:AmendmentRow)=>row.source==='discricionarias' && row.amendment===code && row.year===year)}:null;
        const result=await unifiedDetails(config,code,fnasSnapshot,discretionary);
        const connectorRunId=randomUUID();
        const formattedCode=`${code.slice(0,4)}.${code.slice(4,8)}.${code.slice(8)}`;
        const relevantPayloads=result.rawPayloads.filter(p=>{
          const source=payloadSource(p.url);
          if(source==='siop')return siopPayloadIncludesAmendment(p.payload,code);
          return source==='obrasgov'||['investsus-fns','estruturasuas','simec-fnde'].includes(source)||p.url.includes(code)||p.url.includes(formattedCode)||p.payload.includes(code)||p.payload.includes(formattedCode);
        });
        const provenance=await persistRawPayloads(tenant,connectorRunId,relevantPayloads);
        if(fnasSnapshot?.connectorRunId&&fnasSnapshot.rows.length){
          const fnasRun=(await root(tenant).collection('connectorRuns').doc(fnasSnapshot.connectorRunId).get()).data();
          if(fnasRun?.source==='fnas'&&Array.isArray(fnasRun.amendments)&&fnasRun.amendments.includes(code)){
            const refs=await Promise.all([0,1].map(index=>root(tenant).collection('rawPayloads').doc(`${fnasSnapshot.connectorRunId}-${index}`).get()));
            for(const ref of refs){const data=ref.data();if(data?.source==='fnas'&&data.connectorRunId===fnasSnapshot.connectorRunId)provenance.push({connectorRunId:fnasSnapshot.connectorRunId,payloadHash:String(data.payloadHash),source:'fnas',url:String(data.url),rawId:ref.id});}
          }
        }
        await root(tenant).collection('connectorRuns').doc(connectorRunId).create({connectorRunId,connector_run_id:connectorRunId,source:'unified-details',year,amendment:code,payloadHashes:provenance.map(p=>p.payloadHash),status:'ok',createdAt:Timestamp.now()});
        await persistFinancialFacts(tenant,result.financialFacts,relevantPayloads);
        await persistCanonicalDossier(tenant,code,result.dossier,result.financialFacts.map(f=>f.factId),provenance);
        await recordLineageStep({name:'amendments.dossier.persisted',sourceSystems:[...new Set(provenance.map(item=>item.source))],inputRefs:provenance.map(item=>item.payloadHash),transformation:'build-canonical-amendment-dossier',transformationVersion:'v1',outputRefs:[`${root(tenant).path}/canonicalAmendments/${code}`,`${root(tenant).path}/financialFacts`],recordsRead:provenance.length,recordsWritten:1+result.financialFacts.length,status:'ok'});
        const {rawPayloads:_,...publicResult}=result;
        return {...publicResult,provenance};
      }
      if(!v.all&&config.name.length<3)throw new Error('Selecione um parlamentar.');
      const result=await readMaterializedAmendments(tenant,config,page,v.onlyPaid===true,stored?.lockUntil?.toMillis?.(),programKey,stored?.programScope);
      await recordLineageStep({name:'amendments.search.returned',sourceSystems:result.sources.map(source=>source.source),transformation:'read-materialized-amendments',transformationVersion:'v2-program-filter',outputRefs:['callable-response'],recordsRead:result.rows.length,status:result.partial?'error':'ok',warnings:result.sources.filter(source=>source.status!=='ok').length});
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
    const v=req.data.values || {};
    if(v.sourceMode!=='enriched'&&v.sourceMode!=='public')throw new HttpsError('invalid-argument','Escolha coleta pública ou complemento autenticado.');
    if(v.sourceMode==='public'){
      await db.runTransaction(async tx=>{
        const ref=root(tenant),raw=(await tx.get(ref)).data();
        if((raw?.version||'')!==(req.data.version||''))throw new HttpsError('aborted','Configuração alterada. Recarregue.');
        if(raw?.lockUntil?.toMillis()>Date.now())throw new HttpsError('aborted','Aguarde a consulta em andamento.');
        tx.set(ref,{sourceMode:'public',publicMonitoring:true,enabled:true,version:randomUUID(),updatedAt:Timestamp.now(),updatedBy:req.auth!.uid},{merge:true});
      });
      return state(tenant,req.auth!.uid);
    }
    const mandates=await mandateContext(tenant);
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
      if((raw?.siopCredentialScope==='user'||authorizationVersion===2) &&
          ['siopToken','siopCpf','siopPassword','clear_siopToken','clear_siopLogin'].some(key=>v[key]!==undefined))
        throw new HttpsError('invalid-argument','Configure o acesso SIOP na sua credencial pessoal.');
      const config:MonitorConfig={name,year,authorCode,enabled:true,monitorAllYears:true};
      const protectedKeys: Array<'portalKey'|'siopToken'> = raw?.siopCredentialScope==='user'||authorizationVersion===2?['portalKey']:['portalKey','siopToken'];
      for(const k of protectedKeys){const input=v[k];if(input!==undefined&&(typeof input!=='string'||input.length>12000))throw new HttpsError('invalid-argument','Credencial inválida.');config[k]=input?.trim()||old[k]||'';if(v[`clear_${k}`]===true)config[k]='';}
      if(raw?.siopCredentialScope!=='user'&&authorizationVersion!==2){
        try { Object.assign(config,siopCredentials(v,old)); } catch(e) { throw new HttpsError('invalid-argument',e instanceof Error?e.message:'Credencial inválida.'); }
      }
      if(v.sectorAccess!==undefined&&(!v.sectorAccess||typeof v.sectorAccess!=='object'||Array.isArray(v.sectorAccess)))throw new HttpsError('invalid-argument','Acesso setorial inválido.');
      config.sectorAccess={};
      for(const source of ['estruturasuas','simec-fnde'] as SectorSource[]){
        const input=v.sectorAccess?.[source]||{},previous=old.sectorAccess?.[source];
        try{config.sectorAccess[source]=validateSectorAccess(source,input,previous);}catch(e){throw new HttpsError('invalid-argument',e instanceof Error?e.message:'Acesso setorial inválido.');}
      }
      const version=randomUUID();
      const siopGraphqlCredential={revision:version,state:hasSiopAccess(config)?'configured':'not_configured'};
      tx.set(root(tenant),{sourceMode:'enriched',publicMonitoring:true,encrypted:seal(config,tenant),enabled:config.enabled,version,siopGraphqlCredential,updatedAt:Timestamp.now(),updatedBy:req.auth!.uid},{merge:true});
    });
  } else if(action==='sync') {
    const requestedYear=req.data.year===undefined?undefined:Number(req.data.year);
    if(requestedYear!==undefined){
      if(!Number.isInteger(requestedYear))throw new HttpsError('invalid-argument','Ano inválido.');
      try{const [owner,snapshot]=await Promise.all([identity(tenant),root(tenant).get()]);const raw=snapshot.data();await confirmedSyncAuthor(owner,raw,await monitorConfig(tenant,raw,req.auth!.uid),requestedYear);}
      catch(e){throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Parlamentar não confirmado.');}
    }
    try{await syncAmendments(tenant,requestedYear,{forceFnsRefresh:true,forceSourceRefresh:true,actorUid:req.auth!.uid,revalidateSiopAccess:async()=>{await authorize(req);}});}
    catch(error){if(!(error instanceof HttpsError&&error.code==='aborted'&&/Já existe uma consulta em andamento/.test(error.message)))throw error;}
  }
  else if(action==='readAll') {
    const selectedKind=req.data?.kind;
    if(selectedKind!==undefined&&selectedKind!=='amendments'&&selectedKind!=='programs')throw new HttpsError('invalid-argument','Categoria de alerta inválida.');
    const [snapshot,owner]=await Promise.all([root(tenant).get(),identity(tenant)]);
    const raw=snapshot.data(),config=await monitorConfig(tenant,raw);
    await markAllNotificationsRead(root(tenant),req.auth!.uid,notificationScopes(raw,owner,config),selectedKind);
  }
  else if(action==='readProgram') {
    const id=String(req.data.id||'');if(!/^[a-f0-9]{64}$/.test(id))throw new HttpsError('invalid-argument','Alerta inválido.');
    const [snapshot,owner]=await Promise.all([root(tenant).get(),identity(tenant)]);
    const raw=snapshot.data(),config=await monitorConfig(tenant,raw);
    await markIndividualRead(db,tenant,req.auth!.uid,'programs',root(tenant).collection('programNotifications'),id,notificationScopes(raw,owner,config).programs);
  }
  else if(action==='read') {
    const id=String(req.data.id||'');if(!/^[a-f0-9]{64}$/.test(id))throw new HttpsError('invalid-argument','Alerta inválido.');
    const [snapshot,owner]=await Promise.all([root(tenant).get(),identity(tenant)]);
    const raw=snapshot.data(),config=await monitorConfig(tenant,raw);
    await markIndividualRead(db,tenant,req.auth!.uid,'amendments',root(tenant).collection('notifications'),id,notificationScopes(raw,owner,config).amendments);
  } else if(action!=='state')throw new HttpsError('invalid-argument','Ação inválida.');
  if(action==='sync')await authorize(req);
  return state(tenant,req.auth!.uid);
  });
  // Read responses must not outlive revocation or a cabinet policy transition. Writes authorize at their commit.
  if(!trackingWrites.has(String(action))&&!['save','sync','readAll','readProgram','read'].includes(String(action))){
    const current=await authorize(req);
    if(current.tenant!==tenant||amendmentIdentityFingerprint(current.owner||{})!==amendmentIdentityFingerprint(authorizedOwner||{}))
      throw new HttpsError('aborted','A identidade do gabinete mudou. Atualize antes de continuar.',{reason:'SCOPE_UNAVAILABLE'});
  }
  return result;
}
export const manageAmendments=onCall({...options,cors:true,invoker:'private'},handleAmendments);
export const pollAmendments=onSchedule({...options,memory:'1GiB',schedule:'every 60 minutes',timeZone:'America/Sao_Paulo',retryCount:0},async()=>{
  assertCredentialFirestoreProject(db);
  const monitors=await db.collection('amendmentMonitors').get();
  for(const doc of monitors.docs){
    if(!doc.data().encrypted&&!doc.data().publicMonitoring)continue;
    const tenant=(await db.collection('tenants').doc(doc.id).get()).data();
    if(tenant?.status!=='active')continue;
    try{await syncAmendments(doc.id);}catch{console.warn('Amendment sync pending for tenant',doc.id);}
  }
});
