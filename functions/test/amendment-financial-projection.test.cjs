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

test('repasses FNAS vinculados por programação não entram em Propostas vigentes nem Pago da emenda',()=>{
 const result=projectAmendmentFinancials(amendment,[
  row('fnas','ob-1',{operationKind:'fund_transfer',proposalId:'110001520260001',amount:50000,paid:null,coverageStatus:'partial'}),
  row('fnas','ob-2',{operationKind:'fund_transfer',proposalId:'110001520260001',amount:50000,paid:null,coverageStatus:'partial'}),
  row('transparencia','summary',{paid:0,remainsPaid:0}),
 ],coverage({fnas:'partial',transparencia:'ok'}));
 assert.equal(result.metrics.proposals.amount,null);
 assert.equal(result.metrics.paid.amount,0);
 assert.equal(result.metrics.paid.coverage,'confirmed');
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

test('202643600012 preserva custeio e investimento do mesmo beneficiário e valor',()=>{
 const code='202643600012';
 const records=[
  row('siop','43600012-P-3341.6-A',{amendment:code,beneficiary:'11111111000111',expenseGroup:'3',budgetAmount:3410000,beneficiaryAmount:200000}),
  row('siop','43600012-P-4441.6-A',{amendment:code,beneficiary:'11111111000111',expenseGroup:'4',budgetAmount:850000,beneficiaryAmount:200000}),
  row('siop','43600012-P-3341.6-B',{amendment:code,beneficiary:'22222222000122',expenseGroup:'3',budgetAmount:3410000,beneficiaryAmount:3210000}),
  row('siop','43600012-P-4441.6-B',{amendment:code,beneficiary:'22222222000122',expenseGroup:'4',budgetAmount:850000,beneficiaryAmount:650000}),
  row('transparencia','total',{amendment:code,committed:3910000,paid:0,remainsPaid:0}),
 ];
 const metrics=projectAmendmentFinancials(code,records,coverage({siop:'ok',transparencia:'ok',fnas:'not_connected',parcerias:'never_checked'})).metrics;
 for(const [key,value] of Object.entries({budget:4260000,indications:4260000,committed:3910000,withoutIndication:0,indicatedNotCommitted:350000,excessIndication:0})){
  assert.equal(metrics[key].amount,value,key);assert.equal(metrics[key].coverage,'confirmed',key);
 }
});
test('202643600012 não soma indicação divergente de Parcerias ao SIOP vigente',()=>{
 const code='202643600012';
 const records=[
  row('siop','gnd3',{amendment:code,beneficiary:'18919260000120',budgetProgrammingCode:'219G',budgetClassificationCode:'3341',expenseGroup:'3',budgetAmount:700000,beneficiaryAmount:700000}),
  row('siop','gnd4',{amendment:code,beneficiary:'18919260000120',budgetProgrammingCode:'219G',budgetClassificationCode:'4441',expenseGroup:'4',budgetAmount:250000,beneficiaryAmount:250000}),
  row('parcerias','old-program',{amendment:code,beneficiaryDocument:'18919260000120',transferProgramId:'historic',beneficiaryAmount:400000}),
  row('parcerias','matching-program',{amendment:code,beneficiaryDocument:'18919260000120',transferProgramId:'current',beneficiaryAmount:700000}),
  row('transparencia','total',{amendment:code,committed:700000,paid:0,remainsPaid:0}),
 ];
 const metrics=projectAmendmentFinancials(code,records,coverage({siop:'ok',parcerias:'ok',transparencia:'ok'})).metrics;
 assert.equal(metrics.budget.amount,950000);
 assert.equal(metrics.indications.amount,null);
 assert.equal(metrics.indications.coverage,'conflict');
 assert.equal(metrics.indications.included.reduce((sum,item)=>sum+item.value,0),950000);
 assert.match(metrics.indications.excluded.find(item=>item.source==='parcerias'&&item.value===400000).reason,/sem correspondência segura/);
 for(const key of ['withoutIndication','excessIndication','indicatedNotCommitted']){
  assert.equal(metrics[key].amount,null,key);
  assert.equal(metrics[key].coverage,'conflict',key);
 }
});
test('beneficiário só em Parcerias não vira indicação adicional confirmada',()=>{
 const records=[
  row('siop','published',{beneficiary:'11111111000111',beneficiaryAmount:430000,budgetProgrammingCode:'P',budgetClassificationCode:'D',budgetAmount:430000}),
  row('parcerias','extra',{beneficiaryDocument:'22222222000122',beneficiaryAmount:200000}),
 ];
 const metrics=projectAmendmentFinancials(amendment,records,coverage({siop:'ok',parcerias:'ok'})).metrics;
 assert.equal(metrics.indications.coverage,'conflict');
 assert.equal(metrics.excessIndication.amount,null);
 assert.equal(metrics.excessIndication.coverage,'conflict');
});
test('sem SIOP, valor de Parcerias é parcial e não confirma excesso nem zero',()=>{
 const metrics=projectAmendmentFinancials(amendment,[
  row('parcerias','fallback',{beneficiaryDocument:'22222222000122',beneficiaryAmount:200000,transferProgramId:'123'}),
 ],coverage({siop:'error',parcerias:'ok'})).metrics;
 assert.equal(metrics.indications.amount,200000);
 assert.equal(metrics.indications.coverage,'partial');
 assert.equal(metrics.excessIndication.amount,null);
});
test('202643600006 não importa indicação adicional do relatório histórico',()=>{
 const metrics=projectAmendmentFinancials(amendment,[row('siop','43600006-P-D-A',{beneficiary:'11111111000111',budgetAmount:430000,beneficiaryAmount:430000})],coverage({siop:'ok'})).metrics;
 assert.equal(metrics.indications.amount,430000);assert.equal(metrics.excessIndication.amount,0);
});
test('202643600006 reconhece R$ 200 mil distintos no vínculo oficial de Discricionárias',()=>{
 const rows=[
  row('siop','budget',{beneficiary:'11455394000199',budgetProgrammingCode:'21FR',budgetClassificationCode:'3350',budgetAmount:430000,beneficiaryAmount:200000}),
  row('siop','other',{beneficiary:'10931619000173',budgetProgrammingCode:'21FR',budgetClassificationCode:'3350',budgetAmount:430000,beneficiaryAmount:130000}),
  row('siop','third',{beneficiary:'48555775013480',budgetProgrammingCode:'21FR',budgetClassificationCode:'3350',budgetAmount:430000,beneficiaryAmount:100000}),
  row('discricionarias','discr-ind-202643600006-5500020260005-15862741000159',{objectStage:'indication',beneficiaryDocument:'15862741000159',transferProgramId:'5500020260005',amount:200000}),
  row('transparencia','total',{committed:430000,paid:0,remainsPaid:0}),
 ];
 const metrics=projectAmendmentFinancials(amendment,rows,coverage({siop:'ok',discricionarias:'ok',transparencia:'ok'})).metrics;
 assert.equal(metrics.indications.amount,630000);
 assert.equal(metrics.indications.coverage,'confirmed');
 assert.equal(metrics.excessIndication.amount,200000);
 assert.equal(metrics.indicatedNotCommitted.amount,200000);
 assert.ok(metrics.indications.included.some(item=>item.source==='discricionarias'&&item.value===200000));
});
test('indicação de Discricionárias já publicada pelo SIOP não duplica o total',()=>{
 const rows=[
  row('siop','budget',{beneficiary:'63762041000135',budgetProgrammingCode:'0E53',budgetClassificationCode:'3350',budgetAmount:432187,beneficiaryAmount:432187}),
  row('discricionarias','same',{objectStage:'indication',beneficiaryDocument:'63762041000135',transferProgramId:'2629820260001',amount:432187}),
 ];
 const metric=projectAmendmentFinancials(amendment,rows,coverage({siop:'ok',discricionarias:'ok'})).metrics.indications;
 assert.equal(metric.amount,432187);
 assert.equal(metric.coverage,'confirmed');
 assert.ok(metric.excluded.some(item=>item.source==='discricionarias'&&/não somados novamente/.test(item.reason)));
});
test('FNAS corrobora indicação SIOP por CNPJ e valor sem somar Parcerias divergentes',()=>{
 const code='202643600012',common={amendment:code,beneficiaryDocument:'18919260000120'};
 const rows=[
  row('siop','gnd3',{...common,beneficiary:'18919260000120',budgetProgrammingCode:'219G',budgetClassificationCode:'3341',expenseGroup:'3',budgetAmount:700000,beneficiaryAmount:700000}),
  row('siop','gnd4',{...common,beneficiary:'18919260000120',budgetProgrammingCode:'219G',budgetClassificationCode:'4441',expenseGroup:'4',budgetAmount:250000,beneficiaryAmount:250000}),
  row('fnas','ob',{...common,operationKind:'fund_transfer',amount:700000}),
  row('fnas','pending',{...common,operationKind:'fund_programming',amount:250000}),
  row('parcerias','old',{...common,beneficiaryAmount:1100000}),
 ];
 const partial=projectAmendmentFinancials(code,rows,coverage({siop:'ok',parcerias:'ok',fnas:'partial'})).metrics;
 assert.equal(partial.indications.amount,950000);
 assert.equal(partial.indications.coverage,'partial');
 assert.equal(partial.excessIndication.amount,null);
 assert.ok(partial.indications.excluded.some(item=>item.source==='parcerias'&&/FNAS corrobora/.test(item.reason)));
 const complete=projectAmendmentFinancials(code,rows,coverage({siop:'ok',parcerias:'ok',fnas:'ok'})).metrics;
 assert.equal(complete.indications.coverage,'confirmed');
 assert.equal(complete.excessIndication.amount,0);
});
test('distribuição histórica não torna vigente uma proposta cancelada',()=>{
 const metrics=projectAmendmentFinancials(amendment,[row('parcerias','distribuicao-1',{proposalId:'1',objectStage:'proposal',status:'Distribuição de recurso à proposta',amendmentAttributedAmount:200}),row('parcerias','proposta-1',{proposalId:'1',objectStage:'proposal',status:'Cancelada'})],coverage({parcerias:'ok'})).metrics;
 assert.equal(metrics.proposals.amount,null);
});

test('indicação externa sem classificação não é somada quando há dois vínculos possíveis',()=>{
 const rows=[row('siop','x-P-D3-A',{expenseGroup:'3',beneficiary:'11111111000111',beneficiaryAmount:200}),row('siop','x-P-D4-A',{expenseGroup:'4',beneficiary:'11111111000111',beneficiaryAmount:200}),row('parcerias','external',{beneficiaryDocument:'11111111000111',beneficiaryAmount:200})];
 const metric=projectAmendmentFinancials(amendment,rows,coverage({siop:'ok',parcerias:'ok'})).metrics.indications;
 assert.equal(metric.amount,null);assert.equal(metric.coverage,'conflict');
});

test('usa o estado do plano de trabalho e mantém fora da soma o plano de ação impedido',()=>{
  const plans=['CIENTE','IMPEDIDO'].map((status,index)=>row('transferegov','pa-'+index,{
    operationKind:'action_plan',objectStage:'proposal',proposalNumber:'P'+index,
    status,workPlanStatus:'Aprovado',amount:100,
  }));
  const metric=projectAmendmentFinancials(amendment,plans,coverage({transferegov:'ok'})).metrics.proposals;
  assert.equal(metric.amount,100);
  assert.equal(metric.included.length,1);
});
