import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firebaseDeployTargets } from './firebase-deploy-targets.mjs';

test('deploy selects compiled endpoints without selecting all remote Functions', () => {
  const first = Object.assign(() => {}, { __endpoint: {} });
  const second = Object.assign(() => {}, { __endpoint: {} });
  assert.equal(
    firebaseDeployTargets({ first, helper: () => {}, second }),
    'firestore:rules,firestore:indexes,functions:first,functions:second',
  );
  assert.equal(firebaseDeployTargets({ first, second }, { functionsOnly: true }), 'functions:first,functions:second');
});

test('deploy stops when no valid endpoint can be selected', () => {
  assert.throws(() => firebaseDeployTargets({ helper: () => {} }), /valid named endpoints/);
  assert.throws(() => firebaseDeployTargets({ 'bad,name': Object.assign(() => {}, { __endpoint: {} }) }), /valid named endpoints/);
});
