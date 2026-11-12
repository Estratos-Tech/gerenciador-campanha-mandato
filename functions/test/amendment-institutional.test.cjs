const {test}=require('node:test');const assert=require('node:assert/strict');
const {institutionalTransferLinks,siopBancadaLinks}=require('../lib/amendments-collective');
const c={year:2026,authorCode:'4360',name:'TEST AUTHOR'},author={code:'7123',name:'Bancada de Rondônia',year:2026,source:'camara-loa'};
test('budget allocation without beneficiary does not become a personal indication',()=>{
 const [row]=siopBancadaLinks([{id:'x',amendment:'202671230001',amount:100000,budgetAmount:100000,beneficiaryAmount:null,committed:null}],c,'RO',author);
 assert.equal(row.indicated,null);assert.equal(row.budgetAmount,100000);assert.equal(row.committed,null);
});
test('Transferegov institutional beneficiary is tied to the official author and exercise',()=>{
 const raw={id_beneficiario_emenda_parlamentar_programa:1,nr_emenda:'2026.71230001',aa_emenda:2026,cd_parlamentar:'7123',in_tipo_emenda_parlamentar:'Bancada',nm_beneficiario_emenda:'TEST BENEFICIARY',nr_cnpj_beneficiario_emenda:'00000000000000',vl_total_emenda:'100000'};
 const [row]=institutionalTransferLinks([raw],c,'RO',author);assert.equal(row.indicated,100000);assert.equal(row.paid,null);assert.equal(row.relationship,'Vínculo institucional de bancada');
 assert.throws(()=>institutionalTransferLinks([{...raw,cd_parlamentar:'9999'}],c,'RO',author),/outro autor/);
 assert.throws(()=>institutionalTransferLinks([{...raw,aa_emenda:2025}],c,'RO',author),/exercício/);
});
