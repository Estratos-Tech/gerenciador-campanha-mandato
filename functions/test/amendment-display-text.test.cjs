const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readableAmendmentText}=require("../lib/amendment-card/amendment-display-text");

const intact="X - não apresentação de proposta ou plano de trabalho ou apresentação fora dos prazos previstos";
const damaged="X - n�o apresenta��o de proposta ou plano de trabalho ou apresenta��o fora dos prazos previstos";
const historic="Retrato histórico, não estado atual. Posição 2026-05-20. Valor indicado: 0; valor impedido: 150000. ";

test("recupera a justificativa repetida a partir do texto legível do mesmo registro",()=>{
  const original=historic+"Tipo: 126-"+intact+"; (LC 210/LDO 2026). Justificativa: "+damaged+".";
  assert.equal(readableAmendmentText(original),original.replace(damaged,intact));
  assert.equal(readableAmendmentText(historic+intact),historic+intact);
});
test("conserva os reparos conhecidos e sinaliza perdas sem correspondência unívoca",()=>{
  assert.equal(readableAmendmentText("usu�rios e �lcool"),"usuários e álcool");
  assert.equal(readableAmendmentText("avó; avô; av�"),"avó; avô; [trecho ilegível na fonte]");
  assert.equal(readableAmendmentText("Valor 150000. Justificativa: apresenta��o."),"Valor 150000. Justificativa: [trecho ilegível na fonte]");
  assert.equal(readableAmendmentText("relato retido rela�o"),"relato retido [trecho ilegível na fonte]");
});
