import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
const compile=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const url=source=>`data:text/javascript;base64,${Buffer.from(compile(source)).toString('base64')}`;
const {validProductionPage,validProductionQuery,officialPropositionLink,productionDate,legislativeFailure}=await import(url(await readFile(new URL('../lib/mandato-legislative-design.ts',import.meta.url),'utf8')));
const {createLegislativeFixture}=await import(url(await readFile(new URL('./fixtures/mandato-legislative-source.ts',import.meta.url),'utf8')));
const scope={uid:'synthetic',tenantId:'synthetic',identityKey:'synthetic',house:'camara',parliamentarianId:'12345',permissions:['legislativo.proposicoes.read'],years:[2026,2025]};
const query={version:1,action:'getProduction',year:2026,relation:'author',page:1};
test('C06 validates partial provider pages, local filters and source-query scope without global totals',async()=>{
 const {source}=createLegislativeFixture();
 const page=await source.getProduction(query);assert.equal(validProductionPage(page,query,scope),true);assert.equal(page.total,null);assert.equal(page.loaded,20);assert.equal(page.coverage,'partial');
 const filtered={...query,commission:'100',phase:'10'};const f=await source.getProduction(filtered);assert.equal(validProductionPage(f,filtered,scope),true);assert.ok(f.matched<f.loaded);
 const next={...query,page:2};assert.equal((await source.getProduction(next)).rows.length,3);
 const unsupported={...query,relation:'rapporteur'};const u=await source.getProduction(unsupported);assert.equal(validProductionPage(u,unsupported,scope),true);assert.equal(u.supported,false);
 const senate=createLegislativeFixture('','senado');const s=await senate.source.getProduction(unsupported);assert.equal(validProductionPage(s,unsupported,{...scope,house:'senado'}),true);assert.equal(s.rows[0].relationshipStatus,'ended');
});
test('C06 rejects cross-identity, invalid URLs, duplicate rows, unsafe query and injected totals',async()=>{
 const {source}=createLegislativeFixture();const page=await source.getProduction(query);
 for(const change of [p=>p.parliamentarianId='888',p=>p.kind='INTERNAL_DRAFT',p=>p.version++,p=>p.total=23,p=>p.year--,p=>p.rows[1].id=p.rows[0].id,p=>p.rows[0].url='javascript:alert(1)',p=>p.loaded=0,p=>p.rows[0].year--,p=>p.checkedAt='invalid']){const p=structuredClone(page);change(p);assert.equal(validProductionPage(p,query,scope),false);}
 for(const q of [{...query,page:101},{...query,year:1980},{...query,commission:'not-a-code'},{...query,phase:'ABC'}])assert.equal(validProductionQuery(q,scope),false);
 assert.equal(officialPropositionLink({id:'camara-123',url:'https://www.camara.leg.br/propostas-legislativas/456'},'camara'),null);
 assert.equal(productionDate(null),'Não informada');assert.ok(productionDate('2026-11-20T10:30:00').includes('fuso não informado'));
 assert.equal(legislativeFailure(new Error('private-provider-detail')).message.includes('private-provider-detail'),false);
});
