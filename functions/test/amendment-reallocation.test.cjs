const {test}=require('node:test');const assert=require('node:assert/strict');
const {confirmedReallocations}=require('../lib/amendment-reallocation');
const item={classificacao:{emenda:'43600001'},valor:{dotacao:0,beneficiario:0,empenhado:0}};
const entry=c=>({classificacao:{emenda:c},valor:50000});
const request={id:'887058',status:'Aprovado',operacoes:['Saneamento'],dataHora:'2025-08-19T20:00:53-03:00',de:[entry('43600001')],para:[entry('43600007')]};
const run=(i=item,p=request)=>confirmedReallocations({itens:[i],pedidos:[p]},2025,'4360');
test('confirmed zero balance and approved single-origin transfer identifies destination',()=>{assert.deepEqual(run().get('202543600001'),[{requestId:'887058',date:'2025-08-19',destinations:['202543600007']}]);});
test('pending requests, positive balances and unknown balances cannot label reallocated',()=>{for(const status of ['Pendente','Rejeitado'])assert.equal(run(item,{...request,status}).size,0);for(const valor of [{dotacao:1,beneficiario:0,empenhado:0},{dotacao:0,beneficiario:0,empenhado:1},{dotacao:0}])assert.equal(run({...item,valor}).size,0);});
test('mixed origins, same-emenda changes and other authors are never linked',()=>{for(const p of [{...request,de:[entry('43600001'),entry('43600002')]},{...request,para:[entry('43600001')]},{...request,para:[entry('99990007')]},{...request,operacoes:['Priorizacao']}])assert.equal(run(item,p).size,0);});
test('duplicate history does not duplicate evidence',()=>{assert.equal(confirmedReallocations({itens:[item],pedidos:[request,request]},2025,'4360').get('202543600001').length,1);});
const {budgetSituations}=require('../lib/amendment-reallocation');
const reason=v=>budgetSituations({itens:[{classificacao:{emenda:'99990001'},valor:v}]},2024,'9999').get('202499990001');
test('budget reasons work for another author and year without hardcoded client data',()=>{
 assert.equal(reason({dotacao:0,empenhado:0}).title,'Dotação zerada no SIOP');
 assert.equal(reason({dotacao:100,beneficiario:0,empenhado:0}).title,'Sem beneficiário indicado no SIOP');
 assert.equal(reason({dotacao:100,beneficiario:100,empenhado:0}).title,'Sem empenho registrado no SIOP');
 assert.equal(reason({empenhado:100}).title,'Empenho registrado; pagamento não confirmado');
});
test('partial impediments and blocks are explicit, never inferred as total nonpayment',()=>{
 assert.match(reason({impedimento:10,dotacao:100}).description,/apenas parte/);
 assert.equal(reason({bloqueado:{dotacao:10}}).title,'Recursos bloqueados no SIOP');
});
test('missing values cannot manufacture a budget explanation or cross-client match',()=>{
 for(const v of [{},{dotacao:null,empenhado:null},{dotacao:100},{dotacao:100,beneficiario:0}])assert.equal(reason(v),undefined);
 assert.equal(budgetSituations({itens:[item]},2025,'9999').size,0);
});
