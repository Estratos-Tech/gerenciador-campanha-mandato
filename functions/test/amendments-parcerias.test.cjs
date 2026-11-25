const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parceriasForAmendment}=require('../lib/amendments-parcerias');

test('liga emenda, distribuição, proposta e instrumento pela chave oficial',async()=>{
  const original=global.fetch,seen=[];
  global.fetch=async url=>{
    const u=new URL(url);seen.push(u);
    let data=[];
    if(u.pathname.endsWith('/distribuicao-recurso-proposta'))data=[{id_distribuicao_recurso_proposta:4,nr_emenda_proposta:'2026.4360.0007',id_proposta:17,valor_emenda:100,in_tipo_gnd:'4'}];
    if(u.pathname.endsWith('/proposta'))data=[{id_proposta:17,id_programa:9,nm_ente_recebedor:'Município',situacao_proposta:'Aprovada',dt_proposta:'2026-02-01',nr_vlr_total:200,ds_objeto:'Construir escola'}];
    if(u.pathname.endsWith('/parceria'))data=[{id_parceria:31,id_proposta:17,cd_parceria:'123',in_situacao_parceria:'Assinada',dh_assinatura:'2026-03-01'}];
    return {ok:true,json:async()=>({data,total_pages:1,total_items:data.length,page_number:1})};
  };
  try{
    const rows=await parceriasForAmendment('202643600007');
    assert.deepEqual(rows.map(r=>r.id),['distribuicao-4','proposta-17','parceria-31']);
    assert.deepEqual(rows.filter(r=>r.object).map(r=>r.objectStage),['proposal','proposal','instrument']);
    assert.equal(rows[0].amount,100);
    assert.equal(rows[1].payment,false);
    assert.equal(seen[0].searchParams.get('nr_emenda_proposta'),'2026.4360.0007');
    assert.equal(seen[1].searchParams.get('id_proposta'),'17');
  }finally{global.fetch=original;}
});

test('número público, parcela por GND e instrumento preservam identidade e papel',async t=>{
 t.mock.method(global,'fetch',async input=>{
  const u=new URL(input);let data=[];
  if(u.pathname.endsWith('/distribuicao-recurso-proposta'))data=[{id_distribuicao_recurso_proposta:1,nr_emenda_proposta:'2026.4360.0012',id_proposta:9,valor_emenda:200000,in_tipo_gnd:'3'},{id_distribuicao_recurso_proposta:2,nr_emenda_proposta:'2026.4360.0012',id_proposta:9,valor_emenda:200000,in_tipo_gnd:'4'}];
  if(u.pathname.endsWith('/proposta'))data=[{id_proposta:9,cnpj_ente_recebedor:'11111111000111',nm_ente_recebedor:'Fundo fictício',nm_municipio_recebedor:'Município fictício',sg_uf_recebedor:'RO',situacao_proposta:'Aprovada',nr_vlr_total:900000}];
  if(u.pathname.endsWith('/parceria'))data=[{id_parceria:10,id_proposta:9,nu_externo:'11111111000126001',cd_parceria:'202600000001',in_situacao_parceria:'Em execução'}];
  return Response.json({data,total_pages:1,total_items:data.length,page_number:1});
 });
 const rows=await parceriasForAmendment('202643600012'),proposal=rows.find(r=>r.id==='proposta-9'),instrument=rows.find(r=>r.objectStage==='instrument');
 assert.equal(proposal.proposalNumber,'11111111000126001');assert.equal(proposal.proposalId,'9');assert.equal(proposal.amendmentAttributedAmount,400000);assert.equal(proposal.amount,900000);
 assert.equal(proposal.beneficiaryRole,'proposal_recipient');assert.equal(instrument.beneficiaryRole,'instrument_recipient');assert.equal(instrument.beneficiaryDocument,undefined);
 const {projectAmendmentFinancials}=require('../lib/amendment-financial-projection');
 assert.equal(projectAmendmentFinancials('202643600012',rows,[{source:'parcerias',status:'ok'}]).metrics.proposals.amount,400000);
});
test('paginações incompletas não viram proposta ausente',async t=>{
 t.mock.method(global,'fetch',async()=>Response.json({data:[],total_pages:1,total_items:1,page_number:1}));
 await assert.rejects(()=>parceriasForAmendment('202643600012'),/Quantidade/);
});
