import {test} from 'node:test';
import assert from 'node:assert/strict';
import collectiveModule from '../functions/lib/amendments-collective.js';
const {collectiveType,transferLinks,siopBancadaLinks}=collectiveModule;

test('classifica apenas tipos coletivos oficiais',()=>{
  assert.equal(collectiveType('Emenda de Bancada'),'RP7');
  assert.equal(collectiveType('Emenda de Comissão'),'RP8');
  assert.equal(collectiveType('Emenda de Comissão Mista Permanente'),'RP8');
  assert.equal(collectiveType('Emenda de Relator'),'RP9');
  assert.equal(collectiveType('Emenda individual'),null);
  assert.equal(collectiveType('7'),'RP7');
});

test('Transferegov exige vínculo nominal do parlamentar e não confunde código orçamentário com solicitante',()=>{
  const base={aa_emenda:2026,nr_emenda:'2026.12345678',in_tipo_emenda_parlamentar:'Comissão',id_beneficiario_emenda_parlamentar_programa:9,nm_parlamentar:'Comissão',indicacoes_beneficiario:[{id_solicitante:999,nm_solicitante:'FERNANDO MAXIMO',tp_solicitante:'Parlamentar',vl_indicado_solicitante:'1000'}]};
  const rows=transferLinks([base],{year:2026,authorCode:'436',name:'Dr. Fernando Máximo'});
  assert.equal(rows.length,1);
  assert.equal(rows[0].type,'RP8');
  assert.equal(rows[0].supporter,'FERNANDO MAXIMO');
  assert.equal(transferLinks([{...base,indicacoes_beneficiario:[{id_solicitante:436,nm_solicitante:'OUTRA PESSOA',tp_solicitante:'Parlamentar'}]}],{year:2026,authorCode:'436',name:'Dr. Fernando Máximo'}).length,0);
  assert.equal(transferLinks([{...base,nr_emenda:'12345678'}],{year:2026,authorCode:'436',name:'Dr. Fernando Máximo'})[0].amendment,'202612345678');
});

test('converte a consulta SIOP da bancada em vínculo institucional sem atribuir cota pessoal',()=>{
  const config={year:2026,authorCode:'4360',name:'Dr. Fernando Máximo',enabled:false};
  const rows=siopBancadaLinks([{id:'x',source:'siop',amendment:'202671230001',beneficiary:'BENEFICIARIO',status:'Orçamento / indicação',date:'',amount:1000,payment:false,detail:'',year:2026,rp:'RP7',budgetUnit:'36901'}],config,'RO',{code:'7123',name:'Bancada de Rondônia',year:2026,source:'camara-loa'});
  assert.equal(rows.length,1);
  assert.equal(rows[0].type,'RP7');
  assert.equal(rows[0].budgetUnit,'36901');
  assert.match(rows[0].supporter,/integrante da bancada/);
});
