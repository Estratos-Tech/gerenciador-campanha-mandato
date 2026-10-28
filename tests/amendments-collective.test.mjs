import {test} from 'node:test';
import assert from 'node:assert/strict';
import collectiveModule from '../functions/lib/amendments-collective.js';
const {collectiveType,transferLinks}=collectiveModule;

test('classifica apenas tipos coletivos oficiais',()=>{
  assert.equal(collectiveType('Emenda de Bancada'),'RP7');
  assert.equal(collectiveType('Emenda de Comissão'),'RP3');
  assert.equal(collectiveType('Emenda de Comissão Mista Permanente'),'RP8');
  assert.equal(collectiveType('Emenda de Relator'),'RP5');
  assert.equal(collectiveType('Emenda individual'),null);
});

test('Transferegov exige vínculo nominal do parlamentar e não confunde código orçamentário com solicitante',()=>{
  const base={aa_emenda:2026,nr_emenda:'2026.12345678',in_tipo_emenda_parlamentar:'Comissão',id_beneficiario_emenda_parlamentar_programa:9,nm_parlamentar:'Comissão',indicacoes_beneficiario:[{id_solicitante:999,nm_solicitante:'FERNANDO MAXIMO',tp_solicitante:'Parlamentar',vl_indicado_solicitante:'1000'}]};
  const rows=transferLinks([base],{year:2026,authorCode:'436',name:'Dr. Fernando Máximo'});
  assert.equal(rows.length,1);
  assert.equal(rows[0].type,'RP3');
  assert.equal(rows[0].supporter,'FERNANDO MAXIMO');
  assert.equal(transferLinks([{...base,indicacoes_beneficiario:[{id_solicitante:436,nm_solicitante:'OUTRA PESSOA',tp_solicitante:'Parlamentar'}]}],{year:2026,authorCode:'436',name:'Dr. Fernando Máximo'}).length,0);
});
