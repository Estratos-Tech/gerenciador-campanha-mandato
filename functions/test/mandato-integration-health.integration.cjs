const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { createCipheriv, createHash, randomBytes } = require('node:crypto');
const projectId = 'demo-mandato-governance';
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '') || process.env.GCLOUD_PROJECT !== projectId)
  throw Error('Somente emulador demo em loopback.');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { handleMandatoIntegrationHealth, handleMandatoIntegrationTest, handleMandatoIntegrations, handleMandatoPortalSave, handleMandatoPortalTest } = require('../lib/mandato-integrations');
const { openProtectedConfiguration } = require('../lib/integration-credentials');
const { recordMandatoSourceObservation } = require('../lib/mandato-integration-health');
const db = getFirestore(initializeApp({ projectId }));
const year = 2025;
const successAt = Timestamp.fromDate(new Date('2025-07-02T12:00:00Z'));
const checkedAt = Timestamp.fromDate(new Date('2025-07-03T12:00:00Z'));
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const item = (health, source) => health.sources.find(x => x.source === source);
const deny = (code, reason) => error => error.code === code && error.details?.reason === reason;
let serial = 0;
after(() => db.terminate());

async function fixture() {
  const tenantId = `health-tenant-${++serial}`;
  const uid = `health-actor-${serial}`;
  const actor = db.doc(`users/${uid}`);
  const tenant = db.doc(`tenants/${tenantId}`);
  const monitor = db.doc(`amendmentMonitors/${tenantId}`);
  const guard = db.doc(`mandatoGovernance/${tenantId}`);
  const personal = guard.collection('siopCredentials').doc(uid);
  const source = monitor.collection('sources').doc(`${year}-siop`);
  const owner = { source: 'camara', id: '99999999', name: 'Autoria sintética', budgetAuthorCode: '0000' };
  const fingerprint = hash([owner.source, owner.id, owner.name, owner.budgetAuthorCode]);
  const scope = { year, authorCode: owner.budgetAuthorCode, scope: hash([owner.name, year, owner.budgetAuthorCode]), verified: true };
  const first = recordMandatoSourceObservation(scope.scope, fingerprint, 'ok', successAt, undefined, '2025-07-01');
  const health = recordMandatoSourceObservation(scope.scope, fingerprint, 'error', checkedAt, { scope: scope.scope, mandatoHealth: first });
  const batch = db.batch();
  batch.set(actor, { active: true, revision: 0, policyVersion: 1, tenantId, profileIds: ['gestor_gabinete'] });
  batch.set(tenant, { status: 'active', parliamentarian: owner });
  batch.set(guard, { state: 'ready', managerCount: 1, policyVersion: 1, revision: 0 });
  batch.set(monitor, { identityFingerprint: fingerprint, activeScopes: [scope], encrypted: 'envelope-sintetico' });
  batch.set(source, { scope: scope.scope, year, source: 'siop', mandatoHealth: health, message: 'diagnostico-sintetico' });
  await batch.commit();
  const input = { version: 1, action: 'getHealth', year };
  const get = (overrides = {}, enabled = true) => handleMandatoIntegrationHealth(db, uid, { ...input, ...overrides }, enabled);
  return { tenantId, uid, tenant, actor, guard, personal, monitor, scope, source, health, get, input };
}

test('C03 Firestore: retorna tentativa e retrato anterior do ator, sem dados privados ou escritas', async () => {
  const f = await fixture();
  const before = (await f.source.get()).updateTime;
  const response = await f.get();
  assert.deepEqual(Object.keys(response).sort(), ['graphqlRevision', 'portalApi', 'sources', 'version', 'year']);
  assert.equal(response.graphqlRevision, null);
  assert.equal(response.portalApi.credential, 'unknown');
  assert.deepEqual(response.sources.map(x => x.source), ['transparencia', 'transferegov', 'parcerias', 'siop_graphql', 'siop_soap']);
  assert.deepEqual(item(response, 'siop_graphql'), {
    source: 'siop_graphql', credential: 'not_configured',
    lastAttempt: { status: 'error', checkedAt: checkedAt.toDate().toISOString() },
    lastGoodSnapshot: { successAt: successAt.toDate().toISOString(), sourcePublishedAt: '2025-07-01' },
  });
  assert.equal(item(response, 'siop_soap').credential, 'not_supported');
  assert.ok((await f.source.get()).updateTime.isEqual(before));
});

test('C03 Firestore: rejeita campos de escopo do cliente, usuário sem sessão, perfil e guarda inválidos', async () => {
  const f = await fixture();
  await assert.rejects(f.get({}, false), deny('failed-precondition', 'POLICY_UNAVAILABLE'));
  await assert.rejects(handleMandatoIntegrationHealth(db, undefined, f.input, true), deny('unauthenticated', 'AUTH_REQUIRED'));
  for (const overrides of [{ tenantId: 'outro' }, { authorCode: '9999' }, { year: 2008 }, { year: '2025' }])
    await assert.rejects(f.get(overrides), deny('invalid-argument', 'INVALID_REQUEST'));
  await f.actor.update({ profileIds: ['recepcao'], role: 'admin', platformRole: 'platform_admin' });
  await assert.rejects(f.get(), deny('permission-denied', 'ACTION_FORBIDDEN'));
  await f.actor.update({ profileIds: ['gestor_gabinete'], active: false });
  await assert.rejects(f.get(), deny('permission-denied', 'ACTION_FORBIDDEN'));
  await f.actor.update({ active: true });
  await f.tenant.update({ status: 'onboarding' });
  await assert.rejects(f.get(), deny('permission-denied', 'ACTION_FORBIDDEN'));
  await f.tenant.update({ status: 'active' });
  await f.guard.update({ managerCount: 0 });
  await assert.rejects(f.get(), deny('failed-precondition', 'POLICY_UNAVAILABLE'));
});

test('C03 Firestore: não consulta evidência legada ou fora do exercício, autoria e gabinete confirmados', async () => {
  const f = await fixture();
  const other = await fixture();
  const missing = async overrides => {
    const data = await f.get(overrides);
    assert.ok(data.sources.every(s => s.lastAttempt === null && s.lastGoodSnapshot === null));
  };
  await missing({ year: 2024 });
  await f.source.update({ 'mandatoHealth.identityFingerprint': 'outra-identidade', checkedAt, successAt, status: 'ok' });
  await missing();
  await f.source.update({ mandatoHealth: f.health, scope: 'outro-recorte' });
  await missing();
  await f.source.update({ scope: f.scope.scope });
  await f.monitor.update({ activeScopes: [{ ...f.scope, verified: false }] });
  await missing();
  await f.monitor.update({ activeScopes: [f.scope, { ...f.scope, authorCode: '9999' }] });
  await missing();
  await f.monitor.update({ activeScopes: [f.scope] });
  await f.tenant.update({ 'parliamentarian.id': '99999998' });
  await missing();
  await f.tenant.update({ 'parliamentarian.id': '99999999' });
  await f.source.delete();
  await missing();
  assert.equal(item(await other.get(), 'siop_graphql').lastAttempt.status, 'error');
});

test('C03 Firestore: a credencial GraphQL exibida pertence à conta logada', async () => {
  const f = await fixture();
  const graphql = async () => item(await f.get(), 'siop_graphql');
  await f.monitor.update({ sourceMode: 'enriched', version: 'revision-1',
    siopGraphqlCredential: { revision: 'revision-1', state: 'configured' } });
  assert.equal((await f.get()).graphqlRevision, null);
  assert.equal((await graphql()).credential, 'not_configured');
  await f.personal.set({ revision: 'personal-1', state: 'configured' });
  assert.equal((await f.get()).graphqlRevision, 'personal-1');
  assert.equal((await graphql()).credential, 'configured');
  assert.equal((await graphql()).lastAttempt.status, 'error');
  await f.monitor.update({ version: 'revision-2' });
  assert.equal((await graphql()).credential, 'configured');
  await f.monitor.update({ sourceMode: 'public' });
  assert.equal((await graphql()).credential, 'configured');
  await f.personal.update({ state: 'nao-permitido' });
  assert.equal((await graphql()).credential, 'unknown');
  assert.equal((await graphql()).lastGoodSnapshot.sourcePublishedAt, '2025-07-01');
});

const key = randomBytes(32);
function envelope(tenantId, values, uid) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`amendments:${tenantId}${uid ? `:siop-user:${uid}` : ''}`));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(values)), cipher.final()]);
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') };
}

async function configuredFixture() {
  const f = await fixture();
  const revision = 'active-revision';
  const token = randomBytes(30).toString('base64url');
  await f.monitor.update({ sourceMode: 'enriched', version: revision,
    encrypted: envelope(f.tenantId, { year: 2011, authorCode: '9999', siopToken: 'legacy-shared-token' }) });
  await f.personal.set({ revision, state: 'configured', encrypted: envelope(f.tenantId, { siopToken: token }, f.uid) });
  const input = { version: 1, action: 'testConnection', source: 'siop_graphql', year, revision };
  const call = (probe, overrides = {}) => handleMandatoIntegrationTest(db, f.uid, { ...input, ...overrides },
    { enabled: true, key: () => key.toString('base64'), probe });
  return { ...f, input, revision, token, call };
}

test('C03 conexão: usa a credencial da conta logada e a autoria confirmada', async () => {
  const f = await configuredFixture();
  const before = await f.source.get();
  const result = await f.call(async config => {
    assert.equal(config.siopToken, f.token);
    assert.equal(config.authorCode, f.scope.authorCode);
    assert.equal(config.year, year);
    return true;
  });
  assert.deepEqual(Object.keys(result).sort(), ['checkedAt', 'revision', 'source', 'status', 'version', 'year']);
  assert.equal(result.status, 'ok');
  assert.equal(result.revision, f.revision);
  assert.ok((await f.source.get()).updateTime.isEqual(before.updateTime));
  assert.equal(item(await f.get(), 'siop_graphql').lastAttempt.status, 'error');
});

test('C03 conexão: exige permissão de gestão, revisão ativa, fonte suportada e autoria confirmada', async () => {
  const f = await configuredFixture();
  let calls = 0;
  const probe = async () => { calls++; return true; };
  await assert.rejects(handleMandatoIntegrationTest(db, f.uid, f.input), deny('failed-precondition', 'POLICY_UNAVAILABLE'));
  await assert.rejects(f.call(probe, { source: 'siop_soap' }), deny('invalid-argument', 'INVALID_REQUEST'));
  await assert.rejects(f.call(probe, { tenantId: 'outro-gabinete' }), deny('invalid-argument', 'INVALID_REQUEST'));
  await assert.rejects(f.call(probe, { revision: 'other-revision' }), deny('aborted', 'REVISION_CONFLICT'));
  await assert.rejects(f.call(probe, { year: 2024 }), deny('failed-precondition', 'SCOPE_UNAVAILABLE'));
  await f.actor.update({ profileIds: ['assessor_orcamento'], role: 'admin' });
  await assert.rejects(f.call(probe), deny('permission-denied', 'ACTION_FORBIDDEN'));
  assert.equal(calls, 0);
});

test('C03 conexão: bloqueia concorrência e descarta a resposta após mudança de revisão', async () => {
  const f = await configuredFixture();
  let release;
  let started;
  const entering = new Promise(resolve => { started = resolve; });
  const barrier = new Promise(resolve => { release = resolve; });
  const first = f.call(async () => { started(); return barrier; });
  const checked = assert.rejects(first, deny('aborted', 'REVISION_CONFLICT'));
  try {
    await Promise.race([entering, first]);
    await assert.rejects(f.call(async () => true), deny('resource-exhausted', 'RATE_LIMITED'));
    await f.personal.update({ revision: 'next-revision' });
  } finally {
    release(true);
  }
  await checked;
});

test('C03 conexão: envelope de outro gabinete e erro externo produzem respostas sanitizadas', async () => {
  const f = await configuredFixture();
  const other = await configuredFixture();
  await f.personal.update({ encrypted: (await other.personal.get()).get('encrypted') });
  let calls = 0;
  const unavailable = await f.call(async () => { calls++; return true; });
  assert.equal(unavailable.status, 'credential_unavailable');
  assert.equal(calls, 0);
  const error = await other.call(async () => { throw new Error(other.token); });
  assert.equal(error.status, 'provider_error');
  assert.equal(JSON.stringify(error).includes(other.token), false);
  assert.equal(item(await other.get(), 'siop_graphql').lastAttempt.status, 'error');
});

test('C03 conexão: ausência de acesso dispensa o provedor e revogação invalida resposta em curso', async () => {
  const f = await configuredFixture();
  await f.personal.update({ encrypted: envelope(f.tenantId, {}, f.uid) });
  let calls = 0;
  assert.equal((await f.call(async () => { calls++; return true; })).status, 'not_configured');
  assert.equal(calls, 0);
  const other = await configuredFixture();
  const result = other.call(async () => {
    await other.actor.update({ active: false });
    return true;
  });
  await assert.rejects(result, deny('permission-denied', 'ACTION_FORBIDDEN'));
});

function save(f, revision, credential, overrides = {}, getKey = () => key.toString('base64')) {
  return handleMandatoIntegrations(db, f.uid, {
    version: 1, action: 'saveCredentials', source: 'siop_graphql', year,
    revision, activateEnriched: credential.method !== 'clear', credential, ...overrides,
  }, { enabled: true, key: getKey });
}

async function opened(f) {
  return openProtectedConfiguration((await f.personal.get()).get('encrypted'),
    key.toString('base64'), `amendments:${f.tenantId}:siop-user:${f.uid}`);
}

test('C03 gravação: cadastra só para a conta logada e retira a credencial compartilhada', async () => {
  const f = await fixture();
  const token = randomBytes(30).toString('base64url');
  const otherFields = { portalKey: randomBytes(30).toString('base64url'), year: 2024,
    authorCode: '0001', name: 'Configuração de teste', sectorAccess: { estruturasuas: { authMode: 'bearer' } } };
  await f.monitor.update({ sourceMode: 'public', version: 'public-revision',
    encrypted: envelope(f.tenantId, { ...otherFields, siopCpf: '00000000000', siopPassword: randomBytes(12).toString('hex') }) });
  const { graphqlRevision } = await f.get();
  assert.equal(graphqlRevision, null);
  let keyReads = 0;
  const unchanged = async () => { keyReads++; return key.toString('base64'); };
  await assert.rejects(save(f, graphqlRevision, { method: 'token', token }, { activateEnriched: false }, unchanged),
    deny('failed-precondition', 'SOURCE_MODE_REQUIRED'));
  assert.equal(keyReads, 0);
  const before = (await f.source.get()).updateTime;
  const result = await save(f, graphqlRevision, { method: 'token', token });
  assert.deepEqual(Object.keys(result).sort(), ['credential', 'revision', 'source', 'version']);
  assert.equal(result.credential, 'configured');
  assert.notEqual(result.revision, graphqlRevision);
  const personal = await opened(f);
  assert.equal(personal.siopToken, token);
  const shared = openProtectedConfiguration((await f.monitor.get()).get('encrypted'),
    key.toString('base64'), `amendments:${f.tenantId}`);
  const { siopCpf, siopPassword, siopToken, ...remaining } = shared;
  assert.deepEqual({ siopCpf, siopPassword, siopToken }, { siopCpf: undefined, siopPassword: undefined, siopToken: undefined });
  for (const field of Object.keys(otherFields)) assert.deepEqual(remaining[field], otherFields[field]);
  const raw = (await f.monitor.get()).data();
  assert.equal(raw.sourceMode, 'enriched');
  assert.equal(raw.siopCredentialScope, 'user');
  assert.equal(raw.publicMonitoring, true);
  assert.equal(JSON.stringify(raw).includes(token), false);
  const audit = (await f.guard.collection('audit').doc(result.revision).get()).data();
  assert.equal(audit.actorHash, createHash('sha256').update(f.uid).digest('hex'));
  assert.equal(audit.previousRevision, graphqlRevision);
  assert.equal(audit.credentialState, 'configured');
  assert.equal(JSON.stringify(audit).includes(token), false);
  assert.equal((await f.get()).graphqlRevision, result.revision);
  assert.ok((await f.source.get()).updateTime.isEqual(before));
});

test('C03: duas contas do mesmo gabinete têm credenciais e revisões independentes', async () => {
  const f = await fixture();
  await f.monitor.update({ sourceMode: 'public', encrypted: envelope(f.tenantId, {}) });
  const secondUid = `${f.uid}-second`;
  await db.doc(`users/${secondUid}`).set({ active: true, revision: 0, policyVersion: 1,
    tenantId: f.tenantId, profileIds: ['gestor_gabinete'] });
  const firstToken = randomBytes(30).toString('base64url');
  const secondToken = randomBytes(30).toString('base64url');
  const first = await save(f, null, { method: 'token', token: firstToken });
  const secondHealth = await handleMandatoIntegrationHealth(db, secondUid, f.input, true);
  assert.equal(secondHealth.graphqlRevision, null);
  assert.equal(item(secondHealth, 'siop_graphql').credential, 'not_configured');
  const second = await handleMandatoIntegrations(db, secondUid, {
    version: 1, action: 'saveCredentials', source: 'siop_graphql', year,
    revision: null, activateEnriched: true, credential: { method: 'token', token: secondToken },
  }, { enabled: true, key: () => key.toString('base64') });
  assert.notEqual(first.revision, second.revision);
  assert.equal((await f.get()).graphqlRevision, first.revision);
  const firstTest = await handleMandatoIntegrationTest(db, f.uid, {
    version: 1, action: 'testConnection', source: 'siop_graphql', year, revision: first.revision,
  }, { enabled: true, key: () => key.toString('base64'), probe: async config => config.siopToken === firstToken });
  const secondTest = await handleMandatoIntegrationTest(db, secondUid, {
    version: 1, action: 'testConnection', source: 'siop_graphql', year, revision: second.revision,
  }, { enabled: true, key: () => key.toString('base64'), probe: async config => config.siopToken === secondToken });
  assert.equal(firstTest.status, 'ok');
  assert.equal(secondTest.status, 'ok');
  await save(f, first.revision, { method: 'clear' });
  assert.equal((await handleMandatoIntegrationHealth(db, secondUid, f.input, true)).graphqlRevision, second.revision);
});

test('C03 gravação: login substitui token e remoção limpa o acesso sem alterar o modo atual', async () => {
  const f = await configuredFixture();
  const password = randomBytes(14).toString('hex');
  await assert.rejects(save(f, f.revision, { method: 'login', cpf: '000.000.000-00', password: '  ' }),
    deny('invalid-argument', 'INVALID_REQUEST'));
  const result = await save(f, f.revision, { method: 'login', cpf: '000.000.000-00', password });
  const login = await opened(f);
  assert.equal(login.siopCpf, '00000000000');
  assert.equal(login.siopPassword === password, true);
  assert.equal(login.siopToken, '');
  const cleared = await save(f, result.revision, { method: 'clear' });
  assert.equal(cleared.credential, 'not_configured');
  assert.equal((await f.monitor.get()).get('sourceMode'), 'enriched');
  const config = await opened(f);
  assert.equal(config.siopCpf, '');
  assert.equal(config.siopPassword, '');
  assert.equal(config.siopToken, '');
  assert.equal(item(await f.get(), 'siop_graphql').lastGoodSnapshot.sourcePublishedAt, '2025-07-01');
});

test('Portal API: chave do gabinete é protegida, tem revisão própria e não altera o SIOP nem o retrato', async () => {
  const f = await fixture(), other = await fixture();
  const token = randomBytes(30).toString('base64url');
  await f.monitor.update({ sourceMode: 'public', version: 'before-portal',
    encrypted: envelope(f.tenantId, { name: 'Autoria sintética', year, authorCode: f.scope.authorCode, siopToken: 'legacy-test' }) });
  const beforeSource = (await f.source.get()).updateTime;
  const request = (revision, credential) => ({ version: 1, action: 'savePortalKey', source: 'transparencia_api', year, revision, credential });
  const options = { enabled: true, key: () => key.toString('base64') };
  const saved = await handleMandatoPortalSave(db, f.uid, request(null, { method: 'token', token }), options);
  assert.equal(saved.credential, 'configured');
  assert.equal(JSON.stringify(saved).includes(token), false);
  assert.equal((await f.monitor.get()).get('sourceMode'), 'public');
  assert.ok((await f.source.get()).updateTime.isEqual(beforeSource));
  const raw = (await f.monitor.get()).data();
  assert.equal(JSON.stringify(raw).includes(token), false);
  const opened = openProtectedConfiguration(raw.encrypted, key.toString('base64'), `amendments:${f.tenantId}`);
  assert.equal(opened.portalKey, token);
  assert.equal(opened.siopToken, 'legacy-test');
  assert.deepEqual((await f.get()).portalApi, { credential: 'configured', revision: saved.revision });
  assert.equal((await other.get()).portalApi.credential, 'unknown');
  await assert.rejects(handleMandatoPortalSave(db, f.uid, request(null, { method: 'clear' }), options), deny('aborted', 'REVISION_CONFLICT'));
  await assert.rejects(handleMandatoPortalSave(db, other.uid, request(saved.revision, { method: 'clear' }), options), deny('aborted', 'REVISION_CONFLICT'));
  const tested = await handleMandatoPortalTest(db, f.uid, { version: 1, action: 'testPortalConnection', source: 'transparencia_api', year, revision: saved.revision },
    { ...options, portalProbe: async (value, requestedYear, author) => value === token && requestedYear === year && author === 'AUTORIA SINTETICA' });
  assert.equal(tested.status, 'ok');
  assert.equal(JSON.stringify(tested).includes(token), false);
  const cleared = await handleMandatoPortalSave(db, f.uid, request(saved.revision, { method: 'clear' }), options);
  assert.equal(cleared.credential, 'not_configured');
  assert.equal((await f.monitor.get()).get('sourceMode'), 'public');
  assert.equal((await f.get()).portalApi.credential, 'not_configured');
  assert.equal(openProtectedConfiguration((await f.monitor.get()).get('encrypted'), key.toString('base64'), `amendments:${f.tenantId}`).portalKey, '');
});

test('Portal API: gravação exige gestão do gabinete e valida a entrada sem ecoar o segredo', async () => {
  const f = await fixture(), token = randomBytes(30).toString('base64url');
  const input = { version: 1, action: 'savePortalKey', source: 'transparencia_api', year, revision: null,
    credential: { method: 'token', token } };
  await f.actor.update({ profileIds: ['recepcao'] });
  await assert.rejects(handleMandatoPortalSave(db, f.uid, input, { enabled: true, key: () => key.toString('base64') }), deny('permission-denied', 'ACTION_FORBIDDEN'));
  await f.actor.update({ profileIds: ['gestor_gabinete'] });
  await assert.rejects(handleMandatoPortalSave(db, f.uid, { ...input, tenantId: 'outro' }, { enabled: true }), deny('invalid-argument', 'INVALID_REQUEST'));
  await assert.rejects(handleMandatoPortalSave(db, f.uid, { ...input, credential: { method: 'token', token: 'short' } }, { enabled: true }), deny('invalid-argument', 'INVALID_REQUEST'));
});

test('Portal API: HTTP 401 da chave salva aparece como credencial recusada', async () => {
  const f = await fixture(), token = randomBytes(30).toString('base64url');
  await f.monitor.update({ sourceMode: 'public', encrypted: envelope(f.tenantId, { portalKey: token }) });
  const options = { enabled: true, key: () => key.toString('base64') };
  const saved = await handleMandatoPortalSave(db, f.uid, {
    version: 1, action: 'savePortalKey', source: 'transparencia_api', year, revision: null,
    credential: { method: 'token', token },
  }, options);
  const result = await handleMandatoPortalTest(db, f.uid, {
    version: 1, action: 'testPortalConnection', source: 'transparencia_api', year, revision: saved.revision,
  }, { ...options, portalProbe: async () => { throw Object.assign(Error('Credencial recusada'), { httpStatus: 401 }); } });
  assert.equal(result.status, 'provider_rejected');
  assert.equal(JSON.stringify(result).includes(token), false);
});

test('C03 gravação: revisão obsoleta, concorrência, falta de permissão e coleta em curso impedem nova escrita', async () => {
  const f = await configuredFixture();
  const change = { method: 'token', token: randomBytes(30).toString('base64url') };
  await f.monitor.update({ lockUntil: Timestamp.fromMillis(Date.now() + 60_000) });
  await assert.rejects(save(f, f.revision, change), deny('aborted', 'COLLECTION_IN_PROGRESS'));
  await f.monitor.update({ lockUntil: Timestamp.fromMillis(0) });
  await f.actor.update({ active: false });
  await assert.rejects(save(f, f.revision, change), deny('permission-denied', 'ACTION_FORBIDDEN'));
  await f.actor.update({ active: true });
  const results = await Promise.allSettled([save(f, f.revision, change), save(f, f.revision, change)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.ok(deny('aborted', 'REVISION_CONFLICT')(results.find(r => r.status === 'rejected').reason));
  await assert.rejects(save(f, f.revision, change), deny('aborted', 'REVISION_CONFLICT'));
  assert.equal((await f.guard.collection('audit').get()).size, 1);
});

test('C03 gravação: ausência de envelope permite configuração inicial e erro de chave conserva a configuração', async () => {
  const f = await fixture();
  const token = randomBytes(30).toString('base64url');
  await f.monitor.set({ identityFingerprint: (await f.monitor.get()).get('identityFingerprint'), activeScopes: [f.scope], sourceMode: 'public' });
  const done = await save(f, null, { method: 'token', token }, { activateEnriched: true });
  assert.equal((await opened(f)).siopToken, token);
  const original = (await f.monitor.get()).get('encrypted');
  await assert.rejects(save(f, done.revision, { method: 'clear' }, {}, () => randomBytes(32).toString('base64')),
    deny('failed-precondition', 'credential-decryption-failed'));
  assert.deepEqual((await f.monitor.get()).get('encrypted'), original);
  assert.equal((await f.guard.collection('audit').get()).size, 1);
});

test('Callable C03 registrada: executa os três fluxos quando ativada e falha fechada por padrão', async () => {
  const f = await configuredFixture();
  const { mandatoIntegrations } = require('../lib/index');
  const previousFlag = process.env.MANDATO_INTEGRATIONS_ENABLED;
  const previousKey = process.env.BB_BANK_CONFIG_KEY;
  const previousFetch = global.fetch;
  const request = { auth: { uid: f.uid }, data: f.input };
  try {
    delete process.env.MANDATO_INTEGRATIONS_ENABLED;
    await assert.rejects(mandatoIntegrations.run(request), deny('failed-precondition', 'POLICY_UNAVAILABLE'));
    process.env.MANDATO_INTEGRATIONS_ENABLED = 'true';
    process.env.BB_BANK_CONFIG_KEY = key.toString('base64');
    const healthRequest = { ...request, data: { version: 1, action: 'getHealth', year } };
    const initial = await mandatoIntegrations.run(healthRequest);
    assert.equal(initial.graphqlRevision, f.revision);
    await assert.rejects(mandatoIntegrations.run({ data: healthRequest.data }), deny('unauthenticated', 'AUTH_REQUIRED'));
    const token = randomBytes(30).toString('base64url');
    const stored = await mandatoIntegrations.run({
      ...request, data: { ...f.input, action: 'saveCredentials', activateEnriched: true, credential: { method: 'token', token } },
    });
    assert.equal(stored.credential, 'configured');
    let calls = 0;
    global.fetch = async (url, init) => {
      assert.equal(url, 'https://www.siop.planejamento.gov.br/modulo/impositivo/itens/api');
      assert.equal(init.headers.Authorization === `Bearer ${token}`, true);
      calls++;
      return new Response(JSON.stringify({ data: { itens: [] } }));
    };
    const tested = await mandatoIntegrations.run({ ...request, data: { ...f.input, revision: stored.revision } });
    assert.equal(tested.status, 'ok');
    assert.equal(calls, 1);
  } finally {
    global.fetch = previousFetch;
    if (previousFlag === undefined) delete process.env.MANDATO_INTEGRATIONS_ENABLED;
    else process.env.MANDATO_INTEGRATIONS_ENABLED = previousFlag;
    if (previousKey === undefined) delete process.env.BB_BANK_CONFIG_KEY;
    else process.env.BB_BANK_CONFIG_KEY = previousKey;
  }
});

test('C03 Firestore: cliente do gestor não acessa documentos internos de configuração e coleta', async () => {
  const f = await fixture();
  const sdk = require('../../node_modules/firebase/app');
  const firestore = require('../../node_modules/firebase/firestore');
  const app = sdk.initializeApp({ projectId }, f.tenantId);
  const client = firestore.getFirestore(app);
  firestore.connectFirestoreEmulator(client, '127.0.0.1', Number(process.env.FIRESTORE_EMULATOR_HOST.split(':')[1]),
    { mockUserToken: { sub: f.uid } });
  try {
    for (const path of [f.monitor.path, f.source.path, f.personal.path]) {
      const ref = firestore.doc(client, path);
      await assert.rejects(firestore.getDoc(ref), { code: 'permission-denied' });
      await assert.rejects(firestore.setDoc(ref, { sourceMode: 'public' }), { code: 'permission-denied' });
    }
  } finally {
    await sdk.deleteApp(app);
  }
});
