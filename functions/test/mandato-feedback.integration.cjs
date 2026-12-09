const {test,after} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID,randomBytes} = require('node:crypto');
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
require('firebase-admin/app').initializeApp({projectId:'demo-campanha-bb'});
const db=require('firebase-admin/firestore').getFirestore();
const {handleMandatoFeedback}=require('../lib/mandato-feedback');
after(()=>db.terminate());
async function fixture() {
 const tenant=randomUUID(),uid=randomUUID(),tokenKey=randomBytes(32),b=db.batch();
 b.set(db.doc(`tenants/${tenant}`),{status:'active'});
 b.set(db.doc(`users/${uid}`),{tenantId:tenant,role:'admin',active:true,policyVersion:1,revision:0,profileIds:['articulacao_territorial','comunicacao']});
 b.set(db.doc(`mandatoGovernance/${tenant}`),{policyVersion:1,state:'ready',managerCount:1,revision:0}); await b.commit();
 const call=(q)=>handleMandatoFeedback(db,uid,{version:1,...q},{enabled:true,tokenKey});
 const pub=(q)=>handleMandatoFeedback(db,undefined,{version:1,...q},{enabled:true,tokenKey});
 const formId=randomUUID(),save={action:'saveForm',formId,operationId:randomUUID(),expectedRevision:0,kind:'survey',title:'Pesquisa',question:'Como?',eventId:null,state:'open'};
 await call(save);
 const link=await call({action:'issueLink',formId,operationId:randomUUID(),expiresAt:new Date(Date.now()+3600000).toISOString()});
 return {tenant,uid,call,pub,formId,save,link};
}
const fields={name:'Pessoa teste',email:'pessoa@example.test',phone:'+5511999999999',answer:'Sim',feedback:'Sugestão',consentVersion:'feedback_v1',consent:true};
test('formulário público, consentimento e repetição transacional com retirada',async()=>{
 const f=await fixture(),responseId=randomUUID(), request={action:'respond',token:f.link.token,responseId,fields};
 const form=await f.pub({action:'getPublicForm',token:f.link.token}); assert.equal(form.question,'Como?');
 await assert.rejects(f.pub({...request,fields:{...fields,consent:false}}),{code:'invalid-argument'});
 const [a,b]=await Promise.all([f.pub(request),f.pub(request)]); assert.equal(a.withdrawalToken,b.withdrawalToken);
 await assert.rejects(f.pub({...request,fields:{...fields,feedback:'Outro'}}),{code:'aborted'});
 let saved=await f.call({action:'getForm',formId:f.formId}); assert.equal(saved.responseCount,1); assert.equal(saved.activeResponses,1); assert.equal(saved.messaging,'not_configured');
 await handleMandatoFeedback(db,undefined,{version:1,action:'withdrawResponse',token:a.withdrawalToken},{enabled:false}); await f.pub({action:'withdrawResponse',token:a.withdrawalToken});
 saved=await f.call({action:'getForm',formId:f.formId}); assert.equal(saved.activeResponses,0); assert.equal(saved.responseCount,1);
 assert.equal((await f.pub(request)).status,'withdrawn');
 assert.equal((await db.doc(`mandatoFeedback/${f.tenant}/forms/${f.formId}/responses/${responseId}`).get()).get('fields'),null);
});
test('isolamento, revogação do link e autorização atual do emissor',async()=>{
 const a=await fixture(),b=await fixture();
 await assert.rejects(b.call({action:'getForm',formId:a.formId}),{code:'not-found'});
 await assert.rejects(b.call({action:'revokeLink',token:a.link.token}),{code:'not-found'});
 await a.call({action:'revokeLink',token:a.link.token});
 await assert.rejects(a.pub({action:'getPublicForm',token:a.link.token}),{code:'failed-precondition'});
 await db.doc(`users/${b.uid}`).update({active:false});
 await assert.rejects(b.pub({action:'getPublicForm',token:b.link.token}),{code:'failed-precondition'});
});

test('vínculo opcional ao evento deve permanecer no mesmo tenant e ativo',async()=>{
 const a=await fixture(),b=await fixture(),eventId=randomUUID(),root=randomUUID();
 await db.doc(`mandatoEvents/${a.tenant}/events/${eventId}`).set({schemaVersion:1,rootLeaderId:root,active:true});
 const save={action:'saveForm',formId:randomUUID(),operationId:randomUUID(),expectedRevision:0,kind:'feedback',title:'Avaliação',question:null,eventId,state:'open'};
 await assert.rejects(b.call(save),{code:'failed-precondition'});
 await a.call(save);
 const link=await a.call({action:'issueLink',formId:save.formId,operationId:randomUUID(),expiresAt:new Date(Date.now()+3600000).toISOString()});
 await db.doc(`mandatoEvents/${a.tenant}/events/${eventId}`).update({active:false});
 await assert.rejects(a.pub({action:'getPublicForm',token:link.token}),{code:'failed-precondition'});
});
