const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sourceRefreshDeferred}=require('../lib/amendment-public-policy.js');

const prior=(overrides={})=>({scopeMatches:true,connectorMatches:true,configMatches:true,retryAfterAt:null,checkedAt:900,message:'',...overrides});

test('manual refresh bypasses ordinary error backoff and freshness cooldown',()=>{
  assert.equal(sourceRefreshDeferred(prior({retryAfterAt:2000,message:'Fonte respondeu HTTP 401.'}),1000,300,false),true);
  assert.equal(sourceRefreshDeferred(prior({retryAfterAt:2000,message:'Fonte respondeu HTTP 401.'}),1000,300,true),false);
  assert.equal(sourceRefreshDeferred(prior(),1000,300,false),true);
  assert.equal(sourceRefreshDeferred(prior(),1000,300,true),false);
});

test('manual refresh preserves rate-limit retry-after and ignores unrelated scope',()=>{
  assert.equal(sourceRefreshDeferred(prior({retryAfterAt:2000,message:'Fonte respondeu HTTP 429.'}),1000,300,true),true);
  assert.equal(sourceRefreshDeferred(prior({scopeMatches:false,retryAfterAt:2000,message:'Fonte respondeu HTTP 429.'}),1000,300,true),false);
});
