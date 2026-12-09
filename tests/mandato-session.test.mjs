import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../lib/mandato-session.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { createMandatoSession, validateMandatoAccess, usesMandatoV2Workspace } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
const context = (uid = 'fixture-user') => ({ version: 1, uid, linkedTenantId: 'fixture-office', platformAdmin: false, legacy: { role: 'admin', accessScope: 'full' }, capabilities: ['workspace.enter'], workspace: { tenantId: 'fixture-office', systemMode: 'mandate', authorizationMode: 'legacy' } });
function harness() {
  let observe, observationError;
  let authRequest = deferred();
  let stopped = false;
  let authCalls = 0;
  const requests = [];
  const session = createMandatoSession({
    observe(fn, error) { observe = fn; observationError = error; return () => { stopped = true; }; },
    authenticate() { ++authCalls; return authRequest.promise; },
    resolve() { const request = deferred(); requests.push(request); return request.promise; },
    async signOut() { observe(null); },
  });
  session.start();
  return { session, requests, authRequest, change: user => observe(user), failObservation: () => observationError(), stopped: () => stopped, authCalls: () => authCalls };
}

test('restores and resolves before granting entry; refresh clears old context', async () => {
  const h = harness();
  assert.equal(h.session.getSnapshot().phase, 'restoring-session');
  h.change({ uid: 'fixture-user' });
  assert.equal(h.session.getSnapshot().phase, 'resolving-access');
  assert.equal(h.session.getSnapshot().access, null);
  h.requests[0].resolve(context()); await tick();
  assert.equal(h.session.getSnapshot().phase, 'ready-workspace');
  h.session.retry();
  assert.equal(h.session.getSnapshot().access, null);
  h.requests[1].reject({ code: 'functions/permission-denied', details: { reason: 'PROFILE_UNAVAILABLE' } }); await tick();
  assert.equal(h.session.getSnapshot().phase, 'blocked');
});

for (const [reason, code] of Object.entries({ AUTH_REQUIRED: 'unauthenticated', INVALID_REQUEST: 'invalid-argument', PROFILE_UNAVAILABLE: 'permission-denied', PROFILE_UNSUPPORTED: 'permission-denied', TENANT_UNBOUND: 'failed-precondition', TENANT_FORBIDDEN: 'permission-denied', TENANT_UNAVAILABLE: 'failed-precondition' })) {
  test(`blocks C01 ${reason} without exposing raw response`, async () => {
    const h = harness(); h.change({ uid: 'fixture-user' });
    h.requests[0].reject({ code: `functions/${code}`, details: { reason }, message: 'PRIVATE SERVER DETAIL' }); await tick();
    assert.equal(h.session.getSnapshot().phase, 'blocked');
    assert.equal(h.session.getSnapshot().access, null);
    assert.ok(!h.session.getSnapshot().message.includes('PRIVATE'));
    assert.ok(h.session.getSnapshot().message);
  });
}

test('unknown failure is unavailable; retry resolves again without cached permission', async () => {
  const h = harness(); h.change({ uid: 'fixture-user' });
  h.requests[0].reject({ code: 'functions/not-found' }); await tick();
  assert.equal(h.session.getSnapshot().phase, 'unavailable');
  h.session.retry(); assert.equal(h.requests.length, 2);
  h.requests[1].resolve(context()); await tick();
  assert.equal(h.session.getSnapshot().phase, 'ready-workspace');
});

test('old success cannot open a new UID, a signed out session, or a later session with the same UID', async () => {
  for (const next of [null, { uid: 'another-user' }, { uid: 'fixture-user' }]) {
    const h = harness(); h.change({ uid: 'fixture-user' });
    await h.session.signOut();
    if (next) h.change(next);
    h.requests[0].resolve(context()); await tick();
    assert.equal(h.session.getSnapshot().access, null);
    assert.equal(h.session.getSnapshot().phase, next ? 'resolving-access' : 'signed-out');
  }
});

test('old error cannot overwrite an authorized newer identity; stopping cancels pending results', async () => {
  const h = harness(); h.change({ uid: 'fixture-user' }); h.change({ uid: 'another-user' });
  h.requests[1].resolve(context('another-user')); await tick();
  h.requests[0].reject(new Error('late error')); await tick();
  assert.equal(h.session.getSnapshot().access.uid, 'another-user');
  h.session.retry(); h.session.stop(); h.requests[2].resolve(context('another-user')); await tick();
  assert.ok(h.stopped()); assert.equal(h.session.getSnapshot().access, null);
});

test('credential submission is serialized and errors remain generic', async () => {
  const h = harness(); h.change(null);
  const first = h.session.signIn(' fixture@example.test ', 'controlled-input');
  await h.session.signIn('fixture@example.test', 'controlled-input');
  assert.equal(h.authCalls(), 1);
  h.authRequest.reject({ code: 'auth/user-not-found' }); await first;
  assert.equal(h.session.getSnapshot().phase, 'signed-out');
  assert.ok(!h.session.getSnapshot().message.includes('not-found'));
});

test('transport rejects unknown versions, identity mismatch and inconsistent entry capabilities', () => {
  const invalid = [null, {}, { ...context(), version: 2 }, { ...context(), uid: 'other' },
    { ...context(), capabilities: ['records.export'] }, { ...context(), capabilities: ['workspace.enter', 'workspace.enter'] },
    { ...context(), workspace: null }, { ...context(), workspace: undefined }, { ...context(), linkedTenantId: 'other-office' },
    { ...context(), platformAdmin: true }, { ...context(), legacy: { role: 'reception', accessScope: 'full' } },
    { ...context(), capabilities: ['platform.enter'], workspace: null }, { ...context(), workspace: { tenantId: 'office', systemMode: 'other' } }];
  for (const value of invalid) assert.equal(validateMandatoAccess(value, 'fixture-user'), null);
  assert.ok(validateMandatoAccess(context(), 'fixture-user'));
  const platform = { ...context(), platformAdmin: true, linkedTenantId: null, workspace: null, capabilities: ['platform.enter'] };
  assert.ok(validateMandatoAccess(platform, 'fixture-user'));
  assert.equal(validateMandatoAccess({ ...platform, legacy: { role: 'leader', accessScope: 'full' } }, 'fixture-user'), null);
});

test('explicit superadmin opens platform; leader and territorial users retain only entry', async () => {
  for (const access of [
    { ...context(), platformAdmin: true, linkedTenantId: null, workspace: null, capabilities: ['platform.enter'] },
    { ...context(), legacy: { role: 'leader', accessScope: 'full' } },
    { ...context(), legacy: { role: 'admin', accessScope: 'territory_agenda' } },
  ]) {
    const h = harness(); h.change({ uid: 'fixture-user' }); h.requests[0].resolve(access); await tick();
    assert.equal(h.session.getSnapshot().phase, access.platformAdmin ? 'ready-platform' : 'ready-workspace');
    assert.deepEqual(h.session.getSnapshot().access.capabilities, access.capabilities);
  }
});

test('Mandato opens the v2 shell only when the server confirms its authorization mode', () => {
  const legacy = context();
  const v2 = { ...legacy, workspace: { ...legacy.workspace, authorizationMode: 'c02-v2' } };
  assert.equal(usesMandatoV2Workspace(validateMandatoAccess(legacy, legacy.uid)), false);
  assert.equal(usesMandatoV2Workspace(validateMandatoAccess(v2, v2.uid)), true);
  for (const authorizationMode of [undefined, 'other']) {
    assert.equal(validateMandatoAccess({ ...v2, workspace: { ...v2.workspace, authorizationMode } }, v2.uid), null);
  }

  const platform = { ...legacy, platformAdmin: true, linkedTenantId: null, capabilities: ['platform.enter', 'workspace.enter'], workspace: { tenantId: 'fixture-office', systemMode: 'mandate' } };
  assert.equal(usesMandatoV2Workspace(validateMandatoAccess(platform, platform.uid)), false);
  const campaign = { ...legacy, workspace: { tenantId: 'fixture-office', systemMode: 'campaign' } };
  assert.equal(usesMandatoV2Workspace(validateMandatoAccess(campaign, campaign.uid)), false);
});

test('auth observation error clears context and never grants access', async () => {
  const h = harness(); h.change({ uid: 'fixture-user' }); h.failObservation();
  h.requests[0].resolve(context()); await tick();
  assert.equal(h.session.getSnapshot().phase, 'unavailable'); assert.equal(h.session.getSnapshot().access, null);
});
