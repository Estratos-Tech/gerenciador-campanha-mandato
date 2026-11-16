const {test}=require('node:test');const assert=require('node:assert/strict');
const {applyDeliveryPreference,reportContinuation}=require('../lib/whatsapp-delivery');
const {amendmentQuestion}=require('../lib/whatsapp-amendments');
const {validatedConsultationChoice,consultationCatalog}=require('../lib/whatsapp-conversation');
const base={module:'emendas',year:2024,rp:'RP6',execution:'uncommitted'};
test('relatório significa consulta em mensagem, inclusive pedidos reais do WhatsApp',()=>{
 for(const text of ['Relatório por aqui mesmo das emendas individuais em português por favor','Preciso de um relatório das emendas individuais de 2024','Relatório das emendas não empenhadas de 2024']){
  const q=amendmentQuestion(text,base);assert.equal(q.format,undefined);assert.equal(q.module,'emendas');
 }
 assert.equal(amendmentQuestion('Relatório das emendas não empenhadas de 2024',base).execution,'uncommitted');
});
test('arquivo exige pedido explícito e a preferência por mensagem prevalece',()=>{
 for(const text of ['Me envie um arquivo TXT','Quero baixar esse relatório','Exporte o relatório como arquivo'])assert.equal(applyDeliveryPreference(base,text).format,'txt');
 for(const text of ['Relatório por aqui mesmo, sem arquivo','Não quero arquivo, me dá o relatório','Não envie um TXT','O relatório aqui mesmo no chat','Relatório das emendas','Emendas pagas parcialmente'])assert.equal(applyDeliveryPreference({...base,format:'txt'},text).format,undefined);
});
test('relatório de continuação mantém ano e filtro, nunca herda anexo',()=>{
 for(const text of ['Me manda um relatório','Preciso de um relatório por aqui mesmo em português por favor','Quero um relatório dessa consulta'])assert.deepEqual(reportContinuation(text,{...base,format:'txt',offset:6}),base);
 assert.equal(reportContinuation('Quero relatório financeiro',base),null);
 assert.equal(reportContinuation('Me manda um relatório',null),null);
});
test('planejador não pode transformar relatório em anexo e respeita permissões',async()=>{
 for(const module of ['financeiro','agenda','reembolsos']){
  const choice=await validatedConsultationChoice('Quero um relatório do '+module,null,[module],async()=>JSON.stringify({module,format:'txt'}));
  assert.deepEqual(JSON.parse(choice),{module});
 }
 const choice=await validatedConsultationChoice('E um relatório por aqui mesmo?',base,['emendas'],async()=>{throw Error('não precisa de IA para alterar entrega');});
 assert.deepEqual(JSON.parse(choice),base);
 const direct=await validatedConsultationChoice('Me manda um relatório',base,['emendas'],async()=>{throw Error('não deve ser chamado');});assert.deepEqual(JSON.parse(direct),base);
 assert.equal(await validatedConsultationChoice('Me manda um relatório',base,['agenda'],async()=>JSON.stringify(base)),null);
 assert.match(consultationCatalog(['emendas']),/palavra relatório nunca pede um arquivo/);
});
