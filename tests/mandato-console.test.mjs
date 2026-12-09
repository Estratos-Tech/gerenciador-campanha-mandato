import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
async function loadTypeScript(path) {
  const source=await readFile(new URL(path,import.meta.url),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}
const {validatePlatformPage,validMutationReceipt,platformError}=await loadTypeScript('../lib/mandato-platform-design.ts');
const {createConsoleFixture}=await loadTypeScript('./fixtures/mandato-console-source.ts');
const pageRequest={version:1,action:'listTenants',pageSize:5};
const createRequest=()=>({version:1,action:'createActivation',operationId:crypto.randomUUID(),identity:{source:'camara',id:'900101'},recipient:'fixture@example.test',expiresInHours:48});

test('list projection distinguishes null revision, empty page and invalid data',()=>{
  assert.ok(validatePlatformPage({items:[],nextCursor:null}));
  const item={id:'fixture-office',displayName:'Gabinete Exemplo',status:'onboarding',revision:null};
  assert.ok(validatePlatformPage({items:[item],nextCursor:null}));
  for(const change of [{status:'unknown'},{status:'constructor'},{revision:undefined},{revision:-1},{id:'other/tenant'}])
    assert.equal(validatePlatformPage({items:[{...item,...change}],nextCursor:null}),false);
  assert.equal(validatePlatformPage({items:[],nextCursor:''}),false);
});
test('receipt is bound to the requested operation and malformed tokens never become copyable',()=>{
  const operationId=crypto.randomUUID();
  const receipt={version:1,operationId,status:'completed',resourceId:'fixture-office',revision:0};
  assert.ok(validMutationReceipt(receipt,operationId));
  assert.equal(validMutationReceipt(receipt,crypto.randomUUID()),false);
  assert.equal(validMutationReceipt({...receipt,status:'pending'},operationId),false);
  assert.equal(validMutationReceipt({...receipt,token:'not-a-token'},operationId),false);
  assert.equal(validMutationReceipt({...receipt,revision:null},operationId),false);
});
test('sanitized messages preserve access denial and do not expose provider details',()=>{
  assert.equal(platformError({details:{reason:'AUTH_REQUIRED'},message:'PRIVATE DETAIL'}).accessDenied,true);
  assert.equal(platformError({details:{reason:'ACTION_FORBIDDEN'}}).accessDenied,true);
  assert.equal(platformError(new Error('PRIVATE DETAIL')).message.includes('PRIVATE'),false);
  assert.ok(platformError({details:{reason:'REVISION_CONFLICT'}}).message.includes('Recarregue'));
});
test('fixture pages use server-side status and cursor, with no fabricated total',async()=>{
  const {source}=createConsoleFixture();
  const first=await source.listTenants(pageRequest);
  assert.equal(first.items.length,5); assert.ok(first.nextCursor); assert.equal('total' in first,false);
  const second=await source.listTenants({...pageRequest,cursor:first.nextCursor});
  assert.equal(second.items.length,3); assert.equal(second.nextCursor,null);
  const active=await source.listTenants({...pageRequest,status:'active'});
  assert.ok(active.items.every(item=>item.status==='active'));
  await assert.rejects(source.listTenants({...pageRequest,status:'active',cursor:first.nextCursor}),error=>error.details.reason==='INVALID_REQUEST');
});
test('fixture creation exposes token only once and inspection cannot recover it',async()=>{
  const {source}=createConsoleFixture(); const request=createRequest();
  const created=await source.mutate(request); assert.equal(created.token.length,43);
  const duplicate=await source.mutate(request); assert.equal('token' in duplicate,false);
  const detail=await source.getTenantActivation({version:1,action:'getTenantActivation',tenantId:created.resourceId});
  assert.equal(detail.invitation.state,'pending'); assert.equal('recipient' in detail.invitation,false);
  const inspected=await source.inspectOperation({version:1,action:'inspectOperation',operationId:request.operationId});
  assert.equal(inspected.status,'completed'); assert.equal(inspected.invitationState,'pending'); assert.equal('token' in inspected,false);
  await assert.rejects(source.mutate({...request,expiresInHours:24}),error=>error.details.reason==='IDEMPOTENCY_CONFLICT');
});
test('fixture reissue/revoke preserve the office and use the invitation revision',async()=>{
  const {source}=createConsoleFixture();
  const old=await source.getTenantActivation({version:1,action:'getTenantActivation',tenantId:'gabinete-aurora'});
  const renewed=await source.mutate({version:1,action:'reissueActivation',operationId:crypto.randomUUID(),invitationId:old.invitation.id,expectedRevision:old.invitation.revision,expiresInHours:24});
  assert.equal(renewed.resourceId,'gabinete-aurora'); assert.notEqual(renewed.invitationId,old.invitation.id);
  const current=await source.getTenantActivation({version:1,action:'getTenantActivation',tenantId:'gabinete-aurora'});
  await source.mutate({version:1,action:'revokeInvitation',operationId:crypto.randomUUID(),invitationId:current.invitation.id,expectedRevision:current.invitation.revision});
  const revoked=await source.getTenantActivation({version:1,action:'getTenantActivation',tenantId:'gabinete-aurora'});
  assert.equal(revoked.invitation.state,'revoked');
  const list=await source.listTenants(pageRequest); assert.equal(list.items.find(item=>item.id==='gabinete-aurora').status,'onboarding');
});
test('uncertain fixture receipts distinguish confirmed and unknown without repeating a mutation',async()=>{
  for(const outcome of ['uncertain-completed','uncertain-unknown']) {
    const fixture=createConsoleFixture('',outcome),request=createRequest();
    await assert.rejects(fixture.source.mutate(request),error=>error.details.reason==='DEPENDENCY_UNAVAILABLE');
    const result=await fixture.source.inspectOperation({version:1,action:'inspectOperation',operationId:request.operationId});
    assert.equal(result.status,outcome==='uncertain-completed'?'completed':'unknown');
    assert.equal('token' in result,false); assert.equal(fixture.metrics().mutationCalls,1);
  }
});
