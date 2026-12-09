const {test}=require('node:test');const assert=require('node:assert/strict');
const {createChatAuthorization}=require('../lib/chat-authorization');
function fixture(){const profile={active:true,role:'admin',tenantId:'a'},tenant={status:'active',systemMode:'mandate'};return {profile,user:async()=>profile,tenant:async()=>tenant,governance:async()=>undefined,userEnabled:async()=>true,contact:async()=>({enabled:true,consent:true,userId:'u',tenantId:'a',version:'v'})};}
test('mesmo login tem mesmas permissões no site e WhatsApp e outro gabinete é negado',async()=>{
 const f=fixture(),auth=createChatAuthorization(f);
 const a=await auth({uid:'u',channel:'site'}),b=await auth({uid:'u',channel:'whatsapp',contactId:'c'});
 assert.deepEqual(a.modules,b.modules);assert.equal(a.tenantId,'a');assert.equal(a.modules.includes('emendas'),true);
 assert.equal(a.recordModules.includes('agenda'),true);
 for(const module of ['pesquisa','propostas','comunicacao','emendas','mapa'])assert.equal(a.recordModules.includes(module),false);
 f.contact=async()=>({enabled:true,consent:true,userId:'u',tenantId:'foreign'});
 await assert.rejects(createChatAuthorization(f)({uid:'u',channel:'whatsapp',contactId:'c'}));
});
test('C02 v2 exige resolução canônica; orçamento não libera outros módulos',async()=>{
 const f=fixture();f.profile.policyVersion=2;f.governance=async()=>({policyVersion:2});
 await assert.rejects(createChatAuthorization(f)({uid:'u',channel:'site'}));
 f.operational=async()=>({permissions:['orcamento.emendas.read'],revision:'policy:2'});
 const a=await createChatAuthorization(f)({uid:'u',channel:'site'});assert.deepEqual(a.modules,['emendas']);
});
test('perfil/tenant inativo, sem consentimento, identidade de plataforma e onboarding são recusados',async()=>{
 for(const mutate of [f=>f.profile.active=false,f=>f.profile.onboardingOnly=true,f=>f.profile.platformRole='platform_admin',f=>f.userEnabled=async()=>false,f=>f.tenant=async()=>({status:'paused'}),f=>f.contact=async()=>({enabled:true,consent:false,userId:'u',tenantId:'a'})]){
  const f=fixture();mutate(f);await assert.rejects(createChatAuthorization(f)({uid:'u',channel:'whatsapp',contactId:'c'}));
 }
});
