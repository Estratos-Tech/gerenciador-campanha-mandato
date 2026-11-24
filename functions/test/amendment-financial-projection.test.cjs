const {test}=require('node:test');
const assert=require('node:assert/strict');
const {classifyProposalSituation,projectAmendmentFinancials}=require('../lib/amendment-financial-projection');

const amendment='202643600006';
const row=(source,id,extra={})=>({source,id,amendment,beneficiary:'',status:'',date:'',amount:null,payment:false,detail:'',year:2026,...extra});
const coverage=(items)=>Object.entries(items).map(([source,status])=>({source,status,successAt:`2026-11-${source==='siop'?'20':'21'}T12:00:00Z`}));

test('caso principal: reconcilia dotação, indicação excedente, proposta, empenho e pago sem saldo negativo',()=>{
 const rows=[
  row('siop','43600006-PROG-DOT-11111111000111',{beneficiary:'11111111000111',budgetProgrammingCode:'PROG',budgetClassificationCode:'DOT',budgetAmount:430000,beneficiaryAmount:430000,committed:430000}),
  row('siop','43600006-PROG-DOT-22222222000122',{beneficiary:'22222222000122',budgetProgrammingCode:'PROG',budgetClassificationCode:'DOT',budgetAmount:430000,beneficiaryAmount:200000,committed:0}),
  row('parcerias','beneficiary-1',{beneficiaryDocument:'11111111000111',beneficiaryAmount:430000,objectStage:'indication',status:'Beneficiário vinculado à emenda e ao programa'}),
  row('parcerias','beneficiary-2',{beneficiaryDocument:'22222222000122',beneficiaryAmount:200000,objectStage:'indication',status:'Beneficiário vinculado à emenda e ao programa'}),
  row('parcerias','distribution-9',{proposalId:'9',objectStage:'proposal',status:'Distribuição de recurso à proposta',amount:430000,amendmentAttributedAmount:430000}),
  row('parcerias','proposal-9',{proposalId:'9',objectStage:'proposal',status:'Em análise',amount:900000,amendmentAttributedAmount:null}),
  row('transparencia','summary',{committed:430000,paid:0,remainsPaid:0}),
 ];
 const result=projectAmendmentFinancials(amendment,rows,coverage({siop:'ok',parcerias:'ok',transparencia:'ok'}));
 assert.deepEqual(Object.fromEntries(Object.entries(result.metrics).map(([key,value])=>[key,value.amount])),{
  budget:430000,indications:630000,proposals:430000,committed:430000,paidInYear:0,remainsPaid:0,paid:0,withoutCommitment:0,withoutIndication:0,excessIndication:200000,indicatedNotCommitted:200000,
 });
 assert.equal(result.paidIncludesRemains,true);
 assert.match(result.reconciliationAlert,/não representa recurso disponível/);
 assert.equal(result.metrics.budget.included.length,1);
 assert.equal(result.metrics.budget.excluded.length,1);
 assert.ok(result.metrics.indications.excluded.length>=2,'registros coincidentes entre fontes precisam ser deduplicados');
 assert.ok(result.metrics.proposals.excluded.some(item=>/global|não atribuído/i.test(item.reason)));
});

test('ausência monetária permanece nula e não libera cálculos derivados',()=>{
 const result=projectAmendmentFinancials(amendment,[row('siop','missing',{budgetAmount:null,beneficiaryAmount:null})],coverage({siop:'ok'}));
 for(const key of ['budget','indications','withoutCommitment','withoutIndication','excessIndication','indicatedNotCommitted'])assert.equal(result.metrics[key].amount,null,key);
 assert.notEqual(result.metrics.budget.coverage,'confirmed');
});

test('dotação repetida por beneficiário conta uma vez e classificações diferentes são somadas',()=>{
 const rows=[
  row('siop','a',{budgetProgrammingCode:'P1',budgetClassificationCode:'D1',budgetAmount:100,beneficiary:'1'}),
  row('siop','b',{budgetProgrammingCode:'P1',budgetClassificationCode:'D1',budgetAmount:100,beneficiary:'2'}),
  row('siop','c',{budgetProgrammingCode:'P1',budgetClassificationCode:'D2',budgetAmount:50,beneficiary:'1'}),
 ];
 const metric=projectAmendmentFinancials(amendment,rows,coverage({siop:'ok'})).metrics.budget;
 assert.equal(metric.amount,150);assert.equal(metric.included.length,2);assert.equal(metric.excluded.length,1);
});

test('proposta usa somente valor atribuído à emenda e deduplica a mesma proposta',()=>{
 const rows=[
  row('parcerias','distribution',{proposalId:'7',objectStage:'proposal',status:'Distribuição de recurso à proposta',amount:430,amendmentAttributedAmount:430}),
  row('parcerias','proposal',{proposalId:'7',objectStage:'proposal',status:'Aprovada',amount:1000,amendmentAttributedAmount:null}),
  row('parcerias','distribution-copy',{proposalId:'7',objectStage:'proposal',status:'Distribuição de recurso à proposta',amount:430,amendmentAttributedAmount:430}),
 ];
 const metric=projectAmendmentFinancials(amendment,rows,coverage({parcerias:'ok'})).metrics.proposals;
 assert.equal(metric.amount,430);assert.equal(metric.included.length,1);assert.equal(metric.excluded.length,2);
});

test('a mesma proposta publicada por duas fontes não é somada duas vezes',()=>{
 const rows=[
  row('parcerias','distribution',{proposalId:'9001',objectStage:'proposal',status:'Distribuição de recurso à proposta',amount:250,amendmentAttributedAmount:250}),
  row('investsus-fns','fns',{proposalId:'9001',objectStage:'proposal',status:'Proposta Paga',amount:250,amendmentAttributedAmount:250}),
 ];
 const metric=projectAmendmentFinancials(amendment,rows,coverage({parcerias:'ok','investsus-fns':'partial'})).metrics.proposals;
 assert.equal(metric.amount,250);assert.equal(metric.included.length,1);assert.equal(metric.excluded.length,1);
});

test('classificação de vigência é explícita para as fontes integradas',()=>{
 assert.equal(classifyProposalSituation('transferegov','Plano de ação autorizado','proposal'),'current');
 assert.equal(classifyProposalSituation('parcerias','Proposta cancelada','proposal'),'not_current');
 assert.equal(classifyProposalSituation('investsus-fns','Proposta Paga','proposal'),'current');
 assert.equal(classifyProposalSituation('investsus-fns','Situação da proposta não informada','proposal'),'unknown');
 assert.equal(classifyProposalSituation('parcerias','Situação inédita','proposal'),'unknown');
 assert.equal(classifyProposalSituation('parcerias','Aprovada','instrument'),'not_applicable');
});

test('Pago inclui restos pagos e exige as duas parcelas confirmadas',()=>{
 const complete=projectAmendmentFinancials(amendment,[row('transparencia','summary',{paid:20,remainsPaid:30})],coverage({transparencia:'ok'}));
 assert.equal(complete.metrics.paid.amount,50);
 const incomplete=projectAmendmentFinancials(amendment,[row('transparencia','summary',{paid:20,remainsPaid:null})],coverage({transparencia:'ok'}));
 assert.equal(incomplete.metrics.paid.amount,null);assert.equal(incomplete.metrics.paid.coverage,'partial');
});

test('datas divergentes são preservadas na memória sem inferir causa temporal',()=>{
 const result=projectAmendmentFinancials(amendment,[
  row('siop','budget',{budgetProgrammingCode:'P',budgetClassificationCode:'D',budgetAmount:100,sourcePublishedAt:'2026-11-20T00:00:00Z'}),
  row('transparencia','summary',{committed:80,paid:0,remainsPaid:0,sourcePublishedAt:'2026-11-22T00:00:00Z'}),
 ],coverage({siop:'ok',transparencia:'ok'}));
 assert.equal(result.metrics.withoutCommitment.amount,20);
 assert.deepEqual(new Set(result.metrics.withoutCommitment.included.map(item=>item.snapshotAt)),new Set(['2026-11-20T00:00:00Z','2026-11-22T00:00:00Z']));
 assert.equal(result.reconciliationAlert,null);
});

test('falha parcial preserva o valor conhecido, mas bloqueia o saldo derivado',()=>{
 const result=projectAmendmentFinancials(amendment,[
  row('siop','budget',{budgetProgrammingCode:'P',budgetClassificationCode:'D',budgetAmount:100}),
  row('transparencia','old-summary',{committed:80,paid:0,remainsPaid:0}),
 ],coverage({siop:'ok',transparencia:'error'}));
 assert.equal(result.metrics.committed.amount,80);assert.equal(result.metrics.committed.coverage,'partial');
 assert.equal(result.metrics.withoutCommitment.amount,null);assert.equal(result.metrics.withoutCommitment.coverage,'partial');
});

test('duplicação entre totais de execução não soma e divergência vira conflito',()=>{
 const duplicate=projectAmendmentFinancials(amendment,[row('transparencia','a',{committed:50}),row('transparencia','b',{committed:50})],coverage({transparencia:'ok'}));
 assert.equal(duplicate.metrics.committed.amount,50);assert.equal(duplicate.metrics.committed.excluded.length,1);
 const conflict=projectAmendmentFinancials(amendment,[row('transparencia','a',{committed:50}),row('transparencia','b',{committed:60})],coverage({transparencia:'ok'}));
 assert.equal(conflict.metrics.committed.amount,null);assert.equal(conflict.metrics.committed.coverage,'conflict');
});
