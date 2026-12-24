const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveMandatoAccess, rethrowMandatoAccessRuntimeFailure } = require('../lib/mandato-access');

test('falha OAuth local exige reautenticação sem expor diagnóstico bruto', () => {
  const cause = {code: 2, message: 'Getting metadata from plugin failed with error: {"error":"invalid_grant","error_subtype":"invalid_rapt"}'};
  assert.throws(() => rethrowMandatoAccessRuntimeFailure(cause), error => {
    assert.equal(error.code, 'failed-precondition');
    assert.deepEqual(error.details, {reason:'RUNTIME_REAUTH_REQUIRED'});
    assert.doesNotMatch(error.message, /invalid_grant|invalid_rapt/);
    return true;
  });
  const unrelated = Error('outra falha');
  assert.throws(() => rethrowMandatoAccessRuntimeFailure(unrelated), error => error === unrelated);
});

function fixture(profile = { active: true, role: 'admin', tenantId: 'gabinete-a' }, tenant = { status: 'active', systemMode: 'mandate' }, guard) {
  const reads = [];
  return { reads, reader: {
    user: async uid => { reads.push(['user', uid]); return profile; },
    tenant: async id => { reads.push(['tenant', id]); return tenant; },
    governance: async id => { reads.push(['governance', id]); return guard; },
  } };
}
const reject = (promise, code, reason) => assert.rejects(promise, error => {
  assert.equal(error.code, code);
  assert.deepEqual(error.details, { reason });
  assert.equal(error.message, 'Não foi possível autorizar o acesso ao gabinete.');
  return true;
});

test('login retorna contrato v1 mínimo do gabinete persistido, sem dados pessoais', async () => {
  const f = fixture({ active: true, role: 'admin', tenantId: 'gabinete-a', email: 'sintetico@example.invalid', phone: 'dado-sintetico' });
  assert.deepEqual(await resolveMandatoAccess('uid-sintetico', {}, f.reader), {
    version: 1, uid: 'uid-sintetico', linkedTenantId: 'gabinete-a', platformAdmin: false,
    legacy: { role: 'admin', accessScope: 'full' }, capabilities: ['workspace.enter'],
    workspace: { tenantId: 'gabinete-a', systemMode: 'mandate', authorizationMode: 'legacy' },
  });
  assert.deepEqual(f.reads, [['user', 'uid-sintetico'], ['tenant', 'gabinete-a'], ['governance', 'gabinete-a']]);
});

test('modo do Mandato é confirmado pelo guard e não concede ações operacionais', async () => {
  const member = { active: true, role: 'admin', tenantId: 'gabinete-a', policyVersion: 2, governanceTenantId: 'gabinete-a' };
  const guard = { policyVersion: 2, catalogVersion: 2, state: 'ready', legacyConverged: true };
  const f = fixture(member, undefined, guard);
  const context = await resolveMandatoAccess('uid', {}, f.reader);
  assert.deepEqual(context.workspace, { tenantId: 'gabinete-a', systemMode: 'mandate', authorizationMode: 'c02-v2' });
  assert.deepEqual(context.capabilities, ['workspace.enter']);

  const inconsistent = [
    fixture(member),
    fixture(undefined, undefined, guard),
    fixture(member, undefined, { ...guard, state: 'migrating' }),
    fixture(member, undefined, { ...guard, legacyConverged: false }),
    fixture(member, undefined, { ...guard, catalogVersion: 1 }),
    fixture({ ...member, governanceTenantId: 'outro-gabinete' }, undefined, guard),
    fixture({ ...member, onboardingOnly: true }, undefined, guard),
    fixture({ ...member, policyVersion: 9 }, undefined, guard),
    fixture(member, { status: 'active', systemMode: 'campaign' }, guard),
  ];
  for (const invalid of inconsistent) {
    await reject(resolveMandatoAccess('uid', {}, invalid.reader), 'failed-precondition', 'TENANT_UNAVAILABLE');
  }
});

test('sem identidade Firebase não lê documentos', async () => {
  const f = fixture();
  await reject(resolveMandatoAccess(undefined, {}, f.reader), 'unauthenticated', 'AUTH_REQUIRED');
  assert.deepEqual(f.reads, []);
});

test('rejeita payload inválido, seleção malformada e tentativa de atribuir privilégios antes de ler', async () => {
  for (const input of [false, 1, 'x', [], { role: 'admin' }, { platformRole: 'platform_admin' }, { profiles: ['admin'] }, { capabilities: ['platform.enter'] }, { tenantId: '' }, { tenantId: '../outro' }, { tenantId: 'a'.repeat(101) }, { tenantId: null }, { tenantId: ['outro'] }]) {
    const f = fixture();
    await reject(resolveMandatoAccess('uid', input, f.reader), 'invalid-argument', 'INVALID_REQUEST');
    assert.deepEqual(f.reads, []);
  }
});

test('payload omitido ou null equivale a contexto vinculado', async () => {
  for (const input of [undefined, null]) {
    const f = fixture();
    assert.equal((await resolveMandatoAccess('uid', input, f.reader)).workspace.tenantId, 'gabinete-a');
  }
});

test('perfil ausente e perfil inativo têm a mesma negação, sem ler tenant', async () => {
  for (const profile of [null, {}, { active: false }, { active: 'true' }]) {
    const f = fixture(profile ?? undefined);
    if (profile === null) f.reader.user = async () => undefined;
    await reject(resolveMandatoAccess('uid', {}, f.reader), 'permission-denied', 'PROFILE_UNAVAILABLE');
    assert.ok(!f.reads.some(([kind]) => kind === 'tenant'));
  }
});

test('papel desconhecido ou escopo inválido não recebe permissão implícita', async () => {
  for (const extra of [{ role: 'reception' }, { role: 'root' }, { accessScope: 'unknown' }, { accessScope: null }]) {
    const f = fixture({ active: true, role: 'admin', tenantId: 'gabinete-a', ...extra });
    await reject(resolveMandatoAccess('uid', {}, f.reader), 'permission-denied', 'PROFILE_UNSUPPORTED');
    assert.equal(f.reads.length, 1);
  }
});

test('sem gabinete válido não usa fallback legado', async () => {
  for (const tenantId of [undefined, null, '', '../gabinete', ['a', 'b']]) {
    const f = fixture({ active: true, role: 'admin', tenantId });
    await reject(resolveMandatoAccess('uid', {}, f.reader), 'failed-precondition', 'TENANT_UNBOUND');
    assert.equal(f.reads.length, 1);
  }
});

test('outro gabinete é recusado antes de ler seus dados', async () => {
  const f = fixture();
  await reject(resolveMandatoAccess('uid', { tenantId: 'gabinete-b' }, f.reader), 'permission-denied', 'TENANT_FORBIDDEN');
  assert.deepEqual(f.reads, [['user', 'uid']]);
});

test('pode repetir explicitamente o próprio gabinete sem trocar vínculo', async () => {
  const f = fixture();
  const result = await resolveMandatoAccess('uid', { tenantId: 'gabinete-a' }, f.reader);
  assert.equal(result.linkedTenantId, result.workspace.tenantId);
});

test('email ou campos novos não elevam privilégios', async () => {
  const f = fixture({ active: true, role: 'admin', tenantId: 'gabinete-a', email: 'admin@example.invalid', profiles: ['platform_admin'], capabilities: ['platform.enter'] });
  await reject(resolveMandatoAccess('uid', { tenantId: 'gabinete-b' }, f.reader), 'permission-denied', 'TENANT_FORBIDDEN');
});

test('tenant ausente, pausado, onboarding ou modo inválido não autoriza entrada', async () => {
  for (const tenant of [null, {}, { status: 'paused' }, { status: 'onboarding' }, { status: 'active', systemMode: 'unknown' }]) {
    const f = fixture(undefined, tenant);
    await reject(resolveMandatoAccess('uid', {}, f.reader), 'failed-precondition', 'TENANT_UNAVAILABLE');
  }
});

test('modo ausente mantém campanha e escopo territorial não vira perfil recepção', async () => {
  const f = fixture({ active: true, role: 'admin', accessScope: 'territory_agenda', tenantId: 'gabinete-a' }, { status: 'active' });
  const result = await resolveMandatoAccess('uid', {}, f.reader);
  assert.deepEqual(result.legacy, { role: 'admin', accessScope: 'territory_agenda' });
  assert.deepEqual(result.capabilities, ['workspace.enter']);
  assert.equal(result.workspace.systemMode, 'campaign');
});

test('líder só recebe capacidade de entrada, sem grants financeiros', async () => {
  const f = fixture({ active: true, role: 'leader', tenantId: 'gabinete-a' });
  const result = await resolveMandatoAccess('uid', {}, f.reader);
  assert.equal(result.platformAdmin, false);
  assert.deepEqual(result.capabilities, ['workspace.enter']);
});

test('somente admin full com papel global explícito pode selecionar outro gabinete', async () => {
  const f = fixture({ active: true, role: 'admin', accessScope: 'full', platformRole: 'platform_admin', tenantId: 'gabinete-a' });
  const result = await resolveMandatoAccess('uid', { tenantId: 'gabinete-b' }, f.reader);
  assert.equal(result.linkedTenantId, 'gabinete-a');
  assert.equal(result.workspace.tenantId, 'gabinete-b');
  assert.deepEqual(result.capabilities, ['platform.enter', 'workspace.enter']);
});

test('líder ou admin territorial não ganha alcance global por platformRole', async () => {
  for (const fields of [{ role: 'leader' }, { role: 'admin', accessScope: 'territory_agenda' }]) {
    const f = fixture({ active: true, tenantId: 'gabinete-a', platformRole: 'platform_admin', ...fields });
    await reject(resolveMandatoAccess('uid', { tenantId: 'gabinete-b' }, f.reader), 'permission-denied', 'TENANT_FORBIDDEN');
  }
});

test('superadmin sem vínculo acessa apenas console e não resolve tenant implícito', async () => {
  const f = fixture({ active: true, role: 'admin', platformRole: 'platform_admin' });
  const result = await resolveMandatoAccess('uid', {}, f.reader);
  assert.equal(result.workspace, null);
  assert.equal(result.linkedTenantId, null);
  assert.deepEqual(result.capabilities, ['platform.enter']);
  assert.deepEqual(f.reads, [['user', 'uid']]);
});

test('superadmin também respeita tenant inativo', async () => {
  const f = fixture({ active: true, role: 'admin', platformRole: 'platform_admin' }, { status: 'paused' });
  await reject(resolveMandatoAccess('uid', { tenantId: 'gabinete-a' }, f.reader), 'failed-precondition', 'TENANT_UNAVAILABLE');
});

test('revalida a cada chamada e falha de leitura não produz contexto autorizado', async () => {
  const profile = { active: true, role: 'admin', tenantId: 'gabinete-a' };
  const f = fixture(profile);
  await resolveMandatoAccess('uid', {}, f.reader);
  profile.active = false;
  await reject(resolveMandatoAccess('uid', {}, f.reader), 'permission-denied', 'PROFILE_UNAVAILABLE');
  const unavailable = fixture();
  unavailable.reader.tenant = async () => { throw Error('indisponível'); };
  await assert.rejects(resolveMandatoAccess('uid', {}, unavailable.reader));
});
