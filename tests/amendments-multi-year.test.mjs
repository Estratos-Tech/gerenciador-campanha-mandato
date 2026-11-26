import {test} from 'node:test';
import assert from 'node:assert/strict';
import {combineAmendmentYears} from '../app/amendments-multi-year.ts';
import {summarizeAmendments} from '../app/amendments-snapshot.ts';

const metric=(amount,coverage='confirmed')=>({amount,coverage});
const snapshot=(year,amount,{status='fresh',partial=false}={})=>({
  year,
  rows:[{amendment:`${year}43600001`,essential:{year},financial:{metrics:{budget:metric(amount),indications:metric(null,'unavailable'),proposals:metric(0),committed:metric(0),paid:metric(0),withoutCommitment:metric(amount)}}}],
  result:{page:1,hasMore:false,total:1,partial,sources:[{source:'siop',status:'ok',message:'Publicado'}],conflicts:[],conflictCount:0,cacheStatus:status,stale:false,generatedAt:year,contentHash:`hash-${year}`},
});

test('agrega etapas confirmadas sem misturar fontes e preserva ano da proveniência',()=>{
  const combined=combineAmendmentYears([2026,2025],[snapshot(2026,500),snapshot(2025,0)]);
  assert.equal(combined.rows.length,2);
  assert.equal(summarizeAmendments(combined.rows).find(item=>item.key==='budget').amount,500);
  assert.equal(summarizeAmendments(combined.rows).find(item=>item.key==='proposals').amount,0);
  assert.deepEqual(combined.result.sources.map(source=>source.year),[2026,2025]);
  assert.equal(combined.result.generatedAt,null);
  assert.deepEqual(combined.missingYears,[]);
});

test('ano sem retrato não vira zero nem declara cobertura completa',()=>{
  const combined=combineAmendmentYears([2026,2025],[snapshot(2026,500)]);
  assert.equal(combined.result.partial,true);
  assert.deepEqual(combined.missingYears,[2025]);
  assert.equal(summarizeAmendments(combined.rows).find(item=>item.key==='budget').amount,500);
  assert.equal(combineAmendmentYears([2025],[]),null);
});

test('retrato parcial de um ano contamina a cobertura do conjunto',()=>{
  const combined=combineAmendmentYears([2026,2025],[snapshot(2026,500),snapshot(2025,100,{status:'partial',partial:true})]);
  assert.equal(combined.result.partial,true);
  assert.equal(combined.result.cacheStatus,'partial');
});
