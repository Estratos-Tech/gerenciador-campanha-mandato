const {test} = require('node:test');
const assert = require('node:assert/strict');
const {MANDATO_PROFILES, resolveMandatoPolicy, assertMandatoAction, listAssignableMandatoProfiles,
  planMandatoProfileAssignment} = require('../lib/mandato-policy');
const tenant = {status:'active'};
const profile = (extra = {}) => ({active:true,tenantId:'gabinete-a',policyVersion:1,revision:3,profileIds:['recepcao'],...extra});
const context = (uid='assessor', extra={}) => resolveMandatoPolicy(uid,profile(extra),'gabinete-a',tenant);
const actor = () => context('gestor',{profileIds:['gestor_gabinete','assessor_orcamento','recepcao']});
const request = (extra={}) => ({version:1,action:'assignProfiles',uid:'assessor',operationId:'00000000-0000-4000-8000-000000000001',expectedRevision:3,profileIds:['assessor_orcamento'],...extra});
const fails = (fn,reason) => assert.throws(fn,e=>{assert.equal(e.reason,reason);assert.equal(e.message,'Não foi possível autorizar esta operação.');return true});

test('união explícita é deduplicada e não promove recepção a gestor ou finanças',()=>{
 const c=context('assessor',{profileIds:['recepcao','assessor_legislativo']});
 assert.equal(new Set(c.permissions).size,c.permissions.length);
 assertMandatoAction(c,'politica.recepcao.read','gabinete-a');
 assertMandatoAction(c,'legislativo.minutas.write','gabinete-a');
 for(const action of ['gabinete.perfis.assign','orcamento.emendas.read','politica.comunicacao.send','*']) fails(()=>assertMandatoAction(c,action,'gabinete-a'),'ACTION_FORBIDDEN');
});
test('nega sem identidade, perfil ativo, política/revisão ou tenant correto',()=>{
 fails(()=>resolveMandatoPolicy(undefined,profile(),'gabinete-a',tenant),'AUTH_REQUIRED');
 for(const p of [undefined,{},profile({active:false})])fails(()=>resolveMandatoPolicy('uid',p,'gabinete-a',tenant),'PROFILE_UNAVAILABLE');
 fails(()=>resolveMandatoPolicy('uid',profile(),'gabinete-b',tenant),'ACTION_FORBIDDEN');
 for(const status of [undefined,'paused','onboarding'])fails(()=>resolveMandatoPolicy('uid',profile(),'gabinete-a',{status}),'TENANT_UNAVAILABLE');
 for(const patch of [{policyVersion:undefined},{policyVersion:2},{revision:-1},{revision:0.5},{revision:Number.MAX_SAFE_INTEGER}])fails(()=>context('uid',patch),'POLICY_UNAVAILABLE');
});
test('nega perfis vazios, duplicados, arbitrários e propriedades do protótipo',()=>{
 for(const ids of [[],['recepcao','recepcao'],null,'recepcao'])fails(()=>context('uid',{profileIds:ids}),'INVALID_REQUEST');
 for(const id of ['admin','platform_admin','__proto__','constructor','*'])fails(()=>context('uid',{profileIds:[id]}),'UNKNOWN_PROFILE');
});
test('campos legados ou grants armazenados não elevam permissões',()=>{
 const c=context('uid',{role:'admin',platformRole:'platform_admin',accessScope:'full',permissions:['*']});
 fails(()=>assertMandatoAction(c,'gabinete.perfis.assign','gabinete-a'),'ACTION_FORBIDDEN');
 fails(()=>resolveMandatoPolicy('uid',{active:true,role:'admin',tenantId:'gabinete-a'},'gabinete-a',tenant),'POLICY_UNAVAILABLE');
});
test('contexto não atravessa tenant e DTO forjado não autoriza',()=>{
 const c=context();
 fails(()=>assertMandatoAction(c,'politica.recepcao.read','gabinete-b'),'ACTION_FORBIDDEN');
 fails(()=>assertMandatoAction({...c},'politica.recepcao.read','gabinete-a'),'ACTION_FORBIDDEN');
 fails(()=>assertMandatoAction(null,'politica.recepcao.read','gabinete-a'),'ACTION_FORBIDDEN');
});
test('catálogo, arrays e contexto não podem ser ampliados por mutação',()=>{
 const c=context();
 assert.ok(Object.isFrozen(MANDATO_PROFILES));
 assert.throws(()=>MANDATO_PROFILES.recepcao.push('orcamento.emendas.read'));
 assert.ok(Object.isFrozen(c));assert.ok(Object.isFrozen(c.profileIds));assert.ok(Object.isFrozen(c.permissions));
 assert.throws(()=>c.permissions.push('*'));
});
test('delegação exige gestor e todos os grants do perfil delegado',()=>{
 fails(()=>listAssignableMandatoProfiles(context()),'ACTION_FORBIDDEN');
 assert.deepEqual([...listAssignableMandatoProfiles(context('gestor',{profileIds:['gestor_gabinete']}))],['gestor_gabinete']);
 const ids=listAssignableMandatoProfiles(actor());
 assert.ok(ids.includes('recepcao'));assert.ok(ids.includes('assessor_orcamento'));assert.ok(!ids.includes('comunicacao'));
});
test('plano de atribuição é mínimo, imutável e não escreve/reatribui tenant',()=>{
 const a=actor(),t=context(),r=request();
 const plan=planMandatoProfileAssignment(a,t,r,2);
 assert.deepEqual(plan,{operationId:r.operationId,uid:'assessor',tenantId:'gabinete-a',expectedRevision:3,patch:{policyVersion:1,profileIds:['assessor_orcamento'],revision:4}});
 assert.ok(Object.isFrozen(plan));assert.ok(Object.isFrozen(plan.patch));
 assert.deepEqual(t.profileIds,['recepcao']);assert.equal(t.revision,3);
});
test('atribuição nega outro gabinete, autoelevação e delegação fora do alcance',()=>{
 const a=actor(),t=context();
 const foreign=resolveMandatoPolicy('assessor',profile({tenantId:'gabinete-b'}),'gabinete-b',tenant);
 fails(()=>planMandatoProfileAssignment(a,foreign,request(),2),'ACTION_FORBIDDEN');
 fails(()=>planMandatoProfileAssignment(a,a,request({uid:'gestor'}),2),'SELF_ESCALATION');
 fails(()=>planMandatoProfileAssignment(a,t,request({profileIds:['comunicacao']}),2),'ACTION_FORBIDDEN');
 fails(()=>planMandatoProfileAssignment(context(),t,request(),2),'ACTION_FORBIDDEN');
 fails(()=>planMandatoProfileAssignment(a,{...t},request(),2),'ACTION_FORBIDDEN');
});
test('payload rejeita privilégios, versão/ação/id/operação inválidos e campos extras',()=>{
 for(const patch of [{tenantId:'gabinete-b'},{platformRole:'platform_admin'},{version:2},{action:'setMemberActive'},{uid:'outro'},{operationId:'abc'},{expectedRevision:-1}])fails(()=>planMandatoProfileAssignment(actor(),context(),request(patch),2),'INVALID_REQUEST');
});
test('revisão obsoleta não gera patch para persistência',()=>{
 fails(()=>planMandatoProfileAssignment(actor(),context(),request({expectedRevision:2}),2),'REVISION_CONFLICT');
});
test('último gestor e contagem inválida bloqueiam remoção',()=>{
 const t=context('assessor',{profileIds:['gestor_gabinete']});
 fails(()=>planMandatoProfileAssignment(actor(),t,request(),1),'LAST_MANAGER');
 assert.equal(planMandatoProfileAssignment(actor(),t,request(),2).patch.revision,4);
 for(const count of [-1,0.5,NaN,undefined])fails(()=>planMandatoProfileAssignment(actor(),t,request(),count),'INVALID_REQUEST');
});
test('revogação requer contexto novo por operação, sem mutar snapshot existente',()=>{
 const p=profile();const c=resolveMandatoPolicy('uid',p,'gabinete-a',tenant);
 p.active=false;
 fails(()=>resolveMandatoPolicy('uid',p,'gabinete-a',tenant),'PROFILE_UNAVAILABLE');
 assert.ok(c.permissions.includes('politica.recepcao.read'));
 // Handler must reread, not reuse this earlier server-local snapshot as a session.
});
