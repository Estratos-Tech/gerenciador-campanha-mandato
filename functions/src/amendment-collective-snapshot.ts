import {authorizeMandatoLegacyBoundary,mandatoAuthorizationError} from './mandato-authorization';
import {getFirestore,type DocumentReference} from 'firebase-admin/firestore';
import {HttpsError,type CallableRequest} from 'firebase-functions/v2/https';
import {createHash} from 'node:crypto';
import {amendmentScopeHash,amendmentIdentityFingerprint} from './amendment-cache';
import {diagnosticAuthor,semanticDiagnosticContent} from './amendment-diagnostics';
import type {AmendmentRow} from './amendments-core';
import {runObservedOperation,recordLineageStep} from './observability';
import {isMandatoPlatformAdmin} from './mandato-access';
const supported=new Set(['RP3','RP5','RP7','RP8','RP9']);
const stamp=(value:any)=>value?.toDate?.().toISOString?.()||null;
/** Reads only the source position inside the authorized materialized year/author scope. */
export async function readCollectiveSnapshot(parent:DocumentReference,owner:any,monitor:any,year:number){
 const authorCode=diagnosticAuthor(owner,monitor,year);
 let scope=parent.collection('scopes').doc(amendmentScopeHash(year,authorCode)),meta=(await scope.get()).data();
 if(!meta){scope=parent.collection('scopes').doc(amendmentScopeHash(year,authorCode,1));meta=(await scope.get()).data();}
 if(meta&&(meta.year!==year||meta.authorCode!==authorCode))throw new HttpsError('permission-denied','Retrato de outro escopo.');
 const source=meta?(await scope.collection('sources').doc('coletivas').get()).data():undefined;
 const missing={snapshotVersion:1,year,authorCode,rows:[],partial:true,cacheStatus:'miss',sources:[{source:'coletivas',status:'never_checked',message:'Nenhum retrato coletivo utilizável está salvo para este exercício. Ausência não equivale a zero.'}],checkedAt:null,contentHash:null};
 if(!source||!Array.isArray(source.normalizedRows)||!source.contentHash)return missing;
 const records=source.normalizedRows as AmendmentRow[],actualHash=createHash('sha256').update(JSON.stringify(semanticDiagnosticContent(records))).digest('hex');
 if(actualHash!==source.contentHash||records.some(row=>!new RegExp(`^${year}\\d{8}$`).test(row.amendment)||row.year!==undefined&&row.year!==year))throw new HttpsError('failed-precondition','Integridade ou exercício do retrato coletivo não corresponde ao escopo.');
 if(!records.length&&!['ok','empty'].includes(source.status))return missing;
 const rows=records.filter(row=>supported.has(row.rp||'')).map(row=>({id:row.id,amendment:row.amendment,type:row.rp!,author:'',beneficiary:row.beneficiary||'',beneficiaryDocument:row.beneficiaryDocument,municipality:row.municipality||'',uf:row.uf||'',reference:'',budgetUnit:row.budgetUnit||'',relationship:'Vínculo coletivo preservado no retrato',indicated:typeof row.beneficiaryAmount==='number'?row.beneficiaryAmount:null,committed:typeof row.committed==='number'?row.committed:null,paid:typeof row.paid==='number'?row.paid:null,source:'coletivas',date:row.date||'',normalizedRecord:{...row,unclassifiedPublishedAmount:row.amount,amount:null,payment:false}}));
 // amount in old collective monitors may be indicated OR paid+remains: it is never promoted.
 return {snapshotVersion:1,year,authorCode,rows,partial:true,cacheStatus:rows.length||['ok','empty'].includes(source.status)?'partial':'miss',sources:[{source:'coletivas',status:source.status||'partial',message:'Retrato coletivo salvo. Campos não preservados na normalização permanecem não informados; valores institucionais não são parcela pessoal.'}],checkedAt:stamp(source.checkedAt),sourcePublishedAt:source.sourcePublishedAt||null,contentHash:actualHash};
}
export async function handleCollectiveSnapshot(req:CallableRequest){
 if(!req.auth)throw new HttpsError('unauthenticated','Entre no sistema.');
 const tenantId=String(req.data?.tenantId||''),year=Number(req.data?.filter?.year||req.data?.year);
 if(!/^[\w-]{1,100}$/.test(tenantId)||!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1)throw new HttpsError('invalid-argument','Cliente ou exercício inválido.');
 const db=getFirestore(),[profile,tenant,monitor]=await Promise.all([db.collection('users').doc(req.auth.uid).get(),db.collection('tenants').doc(tenantId).get(),db.collection('amendmentMonitors').doc(tenantId).get()]);
 const p=profile.data(),t=tenant.data();
 let managed=false;try{managed=!!await db.runTransaction(tx=>authorizeMandatoLegacyBoundary(db,tx,req.auth!.uid,tenantId,'orcamento.emendas.read'),{readOnly:true});}catch(error){mandatoAuthorizationError(error);}
 if(!managed&&(!p?.active||p.role!=='admin'||p.accessScope==='territory_agenda'||(!isMandatoPlatformAdmin(p)&&p.tenantId!==tenantId)||t?.status!=='active'))throw new HttpsError('permission-denied','Cliente não autorizado.');
 const result=await runObservedOperation({tenantId,module:'amendments',action:'collectiveSnapshot',trigger:'callable',actorId:req.auth.uid,year},async()=>{const result=await readCollectiveSnapshot(db.collection('amendmentMonitors').doc(tenantId),t?.parliamentarian,monitor.data(),year);await recordLineageStep({name:'collective-materialized-read',sourceSystems:['coletivas'],transformation:'read-materialized-collective-snapshot',transformationVersion:'collective-snapshot-v1',recordsRead:result.rows.length,recordsWritten:0,status:'ok',warnings:result.cacheStatus==='miss'?1:0});return result;});
 try{const current=await db.runTransaction(tx=>authorizeMandatoLegacyBoundary(db,tx,req.auth!.uid,tenantId,'orcamento.emendas.read'),{readOnly:true});
  if(current&&amendmentIdentityFingerprint(current.tenant.parliamentarian||{})!==amendmentIdentityFingerprint(t?.parliamentarian||{}))
   throw new HttpsError('aborted','A identidade do gabinete mudou. Atualize antes de continuar.',{reason:'SCOPE_UNAVAILABLE'});
 }catch(error){mandatoAuthorizationError(error);}
 return result;
}
