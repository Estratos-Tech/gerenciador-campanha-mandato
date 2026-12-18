const { test } = require('node:test');
const assert = require('node:assert/strict');
const functions = require('../lib/index');

test('nenhuma Callable exportada exige App Check no transporte', () => {
  const callables = Object.entries(functions).filter(([, callable]) => callable?.__endpoint?.callableTrigger);
  assert.ok(callables.length >= 40, 'inventário de Callables incompleto');
  for (const [name, callable] of callables) {
    assert.notEqual(callable.__endpoint.callableTrigger.enforceAppCheck, true, `${name} ainda exige App Check`);
    assert.notEqual(callable.__endpoint.callableTrigger.consumeAppCheckToken, true, `${name} ainda consome token App Check`);
  }
});
