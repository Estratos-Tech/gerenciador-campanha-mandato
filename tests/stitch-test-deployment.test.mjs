import { build } from 'esbuild';
import assert from 'node:assert/strict';
import test from 'node:test';

const result = await build({ entryPoints: ['app/stitch-test/deployment-source.ts'], bundle: true, platform: 'node', format: 'esm', write: false });
const { createTestDeploymentSource } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const op = () => crypto.randomUUID();
const input = (source, action, operationId) => ({ version: 1, action, token: source.token, ...(operationId ? { operationId } : {}) });
const identity = { uid: 'test-invited', email: 'administrador@example.test', verified: true };

test('C10 TEST inspects and accepts once, retaining an idempotent receipt', async () => {
  const source = createTestDeploymentSource('ready');
  assert.deepEqual(await source.request(input(source, 'inspect')), { version: 1, state: 'available', recipient: identity.email });
  const operationId = op();
  await assert.rejects(source.request(input(source, 'accept', operationId), { ...identity, verified: false }));
  const receipt = await source.request(input(source, 'accept', operationId), identity);
  assert.equal(receipt.tenantStatus, 'active');
  assert.deepEqual(await source.request(input(source, 'accept', operationId), identity), receipt);
  assert.deepEqual(await source.request(input(source, 'inspect')), { version: 1, state: 'unavailable' });
  await assert.rejects(source.request(input(source, 'accept', op()), identity));
});

test('C10 TEST does not activate an incomplete deployment', async () => {
  const source = createTestDeploymentSource('incomplete');
  assert.equal((await source.request(input(source, 'accept', op()), identity)).tenantStatus, 'onboarding');
});

test('C10 TEST keeps unavailable and missing-recipient inspections distinct from errors', async () => {
  for (const [scenario, expected] of [['unavailable', { version: 1, state: 'unavailable' }], ['missing-recipient', { version: 1, state: 'available', recipient: null }]]) {
    const source = createTestDeploymentSource(scenario);
    assert.deepEqual(await source.request(input(source, 'inspect')), expected);
  }
  const source = createTestDeploymentSource('service-error');
  await assert.rejects(source.request(input(source, 'inspect')));
});

test('C02 invitation is considered only after C10 reports unavailable', async () => {
  const { resolveInvitationFunction } = await import('../lib/mandato-invitation-flow.mjs');
  const source = createTestDeploymentSource('legacy');
  const calls = [];
  const endpoint = await resolveInvitationFunction(name => {
    calls.push(name);
    return source.request(input(source, 'inspect'), null, name);
  });
  assert.deepEqual(calls, ['mandatoDeploymentActivation', 'mandatoActivation']);
  assert.equal(endpoint, 'mandatoActivation');
  const receipt = await source.request(input(source, 'accept', op()), identity, endpoint);
  assert.equal(receipt.status, 'completed');
  assert.equal('tenantStatus' in receipt, false);
  const failure = createTestDeploymentSource('service-error');
  let attempts = 0;
  await assert.rejects(resolveInvitationFunction(name => { attempts++; return failure.request(input(failure, 'inspect'), null, name); }));
  assert.equal(attempts, 1);
});

test('C10 resume requires an accepted identity and readiness and can be retried idempotently', async () => {
  const source = createTestDeploymentSource('incomplete');
  const operationId = op();
  const request = { version: 1, action: 'resume', operationId };
  await assert.rejects(source.request(request, identity));
  await source.request(input(source, 'accept', op()), identity);
  await assert.rejects(source.request(request, identity), error => error.details.reason === 'ONBOARDING_INCOMPLETE');
  source.markPrepared();
  const receipt = await source.request(request, identity);
  assert.equal(receipt.tenantStatus, 'active');
  assert.deepEqual(await source.request(request, identity), receipt);
});
