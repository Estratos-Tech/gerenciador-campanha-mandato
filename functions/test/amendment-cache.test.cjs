const {test}=require('node:test');
const assert=require('node:assert/strict');
const {AMENDMENT_CACHE_SCHEMA_VERSION,AMENDMENT_LIST_TTL_MS,amendmentScopeHash,cacheFreshness,quotaSnapshotCompatible}=require('../lib/amendment-cache');

test('chave usa apenas versão, ano e código oficial',()=>{
  const key=amendmentScopeHash(2026,'4360');
  assert.match(key,/^[0-9a-f]{64}$/);
  assert.equal(key,amendmentScopeHash(2026,'4360'));
  assert.notEqual(key,amendmentScopeHash(2025,'4360'));
  assert.notEqual(key,amendmentScopeHash(2026,'4360',AMENDMENT_CACHE_SCHEMA_VERSION+1));
  assert.throws(()=>amendmentScopeHash(2026,'nome'),/inválido/);
});

test('frescor no limite do TTL, parcial, refreshing e última coleta válida',()=>{
  const now=2_000_000,base={schemaVersion:AMENDMENT_CACHE_SCHEMA_VERSION,generatedAt:now-1000,lastAttemptAt:now-1000,lastSuccessAt:now-1000,sourceStatuses:{siop:'ok'}};
  assert.equal(cacheFreshness(base,now).cacheStatus,'fresh');
  assert.equal(cacheFreshness({...base,generatedAt:now-AMENDMENT_LIST_TTL_MS},now).cacheStatus,'stale');
  assert.equal(cacheFreshness({...base,sourceStatuses:{siop:'ok',fnas:'not_connected'}},now).cacheStatus,'partial');
  assert.equal(cacheFreshness({...base,sourceStatuses:{siop:'ok',fnde:'not_connected'}},now).cacheStatus,'fresh');
  assert.equal(cacheFreshness({...base,sourceStatuses:{siop:'error'},refreshLockUntil:now+1000},now).cacheStatus,'refreshing');
  assert.equal(cacheFreshness({...base,lastAttemptAt:now,lastSuccessAt:now-60_000},now).lastSuccessAt,now-60_000);
  assert.equal(cacheFreshness(null,now).cacheStatus,'miss');
  assert.equal(cacheFreshness({...base,generatedAt:null},now).cacheStatus,'miss');
  assert.equal(cacheFreshness({...base,schemaVersion:0},now).cacheStatus,'miss');
});

test('cota RP6 pode usar dotação confirmada de retrato com outras fontes parciais',()=>{
  const snapshot={schemaVersion:2,year:2026,authorCode:'4360',generatedAt:2_000_000,sourceStatuses:{siop:'ok',fnas:'partial',fnde:'not_connected'}};
  assert.equal(quotaSnapshotCompatible(snapshot,2026,'4360'),true);
  assert.equal(quotaSnapshotCompatible(snapshot,2025,'4360'),false);
  assert.equal(quotaSnapshotCompatible({...snapshot,authorCode:'0001'},2026,'4360'),false);
  assert.equal(quotaSnapshotCompatible({...snapshot,schemaVersion:1},2026,'4360'),false);
  assert.equal(quotaSnapshotCompatible({...snapshot,generatedAt:null},2026,'4360'),false);
});
