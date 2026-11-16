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
    return {ok:true,json:async()=>({data,total_pages:1,total_items:data.length})};
  };
  try{
    const rows=await parceriasForAmendment('202643600007');
    assert.deepEqual(rows.map(r=>r.id),['distribuicao-4','proposta-17','parceria-31']);
    assert.deepEqual(rows.filter(r=>r.object).map(r=>r.objectStage),['proposal','instrument']);
    assert.equal(rows[0].amount,100);
    assert.equal(rows[1].payment,false);
    assert.equal(seen[0].searchParams.get('nr_emenda_proposta'),'2026.4360.0007');
    assert.equal(seen[1].searchParams.get('id_proposta'),'17');
  }finally{global.fetch=original;}
});
