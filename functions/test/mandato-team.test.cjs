const {test} = require('node:test');
const assert = require('node:assert/strict');
const {assignMandatoProfiles,handleMandatoTeam,inspectMandatoTeamOperation,readAssignableMandatoProfiles} = require('../lib/mandato-team');
const {MANDATO_PROFILES} = require('../lib/mandato-policy');
const root='mandatoGovernance/gabinete-a';
const profile=(extra={})=>({active:true,tenantId:'gabinete-a',policyVersion:1,revision:3,profileIds:['recepcao'],...extra});
const manager=()=>profile({profileIds:['gestor_gabinete','recepcao','assessor_orcamento']});
const req=(extra={})=>({version:1,action:'assignProfiles',uid:'assessor',expectedRevision:3,
 operationId:'00000000-0000-4000-8000-000000000001',profileIds:['assessor_orcamento'],...extra});
// Optimistic transaction double: records read versions, retries conflicts, commits
// all staged writes atomically. Does not prove actual Firestore semantics/rules.
function fixture(){
 const data=new Map(Object.entries({'users/gestor':manager(),'users/assessor':profile(),
  'tenants/gabinete-a':{status:'active'},[root]:{policyVersion:1,state:'ready',managerCount:1,revision:0}}));
 const versions=new Map();let commits=0,attempts=0,failBeforeCommit=false;
 const store={timestamp:()=> 'server-time-test',transact:async run=>{
  for(let i=0;i<8;i++){
   attempts++;const reads=new Map(),writes=[];
   const result=await run({get:async path=>{reads.set(path,versions.get(path)||0);return structuredClone(data.get(path))},
    create:(path,value)=>writes.push({kind:'create',path,value}),update:(path,value)=>writes.push({kind:'update',path,value})});
   if([...reads].some(([path,v])=>(versions.get(path)||0)!==v))continue;
   if(failBeforeCommit)throw Error('infrastructure secret should never escape');
   for(const w of writes){if(w.kind==='create'&&data.has(w.path))throw Error('already exists');if(w.kind==='update'&&!data.has(w.path))throw Error('missing')}
   for(const w of writes){data.set(w.path,structuredClone(w.kind==='update'?{...data.get(w.path),...w.value}:w.value));versions.set(w.path,(versions.get(w.path)||0)+1)}
   if(writes.length)commits++;
   return result;
  }throw Error('transaction exhausted');
 }};
 return {data,store,write:(path,value)=>{data.set(path,value);versions.set(path,(versions.get(path)||0)+1)},
  counts:()=>({commits,attempts}),fail:()=>{failBeforeCommit=true}};
}
const reason=(promise,r)=>assert.rejects(promise,e=>{assert.equal(e.reason||e.details?.reason,r);return true});
const receipts=f=>[...f.data.keys()].filter(k=>k.includes('/operations/'));
const audits=f=>[...f.data.keys()].filter(k=>k.includes('/audit/'));
const inspect=(extra={})=>({version:1,action:'inspectOperation',operationId:req().operationId,...extra});
const list=(extra={})=>({version:1,action:'listAssignableProfiles',...extra});

test('consulta individual rejeita parâmetros extras e gate desligado antes de acessar o banco', async () => {
 const f = fixture();
 const input = { version: 1, action: 'getMember', uid: 'assessor' };
 await reason(handleMandatoTeam('gestor', input, f.store), 'POLICY_UNAVAILABLE');
 await reason(handleMandatoTeam(undefined, input, f.store, true), 'AUTH_REQUIRED');
 for (const patch of [{ tenantId: 'outro' }, { email: 'synthetic@example.invalid' }, { uid: '../outro' }, { version: 2 }])
  await reason(handleMandatoTeam('gestor', { ...input, ...patch }, f.store, true), 'INVALID_REQUEST');
 assert.equal(f.counts().attempts, 0);
});

test('atribui patch, recibo e auditoria atomicamente preservando vínculo e campos legados',async()=>{
 const f=fixture();f.data.get('users/assessor').role='leader';
 const result=await assignMandatoProfiles('gestor',req(),f.store);
 assert.deepEqual(result,{version:1,operationId:req().operationId,status:'completed',resourceId:'assessor',revision:4});
 assert.equal(f.data.get('users/assessor').role,'leader');assert.equal(f.data.get('users/assessor').tenantId,'gabinete-a');
 assert.deepEqual(f.data.get('users/assessor').profileIds,['assessor_orcamento']);
 assert.equal(receipts(f).length,1);assert.equal(audits(f).length,1);assert.equal(f.counts().commits,1);
 const audit=f.data.get(audits(f)[0]);assert.equal(audit.actorUid,undefined);assert.equal(audit.profileIds,undefined);assert.equal(audit.actorHash.length,64);
});
test('repetição concorrente produz um único efeito e mesmo recibo',async()=>{
 const f=fixture();const results=await Promise.all([assignMandatoProfiles('gestor',req(),f.store),assignMandatoProfiles('gestor',req(),f.store)]);
 assert.deepEqual(results[0],results[1]);assert.equal(f.counts().commits,1);assert.ok(f.counts().attempts>=3);
 assert.equal(audits(f).length,1);assert.equal(f.data.get(root).revision,1);
});
test('perfilIds têm hash canônico independentemente da ordem',async()=>{
 const f=fixture();const first=await assignMandatoProfiles('gestor',req({profileIds:['recepcao','assessor_orcamento']}),f.store);
 const second=await assignMandatoProfiles('gestor',req({profileIds:['assessor_orcamento','recepcao']}),f.store);
 assert.deepEqual(first,second);assert.equal(f.counts().commits,1);
});
test('recibo histórico não propaga campos internos adicionais',async()=>{
 const f=fixture();const first=await assignMandatoProfiles('gestor',req(),f.store);
 const stored=f.data.get(receipts(f)[0]);stored.result.internalDiagnostic='synthetic-internal';
 const second=await assignMandatoProfiles('gestor',req(),f.store);
 assert.deepEqual(second,first);assert.equal('internalDiagnostic' in second,false);assert.equal(f.counts().commits,1);
});
test('mesma chave com conteúdo diferente é conflito e não sobrescreve recibo',async()=>{
 const f=fixture();await assignMandatoProfiles('gestor',req(),f.store);
 await reason(assignMandatoProfiles('gestor',req({expectedRevision:4,profileIds:['recepcao']}),f.store),'IDEMPOTENCY_CONFLICT');
 assert.equal(f.counts().commits,1);
});
test('idempotência revalida revogação, tenant pausado e migração bloqueada',async()=>{
 for(const change of [f=>f.write('users/gestor',profile()),f=>f.write('tenants/gabinete-a',{status:'paused'}),f=>f.write(root,{policyVersion:1,state:'blocked',managerCount:1,revision:1})]){
  const f=fixture();await assignMandatoProfiles('gestor',req(),f.store);change(f);
  await assert.rejects(assignMandatoProfiles('gestor',req(),f.store));assert.equal(f.counts().commits,1);
 }
});
test('sem sessão, payload inválido e gate da fronteira não iniciam transação',async()=>{
 const f=fixture();await reason(assignMandatoProfiles(undefined,req(),f.store),'AUTH_REQUIRED');
 await reason(assignMandatoProfiles('gestor',req({tenantId:'outro'}),f.store),'INVALID_REQUEST');
 await reason(handleMandatoTeam('gestor',req(),f.store),'POLICY_UNAVAILABLE');assert.equal(f.counts().attempts,0);
});
test('gate ausente, contador incoerente e política futura bloqueiam antes de gravar',async()=>{
 for(const value of [undefined,{policyVersion:2,state:'ready',managerCount:1,revision:0},{policyVersion:1,state:'ready',managerCount:0,revision:0},{policyVersion:1,state:'ready',managerCount:1,revision:-1}]){
  const f=fixture();f.write(root,value);await reason(assignMandatoProfiles('gestor',req(),f.store),'POLICY_UNAVAILABLE');assert.equal(f.counts().commits,0);
 }
});
test('outro tenant, autoatribuição e ampliação não autorizada não criam recibo',async()=>{
 const f=fixture();f.write('users/assessor',profile({tenantId:'gabinete-b'}));await reason(assignMandatoProfiles('gestor',req(),f.store),'ACTION_FORBIDDEN');
 await reason(assignMandatoProfiles('gestor',req({uid:'gestor'}),f.store),'SELF_ESCALATION');
 f.write('users/assessor',profile());await reason(assignMandatoProfiles('gestor',req({profileIds:['comunicacao']}),f.store),'ACTION_FORBIDDEN');assert.equal(receipts(f).length,0);
});
test('plataforma não substitui grant local e atores/alvos inativos não gravam',async()=>{
 for(const [path,patch,expected] of [
  ['users/gestor',{profileIds:['recepcao'],platformRole:'platform_admin',role:'admin',accessScope:'full'},'ACTION_FORBIDDEN'],
  ['users/gestor',{active:false},'PROFILE_UNAVAILABLE'],
  ['users/assessor',{active:false},'PROFILE_UNAVAILABLE'],
  ['tenants/gabinete-a',{status:'onboarding'},'TENANT_UNAVAILABLE'],
  ['tenants/gabinete-a',{status:'paused'},'TENANT_UNAVAILABLE'],
 ]){
  const f=fixture();f.write(path,{...f.data.get(path),...patch});
  await reason(assignMandatoProfiles('gestor',req(),f.store),expected);
  assert.equal(f.counts().commits,0);assert.equal(receipts(f).length,0);assert.equal(audits(f).length,0);
 }
});
test('duas mutações da mesma revisão não sobrescrevem resultado confirmado',async()=>{
 const f=fixture();const results=await Promise.allSettled([assignMandatoProfiles('gestor',req(),f.store),assignMandatoProfiles('gestor',req({operationId:'00000000-0000-4000-8000-000000000002',profileIds:['recepcao']}),f.store)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.reason,'REVISION_CONFLICT');assert.equal(f.counts().commits,1);
});
test('dois gestores tentando remover o perfil um do outro preservam um gestor',async()=>{
 const f=fixture();f.write('users/assessor',manager());f.write(root,{policyVersion:1,state:'ready',managerCount:2,revision:0});
 const results=await Promise.allSettled([assignMandatoProfiles('gestor',req({profileIds:['recepcao']}),f.store),assignMandatoProfiles('assessor',req({uid:'gestor',profileIds:['recepcao'],operationId:'00000000-0000-4000-8000-000000000002'}),f.store)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.data.get(root).managerCount,1);
 const managers=['gestor','assessor'].filter(uid=>f.data.get(`users/${uid}`).profileIds.includes('gestor_gabinete'));assert.equal(managers.length,1);
 assert.equal(f.counts().commits,1);
});
test('promoção e remoção atualizam contador sob o mesmo guard',async()=>{
 const f=fixture();await assignMandatoProfiles('gestor',req({profileIds:['gestor_gabinete']}),f.store);assert.equal(f.data.get(root).managerCount,2);
 await assignMandatoProfiles('gestor',req({expectedRevision:4,profileIds:['recepcao'],operationId:'00000000-0000-4000-8000-000000000002'}),f.store);assert.equal(f.data.get(root).managerCount,1);
});
test('falha de commit reverte tudo e a fronteira sanitiza erro de infraestrutura',async()=>{
 const f=fixture();f.fail();await assert.rejects(handleMandatoTeam('gestor',req(),f.store,true),e=>{
  assert.equal(e.code,'unavailable');assert.deepEqual(e.details,{reason:'DEPENDENCY_UNAVAILABLE'});assert.ok(!e.message.includes('secret'));return true;
 });assert.equal(f.data.get('users/assessor').revision,3);assert.equal(audits(f).length,0);assert.equal(receipts(f).length,0);
});
test('fronteira traduz revisão obsoleta para aborted sem dados do perfil',async()=>{
 const f=fixture();await assert.rejects(handleMandatoTeam('gestor',req({expectedRevision:2}),f.store,true),e=>{
  assert.equal(e.code,'aborted');assert.deepEqual(e.details,{reason:'REVISION_CONFLICT'});return true;
 });
});

test('consulta recupera somente recibo mínimo histórico sem gravar ou reaplicar efeito',async()=>{
 const f=fixture();const written=await assignMandatoProfiles('gestor',req(),f.store);
 f.data.get(receipts(f)[0]).result.internalDiagnostic='synthetic-only';
 f.write('users/assessor',{...f.data.get('users/assessor'),revision:8});
 assert.deepEqual(await handleMandatoTeam('gestor',inspect(),f.store,true),written);
 assert.equal(f.counts().commits,1);assert.equal(f.data.get(root).revision,1);
 assert.equal(f.data.get('users/assessor').revision,8);assert.equal(audits(f).length,1);
});
test('consulta ausente ou em namespace de outro ator retorna unknown sem afirmar falha',async()=>{
 const f=fixture();const unknown={version:1,operationId:req().operationId,status:'unknown'};
 assert.deepEqual(await inspectMandatoTeamOperation('gestor',inspect(),f.store),unknown);
 await assignMandatoProfiles('gestor',req(),f.store);
 f.write('users/outro-gestor',manager());
 assert.deepEqual(await inspectMandatoTeamOperation('outro-gestor',inspect(),f.store),unknown);
 assert.equal(f.counts().commits,1);
});
test('consulta revalida ator, alvo, tenant, gate e não aceita seleção de tenant ou proprietário',async()=>{
 for(const [path,patch,expected] of [
  ['users/gestor',{active:false},'PROFILE_UNAVAILABLE'],
  ['users/gestor',{profileIds:['recepcao'],platformRole:'platform_admin'},'ACTION_FORBIDDEN'],
  ['users/assessor',{tenantId:'gabinete-b'},'ACTION_FORBIDDEN'],
  ['users/assessor',{active:false},'PROFILE_UNAVAILABLE'],
  ['tenants/gabinete-a',{status:'paused'},'TENANT_UNAVAILABLE'],
  [root,{state:'blocked'},'POLICY_UNAVAILABLE'],
 ]){
  const f=fixture();await assignMandatoProfiles('gestor',req(),f.store);
  f.write(path,{...f.data.get(path),...patch});
  await reason(inspectMandatoTeamOperation('gestor',inspect(),f.store),expected);
  assert.equal(f.counts().commits,1);
 }
 for(const extra of [{tenantId:'gabinete-b'},{uid:'gestor'},{actorUid:'gestor'},{enabled:true},{version:2},{operationId:'../receipt'}]){
  const f=fixture();await reason(inspectMandatoTeamOperation('gestor',inspect(extra),f.store),'INVALID_REQUEST');
  assert.equal(f.counts().attempts,0);
 }
 const f=fixture();await reason(inspectMandatoTeamOperation(undefined,inspect(),f.store),'AUTH_REQUIRED');
 await reason(handleMandatoTeam('gestor',inspect(),f.store),'POLICY_UNAVAILABLE');assert.equal(f.counts().attempts,0);
});
test('recibo incoerente é recusado sem ler caminho injetado nem propagar detalhes internos',async()=>{
 for(const patch of [{actorUid:'outro'},{tenantId:'outro'},{result:null},
  {result:{version:1,status:'completed',operationId:req().operationId,resourceId:'../private',revision:1}}]){
  const f=fixture();await assignMandatoProfiles('gestor',req(),f.store);
  f.write(receipts(f)[0],{...f.data.get(receipts(f)[0]),...patch});
  await reason(inspectMandatoTeamOperation('gestor',inspect(),f.store),'POLICY_UNAVAILABLE');
  assert.equal(f.counts().commits,1);
 }
});
test('consulta sanitiza falha de armazenamento e não grava resultado presumido',async()=>{
 const f=fixture();const store={...f.store,transact:async()=>{throw Error('synthetic-internal-diagnostic')}};
 await assert.rejects(handleMandatoTeam('gestor',inspect(),store,true),e=>{
  assert.equal(e.code,'unavailable');assert.deepEqual(e.details,{reason:'DEPENDENCY_UNAVAILABLE'});
  assert.ok(!e.message.includes('synthetic'));return true;
 });assert.equal(f.counts().commits,0);
});
test('catálogo atribuível retorna grants conhecidos e apresentação mínima sem gravar',async()=>{
 const f=fixture();const result=await handleMandatoTeam('gestor',list(),f.store,true);
 assert.equal(result.version,1);assert.equal(result.policyVersion,1);
 assert.deepEqual(result.items.map(x=>x.id),['assessor_orcamento','gestor_gabinete','recepcao']);
 assert.deepEqual(Object.keys(result).sort(),['items','policyVersion','version']);
 for(const item of result.items){
  assert.deepEqual(Object.keys(item).sort(),['description','grants','id','label']);
  assert.deepEqual(item.grants,[...MANDATO_PROFILES[item.id]]);
  assert.ok(item.label.length>0);assert.ok(item.description.length>0);
 }
 assert.equal(f.counts().commits,0);assert.equal(receipts(f).length,0);assert.equal(audits(f).length,0);
});
test('gestor sem orçamento não delega orçamento; superadmin sem grant local não lista',async()=>{
 const f=fixture();f.write('users/gestor',profile({profileIds:['gestor_gabinete'],platformRole:'platform_admin'}));
 assert.deepEqual((await readAssignableMandatoProfiles('gestor',list(),f.store)).items.map(x=>x.id),['gestor_gabinete']);
 f.write('users/gestor',profile({profileIds:['recepcao'],platformRole:'platform_admin',role:'admin',accessScope:'full'}));
 await reason(readAssignableMandatoProfiles('gestor',list(),f.store),'ACTION_FORBIDDEN');
 assert.equal(f.counts().commits,0);
});
test('catálogo completo possui os seis perfis; mutação do DTO não altera política nem resposta seguinte',async()=>{
 const f=fixture();f.write('users/gestor',profile({profileIds:Object.keys(MANDATO_PROFILES)}));
 const first=await readAssignableMandatoProfiles('gestor',list(),f.store);
 assert.deepEqual(first.items.map(x=>x.id),Object.keys(MANDATO_PROFILES).sort());
 first.items[0].grants.push('*');first.items[0].label='synthetic-client-mutation';
 const next=await readAssignableMandatoProfiles('gestor',list(),f.store);
 assert.ok(next.items.every(x=>!x.grants.includes('*')&&x.label!=='synthetic-client-mutation'));
});
test('listagem não vira token de delegação após revogação nem pode escolher outro contexto',async()=>{
 const f=fixture();await readAssignableMandatoProfiles('gestor',list(),f.store);
 f.write('users/gestor',profile({profileIds:['gestor_gabinete']}));
 await reason(assignMandatoProfiles('gestor',req(),f.store),'ACTION_FORBIDDEN');
 assert.deepEqual((await readAssignableMandatoProfiles('gestor',list(),f.store)).items.map(x=>x.id),['gestor_gabinete']);
 for(const extra of [{tenantId:'gabinete-b'},{uid:'outro'},{profileIds:['comunicacao']},{permissions:['*']},{enabled:true},{version:2},{pageSize:50}]){
  const clean=fixture();await reason(readAssignableMandatoProfiles('gestor',list(extra),clean.store),'INVALID_REQUEST');
  assert.equal(clean.counts().attempts,0);
 }
 assert.equal(f.counts().commits,0);
});
test('catálogo também exige sessão, perfil/tenant ativos, política e guard prontos',async()=>{
 for(const [path,patch,expected] of [
  ['users/gestor',{active:false},'PROFILE_UNAVAILABLE'],
  ['users/gestor',{policyVersion:2},'POLICY_UNAVAILABLE'],
  ['tenants/gabinete-a',{status:'paused'},'TENANT_UNAVAILABLE'],
  ['tenants/gabinete-a',{status:'onboarding'},'TENANT_UNAVAILABLE'],
  [root,{state:'blocked'},'POLICY_UNAVAILABLE'],
 ]){
  const f=fixture();f.write(path,{...f.data.get(path),...patch});
  await reason(readAssignableMandatoProfiles('gestor',list(),f.store),expected);assert.equal(f.counts().commits,0);
 }
 const f=fixture();await reason(readAssignableMandatoProfiles(undefined,list(),f.store),'AUTH_REQUIRED');
 await reason(handleMandatoTeam('gestor',list(),f.store),'POLICY_UNAVAILABLE');assert.equal(f.counts().attempts,0);
});
