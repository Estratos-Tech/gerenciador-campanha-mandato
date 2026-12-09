const test=require('node:test');
const assert=require('node:assert/strict');
const {aggregateHouseExecutions,projectHousePosition,unavailableHousePosition}=require('../lib/amendments-house-position.js');

test('excludes only author codes with conflicting official names',()=>{
 const row=(code,number,name)=>({codigodaemenda:`2026${code}${number}`,anodaemenda:'2026',codigodoautordaemenda:code,nomedoautordaemenda:name,tipodeemenda:'Individual',valorempenhado:'10',valorpago:'5',valorrestosapagarpagos:'0'});
 const result=aggregateHouseExecutions([row('0001','0001','Deputado Um'),row('0001','0002','Outro Nome'),row('0002','0001','Deputado Dois')],2026);
 assert.deepEqual(result.ambiguousCodes,['0001']);
 assert.deepEqual(result.authors.map(author=>author.code),['0002']);
});

test('projects the current Chamber position without mixing a Senate author',()=>{
  const deputies=Array.from({length:500},(_,index)=>({name:`Deputado ${index}`,state:index<8?'RO':'SP'}));
  const authors=deputies.map((deputy,index)=>({code:String(index).padStart(4,'0'),name:deputy.name,paid:index*10,committed:index*10+100}));
  authors.push({code:'9000',name:'Senador Teste',paid:999999,committed:999999});
  const result=projectHousePosition({year:2026,executionYear:2026,authorCode:'0007',quota:1000,authors,deputies,senateNames:new Set(['senadorteste']),sourcePublishedAt:'2026-11-24T00:00:00.000Z'});
  assert.equal(result.status,'available');
  assert.equal(result.totalDeputies,500);
  assert.ok(Math.abs(result.paidPercentage-7)<1e-9);
  assert.equal(result.houseAveragePaid,2495);
  assert.equal(result.stateAveragePaid,35);
  assert.equal(result.houseAveragePercentage,null);
  assert.equal(result.stateAveragePercentage,null);
  assert.equal(result.state,'RO');
  assert.equal(result.committedAwaitingPayment,100);
  assert.equal(result.rank,493);
  assert.equal(result.projectedRank,483);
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

test('labels a comparison with missing Chamber authors as partial',()=>{
  const deputies=Array.from({length:500},(_,index)=>({name:`Deputado ${index}`,state:'SP'}));
  const authors=deputies.slice(0,499).map((deputy,index)=>({code:String(index).padStart(4,'0'),name:deputy.name,paid:index*10,committed:index*10+100}));
  const result=projectHousePosition({year:2026,executionYear:2026,authorCode:'0007',quota:1000,authors,deputies,senateNames:new Set(),sourcePublishedAt:'2026-11-24T00:00:00.000Z'});
  assert.equal(result.status,'available');
  assert.equal(result.coverage,'partial');
  assert.equal(result.universe.expected,500);
  assert.equal(result.universe.matched,499);
  assert.match(result.message,/não a classificação completa/);
});
