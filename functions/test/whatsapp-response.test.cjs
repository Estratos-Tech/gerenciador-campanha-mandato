const {test}=require('node:test');const assert=require('node:assert/strict');
const {renderConsultation}=require('../lib/whatsapp-response');
test('resposta deterministica preserva IDs, valores e limites sem inventar totais',()=>{
 const s=renderConsultation('financeiro',{records:[{id:'1',totalValue:40,phase1Paid:false}],partial:true,notice:'Fonte limitada'});
 assert.match(s,/40,00/);assert.match(s,/Etapa 1 paga: Não/);assert.match(s,/ID: 1/);assert.match(s,/Não é um total global/);
});
test('centavos e situacao original da fonte sao preservados',()=>{
 assert.match(renderConsultation('reembolsos',{records:[{amountCents:12345}]}),/123,45/);
 const s=renderConsultation('emendas',{records:[{source:'siop',year:2025,records:[{id:'x',status:'Com impedimento'}]}]});assert.match(s,/Com impedimento/);assert.match(s,/2025/);
});
