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

test('Workers AI escolhe os campos, mas os valores e avisos continuam sob controle do backend',async()=>{
 const {planConsultationAnswer,applyConsultationAnswerPlan}=require('../lib/whatsapp-answer');
 const {renderConsultation}=require('../lib/whatsapp-response');
 const data={records:[{name:'NOME RESERVADO',votes:'12345',party:'ABC',turn:2}],matched:1,notice:'Apuração oficial'};
 const plan=await planConsultationAnswer('Quantos votos eu tive?', 'resultados',data,async messages=>{
  assert.doesNotMatch(JSON.stringify(messages),/NOME RESERVADO|12345/);
  return JSON.stringify({mode:'focused',fields:['votes','inventado']});
 });
 const reply=renderConsultation('resultados',applyConsultationAnswerPlan(data,plan));
 assert.match(reply,/12\.345/);
 assert.match(reply,/Apuração oficial/);
 assert.doesNotMatch(reply,/Partido|inventado/);
 assert.equal(await planConsultationAnswer('Quantos votos eu tive?', 'resultados',data,async()=>'{"mode":"count"}'),undefined);
});
