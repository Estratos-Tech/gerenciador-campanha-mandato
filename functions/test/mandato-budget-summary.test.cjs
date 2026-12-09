const {test}=require('node:test');
const assert=require('node:assert/strict');
const {projectMandatoBudgetSummary,combineMandatoBudgetSummaries}=require('../lib/mandato-budget-summary');
const {projectAmendmentFinancials}=require('../lib/amendment-financial-projection');
const scope={year:2026,authorCode:'9999'};
const code=i=>`20269999${String(i).padStart(4,'0')}`;
const metric=(amount,coverage='confirmed')=>({amount,coverage,formula:'sintética',included:[],excluded:[]});
const row=(i,metrics)=>({amendment:code(i),financial:{amendment:code(i),metrics}});
const find=(result,key)=>result.metrics.find(item=>item.key===key);

test('C05 soma centavos, preserva zero e separa total completo de subtotal conhecido',()=>{
  const rows=[row(1,{budget:metric(0.1),paid:metric(0)}),row(2,{budget:metric(0.2),paid:metric(null,'unavailable')})];
  const result=projectMandatoBudgetSummary(scope,rows,true);
  assert.equal(find(result,'budget').amount,0.3);
  assert.equal(find(result,'budget').coverage,'confirmed');
  assert.equal(find(result,'paid').amount,null);
  assert.equal(find(result,'paid').knownAmount,0);
  assert.equal(find(result,'paid').coverage,'partial');
  assert.deepEqual(find(result,'paid').counts,{confirmed:1,partial:0,unavailable:1,conflict:0});
  const incomplete=projectMandatoBudgetSummary(scope,rows,false);
  assert.equal(find(incomplete,'budget').amount,null);
  assert.equal(find(incomplete,'budget').knownAmount,0.3);
});

test('C05 preserva ajustes e lacunas sem transformar conflito ou falta de retrato em zero',()=>{
  const result=projectMandatoBudgetSummary(scope,[
    row(1,{budget:metric(-0.1),committed:metric(100,'partial')}),
    row(2,{budget:metric(0.3),committed:metric(null,'conflict')}),
  ],true);
  assert.equal(find(result,'budget').amount,0.2);
  assert.equal(find(result,'committed').coverage,'conflict');
  assert.equal(find(result,'committed').knownAmount,null);
  assert.equal(find(result,'settled').coverage,'unavailable');
  assert.equal(find(result,'settled').amount,null);
  const empty=projectMandatoBudgetSummary(scope,[],false);
  assert.ok(empty.metrics.every(item=>item.amount===null&&item.knownAmount===null));
});

test('C05 agrega projeções canônicas sem somar novamente componentes do pago ou alternativas de fonte',()=>{
  const amendment=code(1);
  const raw=(source,id,extra)=>({source,id,amendment,year:2026,beneficiary:'',status:'',date:'',amount:null,payment:false,detail:'',...extra});
  const financial=projectAmendmentFinancials(amendment,[
    raw('transparencia','resumo',{committed:20,paid:10,remainsPaid:5}),
    raw('siop','programa',{committed:20,budgetAmount:100,budgetProgrammingCode:'p',budgetClassificationCode:'c'}),
  ],[{source:'siop',status:'ok'},{source:'transparencia',status:'ok'}]);
  const result=projectMandatoBudgetSummary(scope,[{amendment,financial}],true);
  assert.equal(find(result,'paid').amount,financial.metrics.paid.amount);
  assert.equal(find(result,'paid').amount,15);
  assert.equal(find(result,'paidInYear').amount,10);
  assert.equal(find(result,'remainsPaid').amount,5);
  assert.equal(find(result,'committed').amount,20);
  assert.deepEqual(find(result,'paid').contributions,[{amendment,coverage:'confirmed',amount:15}]);
});

test('C05 recusa recortes divergentes, duplicações e valores fora da precisão segura',()=>{
  const entry=row(1,{budget:metric(1)});
  for(const rows of [[entry,entry],[{...entry,amendment:'202588880001'}],
    [{...entry,financial:{...entry.financial,amendment:code(2)}}]]){
    assert.throws(()=>projectMandatoBudgetSummary(scope,rows,true));
  }
  assert.throws(()=>projectMandatoBudgetSummary(scope,[row(1,{budget:metric(Number.MAX_SAFE_INTEGER)})],true));
  assert.equal(find(projectMandatoBudgetSummary(scope,[row(1,{budget:metric(Infinity)})],true),'budget').amount,null);
  assert.equal(projectMandatoBudgetSummary({year:2026,authorCode:'12345678'},[{amendment:'202612345678'}],true).amendments,1);
});

test('C05 classifica cinco faixas exclusivas e conserva o pagamento conhecido em uma emenda com conflito',()=>{
  const result=projectMandatoBudgetSummary(scope,[
    row(1,{paid:metric(10),budget:metric(null,'conflict')}),
    row(2,{paid:metric(10),committed:metric(30),budget:metric(100)}),
    row(3,{paid:metric(0),committed:metric(30),budget:metric(100)}),
    row(4,{paid:metric(0),committed:metric(0),budget:metric(100)}),
    row(5,{paid:metric(0),committed:metric(0),budget:metric(0)}),
  ],true);
  assert.deepEqual(result.bands.precedence,['conflict','paid','committed_unpaid','budget_uncommitted','unconfirmed']);
  assert.deepEqual(result.bands.counts,{conflict:1,paid:1,committed_unpaid:1,budget_uncommitted:1,unconfirmed:1});
  assert.equal(Object.values(result.bands.counts).reduce((sum,count)=>sum+count,0),result.amendments);
  assert.equal(result.bands.assignments.length,result.amendments);
  assert.equal(result.bands.assignments[0].hasPositivePaidAmount,true);
  assert.deepEqual(result.bands.assignments[0].metricConflicts,['budget']);
  assert.equal(find(result,'paid').amount,20);
});

test('C05 exige zero confirmado para faixas sem execução e preserva lacunas, ajustes e conflitos cadastrais registrados',()=>{
  const rows=[
    row(1,{paid:metric(null,'unavailable'),committed:metric(100),budget:metric(200)}),
    row(2,{paid:metric(0,'partial'),committed:metric(100),budget:metric(200)}),
    row(3,{paid:metric(0),committed:metric(null,'unavailable'),budget:metric(200)}),
    row(4,{paid:metric(-5),committed:metric(100),budget:metric(200)}),
    {...row(5,{paid:metric(20)}),conflicts:[{amendment:code(5),id:'reconciliation-synthetic'}]},
    {...row(6,{paid:metric(20)}),conflicts:[{amendment:code(5),id:'other-amendment'}]},
  ];
  const {bands}=projectMandatoBudgetSummary(scope,rows,false);
  assert.deepEqual(bands.counts,{conflict:1,paid:1,committed_unpaid:0,budget_uncommitted:0,unconfirmed:4});
  assert.deepEqual(bands.assignments[4].conflictIds,['reconciliation-synthetic']);
  assert.deepEqual(bands.assignments[5].conflictIds,[]);
  assert.equal(bands.assignments[0].hasPositivePaidAmount,null);
  const empty=projectMandatoBudgetSummary(scope,[],false).bands;
  assert.ok(Object.values(empty.counts).every(count=>count===0));
  assert.deepEqual(empty.assignments,[]);
});

test('funil usa pares confirmados e mantém taxas acima de 100% e zero confirmado',()=>{
  const {funnel}=projectMandatoBudgetSummary(scope,[
    row(1,{budget:metric(100),indications:metric(120),committed:metric(60),paid:metric(0)}),
  ],true);
  assert.deepEqual(funnel.comparisons.map(item=>item.ratePercent),[120,50,0]);
  assert.ok(funnel.comparisons.every(item=>item.reason==='CALCULATED'));
  assert.equal(funnel.stages.find(item=>item.key==='settled').amount,null);
  const zero=projectMandatoBudgetSummary(scope,[row(1,{budget:metric(0),indications:metric(0)})],true);
  assert.equal(zero.funnel.comparisons[0].ratePercent,null);
  assert.equal(zero.funnel.comparisons[0].reason,'NO_POSITIVE_BASE');
});

test('funil impede taxa com populações diferentes e informa a base comparável',()=>{
  const {funnel}=projectMandatoBudgetSummary(scope,[
    row(1,{budget:metric(100),indications:metric(50)}),
    row(2,{budget:metric(null,'unavailable'),indications:metric(100)}),
  ],true);
  assert.deepEqual(funnel.comparisons[0],{
    base:'budget',key:'indications',amendments:[code(1)],total:2,
    numerator:50,denominator:100,ratePercent:null,reason:'INCOMPLETE_COVERAGE',
  });
  const missing=projectMandatoBudgetSummary(scope,[],false).funnel.comparisons[0];
  assert.equal(missing.ratePercent,null);
  assert.equal(missing.numerator,null);
  assert.equal(missing.reason,'NO_COMPARABLE_AMENDMENTS');
  const incomplete=projectMandatoBudgetSummary(scope,[row(1,{budget:metric(100),indications:metric(50)})],false);
  assert.equal(incomplete.funnel.comparisons[0].reason,'INCOMPLETE_COVERAGE');
});

test('consolidado de exercícios recalcula taxas pelas bases e preserva lacunas de anos inteiros',()=>{
  const a=projectMandatoBudgetSummary(scope,[row(1,{committed:metric(50),paid:metric(20)})],true);
  const oldCode='202599990001';
  const b=projectMandatoBudgetSummary({year:2025,authorCode:'9999'},[
    {amendment:oldCode,financial:{amendment:oldCode,metrics:{committed:metric(100),paid:metric(90)}}},
  ],true);
  const combined=combineMandatoBudgetSummaries([b,a],[2025,2026]);
  assert.equal(find(combined,'paid').amount,110);
  assert.equal(combined.funnel.comparisons.find(item=>item.key==='paid').ratePercent,73.33);
  assert.equal(combined.amendments,2);
  assert.deepEqual(combined.years,[2025,2026]);
  assert.equal(Object.values(combined.bands.counts).reduce((sum,count)=>sum+count,0),2);
  assert.deepEqual(combined.yearComparisons[0],{
    previousYear:2025,year:2026,previousAmendments:1,currentAmendments:1,
    metrics:[
      ...['budget','indications'].map(key=>({key,previousAmount:null,currentAmount:null,amountChange:null,
        changePercent:null,reason:'INCOMPLETE_COVERAGE'})),
      {key:'committed',previousAmount:100,currentAmount:50,amountChange:-50,changePercent:-50,reason:'CALCULATED'},
      {key:'settled',previousAmount:null,currentAmount:null,amountChange:null,changePercent:null,reason:'INCOMPLETE_COVERAGE'},
      {key:'paid',previousAmount:90,currentAmount:20,amountChange:-70,changePercent:-77.78,reason:'CALCULATED'},
    ],
  });
  const partial=combineMandatoBudgetSummaries([b,a],[2024,2025,2026]);
  assert.deepEqual(partial.unavailableYears,[2024]);
  assert.equal(partial.scopeComplete,false);
  assert.equal(find(partial,'paid').amount,null);
  assert.equal(find(partial,'paid').knownAmount,110);
  assert.equal(partial.funnel.comparisons.find(item=>item.key==='paid').ratePercent,null);
  assert.ok(partial.yearComparisons[0].metrics.every(item=>item.reason==='MISSING_EXERCISE'&&item.amountChange===null));
  assert.deepEqual(partial.yearComparisons[1],combined.yearComparisons[0]);
  assert.throws(()=>combineMandatoBudgetSummaries([a,a],[2026]));
});

test('comparativo anual ordena exercícios selecionados e calcula centavos, crescimento e base não positiva',()=>{
  const annual=(year,paid)=>{
    const amendment=`${year}99990001`;
    return projectMandatoBudgetSummary({year,authorCode:'9999'},[
      {amendment,financial:{amendment,metrics:{paid:metric(paid)}}},
    ],true);
  };
  const compare=(before,after)=>combineMandatoBudgetSummaries([annual(2026,after),annual(2024,before)],
    [2026,2024]).yearComparisons[0];
  const cents=compare(0.1,0.3);
  assert.equal(cents.previousYear,2024);
  assert.equal(cents.year,2026);
  assert.deepEqual(cents.metrics.find(item=>item.key==='paid'),
    {key:'paid',previousAmount:0.1,currentAmount:0.3,amountChange:0.2,changePercent:200,reason:'CALCULATED'});
  for(const base of [0,-10]){
    const paid=compare(base,20).metrics.find(item=>item.key==='paid');
    assert.equal(paid.amountChange,20-base);
    assert.equal(paid.changePercent,null);
    assert.equal(paid.reason,'NO_POSITIVE_BASE');
  }
  assert.equal(compare(10,-5).metrics.find(item=>item.key==='paid').changePercent,-150);
  assert.deepEqual(combineMandatoBudgetSummaries([annual(2026,20)],[2026]).yearComparisons,[]);
});

test('comparativo anual recusa diferenças em lacunas, conflitos e precisão insegura',()=>{
  const annual=(year,amount,coverage='confirmed',complete=true)=>{
    const amendment=`${year}99990001`;
    return projectMandatoBudgetSummary({year,authorCode:'9999'},[
      {amendment,financial:{amendment,metrics:{paid:metric(amount,coverage)}}},
    ],complete);
  };
  for(const [amount,coverage,complete,expected] of [
    [100,'partial',true,'INCOMPLETE_COVERAGE'],
    [100,'unavailable',true,'INCOMPLETE_COVERAGE'],
    [100,'confirmed',false,'INCOMPLETE_COVERAGE'],
    [null,'conflict',true,'CONFLICT'],
  ]){
    for(const summaries of [[annual(2025,amount,coverage,complete),annual(2026,20)],
      [annual(2025,20),annual(2026,amount,coverage,complete)]]){
      const paid=combineMandatoBudgetSummaries(summaries,[2025,2026]).yearComparisons[0].metrics.find(item=>item.key==='paid');
      assert.equal(paid.amountChange,null);
      assert.equal(paid.changePercent,null);
      assert.equal(paid.reason,expected);
    }
  }
  const large=Number.MAX_SAFE_INTEGER/150;
  const limited=combineMandatoBudgetSummaries([annual(2025,-large),annual(2026,large)],
    [2025,2026]).yearComparisons[0].metrics.find(item=>item.key==='paid');
  assert.equal(limited.amountChange,null);
  assert.equal(limited.changePercent,null);
  assert.equal(limited.reason,'PRECISION_LIMIT');
});
