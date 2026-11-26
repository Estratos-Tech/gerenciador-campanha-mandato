import {test} from 'node:test';
import assert from 'node:assert/strict';
import {combineBeneficiaryYears} from '../app/beneficiary-multi-year.ts';

const metric=(amount,coverage='confirmed')=>({amount,coverage,note:'Projeção do exercício.'});
const profile=(year,amount,{partial=false,collected=true}={})=>({
  cnpj:'11155765000117',year,company:null,companyStatus:'unavailable',companyMessage:'',
  scopeStatus:collected?'materialized':'not_collected',scopePartial:partial,scopeGeneratedAt:collected?`${year}-11-25T15:00:00Z`:null,
  summary:{indicated:metric(amount),proposals:metric(0),committed:metric(null,'unavailable'),transfers:metric(null,'unavailable'),paid:metric(null,'unavailable'),received:metric(null,'unavailable')},
  amendments:collected?[{amendment:`${year}43600001`,year,records:[]}]:[],
});

test('soma somente a mesma etapa entre exercícios; zero confirmado permanece zero',()=>{
  const result=combineBeneficiaryYears([profile(2025,0),profile(2026,500)], [2026,2025]);
  assert.equal(result.summary.indicated.amount,500);
  assert.equal(result.summary.indicated.coverage,'confirmed');
  assert.equal(result.summary.proposals.amount,0);
  assert.equal(result.summary.proposals.coverage,'confirmed');
  assert.equal(result.summary.committed.amount,null);
  assert.deepEqual(result.amendments.map(item=>item.year),[2026,2025]);
});

test('ano sem retrato ou com falha não vira zero e sinaliza total parcial',()=>{
  const missing=combineBeneficiaryYears([profile(2026,500),profile(2025,null,{collected:false})],[2026,2025]);
  assert.equal(missing.summary.indicated.amount,500);
  assert.equal(missing.summary.indicated.coverage,'partial');
  assert.deepEqual(missing.yearsWithoutSnapshot,[2025]);
  const failure=combineBeneficiaryYears([profile(2026,500)],[2026,2025],[2025]);
  assert.equal(failure.summary.indicated.coverage,'partial');
  assert.deepEqual(failure.failedYears,[2025]);
});

test('não conta duas vezes uma resposta repetida do mesmo exercício',()=>{
  const result=combineBeneficiaryYears([profile(2026,500),profile(2026,500)],[2026]);
  assert.equal(result.summary.indicated.amount,500);
});
