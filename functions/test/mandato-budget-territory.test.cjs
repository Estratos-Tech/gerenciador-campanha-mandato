const {test}=require('node:test');
const assert=require('node:assert/strict');
const {projectMandatoBudgetSummary,combineMandatoBudgetSummaries}=require('../lib/mandato-budget-summary');
const {projectAmendmentFinancials}=require('../lib/amendment-financial-projection');
const {projectStateFinancials,stateFinancialSummaries}=require('../lib/amendment-state-financials');
const scope={year:2026,authorCode:'9999'},code=(i,year=2026)=>`${year}9999${String(i).padStart(4,'0')}`;
const coverage=[{source:'siop',status:'ok'},{source:'transparencia',status:'ok'}];
const raw=(amendment,id,extra={})=>({source:'siop',id,amendment,year:Number(amendment.slice(0,4)),
 beneficiaryDocument:'00000000000001',beneficiary:'',beneficiaryAmount:100,committed:70,
 budgetAmount:9999,budgetProgrammingCode:'p',budgetClassificationCode:'c',
 municipality:'Cidade Sintética',uf:'RO',status:'Indicada',date:'',amount:null,payment:false,detail:'',...extra});
const entry=(amendment,records,context=records)=>({amendment,
 financial:projectAmendmentFinancials(amendment,records,coverage),
 stateFinancials:stateFinancialSummaries(projectStateFinancials(amendment,context,coverage))});
const metric=(territory,uf,key)=>territory.states.find(item=>item.uf===uf).metrics.find(item=>item.key===key);

test('C05 agrega parcelas territoriais deduplicadas em centavos e separa totais globais',()=>{
 const a=code(1),b=code(2);
 const first=[raw(a,'one',{beneficiaryAmount:0.1,committed:0}),raw(a,'copy',{beneficiaryAmount:0.1,committed:0}),
  raw(a,'portal',{source:'transparencia',beneficiaryAmount:undefined,committed:undefined,paid:999,remainsPaid:0})];
 const second=[raw(b,'two',{beneficiaryAmount:0.2,committed:0})];
 const summary=projectMandatoBudgetSummary(scope,[entry(a,first),entry(b,second)],true);
 const territory=summary.territory;
 assert.equal(territory.basis,'MUNICIPAL_PARCELS');
 assert.equal(territory.amendments,2);
 assert.equal(territory.withoutStateProjection,0);
 assert.equal(territory.states[0].amendments,2);
 assert.equal(metric(territory,'RO','indications').knownAmount,0.3);
 assert.equal(metric(territory,'RO','indications').amount,null);
 assert.equal(metric(territory,'RO','indications').coverage,'partial');
 assert.equal(metric(territory,'RO','committed').knownAmount,0);
 assert.equal(metric(territory,'RO','paid').knownAmount,null);
 assert.equal(summary.metrics.find(item=>item.key==='paid').knownAmount,999);
 assert.deepEqual(territory.states[0].contributions.map(item=>item.amendment),[a,b]);
});

test('C05 conserva emendas com várias UFs, registros somente estaduais e ausência de projeção',()=>{
 const a=code(1),b=code(2),c=code(3);
 const records=[raw(a,'ro'),raw(a,'sc',{uf:'SC',beneficiaryDocument:'00000000000002',
  budgetClassificationCode:'d',beneficiaryAmount:200,committed:100})];
 const ufOnly=[raw(b,'only-uf',{municipality:undefined,beneficiaryAmount:50})];
 const territory=projectMandatoBudgetSummary(scope,[entry(a,records),entry(b,ufOnly),{amendment:c}],false).territory;
 assert.equal(territory.scopeComplete,false);
 assert.equal(territory.amendments,3);
 assert.equal(territory.withoutStateProjection,1);
 assert.deepEqual(territory.states.map(state=>state.uf),['RO','SC']);
 assert.equal(territory.states[0].amendments,2);
 assert.equal(territory.states[1].amendments,1);
 assert.equal(territory.states[0].ufOnlyRecords,1);
 assert.equal(metric(territory,'RO','indications').knownAmount,100);
 assert.equal(metric(territory,'SC','indications').knownAmount,200);
 assert.ok(territory.states.every(state=>state.metrics.every(item=>item.amount===null)));
});

test('C05 mantém conflitos territoriais, parcelas conhecidas e OB compartilhada excluída',()=>{
 const a=code(1),b=code(2);
 const ambiguous=[raw(a,'one'),raw(a,'conflicting',{uf:'SC'})];
 const good=[raw(b,'good',{beneficiaryAmount:-0.2,committed:0})];
 const territory=projectMandatoBudgetSummary(scope,[entry(a,ambiguous),entry(b,good)],true).territory;
 assert.equal(metric(territory,'RO','indications').coverage,'conflict');
 assert.equal(metric(territory,'RO','indications').knownAmount,-0.2);
 assert.ok(metric(territory,'RO','indications').conflicts>0);
 assert.equal(metric(territory,'SC','indications').knownAmount,null);
 const shared=[a,b].map(amendment=>raw(amendment,`ob-${amendment}`,{source:'fnas',
  operationKind:'fund_transfer',beneficiaryRole:'fund_recipient',beneficiaryAmount:undefined,
  amount:100,proposalId:'program',instrumentId:'2026OB000001',expenseGroup:'3'}));
 const blocked=projectMandatoBudgetSummary(scope,shared.map(row=>entry(row.amendment,[row],shared)),true).territory;
 assert.equal(metric(blocked,'RO','paid').knownAmount,null);
});

test('C05 consolida parcelas de vários exercícios e conserva cobertura parcial',()=>{
 const a=code(1),b=code(1,2025);
 const now=projectMandatoBudgetSummary(scope,[entry(a,[raw(a,'now',{beneficiaryAmount:0.1})])],true);
 const old=projectMandatoBudgetSummary({...scope,year:2025},[entry(b,[raw(b,'old',{beneficiaryAmount:0.2})])],true);
 const combined=combineMandatoBudgetSummaries([old,now],[2024,2025,2026]);
 assert.equal(metric(combined.territory,'RO','indications').knownAmount,0.3);
 assert.equal(metric(combined.territory,'RO','indications').amount,null);
 assert.equal(combined.territory.scopeComplete,false);
 assert.equal(combined.territory.amendments,2);
 assert.equal(combined.territory.states[0].contributions.length,2);
 assert.deepEqual(combined.unavailableYears,[2024]);
 assert.deepEqual(projectMandatoBudgetSummary(scope,[],false).territory.states,[]);
});

test('C05 recusa projeções estaduais duplicadas, incompatíveis e subtotais sem precisão segura',()=>{
 const a=code(1),records=[raw(a,'one')],original=entry(a,records),projection=original.stateFinancials[0];
 for(const states of [[projection,projection],[{...projection,uf:'XX'}],[{...projection,version:2}]]){
  assert.throws(()=>projectMandatoBudgetSummary(scope,[{...original,stateFinancials:states}],true),/Projeção estadual/);
 }
 const huge={...projection,metrics:{...projection.metrics,indications:{...projection.metrics.indications,amount:Number.MAX_SAFE_INTEGER}}};
 assert.throws(()=>projectMandatoBudgetSummary(scope,[{...original,stateFinancials:[huge]}],true),/precisão/);
});
