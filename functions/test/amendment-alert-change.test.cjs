const {test}=require('node:test');
const assert=require('node:assert/strict');
const {amendmentAlertReason}=require('../lib/amendment-alert-change');
const row={id:'doc-1',source:'transparencia',amendment:'202699990001',beneficiary:'Entidade',status:'Empenho',date:'2026-01-01',amount:null,payment:false,detail:'',committed:100,paid:0};

test('explica mudança financeira sem chamar total pago de crédito em conta',()=>{
 const reason=amendmentAlertReason(row,{...row,paid:50});
 assert.equal(reason.title,'Valor pago alterado');
 assert.deepEqual(reason.changes.map(c=>c.field),['paid']);
 assert.equal(reason.changes[0].previous,'R$ 0,00');
});
test('preserva múltiplas diferenças e prioriza a fase documental de pagamento',()=>{
 const reason=amendmentAlertReason(row,{...row,status:'Pagamento',payment:true,committed:120});
 assert.equal(reason.type,'payment_document');
 assert.deepEqual(reason.changes.map(c=>c.field),['committed','status']);
});
test('registro novo e atualização sem campo conhecido mantêm explicação honesta',()=>{
 assert.equal(amendmentAlertReason(undefined,row).title,'Novo registro da emenda');
 assert.equal(amendmentAlertReason(row,{...row,detail:'Novo detalhe'}).type,'other_update');
});
