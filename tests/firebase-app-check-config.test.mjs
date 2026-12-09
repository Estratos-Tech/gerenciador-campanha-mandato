import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveAppCheckSiteKey} from '../lib/firebase-app-check-config.mjs';
import {fixtureAppCheckSiteKey} from './fixtures/firebase-web-config.mjs';

test('published builds require explicit public App Check configuration',()=>{
  assert.equal(resolveAppCheckSiteKey(fixtureAppCheckSiteKey),fixtureAppCheckSiteKey);
  for(const missing of [undefined,''])assert.throws(()=>resolveAppCheckSiteKey(missing),/VITE_APP_CHECK_SITE_KEY/);
});
test('rejects malformed public configuration without echoing its content',()=>{
  for(const value of [null,42,{},'short',' '+fixtureAppCheckSiteKey,fixtureAppCheckSiteKey+' ',fixtureAppCheckSiteKey+'\nINJECTED=value',fixtureAppCheckSiteKey+'\r', 'x'.repeat(257)]){
    assert.throws(()=>resolveAppCheckSiteKey(value),error=>{
      assert.match(error.message,/public site key/);
      assert.doesNotMatch(error.message,/INJECTED|compile-only/);
      return true;
    });
  }
});
test('serve mode may omit a key but never accepts invalid configuration or fabricates a token',()=>{
  assert.equal(resolveAppCheckSiteKey(undefined,{required:false}),undefined);
  assert.equal(resolveAppCheckSiteKey('',{required:false}),undefined);
  assert.throws(()=>resolveAppCheckSiteKey('invalid',{required:false}));
});
