import { build } from 'esbuild';
import assert from 'node:assert/strict';
import test from 'node:test';
const result = await build({ entryPoints: ['app/stitch-test/onboarding-source.ts'], bundle: true, platform: 'node', format: 'esm', write: false });
const { createTestOnboardingSource } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const get = { version: 1, action: 'get' };
const save = (revision, step, data) => ({ version: 1, action: 'save', operationId: crypto.randomUUID(), expectedRevision: revision, step, data });

test('C02 onboarding requires each recorded prerequisite and preserves idempotency', async () => {
  const source = createTestOnboardingSource();
  let state = await source.request(get);
  const early = { version: 1, action: 'complete', operationId: crypto.randomUUID(), expectedRevision: state.revision };
  await assert.rejects(source.request(early), error => error.details.reason === 'ONBOARDING_INCOMPLETE');
  const request = save(state.revision, 'exercise', { baseYear: 2026 });
  const receipt = await source.request(request);
  assert.deepEqual(await source.request(request), receipt);
  await assert.rejects(source.request({ ...request, data: { baseYear: 2027 } }), error => error.details.reason === 'IDEMPOTENCY_CONFLICT');
  await assert.rejects(source.request(save(state.revision, 'integration', { sourceMode: 'public' })), error => error.details.reason === 'REVISION_CONFLICT');
  state = await source.request(get);
  await source.request(save(state.revision, 'integration', { sourceMode: 'public' }));
  state = await source.request(get);
  await assert.rejects(source.request({ ...early, expectedRevision: state.revision }));
  source.markManagerReady();
  state = await source.request(get);
  await source.request({ ...early, expectedRevision: state.revision });
  assert.equal((await source.request(get)).status, 'active');
});
