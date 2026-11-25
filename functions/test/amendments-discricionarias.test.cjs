const assert = require('node:assert/strict');
const test = require('node:test');
const {discretionaryRow, scopedDiscretionaryLink} = require('../lib/amendments-discricionarias');
const {projectAmendmentFinancials} = require('../lib/amendment-financial-projection');

const config = {year:2026, authorCode:'1234'};
const link = {idproposta:'99',qualifproponente:'BENEFICIARIO_EMENDA_PARLAMENTAR',tipoparlamentar:'INDIVIDUAL',nremenda:'12340009',codprogramaemenda:'3600020260020',beneficiarioemenda:'99000000000199',valorrepassepropostaemenda:'110,55'};
const proposal = {id_proposta:99,nr_proposta:'75/2026',cd_identif_proponente:link.beneficiarioemenda,sit_proposta:'Proposta aprovada',vl_global_prop:'200'};
test('vínculo oficial preserva número, proponente e parcela sem apropriar valor global',()=>{
  const row=discretionaryRow(link,config,proposal);
  assert.equal(row.proposalNumber,'75/2026');
  assert.equal(row.amount,200);
  assert.equal(projectAmendmentFinancials(row.amendment,[row,row]).metrics.proposals.amount,110.55);
  for(const changed of [{cd_identif_proponente:'00000000000199'},{nr_proposta:'75/2025'},{id_proposta:101}])assert.throws(()=>discretionaryRow(link,config,{...proposal,...changed}));
  assert.equal(scopedDiscretionaryLink(link,{...config,year:2025}),false);
  assert.equal(scopedDiscretionaryLink(link,{...config,authorCode:'1235'}),false);
});
test('linha sem ID permanece indicação, conservando zero publicado',()=>{
  const row=discretionaryRow({...link,idproposta:'',qualifproponente:'',valorrepassepropostaemenda:'0'},config);
  assert.equal(row.objectStage,'indication');
  assert.equal(row.amount,0);
  assert.equal(row.proposalNumber,undefined);
  assert.equal(projectAmendmentFinancials(row.amendment,[row]).metrics.proposals.amount,null);
});
