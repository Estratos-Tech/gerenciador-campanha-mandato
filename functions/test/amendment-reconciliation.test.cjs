const test=require('node:test');
const assert=require('node:assert/strict');
const {reconcileAmendment}=require('../lib/amendment-reconciliation.js');

function row(source,overrides={}){
  return {id:`${source}:1`,source,amendment:'202643600012',beneficiary:'Município A',status:'Emenda individual',date:'2026-01-01',amount:null,payment:false,detail:'evidência oficial',year:2026,...overrides};
}

test('usa SIOP para RP e UO e expõe divergências entre fontes',()=>{
  const result=reconcileAmendment([
    row('transparencia',{rp:'RP7',budgetUnit:'30101',paid:100}),
    row('siop',{rp:'RP6',budgetUnit:'36901'}),
  ],2026,'202643600012','4360');
  assert.equal(result.essential.rp,'RP6');
  assert.deepEqual(result.essential.budgetUnits.sort(),['30101','36901']);
  assert.equal(result.conflicts.find(c=>c.field==='rp').authoritativeSource,'siop');
  assert.equal(result.conflicts.find(c=>c.field==='budgetUnit').resolvedValue,'36901');
});

test('múltiplos valores da mesma fonte não são chamados de conflito entre fontes',()=>{
  const result=reconcileAmendment([
    row('transparencia',{paid:100}),row('transparencia',{id:'transparencia:2',paid:200}),
  ],2026,'202643600012','4360');
  assert.equal(result.conflicts.find(c=>c.field==='paid'),undefined);
  assert.equal(result.essential.totalPaid,null);
});

test('atribui pagamento apenas à emenda individual cujo código contém o autor do cliente',()=>{
  const own=reconcileAmendment([row('transparencia',{rp:'RP6',paid:500})],2026,'202643600012','4360');
  const other=reconcileAmendment([row('transparencia',{amendment:'202699990012',rp:'RP6',paid:500})],2026,'202699990012','4360');
  assert.equal(own.essential.clientAttributedPaid,500);
  assert.equal(other.essential.clientAttributedPaid,null);
});

test('não apresenta valor indicado como se fosse valor pago',()=>{
  const result=reconcileAmendment([row('transferegov',{amount:900,paid:null})],2026,'202643600012','4360');
  assert.equal(result.essential.totalPaid,null);
});
test('total pago inclui restos pagos sem confundir zero no exercício com ausência de pagamento',()=>{
 const result=reconcileAmendment([row('transparencia',{rp:'RP6',paid:0,remainsPaid:200000})],2026,'202643600012','4360');
 assert.equal(result.essential.totalPaid,200000);assert.equal(result.essential.clientAttributedPaid,200000);
 const incomplete=reconcileAmendment([row('transparencia',{rp:'RP6',paid:100,remainsPaid:null})],2026,'202643600012','4360');
 assert.equal(incomplete.essential.totalPaid,null);
});
