const {test}=require('node:test');
const assert=require('node:assert/strict');
const {canonicalizeFinancialFacts,parseFinancialDocumentCode}=require('../lib/amendment-financial-facts');

function row(source,id,documentCode,overrides={}){
  return {id,source,documentCode,amendment:'202643600007',beneficiary:'Fundo',status:'Pagamento',date:'2026-08-10',amount:100,payment:true,detail:'',...overrides};
}

test('decompõe o código SIAFI na chave canônica completa',()=>{
  assert.deepEqual(parseFinancialDocumentCode('257001000012026OB029378'),{
    key:'2026|257001|00001|OB|029378',year:2026,managementUnit:'257001',management:'00001',documentType:'OB',documentNumber:'029378',documentCode:'257001000012026OB029378'
  });
  assert.equal(parseFinancialDocumentCode('2026OB029378'),null);
});

test('deduplica o mesmo documento entre fontes e preserva todas as evidências',()=>{
  const facts=canonicalizeFinancialFacts([
    row('transparencia','portal-1','257001000012026OB029378'),
    row('transferegov','tg-1','257001000012026OB029378'),
    row('transparencia','portal-1','257001000012026OB029378'),
  ]);
  assert.equal(facts.length,1);
  assert.equal(facts[0].factId,'2026|257001|00001|OB|029378');
  assert.equal(facts[0].phase,'PAYMENT');
  assert.deepEqual(facts[0].sources,['transparencia','transferegov']);
  assert.equal(facts[0].sourceRecords.length,2);
  assert.equal(facts[0].amount,100);
  assert.equal(facts[0].amountConflict,false);
});

test('não soma valores divergentes do mesmo documento',()=>{
  const facts=canonicalizeFinancialFacts([
    row('transparencia','portal-1','257001000012026NS000111',{status:'Liquidação',payment:false,amount:100}),
    row('transferegov','tg-1','257001000012026NS000111',{status:'Liquidado',payment:false,amount:120}),
  ]);
  assert.equal(facts[0].phase,'LIQUIDATION');
  assert.equal(facts[0].amount,null);
  assert.equal(facts[0].amountConflict,true);
});

test('o ano da chave vem do documento, não do exercício da emenda',()=>{
  const facts=canonicalizeFinancialFacts([
    row('transparencia','portal-1','257001000012027OB000001',{amendment:'202643600007'}),
  ]);
  assert.equal(facts[0].year,2027);
  assert.equal(facts[0].key,'2027|257001|00001|OB|000001');
});

test('documentos de tipos diferentes nunca colidem',()=>{
  const facts=canonicalizeFinancialFacts([
    row('transparencia','portal-ne','257001000012026NE000001',{status:'Empenho',payment:false}),
    row('transparencia','portal-ob','257001000012026OB000001'),
  ]);
  assert.equal(facts.length,2);
  assert.deepEqual(facts.map(f=>f.phase),['COMMITMENT','PAYMENT']);
});
