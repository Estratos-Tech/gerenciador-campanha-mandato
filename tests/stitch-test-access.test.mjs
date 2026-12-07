import { build } from 'esbuild';
import assert from 'node:assert/strict';
import test from 'node:test';

const result = await build({ entryPoints: ['app/stitch-test/access-session.ts'], bundle: true, platform: 'node', format: 'esm', write: false });
const { createTestAccessSession } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const tick = () => new Promise(resolve => setImmediate(resolve));

for (const [scenario, phase] of [['available', 'ready-workspace'], ['credentials', 'signed-out'], ['blocked', 'blocked'], ['unavailable', 'unavailable'], ['incompatible', 'unavailable']]) {
  test(`C01 TEST: ${scenario} leads to ${phase} without a real transport`, async () => {
    const session = createTestAccessSession(scenario);
    session.start(); await tick();
    assert.equal(session.getSnapshot().phase, 'signed-out');
    await session.signIn('example@example.test', 'synthetic'); await tick();
    assert.equal(session.getSnapshot().phase, phase);
    if (phase !== 'ready-workspace') assert.equal(session.getSnapshot().access, null);
    await session.signOut();
    assert.equal(session.getSnapshot().phase, 'signed-out');
    assert.equal(session.getSnapshot().access, null);
    session.stop();
  });
}
