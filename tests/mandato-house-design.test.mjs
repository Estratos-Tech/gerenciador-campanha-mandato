import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
const compiled=ts.transpileModule(await readFile(new URL('../lib/mandato-house-design.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const {validHousePosition,officialHouseLink,houseFailure}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const fixtures=JSON.parse(await readFile(new URL('./fixtures/mandato-house-data.json',import.meta.url),'utf8'));
test('RF08 consumes canonical rankings, ties, zero, >100% and historical unavailability',()=>{
  for(const value of Object.values(fixtures))assert.equal(validHousePosition(value,value.year),true);
  assert.equal(fixtures.zero.paidPercentage,0);assert.equal(fixtures.tie.rank,1);assert.equal(fixtures.over100.paidPercentage,120);
});
test('RF08 rejects incomplete universes, percentages of peers, unsafe money and unofficial evidence',()=>{
  for(const change of [v=>v.year--,v=>v.rank=0,v=>v.rank=501,v=>v.coverage='unavailable',v=>v.universe.matched--,v=>v.houseAveragePercentage=20,v=>v.scenario.kind='FORECAST',v=>v.projectedRank=500,v=>v.quota=0,v=>v.houseAveragePaid=Number.MAX_SAFE_INTEGER,v=>v.quotaGeneratedAt=null,v=>v.sourcePublishedAt=null,v=>v.provenance.archive.url='https://example.invalid',v=>v.provenance.chamber.sha256='unknown']){
    const value=structuredClone(fixtures.complete);change(value);assert.equal(validHousePosition(value,2026),false);
  }
  const historical=structuredClone(fixtures.historical);historical.rank=0;assert.equal(validHousePosition(historical,2025),false);
  assert.equal(officialHouseLink('javascript:alert(1)','archive'),null);
  assert.equal(houseFailure(new Error('private-provider-detail')).message.includes('private-provider-detail'),false);
});
