import { handleMandatoUmbrella, reconcileUmbrellaHead, authorizeUmbrellaHead } from "./mandato-umbrella";
import {mandatoLegislativeEnabled} from './mandato-legislative-config';
import {emailHistoryRecord,emailHistoryRef,updateEmailHistory,emailFailure} from "./platform-email-history";
import {handleDeliveryHealth,trackedWhatsAppSend} from "./delivery-health";
import {queueLegislativeWhatsApp} from './mandato-legislative-whatsapp';
import {sendDeliveryHealthWhatsAppTest} from "./whatsapp-assistant";
import {renderDeliveryTestEmail} from "./account-email-templates";
import {handleMandatoMyResult} from './mandato-my-result';
import {resolveMandateDefault} from './mandato-my-result-identity';
import { readPlatformIamPrincipals } from './mandato-platform-iam';
import { resolveIamOrCabinetAccess } from './mandato-platform-iam-entry';
import { handleIamPlatformAdministration, createIamPlatformProof, type IamActor } from './mandato-platform-iam-admin';
import { projectIamDependencies } from './mandato-project-iam';
import {handleMandatoAccountEmail} from './mandato-account-email';
import { handleMandatoPlatformBilling, handleMandatoDeploymentActivation } from './mandato-platform-billing';
import {createHmac} from 'node:crypto';
import {listMandatoPlatformIdentityCatalog,listMandatoPlatformTenants,setMandatoPlatformTenantStatus} from './mandato-platform';
import {handleMandatoActivation} from './mandato-activation';
import {handleMandatoOnboarding} from './mandato-onboarding';
import {initializeMandatoGovernance} from './mandato-initial-governance';
import {handleMandatoMembershipV2} from './mandato-membership-v2';
import {requireLegacyMandatoBoundary,requireLegacyMandatoTenant,requireLegacyMandatoGlobal} from './mandato-authorization';
import {auditCallable,callableAuditStage,callableAuditScope} from './callable-audit';
import { resolveMandatoAccess, rethrowMandatoAccessRuntimeFailure } from './mandato-access';
import {handleMandatoSelf} from './mandato-self';
import {handleMandatoTeamV2} from './mandato-team-v2';
import {V2_PERMISSIONS} from './mandato-policy-v2';
import {createMandatoSupportSession,listMandatoSupportPermissions,revokeMandatoSupportSession} from './mandato-platform-support';
import {onSchedule} from 'firebase-functions/v2/scheduler';
import {onDocumentCreated} from 'firebase-functions/v2/firestore';
import {queueLegislativeMonitors,processLegislativeMonitorJob} from './mandato-legislative-scheduler';
import {handleMandatoPolitical} from './mandato-political';
import {handleMandatoIntake} from './mandato-intake';
import {handleMandatoPoliticalRelations} from './mandato-political-relations';
import {handleMandatoEvents} from './mandato-events';
import {handleMandatoEventMedia} from './mandato-event-media';
import {handleMandatoBriefs} from './mandato-briefs';
import {handleMandatoCoach} from './mandato-coach';
import {handleMandatoBriefExports,processMandatoBriefExport,recoverMandatoBriefExports} from './mandato-brief-exports';
import {handleMandatoEventNotices} from './mandato-event-notices';
import {handleMandatoEventSurveys} from './mandato-event-surveys';
import {handleMandatoFeedback} from './mandato-feedback';
import {handleMandatoLegislative} from './mandato-legislative';
import {handleMandatoElectoralPlans} from './mandato-electoral-plans';
import {handleMandatoLegislativeResearch} from './mandato-legislative-research';
import {handleMandatoNews} from './mandato-news';
import {handleMandatoOfficialAgenda} from './mandato-official-agenda';
import {handleMandatoAgendaMobilization} from './mandato-agenda-mobilization';
import {handleMandatoAlertCenter} from './mandato-alert-center';
import { handleMandatoIntegrations } from './mandato-integrations';
import { resolveLegacyStaffTenant, assertLegacyStaffSource, assertLegacyStaffInviteTarget } from './legacy-staff-access';
import { deleteLegacyStaffLeader } from './legacy-staff-delete';
import { provisionLegacyTenantAdmin } from './legacy-tenant-provisioning';
import { initializeLegacyPlatformAdmin } from './legacy-platform-bootstrap';
import { migrateLegacyTenantIsolation } from './legacy-tenant-isolation';
import { configurationEncryptionKey, integrationSecretValue, integrationSecretBindings, integrationCredentialParam, assertLegacyContractSyncAllowed } from './integration-credentials';
import { platformInvitationPassword, invitationEmailOrigins, deliverPlatformInvitation, deliverPlatformEmail } from './platform-invitation-email';
import { handleLegislativeResearch } from './legislative-research';
import {handleWhatsAppAssistant} from './whatsapp-assistant';
export {assistantWhatsAppWebhook, processAssistantWhatsApp, queueAssistantPaymentAlerts} from './whatsapp-assistant';
export {mandatoAiChat} from './mandato-ai-chat';
export {manageAlertDeliveryTest} from './alert-delivery-test';
import { handleReimbursements } from './reimbursements';
import { parliamentarianCatalog } from './parliamentarians';
import { handleAmendments } from './amendments';
import { createHash, randomBytes } from 'node:crypto';
export { manageBbPixSandbox } from './bb-pix';
export { receiveBbPaymentsWebhook, reconcileBbPaymentWebhook } from './bb-webhook';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  type DocumentReference,
  FieldValue,
  getFirestore,
  type QueryDocumentSnapshot,
  Timestamp,
} from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { defineBoolean, defineSecret } from 'firebase-functions/params';
import {
  catholicCommunities,
  type CatholicCommunity,
} from './catholic-communities-data';
import catholicCommunityCoordinates from './catholic-community-coordinates.json';
import {
  completeRosterImportRecords as rosterImportRecords,
  rosterImportReview,
  type RosterImportRecord,
} from './roster-import-data';
import { biaPaidRosterRecords } from './bia-paid-roster-data';
import { ulissisPaidRosterFixes } from './ulissis-paid-roster-fixes';
import { buildComplianceMatrix, validateCnpj, type ReceitaData } from './compliance-core';

import {
  handleMusicEvents,
  metaToken,
  musicMonitorSecrets,
} from './music-monitor';
export {
  auditMusicEvents,
  manageMusicEvents,
  processMusicAuditBatch,
  processMusicAuditBatchV2,
  processSundayMassAuditBatch,
  processWeekdayMassAuditBatch,
} from './music-monitor';
import {
  handleCampaignStrategy,
  handleInstagramAnalytics,
  instagramAnalyticsSecrets,
} from './instagram-analytics';
export { snapshotInstagramAnalytics } from './instagram-analytics';

if (!getApps().length) initializeApp();
const db = getFirestore();
const region = 'southamerica-east1';
const appOrigin = 'https://campanha-ulissis-lima-hml.web.app';
const runtimeServiceAccount =
  'firebase-adminsdk-fbsvc@campanha-ulissis-lima-hml.iam.gserviceaccount.com';
const callableOptions = {
  region,
  cors: true,
  serviceAccount: runtimeServiceAccount,
};
const aiCallableOptions = {
  ...callableOptions,
  timeoutSeconds: 180,
};
// This gate must stay disabled until every legacy authorization boundary has migrated.
const mandatoPlatformIamEnabled = defineBoolean('MANDATO_PLATFORM_IAM_ENABLED', {default:false});
function iamDependencies() {
 const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
 if (!projectId) throw new HttpsError('failed-precondition','Projeto Firebase indisponível.');
 const projectAuth = getAuth();
 const account = async (uid:string) => {
  const user = await projectAuth.getUser(uid);
  return {uid:user.uid,email:user.email,emailVerified:user.emailVerified,disabled:user.disabled,
    googleSubject:user.providerData.find(provider => provider.providerId === 'google.com')?.uid};
 };
 return {projectId,principals:()=>readPlatformIamPrincipals(projectId),account,
  accountByEmail:async (email:string)=>{try {const user=await projectAuth.getUserByEmail(email);return {uid:user.uid,email:user.email,emailVerified:user.emailVerified,disabled:user.disabled};}
   catch(error:any){if(error?.code==='auth/user-not-found')return null;throw error;}}};
}
function iamActor(auth: {uid:string;token:Record<string,any>} | undefined): IamActor {
 if (!auth) throw new HttpsError('unauthenticated','Autenticação necessária.');
 return {uid:auth.uid,email:auth.token.email,emailVerified:auth.token.email_verified===true};
}
/** New platform entry checks IAM and a separate grant; normal cabinet access retains C02 policy. */
export const getMandatoAccess = onCall(callableOptions, async request => {
 try {
   if (mandatoPlatformIamEnabled.value()) return await resolveIamOrCabinetAccess(db, request.auth ? iamActor(request.auth) : undefined, request.data, iamDependencies());
   return await db.runTransaction(tx => resolveMandatoAccess(request.auth?.uid, request.data, {
      user: async uid => (await tx.get(db.collection('users').doc(uid))).data(),
      tenant: async tenantId => (await tx.get(db.collection('tenants').doc(tenantId))).data(),
      governance: async tenantId => (await tx.get(db.collection('mandatoGovernance').doc(tenantId))).data(),
    }), { readOnly: true });
 } catch (cause) { rethrowMandatoAccessRuntimeFailure(cause); }
});
export const mandatoPlatformIam = onCall(callableOptions, async request => {
 if (!mandatoPlatformIamEnabled.value()) throw new HttpsError('failed-precondition','Administração IAM indisponível.');
 const deps = iamDependencies();
 return handleIamPlatformAdministration(db, iamActor(request.auth), request.data, {
   ...deps, projectIam: projectIamDependencies(deps.projectId),
 });
});
const mandatoPlatformEnabled=defineBoolean('MANDATO_PLATFORM_ENABLED',{default:false});
const mandatoPlatformKey=integrationCredentialParam('MANDATO_PLATFORM_KEY');
const mandatoUmbrellaEnabled=defineBoolean('MANDATO_UMBRELLA_ENABLED',{default:false});
export const reconcileMandatoUmbrellas=onSchedule({region,serviceAccount:runtimeServiceAccount,schedule:'every 60 minutes',timeZone:'America/Sao_Paulo',timeoutSeconds:540},async()=>{
  if (!mandatoUmbrellaEnabled.value()) return;
  const query=db.collection('mandatoUmbrellaHeads').where('memberCount','>',0).orderBy('memberCount').limit(100);
  let page=await query.get();
  while (!page.empty) {
    for (const root of page.docs) await reconcileUmbrellaHead(db,root.id);
    if (page.size<100) break;
    page=await query.startAfter(page.docs.at(-1)!).get();
  }
});
export const mandatoUmbrella=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoPlatformKey])},async request=>{
  if (!mandatoUmbrellaEnabled.value()) throw new HttpsError('unavailable','Guarda-Chuva indisponível.');
  const data=request.data, actor=request.auth?{uid:request.auth.uid,email:request.auth.token.email,emailVerified:request.auth.token.email_verified===true}:undefined;
  if (data?.action==='listOfficialCandidates') {
    if (!actor) throw new HttpsError('unauthenticated','Entre na sua conta.');
    if(data.version!==1 || Object.keys(data).some(key=>!['version','action','source','query'].includes(key)) || !['camara','senado'].includes(data.source) || typeof data.query!=='string' || data.query.trim().length<2 || data.query.length>100) throw new HttpsError('invalid-argument','Busca inválida.');
    await db.runTransaction(tx=>authorizeUmbrellaHead(db,tx,actor.uid));
    const query=data.query.toLocaleLowerCase('pt-BR').trim(), result=await parliamentarianCatalog(data.source);
    const items=result.rows.filter(row=>row.name.toLocaleLowerCase('pt-BR').includes(query)).slice(0,100).map(row=>({officialId:String(row.id),name:row.name,uf:row.uf,source:data.source}));
    await db.runTransaction(tx=>authorizeUmbrellaHead(db,tx,actor.uid));
    return {version:1,items,nextCursor:null};
  }
  if (data?.action==='inviteNew') {
    if (!actor) throw new HttpsError('unauthenticated','Entre na sua conta.');
    const allowed=['version','action','operationId','identity','recipient','planId','planRevision','baseYear','payer'];
    if (data.version!==1 || Object.keys(data).some(key=>!allowed.includes(key)) || !['head','member'].includes(data.payer)) throw new HttpsError('invalid-argument','Convite inválido.');
    const {payer,...rest}=data;
    const result=await handleMandatoPlatformBilling(db,actor.uid,{...rest,action:'createDeployment',sourceMode:'both'},{...await billingOptions(),umbrellaCreate:{payer},lookupAccountByEmail:async email=>{try{return await getAuth().getUserByEmail(email);}catch(error){if((error as {code?:string}).code==='auth/user-not-found')return null;throw error;}}});
    return {...result,tenantId:result.resourceId,...(result.token?{invitationToken:result.token}:{})};
  }
  if (data?.action==='reissueInvitation' && data.kind==='new') {
    if (!actor) throw new HttpsError('unauthenticated','Entre na sua conta.');
    const allowed=['version','action','operationId','kind','memberTenantId','expectedRevision','expectedAgreementRevision','recipient'];
    if(data.version!==1 || Object.keys(data).some(key=>!allowed.includes(key))) throw new HttpsError('invalid-argument','Convite inválido.');
    const result=await handleMandatoPlatformBilling(db,actor.uid,{version:1,action:'reissueAdministratorInvitation',operationId:data.operationId,tenantId:data.memberTenantId,expectedRevision:data.expectedAgreementRevision,recipient:data.recipient},{...await billingOptions(),umbrellaReissue:{expectedLinkRevision:data.expectedRevision},lookupAccountByEmail:async email=>{try{return await getAuth().getUserByEmail(email);}catch(error){if((error as {code?:string}).code==='auth/user-not-found')return null;throw error;}}});
    return {...result,tenantId:result.resourceId,...(result.token?{invitationToken:result.token}:{})};
  }
  if ((data?.action==='inspectInvitation'||data?.action==='acceptInvitation') && data.kind==='new') {
    const {kind,...rest}=data;
    return handleMandatoDeploymentActivation(db,actor,{...rest,action:data.action==='inspectInvitation'?'inspect':'accept'},{...await billingOptions(),umbrellaInvitation:true});
  }
  return handleMandatoUmbrella(db,actor,data,{enabled:true});
});
const mandatoSupportPermissionIds=new Set(['gabinete.equipe.read','gabinete.perfis.read']);
async function platformKey(purpose:string){
 const value=await integrationSecretValue(mandatoPlatformKey);
 if(!/^[A-Za-z0-9_-]{43}$/.test(value))throw new HttpsError('failed-precondition','Credencial de plataforma indisponível.');
 return createHmac('sha256',Buffer.from(value,'base64url')).update(purpose).digest();
}
const billingOptions=async()=>({enabled:mandatoPlatformEnabled.value(),recipientKey:await platformKey('platform.deployment.v1'),resolveIdentity:async(source:'camara'|'senado',id:string)=>{
 const row=(await parliamentarianCatalog(source)).rows.find(row=>String(row.id)===id);
 if(!row)return null;
 const identity={source,id,name:row.name,uf:row.uf,party:row.party??''};
 try {
  const myResultDefault=await resolveMandateDefault(identity);
  return myResultDefault?{...identity,myResultDefault}:identity;
 }catch{return identity;}
},isProjectAdminEmail:async (email:string)=>{
 const principals=await iamDependencies().principals();
 return principals.some(principal=>principal.email===email);
}});
export const mandatoPlatformBilling=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoPlatformKey,platformInvitationPassword])},async request=>{
 if(!mandatoPlatformEnabled.value())throw new HttpsError('failed-precondition','Plataforma indisponível.');
 const iamProof=mandatoPlatformIamEnabled.value()?await createIamPlatformProof(db,iamActor(request.auth),iamDependencies()):undefined;
 return handleMandatoPlatformBilling(db,request.auth?.uid,request.data,{...await billingOptions(),iamProof,
   invitationOrigins:invitationEmailOrigins(),deliverInvitation:deliverPlatformInvitation,deliverEmail:deliverPlatformEmail,emailHistoryKey:configurationEncryptionKey,
   lookupAccounts:async uids=>(await getAuth().getUsers(uids.map(uid=>({uid})))).users,
   lookupAccountByEmail:async email=>{try{return await getAuth().getUserByEmail(email);}catch(error){
     if((error as {code?:string}).code==='auth/user-not-found')return null;throw error;
   }}});
});
export const mandatoAccountEmail=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoPlatformKey,platformInvitationPassword])},async request=>{
 if(!request.auth)throw new HttpsError('unauthenticated','Entre na sua conta.');
 if(!mandatoPlatformEnabled.value())throw new HttpsError('failed-precondition','Confirmação indisponível.');
 return handleMandatoAccountEmail(db,request.auth.uid,request.data,{key:configurationEncryptionKey(),recipientKey:await platformKey('platform.deployment.v1'),
   origins:invitationEmailOrigins(),getUser:uid=>getAuth().getUser(uid),
   generateLink:(email,url)=>getAuth().generateEmailVerificationLink(email,{url}),deliver:deliverPlatformEmail});
});
export const mandatoDeploymentActivation=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoPlatformKey])},async request=>{
 if(!mandatoPlatformEnabled.value())throw new HttpsError('failed-precondition','Ativação indisponível.');
 return handleMandatoDeploymentActivation(db,request.auth?{uid:request.auth.uid,email:request.auth.token.email,emailVerified:request.auth.token.email_verified===true}:undefined,request.data,await billingOptions());
});
export const mandatoPlatform=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoPlatformKey])},async request=>{
 if(!mandatoPlatformEnabled.value())throw new HttpsError('failed-precondition','Plataforma indisponível.');
 const iamProof=mandatoPlatformIamEnabled.value()?await createIamPlatformProof(db,iamActor(request.auth),iamDependencies()):undefined;
 if(request.data?.action==='listTenants')return listMandatoPlatformTenants(db,request.auth?.uid,request.data,{enabled:true,cursorKey:await platformKey('platform.cursor.v1'),iamProof});
 if(request.data?.action==='setTenantStatus')return setMandatoPlatformTenantStatus(db,request.auth?.uid,request.data,iamProof);
 if(request.data?.action==='listIdentityCatalog')return listMandatoPlatformIdentityCatalog(db,request.auth?.uid,request.data,parliamentarianCatalog,iamProof);
 if(request.data?.action==='listSupportPermissions')return listMandatoSupportPermissions(db,request.auth?.uid,request.data,V2_PERMISSIONS,mandatoSupportPermissionIds,iamProof);
 if(request.data?.action==='createSupportSession')return createMandatoSupportSession(db,request.auth?.uid,request.data,{key:await platformKey('platform.support.session.v1'),allowedPermissions:mandatoSupportPermissionIds,iamProof});
 if(request.data?.action==='revokeSupportSession')return revokeMandatoSupportSession(db,request.auth?.uid,request.data,iamProof);
 if(mandatoPlatformIamEnabled.value())throw new HttpsError('failed-precondition','Operação anterior de plataforma indisponível.');
 if(request.data?.action==='initializeGovernance')return initializeMandatoGovernance(db,request.auth?.uid,request.data,true);
 if(request.data?.action==='accept'||request.data?.action==='inspect')throw new HttpsError('invalid-argument','Use a operação de ativação.');
 return handleMandatoActivation(db,request.auth?{uid:request.auth.uid,email:request.auth.token.email,emailVerified:request.auth.token.email_verified===true}:undefined,request.data,
 {enabled:true,recipientKey:await platformKey('platform.recipient.v1'),resolveIdentity:async(source,id)=>{
  const selected=(await parliamentarianCatalog(source)).rows.find(row=>row.id===id);
  return selected?{source,id,name:selected.name,uf:selected.uf,party:selected.party??''}:null;
 }});
});
export const mandatoActivation=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoPlatformKey])},async request=>{
 if(!mandatoPlatformEnabled.value())throw new HttpsError('failed-precondition','Ativação indisponível.');
 if(!['accept','inspect'].includes(request.data?.action))throw new HttpsError('invalid-argument','Operação inválida.');
 return handleMandatoActivation(db,request.auth?{uid:request.auth.uid,email:request.auth.token.email,emailVerified:request.auth.token.email_verified===true}:undefined,request.data,
 {enabled:true,recipientKey:await platformKey('platform.recipient.v1'),resolveIdentity:async()=>null});
});
export const mandatoOnboarding=onCall(callableOptions,request=>handleMandatoOnboarding(db,request.auth?.uid,request.data,mandatoPlatformEnabled.value(),!mandatoPlatformIamEnabled.value()));
const mandatoIntegrationsEnabled = defineBoolean('MANDATO_INTEGRATIONS_ENABLED', { default: false });
const mandatoSelfEnabled=defineBoolean('MANDATO_SELF_ENABLED',{default:false});
const mandatoTeamV2Enabled=defineBoolean('MANDATO_TEAM_V2_ENABLED',{default:false});
const mandatoGovernanceCursorKey=integrationCredentialParam('MANDATO_GOVERNANCE_CURSOR_KEY');
export const mandatoTeam=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoGovernanceCursorKey])},async request=>
  handleMandatoTeamV2(db,request.auth?.uid,request.data,{umbrellaEnabled:mandatoUmbrellaEnabled.value(),iamProof:mandatoPlatformIamEnabled.value() && request.data?.supportToken ? await createIamPlatformProof(db,iamActor(request.auth),iamDependencies()) : undefined,enabled:mandatoTeamV2Enabled.value(),availableDestinationIds:[
    ...(mandatoMyResultEnabled.value()?['political.myResult']:[]),
    'office.team','budget.dashboard','budget.housePosition','budget.amendments','budget.tracking','budget.beneficiaries','budget.programs','budget.executionAlerts',
    ...(mandatoAiChatEnabled.value()?['budget.assistant']:[]),
    ...(mandatoSelfEnabled.value()?['office.self']:[]),...(mandatoIntegrationsEnabled.value()?['office.integrations']:[]),
    ...(mandatoLegislativeEnabled.value()?['legislative.production','legislative.drafts','legislative.monitors']:[]),
    ...(mandatoLegislativeResearchEnabled.value()?['legislative.research']:[]),
    ...(mandatoNewsEnabled.value()?['political.officialNews']:[]),
    ...(mandatoElectoralPlansEnabled.value()?['legislative.electoralPlans']:[]),
    ...(mandatoPoliticalEnabled.value()?['political.leaders','political.reception']:[]),
    'political.territory',
    ...(mandatoOfficialAgendaEnabled.value()?['political.officialAgenda']:[]),
    ...(mandatoEventsEnabled.value()?['political.events','political.eventCheckIn']:[]),
    ...(mandatoBriefsEnabled.value()?['budget.coach','political.reports']:[]),
    'political.strategies',
  ],loadCursorKey:async()=>{
    const configured=await integrationSecretValue(mandatoGovernanceCursorKey);
    if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de paginação indisponível.');
    return Buffer.from(configured,'base64url');
  }}));
const mandatoMembershipKey=integrationCredentialParam('MANDATO_MEMBERSHIP_KEY');
export const mandatoMembership=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoMembershipKey])},request=>
 handleMandatoMembershipV2(db,request.auth?{uid:request.auth.uid,email:request.auth.token.email,emailVerified:request.auth.token.email_verified===true}:undefined,request.data,
 {enabled:mandatoTeamV2Enabled.value(),umbrellaEnabled:mandatoUmbrellaEnabled.value(),loadTokenKey:async()=>{
  const configured=await integrationSecretValue(mandatoMembershipKey);
  if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de convite indisponível.');
  return Buffer.from(configured,'base64url');
 }}));
export const mandatoSelf=onCall(callableOptions,request=>handleMandatoSelf(db,request.auth?.uid,request.data,mandatoSelfEnabled.value()));
export const mandatoIntegrations = onCall({
  ...callableOptions,
  timeoutSeconds: 90,
  secrets: [defineSecret('BB_BANK_CONFIG_KEY')],
}, request => handleMandatoIntegrations(db, request.auth?.uid, request.data, {
  enabled: mandatoIntegrationsEnabled.value(),
}));

const mandatoMyResultEnabled = defineBoolean('MANDATO_MY_RESULT_ENABLED', { default: false });
export const mandatoMyResult = onCall({...callableOptions,timeoutSeconds:180,memory:'512MiB',secrets:integrationSecretBindings(instagramAnalyticsSecrets)}, request =>
  handleMandatoMyResult(db, request.auth?.uid, request.data, {enabled:mandatoMyResultEnabled.value()}));
const mandatoElectoralPlansEnabled = defineBoolean('MANDATO_ELECTORAL_PLANS_ENABLED', { default: false });
export const mandatoElectoralPlans = onCall({...callableOptions,timeoutSeconds:120,memory:'512MiB'},request=>
  handleMandatoElectoralPlans(db,request.auth?.uid,request.data,mandatoElectoralPlansEnabled.value()));
const mandatoLegislativeResearchEnabled = defineBoolean('MANDATO_LEGISLATIVE_RESEARCH_ENABLED', { default: false });
export const mandatoLegislativeResearch = onCall({...callableOptions,timeoutSeconds:540,memory:'512MiB',secrets:integrationSecretBindings([defineSecret('BB_BANK_CONFIG_KEY')])},request=>
  handleMandatoLegislativeResearch(db,request.auth?.uid,request.data,mandatoLegislativeResearchEnabled.value()));
const mandatoNewsEnabled = defineBoolean('MANDATO_NEWS_ENABLED', { default: false });
const mandatoOfficialAgendaEnabled = defineBoolean('MANDATO_OFFICIAL_AGENDA_ENABLED', { default: false });
const mandatoAgendaMobilizationEnabled = defineBoolean('MANDATO_AGENDA_MOBILIZATION_ENABLED', { default: false });
export const mandatoOfficialAgendaMobilization = onCall({...callableOptions,timeoutSeconds:120,memory:'512MiB',
  secrets:integrationSecretBindings([mandatoGovernanceCursorKey])},async request=>{
  if(!mandatoAgendaMobilizationEnabled.value())throw new HttpsError('failed-precondition','Mobilização indisponível.',{reason:'POLICY_UNAVAILABLE'});
  const configured=await integrationSecretValue(mandatoGovernanceCursorKey);
  if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de paginação indisponível.');
  return handleMandatoAgendaMobilization(db,request.auth?.uid,request.data,{enabled:true,cursorKey:Buffer.from(configured,'base64url')});
});
export const mandatoOfficialAgenda = onCall({...callableOptions,timeoutSeconds:120,memory:'512MiB',
  secrets:integrationSecretBindings([mandatoGovernanceCursorKey])},async request=>{
  if(!mandatoOfficialAgendaEnabled.value())throw new HttpsError('failed-precondition','Agenda Oficial indisponível.',{reason:'POLICY_UNAVAILABLE'});
  const configured=await integrationSecretValue(mandatoGovernanceCursorKey);
  if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de paginação indisponível.');
  return handleMandatoOfficialAgenda(db,request.auth?.uid,request.data,{enabled:true,cursorKey:Buffer.from(configured,'base64url')});
});
export const mandatoNews = onCall({...callableOptions,timeoutSeconds:120,memory:'512MiB',
  secrets:integrationSecretBindings([mandatoGovernanceCursorKey])},async request=>{
  if(!mandatoNewsEnabled.value())throw new HttpsError('failed-precondition','Notícias indisponíveis.',{reason:'POLICY_UNAVAILABLE'});
  const configured=await integrationSecretValue(mandatoGovernanceCursorKey);
  if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de paginação indisponível.');
  return handleMandatoNews(db,request.auth?.uid,request.data,{enabled:true,cursorKey:Buffer.from(configured,'base64url')});
});
const mandatoAlertCenterEnabled = defineBoolean('MANDATO_ALERT_CENTER_ENABLED', { default: true });
export const mandatoDeliveryHealth = onCall({...callableOptions,timeoutSeconds:120,memory:'512MiB',
  secrets:integrationSecretBindings([mandatoGovernanceCursorKey,platformInvitationPassword,defineSecret('BB_BANK_CONFIG_KEY')])},async request=>{
  const key=await integrationSecretValue(mandatoGovernanceCursorKey);
  if(!/^[A-Za-z0-9_-]{43}$/.test(key))throw new HttpsError('failed-precondition','Paginação indisponível.');
  return handleDeliveryHealth(db,request.auth?.uid,request.data,{
    cursorKey:Buffer.from(key,'base64url'),
    iamProof:request.data?.scope==='platform'&&mandatoPlatformIamEnabled.value()?await createIamPlatformProof(db,iamActor(request.auth),iamDependencies()):undefined,
    account:uid=>getAuth().getUser(uid),
    sendEmail:async (email,context)=>{
      const id=context.id;
      await emailHistoryRef(db,id).create({...emailHistoryRecord(id,{type:'delivery_test',tenantId:context.tenantId,recipient:email,templateId:'delivery-test'},configurationEncryptionKey(),'sending'),healthEntryId:id});
      try{const providerId=await deliverPlatformEmail(email,'Teste de entrega · Mandato Prime',renderDeliveryTestEmail());await updateEmailHistory(db,id,'accepted',{providerId});return providerId;}
      catch(error){const failure=emailFailure(error);await updateEmailHistory(db,id,failure.status,{errorCode:failure.errorCode});throw error;}
    },
    sendWhatsApp:(tenant,user,contact)=>sendDeliveryHealthWhatsAppTest(tenant,user,contact),
  });
});
export const mandatoAlertCenter = onCall({...callableOptions,timeoutSeconds:120,memory:'512MiB',
  secrets:integrationSecretBindings([mandatoGovernanceCursorKey])},async request=>{
  if(!mandatoAlertCenterEnabled.value())throw new HttpsError('failed-precondition','Central indisponível.',{reason:'POLICY_UNAVAILABLE'});
  const configured=await integrationSecretValue(mandatoGovernanceCursorKey);
  if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de paginação indisponível.');
  return handleMandatoAlertCenter(db,request.auth?.uid,request.data,{enabled:true,legislativeEnabled:mandatoLegislativeEnabled.value(),cursorKey:Buffer.from(configured,'base64url')});
});
export const mandatoLegislative = onCall({...callableOptions,timeoutSeconds:540,memory:'512MiB',concurrency:1}, request =>
  handleMandatoLegislative(db, request.auth?.uid, request.data, mandatoLegislativeEnabled.value()));
export const scheduleLegislativeMonitors = onSchedule({region,serviceAccount:runtimeServiceAccount,schedule:'every 15 minutes',timeZone:'America/Sao_Paulo',timeoutSeconds:120},
  () => queueLegislativeMonitors(db,mandatoLegislativeEnabled.value()).then(()=>undefined));
export const processLegislativeMonitor = onDocumentCreated({region,serviceAccount:runtimeServiceAccount,document:'mandatoLegislativeJobs/{jobId}',timeoutSeconds:540,memory:'512MiB',concurrency:1,maxInstances:4,retry:true},
  event => processLegislativeMonitorJob(db,event.params.jobId,mandatoLegislativeEnabled.value()).then(()=>undefined));
export const queueLegislativeWhatsAppAlerts = onDocumentCreated({
  region,serviceAccount:runtimeServiceAccount,
  document:'mandatoLegislative/{tenantId}/monitors/{monitorId}/events/{eventId}',retry:true,
}, event => queueLegislativeWhatsApp(db,event.params.tenantId,event.params.monitorId,event.params.eventId,mandatoLegislativeEnabled.value()).then(()=>undefined));
const mandatoPoliticalEnabled = defineBoolean('MANDATO_POLITICAL_ENABLED', { default: false });
const mandatoIntakeTokenKey=integrationCredentialParam('MANDATO_INTAKE_TOKEN_KEY');
export const mandatoIntake=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoIntakeTokenKey])},request=>
  handleMandatoIntake(db,request.auth?.uid,request.data,{enabled:mandatoPoliticalEnabled.value(),loadTokenKey:async()=>{
    const configured=await integrationSecretValue(mandatoIntakeTokenKey);
    if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de captação indisponível.');
    return Buffer.from(configured,'base64url');
  }}));
export const mandatoPolitical = onCall(callableOptions, request =>
  handleMandatoPolitical(db, request.auth?.uid, request.data, mandatoPoliticalEnabled.value()));
export const mandatoPoliticalRelations=onCall(callableOptions,request=>
  handleMandatoPoliticalRelations(db,request.auth?.uid,request.data,mandatoPoliticalEnabled.value()));
const mandatoEventsEnabled=defineBoolean('MANDATO_EVENTS_ENABLED',{default:false});
const mandatoEventTokenKey=integrationCredentialParam('MANDATO_EVENT_TOKEN_KEY');
export const mandatoEvents=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoEventTokenKey])},request=>
  handleMandatoEvents(db,request.auth?.uid,request.data,{enabled:mandatoEventsEnabled.value(),loadTokenKey:async()=>{
    const configured=await integrationSecretValue(mandatoEventTokenKey);
    if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de inscrição pública indisponível.');
    return Buffer.from(configured,'base64url');
  }}));
export const mandatoEventMedia=onCall({...callableOptions,timeoutSeconds:120,memory:'512MiB',concurrency:4,maxInstances:4},request=>
  handleMandatoEventMedia(db,request.auth?.uid,request.data,mandatoEventsEnabled.value()));
export const mandatoEventNotices=onCall(callableOptions,request=>
  handleMandatoEventNotices(db,request.auth?.uid,request.data,mandatoEventsEnabled.value()));
export const mandatoEventSurveys=onCall({...callableOptions,secrets:integrationSecretBindings([mandatoEventTokenKey])},request=>
  handleMandatoEventSurveys(db,request.auth?.uid,request.data,{enabled:mandatoEventsEnabled.value(),loadTokenKey:async()=>{
    const configured=await integrationSecretValue(mandatoEventTokenKey);
    if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de pesquisa indisponível.');
    return Buffer.from(configured,'base64url');
  }}));
export const mandatoFeedback=onCall({...callableOptions,invoker:'private',secrets:integrationSecretBindings([mandatoEventTokenKey])},request=>
  handleMandatoFeedback(db,request.auth?.uid,request.data,{enabled:mandatoEventsEnabled.value(),loadTokenKey:async()=>{
    const configured=await integrationSecretValue(mandatoEventTokenKey);
    if(!/^[A-Za-z0-9_-]{43}$/.test(configured))throw new HttpsError('failed-precondition','Credencial de formulário indisponível.');
    return Buffer.from(configured,'base64url');
  }}));
const mandatoBriefsEnabled=defineBoolean('MANDATO_BRIEFS_ENABLED',{default:false});
const mandatoAiChatEnabled=defineBoolean('MANDATO_AI_CHAT_ENABLED',{default:false});
export const mandatoBriefs=onCall({...callableOptions,timeoutSeconds:180,memory:'512MiB',concurrency:4},request=>
  handleMandatoBriefs(db,request.auth?.uid,request.data,{enabled:mandatoBriefsEnabled.value()}));
export const mandatoCoach=onCall({...callableOptions,timeoutSeconds:180,memory:'512MiB',concurrency:2,secrets:[defineSecret('BB_BANK_CONFIG_KEY')]},request=>
  handleMandatoCoach(db,request.auth?.uid,request.data,{enabled:mandatoBriefsEnabled.value()}));
export const mandatoBriefExports=onCall({...callableOptions,timeoutSeconds:120,memory:'512MiB',concurrency:4},request=>
  handleMandatoBriefExports(db,request.auth?.uid,request.data,mandatoBriefsEnabled.value()));
export const processMandatoBriefExportJob=onDocumentCreated({region,serviceAccount:runtimeServiceAccount,document:'mandatoBriefExportJobs/{jobId}',timeoutSeconds:540,memory:'1GiB',concurrency:2,maxInstances:4,retry:true},
  event=>processMandatoBriefExport(db,event.params.jobId,mandatoBriefsEnabled.value()).then(()=>undefined));
export const recoverMandatoBriefExportJobs=onSchedule({region,serviceAccount:runtimeServiceAccount,schedule:'every 5 minutes',timeZone:'America/Sao_Paulo',timeoutSeconds:540,memory:'1GiB'},
  ()=>recoverMandatoBriefExports(db,mandatoBriefsEnabled.value()).then(()=>undefined));
const financeSyncToken = defineSecret('FINANCE_SYNC_TOKEN');
const whatsappPhoneNumberId = defineSecret('META_PHONE_NUMBER_ID');
const whatsappTemplateName = 'confirmacao_dados_equipe_musical';
const whatsappTemplateLanguage = 'pt_BR';
const profileCompletionMessagePreview =
  'Atualização cadastral da equipe musical\n\nOlá, Integrante da equipe.\n\nPrecisamos confirmar a paróquia ou capela vinculada ao seu cadastro na equipe musical.\n\nEssa informação será usada para organizar a equipe necessária em cada evento.\n\nToque no botão abaixo para revisar e completar seu cadastro.';
async function validFinanceSyncToken(value: unknown) {
  const token = String(value || '').trim();
  return (
    Boolean(token) &&
    createHash('sha256').update(token).digest('hex') ===
      createHash('sha256').update(await integrationSecretValue(financeSyncToken)).digest('hex')
  );
}
type Participation = 'supporter' | 'voter';
type AppRole = 'admin' | 'leader';
type Origin = {
  tenantId: string;
  sourceId: string;
  sourceName: string;
  sourceType: string;
  rootLeaderId: string | null;
  parentId: string | null;
  referrerPersonId: string | null;
  ancestorIds: string[];
  depth: number;
};
type ChurchLocation = {
  churchCommunityId: string;
  churchType: 'parish' | 'chapel';
  churchName: string;
  churchAddress: string;
  churchRegion: string;
  churchParentParishName: string;
};

const catholicCommunityById = new Map<string, CatholicCommunity>(
  catholicCommunities.map((community) => [community.id, community]),
);

function cleanText(value: unknown, max = 120) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, max);
}

async function publicTenantBranding(tenantIdValue: unknown) {
  const tenantId = cleanText(tenantIdValue, 100) || 'ulissis-lima-2026';
  await requireLegacyMandatoTenant(db,tenantId);
  const snapshot = await db.collection('tenants').doc(tenantId).get();
  const tenant = snapshot.data() || {};
  const branding = tenant.branding || {};
  const safeUrl = (value: unknown) => {
    const url = cleanText(value, 1000);
    return /^https:\/\//i.test(url) || url.startsWith('/') ? url : '';
  };
  return {
    tenantId,
    active: !snapshot.exists || tenant.status === 'active',
    branding: {
      displayName:
        cleanText(branding.displayName || tenant.clientName, 120) ||
        'Gerenciador de Campanha',
      shortName: cleanText(branding.shortName || tenant.clientName, 80),
      electionLabel: cleanText(branding.electionLabel, 80) || 'Campanha 2026',
      candidateNumber: cleanText(
        branding.candidateNumber || tenant.tseCandidateNumber,
        20,
      ),
      primaryColor: cleanText(branding.primaryColor, 20) || '#123b8e',
      accentColor: cleanText(branding.accentColor, 20) || '#ffd817',
      publicTheme:
        branding.publicTheme === 'ulissis' || tenantId === 'ulissis-lima-2026'
          ? 'ulissis'
          : 'generic',
      candidatePhotoUrl: safeUrl(branding.candidatePhotoUrl),
      backgroundImageUrl: safeUrl(branding.backgroundImageUrl),
      campaignLogoUrl: safeUrl(branding.campaignLogoUrl),
    },
  };
}
function cleanPhone(value: unknown) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13)
    throw new HttpsError('invalid-argument', 'Informe um WhatsApp válido.');
  return digits;
}
function cleanCpf(value: unknown) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits))
    throw new HttpsError('invalid-argument', 'Informe um CPF válido.');
  const validDigit = (length: number) => {
    const total = digits
      .slice(0, length)
      .split('')
      .reduce(
        (sum, digit, index) => sum + Number(digit) * (length + 1 - index),
        0,
      );
    const remainder = (total * 10) % 11;
    return Number(digits[length]) === (remainder === 10 ? 0 : remainder);
  };
  if (!validDigit(9) || !validDigit(10))
    throw new HttpsError('invalid-argument', 'Informe um CPF válido.');
  return digits;
}
async function assertCpfAvailable(cpf: string, excludedPath: string) {
  const duplicateSnapshots = await Promise.all([
    db.collection('people').where('cpf', '==', cpf).limit(2).get(),
    db.collection('people').where('cpfCnpj', '==', cpf).limit(2).get(),
    db.collection('sources').where('cpf', '==', cpf).limit(2).get(),
    db.collection('sources').where('cpfCnpj', '==', cpf).limit(2).get(),
  ]);
  const duplicatePaths = new Set(
    duplicateSnapshots.flatMap((snapshot) =>
      snapshot.docs.map((record) => `${record.ref.parent.id}/${record.id}`),
    ),
  );
  duplicatePaths.delete(excludedPath);
  if (duplicatePaths.size)
    throw new HttpsError(
      'already-exists',
      'Este CPF já pertence a outro cadastro.',
    );
}
function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}
function displayId(id: string) {
  return `UL26-${id.slice(0, 8).toUpperCase()}`;
}
function phoneHash(phone: string) {
  return createHash('sha256').update(phone).digest('hex');
}

function whatsappRecipient(value: unknown) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13))
    digits = digits.slice(2);
  if (digits.length === 10) digits = `${digits.slice(0, 2)}9${digits.slice(2)}`;
  return digits.length === 11 ? `55${digits}` : '';
}

function firstName(value: unknown) {
  return cleanText(value, 180).split(/\s+/).filter(Boolean)[0] || 'Integrante';
}

function communicationNotificationTime(data: Record<string, any>) {
  for (const value of [data.createdAt, data.acceptedAt, data.attemptedAt]) {
    if (value instanceof Timestamp) return value.toMillis();
  }
  return 0;
}

async function latestProfileCompletionNotification(personId: string) {
  const snapshot = await db
    .collection('assistant_notifications')
    .where('personId', '==', personId)
    .get();
  return (
    snapshot.docs
      .filter((record) => record.data().type === 'supporter_profile_completion')
      .sort(
        (a, b) =>
          communicationNotificationTime(b.data()) -
          communicationNotificationTime(a.data()),
      )[0]?.ref ?? null
  );
}

async function markProfileCompletionNotification(
  personId: string,
  patch: Record<string, any>,
) {
  const ref = await latestProfileCompletionNotification(personId);
  if (ref)
    await ref.set(
      { ...patch, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
}

async function sendWhatsappTemplate(phone:string, context?:{id:string;tenantId?:string}) {
  return trackedWhatsAppSend(db,{key:context?.id?'classic:'+context.id:undefined,tenantId:context?.tenantId||null,source:'profile_completion',recipient:phone},()=>rawSendWhatsappTemplate(phone));
}
async function sendWhatsappText(phone:string,body:string,context?:{id:string;tenantId?:string}) {
  return trackedWhatsAppSend(db,{key:context?.id?'classic:'+context.id:undefined,tenantId:context?.tenantId||null,source:'music_communication',recipient:phone},()=>rawSendWhatsappText(phone,body));
}
async function rawSendWhatsappTemplate(phone: string) {
  const token = (await integrationSecretValue(metaToken)).trim();
  const phoneNumberId = (await integrationSecretValue(whatsappPhoneNumberId)).trim();
  if (!token || !phoneNumberId)
    throw Object.assign(new HttpsError(
      'failed-precondition',
      'A integração do WhatsApp não está configurada.',
    ),{beforeSend:true});
  const response = await fetch(
    `https://graph.facebook.com/v26.0/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: phone,
        type: 'template',
        template: {
          name: whatsappTemplateName,
          language: { code: whatsappTemplateLanguage },
        },
      }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = cleanText(
      payload?.error?.error_user_msg ||
        payload?.error?.message ||
        `Erro ${response.status}`,
      500,
    );
    throw Object.assign(new Error(detail || 'A Meta recusou o envio.'),{sendRejected:true});
  }
  return cleanText(payload?.messages?.[0]?.id, 300);
}

async function rawSendWhatsappText(phone: string, body: string) {
  const token = (await integrationSecretValue(metaToken)).trim();
  const phoneNumberId = (await integrationSecretValue(whatsappPhoneNumberId)).trim();
  if (!token || !phoneNumberId)
    throw Object.assign(new HttpsError(
      'failed-precondition',
      'A integração do WhatsApp não está configurada.',
    ),{beforeSend:true});
  const response = await fetch(
    `https://graph.facebook.com/v26.0/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: phone,
        type: 'text',
        text: { preview_url: true, body },
      }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    const metaError = payload?.error || {};
    const detail = cleanText(
      metaError.error_user_msg ||
        metaError.message ||
        `Erro ${response.status}`,
      500,
    );
    const diagnostic = [
      detail || 'A Meta recusou o envio.',
      metaError.code ? `código ${metaError.code}` : '',
      metaError.error_subcode ? `subcódigo ${metaError.error_subcode}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    throw Object.assign(new Error(diagnostic),{sendRejected:true});
  }
  return cleanText(payload?.messages?.[0]?.id, 300);
}

async function sendManualMusicCommunication(
  profile: { id: string; role: AppRole; name: string },
  raw: any,
) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem realizar disparos.',
    );
  const message = cleanText(raw?.message, 3500);
  const link = cleanText(raw?.link, 500);
  const requestedIds: string[] = Array.from(
    new Set<string>(
      (Array.isArray(raw?.recipientIds) ? raw.recipientIds : [])
        .map((value: unknown) => cleanText(value, 160))
        .filter(Boolean),
    ),
  ).slice(0, 250);
  if (!message)
    throw new HttpsError('invalid-argument', 'Digite o texto da mensagem.');
  if (!requestedIds.length)
    throw new HttpsError(
      'invalid-argument',
      'Nenhum destinatário foi selecionado.',
    );

  const records = await Promise.all(
    requestedIds.map((id) => db.collection('people').doc(id).get()),
  );
  const recipients = records
    .filter((record) => record.exists)
    .map((record) => ({ id: record.id, ...record.data()! }))
    .filter(
      (person: any) =>
        person.status === 'active' &&
        person.participation === 'supporter' &&
        Boolean(whatsappRecipient(person.phone)),
    )
    .map((person: any) => ({
      id: person.id,
      name: cleanText(person.name, 180),
      tenantId: typeof person.tenantId === "string" ? person.tenantId : undefined,
      phone: whatsappRecipient(person.phone),
    }));
  if (!recipients.length)
    throw new HttpsError(
      'failed-precondition',
      'Nenhum apoiador ativo com telefone válido foi encontrado.',
    );

  const campaignRef = db.collection('communication_campaigns').doc();
  await campaignRef.set({
    type: 'manual_music_communication',
    messagePreview: message,
    audience: 'selected_music_team_supporters',
    totalRecipients: recipients.length,
    status: 'sending',
    createdBy: profile.id,
    createdByName: profile.name,
    createdAt: FieldValue.serverTimestamp(),
  });

  let accepted = 0;
  let failed = 0;
  for (let index = 0; index < recipients.length; index += 5) {
    const group = recipients.slice(index, index + 5);
    await Promise.all(
      group.map(async (person) => {
        const notificationRef = db.collection('assistant_notifications').doc();
        const personalizedBody = message
          .replaceAll('{{nome}}', firstName(person.name))
          .trim();
        const body =
          link && !personalizedBody.includes(link)
            ? `${personalizedBody}\n\n${link}`
            : personalizedBody;
        await notificationRef.set({
          type: 'manual_music_communication',
          campaignId: campaignRef.id,
          personId: person.id,
          personName: person.name,
          phone: person.phone,
          messagePreview: body,
          status: 'sending',
          attemptedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
        });
        try {
          const messageId = await sendWhatsappText(person.phone, body,{id:notificationRef.id,tenantId:person.tenantId});
          accepted += 1;
          await notificationRef.set(
            {
              status: 'accepted',
              messageId,
              acceptedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        } catch (error: any) {
          failed += 1;
          await notificationRef.set(
            {
              status: 'failed',
              error: cleanText(error?.message || error, 500),
              failedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
      }),
    );
  }
  await campaignRef.set(
    {
      status: failed
        ? accepted
          ? 'completed_with_errors'
          : 'failed'
        : 'completed',
      accepted,
      failed,
      completedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  return {
    campaignId: campaignRef.id,
    total: recipients.length,
    accepted,
    failed,
  };
}

async function sendMissingChurchCompletionCampaign(profile: {
  id: string;
  role: AppRole;
  name: string;
}) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem realizar disparos.',
    );
  const peopleSnapshot = await db
    .collection('people')
    .where('status', '==', 'active')
    .get();
  const recipients = peopleSnapshot.docs
    .filter((record) => {
      const data = record.data();
      return (
        data.participation === 'supporter' &&
        !cleanText(data.churchCommunityId, 120) &&
        Boolean(whatsappRecipient(data.phone))
      );
    })
    .map((record) => ({
      id: record.id,
      name: cleanText(record.data().name, 180),
      tenantId: typeof record.data().tenantId === "string" ? record.data().tenantId : undefined,
      phone: whatsappRecipient(record.data().phone),
    }));
  if (!recipients.length)
    throw new HttpsError(
      'failed-precondition',
      'Nenhum apoiador sem paróquia/capela e com telefone válido foi encontrado.',
    );
  const campaignRef = db.collection('communication_campaigns').doc();
  await campaignRef.set({
    type: 'supporter_profile_completion',
    templateName: whatsappTemplateName,
    messagePreview: profileCompletionMessagePreview,
    audience: 'active_supporters_missing_church',
    totalRecipients: recipients.length,
    status: 'sending',
    createdBy: profile.id,
    createdByName: profile.name,
    createdAt: FieldValue.serverTimestamp(),
  });

  let accepted = 0;
  let failed = 0;
  for (let index = 0; index < recipients.length; index += 5) {
    const group = recipients.slice(index, index + 5);
    await Promise.all(
      group.map(async (person) => {
        const notificationRef = db.collection('assistant_notifications').doc();
        const common = {
          type: 'supporter_profile_completion',
          campaignId: campaignRef.id,
          personId: person.id,
          personName: person.name,
          phone: person.phone,
          templateName: whatsappTemplateName,
          messagePreview: profileCompletionMessagePreview,
          completionUrl: `${appOrigin}/completar`,
          initialMissingChurch: true,
        };
        await notificationRef.set({
          ...common,
          status: 'sending',
          attemptedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
        });
        try {
          const messageId = await sendWhatsappTemplate(person.phone,{id:notificationRef.id,tenantId:person.tenantId});
          accepted += 1;
          await notificationRef.set(
            {
              status: 'accepted',
              messageId,
              acceptedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
          if (messageId) {
            const statusSnapshot = await db
              .collection('assistant_message_statuses')
              .doc(messageId)
              .get();
            if (statusSnapshot.exists) {
              const statusData = statusSnapshot.data()!;
              await notificationRef.set(
                {
                  status: statusData.status || 'accepted',
                  statusUpdatedAt:
                    statusData.receivedAt || FieldValue.serverTimestamp(),
                  ...(statusData.error ? { error: statusData.error } : {}),
                },
                { merge: true },
              );
            }
          }
        } catch (error: any) {
          failed += 1;
          await notificationRef.set(
            {
              status: 'failed',
              error: cleanText(error?.message || error, 500),
              failedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true },
          );
        }
      }),
    );
  }
  await campaignRef.set(
    {
      status: failed
        ? accepted
          ? 'completed_with_errors'
          : 'failed'
        : 'completed',
      accepted,
      failed,
      completedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  await db.collection('auditLogs').add({
    action: 'communications.supporter_profile_completion_sent',
    actorId: profile.id,
    campaignId: campaignRef.id,
    recipients: recipients.length,
    accepted,
    failed,
    createdAt: FieldValue.serverTimestamp(),
  });
  return {
    campaignId: campaignRef.id,
    recipients: recipients.length,
    accepted,
    failed,
  };
}

type Coordinates = { latitude: number; longitude: number };
const knownCatholicCommunityCoordinates =
  catholicCommunityCoordinates as Record<
    string,
    Coordinates & { quality?: string; matchedAddress?: string; score?: number }
  >;
const catholicRegionCoordinates = (() => {
  const grouped = new Map<string, Coordinates[]>();
  for (const community of catholicCommunities) {
    const coordinates = knownCatholicCommunityCoordinates[community.id];
    if (!coordinates) continue;
    const current = grouped.get(community.region) ?? [];
    current.push(coordinates);
    grouped.set(community.region, current);
  }
  return new Map(
    [...grouped].map(([regionName, coordinates]) => [
      regionName,
      {
        latitude:
          coordinates.reduce((sum, item) => sum + Number(item.latitude), 0) /
          coordinates.length,
        longitude:
          coordinates.reduce((sum, item) => sum + Number(item.longitude), 0) /
          coordinates.length,
      },
    ]),
  );
})();

function locationCacheId(address: string) {
  return createHash('sha256').update(address.toLowerCase()).digest('hex');
}

async function geocodeAddress(address: string): Promise<Coordinates | null> {
  const normalizedAddress = cleanText(address, 400);
  if (!normalizedAddress) return null;
  const cacheRef = db
    .collection('location_cache')
    .doc(locationCacheId(normalizedAddress));
  const cached = await cacheRef.get();
  if (cached.exists) {
    const data = cached.data()!;
    if (Number.isFinite(data.latitude) && Number.isFinite(data.longitude))
      return {
        latitude: Number(data.latitude),
        longitude: Number(data.longitude),
      };
    if (data.notFound === true) return null;
  }
  const query = /distrito federal|bras[ií]lia|\bdf\b/i.test(normalizedAddress)
    ? normalizedAddress
    : `${normalizedAddress}, Distrito Federal, Brasil`;
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  url.searchParams.set('countrycodes', 'br');
  url.searchParams.set('q', query);
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'Accept-Language': 'pt-BR,pt;q=0.9',
      'User-Agent': 'Campanha-Ulissis-Lima/1.0 (campanha-ulissis-lima.web.app)',
    },
  });
  if (!response.ok)
    throw new Error(`Geocodificação indisponível (${response.status}).`);
  const result = (await response.json()) as Array<{ lat: string; lon: string }>;
  const first = result[0];
  const coordinates = first
    ? { latitude: Number(first.lat), longitude: Number(first.lon) }
    : null;
  await cacheRef.set({
    address: normalizedAddress,
    latitude: coordinates?.latitude ?? null,
    longitude: coordinates?.longitude ?? null,
    notFound: !coordinates,
    updatedAt: FieldValue.serverTimestamp(),
  });
  return coordinates;
}

function distanceKm(from: Coordinates, to: Coordinates) {
  const earthRadiusKm = 6371;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function detailedCatholicRegion(community: CatholicCommunity) {
  const normalize = (value: string) =>
    cleanText(value, 400)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const address = normalize(community.address);
  const region = normalize(community.region);
  if (region.includes('taguatinga') || address.includes('taguatinga')) {
    if (/taguatinga norte|m norte|setor g norte|\bqnl\b|\bqnm\b/.test(address))
      return 'Taguatinga Norte';
    if (
      /taguatinga sul|\bqsa\b|\bqsb\b|\bqsc\b|\bqsd\b|\bqse\b|\bqsf\b/.test(
        address,
      )
    )
      return 'Taguatinga Sul';
    if (
      /taguatinga centro|setor central|praca central|praca do relogio|\bcnb\b|\bcnc\b|\bcnd\b/.test(
        address,
      )
    )
      return 'Taguatinga Centro';
  }
  if (region.includes('ceilandia') || address.includes('ceilandia')) {
    if (/ceilandia norte|\beqnn\b|\bqnn\b/.test(address))
      return 'Ceilândia Norte';
    if (/ceilandia sul|p sul|\beqnm\b|\bqnm\b|\beqnp\b|\bqnp\b/.test(address))
      return 'Ceilândia Sul';
    if (/ceilandia centro|setor central/.test(address))
      return 'Ceilândia Centro';
  }
  return community.region;
}

function resolveChurchLocation(value: unknown): ChurchLocation {
  const id = cleanText(value, 100);
  const community = catholicCommunityById.get(id);
  if (!community)
    throw new HttpsError(
      'invalid-argument',
      'Selecione uma paróquia ou capela válida na lista de sugestões.',
    );
  return {
    churchCommunityId: community.id,
    churchType: community.type === 'chapel' ? 'chapel' : 'parish',
    churchName: community.name,
    churchAddress: community.address,
    churchRegion: detailedCatholicRegion(community),
    churchParentParishName: community.parentParishName,
  };
}

async function currentProfile(uid?: string, allowManaged=false) {
  if (!uid)
    throw new HttpsError('unauthenticated', 'Faça login para continuar.');
  const snap = await db.collection('users').doc(uid).get();
  if (!snap.exists || snap.data()?.active !== true)
    throw new HttpsError('permission-denied', 'Acesso não autorizado.');
  if(!allowManaged)await requireLegacyMandatoBoundary(db,uid);
  return { id: snap.id, ...snap.data() } as {
    id: string;
    role: AppRole;
    accessScope?: 'full' | 'territory_agenda';
    leaderId?: string;
    name: string;
    email: string;
    active: boolean;
    tenantId?: string;
    platformRole?: string;
  };
}

async function runComplianceCheck(profile: { id: string; role: AppRole; tenantId?: string }, raw: any) {
  if (profile.role !== 'admin') throw new HttpsError('permission-denied', 'Acesso restrito ao administrador.');
  if (!profile.tenantId) throw new HttpsError('failed-precondition', 'O usuário não está vinculado a um cliente.');
  const validation = validateCnpj(raw?.cnpj);
  const inputCnpj = String(raw?.cnpj ?? '').slice(0, 40);
  let receita: ReceitaData | undefined;
  let unavailable = '';
  const template = String(process.env.COMPLIANCE_RECEITA_URL || '').trim();
  if (validation.valid && template) {
    try {
      const response = await fetch(template.replace('{cnpj}', validation.digits), { signal: AbortSignal.timeout(15_000), headers: { accept: 'application/json' } });
      if (response.status === 404) unavailable = 'CNPJ não encontrado na fonte Receita Federal.';
      else if (!response.ok) unavailable = `Fonte Receita Federal respondeu HTTP ${response.status}.`;
      else receita = await response.json() as ReceitaData;
    } catch (error) { unavailable = error instanceof Error ? error.message : 'Fonte Receita Federal indisponível.'; }
  }
  const result = buildComplianceMatrix({ cnpj: validation.valid ? validation.digits : inputCnpj, receita, sourceConfigured: {
    'MDS / SUAS': Boolean(process.env.COMPLIANCE_MDS_URL), CNES: Boolean(process.env.COMPLIANCE_CNES_URL), CAUC: Boolean(process.env.COMPLIANCE_CAUC_URL), Transferegov: Boolean(process.env.COMPLIANCE_TRANSFEREGOV_URL), 'Transparência: CEIS/CNEP/CEPIM': Boolean(process.env.COMPLIANCE_TRANSPARENCIA_URL),
  }});
  if (unavailable) result.checks[0] = { ...result.checks[0], status: unavailable.includes('não encontrado') ? 'not_found' : 'unavailable', observation: `${unavailable} Falha técnica não equivale a irregularidade.` };
  const persistedResult = JSON.parse(JSON.stringify(result)) as typeof result;
  const sourcePayload = receita ? JSON.parse(JSON.stringify(receita)) as ReceitaData : null;
  const serialized = JSON.stringify({ result: persistedResult, sourcePayload });
  if (Buffer.byteLength(serialized, 'utf8') > 800_000) throw new HttpsError('resource-exhausted', 'A resposta da fonte excede o limite seguro de armazenamento.');
  const queryRef = db.collection('complianceCnpjQueries').doc();
  const batch = db.batch();
  const saved = {
    tenantId: profile.tenantId,
    requestedBy: profile.id,
    inputCnpj,
    cnpj: persistedResult.cnpj,
    valid: persistedResult.validation.valid,
    result: persistedResult,
    sourcePayload,
    source: template ? 'Receita Federal por endpoint configurado' : 'Validação local; fonte Receita Federal não configurada',
    checkedAt: persistedResult.checks[0]?.checkedAt || new Date().toISOString(),
    createdAt: FieldValue.serverTimestamp(),
  };
  batch.set(queryRef, saved);
  if (validation.valid) {
    const latestId = createHash('sha256').update(`${profile.tenantId}:${validation.digits}`).digest('hex');
    batch.set(db.collection('complianceCnpjLatest').doc(latestId), {
      ...saved,
      queryId: queryRef.id,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  batch.set(db.collection('auditLogs').doc(), {
    tenantId: profile.tenantId,
    action: 'compliance.cnpj_consulted',
    actorId: profile.id,
    targetId: validation.valid ? validation.digits : 'invalid-cnpj',
    queryId: queryRef.id,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  return { ...persistedResult, saved: true, queryId: queryRef.id };
}

async function getCampaignDashboardSummary(profile: {
  role: AppRole;
  tenantId?: string;
}) {
  if (!['admin', 'leader'].includes(profile.role))
    throw new HttpsError('permission-denied', 'Acesso não autorizado.');

  const [peopleSnapshot, sourcesSnapshot] = await Promise.all([
    db
      .collection('people')
      .where('tenantId', '==', profile.tenantId || 'ulissis-lima-2026')
      .get(),
    db
      .collection('sources')
      .where('tenantId', '==', profile.tenantId || 'ulissis-lima-2026')
      .get(),
  ]);
  const people = peopleSnapshot.docs.map(
    (record) => ({ id: record.id, ...record.data() }) as any,
  );
  const sources = sourcesSnapshot.docs.map(
    (record) => ({ id: record.id, ...record.data() }) as any,
  );
  const descendantsOf = (personId: string) =>
    people.filter(
      (candidate) =>
        candidate.parentId === personId ||
        candidate.referrerPersonId === personId ||
        (Array.isArray(candidate.ancestorIds) &&
          candidate.ancestorIds.includes(personId)),
    );
  const ranking = [
    ...sources.map((source) => {
      const directCount = people.filter(
        (person) =>
          person.sourceId === source.id &&
          !person.parentId &&
          !person.referrerPersonId,
      ).length;
      const totalCount = people.filter((person) =>
        source.type === 'leader'
          ? person.rootLeaderId === source.id || person.sourceId === source.id
          : person.sourceId === source.id,
      ).length;
      return {
        id: `source-${source.id}`,
        name: cleanText(source.name, 180),
        leaderName: '',
        kind: source.type === 'leader' ? 'Líder' : 'Origem',
        directCount,
        count: totalCount,
      };
    }),
    ...people
      .filter((person) => person.participation === 'supporter')
      .map((person) => ({
        id: `person-${person.id}`,
        name: cleanText(person.name, 180),
        leaderName: cleanText(person.sourceName, 180),
        kind: 'Apoiador',
        directCount: people.filter(
          (candidate) =>
            candidate.parentId === person.id ||
            candidate.referrerPersonId === person.id,
        ).length,
        count: descendantsOf(person.id).length,
      })),
  ]
    .filter((entry) => entry.count > 0)
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.directCount - a.directCount ||
        a.name.localeCompare(b.name, 'pt-BR'),
    )
    .slice(0, 80);

  const supporters = people.filter(
    (person) => person.participation === 'supporter',
  ).length;
  const activePersonIds = new Set(people.map((person) => person.id));
  const network = [
    ...sources.map((source) => ({
      id: `source-${source.id}`,
      recordId: source.id,
      parentId: null,
      name: cleanText(source.name, 180),
      kind: source.type === 'leader' ? 'Líder' : 'Campanha/origem',
      participation: null,
      directCount: people.filter(
        (person) =>
          person.sourceId === source.id &&
          !activePersonIds.has(
            person.parentId || person.referrerPersonId || '',
          ),
      ).length,
      count: people.filter((person) =>
        source.type === 'leader'
          ? person.rootLeaderId === source.id || person.sourceId === source.id
          : person.sourceId === source.id,
      ).length,
    })),
    ...people.map((person) => {
      const parentPersonId = person.parentId || person.referrerPersonId || '';
      const descendants = descendantsOf(person.id);
      return {
        id: `person-${person.id}`,
        recordId: person.id,
        parentId: activePersonIds.has(parentPersonId)
          ? `person-${parentPersonId}`
          : `source-${person.sourceId}`,
        name: cleanText(person.name, 180),
        kind: person.participation === 'supporter' ? 'Apoiador' : 'Eleitor',
        participation:
          person.participation === 'supporter' ? 'supporter' : 'voter',
        directCount: people.filter(
          (candidate) =>
            candidate.parentId === person.id ||
            candidate.referrerPersonId === person.id,
        ).length,
        count: descendants.length + 1,
      };
    }),
  ];
  return {
    metrics: {
      supporters,
      voters: people.length - supporters,
      activeOrigins: sources.length,
      groupClicks: people.filter((person) => Boolean(person.groupClickedAt))
        .length,
    },
    ranking,
    network,
  };
}

function requireRecentLogin(request: any) {
  const authenticatedAt = Number(request.auth?.token?.auth_time ?? 0);
  const ageSeconds = Math.floor(Date.now() / 1000) - authenticatedAt;
  if (!authenticatedAt || ageSeconds > 300)
    throw new HttpsError(
      'failed-precondition',
      'Confirme novamente a senha do administrador antes de excluir.',
    );
}

async function resolveOrigin(inviterSlug: string): Promise<Origin> {
  const people = await db
    .collection('people')
    .where('referralSlug', '==', inviterSlug)
    .limit(1)
    .get();
  if (!people.empty) {
    const ref = people.docs[0];
    const data = ref.data();
    if (data.status !== 'active' || data.participation !== 'supporter')
      throw new HttpsError('not-found', 'Este convite não está ativo.');
    return {
      tenantId: cleanText(data.tenantId, 100) || 'ulissis-lima-2026',
      sourceId: data.sourceId,
      sourceName: data.sourceName,
      sourceType: data.sourceType,
      rootLeaderId: data.rootLeaderId ?? null,
      parentId: ref.id,
      referrerPersonId: ref.id,
      ancestorIds: [...(data.ancestorIds ?? []), ref.id].slice(-30),
      depth: Number(data.depth ?? 0) + 1,
    };
  }
  const sources = await db
    .collection('sources')
    .where('slug', '==', inviterSlug)
    .where('active', '==', true)
    .limit(1)
    .get();
  if (sources.empty)
    throw new HttpsError('not-found', 'Este convite não está ativo.');
  const source = sources.docs[0];
  const data = source.data();
  let rootLeaderId = data.rootLeaderId ?? data.leaderId ?? null;
  if (!['leader', 'administrator'].includes(data.type)) {
    const leandro = await db
      .collection('sources')
      .where('type', '==', 'leader')
      .where('name', '==', 'Leandro de Oliveira Araújo')
      .where('active', '==', true)
      .limit(1)
      .get();
    if (!leandro.empty) rootLeaderId = leandro.docs[0].id;
  }
  return {
    tenantId: cleanText(data.tenantId, 100) || 'ulissis-lima-2026',
    sourceId: source.id,
    sourceName: data.name,
    sourceType: data.type,
    rootLeaderId,
    parentId: null,
    referrerPersonId: null,
    ancestorIds: [],
    depth: 1,
  };
}

async function createPersonRecord(input: {
  name: string;
  phone: string;
  participation: Participation;
  origin: Origin;
  createdBy: string;
  church?: ChurchLocation;
  neighborhood?: string;
}) {
  await requireLegacyMandatoTenant(db,input.origin.tenantId);
  const duplicate = await db
    .collection('people')
    .where('phoneHash', '==', phoneHash(input.phone))
    .get();
  if (
    duplicate.docs.some(
      (item) =>
        item.data().status === 'active' &&
        (item.data().tenantId || 'ulissis-lima-2026') === input.origin.tenantId,
    )
  )
    throw new HttpsError(
      'already-exists',
      'Este WhatsApp já possui cadastro ativo.',
    );
  const ref = db.collection('people').doc();
  const personDisplayId = displayId(ref.id);
  const canInvite = input.participation === 'supporter';
  const referralSlug = canInvite
    ? `${slugify(input.name)}-${personDisplayId.toLowerCase()}`
    : null;
  const clickToken = db.collection('_tokens').doc().id;
  await db.runTransaction(async tx=>{
    await requireLegacyMandatoTenant(db,input.origin.tenantId,tx);
    tx.set(ref,{
    displayId: personDisplayId,
    name: input.name,
    phone: input.phone,
    phoneHash: phoneHash(input.phone),
    participation: input.participation,
    collaborationType:
      input.participation === 'supporter' ? 'unconfirmed' : null,
    ...input.origin,
    referralSlug,
    clickToken,
    groupId: null,
    groupClickedAt: null,
    churchCommunityId: input.church?.churchCommunityId || null,
    churchType: input.church?.churchType || null,
    churchName: input.church?.churchName || null,
    churchAddress: input.church?.churchAddress || null,
    churchRegion: input.church?.churchRegion || null,
    churchParentParishName: input.church?.churchParentParishName || null,
    neighborhood: input.neighborhood || null,
    status: 'active',
    createdBy: input.createdBy,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  });
  return {
    personId: ref.id,
    displayId: personDisplayId,
    referralSlug,
    personalUrl: referralSlug ? `${appOrigin}/a/${referralSlug}` : null,
    groupClickUrl: referralSlug
      ? `${appOrigin}/grupo/${ref.id}/${clickToken}`
      : null,
  };
}

export const registerPublic = onCall(
  { ...callableOptions, secrets: integrationSecretBindings([financeSyncToken]) },
  async (request) => {
    if (
      ['syncCompletedContractToFinance', 'syncContractToFinance'].includes(
        request.data?.action,
      )
    ) {
      if (!(await validFinanceSyncToken(request.data?.syncToken)))
        throw new HttpsError('unauthenticated', 'Integração não autorizada.');
      return syncCompletedContractRecord(
        request.data?.contract,
        cleanText(request.data?.allocationPhase, 20),
        cleanText(request.data?.financialStage, 20),
      );
    }
    if (request.data?.action === 'syncContractRosterOnly') {
      if (!(await validFinanceSyncToken(request.data?.syncToken)))
        throw new HttpsError('unauthenticated', 'Integração não autorizada.');
      const contract = request.data?.contract;
      const payload = financeContractPayload(
        contract,
        cleanText(request.data?.allocationPhase, 20),
        cleanText(request.data?.financialStage, 20),
      );
      return syncContractToCampaignRoster(contract, payload);
    }
    if (request.data?.action === 'reconcileContractCoordinatorRoles') {
      if (!(await validFinanceSyncToken(request.data?.syncToken)))
        throw new HttpsError('unauthenticated', 'Integração não autorizada.');
      return reconcileContractCoordinatorRoles();
    }
    if (request.data?.action === 'reconcileContractRegistry') {
      if (!(await validFinanceSyncToken(request.data?.syncToken)))
        throw new HttpsError('unauthenticated', 'Integração não autorizada.');
      return reconcileContractRegistry(request.data?.activeContractIds);
    }
    if (request.data?.action === 'auditContractLinkedPerson') {
      if (!(await validFinanceSyncToken(request.data?.syncToken)))
        throw new HttpsError('unauthenticated', 'Integração não autorizada.');
      return auditContractLinkedPerson(request.data?.name);
    }
    if (request.data?.action === 'mergeDuplicateFinancePerson') {
      if (!(await validFinanceSyncToken(request.data?.syncToken)))
        throw new HttpsError('unauthenticated', 'Integração não autorizada.');
      return mergeDuplicateFinancePerson(request.data);
    }
    if (request.data?.action === 'repairMistakenFinanceDuplicateDecisions') {
      if (!(await validFinanceSyncToken(request.data?.syncToken)))
        throw new HttpsError('unauthenticated', 'Integração não autorizada.');
      return repairMistakenFinanceDuplicateDecisions(request.data?.names);
    }
    if (request.data?.action === 'cancelRemovedContractByCpf') {
      if (!(await validFinanceSyncToken(request.data?.syncToken)))
        throw new HttpsError('unauthenticated', 'Integração não autorizada.');
      return cancelRemovedContractByCpf(request.data?.cpf, request.data?.name);
    }
    if (request.data?.action === 'reviewFinanceDuplicate')
      return reviewFinanceDuplicateRecord(request);
    if (request.data?.action === 'getSupporterCompletion')
      return getSupporterCompletionData(request);
    if (request.data?.action === 'findSupporterCompletion')
      return findSupporterCompletion(request);
    if (request.data?.action === 'completeSupporterProfile')
      return saveSupporterCompletion(request);
    const name = cleanText(request.data?.name);
    const phone = cleanPhone(request.data?.phone);
    const participation =
      request.data?.participation === 'supporter' ? 'supporter' : 'voter';
    const inviterSlug = cleanText(request.data?.inviterSlug, 100).toLowerCase();
    const neighborhood = cleanText(request.data?.neighborhood, 120);
    if (
      name.length < 3 ||
      !inviterSlug ||
      (participation === 'supporter' && !neighborhood)
    )
      throw new HttpsError(
        'invalid-argument',
        'Preencha os dados obrigatórios.',
      );
    const origin = await resolveOrigin(inviterSlug);
    return createPersonRecord({
      name,
      phone,
      participation,
      origin,
      createdBy: 'public',
      church:
        participation === 'supporter'
          ? resolveChurchLocation(request.data?.churchCommunityId)
          : undefined,
      neighborhood: participation === 'supporter' ? neighborhood : undefined,
    });
  },
);

function completionTokenHash(token: string) {
  return createHash('sha256')
    .update(`supporter-profile:${token}`)
    .digest('hex');
}

function supporterMissingFields(data: Record<string, any>) {
  return {
    phone: false,
    church: !cleanText(data.churchCommunityId, 120),
    neighborhood: false,
  };
}

function publicCompletionAttemptKey(request: any, identifier: string) {
  const forwarded = cleanText(
    request.rawRequest?.headers?.['x-forwarded-for'],
    200,
  )
    .split(',')[0]
    .trim();
  const address =
    forwarded || cleanText(request.rawRequest?.ip, 100) || 'unknown';
  return createHash('sha256')
    .update(`completion-attempt:${address}:${identifier}`)
    .digest('hex');
}

async function enforcePublicCompletionRateLimit(
  request: any,
  identifier: string,
) {
  const ref = db
    .collection('publicCompletionAttempts')
    .doc(publicCompletionAttemptKey(request, identifier));
  const now = Timestamp.now();
  const windowMs = 15 * 60 * 1000;
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data() || {};
    const windowStartedAt =
      data.windowStartedAt instanceof Timestamp ? data.windowStartedAt : null;
    const withinWindow = Boolean(
      windowStartedAt && now.toMillis() - windowStartedAt.toMillis() < windowMs,
    );
    const attempts = withinWindow ? Number(data.attempts || 0) : 0;
    if (attempts >= 8)
      throw new HttpsError(
        'resource-exhausted',
        'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
      );
    transaction.set(
      ref,
      {
        attempts: attempts + 1,
        windowStartedAt: withinWindow ? windowStartedAt : now,
        updatedAt: now,
      },
      { merge: true },
    );
  });
}

async function findSupporterCompletion(request: any) {
  const candidates = new Map<string, QueryDocumentSnapshot>();
  let completedContractName = '';
  const requestedTenantId =
    cleanText(request.data?.tenantId, 100) || 'ulissis-lima-2026';
  await requireLegacyMandatoTenant(db,requestedTenantId);
  const cpfInput = cleanText(request.data?.cpf, 30);
  const phoneInput = cleanText(request.data?.phone, 30);
  if (!cpfInput && !phoneInput)
    throw new HttpsError('invalid-argument', 'Informe o CPF ou o WhatsApp.');

  if (cpfInput) {
    const cpf = cleanCpf(cpfInput);
    await enforcePublicCompletionRateLimit(request, `cpf:${cpf}`);
    const [byCpf, byCpfCnpj] = await Promise.all([
      db.collection('people').where('cpf', '==', cpf).limit(3).get(),
      db.collection('people').where('cpfCnpj', '==', cpf).limit(3).get(),
    ]);
    for (const record of [...byCpf.docs, ...byCpfCnpj.docs]) {
      const data = record.data();
      if (
        data.status === 'active' &&
        data.participation === 'supporter' &&
        (data.tenantId || 'ulissis-lima-2026') === requestedTenantId
      )
        candidates.set(record.id, record);
    }
    if (candidates.size === 0) {
      const [contractorsSnapshot, peopleSnapshot] = await Promise.all([
        db.collection('financeContractors').get(),
        db.collection('people').get(),
      ]);
      const matchingContractors = contractorsSnapshot.docs.filter((record) => {
        const data = record.data();
        return (
          data.active !== false &&
          data.contractStatus !== 'Cancelado' &&
          (data.tenantId || 'ulissis-lima-2026') === requestedTenantId &&
          financeDigits(data.cpfCnpj) === cpf
        );
      });
      const contractorNames = matchingContractors.map((record) =>
        cleanText(record.data().name, 180),
      );
      if (
        matchingContractors.length === 1 &&
        matchingContractors[0].data().contractStatus === 'Concluído'
      )
        completedContractName = contractorNames[0];
      const rosterMatches = peopleSnapshot.docs.filter((record) => {
        const data = record.data();
        return (
          data.status === 'active' &&
          data.participation === 'supporter' &&
          (data.tenantId || 'ulissis-lima-2026') === requestedTenantId &&
          contractorNames.some((name) => namesAgree(data.name, name))
        );
      });
      if (rosterMatches.length === 1)
        candidates.set(rosterMatches[0].id, rosterMatches[0]);
    }
  } else {
    const phone = cleanPhone(phoneInput);
    await enforcePublicCompletionRateLimit(
      request,
      `phone:${phone.slice(-11)}`,
    );
    const peopleSnapshot = await db.collection('people').get();
    for (const record of peopleSnapshot.docs) {
      const data = record.data();
      if (
        data.status === 'active' &&
        data.participation === 'supporter' &&
        (data.tenantId || 'ulissis-lima-2026') === requestedTenantId &&
        rosterPhonesEquivalent(data.phone, phone)
      )
        candidates.set(record.id, record);
    }
  }
  const genericFailure = () =>
    new HttpsError(
      'not-found',
      'Não foi possível confirmar o cadastro com esses dados.',
    );
  const tenantBrand = await publicTenantBranding(requestedTenantId);
  if (candidates.size === 0 && completedContractName)
    return { completed: true, name: completedContractName, ...tenantBrand };
  if (candidates.size !== 1) throw genericFailure();
  const person = [...candidates.values()][0];
  const data = person.data();
  await markProfileCompletionNotification(person.id, {
    linkOpenedAt: FieldValue.serverTimestamp(),
  });

  const missing = supporterMissingFields(data);
  if (!missing.church)
    return { completed: true, name: cleanText(data.name, 180), ...tenantBrand };
  const token = randomBytes(24).toString('base64url');
  const tokenHash = completionTokenHash(token);
  await db
    .collection('publicCompletionSessions')
    .doc(tokenHash)
    .set({
      personId: person.id,
      expiresAt: Timestamp.fromMillis(Date.now() + 30 * 60 * 1000),
      createdAt: FieldValue.serverTimestamp(),
    });
  await db.collection('auditLogs').add({
    action: 'supporter.public_completion_started',
    actor: 'public-shared-link',
    targetId: person.id,
    createdAt: FieldValue.serverTimestamp(),
  });
  return {
    personId: person.id,
    token,
    completed: false,
    ...tenantBrand,
  };
}

async function buildSupporterCompletionLink(
  request: { data?: Record<string, any> },
  profile: { id: string; role: AppRole; leaderId?: string },
) {
  const personId = cleanText(request.data?.personId, 120);
  const ref = db.collection('people').doc(personId);
  const snapshot = await ref.get();
  if (!snapshot.exists)
    throw new HttpsError('not-found', 'Apoiador não encontrado.');
  const data = snapshot.data()!;
  if (data.status !== 'active' || data.participation !== 'supporter')
    throw new HttpsError(
      'failed-precondition',
      'Este cadastro não pode ser complementado.',
    );
  if (
    profile.role === 'leader' &&
    data.rootLeaderId !== profile.leaderId &&
    data.sourceId !== profile.leaderId
  )
    throw new HttpsError(
      'permission-denied',
      'Este apoiador não pertence à sua rede.',
    );
  const missing = supporterMissingFields(data);
  if (!missing.church)
    throw new HttpsError(
      'failed-precondition',
      'Os dados obrigatórios deste apoiador já estão completos.',
    );
  const token = randomBytes(24).toString('base64url');
  await ref.update({
    completionTokenHash: completionTokenHash(token),
    completionLinkIssuedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return {
    url: `${appOrigin}/completar/${personId}/${token}`,
    missing,
  };
}

async function buildSupporterInviteLink(
  request: { data?: Record<string, any> },
  profile: { id: string; role: AppRole; leaderId?: string },
) {
  const personId = cleanText(request.data?.personId, 120);
  const ref = db.collection('people').doc(personId);
  const snapshot = await ref.get();
  if (!snapshot.exists)
    throw new HttpsError('not-found', 'Apoiador não encontrado.');
  const data = snapshot.data()!;
  if (data.status !== 'active' || data.participation !== 'supporter')
    throw new HttpsError(
      'failed-precondition',
      'Somente apoiadores ativos podem receber link para indicar pessoas.',
    );
  if (
    profile.role === 'leader' &&
    data.rootLeaderId !== profile.leaderId &&
    data.sourceId !== profile.leaderId
  )
    throw new HttpsError(
      'permission-denied',
      'Este apoiador não pertence à sua rede.',
    );

  const referralSlug =
    cleanText(data.referralSlug, 160).toLowerCase() ||
    `${slugify(cleanText(data.name, 180))}-${cleanText(data.displayId, 30).toLowerCase() || displayId(ref.id).toLowerCase()}`;
  if (data.referralSlug !== referralSlug) {
    const batch = db.batch();
    batch.update(ref, {
      referralSlug,
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.set(db.collection('auditLogs').doc(), {
      action: 'supporter.invite_link_created',
      targetId: ref.id,
      actorId: profile.id,
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
  }
  return {
    url: `${appOrigin}/a/${referralSlug}`,
    referralSlug,
  };
}

async function verifiedCompletionPerson(
  personIdValue: unknown,
  tokenValue: unknown,
) {
  const personId = cleanText(personIdValue, 120);
  const token = cleanText(tokenValue, 200);
  if (!personId || !token)
    throw new HttpsError(
      'invalid-argument',
      'Link de complementação inválido.',
    );
  const ref = db.collection('people').doc(personId);
  const snapshot = await ref.get();
  if (!snapshot.exists)
    throw new HttpsError('not-found', 'Cadastro não encontrado.');
  const data = snapshot.data()!;
  await requireLegacyMandatoTenant(db,String(data.tenantId||'ulissis-lima-2026'));
  const tokenHash = completionTokenHash(token);
  const sharedSessionRef = db
    .collection('publicCompletionSessions')
    .doc(tokenHash);
  const sharedSession = await sharedSessionRef.get();
  const sharedSessionData = sharedSession.data();
  const sharedSessionValid = Boolean(
    sharedSession.exists &&
    sharedSessionData?.personId === personId &&
    sharedSessionData?.expiresAt instanceof Timestamp &&
    sharedSessionData.expiresAt.toMillis() > Date.now(),
  );
  if (
    data.status !== 'active' ||
    data.participation !== 'supporter' ||
    (data.completionTokenHash !== tokenHash && !sharedSessionValid)
  )
    throw new HttpsError('permission-denied', 'Este link não está mais ativo.');
  return {
    ref,
    data,
    sharedSessionRef: sharedSessionValid ? sharedSessionRef : null,
    personalToken: data.completionTokenHash === tokenHash,
  };
}

async function getSupporterCompletionData(request: {
  data?: Record<string, any>;
}) {
  const { ref, data } = await verifiedCompletionPerson(
    request.data?.personId,
    request.data?.token,
  );
  await markProfileCompletionNotification(ref.id, {
    linkOpenedAt: FieldValue.serverTimestamp(),
  });
  const missing = supporterMissingFields(data);
  const tenantBrand = await publicTenantBranding(data.tenantId);
  return {
    name: cleanText(data.name),
    missing,
    completed: !missing.church,
    ...tenantBrand,
  };
}

async function saveSupporterCompletion(request: {
  data?: Record<string, any>;
}) {
  const { ref, data, sharedSessionRef, personalToken } =
    await verifiedCompletionPerson(request.data?.personId, request.data?.token);
  const missing = supporterMissingFields(data);
  const patch: Record<string, any> = {};
  if (missing.church)
    Object.assign(
      patch,
      resolveChurchLocation(request.data?.churchCommunityId),
    );
  if (missing.neighborhood) {
    const neighborhood = cleanText(request.data?.neighborhood, 120);
    if (!neighborhood)
      throw new HttpsError('invalid-argument', 'Informe o bairro onde mora.');
    patch.neighborhood = neighborhood;
  }
  await db.runTransaction(async batch=>{
    const current=await batch.get(ref);
    if(!current.exists||current.get('tenantId')!==data.tenantId)throw new HttpsError('aborted','O vínculo do cadastro mudou. Reabra o atendimento.');
    await requireLegacyMandatoTenant(db,String(data.tenantId||'ulissis-lima-2026'),batch);
  batch.update(ref, {
    ...patch,
    ...(personalToken ? { completionTokenHash: null } : {}),
    profileCompletedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (sharedSessionRef) batch.delete(sharedSessionRef);
  batch.set(db.collection('auditLogs').doc(), {
    action: 'supporter.profile_completed',
    actor: sharedSessionRef ? 'public-shared-link' : 'public-completion-link',
    targetId: ref.id,
    updatedFields: Object.keys(patch),
    createdAt: FieldValue.serverTimestamp(),
  });
  });
  await markProfileCompletionNotification(ref.id, {
    completedAt: FieldValue.serverTimestamp(),
  });
  return { completed: true };
}

export const getInvitation = onCall(callableOptions, async (request) => {
  const inviterSlug = cleanText(request.data?.inviterSlug, 100).toLowerCase();
  if (!inviterSlug)
    throw new HttpsError('invalid-argument', 'Convite inválido.');
  const people = await db
    .collection('people')
    .where('referralSlug', '==', inviterSlug)
    .limit(1)
    .get();
  if (!people.empty) {
    const person = people.docs[0].data();
    if (person.status !== 'active' || person.participation !== 'supporter')
      return { active: false };
    const tenantBrand = await publicTenantBranding(person.tenantId);
    return {
      inviterName: person.name,
      sourceName: person.sourceName,
      ...tenantBrand,
    };
  }
  const sources = await db
    .collection('sources')
    .where('slug', '==', inviterSlug)
    .where('active', '==', true)
    .limit(1)
    .get();
  if (sources.empty) return { active: false };
  const source = sources.docs[0].data();
  const tenantBrand = await publicTenantBranding(source.tenantId);
  return {
    inviterName: source.name,
    sourceName: source.name,
    ...tenantBrand,
  };
});

export const createPerson = onCall(
  {
    ...callableOptions,
    secrets: integrationSecretBindings([...musicMonitorSecrets, whatsappPhoneNumberId, financeSyncToken, defineSecret('BB_BANK_CONFIG_KEY')]),
    timeoutSeconds: 540,
    memory: '1GiB',
  },
  auditCallable('createPerson', async (request) => {
    callableAuditStage('profile');
    const profile = await currentProfile(request.auth?.uid,request.data?.action==='amendments');
    callableAuditScope(profile.tenantId);
    callableAuditStage('dispatch');
    if(request.data?.action==='amendments')return handleAmendments({...request,data:{...request.data,action:request.data.amendmentsAction}});
    await requireLegacyMandatoBoundary(db,request.auth?.uid,typeof request.data?.tenantId==='string'?request.data.tenantId:undefined);
    if (request.data?.action === 'compliance') return runComplianceCheck(profile, request.data);
    if (request.data?.action === 'parliamentarianCatalog') {
      if(profile.role !== 'admin') throw new HttpsError('permission-denied','Acesso restrito ao administrador.');
      try { return await parliamentarianCatalog(String(request.data.source)); } catch(e) { throw new HttpsError('unavailable',e instanceof Error?e.message:'Fonte indisponível.'); }
    }
    if (request.data?.action === 'legislativeResearch') return handleLegislativeResearch(request);
    if (request.data?.action === 'whatsappAssistant') return handleWhatsAppAssistant(request);
    if (request.data?.action === 'reimbursements') return handleReimbursements(request);

    if (request.data?.action === 'syncContractRosterFromPlatform')
      return requestContractRosterSync(profile);
    if (request.data?.action === 'getCampaignDashboardSummary')
      return getCampaignDashboardSummary(profile);
    if (request.data?.action === 'sendMissingChurchCompletionCampaign')
      return sendMissingChurchCompletionCampaign(profile);
    if (request.data?.action === 'sendManualMusicCommunication')
      return sendManualMusicCommunication(profile, request.data);
    if (request.data?.action === 'music')
      return handleMusicEvents({
        ...request,
        data: { ...request.data, action: request.data?.musicAction },
      });
    if (request.data?.action === 'saveCommunityNote')
      return saveCommunityNote(request, profile);
    if (request.data?.action === 'deleteCommunityNote')
      return deleteCommunityNote(request, profile);
    if (request.data?.action === 'adminUpdatePerson')
      return adminUpdatePerson(request, profile);
    if (request.data?.action === 'adminDeletePerson')
      return adminDeletePerson(request, profile);
    if (request.data?.action === 'adminReassignPeople') {
      if (profile.role !== 'admin')
        throw new HttpsError(
          'permission-denied',
          'Somente administradores podem redistribuir liderados.',
        );
      const personIds: string[] = Array.isArray(request.data?.personIds)
        ? [
            ...new Set<string>(
              request.data.personIds
                .map((value: unknown) => cleanText(value, 120))
                .filter((value: string) => Boolean(value)),
            ),
          ]
        : [];
      const targetLeaderId = cleanText(request.data?.targetLeaderId, 120);
      if (!personIds.length || personIds.length > 400 || !targetLeaderId)
        throw new HttpsError(
          'invalid-argument',
          'Selecione os liderados e a nova liderança.',
        );
      const target = await db.collection('sources').doc(targetLeaderId).get();
      if (
        !target.exists ||
        target.data()?.type !== 'leader' ||
        target.data()?.active === false
      )
        throw new HttpsError(
          'not-found',
          'A nova liderança não foi encontrada.',
        );
      const peopleRefs = personIds.map((id: string) =>
        db.collection('people').doc(id),
      );
      const peopleSnapshots = await db.getAll(...peopleRefs);
      const batch = db.batch();
      let reassigned = 0;
      peopleSnapshots.forEach((snapshot) => {
        if (!snapshot.exists || snapshot.data()?.status !== 'active') return;
        batch.update(snapshot.ref, {
          rootLeaderId: targetLeaderId,
          assignedLeaderId: targetLeaderId,
          assignedLeaderName: cleanText(target.data()?.name),
          assignedAt: FieldValue.serverTimestamp(),
          assignedBy: profile.id,
          updatedAt: FieldValue.serverTimestamp(),
        });
        reassigned += 1;
      });
      batch.set(db.collection('auditLogs').doc(), {
        action: 'people.reassigned_by_admin',
        targetLeaderId,
        personIds,
        reassigned,
        actorId: profile.id,
        createdAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      return { ok: true, reassigned };
    }
    if (request.data?.action === 'createSupporterCompletionLink')
      return buildSupporterCompletionLink(request, profile);
    if (request.data?.action === 'createSupporterInviteLink')
      return buildSupporterInviteLink(request, profile);
    if (request.data?.action === 'suggestEventVolunteers')
      return buildEventVolunteerSuggestions(request, profile);
    if (request.data?.action === 'importMobiliza')
      return buildMobilizaImport(request, profile, true);
    if (request.data?.action === 'auditMobiliza')
      return buildMobilizaImport(request, profile, false);
    if (request.data?.action === 'applyMobilizaAudit')
      return buildMobilizaImport(request, profile, true);
    if (request.data?.action === 'syncPaidContractMatches')
      return syncPaidContractMatches(profile);
    if (request.data?.action === 'auditRosterImport')
      return auditAndImportRoster(profile, false);
    if (request.data?.action === 'applyRosterImport')
      return auditAndImportRoster(profile, true);
    if (request.data?.action === 'auditBiaPaidRoster')
      return auditAndImportRoster(
        profile,
        false,
        biaPaidRosterRecords,
        'bia_paid_roster',
      );
    if (request.data?.action === 'applyBiaPaidRoster')
      return auditAndImportRoster(
        profile,
        true,
        biaPaidRosterRecords,
        'bia_paid_roster',
      );
    if (request.data?.action === 'auditUlissisPaidRosterFixes')
      return auditAndImportRoster(
        profile,
        false,
        ulissisPaidRosterFixes,
        'ulissis_paid_roster_fixes',
      );
    if (request.data?.action === 'applyUlissisPaidRosterFixes')
      return auditAndImportRoster(
        profile,
        true,
        ulissisPaidRosterFixes,
        'ulissis_paid_roster_fixes',
      );
    if (request.data?.action === 'applyRosterChurchReconciliation')
      return reconcileRosterChurches(profile);
    if (request.data?.action === 'auditContractLeaderLinks')
      return auditContractLeaderLinks(profile, false);
    if (request.data?.action === 'applyContractLeaderLinks')
      return auditContractLeaderLinks(profile, true);
    const name = cleanText(request.data?.name);
    const phone = cleanPhone(request.data?.phone);
    const participation =
      request.data?.participation === 'supporter' ? 'supporter' : 'voter';
    const sourceId = cleanText(request.data?.sourceId, 100);
    const neighborhood = cleanText(request.data?.neighborhood, 120);
    if (!name || !sourceId || (participation === 'supporter' && !neighborhood))
      throw new HttpsError(
        'invalid-argument',
        'Preencha os dados obrigatórios.',
      );
    const source = await db.collection('sources').doc(sourceId).get();
    if (!source.exists)
      throw new HttpsError('not-found', 'Origem não encontrada.');
    const sourceData = source.data()!;
    const currentTenantId = profile.tenantId || 'ulissis-lima-2026';
    if ((sourceData.tenantId || 'ulissis-lima-2026') !== currentTenantId)
      throw new HttpsError(
        'permission-denied',
        'Esta origem pertence a outra campanha.',
      );
    if (
      profile.role === 'leader' &&
      sourceData.rootLeaderId !== profile.leaderId &&
      sourceData.leaderId !== profile.leaderId
    )
      throw new HttpsError(
        'permission-denied',
        'Esta origem não pertence à sua rede.',
      );
    const parentId = cleanText(request.data?.parentId, 100) || null;
    let ancestorIds: string[] = [];
    let depth = 1;
    if (parentId) {
      const parent = await db.collection('people').doc(parentId).get();
      if (!parent.exists)
        throw new HttpsError('not-found', 'Indicador não encontrado.');
      const parentData = parent.data()!;
      if (parentData.sourceId !== sourceId)
        throw new HttpsError(
          'invalid-argument',
          'O indicador não pertence à origem selecionada.',
        );
      if (
        profile.role === 'leader' &&
        parentData.rootLeaderId !== profile.leaderId
      )
        throw new HttpsError(
          'permission-denied',
          'O indicador não pertence à sua rede.',
        );
      ancestorIds = [...(parentData.ancestorIds ?? []), parent.id].slice(-30);
      depth = Number(parentData.depth ?? 0) + 1;
    }
    const origin = {
      tenantId: currentTenantId,
      sourceId,
      sourceName: sourceData.name,
      sourceType: sourceData.type,
      rootLeaderId: sourceData.rootLeaderId ?? sourceData.leaderId ?? null,
      parentId,
      referrerPersonId: parentId,
      ancestorIds,
      depth,
    };
    return createPersonRecord({
      name,
      phone,
      participation,
      origin,
      createdBy: profile.id,
      church:
        participation === 'supporter'
          ? resolveChurchLocation(request.data?.churchCommunityId)
          : undefined,
      neighborhood: participation === 'supporter' ? neighborhood : undefined,
    });
  }),
);

async function saveCommunityNote(
  request: { data?: Record<string, any> },
  profile: {
    id: string;
    role: AppRole;
    accessScope?: 'full' | 'territory_agenda';
    name: string;
    tenantId?: string;
  },
) {
  if (
    !['admin', 'leader'].includes(profile.role) &&
    profile.accessScope !== 'territory_agenda'
  )
    throw new HttpsError(
      'permission-denied',
      'Você não tem permissão para editar observações.',
    );
  const communityId = cleanText(request.data?.communityId, 120);
  const note = cleanText(request.data?.note, 1500);
  if (!catholicCommunityById.has(communityId))
    throw new HttpsError('not-found', 'Paróquia ou capela não encontrada.');
  if (!note)
    throw new HttpsError(
      'invalid-argument',
      'Digite uma observação antes de salvar.',
    );
  const tenantId = profile.tenantId || 'ulissis-lima-2026';
  await db
    .collection('communityNotes')
    .doc(`${tenantId}--${communityId}`)
    .set({
      tenantId,
      communityId,
      note,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: profile.id,
      updatedByName: cleanText(profile.name),
    });
  await db.collection('auditLogs').add({
    action: 'community_note.saved',
    targetId: communityId,
    actorId: profile.id,
    createdAt: FieldValue.serverTimestamp(),
  });
  return { ok: true };
}

async function deleteCommunityNote(
  request: { data?: Record<string, any> },
  profile: {
    id: string;
    role: AppRole;
    accessScope?: 'full' | 'territory_agenda';
    tenantId?: string;
  },
) {
  if (
    !['admin', 'leader'].includes(profile.role) &&
    profile.accessScope !== 'territory_agenda'
  )
    throw new HttpsError(
      'permission-denied',
      'Você não tem permissão para excluir observações.',
    );
  const communityId = cleanText(request.data?.communityId, 120);
  if (!catholicCommunityById.has(communityId))
    throw new HttpsError('not-found', 'Paróquia ou capela não encontrada.');
  const tenantId = profile.tenantId || 'ulissis-lima-2026';
  await db
    .collection('communityNotes')
    .doc(`${tenantId}--${communityId}`)
    .delete();
  await db.collection('auditLogs').add({
    action: 'community_note.deleted',
    targetId: communityId,
    actorId: profile.id,
    createdAt: FieldValue.serverTimestamp(),
  });
  return { ok: true };
}

async function adminUpdatePerson(
  request: { data?: Record<string, any> },
  profile: { id: string; role: AppRole },
) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem editar cadastros.',
    );
  const personId = cleanText(request.data?.personId, 120);
  const ref = db.collection('people').doc(personId);
  const snapshot = await ref.get();
  if (!snapshot.exists || snapshot.data()?.status !== 'active')
    throw new HttpsError('not-found', 'Cadastro não encontrado.');
  const name = cleanText(request.data?.name);
  const phone = cleanPhone(request.data?.phone);
  const cpfInput = cleanText(request.data?.cpf, 30);
  const cpf = cpfInput ? cleanCpf(cpfInput) : '';
  const participation: Participation =
    request.data?.participation === 'voter' ? 'voter' : 'supporter';
  if (!name) throw new HttpsError('invalid-argument', 'Informe o nome.');
  const nextPhoneHash = phoneHash(phone);
  // Cadastros históricos podem compartilhar o mesmo WhatsApp. Ao editar apenas
  // outro campo, preserve esse vínculo legado; bloqueie a duplicidade somente
  // quando o administrador realmente estiver trocando o número.
  if (nextPhoneHash !== cleanText(snapshot.data()?.phoneHash, 160)) {
    const duplicate = await db
      .collection('people')
      .where('phoneHash', '==', nextPhoneHash)
      .where('status', '==', 'active')
      .limit(2)
      .get();
    if (duplicate.docs.some((item) => item.id !== ref.id))
      throw new HttpsError(
        'already-exists',
        'Este WhatsApp já pertence a outro cadastro.',
      );
  }
  const currentCpf = cleanCpf(
    snapshot.data()?.cpf || snapshot.data()?.cpfCnpj || '',
  );
  // Assim como no telefone, vínculos históricos podem ter sido conciliados
  // depois de uma duplicidade. Não reprove a edição de outro campo quando o
  // CPF permaneceu exatamente o mesmo.
  if (cpf && cpf !== currentCpf)
    await assertCpfAvailable(cpf, `people/${ref.id}`);
  const patch: Record<string, any> = {
    name,
    phone,
    phoneHash: nextPhoneHash,
    participation,
    referralSlug:
      participation === 'supporter'
        ? cleanText(snapshot.data()?.referralSlug, 160).toLowerCase() ||
          `${slugify(name)}-${cleanText(snapshot.data()?.displayId, 30).toLowerCase() || displayId(ref.id).toLowerCase()}`
        : null,
    neighborhood: cleanText(request.data?.neighborhood, 120) || null,
    collaborationType:
      participation === 'supporter' &&
      ['paid', 'volunteer'].includes(request.data?.collaborationType)
        ? request.data?.collaborationType
        : participation === 'supporter'
          ? 'unconfirmed'
          : null,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: profile.id,
  };
  if (cpf) {
    patch.cpf = cpf;
    patch.cpfCnpj = cpf;
  }
  const churchCommunityId = cleanText(request.data?.churchCommunityId, 120);
  if (participation === 'supporter' && churchCommunityId) {
    Object.assign(patch, resolveChurchLocation(churchCommunityId));
  } else {
    Object.assign(patch, {
      churchCommunityId: null,
      churchType: null,
      churchName: null,
      churchAddress: null,
      churchRegion: null,
      churchParentParishName: null,
    });
  }
  await ref.update(patch);
  await db.collection('auditLogs').add({
    action: 'person.updated_by_admin',
    targetId: ref.id,
    actorId: profile.id,
    createdAt: FieldValue.serverTimestamp(),
  });
  return { ok: true };
}

async function adminDeletePerson(
  request: { data?: Record<string, any> },
  profile: { id: string; role: AppRole },
) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem excluir cadastros.',
    );
  requireRecentLogin(request);
  const personId = cleanText(request.data?.personId, 120);
  const ref = db.collection('people').doc(personId);
  const snapshot = await ref.get();
  if (!snapshot.exists || snapshot.data()?.status !== 'active')
    throw new HttpsError('not-found', 'Cadastro não encontrado.');
  await ref.update({
    status: 'inactive',
    clickToken: randomBytes(18).toString('hex'),
    completionTokenHash: null,
    deletedAt: FieldValue.serverTimestamp(),
    deletedBy: profile.id,
    updatedAt: FieldValue.serverTimestamp(),
  });
  await db.collection('auditLogs').add({
    action: 'person.deleted_by_admin',
    targetId: ref.id,
    actorId: profile.id,
    previousName: cleanText(snapshot.data()?.name),
    createdAt: FieldValue.serverTimestamp(),
  });
  return { ok: true };
}

type MobilizaImportRecord = {
  nome: string;
  email: string;
  whatsapp: string;
  status: string;
  tags: string;
  indicadoPor: string;
  linkPublico: string;
};

function normalizedLookup(value: unknown) {
  return cleanText(value, 240)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

async function buildMobilizaImport(
  request: { data?: Record<string, any> },
  profile: { id: string; role: AppRole },
  apply = true,
) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem importar a base.',
    );
  if (!Array.isArray(request.data?.records) || !request.data.records.length)
    throw new HttpsError('invalid-argument', 'Envie a exportação do Mobiliza.');
  if (request.data.records.length > 500)
    throw new HttpsError(
      'invalid-argument',
      'A importação aceita até 500 registros por vez.',
    );

  const records: MobilizaImportRecord[] = request.data.records.map(
    (raw: any) => ({
      nome: cleanText(raw?.nome),
      email: cleanText(raw?.email, 180).toLowerCase(),
      whatsapp: String(raw?.whatsapp ?? '')
        .replace(/\D/g, '')
        .slice(0, 13),
      status: cleanText(raw?.status, 80),
      tags: cleanText(raw?.tags, 160),
      indicadoPor: cleanText(raw?.indicadoPor),
      linkPublico: cleanText(raw?.linkPublico, 300),
    }),
  );
  const isLeadership = (record: MobilizaImportRecord) =>
    normalizedLookup(`${record.status} ${record.tags}`).includes('lideranca');
  const isAdministrative = (record: MobilizaImportRecord) => {
    const marker = normalizedLookup(`${record.status} ${record.tags}`);
    return marker.includes('staff') || marker.includes('candidato');
  };
  const validPhone = (record: MobilizaImportRecord) =>
    Boolean(normalizedRosterPhone(record.whatsapp));
  const leadership = records.filter(
    (record) => record.nome && validPhone(record) && isLeadership(record),
  );
  const supporters = records.filter(
    (record) =>
      record.nome &&
      validPhone(record) &&
      !isLeadership(record) &&
      !isAdministrative(record),
  );
  const recordsForReview = records.filter(
    (record) =>
      !isAdministrative(record) && !(record.nome && validPhone(record)),
  ).length;

  const [
    existingPeopleSnapshot,
    existingSourcesSnapshot,
    existingUsersSnapshot,
  ] = await Promise.all([
    db.collection('people').get(),
    db.collection('sources').get(),
    db.collection('users').get(),
  ]);
  type ImportCandidate = {
    id: string;
    ref: DocumentReference;
    data: Record<string, any>;
    isNew?: boolean;
  };
  const people: ImportCandidate[] = existingPeopleSnapshot.docs.map((doc) => ({
    id: doc.id,
    ref: doc.ref,
    data: doc.data(),
  }));
  const sources: ImportCandidate[] = existingSourcesSnapshot.docs.map(
    (doc) => ({
      id: doc.id,
      ref: doc.ref,
      data: doc.data(),
    }),
  );
  const writes = new Map<
    string,
    { ref: DocumentReference; data: Record<string, any> }
  >();
  const queueWrite = (ref: DocumentReference, data: Record<string, any>) => {
    const previous = writes.get(ref.path);
    writes.set(ref.path, { ref, data: { ...(previous?.data ?? {}), ...data } });
  };
  const conflicts: Array<{ name: string; phone: string; reason: string }> = [];
  const inputPhones = new Map<string, MobilizaImportRecord[]>();
  for (const record of [...leadership, ...supporters]) {
    const phone = normalizedRosterPhone(record.whatsapp);
    inputPhones.set(phone, [...(inputPhones.get(phone) ?? []), record]);
  }
  const duplicatedInputPhones = new Set(
    [...inputPhones.entries()]
      .filter(([, items]) => items.length > 1)
      .map(([phone]) => phone),
  );

  const recordsByName = new Map<string, MobilizaImportRecord[]>();
  for (const record of records.filter(
    (item) => item.nome && validPhone(item),
  )) {
    const key = normalizedLookup(record.nome);
    recordsByName.set(key, [...(recordsByName.get(key) ?? []), record]);
  }

  const administrativeSourceByRecord = new Map<
    MobilizaImportRecord,
    { source: ImportCandidate; userId: string }
  >();
  for (const record of records.filter(isAdministrative)) {
    if (!normalizedLookup(record.tags).includes('staff')) continue;
    const phone = normalizedRosterPhone(record.whatsapp);
    const adminUsers = existingUsersSnapshot.docs.filter(
      (user) =>
        user.data().role === 'admin' &&
        user.data().active !== false &&
        rosterPhonesEquivalent(user.data().phone, phone) &&
        compatibleLeaderName(user.data().name, record.nome),
    );
    if (adminUsers.length !== 1) continue;
    const adminUser = adminUsers[0];
    const adminSources = sources.filter(
      (source) =>
        source.data.type === 'administrator' &&
        source.data.active !== false &&
        (source.data.ownerUserId === adminUser.id ||
          (rosterPhonesEquivalent(source.data.phone, phone) &&
            compatibleLeaderName(source.data.name, record.nome))),
    );
    if (adminSources.length === 1) {
      administrativeSourceByRecord.set(record, {
        source: adminSources[0],
        userId: adminUser.id,
      });
    }
  }
  for (const phone of duplicatedInputPhones) {
    conflicts.push({
      name: inputPhones
        .get(phone)!
        .map((item) => item.nome)
        .join(' / '),
      phone,
      reason: 'telefone repetido na exportação do Mobiliza',
    });
  }

  const leaderByRecord = new Map<MobilizaImportRecord, ImportCandidate>();
  let leadersCreated = 0;
  let leadersUpdated = 0;
  for (const leader of leadership) {
    const phone = normalizedRosterPhone(leader.whatsapp);
    if (duplicatedInputPhones.has(phone)) continue;
    const activeLeaders = sources.filter(
      (source) => source.data.type === 'leader' && source.data.active !== false,
    );
    const phoneMatches = activeLeaders.filter((source) =>
      rosterPhonesEquivalent(source.data.phone, phone),
    );
    let matches = phoneMatches.filter((source) =>
      compatibleLeaderName(source.data.name, leader.nome),
    );
    if (!matches.length)
      matches = activeLeaders.filter((source) =>
        compatibleLeaderName(source.data.name, leader.nome),
      );
    if (matches.length !== 1 && phoneMatches.length) {
      conflicts.push({
        name: leader.nome,
        phone,
        reason:
          'telefone de liderança encontrado com nome incompatível ou duplicado',
      });
      continue;
    }
    if (matches.length > 1) {
      conflicts.push({
        name: leader.nome,
        phone,
        reason: 'mais de uma liderança compatível no sistema',
      });
      continue;
    }
    let candidate = matches[0];
    if (!candidate) {
      const id = `mobiliza-leader-${createHash('sha256')
        .update(`${normalizedLookup(leader.nome)}|${phone}`)
        .digest('hex')
        .slice(0, 18)}`;
      candidate = {
        id,
        ref: db.collection('sources').doc(id),
        data: { name: leader.nome, type: 'leader', active: true },
        isNew: true,
      };
      sources.push(candidate);
      leadersCreated += 1;
      queueWrite(candidate.ref, {
        name: leader.nome,
        slug: `${slugify(leader.nome)}-${id.slice(-5)}`,
        type: 'leader',
        active: true,
        leaderId: id,
        rootLeaderId: id,
        ownerUserId: null,
        phone,
        email: leader.email || null,
        createdBy: profile.id,
        createdAt: FieldValue.serverTimestamp(),
        importedFrom: 'mobiliza-politikos',
      });
    } else {
      leadersUpdated += 1;
      queueWrite(candidate.ref, {
        phone: canonicalRosterPhone(candidate.data.phone, phone),
        email: candidate.data.email || leader.email || null,
        legacyStatus: leader.status,
        legacyTags: leader.tags || null,
        legacyReferrerName: leader.indicadoPor || null,
        legacyMobilizaLink: leader.linkPublico || null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    leaderByRecord.set(leader, candidate);
  }

  for (const leader of leadership) {
    const candidate = leaderByRecord.get(leader);
    if (!candidate) continue;
    const possibleReferrers =
      recordsByName.get(normalizedLookup(leader.indicadoPor)) ?? [];
    if (possibleReferrers.length !== 1) continue;
    const administrativeParent = administrativeSourceByRecord.get(
      possibleReferrers[0],
    );
    if (!administrativeParent) continue;
    candidate.data.administratorOwnerId = administrativeParent.userId;
    queueWrite(candidate.ref, {
      administratorOwnerId: administrativeParent.userId,
      mobilizaAdministrativeParentSourceId: administrativeParent.source.id,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  const defaultSourceRef = db.collection('sources').doc('mobiliza-politikos');
  if (
    !existingSourcesSnapshot.docs.some(
      (item) => item.id === defaultSourceRef.id,
    )
  ) {
    queueWrite(defaultSourceRef, {
      name: 'Mobiliza Politikos',
      slug: 'mobiliza-politikos',
      type: 'other',
      active: true,
      leaderId: null,
      rootLeaderId: null,
      createdBy: profile.id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      importedFrom: 'mobiliza-politikos',
    });
  }

  const personByRecord = new Map<MobilizaImportRecord, ImportCandidate>();
  let peopleCreated = 0;
  let peopleMatched = 0;
  for (const supporter of supporters) {
    const phone = normalizedRosterPhone(supporter.whatsapp);
    if (duplicatedInputPhones.has(phone)) continue;
    const phoneMatches = people.filter(
      (person) =>
        person.data.status !== 'inactive' &&
        rosterPhonesEquivalent(person.data.phone, phone),
    );
    const compatible = phoneMatches.filter((person) =>
      namesAgree(person.data.name, supporter.nome),
    );
    if (phoneMatches.length && compatible.length !== 1) {
      conflicts.push({
        name: supporter.nome,
        phone,
        reason: 'telefone encontrado com nome incompatível ou duplicado',
      });
      continue;
    }
    let person = compatible[0];
    if (!person) {
      const hashedPhone = phoneHash(phone);
      const id = `mobiliza-${hashedPhone.slice(0, 24)}`;
      const personDisplayId = displayId(id);
      person = {
        id,
        ref: db.collection('people').doc(id),
        data: { name: supporter.nome, phone, status: 'active' },
        isNew: true,
      };
      people.push(person);
      peopleCreated += 1;
      queueWrite(person.ref, {
        displayId: personDisplayId,
        name: supporter.nome,
        phone,
        phoneHash: hashedPhone,
        email: supporter.email || null,
        participation: 'supporter',
        collaborationType: 'unconfirmed',
        referralSlug: `${slugify(supporter.nome)}-${personDisplayId.toLowerCase()}`,
        clickToken: randomBytes(18).toString('hex'),
        groupId: null,
        groupClickedAt: null,
        status: 'active',
        createdBy: profile.id,
        createdAt: FieldValue.serverTimestamp(),
        importedFrom: 'mobiliza-politikos',
      });
    } else {
      peopleMatched += 1;
    }
    personByRecord.set(supporter, person);
    queueWrite(person.ref, {
      email: person.data.email || supporter.email || null,
      legacyStatus: supporter.status,
      legacyTags: supporter.tags || null,
      legacyReferrerName: supporter.indicadoPor || null,
      legacyMobilizaLink: supporter.linkPublico || null,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  type Resolution = {
    root?: ImportCandidate;
    parent?: ImportCandidate;
    ancestorIds: string[];
    issue?: string;
  };
  const resolutionCache = new Map<MobilizaImportRecord, Resolution>();
  const resolve = (
    record: MobilizaImportRecord,
    visited = new Set<MobilizaImportRecord>(),
  ): Resolution => {
    const cached = resolutionCache.get(record);
    if (cached) return cached;
    if (visited.has(record))
      return { ancestorIds: [], issue: 'ciclo de indicações' };
    const nextVisited = new Set(visited).add(record);
    const referrerName = normalizedLookup(record.indicadoPor);
    if (!referrerName || referrerName === '—')
      return { ancestorIds: [], issue: 'sem indicador' };
    const possible = recordsByName.get(referrerName) ?? [];
    if (possible.length !== 1)
      return {
        ancestorIds: [],
        issue: possible.length
          ? 'nome do indicador é ambíguo'
          : 'indicador não encontrado na exportação',
      };
    const referrer = possible[0];
    if (referrer === record)
      return { ancestorIds: [], issue: 'autoindicação no Mobiliza' };
    if (isLeadership(referrer)) {
      const root = leaderByRecord.get(referrer);
      const result: Resolution = root
        ? { root, ancestorIds: [] }
        : { ancestorIds: [], issue: 'liderança não resolvida' };
      resolutionCache.set(record, result);
      return result;
    }
    if (isAdministrative(referrer)) {
      const administrativeParent = administrativeSourceByRecord.get(referrer);
      return administrativeParent
        ? { root: administrativeParent.source, ancestorIds: [] }
        : {
            ancestorIds: [],
            issue:
              'indicador administrativo não possui origem interna conciliada',
          };
    }
    const parent = personByRecord.get(referrer);
    if (!parent)
      return {
        ancestorIds: [],
        issue: 'indicador não foi conciliado com uma pessoa única',
      };
    const parentResolution = resolve(referrer, nextVisited);
    if (!parentResolution.root)
      return {
        parent,
        ancestorIds: [...parentResolution.ancestorIds, parent.id].slice(-30),
        issue: parentResolution.issue,
      };
    const result: Resolution = {
      root: parentResolution.root,
      parent,
      ancestorIds: [...parentResolution.ancestorIds, parent.id].slice(-30),
    };
    resolutionCache.set(record, result);
    return result;
  };

  let relationshipsUpdated = 0;
  let relationshipsAlreadyCorrect = 0;
  let unresolvedRelationships = 0;
  for (const supporter of supporters) {
    const person = personByRecord.get(supporter);
    if (!person) continue;
    const resolution = resolve(supporter);
    if (!resolution.root) {
      unresolvedRelationships += 1;
      conflicts.push({
        name: supporter.nome,
        phone: normalizedRosterPhone(supporter.whatsapp),
        reason: resolution.issue || 'raiz da rede não resolvida',
      });
      if (person.isNew) {
        queueWrite(person.ref, {
          sourceId: defaultSourceRef.id,
          sourceName: 'Mobiliza Politikos',
          sourceType: 'other',
          rootLeaderId: null,
          parentId: resolution.parent?.id ?? null,
          referrerPersonId: resolution.parent?.id ?? null,
          ancestorIds: resolution.ancestorIds,
          depth: resolution.ancestorIds.length + 1,
        });
      }
      continue;
    }
    const relation = {
      sourceId: resolution.root.id,
      sourceName: cleanText(resolution.root.data.name),
      sourceType:
        resolution.root.data.type === 'administrator'
          ? 'administrator'
          : 'leader',
      rootLeaderId:
        resolution.root.data.type === 'leader' ? resolution.root.id : null,
      parentId: resolution.parent?.id ?? null,
      referrerPersonId: resolution.parent?.id ?? null,
      ancestorIds: resolution.ancestorIds,
      depth: resolution.ancestorIds.length + 1,
      mobilizaRelationshipAuditedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    const isCorrect =
      person.data.sourceId === relation.sourceId &&
      person.data.rootLeaderId === relation.rootLeaderId &&
      (person.data.parentId ?? null) === relation.parentId &&
      JSON.stringify(person.data.ancestorIds ?? []) ===
        JSON.stringify(relation.ancestorIds);
    if (isCorrect) relationshipsAlreadyCorrect += 1;
    else relationshipsUpdated += 1;
    queueWrite(person.ref, relation);
  }

  const administrativeRoleConflicts = records
    .filter(isAdministrative)
    .flatMap((record) => {
      const phone = normalizedRosterPhone(record.whatsapp);
      const leaderSources = sources.filter(
        (source) =>
          source.data.type === 'leader' &&
          rosterPhonesEquivalent(source.data.phone, phone),
      );
      const users = existingUsersSnapshot.docs.filter((user) =>
        rosterPhonesEquivalent(user.data().phone, phone),
      );
      const issues: Array<{ name: string; phone: string; reason: string }> = [];
      if (leaderSources.length)
        issues.push({
          name: record.nome,
          phone,
          reason: 'registro administrativo também aparece como liderança',
        });
      if (
        normalizedLookup(record.tags).includes('staff') &&
        users.some((user) => user.data().role !== 'admin')
      )
        issues.push({
          name: record.nome,
          phone,
          reason: 'staff do Mobiliza possui acesso diferente de administrador',
        });
      return issues;
    });
  conflicts.push(...administrativeRoleConflicts);

  const result = {
    mode: apply ? 'applied' : 'audit',
    totalReceived: records.length,
    leadersCreated,
    leadersUpdated,
    supportersCreated: peopleCreated,
    supportersMatched: peopleMatched,
    relationshipsUpdated,
    relationshipsAlreadyCorrect,
    unresolvedRelationships,
    duplicatePhones: duplicatedInputPhones.size,
    recordsForReview,
    administrativeSkipped: records.filter(isAdministrative).length,
    conflicts,
  };
  if (apply) {
    if (writes.size >= 500)
      throw new HttpsError(
        'resource-exhausted',
        'A auditoria gerou operações demais para uma única correção segura.',
      );
    const batch = db.batch();
    for (const write of writes.values())
      batch.set(write.ref, write.data, { merge: true });
    batch.set(db.collection('auditLogs').doc(), {
      action: 'mobiliza_network_audit',
      actorId: profile.id,
      ...result,
      conflicts: conflicts.slice(0, 100),
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
  }
  return result;
}

const paidContractMatches = [
  {
    name: 'Ana Lucia da Silva',
    phone: '',
    churchCommunityId: 'arq-555',
  },
  {
    name: 'Edson Carlos Pereira da Silva',
    phone: '',
    churchCommunityId: 'arq-642',
  },
  {
    name: 'Elleny Rilvia Costa Silva',
    phone: '',
    churchCommunityId: 'arq-642',
  },
  {
    name: 'Mariana Pereira da Costa',
    phone: '',
    churchCommunityId: 'arq-601',
  },
  {
    name: 'Marinete Rodrigues da Silva',
    phone: '',
    churchCommunityId: 'arq-642',
  },
  {
    name: 'Zaly Alves dos Santos',
    phone: '',
    churchCommunityId: 'arq-642',
  },
  { name: 'Ediane Bezerra da Rocha', phone: '', churchCommunityId: '' },
  {
    name: 'Jorge Luiz Alves da Silva',
    phone: '',
    churchCommunityId: '',
  },
] as const;

function comparableName(value: unknown) {
  return normalizedLookup(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function namesAgree(left: unknown, right: unknown) {
  const a = comparableName(left);
  const b = comparableName(right);
  if (a === b) return true;
  if (
    (a.startsWith(`${b} `) || b.startsWith(`${a} `)) &&
    Math.min(a.length, b.length) >= 8
  )
    return true;
  const aParts = new Set(a.split(' ').filter((part) => part.length > 2));
  const bParts = new Set(b.split(' ').filter((part) => part.length > 2));
  const shared = [...aParts].filter((part) => bParts.has(part)).length;
  return shared >= 2 && shared / Math.min(aParts.size, bParts.size) >= 0.66;
}

type RosterCandidate = {
  id: string;
  ref: DocumentReference;
  data: Record<string, any>;
  isNew?: boolean;
};

function normalizedRosterPhone(value: unknown) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13))
    digits = digits.slice(2);
  return digits.length === 10 || digits.length === 11 ? digits : '';
}

function rosterPhoneVariants(value: unknown) {
  const normalized = normalizedRosterPhone(value);
  if (!normalized) return [];
  return normalized.length === 10
    ? [normalized, `${normalized.slice(0, 2)}9${normalized.slice(2)}`]
    : [normalized];
}

function rosterPhonesEquivalent(left: unknown, right: unknown) {
  const leftVariants = rosterPhoneVariants(left);
  const rightVariants = new Set(rosterPhoneVariants(right));
  return leftVariants.some((phone) => rightVariants.has(phone));
}

function canonicalRosterPhone(current: unknown, incoming: unknown) {
  const currentPhone = normalizedRosterPhone(current);
  const incomingPhone = normalizedRosterPhone(incoming);
  if (currentPhone.length === 11) return currentPhone;
  if (
    incomingPhone.length === 11 &&
    rosterPhonesEquivalent(currentPhone, incomingPhone)
  )
    return incomingPhone;
  return currentPhone || incomingPhone;
}

function compatibleLeaderName(left: unknown, right: unknown) {
  if (namesAgree(left, right)) return true;
  const a = comparableName(left).split(' ').filter(Boolean);
  const b = comparableName(right).split(' ').filter(Boolean);
  return (
    a.length > 0 &&
    b.length > 0 &&
    a[0].length >= 5 &&
    a[0] === b[0] &&
    (a.length === 1 || b.length === 1)
  );
}

function collaborationPriority(value: unknown) {
  if (value === 'paid') return 3;
  if (value === 'volunteer') return 2;
  return 1;
}

function strongerCollaboration(
  current: unknown,
  incoming: 'paid' | 'volunteer',
) {
  return collaborationPriority(current) >= collaborationPriority(incoming)
    ? current || 'unconfirmed'
    : incoming;
}

function comparableChurchName(value: unknown) {
  return normalizedLookup(value)
    .replace(/\bn\s+sra\b/g, 'nossa senhora')
    .replace(/\b(paroquia|capela|santuario|comunidade|catolica)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const rosterChurchOverrides = new Map<string, string>([
  ['workbook:Trinca|30', 'arq-565'],
  ['workbook:Trinca|39', 'arq-542'],
  ['workbook:Trinca|41', 'arq-591'],
  ['workbook:Trinca|43', 'arq-591'],
  ['workbook:Ulissis Lima|30', 'arq-594'],
  ['workbook:Ulissis Lima|31', 'arq-7867'],
  ['workbook:Ulissis Lima|32', 'arq-594'],
  ['workbook:Ulissis Lima|34', 'arq-7867'],
  ['workbook:Ulissis Lima|35', 'arq-594'],
  ['workbook:Ulissis Lima|44', 'arq-7867'],
  ['workbook:Ulissis Lima|45', 'arq-7867'],
  ['workbook:Ulissis Lima|47', 'arq-7867'],
  ['workbook:Ulissis Lima|55', 'arq-547'],
  ['contracts:completed-report-2026-09-07|4', 'arq-656'],
  ['contracts:completed-report-2026-09-07|7', 'arq-656'],
  ['contracts:completed-report-2026-09-07|10', 'arq-656'],
  ['contracts:completed-report-2026-09-07|12', 'arq-579'],
  ['contracts:completed-report-2026-09-07|14', 'arq-656'],
  ['contracts:completed-report-2026-09-07|15', 'arq-4438-capela-1'],
  ['contracts:completed-report-2026-09-07|16', 'arq-656'],
  ['contracts:completed-report-2026-09-07|18', 'arq-656'],
  [
    'contracts:completed-report-2026-09-07|20',
    'arq-633-capela-aparecida-maria-torre',
  ],
  ['contracts:completed-report-2026-09-07|26', 'arq-648'],
  ['contracts:completed-report-2026-09-07|28', 'arq-603'],
]);

function matchRosterChurch(record: RosterImportRecord) {
  const overrideId = rosterChurchOverrides.get(
    `${record.source}|${record.row}`,
  );
  if (overrideId)
    return catholicCommunities.find((community) => community.id === overrideId);
  const requestedName = comparableChurchName(record.churchName);
  if (
    !requestedName ||
    requestedName === 'a confirmar' ||
    requestedName === 'nao frequentante'
  )
    return undefined;
  const requestedRegion = comparableName(record.region);
  const exact = catholicCommunities.filter(
    (community) => comparableChurchName(community.name) === requestedName,
  );
  if (exact.length === 1) return exact[0];
  if (exact.length > 1 && requestedRegion) {
    const regional = exact.filter((community) => {
      const regionName = comparableName(community.region);
      return (
        regionName === requestedRegion ||
        regionName.includes(requestedRegion) ||
        requestedRegion.includes(regionName)
      );
    });
    if (regional.length === 1) return regional[0];
  }
  const contained = catholicCommunities.filter((community) => {
    const name = comparableChurchName(community.name);
    const nameMatches =
      name.includes(requestedName) || requestedName.includes(name);
    if (!nameMatches || !requestedRegion) return false;
    const regionName = comparableName(community.region);
    return (
      regionName === requestedRegion ||
      regionName.includes(requestedRegion) ||
      requestedRegion.includes(regionName)
    );
  });
  return contained.length === 1 ? contained[0] : undefined;
}

async function reconcileRosterChurches(profile: { id: string; role: AppRole }) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem revisar estes vínculos.',
    );

  const [peopleSnapshot, sourcesSnapshot] = await Promise.all([
    db.collection('people').get(),
    db.collection('sources').get(),
  ]);
  const people: RosterCandidate[] = peopleSnapshot.docs.map((doc) => ({
    id: doc.id,
    ref: doc.ref,
    data: doc.data(),
  }));
  const leaders: RosterCandidate[] = sourcesSnapshot.docs
    .filter((doc) => doc.data().type === 'leader')
    .map((doc) => ({ id: doc.id, ref: doc.ref, data: doc.data() }));
  const writes = new Map<
    string,
    { ref: DocumentReference; data: Record<string, any> }
  >();
  let recordsWithChurch = 0;
  let resolvedChurches = 0;
  let unresolvedChurches = 0;
  let peopleNotFound = 0;

  for (const record of rosterImportRecords) {
    const declared = comparableChurchName(record.churchName);
    if (
      !declared ||
      declared === 'a confirmar' ||
      declared === 'nao frequentante'
    )
      continue;
    recordsWithChurch += 1;
    const church = matchRosterChurch(record);
    if (!church) {
      unresolvedChurches += 1;
      continue;
    }
    resolvedChurches += 1;
    const requestedPhone = normalizedRosterPhone(record.phone);
    const candidates =
      record.role === 'leader'
        ? leaders.filter(
            (candidate) =>
              rosterPhonesEquivalent(candidate.data.phone, requestedPhone) &&
              compatibleLeaderName(record.name, candidate.data.name),
          )
        : people.filter(
            (candidate) =>
              candidate.data.status !== 'inactive' &&
              rosterPhonesEquivalent(candidate.data.phone, requestedPhone) &&
              namesAgree(record.name, candidate.data.name),
          );
    if (candidates.length !== 1) {
      peopleNotFound += 1;
      continue;
    }
    const target = candidates[0];
    writes.set(target.ref.path, {
      ref: target.ref,
      data: {
        churchCommunityId: church.id,
        churchType: church.type === 'chapel' ? 'chapel' : 'parish',
        churchName: church.name,
        churchAddress: church.address,
        churchRegion: church.region,
        churchParentParishName: church.parentParishName || null,
        declaredChurchName: record.churchName,
        declaredRegion: record.region || target.data.declaredRegion || null,
        declaredVicariate:
          record.vicariate || target.data.declaredVicariate || null,
        churchReconciledAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
    });
  }

  if (writes.size) {
    const batch = db.batch();
    for (const write of writes.values())
      batch.set(write.ref, write.data, { merge: true });
    await batch.commit();
  }
  return {
    recordsWithChurch,
    resolvedChurches,
    unresolvedChurches,
    peopleNotFound,
    updatedPeople: writes.size,
  };
}

async function auditContractLeaderLinks(
  profile: { id: string; role: AppRole },
  apply: boolean,
) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem auditar vínculos de contratos.',
    );
  const contractRecords = rosterImportRecords.filter(
    (record) =>
      record.source.startsWith('contracts:') &&
      record.role === 'supporter' &&
      cleanText(record.leaderName),
  );
  const [peopleSnapshot, sourcesSnapshot] = await Promise.all([
    db.collection('people').get(),
    db.collection('sources').get(),
  ]);
  const people: RosterCandidate[] = peopleSnapshot.docs.map((doc) => ({
    id: doc.id,
    ref: doc.ref,
    data: doc.data(),
  }));
  const leaders: RosterCandidate[] = sourcesSnapshot.docs
    .filter(
      (doc) => doc.data().type === 'leader' && doc.data().active !== false,
    )
    .map((doc) => ({ id: doc.id, ref: doc.ref, data: doc.data() }));
  const batch = db.batch();
  const leaderByName = new Map<string, RosterCandidate>();
  const conflicts: Array<{ name: string; reason: string }> = [];
  let leadersCreated = 0;
  for (const leaderName of [
    ...new Set(contractRecords.map((record) => cleanText(record.leaderName))),
  ]) {
    const matches = leaders.filter((candidate) =>
      compatibleLeaderName(leaderName, candidate.data.name),
    );
    if (matches.length > 1) {
      conflicts.push({
        name: leaderName,
        reason: 'mais de uma liderança compatível',
      });
      continue;
    }
    let leader = matches[0];
    if (!leader) {
      const id = `contract-leader-${createHash('sha256').update(comparableName(leaderName)).digest('hex').slice(0, 18)}`;
      const ref = db.collection('sources').doc(id);
      leader = {
        id,
        ref,
        isNew: true,
        data: { name: leaderName, type: 'leader', active: true },
      };
      leaders.push(leader);
      leadersCreated += 1;
      if (apply)
        batch.set(
          ref,
          {
            name: leaderName,
            slug: `${slugify(leaderName)}-${id.slice(-5)}`,
            type: 'leader',
            active: true,
            leaderId: id,
            rootLeaderId: id,
            ownerUserId: null,
            collaborationType: 'paid',
            importedFrom: 'contracts:completed-report-2026-09-07',
            createdBy: profile.id,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
    }
    leaderByName.set(comparableName(leaderName), leader);
  }
  let peopleFound = 0;
  let alreadyCorrect = 0;
  let corrected = 0;
  const missingPeople: string[] = [];
  for (const record of contractRecords) {
    const requestedPhone = normalizedRosterPhone(record.phone);
    let candidates = people.filter(
      (candidate) =>
        candidate.data.status !== 'inactive' &&
        rosterPhonesEquivalent(candidate.data.phone, requestedPhone) &&
        comparableName(candidate.data.name) === comparableName(record.name),
    );
    if (!candidates.length) {
      const exactNameMatches = people.filter(
        (candidate) =>
          candidate.data.status !== 'inactive' &&
          comparableName(candidate.data.name) === comparableName(record.name),
      );
      if (exactNameMatches.length === 1) candidates = exactNameMatches;
    }
    if (candidates.length !== 1) {
      missingPeople.push(record.name);
      continue;
    }
    const leader = leaderByName.get(comparableName(record.leaderName));
    if (!leader) {
      conflicts.push({
        name: record.name,
        reason: `liderança não resolvida: ${record.leaderName}`,
      });
      continue;
    }
    const person = candidates[0];
    peopleFound += 1;
    const correct =
      person.data.sourceId === leader.id &&
      person.data.rootLeaderId === leader.id;
    if (correct) {
      alreadyCorrect += 1;
      continue;
    }
    corrected += 1;
    if (apply)
      batch.set(
        person.ref,
        {
          sourceId: leader.id,
          sourceName: leader.data.name,
          sourceType: 'leader',
          rootLeaderId: leader.id,
          parentId: null,
          referrerPersonId: null,
          ancestorIds: [],
          depth: 1,
          contractLeaderName: record.leaderName,
          contractLeaderAuditedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
  }
  if (apply) {
    batch.set(db.collection('auditLogs').doc(), {
      action: 'contract_leader_links_audited',
      actorId: profile.id,
      totalContracts: contractRecords.length,
      peopleFound,
      alreadyCorrect,
      corrected,
      leadersCreated,
      missingPeople,
      conflicts,
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
  }
  return {
    mode: apply ? 'applied' : 'audit',
    totalContracts: contractRecords.length,
    peopleFound,
    alreadyCorrect,
    corrected,
    leadersCreated,
    missingPeople,
    conflicts,
  };
}

async function auditAndImportRoster(
  profile: { id: string; role: AppRole },
  apply: boolean,
  records: readonly RosterImportRecord[] = rosterImportRecords,
  auditScope = 'full_roster',
) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem auditar e importar esta base.',
    );

  const [peopleSnapshot, sourcesSnapshot] = await Promise.all([
    db.collection('people').get(),
    db.collection('sources').get(),
  ]);
  const people: RosterCandidate[] = peopleSnapshot.docs.map((doc) => ({
    id: doc.id,
    ref: doc.ref,
    data: doc.data(),
  }));
  const leaders: RosterCandidate[] = sourcesSnapshot.docs
    .filter((doc) => doc.data().type === 'leader')
    .map((doc) => ({ id: doc.id, ref: doc.ref, data: doc.data() }));
  const writes = new Map<
    string,
    { ref: DocumentReference; data: Record<string, any> }
  >();
  const queueWrite = (ref: DocumentReference, data: Record<string, any>) => {
    const previous = writes.get(ref.path);
    writes.set(ref.path, {
      ref,
      data: { ...(previous?.data ?? {}), ...data },
    });
  };
  const conflicts: Array<{
    name: string;
    phone: string;
    source: string;
    reason: string;
  }> = [];
  let leadersCreated = 0;
  let leadersUpdated = 0;
  let peopleCreated = 0;
  let peopleUpdated = 0;
  let safeMatches = 0;
  let churchesMatched = 0;
  let markedUnconfirmed = 0;
  let duplicatesMerged = 0;

  for (const person of people) {
    if (
      person.data.participation === 'supporter' &&
      !person.data.collaborationType
    ) {
      queueWrite(person.ref, {
        collaborationType: 'unconfirmed',
        updatedAt: FieldValue.serverTimestamp(),
      });
      person.data.collaborationType = 'unconfirmed';
      markedUnconfirmed += 1;
    }
  }
  for (const leader of leaders) {
    if (!leader.data.collaborationType) {
      queueWrite(leader.ref, {
        collaborationType: 'unconfirmed',
        updatedAt: FieldValue.serverTimestamp(),
      });
      leader.data.collaborationType = 'unconfirmed';
      markedUnconfirmed += 1;
    }
  }

  const leaderRecords = records
    .filter((record) => record.role === 'leader')
    .sort((a, b) => b.name.length - a.name.length);
  const leaderByIncomingName = new Map<string, RosterCandidate>();
  for (const record of leaderRecords) {
    const requestedPhone = normalizedRosterPhone(record.phone);
    const phoneMatches = requestedPhone
      ? leaders.filter((candidate) =>
          rosterPhonesEquivalent(candidate.data.phone, requestedPhone),
        )
      : [];
    let matches = phoneMatches.filter((candidate) =>
      compatibleLeaderName(record.name, candidate.data.name),
    );
    if (!matches.length) {
      matches = leaders.filter((candidate) =>
        compatibleLeaderName(record.name, candidate.data.name),
      );
    }
    if (matches.length > 1) {
      conflicts.push({
        name: record.name,
        phone: record.phone,
        source: record.source,
        reason: 'mais de uma liderança possível',
      });
      continue;
    }
    if (phoneMatches.length && matches.length !== 1) {
      conflicts.push({
        name: record.name,
        phone: record.phone,
        source: record.source,
        reason: 'telefone encontrado com outro nome de liderança',
      });
      continue;
    }
    let leader = matches[0];
    const church = matchRosterChurch(record);
    const churchFields = church
      ? {
          churchCommunityId: church.id,
          churchType: church.type === 'chapel' ? 'chapel' : 'parish',
          churchName: church.name,
          churchAddress: church.address,
          churchRegion: church.region,
          churchParentParishName: church.parentParishName || null,
        }
      : {};
    if (church) churchesMatched += 1;
    if (!leader) {
      const key = `${comparableName(record.name)}|${requestedPhone}`;
      const id = `roster-leader-${createHash('sha256').update(key).digest('hex').slice(0, 18)}`;
      const ref = db.collection('sources').doc(id);
      leader = {
        id,
        ref,
        isNew: true,
        data: {
          name: record.name,
          phone: requestedPhone || null,
          collaborationType: record.collaborationType,
        },
      };
      leaders.push(leader);
      queueWrite(ref, {
        name: record.name,
        slug: `${slugify(record.name)}-${id.slice(-5)}`,
        type: 'leader',
        active: true,
        leaderId: id,
        rootLeaderId: id,
        ownerUserId: null,
        phone: requestedPhone || null,
        collaborationType: record.collaborationType,
        declaredChurchName: record.churchName || null,
        declaredRegion: record.region || null,
        declaredVicariate: record.vicariate || null,
        importNotes: record.notes || null,
        ...churchFields,
        createdBy: profile.id,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        importedFrom: record.source,
      });
      leadersCreated += 1;
    } else {
      const currentPhone = normalizedRosterPhone(leader.data.phone);
      if (
        requestedPhone &&
        currentPhone &&
        !rosterPhonesEquivalent(currentPhone, requestedPhone)
      ) {
        conflicts.push({
          name: record.name,
          phone: record.phone,
          source: record.source,
          reason: 'liderança com mesmo nome e telefone diferente',
        });
        continue;
      }
      const collaborationType = strongerCollaboration(
        leader.data.collaborationType,
        record.collaborationType,
      );
      const canonicalPhone = canonicalRosterPhone(currentPhone, requestedPhone);
      queueWrite(leader.ref, {
        phone: canonicalPhone || null,
        collaborationType,
        declaredChurchName:
          record.churchName || leader.data.declaredChurchName || null,
        declaredRegion: record.region || leader.data.declaredRegion || null,
        declaredVicariate:
          record.vicariate || leader.data.declaredVicariate || null,
        ...churchFields,
        updatedAt: FieldValue.serverTimestamp(),
      });
      leader.data = {
        ...leader.data,
        phone: canonicalPhone || null,
        collaborationType,
        ...churchFields,
      };
      if (!leader.isNew) leadersUpdated += 1;
      safeMatches += 1;
    }
    leaderByIncomingName.set(comparableName(record.name), leader);
  }

  const defaultSourceRef = db.collection('sources').doc('roster-import');
  const defaultSourceExists = sourcesSnapshot.docs.some(
    (doc) => doc.id === defaultSourceRef.id,
  );
  if (!defaultSourceExists) {
    queueWrite(defaultSourceRef, {
      name: 'Cadastros auditados',
      slug: 'cadastros-auditados',
      type: 'other',
      active: true,
      createdBy: profile.id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  const leaderForName = (name: string) => {
    const direct = leaderByIncomingName.get(comparableName(name));
    if (direct) return direct;
    const possible = leaders.filter((candidate) =>
      compatibleLeaderName(name, candidate.data.name),
    );
    return possible.length === 1 ? possible[0] : undefined;
  };

  const supporterRecords = records
    .filter((record) => record.role === 'supporter')
    .sort((a, b) => {
      const sourcePriority = (value: RosterImportRecord) =>
        value.source.startsWith('contracts:')
          ? 3
          : value.collaborationType === 'paid'
            ? 2
            : 1;
      return sourcePriority(a) - sourcePriority(b);
    });
  for (const record of supporterRecords) {
    const requestedPhone = normalizedRosterPhone(record.phone);
    const requestedCpf = financeDigits(record.cpf);
    if (!requestedPhone) {
      conflicts.push({
        name: record.name,
        phone: record.phone,
        source: record.source,
        reason: 'telefone ausente ou inválido',
      });
      continue;
    }
    const rawCpfMatches = requestedCpf
      ? people.filter(
          (candidate) =>
            financeDigits(candidate.data.cpf || candidate.data.cpfCnpj) ===
            requestedCpf,
        )
      : [];
    const mismatchedStrictCpf = record.strictIdentity
      ? rawCpfMatches.filter(
          (candidate) => !namesAgree(record.name, candidate.data.name),
        )
      : [];
    const cpfMatches = record.strictIdentity
      ? rawCpfMatches.filter((candidate) =>
          namesAgree(record.name, candidate.data.name),
        )
      : rawCpfMatches;
    if (cpfMatches.length > 1) {
      conflicts.push({
        name: record.name,
        phone: record.phone,
        source: record.source,
        reason: 'CPF encontrado em mais de um cadastro',
      });
      continue;
    }
    const phoneMatches = people.filter(
      (candidate) =>
        candidate.data.status !== 'inactive' &&
        rosterPhonesEquivalent(candidate.data.phone, requestedPhone),
    );
    const matchingPhoneAndName = phoneMatches.filter((candidate) =>
      namesAgree(record.name, candidate.data.name),
    );
    if (
      !cpfMatches.length &&
      phoneMatches.length &&
      !matchingPhoneAndName.length &&
      !requestedCpf
    ) {
      conflicts.push({
        name: record.name,
        phone: record.phone,
        source: record.source,
        reason: 'telefone encontrado com nome incompatível ou duplicado',
      });
      continue;
    }
    let person: RosterCandidate | undefined = cpfMatches[0];
    if (apply && mismatchedStrictCpf.length) {
      for (const mismatched of mismatchedStrictCpf) {
        queueWrite(mismatched.ref, {
          cpf: FieldValue.delete(),
          cpfCnpj: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        delete mismatched.data.cpf;
        delete mismatched.data.cpfCnpj;
      }
    }
    if (!person && matchingPhoneAndName.length > 1) {
      const ordered = [...matchingPhoneAndName].sort((a, b) => {
        const phoneDifference =
          normalizedRosterPhone(b.data.phone).length -
          normalizedRosterPhone(a.data.phone).length;
        if (phoneDifference) return phoneDifference;
        const aRoster = a.id.startsWith('roster-') ? 1 : 0;
        const bRoster = b.id.startsWith('roster-') ? 1 : 0;
        return aRoster - bRoster;
      });
      person = ordered[0];
      for (const duplicate of ordered.slice(1)) {
        queueWrite(duplicate.ref, {
          status: 'inactive',
          mergedIntoPersonId: person.id,
          mergedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        duplicate.data.status = 'inactive';
        for (const child of people.filter(
          (candidate) =>
            candidate.data.status !== 'inactive' &&
            (candidate.data.parentId === duplicate.id ||
              candidate.data.referrerPersonId === duplicate.id),
        )) {
          queueWrite(child.ref, {
            parentId: person.id,
            referrerPersonId: person.id,
            updatedAt: FieldValue.serverTimestamp(),
          });
          child.data.parentId = person.id;
          child.data.referrerPersonId = person.id;
        }
        duplicatesMerged += 1;
      }
    } else if (!person) {
      person = matchingPhoneAndName[0];
    }
    if (!person) {
      const sameName = people.filter(
        (candidate) =>
          candidate.data.status !== 'inactive' &&
          comparableName(candidate.data.name) === comparableName(record.name),
      );
      if (
        !requestedCpf &&
        sameName.some(
          (candidate) =>
            !rosterPhonesEquivalent(candidate.data.phone, requestedPhone),
        )
      ) {
        conflicts.push({
          name: record.name,
          phone: record.phone,
          source: record.source,
          reason: 'mesmo nome encontrado com outro telefone; exige conferência',
        });
        continue;
      }
    }
    const leader = record.leaderName
      ? leaderForName(record.leaderName)
      : undefined;
    const church = matchRosterChurch(record);
    const churchFields = church
      ? {
          churchCommunityId: church.id,
          churchType: church.type === 'chapel' ? 'chapel' : 'parish',
          churchName: church.name,
          churchAddress: church.address,
          churchRegion: church.region,
          churchParentParishName: church.parentParishName || null,
        }
      : {};
    if (church) churchesMatched += 1;
    const sourceId = leader?.id ?? 'roster-import';
    const sourceName = leader?.data.name ?? 'Cadastros auditados';
    const sourceType = leader ? 'leader' : 'other';
    if (!person) {
      const hashedIdentity = phoneHash(requestedCpf || requestedPhone);
      const id = `roster-${hashedIdentity.slice(0, 24)}`;
      const ref = db.collection('people').doc(id);
      const personDisplayId = displayId(id);
      person = {
        id,
        ref,
        isNew: true,
        data: {
          name: record.name,
          phone: requestedPhone,
          ...(requestedCpf ? { cpf: requestedCpf, cpfCnpj: requestedCpf } : {}),
          collaborationType: record.collaborationType,
        },
      };
      people.push(person);
      queueWrite(ref, {
        displayId: personDisplayId,
        name: record.name,
        phone: requestedPhone,
        phoneHash: phoneHash(requestedPhone),
        ...(requestedCpf ? { cpf: requestedCpf, cpfCnpj: requestedCpf } : {}),
        participation: 'supporter',
        collaborationType: record.collaborationType,
        sourceId,
        sourceName,
        sourceType,
        rootLeaderId: leader?.id ?? null,
        parentId: null,
        referrerPersonId: null,
        ancestorIds: [],
        depth: 1,
        referralSlug: `${slugify(record.name)}-${personDisplayId.toLowerCase()}`,
        clickToken: randomBytes(18).toString('hex'),
        groupId: null,
        groupClickedAt: null,
        declaredChurchName: record.churchName || null,
        declaredRegion: record.region || null,
        declaredVicariate: record.vicariate || null,
        importNotes: record.notes || null,
        ...churchFields,
        status: 'active',
        createdBy: profile.id,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        importedFrom: record.source,
      });
      peopleCreated += 1;
    } else {
      const collaborationType = strongerCollaboration(
        person.data.collaborationType,
        record.collaborationType,
      );
      const canonicalPhone = canonicalRosterPhone(
        person.data.phone,
        requestedPhone,
      );
      const preferredName =
        record.name.length > String(person.data.name ?? '').length
          ? record.name
          : person.data.name;
      queueWrite(person.ref, {
        name: preferredName,
        phone: canonicalPhone,
        phoneHash: phoneHash(canonicalPhone),
        ...(requestedCpf ? { cpf: requestedCpf, cpfCnpj: requestedCpf } : {}),
        participation: 'supporter',
        collaborationType,
        status: 'active',
        sourceId,
        sourceName,
        sourceType,
        rootLeaderId: leader?.id ?? null,
        parentId: null,
        referrerPersonId: null,
        ancestorIds: [],
        depth: 1,
        declaredChurchName:
          record.churchName || person.data.declaredChurchName || null,
        declaredRegion: record.region || person.data.declaredRegion || null,
        declaredVicariate:
          record.vicariate || person.data.declaredVicariate || null,
        ...churchFields,
        updatedAt: FieldValue.serverTimestamp(),
      });
      person.data = {
        ...person.data,
        name: preferredName,
        phone: canonicalPhone,
        collaborationType,
        sourceId,
        ...churchFields,
      };
      if (!person.isNew) peopleUpdated += 1;
      safeMatches += 1;
    }
  }

  const result = {
    mode: apply ? 'applied' : 'audit',
    auditScope,
    totalReceived: records.length,
    workbookReceived: records.filter((record) =>
      record.source.startsWith('workbook:'),
    ).length,
    completedContractsReceived: records.filter((record) =>
      record.source.startsWith('contracts:'),
    ).length,
    leadersCreated,
    leadersUpdated,
    peopleCreated,
    peopleUpdated,
    safeMatches,
    markedUnconfirmed,
    duplicatesMerged,
    churchesMatched,
    reviewFromWorkbook: rosterImportReview.length,
    conflicts,
  };
  if (apply) {
    if (writes.size >= 500)
      throw new HttpsError(
        'resource-exhausted',
        'A auditoria gerou operações demais para uma única importação segura.',
      );
    const batch = db.batch();
    for (const write of writes.values())
      batch.set(write.ref, write.data, { merge: true });
    batch.set(db.collection('auditLogs').doc(), {
      action: 'audited_roster_import',
      actorId: profile.id,
      ...result,
      conflicts: conflicts.slice(0, 100),
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
  }
  return result;
}

async function syncPaidContractMatches(profile: { id: string; role: AppRole }) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem fazer este cruzamento.',
    );
  const [peopleSnapshot, sourcesSnapshot] = await Promise.all([
    db
      .collection('people')
      .where('importedFrom', '==', 'mobiliza-politikos')
      .get(),
    db
      .collection('sources')
      .where('importedFrom', '==', 'mobiliza-politikos')
      .get(),
  ]);
  const candidates = [
    ...peopleSnapshot.docs.map((doc) => ({
      kind: 'person' as const,
      doc,
      data: doc.data(),
    })),
    ...sourcesSnapshot.docs
      .filter((doc) => doc.data().type === 'leader')
      .map((doc) => ({ kind: 'leader' as const, doc, data: doc.data() })),
  ];
  const batch = db.batch();
  const matched: Array<{
    name: string;
    kind: 'person' | 'leader';
    church: string;
  }> = [];
  const unmatched: string[] = [];
  for (const record of paidContractMatches) {
    const phone = record.phone.replace(/\D/g, '');
    const possible = candidates.filter((candidate) => {
      const candidatePhone = String(candidate.data.phone ?? '').replace(
        /\D/g,
        '',
      );
      if (phone)
        return (
          phone === candidatePhone &&
          namesAgree(record.name, candidate.data.name)
        );
      return (
        comparableName(record.name) === comparableName(candidate.data.name)
      );
    });
    if (possible.length !== 1) {
      unmatched.push(record.name);
      continue;
    }
    const candidate = possible[0];
    const church = record.churchCommunityId
      ? catholicCommunityById.get(record.churchCommunityId)
      : undefined;
    batch.update(candidate.doc.ref, {
      collaborationType: 'paid',
      ...(church
        ? {
            churchCommunityId: church.id,
            churchType: church.type === 'chapel' ? 'chapel' : 'parish',
            churchName: church.name,
            churchAddress: church.address,
            churchRegion: church.region,
            churchParentParishName: church.parentParishName || null,
          }
        : {}),
      contractReportMatchedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    matched.push({
      name: String(candidate.data.name),
      kind: candidate.kind,
      church: church?.name ?? '',
    });
  }
  batch.set(db.collection('auditLogs').doc(), {
    action: 'paid_contract_report_sync',
    actorId: profile.id,
    reportDate: '2026-09-07',
    matchedCount: matched.length,
    unmatched,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  return { matched, unmatched };
}

async function buildEventVolunteerSuggestions(
  request: { data?: Record<string, unknown> },
  profile: { id: string; role: AppRole; leaderId?: string },
) {
  const eventId = cleanText(request.data?.eventId, 100);
  const candidateId = cleanText(request.data?.candidateId, 100);
  const requestedQuantity = Math.max(
    1,
    Math.min(100, Number(request.data?.quantity) || 10),
  );
  const collaborationFilter = ['paid', 'volunteer'].includes(
    String(request.data?.collaborationFilter),
  )
    ? (String(request.data?.collaborationFilter) as 'paid' | 'volunteer')
    : 'all';
  if (!eventId && !candidateId)
    throw new HttpsError('invalid-argument', 'Informe o evento.');
  const eventRef = candidateId
    ? db.collection('music_event_candidates').doc(candidateId)
    : db.collection('events').doc(eventId);
  const [eventSnapshot, peopleSnapshot, sourcesSnapshot] = await Promise.all([
    eventRef.get(),
    db.collection('people').get(),
    db.collection('sources').get(),
  ]);
  if (!eventSnapshot.exists)
    throw new HttpsError('not-found', 'Evento não encontrado.');
  const event = eventSnapshot.data()!;
  const venueId = cleanText(event.venueId, 120);
  const venueSnapshot = venueId
    ? await db.collection('music_venues').doc(venueId).get()
    : null;
  const venue = venueSnapshot?.data() ?? {};
  const catalogVenue = venueId ? catholicCommunityById.get(venueId) : undefined;
  const venueAddress = cleanText(
    venue.customAddress || venue.address || catalogVenue?.address,
    400,
  );
  const eventAddress = cleanText(
    venueAddress ||
      event.address ||
      [event.venueName, event.city].filter(Boolean).join(', '),
    400,
  );
  const acceptsCollaboration = (value: unknown) => {
    const type = String(value || '');
    if (!['paid', 'volunteer'].includes(type)) return false;
    return collaborationFilter === 'all' || type === collaborationFilter;
  };
  const hasCompleteRecommendationData = (data: Record<string, any>) => {
    const churchCommunityId = cleanText(data.churchCommunityId, 100);
    const phone = normalizedRosterPhone(data.phone);
    return Boolean(
      churchCommunityId &&
      catholicCommunityById.has(churchCommunityId) &&
      phone.length >= 10,
    );
  };
  const volunteers = [
    ...sourcesSnapshot.docs
      .filter((source) => {
        const data = source.data();
        return (
          data.type === 'leader' &&
          data.active !== false &&
          hasCompleteRecommendationData(data) &&
          acceptsCollaboration(data.collaborationType) &&
          (profile.role === 'admin' ||
            data.rootLeaderId === profile.leaderId ||
            data.leaderId === profile.leaderId)
        );
      })
      .map((source) => ({
        id: `leader-${source.id}`,
        name: cleanText(source.data().name),
        phone: cleanText(source.data().phone, 30),
        profile: 'Líder',
        collaborationType: source.data().collaborationType as
          | 'paid'
          | 'volunteer',
        churchCommunityId: cleanText(source.data().churchCommunityId, 100),
        churchType: source.data().churchType === 'chapel' ? 'chapel' : 'parish',
        churchName: cleanText(source.data().churchName),
        churchAddress: cleanText(source.data().churchAddress, 300),
        churchRegion: cleanText(source.data().churchRegion),
      })),
    ...peopleSnapshot.docs
      .filter((person) => {
        const data = person.data();
        return (
          data.participation === 'supporter' &&
          data.status === 'active' &&
          hasCompleteRecommendationData(data) &&
          acceptsCollaboration(data.collaborationType) &&
          (profile.role === 'admin' || data.rootLeaderId === profile.leaderId)
        );
      })
      .map((person) => ({
        id: person.id,
        name: cleanText(person.data().name),
        phone: cleanText(person.data().phone, 30),
        profile: 'Apoiador',
        collaborationType: person.data().collaborationType as
          | 'paid'
          | 'volunteer',
        churchCommunityId: cleanText(person.data().churchCommunityId, 100),
        churchType: person.data().churchType === 'chapel' ? 'chapel' : 'parish',
        churchName: cleanText(person.data().churchName),
        churchAddress: cleanText(person.data().churchAddress, 300),
        churchRegion: cleanText(person.data().churchRegion),
      })),
  ];
  const grouped = new Map<
    string,
    {
      id: string;
      name: string;
      type: 'parish' | 'chapel';
      address: string;
      region: string;
      volunteers: Array<{
        id: string;
        name: string;
        phone: string;
        profile: string;
        collaborationType: 'paid' | 'volunteer';
      }>;
    }
  >();
  for (const volunteer of volunteers) {
    const current = grouped.get(volunteer.churchCommunityId) || {
      id: volunteer.churchCommunityId,
      name: volunteer.churchName,
      type: volunteer.churchType as 'parish' | 'chapel',
      address: volunteer.churchAddress,
      region: volunteer.churchRegion,
      volunteers: [],
    };
    current.volunteers.push({
      id: volunteer.id,
      name: volunteer.name,
      phone: volunteer.phone,
      profile: volunteer.profile,
      collaborationType: volunteer.collaborationType,
    });
    grouped.set(volunteer.churchCommunityId, current);
  }
  if (!grouped.size)
    return {
      event: {
        id: eventSnapshot.id,
        title: event.title,
        address: eventAddress,
      },
      communities: [],
      volunteerCount: 0,
    };

  const knownVenueCoordinates = venueId
    ? knownCatholicCommunityCoordinates[venueId]
    : undefined;
  const eventCoordinates =
    Number.isFinite(event.latitude) && Number.isFinite(event.longitude)
      ? { latitude: Number(event.latitude), longitude: Number(event.longitude) }
      : Number.isFinite(venue.latitude) && Number.isFinite(venue.longitude)
        ? {
            latitude: Number(venue.latitude),
            longitude: Number(venue.longitude),
          }
        : knownVenueCoordinates
          ? {
              latitude: Number(knownVenueCoordinates.latitude),
              longitude: Number(knownVenueCoordinates.longitude),
            }
          : await geocodeAddress(venueAddress || eventAddress);
  if (!eventCoordinates)
    throw new HttpsError(
      'failed-precondition',
      'Não foi possível localizar o endereço do evento. Revise rua, número, bairro e cidade/DF.',
    );
  if (!Number.isFinite(event.latitude) || !Number.isFinite(event.longitude))
    await eventRef.set(eventCoordinates, { merge: true });
  if (
    venueSnapshot?.exists &&
    (!Number.isFinite(venue.latitude) || !Number.isFinite(venue.longitude))
  )
    await venueSnapshot.ref.set(eventCoordinates, { merge: true });

  const eventTerms = new Set(
    eventAddress
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((term) => term.length > 3),
  );
  const candidates = [...grouped.values()]
    .map((community) => ({
      ...community,
      addressScore: [community.name, community.address, community.region]
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((term) => eventTerms.has(term)).length,
    }))
    .sort(
      (a, b) =>
        b.addressScore - a.addressScore ||
        b.volunteers.length - a.volunteers.length,
    )
    .slice(0, 60);
  const located = [];
  for (const community of candidates) {
    const knownCoordinates = knownCatholicCommunityCoordinates[community.id];
    const catalogRegion = catholicCommunityById.get(community.id)?.region;
    const regionCoordinates = catholicRegionCoordinates.get(
      catalogRegion ?? community.region,
    );
    let coordinates: Coordinates | null = knownCoordinates
      ? {
          latitude: Number(knownCoordinates.latitude),
          longitude: Number(knownCoordinates.longitude),
        }
      : (regionCoordinates ?? null);
    if (!coordinates) {
      try {
        coordinates = await geocodeAddress(community.address);
      } catch (error) {
        console.warn('Falha ao localizar comunidade para recomendação.', {
          communityId: community.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (coordinates) {
      located.push({
        ...community,
        ...coordinates,
        distanceKm: distanceKm(eventCoordinates, coordinates),
      });
    }
    if (!knownCoordinates && !regionCoordinates)
      await new Promise((resolve) => setTimeout(resolve, 1050));
  }
  const selectedVolunteers = located
    .flatMap((community) =>
      community.volunteers.map((volunteer) => ({
        volunteer: { ...volunteer, distanceKm: community.distanceKm },
        community,
      })),
    )
    .sort(
      (a, b) =>
        a.community.distanceKm - b.community.distanceKm ||
        a.volunteer.name.localeCompare(b.volunteer.name, 'pt-BR'),
    )
    .slice(0, requestedQuantity);
  const selectedByCommunity = new Map<
    string,
    (typeof located)[number] & {
      volunteers: Array<{
        id: string;
        name: string;
        phone: string;
        profile: string;
        collaborationType: 'paid' | 'volunteer';
        distanceKm: number;
      }>;
    }
  >();
  for (const selection of selectedVolunteers) {
    const current = selectedByCommunity.get(selection.community.id) || {
      ...selection.community,
      volunteers: [],
    };
    current.volunteers.push(selection.volunteer);
    selectedByCommunity.set(selection.community.id, current);
  }
  const communities = [...selectedByCommunity.values()].map(
    ({ addressScore: _addressScore, ...community }) => ({
      ...community,
      volunteerCount: community.volunteers.length,
    }),
  );
  return {
    event: {
      id: eventSnapshot.id,
      title: event.title,
      address: eventAddress,
      ...eventCoordinates,
    },
    communities,
    volunteerCount: volunteers.length,
    requestedQuantity,
    foundQuantity: selectedVolunteers.length,
    searchedCommunityCount: candidates.length,
    collaborationFilter,
  };
}

export const bootstrapAdmin = onCall(
  { ...aiCallableOptions, secrets: integrationSecretBindings(instagramAnalyticsSecrets) },
  async (request) => {
  if (request.data?.namespace === 'instagram')
    return handleInstagramAnalytics(request);
  if (request.data?.namespace === 'strategy')
    return handleCampaignStrategy(request);
  if (mandatoPlatformIamEnabled.value()) throw new HttpsError('failed-precondition', 'Bootstrap anterior indisponível.');
  if (
    !request.auth?.uid ||
    request.auth.token.email !== 'gabrielols381@gmail.com'
  )
    throw new HttpsError('permission-denied', 'Conta inicial não autorizada.');
  const action = cleanText(request.data?.action, 80);
  if (action === 'migrateUlissis')
    return runBootstrapTenantIsolation(request);
  if (action === 'provisionTenantAdmin')
    return runProvisionTenantAdmin(request);
  return initializeLegacyPlatformAdmin(db, {
    uid: request.auth.uid,
    name: 'Gabriel',
    email: request.auth.token.email,
    tenantId: 'ulissis-lima-2026',
  });
  },
);

const legacyTenantCollections = [
  'sources',
  'people',
  'groups',
  'engagements',
  'events',
  'communityNotes',
  'campaignExpenses',
  'fuelEntries',
  'campaignVehicles',
  'financeContractors',
  'financeDuplicateReviews',
  'financeSettings',
  'music_event_candidates',
  'music_venues',
  'music_monitor_runs',
  'music_monitor_errors',
  'music_source_posts',
  'sunday_mass_schedules',
  'sunday_mobilizations',
  'sunday_mass_runs',
  'weekday_mass_schedules',
  'weekday_mass_runs',
  'assistant_notifications',
  'communication_campaigns',
];

async function runBootstrapTenantIsolation(request: any) {
  if (mandatoPlatformIamEnabled.value()) throw new HttpsError('failed-precondition', 'Migração anterior indisponível.');
  const actorUid = request.auth?.uid;
  if (!actorUid || request.auth?.token.email !== 'gabrielols381@gmail.com')
    throw new HttpsError('permission-denied', 'Somente o administrador da plataforma pode preparar os tenants.');
  return migrateLegacyTenantIsolation(db, {
    actorUid,
    tenantId: 'ulissis-lima-2026',
    collections: legacyTenantCollections,
    tenantSeed: {
      clientName: 'Ulissis Lima',
      personType: 'PF',
      email: 'ulissislima2026@gmail.com',
      status: 'active',
      serviceValue: 0,
      paymentMethod: 'A definir',
      tseCandidateNumber: '2211',
      tseCandidateSequence: '70002550320',
      tseOfficeCode: '6',
      tseElectionCode: '6259',
      tseUf: 'df',
      branding: {
        displayName: 'Campanha Ulissis',
        shortName: 'Ulissis',
        candidateNumber: '2211',
        electionLabel: 'Operação 2026',
        publicTheme: 'ulissis',
      },
    },
  });
}

export const bootstrapTenantIsolation = onCall(
  callableOptions,
  runBootstrapTenantIsolation,
);

async function runProvisionTenantAdmin(request: any) {
  if (mandatoPlatformIamEnabled.value()) throw new HttpsError('failed-precondition', 'Provisionamento anterior indisponível.');
  const actorUid = request.auth?.uid;
  if (!actorUid) throw new HttpsError('unauthenticated', 'Faça login para continuar.');
  const tenantId = cleanText(request.data?.tenantId, 100);
  const name = cleanText(request.data?.name, 160);
  const email = cleanText(request.data?.email, 240).toLowerCase();
  const password = String(request.data?.password ?? '');
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(tenantId) || !name || !email.includes('@') || password.length < 8)
    throw new HttpsError(
      'invalid-argument',
      'Informe campanha, nome, e-mail e senha com pelo menos 8 caracteres.',
    );

  return provisionLegacyTenantAdmin(db, getAuth(), {
    actorUid,
    legacyBootstrapAccount: request.auth.token.email === 'gabrielols381@gmail.com',
    tenantId, name, email, password,
  });
}

export const provisionTenantAdmin = onCall(
  callableOptions,
  runProvisionTenantAdmin,
);

export const createStaff = onCall(callableOptions, async (request) => {
  const profile = await currentProfile(request.auth?.uid);
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem criar acessos.',
    );
  const staffReader = {
    tenant: async (id: string) => (await db.collection('tenants').doc(id).get()).data(),
    user: async (uid: string) => (await db.collection('users').doc(uid).get()).data(),
  };
  // Use the persisted document, including policy fields omitted by the legacy TS projection.
  const staffTenantId = await resolveLegacyStaffTenant(profile, staffReader);
  if (request.data?.action === 'adminUpdateLeader') {
    const sourceId = cleanText(request.data?.sourceId, 120);
    const sourceRef = db.collection('sources').doc(sourceId);
    const sourceSnapshot = await sourceRef.get();
    await assertLegacyStaffSource(staffTenantId, sourceId, sourceSnapshot.data() ?? {}, staffReader);
    if (
      !sourceSnapshot.exists ||
      sourceSnapshot.data()?.type !== 'leader' ||
      sourceSnapshot.data()?.active === false
    )
      throw new HttpsError('not-found', 'Liderança não encontrada.');
    const sourceData = sourceSnapshot.data()!;
    const name = cleanText(request.data?.name);
    const cpfInput = cleanText(request.data?.cpf, 30);
    const cpf = cpfInput ? cleanCpf(cpfInput) : '';
    const phoneInput = cleanText(request.data?.phone, 30);
    const phone = phoneInput ? cleanPhone(phoneInput) : null;
    const email = cleanText(request.data?.email, 180).toLowerCase();
    if (!name || (email && !email.includes('@')))
      throw new HttpsError(
        'invalid-argument',
        'Informe o nome e um e-mail válido.',
      );
    if (cpf) await assertCpfAvailable(cpf, `sources/${sourceRef.id}`);
    const churchCommunityId = cleanText(request.data?.churchCommunityId, 120);
    const churchPatch: Record<string, any> = churchCommunityId
      ? resolveChurchLocation(churchCommunityId)
      : {
          churchCommunityId: null,
          churchType: null,
          churchName: null,
          churchAddress: null,
          churchRegion: null,
          churchParentParishName: null,
        };
    const ownerUserId = typeof sourceData.ownerUserId === 'string' ? sourceData.ownerUserId : '';
    const updateUncertain = () => new HttpsError('unavailable',
      'O resultado da atualização requer conciliação antes de nova tentativa.',
      { reason: 'STAFF_UPDATE_OUTCOME_UNCERTAIN' });
    if (ownerUserId) {
      const authPatch: { displayName: string; email?: string } = { displayName: name };
      if (email) authPatch.email = email;
      // Keep the legacy identity order; no external Auth call belongs in an SDK retry.
      try { await getAuth().updateUser(ownerUserId, authPatch); }
      catch { throw updateUncertain(); }
    }
    const updateAuditRef = db.collection('auditLogs').doc();
    try {
      await db.runTransaction(async tx => {
        const txReader = {
          tenant: async (id: string) => (await tx.get(db.collection('tenants').doc(id))).data(),
          user: async (uid: string) => (await tx.get(db.collection('users').doc(uid))).data(),
        };
        const actor = await txReader.user(request.auth!.uid);
        const tenantId = await resolveLegacyStaffTenant(actor ?? {}, txReader);
        if (tenantId !== staffTenantId)
          throw new HttpsError('permission-denied', 'Não foi possível autorizar a operação da equipe.', { reason: 'STAFF_SCOPE_FORBIDDEN' });
        const currentSource = await tx.get(sourceRef);
        const currentData = currentSource.data() ?? {};
        await assertLegacyStaffSource(tenantId, sourceId, currentData, txReader);
        if (currentData.type !== 'leader' || currentData.active === false)
          throw new HttpsError('failed-precondition', 'Liderança indisponível.', { reason: 'STAFF_SOURCE_UNAVAILABLE' });
        const currentOwnerId = typeof currentData.ownerUserId === 'string' ? currentData.ownerUserId : '';
        if (currentOwnerId !== ownerUserId || !sourceSnapshot.updateTime ||
            !currentSource.updateTime?.isEqual(sourceSnapshot.updateTime))
          throw new HttpsError('aborted', 'O cadastro foi alterado. Recarregue antes de tentar novamente.', { reason: 'STAFF_REVISION_CONFLICT' });
        const at = FieldValue.serverTimestamp();
        tx.update(sourceRef, {
          name, ...(cpf ? { cpf, cpfCnpj: cpf } : {}), phone, email: email || null,
          ...churchPatch, updatedAt: at, updatedBy: request.auth!.uid,
        });
        if (ownerUserId) tx.update(db.collection('users').doc(ownerUserId), {
          name, ...(cpf ? { cpf } : {}), phone, ...(email ? { email } : {}),
          ...churchPatch, updatedAt: at, updatedBy: request.auth!.uid,
        });
        tx.create(updateAuditRef, { action: 'leader.updated_by_admin', tenantId,
          targetId: sourceId, actorId: request.auth!.uid, createdAt: at });
      });
    } catch (error) {
      // Auth may already have changed, or a transport error may follow a committed write.
      if (ownerUserId || !(error instanceof HttpsError)) throw updateUncertain();
      throw error;
    }
    return { ok: true };
  }
  if (request.data?.action === 'adminDeleteLeader') {
    requireRecentLogin(request);
    const sourceId = cleanText(request.data?.sourceId, 120);
    const result = await deleteLegacyStaffLeader(db, request.auth!.uid, staffTenantId, sourceId);
    // Auth is an external step after the Firestore commit, not part of its transaction.
    if (result.ownerUserId) {
      try { await getAuth().updateUser(result.ownerUserId, { disabled: true }); }
      catch {
        throw new HttpsError('unavailable', 'A exclusão foi registrada. A desativação da conta requer conciliação.', { reason: 'STAFF_AUTH_PENDING' });
      }
    }
    return { ok: true, reassignedPeople: result.reassignedPeople };
  }
  if (request.data?.action === 'inviteLeaderAccess') {
    const sourceId = cleanText(request.data?.sourceId, 120);
    const email = cleanText(request.data?.email).toLowerCase();
    if (!sourceId || !email.includes('@'))
      throw new HttpsError(
        'invalid-argument',
        'Informe a liderança e um e-mail válido.',
      );
    const sourceRef = db.collection('sources').doc(sourceId);
    const sourceSnapshot = await sourceRef.get();
    await assertLegacyStaffSource(staffTenantId, sourceId, sourceSnapshot.data() ?? {}, staffReader);
    if (
      !sourceSnapshot.exists ||
      sourceSnapshot.data()?.type !== 'leader' ||
      sourceSnapshot.data()?.active === false
    )
      throw new HttpsError('not-found', 'Liderança não encontrada.');
    const sourceData = sourceSnapshot.data()!;
    let invitedUser;
    let createdInvitedAuth = false;
    try {
      invitedUser = await getAuth().getUserByEmail(email);
      assertLegacyStaffInviteTarget(staffTenantId, sourceId, await staffReader.user(invitedUser.uid));
    } catch (error: any) {
      if (error?.code !== 'auth/user-not-found') throw error;
      if (sourceData.ownerUserId) throw new HttpsError('permission-denied', 'Não foi possível autorizar a operação da equipe.', { reason: 'STAFF_SCOPE_FORBIDDEN' });
      invitedUser = await getAuth().createUser({
        email,
        displayName: cleanText(sourceData.name),
        password: randomBytes(24).toString('base64url'),
      });
      createdInvitedAuth = true;
    }
    if (sourceData.ownerUserId && sourceData.ownerUserId !== invitedUser.uid)
      throw new HttpsError(
        'already-exists',
        'Esta liderança já possui outro acesso vinculado.',
      );
    const invitedUid = invitedUser.uid;
    const invitationAuditRef = db.collection('auditLogs').doc();
    try {
      await db.runTransaction(async tx => {
        const txReader = {
          tenant: async (id: string) => (await tx.get(db.collection('tenants').doc(id))).data(),
          user: async (uid: string) => (await tx.get(db.collection('users').doc(uid))).data(),
        };
        const actor = await txReader.user(request.auth!.uid);
        const tenantId = await resolveLegacyStaffTenant(actor ?? {}, txReader);
        if (tenantId !== staffTenantId)
          throw new HttpsError('permission-denied', 'Não foi possível autorizar a operação da equipe.', { reason: 'STAFF_SCOPE_FORBIDDEN' });
        const currentSource = await tx.get(sourceRef);
        const currentData = currentSource.data() ?? {};
        await assertLegacyStaffSource(tenantId, sourceId, currentData, txReader);
        if (currentData.type !== 'leader' || currentData.active === false)
          throw new HttpsError('failed-precondition', 'Liderança indisponível.', { reason: 'STAFF_SOURCE_UNAVAILABLE' });
        if (currentData.ownerUserId && currentData.ownerUserId !== invitedUid)
          throw new HttpsError('already-exists', 'Esta liderança já possui outro acesso vinculado.');
        if (!sourceSnapshot.updateTime || !currentSource.updateTime?.isEqual(sourceSnapshot.updateTime))
          throw new HttpsError('aborted', 'O cadastro foi alterado. Recarregue antes de tentar novamente.', { reason: 'STAFF_REVISION_CONFLICT' });
        const targetRef = db.collection('users').doc(invitedUid);
        const target = await tx.get(targetRef);
        if (createdInvitedAuth) {
          if (target.exists) throw new HttpsError('already-exists', 'A conta já possui perfil.');
        } else {
          assertLegacyStaffInviteTarget(tenantId, sourceId, target.data());
        }
        const at = FieldValue.serverTimestamp();
        tx.set(sourceRef, { ownerUserId: invitedUid, accessScope: 'territory_agenda',
          updatedAt: at, updatedBy: request.auth!.uid }, { merge: true });
        const targetPatch = {
          tenantId, name: cleanText(sourceData.name), email,
          phone: cleanText(sourceData.phone, 30) || null, role: 'leader', leaderId: sourceId,
          sourceId, accessScope: 'territory_agenda', active: true,
          invitedAt: at, invitedBy: request.auth!.uid, updatedAt: at,
        };
        if (createdInvitedAuth) tx.create(targetRef, targetPatch);
        else tx.set(targetRef, targetPatch, { merge: true });
        tx.create(invitationAuditRef, { action: 'leader.access_invited', tenantId,
          targetId: invitedUid, sourceId, accessScope: 'territory_agenda',
          actorId: request.auth!.uid, createdAt: at });
      });
    } catch (error) {
      // A new Auth identity can exist even when no workspace binding was confirmed.
      if (createdInvitedAuth || !(error instanceof HttpsError))
        throw new HttpsError('unavailable', 'O resultado do convite requer conciliação antes de nova tentativa.',
          { reason: 'STAFF_INVITE_OUTCOME_UNCERTAIN' });
      throw error;
    }
    return { uid: invitedUid, email, sourceId: sourceRef.id };
  }
  const name = cleanText(request.data?.name);
  const email = cleanText(request.data?.email).toLowerCase();
  const password = String(request.data?.password ?? '');
  const role: AppRole = request.data?.role === 'admin' ? 'admin' : 'leader';
  const accessScope =
    role === 'leader' && request.data?.accessScope === 'territory_agenda'
      ? 'territory_agenda'
      : 'full';
  if (profile.accessScope === 'territory_agenda' && accessScope !== 'territory_agenda')
    throw new HttpsError('permission-denied', 'Não foi possível autorizar a operação da equipe.', { reason: 'STAFF_SCOPE_FORBIDDEN' });
  const existingLeaderSourceId =
    role === 'leader'
      ? cleanText(request.data?.existingLeaderSourceId, 120)
      : '';
  const existingLeaderSource = existingLeaderSourceId
    ? await db.collection('sources').doc(existingLeaderSourceId).get()
    : null;
  if (existingLeaderSource) await assertLegacyStaffSource(staffTenantId, existingLeaderSourceId, existingLeaderSource.data() ?? {}, staffReader);
  if (
    existingLeaderSource &&
    (!existingLeaderSource.exists ||
      existingLeaderSource.data()?.type !== 'leader' ||
      existingLeaderSource.data()?.active === false)
  )
    throw new HttpsError(
      'invalid-argument',
      'Selecione uma liderança existente válida.',
    );
  const existingData = existingLeaderSource?.data();
  if (existingData?.ownerUserId) throw new HttpsError('already-exists', 'Esta liderança já possui acesso vinculado.');
  const cpfInput = cleanText(request.data?.cpf, 30);
  const phoneInput = cleanText(request.data?.phone, 30);
  const churchIdInput = cleanText(request.data?.churchCommunityId, 120);
  const cpf = cpfInput
    ? cleanCpf(cpfInput)
    : cleanText(existingData?.cpf, 20) || null;
  const phone = phoneInput
    ? cleanPhone(phoneInput)
    : cleanText(existingData?.phone, 30) || null;
  const church = churchIdInput
    ? resolveChurchLocation(churchIdInput)
    : existingData?.churchCommunityId
      ? ({
          churchCommunityId: existingData.churchCommunityId,
          churchType: existingData.churchType,
          churchName: existingData.churchName,
          churchAddress: existingData.churchAddress,
          churchRegion: existingData.churchRegion,
          churchParentParishName: existingData.churchParentParishName || '',
        } as ChurchLocation)
      : null;
  if (!name || !email.includes('@') || password.length < 8)
    throw new HttpsError(
      'invalid-argument',
      'Informe nome, email e senha temporária com pelo menos 8 caracteres.',
    );
  if (accessScope === 'full' && (!cpf || !phone || !church))
    throw new HttpsError(
      'invalid-argument',
      'Informe CPF, telefone e paróquia/capela.',
    );
  const user = await getAuth().createUser({
    email,
    password,
    displayName: name,
  });
  const createdSourceRef = existingLeaderSource?.exists
    ? existingLeaderSource.ref : db.collection('sources').doc();
  const staffAuditRef = db.collection('auditLogs').doc();
  try {
    return await db.runTransaction(async tx => {
      const txReader = {
        tenant: async (id: string) => (await tx.get(db.collection('tenants').doc(id))).data(),
        user: async (uid: string) => (await tx.get(db.collection('users').doc(uid))).data(),
      };
      const currentActor = await txReader.user(request.auth!.uid);
      const currentTenantId = await resolveLegacyStaffTenant(currentActor ?? {}, txReader);
      if (currentTenantId !== staffTenantId ||
          (currentActor?.accessScope === 'territory_agenda' && accessScope !== 'territory_agenda'))
        throw new HttpsError('permission-denied', 'Não foi possível autorizar a operação da equipe.', { reason: 'STAFF_SCOPE_FORBIDDEN' });
      const userRef = db.collection('users').doc(user.uid);
      if ((await tx.get(userRef)).exists)
        throw new HttpsError('already-exists', 'A conta já possui perfil.');
      if (existingLeaderSource) {
        const currentSource = await tx.get(existingLeaderSource.ref);
        await assertLegacyStaffSource(staffTenantId, existingLeaderSourceId, currentSource.data() ?? {}, txReader);
        if (currentSource.data()?.ownerUserId)
          throw new HttpsError('already-exists', 'Esta liderança já possui acesso vinculado.');
        if (currentSource.data()?.type !== 'leader' || currentSource.data()?.active === false)
          throw new HttpsError('failed-precondition', 'Liderança indisponível.', { reason: 'STAFF_SOURCE_UNAVAILABLE' });
        // Derived contact/church fields came from this exact preflight snapshot.
        if (!existingLeaderSource.updateTime || !currentSource.updateTime?.isEqual(existingLeaderSource.updateTime))
          throw new HttpsError('aborted', 'O cadastro foi alterado. Recarregue antes de tentar novamente.', { reason: 'STAFF_REVISION_CONFLICT' });
      }
      const sourceId = createdSourceRef.id;
      const leaderId = role === 'leader' ? sourceId : null;
      const at = FieldValue.serverTimestamp();
      if (existingLeaderSource) {
        tx.set(createdSourceRef, { tenantId: staffTenantId, ownerUserId: user.uid,
          accessScope, updatedAt: at, updatedBy: request.auth!.uid }, { merge: true });
      } else {
        tx.create(createdSourceRef, {
          tenantId: staffTenantId, name,
          slug: `${slugify(name)}-${sourceId.slice(0, 5).toLowerCase()}`,
          type: role === 'leader' ? 'leader' : 'administrator', active: true,
          leaderId, rootLeaderId: leaderId, ownerUserId: user.uid, cpf, phone,
          ...(church ?? {}), accessScope, createdAt: at, createdBy: request.auth!.uid,
        });
      }
      tx.create(userRef, {
        tenantId: staffTenantId, name, email, cpf, phone, role, leaderId, sourceId,
        ...(church ?? {}), accessScope, active: true, createdAt: at, createdBy: request.auth!.uid,
      });
      tx.create(staffAuditRef, { action: 'staff.created', tenantId: staffTenantId,
        targetId: user.uid, actorId: request.auth!.uid, role, accessScope, createdAt: at });
      return { uid: user.uid, leaderId, sourceId };
    });
  } catch (error) {
    const uncertain = () => new HttpsError('unavailable',
      'O resultado da criação requer conciliação antes de nova tentativa.',
      { reason: 'STAFF_CREATE_OUTCOME_UNCERTAIN' });
    // Transport/commit failures do not prove that Firestore rejected the write.
    if (!(error instanceof HttpsError) ||
        !['permission-denied', 'failed-precondition', 'already-exists', 'aborted', 'invalid-argument', 'not-found'].includes(error.code))
      throw uncertain();
    let canCleanup = false;
    try {
      canCleanup = await db.runTransaction(async tx => {
        const [savedProfile, savedSource] = await tx.getAll(db.collection('users').doc(user.uid), createdSourceRef);
        return !savedProfile.exists && savedSource.data()?.ownerUserId !== user.uid;
      });
    } catch { throw uncertain(); }
    // A profile or source claim may belong to a confirmed/parallel operation.
    if (!canCleanup) throw uncertain();
    try { await getAuth().deleteUser(user.uid); }
    catch (cleanupError) {
      if ((cleanupError as { code?: string })?.code !== 'auth/user-not-found')
        throw new HttpsError('unavailable', 'A criação requer conciliação da conta antes de nova tentativa.',
          { reason: 'STAFF_AUTH_CLEANUP_PENDING' });
    }
    throw error;
  }
});

export const createGroup = onCall(callableOptions, async (request) => {
  const profile = await currentProfile(request.auth?.uid);
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem cadastrar grupos.',
    );
  const sourceId = cleanText(request.data?.sourceId, 100);
  const audience: Participation =
    request.data?.audience === 'voter' ? 'voter' : 'supporter';
  const joinUrl = cleanText(request.data?.joinUrl, 500);
  if (!sourceId || !/^https:\/\/chat\.whatsapp\.com\//i.test(joinUrl))
    throw new HttpsError(
      'invalid-argument',
      'Informe a origem e um link válido de grupo do WhatsApp.',
    );
  const source = await db.collection('sources').doc(sourceId).get();
  if (!source.exists)
    throw new HttpsError('not-found', 'Origem não encontrada.');
  const sourceData = source.data()!;
  const capacity = audience === 'supporter' ? 200 : 500;

  return db.runTransaction(async (tx) => {
    const waitingQuery = db
      .collection('groups')
      .where('sourceId', '==', sourceId)
      .where('audience', '==', audience)
      .where('status', '==', 'awaiting_link')
      .orderBy('sequence', 'asc')
      .limit(1);
    const waiting = await tx.get(waitingQuery);
    if (!waiting.empty) {
      const existing = waiting.docs[0];
      tx.update(existing.ref, {
        joinUrl,
        status:
          Number(existing.data().memberCount ?? 0) >= capacity
            ? 'full'
            : 'active',
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: profile.id,
      });
      return {
        groupId: existing.id,
        sequence: existing.data().sequence,
        status: 'active',
        filledPlaceholder: true,
      };
    }

    const previousQuery = db
      .collection('groups')
      .where('sourceId', '==', sourceId)
      .where('audience', '==', audience)
      .orderBy('sequence', 'desc')
      .limit(1);
    const previous = await tx.get(previousQuery);
    const sequence = previous.empty
      ? 1
      : Number(previous.docs[0].data().sequence ?? 0) + 1;
    const activeQuery = db
      .collection('groups')
      .where('sourceId', '==', sourceId)
      .where('audience', '==', audience)
      .where('status', '==', 'active')
      .limit(1);
    const active = await tx.get(activeQuery);
    const ref = db.collection('groups').doc();
    const status = active.empty ? 'active' : 'standby';
    tx.create(ref, {
      tenantId: profile.tenantId || 'ulissis-lima-2026',
      name: `${audience === 'supporter' ? 'Apoiadores' : 'Eleitores'} · ${sourceData.name} · ${String(sequence).padStart(2, '0')}`,
      audience,
      sourceId,
      sourceName: sourceData.name,
      rootLeaderId: sourceData.rootLeaderId ?? sourceData.leaderId ?? null,
      capacity,
      memberCount: 0,
      clickCount: 0,
      sequence,
      status,
      joinUrl,
      createdAt: Timestamp.now(),
      createdBy: profile.id,
      updatedAt: Timestamp.now(),
    });
    return { groupId: ref.id, sequence, status, filledPlaceholder: false };
  });
});

export const trackGroupClick = onCall(callableOptions, async (request) => {
  const personId = cleanText(request.data?.personId, 100);
  const token = cleanText(request.data?.token, 160);
  if (!personId || !token)
    throw new HttpsError('invalid-argument', 'Link inválido.');
  const personRef = db.collection('people').doc(personId);
  return db.runTransaction(async (tx) => {
    const personSnap = await tx.get(personRef);
    if (
      !personSnap.exists ||
      personSnap.data()?.status !== 'active' ||
      personSnap.data()?.clickToken !== token
    )
      throw new HttpsError('not-found', 'Link inválido.');
    const person = personSnap.data()!;
    await requireLegacyMandatoTenant(db,String(person.tenantId||'ulissis-lima-2026'),tx);
    if (person.groupId) {
      const groupRef = db.collection('groups').doc(person.groupId);
      const groupSnap = await tx.get(groupRef);
      const group = groupSnap.data();
      if (!person.groupClickedAt) {
        tx.update(personRef, { groupClickedAt: FieldValue.serverTimestamp() });
        tx.update(groupRef, { clickCount: FieldValue.increment(1) });
      }
      return {
        pending: !group?.joinUrl,
        joinUrl: group?.joinUrl ?? null,
        groupId: groupRef.id,
      };
    }
    const capacity = person.participation === 'supporter' ? 200 : 500;
    const openQuery = db
      .collection('groups')
      .where('sourceId', '==', person.sourceId)
      .where('audience', '==', person.participation)
      .where('status', 'in', ['active', 'awaiting_link'])
      .orderBy('sequence', 'desc')
      .limit(1);
    const open = await tx.get(openQuery);
    let groupRef;
    let group: FirebaseFirestore.DocumentData | undefined;
    if (
      open.empty ||
      Number(open.docs[0].data().memberCount ?? 0) >= capacity
    ) {
      const standbyQuery = db
        .collection('groups')
        .where('sourceId', '==', person.sourceId)
        .where('audience', '==', person.participation)
        .where('status', '==', 'standby')
        .orderBy('sequence', 'asc')
        .limit(1);
      const standby = await tx.get(standbyQuery);
      if (!standby.empty) {
        groupRef = standby.docs[0].ref;
        group = standby.docs[0].data();
      } else {
        const previous = await tx.get(
          db
            .collection('groups')
            .where('sourceId', '==', person.sourceId)
            .where('audience', '==', person.participation)
            .orderBy('sequence', 'desc')
            .limit(1),
        );
        const sequence = previous.empty
          ? 1
          : Number(previous.docs[0].data().sequence ?? 0) + 1;
        groupRef = db.collection('groups').doc();
        group = {
          tenantId: person.tenantId || 'ulissis-lima-2026',
          name: `${person.participation === 'supporter' ? 'Apoiadores' : 'Eleitores'} · ${person.sourceName} · ${String(sequence).padStart(2, '0')}`,
          audience: person.participation,
          sourceId: person.sourceId,
          sourceName: person.sourceName,
          rootLeaderId: person.rootLeaderId ?? null,
          capacity,
          memberCount: 0,
          clickCount: 0,
          sequence,
          status: 'awaiting_link',
          joinUrl: '',
          createdAt: Timestamp.now(),
        };
        tx.create(groupRef, group);
      }
    } else {
      groupRef = open.docs[0].ref;
      group = open.docs[0].data();
    }
    const nextCount = Number(group?.memberCount ?? 0) + 1;
    tx.update(groupRef, {
      memberCount: nextCount,
      clickCount: FieldValue.increment(1),
      status:
        nextCount >= capacity
          ? 'full'
          : group?.joinUrl
            ? 'active'
            : 'awaiting_link',
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.update(personRef, {
      groupId: groupRef.id,
      groupClickedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return {
      pending: !group?.joinUrl,
      joinUrl: group?.joinUrl ?? null,
      groupId: groupRef.id,
    };
  });
});

function normalizeFinanceName(value: unknown) {
  return cleanText(value, 180)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function financeDigits(value: unknown) {
  return String(value ?? '').replace(/\D/g, '');
}

function financeMoney(value: unknown) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const text = String(value ?? '')
    .trim()
    .replace(/R\$\s?/gi, '');
  if (!text) return 0;
  const normalized = text.includes(',')
    ? text.replace(/\./g, '').replace(',', '.')
    : text;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function financeSimilarity(left: string, right: string) {
  if (left === right) return 1;
  const a = left.split(' ').filter((word) => word.length > 1);
  const b = right.split(' ').filter((word) => word.length > 1);
  if (!a.length || !b.length) return 0;
  const shared = a.filter((word) => b.includes(word)).length;
  return (2 * shared) / (a.length + b.length);
}

function financeContractPayload(
  contract: Record<string, any>,
  allocationPhase = '',
  financialStage = 'actual',
) {
  const data = {
    ...(contract.draftData || {}),
    ...(contract.contractorData || {}),
  };
  const admin = contract.adminData || {};
  const partyType =
    data.personType === 'pj' ||
    Boolean(data.representanteCpf || data.representanteNome) ||
    ['servicos_pj', 'combustivel'].includes(contract.contractType)
      ? 'PJ'
      : 'PF';
  const name =
    cleanText(
      partyType === 'PJ'
        ? data.razaoSocial || data.nomeFantasia
        : data.nomeCompleto,
      180,
    ) || cleanText(contract.contractorName, 180);
  const model = cleanText(admin.modeloServico, 80);
  const role =
    partyType === 'PJ'
      ? contract.contractType === 'combustivel'
        ? 'Combustível'
        : 'Prestador PJ'
      : model === 'cabo_eleitoral'
        ? 'Cabo Eleitoral'
        : model === 'coordenacao_mobilizacao' ||
            contract.preloadedContractKind === 'coordenacao_mobilizacao'
          ? 'Coordenador'
          : model === 'locacao_veiculo_motorista' ||
              contract.contractType === 'locacao'
            ? 'Locação'
            : 'Outro';
  const totalValue = financeMoney(
    admin.valorTotal || admin.valorContrato || contract.valorTotal,
  );
  const installment = financeMoney(admin.valorParcela) || totalValue / 2;
  const allocateToSecondPhase = allocationPhase === 'phase2';
  const isForecast = financialStage === 'forecast';
  const isPaid = financialStage === 'paid';
  return {
    normalizedName: normalizeFinanceName(name),
    name,
    partyType,
    cpfCnpj: financeDigits(partyType === 'PJ' ? data.cnpj : data.cpf),
    role,
    contractId: cleanText(contract.id, 120),
    contractType: cleanText(contract.contractType, 80),
    contractStatus: isForecast ? 'Aguardando assinatura' : 'Concluído',
    firstDue: cleanText(admin.vencimentoPrimeira, 20),
    firstValue: allocateToSecondPhase ? 0 : installment,
    firstPaid: isPaid && !allocateToSecondPhase,
    secondDue: cleanText(admin.vencimentoSegunda, 20),
    secondValue: allocateToSecondPhase
      ? totalValue
      : Math.max(0, totalValue - installment),
    secondPaid: isPaid,
    totalValue,
    source: 'contract_platform',
    expenseStatus: isForecast ? 'planned' : isPaid ? 'paid' : 'committed',
    financialStage,
    notes: cleanText(
      isForecast
        ? `Previsão criada automaticamente para o contrato ${contract.id}, ainda aguardando assinatura.`
        : `Sincronizado automaticamente do contrato ${contract.id}`,
      300,
    ),
  };
}

function contractRosterDetails(contract: Record<string, any>) {
  const data = {
    ...(contract.draftData || {}),
    ...(contract.contractorData || {}),
  };
  return {
    phone: normalizedRosterPhone(
      data.telefone || data.whatsapp || data.celular,
    ),
    email: cleanText(data.email, 180),
    cpf: financeDigits(data.cpf),
    neighborhood: cleanText(data.bairro, 140),
    votingNeighborhood: cleanText(data.bairroVotacao, 140),
    city: cleanText(data.cidade, 120),
    zipCode: financeDigits(data.cep),
    address: cleanText(data.endereco, 240),
    churchId: cleanText(data.comunidadeCatolicaId, 120),
    churchName: cleanText(data.comunidadeCatolicaNome, 180),
    churchRegion: cleanText(data.comunidadeCatolicaRegiao, 140),
    churchAddress: cleanText(data.comunidadeCatolicaEndereco, 260),
    referenceName: cleanText(data.nomeReferencia, 180),
    referencePhone: normalizedRosterPhone(data.telefoneReferencia),
  };
}

function contractChurchLocation(
  details: ReturnType<typeof contractRosterDetails>,
) {
  if (details.churchId && catholicCommunityById.has(details.churchId))
    return resolveChurchLocation(details.churchId);
  const requestedName = comparableChurchName(details.churchName);
  if (!requestedName) return null;
  const requestedRegion = comparableName(details.churchRegion);
  const candidates = catholicCommunities.filter((community) => {
    const communityName = comparableChurchName(community.name);
    if (communityName !== requestedName) return false;
    if (!requestedRegion) return true;
    const communityRegion = comparableName(community.region);
    return (
      communityRegion === requestedRegion ||
      communityRegion.includes(requestedRegion) ||
      requestedRegion.includes(communityRegion)
    );
  });
  return candidates.length === 1
    ? resolveChurchLocation(candidates[0].id)
    : null;
}

function uniqueContractRosterMatch(
  records: QueryDocumentSnapshot[],
  name: string,
  phone: string,
  cpf: string,
) {
  const identityMatches = records.filter((record) => {
    const data = record.data();
    return Boolean(
      (cpf && financeDigits(data.cpf || data.cpfCnpj) === cpf) ||
      (phone && rosterPhonesEquivalent(data.phone, phone)),
    );
  });
  if (identityMatches.length === 1) return identityMatches[0];
  if (identityMatches.length > 1) return null;
  const nameMatches = records.filter((record) =>
    namesAgree(record.data().name, name),
  );
  return nameMatches.length === 1 ? nameMatches[0] : null;
}

function uniqueContractLeaderMatch(
  records: QueryDocumentSnapshot[],
  requestedName: string,
) {
  const compatible = records.filter((record) =>
    compatibleLeaderName(record.data().name, requestedName),
  );
  if (compatible.length === 1) return compatible[0];
  if (compatible.length > 1) return null;
  const requestedFirstName = comparableName(requestedName).split(' ')[0];
  if (!requestedFirstName) return null;
  const firstNameMatches = records.filter(
    (record) =>
      comparableName(record.data().name).split(' ')[0] === requestedFirstName,
  );
  return firstNameMatches.length === 1 ? firstNameMatches[0] : null;
}

async function syncContractToCampaignRoster(
  contract: Record<string, any>,
  payload: ReturnType<typeof financeContractPayload>,
) {
  if (!['Cabo Eleitoral', 'Coordenador'].includes(payload.role))
    return { status: 'not_applicable' };
  const details = contractRosterDetails(contract);
  const [peopleSnapshot, sourcesSnapshot] = await Promise.all([
    db.collection('people').get(),
    db.collection('sources').get(),
  ]);
  const activeLeaders = sourcesSnapshot.docs.filter(
    (record) =>
      record.data().type === 'leader' && record.data().active !== false,
  );
  const churchLocation = contractChurchLocation(details);
  const commonDetails = {
    ...(details.phone
      ? { phone: details.phone, phoneHash: phoneHash(details.phone) }
      : {}),
    ...(details.email ? { email: details.email } : {}),
    ...(details.cpf ? { cpf: details.cpf, cpfCnpj: details.cpf } : {}),
    ...(details.neighborhood ? { neighborhood: details.neighborhood } : {}),
    ...(details.votingNeighborhood
      ? { votingNeighborhood: details.votingNeighborhood }
      : {}),
    ...(details.city ? { city: details.city } : {}),
    ...(details.zipCode ? { zipCode: details.zipCode } : {}),
    ...(details.address ? { address: details.address } : {}),
    ...(churchLocation || {}),
    ...(details.churchName ? { declaredChurchName: details.churchName } : {}),
    ...(details.churchRegion ? { declaredRegion: details.churchRegion } : {}),
    ...(details.churchAddress
      ? { declaredChurchAddress: details.churchAddress }
      : {}),
    ...(details.referenceName ? { referenceName: details.referenceName } : {}),
    ...(details.referencePhone
      ? { referencePhone: details.referencePhone }
      : {}),
  };

  if (payload.role === 'Coordenador') {
    let leader =
      activeLeaders.find(
        (record) => record.data().contractId === payload.contractId,
      ) ||
      uniqueContractRosterMatch(
        activeLeaders,
        payload.name,
        details.phone,
        details.cpf,
      );
    if (!leader)
      leader = uniqueContractLeaderMatch(activeLeaders, payload.name);
    const leaderId =
      leader?.id ||
      `contract-leader-${createHash('sha256').update(payload.normalizedName).digest('hex').slice(0, 18)}`;
    const leaderRef = leader?.ref || db.collection('sources').doc(leaderId);
    await leaderRef.set(
      {
        name: payload.name,
        slug:
          leader?.data().slug ||
          `${slugify(payload.name)}-${leaderId.slice(-5)}`,
        type: 'leader',
        active: true,
        leaderId,
        rootLeaderId: leaderId,
        ownerUserId: leader?.data().ownerUserId || null,
        collaborationType: 'paid',
        contractId: payload.contractId,
        contractStatus: payload.contractStatus,
        importedFrom:
          leader?.data().importedFrom || 'contract-finance-forecast',
        ...commonDetails,
        ...(!leader
          ? {
              createdBy: 'contracts-integration',
              createdAt: FieldValue.serverTimestamp(),
            }
          : {}),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    const supporter =
      peopleSnapshot.docs.find(
        (record) => record.data().contractId === payload.contractId,
      ) ||
      uniqueContractRosterMatch(
        peopleSnapshot.docs,
        payload.name,
        details.phone,
        details.cpf,
      );
    const personId = supporter?.id || `contract-person-${payload.contractId}`;
    const personRef = supporter?.ref || db.collection('people').doc(personId);
    const displayId =
      supporter?.data().displayId ||
      `UL26-CT-${payload.contractId.slice(0, 6).toUpperCase()}`;
    await personRef.set(
      {
        name: payload.name,
        displayId,
        participation: 'supporter',
        collaborationType: 'paid',
        status: 'active',
        sourceId: supporter?.data().sourceId || 'contracts-integration',
        sourceName: supporter?.data().sourceName || 'Contratos da campanha',
        sourceType: supporter?.data().sourceType || 'other',
        rootLeaderId: supporter?.data().rootLeaderId || null,
        parentId: supporter?.data().parentId || null,
        referrerPersonId: supporter?.data().referrerPersonId || null,
        ancestorIds: supporter?.data().ancestorIds || [],
        depth: Number(supporter?.data().depth || 1),
        referralSlug:
          supporter?.data().referralSlug ||
          `${slugify(payload.name)}-${displayId.toLowerCase()}`,
        clickToken:
          supporter?.data().clickToken ||
          createHash('sha256')
            .update(`contract:${payload.contractId}`)
            .digest('hex')
            .slice(0, 40),
        groupId: supporter?.data().groupId || null,
        groupClickedAt: supporter?.data().groupClickedAt || null,
        contractId: payload.contractId,
        contractStatus: payload.contractStatus,
        contractLeaderName: payload.name,
        promotedToLeaderId: leaderId,
        roleTransition: 'leader_and_supporter',
        roleTransitionContractId: payload.contractId,
        importedFrom:
          supporter?.data().importedFrom || 'contract-finance-forecast',
        ...commonDetails,
        ...(!supporter
          ? {
              createdBy: 'contracts-integration',
              createdAt: FieldValue.serverTimestamp(),
            }
          : {}),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return {
      status: leader
        ? 'leader_and_supporter_updated'
        : 'leader_and_supporter_created',
      leaderId,
      personId,
    };
  }

  const activePeople = peopleSnapshot.docs.filter(
    (record) => record.data().status !== 'inactive',
  );
  const existing =
    activePeople.find(
      (record) => record.data().contractId === payload.contractId,
    ) ||
    uniqueContractRosterMatch(
      activePeople,
      payload.name,
      details.phone,
      details.cpf,
    );
  const leaderName = cleanText(
    contract.adminData?.liderVinculadoNome || details.referenceName,
    180,
  );
  let leader = leaderName
    ? uniqueContractLeaderMatch(activeLeaders, leaderName)
    : null;
  if (!leader && leaderName) {
    const leaderId = `contract-leader-${createHash('sha256').update(comparableName(leaderName)).digest('hex').slice(0, 18)}`;
    const leaderRef = db.collection('sources').doc(leaderId);
    await leaderRef.set(
      {
        name: leaderName,
        slug: `${slugify(leaderName)}-${leaderId.slice(-5)}`,
        type: 'leader',
        active: true,
        leaderId,
        rootLeaderId: leaderId,
        ownerUserId: null,
        collaborationType: 'unconfirmed',
        importedFrom: 'contract-leader-reference',
        createdBy: 'contracts-integration',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    leader = (await leaderRef.get()) as QueryDocumentSnapshot;
  }
  const personId = existing?.id || `contract-person-${payload.contractId}`;
  const personRef = existing?.ref || db.collection('people').doc(personId);
  const sourceId =
    leader?.id || existing?.data().sourceId || 'contracts-integration';
  const sourceName =
    leader?.data().name ||
    existing?.data().sourceName ||
    'Contratos da campanha';
  const displayId =
    existing?.data().displayId ||
    `UL26-CT-${payload.contractId.slice(0, 6).toUpperCase()}`;
  await personRef.set(
    {
      name: payload.name,
      displayId,
      participation: 'supporter',
      collaborationType: 'paid',
      status: 'active',
      sourceId,
      sourceName,
      sourceType: leader ? 'leader' : 'other',
      rootLeaderId: leader?.id || existing?.data().rootLeaderId || null,
      parentId: null,
      referrerPersonId: null,
      ancestorIds: [],
      depth: leader ? 1 : Number(existing?.data().depth || 1),
      referralSlug:
        existing?.data().referralSlug ||
        `${slugify(payload.name)}-${displayId.toLowerCase()}`,
      clickToken:
        existing?.data().clickToken ||
        createHash('sha256')
          .update(`contract:${payload.contractId}`)
          .digest('hex')
          .slice(0, 40),
      groupId: existing?.data().groupId || null,
      groupClickedAt: existing?.data().groupClickedAt || null,
      contractId: payload.contractId,
      contractStatus: payload.contractStatus,
      contractLeaderName: leaderName || null,
      importedFrom:
        existing?.data().importedFrom || 'contract-finance-forecast',
      ...commonDetails,
      ...(!existing
        ? {
            createdBy: 'contracts-integration',
            createdAt: FieldValue.serverTimestamp(),
          }
        : {}),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  return {
    status: existing ? 'supporter_updated' : 'supporter_created',
    personId,
    leaderId: leader?.id || null,
  };
}

async function reconcileContractCoordinatorRoles() {
  const [peopleSnapshot, sourcesSnapshot] = await Promise.all([
    db.collection('people').get(),
    db.collection('sources').get(),
  ]);
  const coordinators = sourcesSnapshot.docs.filter((record) => {
    const data = record.data();
    return (
      data.type === 'leader' &&
      data.active !== false &&
      Boolean(data.contractId)
    );
  });
  const activePeople = peopleSnapshot.docs.filter(
    (record) => record.data().status !== 'inactive',
  );
  let promoted = 0;
  const promotedNames: string[] = [];
  for (const coordinator of coordinators) {
    const data = coordinator.data();
    const formerSupporter = uniqueContractRosterMatch(
      activePeople,
      cleanText(data.name, 180),
      normalizedRosterPhone(data.phone),
      financeDigits(data.cpf || data.cpfCnpj),
    );
    if (!formerSupporter) continue;
    await formerSupporter.ref.set(
      {
        status: 'inactive',
        promotedToLeaderId: coordinator.id,
        roleTransition: 'supporter_to_leader',
        roleTransitionContractId: data.contractId,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    promoted += 1;
    promotedNames.push(cleanText(data.name, 180));
  }
  return { coordinators: coordinators.length, promoted, promotedNames };
}

async function cancelContractFinanceAndRoster(contract: Record<string, any>) {
  const contractId = cleanText(contract?.id, 120);
  if (!contractId)
    throw new HttpsError('invalid-argument', 'Contrato sem identificação.');
  const [expenses, contractors, people, sources] = await Promise.all([
    db
      .collection('campaignExpenses')
      .where('contractId', '==', contractId)
      .get(),
    db
      .collection('financeContractors')
      .where('contractId', '==', contractId)
      .get(),
    db.collection('people').where('contractId', '==', contractId).get(),
    db.collection('sources').where('contractId', '==', contractId).get(),
  ]);
  const batch = db.batch();
  let deletedExpenses = 0;
  let deletedContractors = 0;
  let deletedPeople = 0;
  let deletedLeaders = 0;
  for (const expense of expenses.docs) {
    const data = expense.data();
    if (data.source === 'contract_platform' && data.status === 'planned') {
      batch.delete(expense.ref);
      deletedExpenses += 1;
    } else {
      batch.set(
        expense.ref,
        {
          status: 'canceled',
          notes: `Lançamento cancelado automaticamente porque o contrato ${contractId} foi excluído.`,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }
  }
  for (const contractor of contractors.docs) {
    const data = contractor.data();
    if (data.source === 'contract_platform') {
      batch.delete(contractor.ref);
      deletedContractors += 1;
    } else {
      batch.set(
        contractor.ref,
        {
          contractId: FieldValue.delete(),
          contractStatus: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }
  }
  for (const person of people.docs) {
    const data = person.data();
    if (
      String(data.importedFrom || '').startsWith('contract-') &&
      data.createdBy === 'contracts-integration'
    ) {
      batch.delete(person.ref);
      deletedPeople += 1;
    } else {
      batch.set(
        person.ref,
        {
          contractId: FieldValue.delete(),
          contractStatus: FieldValue.delete(),
          contractLeaderName: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }
  }
  for (const source of sources.docs) {
    const data = source.data();
    if (data.importedFrom === 'contract-finance-forecast') {
      const linkedPeople = await db
        .collection('people')
        .where('sourceId', '==', source.id)
        .limit(1)
        .get();
      if (linkedPeople.empty) {
        batch.delete(source.ref);
        deletedLeaders += 1;
      } else {
        batch.set(
          source.ref,
          {
            active: false,
            collaborationType: 'unconfirmed',
            contractId: FieldValue.delete(),
            contractStatus: FieldValue.delete(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }
    }
  }
  await batch.commit();
  return {
    status: 'canceled',
    expenses: expenses.size,
    contractors: contractors.size,
    people: people.size,
    leaders: sources.size,
    deletedExpenses,
    deletedContractors,
    deletedPeople,
    deletedLeaders,
  };
}

async function reconcileContractRegistry(rawActiveContractIds: unknown) {
  if (!Array.isArray(rawActiveContractIds))
    throw new HttpsError(
      'invalid-argument',
      'A lista atual de contratos não foi informada.',
    );
  const activeContractIds = new Set(
    rawActiveContractIds.map((value) => cleanText(value, 120)).filter(Boolean),
  );
  const [expenses, contractors, people, sources] = await Promise.all([
    db.collection('campaignExpenses').get(),
    db.collection('financeContractors').get(),
    db.collection('people').get(),
    db.collection('sources').get(),
  ]);
  const stale = new Map<string, string>();
  const previouslyCanceled = new Map<
    string,
    { name: string; updatedAt: string }
  >();
  const activeNames = new Set<string>();
  const remember = (data: Record<string, any>, fallbackName = '') => {
    const contractId = cleanText(data.contractId, 120);
    if (!contractId || activeContractIds.has(contractId)) return;
    stale.set(
      contractId,
      cleanText(data.name || data.supplier || fallbackName, 180),
    );
  };
  const rememberCanceled = (data: Record<string, any>, fallbackName = '') => {
    const contractId = cleanText(data.contractId, 120);
    if (!contractId) return;
    const updatedAt =
      typeof data.updatedAt?.toDate === 'function'
        ? data.updatedAt.toDate().toISOString()
        : '';
    const existing = previouslyCanceled.get(contractId);
    if (!existing || updatedAt > existing.updatedAt) {
      previouslyCanceled.set(contractId, {
        name: cleanText(data.name || data.supplier || fallbackName, 180),
        updatedAt,
      });
    }
  };
  const rememberActiveName = (data: Record<string, any>, fallbackName = '') => {
    const name = normalizeFinanceName(
      cleanText(data.name || data.supplier || fallbackName, 180),
    );
    if (name) activeNames.add(name);
  };
  expenses.docs.forEach((record) => {
    const data = record.data();
    if (data.source === 'contract_platform' && data.status === 'planned')
      remember(data, data.description);
    if (data.source === 'contract_platform' && data.status === 'canceled')
      rememberCanceled(data, data.description);
    if (data.status !== 'canceled') rememberActiveName(data, data.description);
  });
  contractors.docs.forEach((record) => {
    const data = record.data();
    if (
      data.source === 'contract_platform' &&
      data.contractStatus === 'Aguardando assinatura'
    )
      remember(data);
    if (
      data.source === 'contract_platform' &&
      data.contractStatus === 'Cancelado'
    )
      rememberCanceled(data);
    if (data.active !== false && data.contractStatus !== 'Cancelado')
      rememberActiveName(data);
  });
  people.docs.forEach((record) => {
    const data = record.data();
    if (
      data.createdBy === 'contracts-integration' &&
      data.contractStatus === 'Aguardando assinatura'
    )
      remember(data);
    if (
      String(data.importedFrom || '').startsWith('contract-') &&
      data.status === 'inactive' &&
      data.contractStatus === 'Cancelado'
    )
      rememberCanceled(data);
    if (data.status === 'active') rememberActiveName(data);
  });
  sources.docs.forEach((record) => {
    const data = record.data();
    if (
      data.importedFrom === 'contract-finance-forecast' &&
      data.contractStatus === 'Aguardando assinatura'
    )
      remember(data);
    if (
      data.importedFrom === 'contract-finance-forecast' &&
      data.contractStatus === 'Cancelado'
    )
      rememberCanceled(data);
    if (data.active !== false) rememberActiveName(data);
  });

  const removed: Array<Record<string, any>> = [];
  for (const [contractId, name] of stale) {
    removed.push({
      contractId,
      name,
      ...(await cancelContractFinanceAndRoster({ id: contractId })),
    });
  }
  const canceledWithoutActiveContract = [...previouslyCanceled]
    .filter(
      ([contractId, details]) =>
        !activeContractIds.has(contractId) &&
        !activeNames.has(normalizeFinanceName(details.name)),
    )
    .map(([contractId, details]) => ({ contractId, ...details }))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  return {
    activeContracts: activeContractIds.size,
    staleContracts: stale.size,
    previouslyCanceledContracts: canceledWithoutActiveContract.length,
    previouslyCanceled: canceledWithoutActiveContract,
    removed,
  };
}

async function auditContractLinkedPerson(rawName: unknown) {
  const query = normalizeFinanceName(cleanText(rawName, 180));
  if (query.length < 3)
    throw new HttpsError(
      'invalid-argument',
      'Informe ao menos três letras do nome.',
    );
  const [expenses, contractors, people, sources] = await Promise.all([
    db.collection('campaignExpenses').get(),
    db.collection('financeContractors').get(),
    db.collection('people').get(),
    db.collection('sources').get(),
  ]);
  const matches = (
    collection: string,
    records: QueryDocumentSnapshot[],
    nameOf: (data: Record<string, any>) => string,
  ) =>
    records.flatMap((record) => {
      const data = record.data();
      const name = cleanText(nameOf(data), 180);
      if (!normalizeFinanceName(name).includes(query)) return [];
      return [
        {
          collection,
          id: record.id,
          name,
          source: cleanText(data.source, 80),
          status: cleanText(data.status, 40),
          active: data.active !== false,
          contractStatus: cleanText(data.contractStatus, 80),
          contractId: cleanText(data.contractId, 120),
          importedFrom: cleanText(data.importedFrom, 100),
          createdBy: cleanText(data.createdBy, 100),
          cpfLast4: financeDigits(data.cpf || data.cpfCnpj).slice(-4),
        },
      ];
    });
  return {
    query,
    records: [
      ...matches(
        'campaignExpenses',
        expenses.docs,
        (data) => data.supplier || data.description,
      ),
      ...matches('financeContractors', contractors.docs, (data) => data.name),
      ...matches('people', people.docs, (data) => data.name),
      ...matches('sources', sources.docs, (data) => data.name),
    ],
  };
}

async function mergeDuplicateFinancePerson(input: Record<string, any>) {
  const expenseId = cleanText(input?.expenseId, 160);
  const duplicateContractorId = cleanText(input?.duplicateContractorId, 160);
  const duplicatePersonId = cleanText(input?.duplicatePersonId, 160);
  const keeperContractorId = cleanText(input?.keeperContractorId, 160);
  const keeperName = cleanText(input?.keeperName, 180);
  const expectedCpfLast4 = financeDigits(input?.cpfLast4).slice(-4);
  if (
    !expenseId ||
    !duplicateContractorId ||
    !duplicatePersonId ||
    !keeperContractorId ||
    !keeperName ||
    expectedCpfLast4.length !== 4
  )
    throw new HttpsError(
      'invalid-argument',
      'Dados insuficientes para consolidar a duplicidade.',
    );

  const expenseRef = db.collection('campaignExpenses').doc(expenseId);
  const duplicateContractorRef = db
    .collection('financeContractors')
    .doc(duplicateContractorId);
  const duplicatePersonRef = db.collection('people').doc(duplicatePersonId);
  const keeperContractorRef = db
    .collection('financeContractors')
    .doc(keeperContractorId);
  const [expense, duplicateContractor, duplicatePerson, keeperContractor] =
    await Promise.all([
      expenseRef.get(),
      duplicateContractorRef.get(),
      duplicatePersonRef.get(),
      keeperContractorRef.get(),
    ]);
  if (
    !expense.exists ||
    !duplicateContractor.exists ||
    !duplicatePerson.exists ||
    !keeperContractor.exists
  )
    throw new HttpsError(
      'not-found',
      'Um dos registros da duplicidade não existe mais.',
    );
  const expenseData = expense.data()!;
  const duplicateContractorData = duplicateContractor.data()!;
  const duplicatePersonData = duplicatePerson.data()!;
  const keeperData = keeperContractor.data()!;
  const duplicateCpfs = [
    expenseData.cpfCnpj,
    duplicateContractorData.cpfCnpj,
    duplicatePersonData.cpf,
  ]
    .map(financeDigits)
    .filter(Boolean);
  if (
    expenseData.source !== 'contract_platform' ||
    expenseData.status !== 'committed' ||
    keeperData.source !== 'spreadsheet_2026' ||
    duplicateCpfs.some((cpf) => !cpf.endsWith(expectedCpfLast4))
  )
    throw new HttpsError(
      'failed-precondition',
      'Os registros não correspondem à duplicidade confirmada.',
    );

  const batch = db.batch();
  batch.set(
    expenseRef,
    {
      description: `Cabo eleitoral — ${keeperName}`,
      supplier: keeperName,
      source: 'spreadsheet_2026',
      contractorId: keeperContractorId,
      contractId: FieldValue.delete(),
      notes: cleanText(
        `${expenseData.notes || ''}\nCadastro consolidado com ${keeperName}; duplicidade do sistema de contratos removida.`,
        500,
      ),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  batch.set(
    keeperContractorRef,
    {
      name: keeperName,
      expenseId,
      active: true,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  batch.delete(duplicateContractorRef);
  batch.delete(duplicatePersonRef);
  await batch.commit();
  return {
    merged: true,
    keeperName,
    expenseId,
    keeperContractorId,
    deleted: [duplicateContractorId, duplicatePersonId],
    totalValue: financeMoney(expenseData.totalValue),
  };
}

async function createFinanceContractorFromContract(
  contract: Record<string, any>,
  payload = financeContractPayload(contract),
  contractorId = `contract-${payload.contractId}`,
  consumePersonnelEnvelope = false,
) {
  if (!payload.contractId || !payload.name)
    throw new Error('Contrato sem identificação ou nome do contratado.');
  const contractorRef = db.collection('financeContractors').doc(contractorId);
  const expenseRef = db
    .collection('campaignExpenses')
    .doc(`contract-${payload.contractId}`);
  const batch = db.batch();
  if (
    consumePersonnelEnvelope &&
    ['Cabo Eleitoral', 'Coordenador'].includes(payload.role)
  ) {
    const prefix =
      payload.role === 'Cabo Eleitoral' ? 'Cabos eleitorais' : 'Coordenadores';
    const expenseSnapshot = await db.collection('campaignExpenses').get();
    const envelope = expenseSnapshot.docs.find((candidate) => {
      const item = candidate.data();
      return (
        item.status !== 'canceled' &&
        (String(item.description || '').startsWith(`${prefix} (`) ||
          String(item.description || '').startsWith(`${prefix} restantes (`))
      );
    });
    if (envelope) {
      const current = envelope.data();
      const currentQuantity = Math.max(
        0,
        Number(current.quantity || current.contractedPeopleCount || 0),
      );
      const plannedUnitValue = Math.max(
        0,
        financeMoney(current.unitValue) || payload.totalValue,
      );
      const plannedValue = Math.min(
        financeMoney(current.totalValue),
        plannedUnitValue,
      );
      const nextQuantity = Math.max(0, currentQuantity - 1);
      const nextTotal = Math.max(
        0,
        financeMoney(current.totalValue) - plannedValue,
      );
      const phase1Reduction = Math.min(
        financeMoney(current.phase1Value),
        plannedValue / 2,
      );
      const phase2Reduction = Math.min(
        financeMoney(current.phase2Value),
        plannedValue - phase1Reduction,
      );
      batch.set(
        envelope.ref,
        {
          description: `${prefix} restantes (${nextQuantity}) — provisão`,
          quantity: nextQuantity,
          contractedPeopleCount: nextQuantity,
          totalValue: nextTotal,
          phase1Value: Math.max(
            0,
            financeMoney(current.phase1Value) - phase1Reduction,
          ),
          phase2Value: Math.max(
            0,
            financeMoney(current.phase2Value) - phase2Reduction,
          ),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }
  }
  batch.set(
    contractorRef,
    {
      ...payload,
      expenseId: expenseRef.id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  batch.set(
    expenseRef,
    {
      description: `${payload.role} — ${payload.name}`,
      category:
        payload.partyType === 'PJ'
          ? 'Serviços de Terceiros (PJ)'
          : 'Pessoal - Contrato PF',
      partyType: payload.partyType,
      supplier: payload.name,
      cpfCnpj: payload.cpfCnpj,
      quantity: 1,
      unitValue: payload.totalValue,
      totalValue: payload.totalValue,
      vehicleRentalValue: payload.role === 'Locação' ? payload.totalValue : 0,
      phase1Value: payload.firstValue,
      phase2Value: payload.secondValue,
      phase1Paid: payload.firstPaid,
      phase2Paid: payload.secondPaid,
      contractedPeopleCount: ['Cabo Eleitoral', 'Coordenador'].includes(
        payload.role,
      )
        ? 1
        : 0,
      status: payload.expenseStatus,
      dueDate: payload.secondDue || payload.firstDue,
      paymentMethod: cleanText(contract.adminData?.formaPagamento, 80) || 'PIX',
      notes: payload.notes,
      source: 'contract_platform',
      contractId: payload.contractId,
      contractorId: contractorRef.id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  await batch.commit();
  return contractorRef.id;
}

async function linkContractToExistingFinanceExpense(
  contract: Record<string, any>,
  payload: ReturnType<typeof financeContractPayload>,
  contractor: QueryDocumentSnapshot,
) {
  const expenseSnapshot = await db.collection('campaignExpenses').get();
  const existingExpense = expenseSnapshot.docs.find((doc) => {
    const item = doc.data();
    if (item.status === 'canceled') return false;
    const sameCpf =
      payload.cpfCnpj && financeDigits(item.cpfCnpj) === payload.cpfCnpj;
    const sameName =
      financeSimilarity(
        payload.normalizedName,
        normalizeFinanceName(String(item.supplier || '')),
      ) >= 0.72;
    return (
      (sameName || (sameCpf && sameName)) &&
      Math.abs(financeMoney(item.totalValue) - payload.totalValue) < 0.01
    );
  });
  if (!existingExpense) return false;
  const batch = db.batch();
  batch.set(
    contractor.ref,
    {
      contractId: payload.contractId,
      contractStatus: payload.contractStatus,
      expenseId: existingExpense.id,
      firstValue: payload.firstValue,
      secondValue: payload.secondValue,
      firstPaid: payload.firstPaid,
      secondPaid: payload.secondPaid,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  const expenseUpdate: Record<string, any> = {
    contractId: payload.contractId,
    contractorId: contractor.id,
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (payload.financialStage === 'paid') {
    expenseUpdate.status = 'paid';
    expenseUpdate.phase1Value = payload.firstValue;
    expenseUpdate.phase2Value = payload.secondValue;
    expenseUpdate.phase1Paid = payload.firstPaid;
    expenseUpdate.phase2Paid = payload.secondPaid;
    expenseUpdate.notes = payload.notes;
  }
  batch.set(existingExpense.ref, expenseUpdate, { merge: true });
  await batch.commit();
  return true;
}

async function syncCompletedContractRecord(
  contract: Record<string, any>,
  allocationPhase = '',
  financialStage = 'actual',
) {
  if (!contract?.id)
    throw new HttpsError('invalid-argument', 'Contrato sem identificação.');
  if (financialStage === 'canceled')
    return cancelContractFinanceAndRoster(contract);
  if (
    financialStage !== 'forecast' &&
    !['signed', 'concluded'].includes(contract?.status)
  )
    throw new HttpsError(
      'invalid-argument',
      'Somente contratos assinados podem virar despesa.',
    );
  const payload = financeContractPayload(
    contract,
    allocationPhase,
    financialStage,
  );
  const roster = await syncContractToCampaignRoster(contract, payload);
  const all = await db.collection('financeContractors').get();
  const linked = all.docs.find(
    (doc) => doc.data().contractId === payload.contractId,
  );
  if (linked) {
    if (
      financialStage === 'forecast' &&
      linked.data().source !== 'contract_platform'
    ) {
      await linked.ref.set(
        {
          contractStatus: payload.contractStatus,
          firstDue: payload.firstDue,
          secondDue: payload.secondDue,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return {
        status: 'forecast_covered_by_base',
        contractorId: linked.id,
        roster,
      };
    }
    if (await linkContractToExistingFinanceExpense(contract, payload, linked))
      return { status: 'already_synced', contractorId: linked.id, roster };
    await createFinanceContractorFromContract(
      contract,
      { ...payload, source: linked.data().source || payload.source },
      linked.id,
    );
    return { status: 'matched', contractorId: linked.id, roster };
  }
  const exact = all.docs.find((doc) => {
    const item = doc.data();
    const currentCpf = financeDigits(item.cpfCnpj);
    return Boolean(
      payload.cpfCnpj && currentCpf && currentCpf === payload.cpfCnpj,
    );
  });
  if (exact) {
    if (financialStage === 'forecast') {
      await exact.ref.set(
        {
          contractId: payload.contractId,
          contractStatus: payload.contractStatus,
          firstDue: payload.firstDue,
          secondDue: payload.secondDue,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return {
        status: 'forecast_covered_by_base',
        contractorId: exact.id,
        roster,
      };
    }
    if (await linkContractToExistingFinanceExpense(contract, payload, exact))
      return { status: 'matched', contractorId: exact.id, roster };
    await createFinanceContractorFromContract(
      contract,
      { ...payload, source: exact.data().source || payload.source },
      exact.id,
      allocationPhase === 'phase2' &&
        exact.data().source === 'spreadsheet_2026',
    );
    return { status: 'matched', contractorId: exact.id, roster };
  }
  const contractorId = await createFinanceContractorFromContract(
    contract,
    payload,
  );
  return { status: 'created', contractorId, roster };
}

export const syncCompletedContractToFinance = onCall(
  { ...callableOptions, secrets: integrationSecretBindings([financeSyncToken]) },
  async (request) => {
    if (!(await validFinanceSyncToken(request.data?.syncToken)))
      throw new HttpsError('unauthenticated', 'Integração não autorizada.');
    await requireLegacyMandatoGlobal(db);
    return syncCompletedContractRecord(
      request.data?.contract,
      cleanText(request.data?.allocationPhase, 20),
      cleanText(request.data?.financialStage, 20),
    );
  },
);

async function requestContractRosterSync(profile: {
  id: string;
  role: AppRole;
}) {
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem sincronizar os dados dos contratos.',
    );
  assertLegacyContractSyncAllowed();
  const response = await fetch(
    'https://landing-page-ulissis.web.app/api/integrations/campaign/roster-sync',
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${(await integrationSecretValue(financeSyncToken))}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ requestedBy: profile.id }),
      signal: AbortSignal.timeout(280_000),
    },
  );
  const result = (await response.json().catch(() => ({}))) as Record<
    string,
    any
  >;
  if (!response.ok)
    throw new HttpsError(
      'unavailable',
      cleanText(result.error, 240) ||
        `O sistema de contratos respondeu ${response.status}.`,
    );
  return result;
}

async function reviewFinanceDuplicateRecord(request: any) {
  const profile = await currentProfile(request.auth?.uid);
  if (profile.role !== 'admin')
    throw new HttpsError(
      'permission-denied',
      'Somente administradores podem conferir duplicidades.',
    );
  const reviewId = cleanText(request.data?.reviewId, 160);
  const decision = cleanText(request.data?.decision, 40);
  const reviewRef = db.collection('financeDuplicateReviews').doc(reviewId);
  const review = await reviewRef.get();
  if (!review.exists || review.data()?.status !== 'pending')
    throw new HttpsError(
      'not-found',
      'Esta conferência não está mais pendente.',
    );
  const data = review.data()!;
  if (decision === 'create_separate') {
    await createFinanceContractorFromContract(
      data.incomingContract,
      financeContractPayload(
        data.incomingContract,
        data.allocationPhase,
        data.financialStage,
      ),
    );
    await reviewRef.update({
      status: 'approved_duplicate',
      reviewedAt: FieldValue.serverTimestamp(),
      reviewedBy: profile.id,
    });
    return { created: true };
  }
  if (decision === 'same_person') {
    const possibleContractor = await db
      .collection('financeContractors')
      .doc(data.possibleContractorId)
      .get();
    const mergedPayload = financeContractPayload(
      data.incomingContract,
      data.allocationPhase,
      data.financialStage,
    );
    if (
      data.financialStage === 'forecast' &&
      possibleContractor.data()?.source !== 'contract_platform'
    ) {
      await possibleContractor.ref.set(
        {
          contractId: mergedPayload.contractId,
          contractStatus: mergedPayload.contractStatus,
          firstDue: mergedPayload.firstDue,
          secondDue: mergedPayload.secondDue,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      await reviewRef.update({
        status: 'rejected_duplicate',
        reviewedAt: FieldValue.serverTimestamp(),
        reviewedBy: profile.id,
      });
      return { merged: true, forecastCoveredByBase: true };
    }
    await createFinanceContractorFromContract(
      data.incomingContract,
      {
        ...mergedPayload,
        source: possibleContractor.data()?.source || mergedPayload.source,
      },
      data.possibleContractorId,
      data.allocationPhase === 'phase2' &&
        possibleContractor.data()?.source === 'spreadsheet_2026',
    );
    await reviewRef.update({
      status: 'rejected_duplicate',
      reviewedAt: FieldValue.serverTimestamp(),
      reviewedBy: profile.id,
    });
    return { merged: true };
  }
  throw new HttpsError('invalid-argument', 'Escolha uma decisão válida.');
}

async function repairMistakenFinanceDuplicateDecisions(rawNames: unknown) {
  const requestedNames = Array.isArray(rawNames)
    ? new Set(
        rawNames
          .map((name) => normalizeFinanceName(cleanText(name, 180)))
          .filter(Boolean),
      )
    : new Set<string>();
  if (!requestedNames.size)
    throw new HttpsError(
      'invalid-argument',
      'Informe os nomes que precisam ser separados.',
    );
  const reviews = await db.collection('financeDuplicateReviews').get();
  const candidates = reviews.docs.filter((review) => {
    const data = review.data();
    return (
      data.status === 'rejected_duplicate' &&
      requestedNames.has(
        normalizeFinanceName(cleanText(data.incomingName, 180)),
      )
    );
  });
  const repaired: string[] = [];
  for (const review of candidates) {
    const data = review.data();
    const contract = data.incomingContract as Record<string, any>;
    const payload = financeContractPayload(
      contract,
      data.allocationPhase,
      data.financialStage,
    );
    const separateContractorId = `contract-${payload.contractId}`;
    const separateContractor = await db
      .collection('financeContractors')
      .doc(separateContractorId)
      .get();
    if (!separateContractor.exists) {
      await createFinanceContractorFromContract(
        contract,
        payload,
        separateContractorId,
      );
    }
    const mistakenMatch = await db
      .collection('financeContractors')
      .doc(data.possibleContractorId)
      .get();
    if (
      mistakenMatch.exists &&
      mistakenMatch.data()?.contractId === payload.contractId
    ) {
      await mistakenMatch.ref.set(
        {
          contractId: FieldValue.delete(),
          contractStatus: FieldValue.delete(),
          firstDue: FieldValue.delete(),
          secondDue: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }
    await review.ref.set(
      {
        status: 'corrected_separate_people',
        correctionReason: 'CPF não confirmado como igual',
        correctedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    repaired.push(payload.name);
  }
  return {
    requested: requestedNames.size,
    repaired: repaired.length,
    repairedNames: repaired,
  };
}

async function cancelRemovedContractByCpf(rawCpf: unknown, rawName: unknown) {
  const cpf = financeDigits(rawCpf);
  const name = normalizeFinanceName(cleanText(rawName, 180));
  if (cpf.length !== 11 || !name)
    throw new HttpsError('invalid-argument', 'Informe CPF e nome completos.');
  const contractors = await db.collection('financeContractors').get();
  const matches = contractors.docs.filter((record) => {
    const data = record.data();
    return (
      data.active !== false &&
      data.contractStatus !== 'Cancelado' &&
      data.source === 'contract_platform' &&
      financeDigits(data.cpfCnpj) === cpf &&
      normalizeFinanceName(cleanText(data.name, 180)) === name &&
      Boolean(data.contractId)
    );
  });
  if (matches.length !== 1)
    throw new HttpsError(
      'failed-precondition',
      `Esperado um contrato ativo correspondente; encontrados: ${matches.length}.`,
    );
  const match = matches[0];
  const result = await cancelContractFinanceAndRoster({
    id: match.data().contractId,
  });
  return {
    ...result,
    contractorId: match.id,
    name: match.data().name,
    cpf,
  };
}

export const reviewFinanceDuplicate = onCall(
  { ...aiCallableOptions, secrets: integrationSecretBindings(instagramAnalyticsSecrets) },
  async (request) => {
    if (request.data?.namespace === 'instagram')
      return handleInstagramAnalytics(request);
    if (request.data?.namespace === 'strategy')
      return handleCampaignStrategy(request);
    return reviewFinanceDuplicateRecord(request);
  },
);

export { manageAmendments, pollAmendments } from "./amendments";

export { manageBbBankSettings } from "./bb-settings-callable";

export {mandatePublicData} from "./mandate-public";
export { scheduleMandateAlerts, processMandateAlertJobs, queueMandateAlertDeliveries, sendMandateAlertEmails, manageMandateAlerts } from './mandate-alerts';
