const test=require('node:test');
const assert=require('node:assert/strict');
const {collectiveType}=require('../lib/amendments-collective.js');

test('classifica os tipos coletivos pelo RP oficial informado',()=>{
  assert.equal(collectiveType('RP 3'),'RP3');
  assert.equal(collectiveType('Emenda de comissão'),'RP8');
  assert.equal(collectiveType('RP 5'),'RP5');
  assert.equal(collectiveType('Emenda do relator-geral'),'RP9');
  assert.equal(collectiveType('RP 7'),'RP7');
  assert.equal(collectiveType('Emenda de bancada estadual'),'RP7');
  assert.equal(collectiveType('RP 8'),'RP8');
  assert.equal(collectiveType('Comissão mista permanente'),'RP8');
  assert.equal(collectiveType('RP9'),'RP9');
});
