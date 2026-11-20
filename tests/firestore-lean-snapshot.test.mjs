import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';
import { allowedPath, applySnapshot, assertDestination, authImportUser, createFieldSanitizer, leanSource, sameFields, validateRow } from '../scripts/firestore-lean-snapshot.mjs';

const text = value => ({ stringValue: value });
const map = fields => ({ mapValue: { fields } });
const sanitizer = () => createFieldSanitizer({ tenantId: 'selected', salt: Buffer.from('test-only'), knownPaths: new Set(['users/member', 'tenants/selected']) });

test('writes are restricted to registered remote homologacao, never prod/demo/emulator', () => {
  assert.doesNotThrow(() => assertDestination('campanha-ulissis-lima-hml'));
  for (const project of ['campanha-ulissis-lima', 'another', 'demo-test']) assert.throws(() => assertDestination(project));
  const previous = process.env.FIRESTORE_EMULATOR_HOST;
  try { process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'; assert.throws(() => assertDestination('campanha-ulissis-lima-hml')); }
  finally { if (previous === undefined) delete process.env.FIRESTORE_EMULATOR_HOST; else process.env.FIRESTORE_EMULATOR_HOST = previous; }
});

test('lean allowlist excludes bank state, integrations, queues, attachments and raw evidence', () => {
  for (const path of ['bbBankConfigurations/a', 'whatsappAssistantJobs/a', 'instagramConnections/a', 'amendmentMonitors/selected/rawPayloads/a', 'legislativeResearchClients/selected/searches/a/attachment/b']) assert.equal(allowedPath(path, 'selected'), false);
  assert.equal(allowedPath('amendmentMonitors/selected/scopes/s/amendments/a', 'selected'), true);
});

test('root and nested ownership reject another tenant before any commit', () => {
  assert.throws(() => validateRow({ path: 'people/member', fields: { tenantId: text('other') } }, 'selected'));
  assert.throws(() => validateRow({ path: 'users/member', fields: {} }, 'selected'));
  assert.throws(() => validateRow({ path: 'amendmentMonitors/other/sources/a', fields: {} }, 'selected'));
  assert.throws(() => validateRow({ path: 'amendmentMonitors/selected/sources/a', fields: { tenantId: text('other') } }, 'selected'));
  assert.doesNotThrow(() => validateRow({ path: 'amendmentMonitors/selected/sources/a', fields: {} }, 'selected'));
});

test('secret containers are dropped before traversal, including arrays and non-string values', () => {
  const result = sanitizer()({ tenantId: text('selected'), encrypted: map({ iv: text('sensitive'), data: { bytesValue: 'c2VjcmV0' } }), portalKey: text('secret'), config: map({ password: map({ nested: text('secret') }), count: { integerValue: '3' } }), refreshTokens: { arrayValue: { values: [text('secret')] } } }, 'people/a');
  assert.deepEqual(result, { tenantId: text('selected'), config: map({ count: { integerValue: '3' } }) });
});

test('PII is removed, free text is pseudonymized, and login addresses are not saved locally', () => {
  const result = sanitizer()({ cpf: { integerValue: '12345678900' }, phone: text('fixture'), documentNumber: text('fixture'), name: text('Private fixture'), email: text('private@example.invalid'), notes: text('private@example.invalid'), biography: text('confidential fixture') }, 'users/member');
  assert.equal(result.cpf, undefined); assert.equal(result.phone, undefined); assert.equal(result.documentNumber, undefined);
  assert.match(result.name.stringValue, /^Sanitizado /); assert.match(result.email.stringValue, /^homolog\+.*@example.invalid$/);
  assert.ok(!JSON.stringify(result).includes('private@example.invalid')); assert.ok(!JSON.stringify(result).includes('confidential fixture'));
});

test('preserves tenant relationship/types but removes production links, blobs and foreign references', () => {
  const fields = { tenantId: text('selected'), rootLeaderId: text('leader-opaque'), amount: { doubleValue: 12.5 }, active: { booleanValue: true }, createdAt: { timestampValue: '2026-01-01T00:00:00Z' }, profile: { referenceValue: 'projects/campanha-ulissis-lima/databases/(default)/documents/users/member' }, foreign: { referenceValue: 'projects/campanha-ulissis-lima/databases/(default)/documents/users/foreign' }, attachmentUrl: text('https://campanha-ulissis-lima.web.app/private'), bytes: { bytesValue: 'YWJj' }, id: text('private@example.invalid') };
  const result = sanitizer()(fields, 'people/a');
  assert.deepEqual(result.createdAt, fields.createdAt); assert.deepEqual(result.amount, fields.amount); assert.deepEqual(result.active, fields.active); assert.deepEqual(result.rootLeaderId, fields.rootLeaderId);
  assert.match(result.profile.referenceValue, /projects\/campanha-ulissis-lima-hml\//); assert.equal(result.foreign, undefined); assert.equal(result.attachmentUrl, undefined); assert.equal(result.bytes, undefined); assert.ok(!result.id.stringValue.includes('@'));
});

test('official parliamentary scope survives; tenant contacts and platform-wide grants do not', () => {
  const identity = { name: text('Public official fixture'), id: text('123'), uf: text('RO'), phone: text('private'), token: text('private') };
  const result = sanitizer()({ parliamentarian: map(identity), phone: text('private') }, 'tenants/selected');
  assert.deepEqual(result.parliamentarian, map({ name: identity.name, id: identity.id, uf: identity.uf })); assert.equal(result.phone, undefined);
  assert.equal(sanitizer()({ tenantId: text('selected'), platformRole: text('platform_admin') }, 'users/member').platformRole, undefined);
  assert.equal(sanitizer()({ tenantId: text('selected'), enabled: { booleanValue: true }, encrypted: text('secret') }, 'amendmentMonitors/selected').enabled.booleanValue, false);
});

test('sources are restricted to the operational year; all open/closing programs remain', () => {
  assert.equal(leanSource({ name: 'sources/other', fields: { year: { integerValue: '2025' } } }, 2026), null);
  const retained = leanSource({ name: 'sources/current', fields: { year: { integerValue: '2026' } } }, 2026); assert.ok(retained);
  const result = leanSource({ name: 'sources/programas-transferegov', fields: { rows: { arrayValue: { values: ['open', 'closing', 'closed', 'future'].map(status => map({ status: text(status) })) } } } }, 2026);
  assert.deepEqual(result.fields.rows.arrayValue.values.map(row => row.mapValue.fields.status.stringValue), ['open', 'closing']);
});

test('Auth payload keeps only UID/login email/state; no passwords, hashes, OAuth or claims', () => {
  const user = { localId: 'member', email: 'fixture@example.invalid', emailVerified: true, disabled: false, passwordHash: 'secret', salt: 'secret', password: 'secret', customAttributes: 'secret', providerUserInfo: [{ rawId: 'secret' }], phoneNumber: 'private', mfaInfo: [{ secret: 'private' }] };
  assert.deepEqual(authImportUser(user), { localId: 'member', email: 'fixture@example.invalid', emailVerified: true, disabled: false });
  assert.throws(() => authImportUser({ ...user, tenantId: 'identity-platform-tenant' }));
  assert.throws(() => authImportUser({ localId: 'member' }));
});

async function fixture(t, { conflict = false, authReady = false, ambiguousCommit = false, unsafeRules = false } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'remote-lean-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = firebaseEnvironments.producao.projectId;
  const destination = firebaseEnvironments.homologacao.projectId;
  const hash = text => createHash('sha256').update(text).digest('hex');
  const rows = [{ path: 'tenants/selected', fields: { status: text('active') } }, { path: 'users/member', fields: { tenantId: text('selected'), role: text('admin') } }];
  const data = rows.map(JSON.stringify).join('\n') + '\n';
  const manifest = { version: 1, source, destination, tenantId: 'selected', documents: 2, authUidHashes: [hash('member')], sha256: hash(data), policy: { sanitized: true } };
  await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest)); await writeFile(join(directory, 'firestore.ndjson'), data);
  const state = new Map(); const accounts = new Map(); const calls = [];
  if (conflict) state.set('tenants/selected', { fields: { status: text('paused') } });
  const user = { localId: 'member', email: 'fixture@example.invalid', disabled: false, emailVerified: true };
  const request = async (url, body) => {
    calls.push({ url, body });
    if (url.startsWith('https://firebase.googleapis.com/')) return Object.values(firebaseEnvironments).find(p => url.endsWith(p.projectId)) ? { ...Object.values(firebaseEnvironments).find(p => url.endsWith(p.projectId)), state: 'ACTIVE' } : {};
    if (url.startsWith('https://cloudfunctions.googleapis.com/')) return {};
    if (url.startsWith('https://firebaserules.googleapis.com/')) return unsafeRules ? url.includes('/releases/') ? { rulesetName: 'projects/fixture/rulesets/unsafe' } : { source: { files: [{ content: 'allow read, write: if true;' }] } } : null;
    if (url.includes('accounts:lookup')) return { users: url.includes(`/projects/${source}/`) ? [user] : [...accounts.values()] };
    if (url.includes('/admin/v2/')) { if (!authReady) throw new Error('identitytoolkit.googleapis.com: HTTP 404 NOT_FOUND'); return {}; }
    if (url.includes('accounts:batchCreate')) { body.users.forEach(u => accounts.set(u.localId, u)); return {}; }
    if (url.endsWith('documents:commit')) {
      for (const write of body.writes) state.set(write.update.name.split('/documents/')[1], { fields: write.update.fields });
      if (ambiguousCommit) throw new Error('TimeoutError');
      return {};
    }
    if (url.startsWith(`https://firestore.googleapis.com/v1/projects/${destination}/`)) return state.get(decodeURIComponent(url.split('/documents/')[1])) ?? null;
    throw new Error('Unexpected test request');
  };
  return { directory, calls, request, state, accounts };
}

test('a conflicting destination aborts before writing either service', async t => {
  const f = await fixture(t, { conflict: true, authReady: true });
  await assert.rejects(applySnapshot(f.request, f.directory), /conflicting data/);
  assert.equal(f.calls.filter(c => /documents:commit|accounts:batchCreate/.test(c.url)).length, 0);
  assert.equal(f.state.get('tenants/selected').fields.status.stringValue, 'paused');
});

test('unknown or permissive destination rules block Auth and Firestore writes', async t => {
  const f = await fixture(t, { authReady: true, unsafeRules: true });
  await assert.rejects(applySnapshot(f.request, f.directory), /tenant isolation policy/);
  assert.equal(f.calls.filter(c => /documents:commit|accounts:batchCreate/.test(c.url)).length, 0);
});

test('missing Auth is recorded as partial while the authorized Firestore copy is verified', async t => {
  const f = await fixture(t); await applySnapshot(f.request, f.directory);
  const result = JSON.parse(await readFile(join(f.directory, 'result.json')));
  assert.equal(result.documentsCreated, 2); assert.equal(result.verifiedDocuments, 2); assert.equal(result.authPending, 1); assert.equal(result.complete, false);
  const commits = f.calls.filter(c => c.url.endsWith('documents:commit'));
  assert.equal(commits.length, 1); assert.ok(commits[0].url.includes('/projects/campanha-ulissis-lima-hml/'));
  assert.ok(commits[0].body.writes.every(w => w.currentDocument.exists === false));
  assert.equal(f.calls.some(c => /billing|initializeAuth|secrets/.test(c.url)), false);
});

test('ready Auth imports only requested identities; resuming never rewrites existing documents/accounts', async t => {
  const f = await fixture(t, { authReady: true }); await applySnapshot(f.request, f.directory);
  const authCalls = f.calls.filter(c => c.url.endsWith('accounts:batchCreate'));
  assert.equal(authCalls.length, 1); assert.equal(authCalls[0].body.allowOverwrite, false);
  assert.deepEqual(Object.keys(authCalls[0].body.users[0]).sort(), ['disabled', 'email', 'emailVerified', 'localId']);
  f.calls.length = 0; await applySnapshot(f.request, f.directory);
  assert.equal(f.calls.filter(c => /documents:commit|accounts:batchCreate/.test(c.url)).length, 0);
  const result = JSON.parse(await readFile(join(f.directory, 'result.json')));
  assert.equal(result.complete, true); assert.equal(result.identicalDocuments, 2); assert.equal(result.authExisting, 1);
});

test('an ambiguous commit is not retried; a later explicit resume verifies already-created documents', async t => {
  const f = await fixture(t, { ambiguousCommit: true }); await assert.rejects(applySnapshot(f.request, f.directory), /TimeoutError/);
  assert.equal(f.calls.filter(c => c.url.endsWith('documents:commit')).length, 1);
  f.calls.length = 0; await applySnapshot(f.request, f.directory);
  assert.equal(f.calls.filter(c => c.url.endsWith('documents:commit')).length, 0);
  assert.equal(JSON.parse(await readFile(join(f.directory, 'result.json'))).verifiedDocuments, 2);
});

test('modified staging content is rejected before making any remote request', async t => {
  const f = await fixture(t); await writeFile(join(f.directory, 'firestore.ndjson'), '{}\n');
  await assert.rejects(applySnapshot(f.request, f.directory), /validation failed/); assert.equal(f.calls.length, 0);
});

test('read-back compares empty Firestore containers semantically without weakening typed values', () => {
  assert.equal(sameFields({ nested: map({ list: { arrayValue: { values: [] } } }), empty: map({}) }, { empty: { mapValue: {} }, nested: map({ list: { arrayValue: {} } }) }), true);
  assert.equal(sameFields({ n: { integerValue: '1' } }, { n: { doubleValue: 1 } }), false);
  assert.equal(sameFields({ role: text('admin') }, { role: text('leader') }), false);
});
