const {test,after}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const port=Number(/^127\.0\.0\.1:(\d+)$/.exec(process.env.FIRESTORE_EMULATOR_HOST||'')?.[1]);
if(!port)throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
const {initializeApp:adminApp}=require('firebase-admin/app');adminApp({projectId:'demo-campanha-bb'});
const {getFirestore}=require('firebase-admin/firestore'),db=getFirestore();
const {initializeApp,deleteApp}=require('../../node_modules/firebase/app');
const {getFirestore:clientDb,connectFirestoreEmulator,doc,getDoc,setDoc,deleteDoc}=require('../../node_modules/firebase/firestore');
const uid=randomUUID(),tenant=randomUUID(),apps=[];
function client(authenticated){
 const app=initializeApp({projectId:'demo-campanha-bb'},randomUUID());apps.push(app);
 const firestore=clientDb(app);connectFirestoreEmulator(firestore,'127.0.0.1',port,authenticated?{mockUserToken:{sub:uid,email:'fixture@example.test'}}:undefined);
 return firestore;
}
after(async()=>{await Promise.all(apps.map(deleteApp));await db.terminate();});
async function denyAll(firestore){
 const paths=[`platformEmailTestRateLimits/${uid}`,`platformEmailDeliveries/${randomUUID()}`,`accountEmailOperations/${uid}/operations/${randomUUID()}`,`accountEmailRateLimits/${uid}`,`mandatoPlans/${randomUUID()}/versions/1`,`mandatoBillingAgreements/${tenant}/private/fixture`,`mandatoBillingCharges/${randomUUID()}/entries/fixture`,`mandatoBillingOperations/${uid}/operations/${randomUUID()}`,`mandatoBillingAudit/${randomUUID()}`,`mandatoDeploymentTokens/${randomUUID()}`,`mandatoMembershipTokens/${randomUUID()}`,`mandatoMembershipOperators/${uid}/operations/${randomUUID()}`,`mandatoGovernance/${tenant}/v2Cutovers/${randomUUID()}/members/${uid}`,`mandatoLegislative/${tenant}/drafts/fixture`,`mandatoLegislativeJobs/${randomUUID()}`,
  `mandatoPolitical/${tenant}/leaderProfiles/fixture`,`mandatoEvents/${tenant}/events/fixture`,
  `instagramConnections/${tenant}`,`instagramOauthStates/${randomUUID()}`,`instagramAccountClaims/${randomUUID()}`,
  `mandatoMyResultOperations/${tenant}/operators/${uid}/receipts/${randomUUID()}`,
  `mandatoEvents/${tenant}/events/fixture/registrations/fixture`,`mandatoEvents/${tenant}/events/fixture/photos/fixture`,
  `mandatoEvents/${tenant}/noticeOperators/${uid}/notices/fixture`,
  `mandatoEventInvites/${randomUUID()}`,`mandatoRegistrationCapabilities/${randomUUID()}`,
  `mandatoIntakeInvites/${randomUUID()}`,`mandatoIntakeCapabilities/${randomUUID()}`,
  `mandatoPolitical/${tenant}/intakeOperators/${uid}/captures/fixture`,
  `mandatoFeedback/${tenant}/forms/fixture`,`mandatoFeedback/${tenant}/forms/fixture/responses/fixture`,
  `mandatoFeedbackLinks/${randomUUID()}`,`mandatoFeedbackWithdrawals/${randomUUID()}`,
  `mandatoSurveyInvites/${randomUUID()}`,`mandatoSurveyCapabilities/${randomUUID()}`,
  `mandatoGovernance/${tenant}/profiles/fixture`,
  `mandatoGovernance/${tenant}/profileNames/fixture`,
  `mandatoGovernance/${tenant}/v2Operators/${uid}/operations/fixture`,
  `mandatoGovernance/${tenant}/v2MigrationPlans/fixture/members/${uid}`,
  `mandatoEvents/${tenant}/events/fixture/surveys/fixture`,
  `mandatoEvents/${tenant}/events/fixture/surveys/fixture/responses/fixture`,
  `mandatoBriefs/${tenant}/operators/${uid}/reports/fixture`,`mandatoBriefExportJobs/${randomUUID()}`,
  `mandatoBriefs/${tenant}/operators/${uid}/coachRuns/fixture`,`mandatoSelf/${tenant}/members/${uid}`,
  `mandatoPolitical/${tenant}/leaderProfiles/fixture/visits/fixture`,`mandatoPolitical/${tenant}/leaderProfiles/fixture/demands/fixture/versions/fixture`];
 for(const path of paths){
  await db.doc(path).set({tenantId:tenant,fixture:true});const target=doc(firestore,path);
  await assert.rejects(getDoc(target),{code:'permission-denied'},path);
  await assert.rejects(setDoc(target,{tenantId:tenant,fixture:false}),{code:'permission-denied'},path);
  await assert.rejects(deleteDoc(target),{code:'permission-denied'},path);
  assert.equal((await db.doc(path).get()).get('fixture'),true);
 }
}
test('C06–C09 continuam privados para cliente com papel de plataforma e todos os perfis C02',async()=>{
 await db.doc(`users/${uid}`).set({tenantId:tenant,active:true,role:'admin',platformRole:'platform_admin',policyVersion:1,
  profileIds:['gestor_gabinete','assessor_orcamento','assessor_legislativo','articulacao_territorial','recepcao','comunicacao']});
 await db.doc(`tenants/${tenant}`).set({status:'active'});
 await denyAll(client(true));
});
test('fluxo público não lê índices opacos, cadastro ou relatórios diretamente',async()=>{await denyAll(client(false));});
