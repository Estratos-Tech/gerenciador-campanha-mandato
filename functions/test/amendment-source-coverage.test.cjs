const {test}=require('node:test');
const assert=require('node:assert/strict');
const {coverageForAmendment}=require('../lib/amendment-source-coverage');

test('limite FNS individual não atribui adiamento de outra emenda',()=>{
  const coverage=[{source:'investsus-fns',status:'partial',message:'4 emendas adiadas'}, {source:'siop',status:'ok',message:'Concluída'}];
  const health={deferredTargets:[{code:'202643600007',message:'Consulta adiada para esta emenda.'}]};
  const pending=coverageForAmendment(coverage,'202643600007',health);
  const completed=coverageForAmendment(coverage,'202643600013',health);
  assert.equal(pending[0].message,'Consulta adiada para esta emenda.');
  assert.match(completed[0].message,/cobertura limitada/);
  assert.doesNotMatch(completed[0].message,/adiada/);
  assert.equal(completed[1],coverage[1]);
});
