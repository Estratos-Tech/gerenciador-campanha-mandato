const {test}=require('node:test'),assert=require('node:assert/strict');
const {projectMandatoBudgetSummary,combineMandatoBudgetSummaries}=require('../lib/mandato-budget-summary');
const {projectAmendmentFinancials}=require('../lib/amendment-financial-projection');
const {projectStateFinancials,stateFinancialSummaries}=require('../lib/amendment-state-financials');
const {municipalBudgetParcels}=require('../lib/mandato-budget-municipalities');
const {budgetOrganCatalog}=require('../lib/mandato-budget-organs');
const coverage=[{source:'siop',status:'ok'},{source:'transparencia',status:'ok'}];
const code=(year=2026)=>`${year}99990001`;
const raw=(id,extra={},year=2026)=>({source:'siop',id,year,amendment:code(year),beneficiary:'',
 beneficiaryDocument:'00000000000001',budgetAmount:100,beneficiaryAmount:100,committed:0,
 budgetProgrammingCode:'p',budgetClassificationCode:'c',budgetUnit:'36901',municipality:'Cidade Á',uf:'RO',
 status:'Indicada',date:'',amount:null,payment:false,detail:'',...extra});
function summary(rows,year=2026,complete=true){
 const financial=projectAmendmentFinancials(code(year),rows,coverage);
 const states=projectStateFinancials(code(year),rows,coverage);
 return projectMandatoBudgetSummary({year,authorCode:'9999'},[{amendment:code(year),rows,financial,
  stateFinancials:stateFinancialSummaries(states),municipalBudgetParcels:municipalBudgetParcels(states)}],complete);
}
const find=(dimension,key)=>dimension.metrics.find(metric=>metric.key===key);

test('municípios executivos reaproveitam exclusões geográficas, cópias, zero e parcelas conhecidas',()=>{
 const first=raw('a',{beneficiaryAmount:0.1,committed:0});
 const result=summary([first,{...first,id:'copy'},raw('b',{beneficiaryDocument:'00000000000002',
  budgetClassificationCode:'d',beneficiaryAmount:0.2,municipality:'Cidade B',uf:'SC'})]);
 const cities=result.municipalTerritory.municipalities;
 assert.equal(cities.length,2);assert.equal(cities[0].uf,'RO');
 assert.equal(find(cities[0],'indications').knownAmount,0.1);assert.equal(find(cities[0],'committed').knownAmount,0);
 assert.equal(find(cities[0],'paid').knownAmount,null);assert.equal(find(cities[0],'indications').amount,null);
 const conflict=summary([first,{...first,id:'other-place',municipality:'Cidade B'},raw('good',{
  beneficiaryDocument:'00000000000002',budgetClassificationCode:'z',beneficiaryAmount:-0.2})]);
 const a=conflict.municipalTerritory.municipalities.find(city=>city.key==='RO:cidade a');
 assert.equal(find(a,'indications').knownAmount,-0.2);assert.equal(find(a,'indications').coverage,'conflict');
 assert.equal(find(conflict.municipalTerritory.municipalities.find(city=>city.key==='RO:cidade b'),'indications').knownAmount,null);
});

test('consolidado municipal preserva UF+nome, exercícios ausentes e precisão monetária',()=>{
 const now=summary([raw('now',{beneficiaryAmount:0.1})]);
 const old=summary([raw('old',{beneficiaryAmount:0.2},2025)],2025);
 const combined=combineMandatoBudgetSummaries([old,now],[2024,2025,2026]);
 assert.equal(find(combined.municipalTerritory.municipalities[0],'indications').knownAmount,0.3);
 assert.equal(combined.municipalTerritory.scopeComplete,false);
 const parcels=municipalBudgetParcels(projectStateFinancials(code(),[raw('one')],coverage));
 const huge=structuredClone(parcels);huge[0].metrics.indications.knownAmount=Number.MAX_SAFE_INTEGER;
 assert.throws(()=>projectMandatoBudgetSummary({year:2026,authorCode:'9999'},[{amendment:code(),municipalBudgetParcels:huge}],true),/precisão/);
 assert.throws(()=>projectMandatoBudgetSummary({year:2026,authorCode:'9999'},[{amendment:code(),municipalBudgetParcels:[parcels[0],parcels[0]]}],true),/duplicada/);
});

test('catálogo oficial conserva vínculo anual e órgãos recebem somente valores atribuíveis',()=>{
 for(let year=2009;year<=2026;year++)assert.ok(budgetOrganCatalog(year).size>300);
 assert.equal(budgetOrganCatalog(2026).get('36901').code,'36000');
 assert.equal(budgetOrganCatalog(3000).size,0);
 const result=summary([raw('siop'),raw('portal',{source:'transparencia',committed:50,paid:20,remainsPaid:0})]);
 const organ=result.ministries.organs[0];assert.equal(organ.code,'36000');
 assert.equal(find(organ,'budget').knownAmount,100);assert.equal(find(organ,'paid').knownAmount,20);
 assert.equal(find(organ,'settled').knownAmount,null);assert.equal(find(organ,'paid').amount,null);
 assert.equal(result.ministries.catalogs[0].sha256.length,64);
 const mixed=summary([raw('health',{budgetAmount:0.1,beneficiaryAmount:0.1}),raw('education',{
  budgetUnit:'26101',budgetProgrammingCode:'other',budgetClassificationCode:'d',budgetAmount:0.2,beneficiaryAmount:0.2,
  beneficiaryDocument:'00000000000002'}),raw('portal',{source:'transparencia',committed:50,paid:20,remainsPaid:0})]);
 assert.deepEqual(mixed.ministries.organs.map(item=>find(item,'budget').knownAmount),[0.2,0.1]);
 assert.ok(mixed.ministries.organs.every(item=>find(item,'paid').knownAmount===null));
 const unknown=summary([raw('unknown',{budgetUnit:'99999'})]);
 assert.equal(unknown.ministries.unclassifiedAmendments,1);assert.deepEqual(unknown.ministries.organs,[]);
});

test('órgãos não duplicam classificação ambígua e não fundem códigos de exercícios diferentes',()=>{
 const repeated=summary([raw('one'),raw('other-unit',{budgetUnit:'26101'})]);
 assert.ok(repeated.ministries.organs.every(organ=>find(organ,'budget').knownAmount===null));
 const combined=combineMandatoBudgetSummaries([summary([raw('now')]),summary([raw('old',{},2025)],2025)],[2024,2025,2026]);
 assert.deepEqual(combined.ministries.organs.map(organ=>organ.key),['2025:36000','2026:36000']);
 assert.equal(combined.ministries.scopeComplete,false);
});

test('órgãos aproveitam parcelas oficiais de execução mesmo com outra fonte parcial',()=>{
 const rows=[raw('siop'),raw('portal',{source:'transparencia',officialClassification:true,committed:50,paid:20,remainsPaid:0})];
 const partial=summary(rows,2026,false);
 const organ=partial.ministries.organs[0];
 assert.equal(find(organ,'paid').knownAmount,20);
 assert.equal(find(organ,'paid').amount,null);
 assert.equal(find(organ,'paid').coverage,'partial');
 const unverified=summary([raw('siop'),raw('portal',{source:'transparencia',committed:50,paid:20,remainsPaid:0})],2026,false);
 assert.equal(find(unverified.ministries.organs[0],'paid').knownAmount,null);
});
