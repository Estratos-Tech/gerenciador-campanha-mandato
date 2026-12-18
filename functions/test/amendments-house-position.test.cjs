const test=require('node:test');
const assert=require('node:assert/strict');
const {projectHousePosition,unavailableHousePosition,houseAuthorCoverage,unambiguousHouseRows}=require('../lib/amendments-house-position.js');

test('reports official author coverage without filling absent deputies as zero',()=>{
  const deputies=[{name:'Deputado Um',state:'RO'},{name:'Deputado Dois',state:'RO'}];
  const rows=[{codigodoautordaemenda:'0001',nomedoautordaemenda:'Deputado Um'},
    {codigodoautordaemenda:'0001',nomedoautordaemenda:'Nome Divergente'}];
  assert.deepEqual(houseAuthorCoverage(rows,deputies),{matched:1,expected:2,ambiguousCodes:1});
  assert.deepEqual(unambiguousHouseRows(rows),[]);
});

test('projects the current Chamber position without mixing a Senate author',()=>{
  const deputies=Array.from({length:500},(_,index)=>({name:`Deputado ${index}`,state:index<8?'RO':'SP'}));
  const authors=deputies.map((deputy,index)=>({code:String(index).padStart(4,'0'),name:deputy.name,paid:index*10,committed:index*10+100}));
  authors.push({code:'9000',name:'Senador Teste',paid:999999,committed:999999});
  const result=projectHousePosition({year:2026,executionYear:2026,authorCode:'0007',quota:1000,authors,deputies,senateNames:new Set(['senadorteste']),sourcePublishedAt:'2026-11-24T00:00:00.000Z'});
  assert.equal(result.status,'available');
  assert.equal(result.totalDeputies,500);
  assert.ok(Math.abs(result.paidPercentage-7)<1e-9);
  assert.equal(result.state,'RO');
  assert.equal(result.committedAwaitingPayment,100);
  assert.equal(result.rank,493);
  assert.equal(result.projectedRank,483);
  assert.equal(result.scenario.kind,'SIMULATION');
  assert.equal(result.houseAveragePercentage,null);
  assert.equal(result.stateAveragePercentage,null);
  assert.equal(result.universe.matched,500);
});

test('position remains available when the saved individual quota is unavailable',()=>{
  const deputies=Array.from({length:500},(_,index)=>({name:`Deputado ${index}`,state:'RO'}));
  const authors=deputies.map((deputy,index)=>({code:String(index).padStart(4,'0'),name:deputy.name,paid:index*10,committed:index*10+100}));
  const result=projectHousePosition({year:2026,executionYear:2026,authorCode:'0007',quota:0,authors,deputies,senateNames:new Set(),sourcePublishedAt:'2026-12-01T00:00:00Z'});
  assert.equal(result.status,'available');
  assert.equal(result.rank,493);
  assert.equal(result.paidPercentage,null);
  assert.equal(result.quota,null);
  assert.match(result.message,/Percentual pessoal indisponível/);
});

test('benchmark requires complete unique Chamber membership and handles ties without alphabetical rank',()=>{
 const deputies=Array.from({length:500},(_,i)=>({name:`Pessoa Sintética ${i}`,state:'RO'}));
 const authors=deputies.map((deputy,i)=>({code:String(i).padStart(4,'0'),name:deputy.name,paid:100,committed:200}));
 const input={year:2026,executionYear:2026,authorCode:'0007',quota:1000,authors,deputies,senateNames:new Set(),sourcePublishedAt:'2026-12-01T00:00:00Z'};
 const extra={code:'9999',name:'Autor sem vínculo',paid:1000000,committed:1000000};
 const result=projectHousePosition({...input,authors:[...authors,extra]});
 assert.equal(result.rank,1);assert.equal(result.projectedRank,1);assert.equal(result.totalDeputies,500);
 assert.equal(result.universe.excludedAuthors,1);assert.equal(result.houseAveragePaid,100);
 for(const invalid of [{authors:[...authors,{...authors[0],code:'9998'}]},
  {authors:[...authors,authors[0]]},{deputies:[...deputies.slice(1),deputies[1]]},{sourcePublishedAt:null},
  {authors:authors.map((author,i)=>i?author:{...author,paid:Number.MAX_SAFE_INTEGER})}])
  assert.throws(()=>projectHousePosition({...input,...invalid}));
 const partial=projectHousePosition({...input,authors:authors.slice(1)});
 assert.equal(partial.coverage,'partial');
 assert.equal(partial.totalDeputies,499);
 assert.deepEqual({expected:partial.universe.expected,matched:partial.universe.matched},{expected:500,matched:499});
 assert.equal(partial.rank,1);
 assert.match(partial.message,/Cobertura parcial/);
});

test('benchmark CSV aggregation validates scope and duplicates and sums cents with signed adjustments',()=>{
 const {aggregateHouseExecutions}=require('../lib/amendments-house-position');
 const row={anodaemenda:'2026',codigodaemenda:'202699990001',codigodoautordaemenda:'9999',nomedoautordaemenda:'Pessoa Sintética',
  tipodeemenda:'Individual',valorpago:'0,10',valorrestosapagarpagos:'0,20',valorempenhado:'0,50'};
 assert.equal(aggregateHouseExecutions([row],2026)[0].paid,0.3);
 assert.throws(()=>aggregateHouseExecutions([row,row],2026),/repetida/);
 for(const invalid of [{anodaemenda:'2025'},{codigodaemenda:'202688880001'},{valorpago:''},{tipodeemenda:'Bancada'}])
  assert.throws(()=>aggregateHouseExecutions([{...row,...invalid}],2026));
 assert.equal(aggregateHouseExecutions([row,{...row,codigodaemenda:'202699990002',valorpago:'-0,10',valorrestosapagarpagos:'0,00'}],2026)[0].paid,0.2);
});

test('does not project a report scenario outside the current execution',()=>{
  const result=projectHousePosition({year:2025,executionYear:2026,authorCode:'0001',quota:0,authors:[],deputies:[],senateNames:new Set(),sourcePublishedAt:null});
  assert.equal(result.status,'unavailable');
  assert.equal(result.currentExecution,false);
  assert.equal(result.committedAwaitingPayment,null);
  assert.match(result.message,/somente para a execução vigente/);
});

test('represents a missing prerequisite as unavailable instead of zero',()=>{
  const result=unavailableHousePosition(2026,2026,'A cota individual tem cobertura parcial (11/12 emendas confirmadas).');
  assert.equal(result.status,'unavailable');
  assert.equal(result.coverage,'unavailable');
  assert.equal(result.paidPercentage,null);
  assert.equal(result.quota,null);
  assert.match(result.message,/cobertura parcial/);
});
