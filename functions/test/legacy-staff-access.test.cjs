const {test}=require('node:test');
const assert=require('node:assert/strict');
const {resolveLegacyStaffTenant,assertLegacyStaffSource,assertLegacyStaffInviteTarget}=require('../lib/legacy-staff-access');
const profile=(extra={})=>({role:'admin',active:true,tenantId:'gabinete-a',...extra});
const reader=(tenant={status:'active'},owner={tenantId:'gabinete-a',role:'leader',sourceId:'source-a',leaderId:'source-a'})=>({tenant:async()=>tenant,user:async()=>owner});
const reason=r=>e=>{assert.equal(e.details?.reason,r);assert.equal(e.message,'Não foi possível autorizar a operação da equipe.');return true};
test('admin legado vinculado e ativo conserva seu tenant sem fallback',async()=>{
 assert.equal(await resolveLegacyStaffTenant(profile(),reader()),'gabinete-a');
 for(const tenantId of [undefined,null,'','../other'])await assert.rejects(resolveLegacyStaffTenant(profile({tenantId}),reader()),reason('STAFF_TENANT_UNBOUND'));
});
test('perfil inadequado e tenant ausente/inativo não autorizam nem plataforma',async()=>{
 for(const p of [{active:false},{role:'leader'},{accessScope:'other'}])await assert.rejects(resolveLegacyStaffTenant(profile(p),reader()),reason('STAFF_SCOPE_FORBIDDEN'));
 for(const tenant of [undefined,{}, {status:'paused'},{status:'onboarding'}]){
  const r={tenant:async()=>tenant,user:async()=>undefined};
  await assert.rejects(resolveLegacyStaffTenant(profile({platformRole:'platform_admin'}),r),reason('STAFF_TENANT_UNAVAILABLE'));
 }
});
test('ator já gerido por política não usa writer legado',async()=>{
 for(const patch of [{policyVersion:1},{policyVersion:2},{profileIds:['recepcao']}])await assert.rejects(resolveLegacyStaffTenant(profile(patch),reader()),reason('STAFF_PROFILE_MANAGED'));
});
test('source própria sem dono e com dono do mesmo tenant passa; outra origem não',async()=>{
 await assertLegacyStaffSource('gabinete-a','source-a',{tenantId:'gabinete-a'},reader());
 await assertLegacyStaffSource('gabinete-a','source-a',{tenantId:'gabinete-a',ownerUserId:'owner'},reader());
 for(const source of [{},{tenantId:'gabinete-b'},{tenantId:'gabinete-a',ownerUserId:'../owner'}])await assert.rejects(assertLegacyStaffSource('gabinete-a','source-a',source,reader()),reason('STAFF_SCOPE_FORBIDDEN'));
});
test('owner ausente/estrangeiro ou gerido não é alterado pelo legado',async()=>{
 for(const owner of [undefined,{tenantId:'gabinete-b'},{tenantId:'gabinete-a',policyVersion:1}]){
  const r={tenant:async()=>({status:'active'}),user:async()=>owner};
  await assert.rejects(assertLegacyStaffSource('gabinete-a','source-a',{tenantId:'gabinete-a',ownerUserId:'owner'},r),reason(owner?.policyVersion?'STAFF_PROFILE_MANAGED':'STAFF_SCOPE_FORBIDDEN'));
 }
});
test('owner deve ser líder vinculado de volta à source, não admin ou outro vínculo',async()=>{
 for(const extra of [{role:'admin'},{sourceId:'other'},{leaderId:'other'}]){
  const r=reader(undefined,{tenantId:'gabinete-a',role:'leader',sourceId:'source-a',leaderId:'source-a',...extra});
  await assert.rejects(assertLegacyStaffSource('gabinete-a','source-a',{tenantId:'gabinete-a',ownerUserId:'owner'},r),reason('STAFF_SCOPE_FORBIDDEN'));
 }
});
test('convite existente só preserva líder ativo no mesmo source e tenant',()=>{
 const bound={tenantId:'gabinete-a',active:true,role:'leader',sourceId:'source-a',leaderId:'source-a'};
 assertLegacyStaffInviteTarget('gabinete-a','source-a',bound);
 for(const target of [undefined,{}, {...bound,tenantId:'gabinete-b'},{...bound,active:false},{...bound,role:'admin'},{...bound,sourceId:'other'},{...bound,leaderId:'other'}])assert.throws(()=>assertLegacyStaffInviteTarget('gabinete-a','source-a',target),reason('STAFF_SCOPE_FORBIDDEN'));
 assert.throws(()=>assertLegacyStaffInviteTarget('gabinete-a','source-a',{...bound,policyVersion:1}),reason('STAFF_PROFILE_MANAGED'));
});
