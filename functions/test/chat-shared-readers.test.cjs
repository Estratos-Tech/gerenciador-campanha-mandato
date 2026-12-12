const {test}=require('node:test');const assert=require('node:assert/strict');
const {readWorkspaceInternalRecords}=require('../lib/chat-internal-records');
const {readChatBudgetFromStore}=require('../lib/chat-budget-read');
const {createChatAuthorization}=require('../lib/chat-authorization');
test('leitor compartilhado pagina antes de filtrar e conserva isolamento de liderança',async()=>{
 const seen=[];let page=0;const q={where:(...v)=>{seen.push(v);return q;},orderBy:()=>q,limit:()=>q,startAfter:()=>q,get:async()=>({size:page++?1:500,docs:[{id:'e',data:()=>({title:'Registro sintético',cpfCnpj:'PRIVATE'})}]})};
 const db={collection:name=>{assert.equal(name,'people');return q;}};
 const out=await readWorkspaceInternalRecords(db,{tenantId:'a',linkedRole:'leader',leaderId:'l'},'apoiadores');
 assert.deepEqual(seen,[['tenantId','==','a'],['rootLeaderId','==','l']]);assert.equal(page,2);assert.doesNotMatch(JSON.stringify(out),/PRIVATE/);
});
test('orçamento compartilhado exige ator real e valida identidade do retrato',async()=>{
 const auth=createChatAuthorization({user:async()=>({active:true,tenantId:'a',role:'admin'}),tenant:async()=>({status:'active',systemMode:'mandate',parliamentarian:{budgetAuthorCode:'1234'}}),governance:async()=>undefined,userEnabled:async()=>true,contact:async()=>undefined});
 const actor=await auth({uid:'u',channel:'site'});const db={doc:()=>({get:async()=>({data:()=>({schemaVersion:1,year:2026,authorCode:'9999',generatedAt:new Date().toISOString()})})})};
 const r=await readChatBudgetFromStore(db,actor,2026);assert.equal(r.status,'unavailable');await assert.rejects(readChatBudgetFromStore(db,{...actor},2026));
});
test('leitor eleitoral compartilhado distingue cadastro ausente sem consultar a rede',async()=>{
 const {readClientElectionResults}=require('../lib/chat-internal-records');const r=await readClientElectionResults({});assert.equal(r.unavailable,true);
});
