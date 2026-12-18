const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildDossier}=require('../lib/amendment-dossier');

const code='202643600007';
const row=(source,id,extra={})=>({source,id,amendment:code,beneficiary:'',status:'Registro',date:'',amount:null,payment:false,detail:'',...extra});

test('roteia pela unidade SIOP e mantém sistemas não conectados como pendentes',()=>{
  const d=buildDossier([row('siop','s1',{budgetUnit:'36901',actionCode:'2E89'})],[{source:'siop',status:'ok',message:'Consulta concluída'}],{committed:null,settled:null,paid:null},[]);
  assert.equal(d.route.sector,'health');
  assert.deepEqual(d.route.actions,['2E89']);
  assert.equal(d.route.coverage.find(c=>c.source==='investsus-fns').status,'not_connected');
  assert.equal(d.route.coverage.find(c=>c.source==='parcerias').status,'not_connected');
});

test('modalidade direta e ação especial não exigem parceria comum',()=>{
  const direct=buildDossier([row('siop','d1',{budgetUnit:'36901',actionCode:'2E89',applicationMode:'90'})],[],{committed:null,settled:null,paid:null},[]).route.coverage.map(c=>c.source);
  assert.ok(direct.includes('execucao-direta'));
  assert.ok(!direct.includes('parcerias'));
  const special=buildDossier([row('siop','s1',{budgetUnit:'17101',actionCode:'0EC2',applicationMode:'40'})],[],{committed:null,settled:null,paid:null},[]).route.coverage.map(c=>c.source);
  assert.ok(special.includes('transferegov'));
  assert.ok(!special.includes('parcerias'));
});

test('rota social identifica FNAS e educação preserva classificação sem exibir fonte inexistente',()=>{
  const summary={committed:null,settled:null,paid:null};
  const social=buildDossier([row('siop','s1',{budgetUnit:'55901'}),row('estruturasuas','antigo')],[],summary,[]);
  assert.equal(social.route.coverage.find(c=>c.source==='fnas').status,'not_connected');
  assert.ok(!social.route.coverage.some(c=>c.source==='estruturasuas'));
  const education=buildDossier([row('siop','s1',{budgetUnit:'26901'}),row('simec-fnde','antigo')],[],summary,[]);
  assert.equal(education.route.sector,'education');
  assert.ok(!education.route.coverage.some(c=>['fnde','simec-fnde'].includes(c.source)));
});

test('memória usa apenas o total consolidado e enumera parcelas excluídas',()=>{
  const rows=[row('transparencia','total',{paid:100,committed:150,settled:120}),row('transparencia','doc',{amount:100,documentCode:'257001000012026OB029378'}),row('parcerias','proposta',{amount:300})];
  const d=buildDossier(rows,[{source:'transparencia',status:'ok',message:'ok'}],{committed:150,settled:120,paid:100},[]);
  const paid=d.calculations.find(c=>c.field==='paid');
  assert.deepEqual(paid.included.map(i=>i.sourceRecordId),['total']);
  assert.deepEqual(paid.excluded.map(i=>i.sourceRecordId),['doc','proposta']);
  assert.equal(paid.value,100);
});

test('mantém proposta e instrumento como versões separadas do objeto',()=>{
  const d=buildDossier([row('parcerias','p1',{object:'Construção de UBS',objectStage:'proposal',date:'2026-04-01'}),row('parcerias','i1',{object:'Construção de UBS revisada',objectStage:'instrument',date:'2026-05-02'})],[],{committed:null,settled:null,paid:null},[]);
  assert.deepEqual(d.objects.map(o=>o.stage),['proposal','instrument']);
  assert.deepEqual(d.timeline.map(e=>e.sourceRecordId),['p1','i1']);
});

test('calcula cobertura documental por área sem confundir percentual com uso do recurso',()=>{
  const rows=[
    row('siop','s1',{beneficiary:'Fundo Municipal',beneficiaryDocument:'12.345.678/0001-90',municipality:'Cidade',uf:'MG',budgetUnit:'36901',actionCode:'2E89'}),
    row('parcerias','p1',{object:'Construção de UBS',objectStage:'proposal',proposalNumber:'09032026-1'}),
    row('transparencia','doc',{documentCode:'257001000012026NE000001'}),
    row('obrasgov','projeto-1',{projectId:'1',projectName:'UBS',status:'Em execução'}),
    row('obrasgov','medicao-1',{projectId:'1',physicalPercent:40,date:'2026-11-01'}),
  ];
  const facts=[{documentCode:'257001000012026NE000001',phase:'COMMITMENT'}];
  const d=buildDossier(rows,[{source:'obrasgov',status:'ok',message:'ok'}],{committed:100,settled:null,paid:0},facts);
  const areas=Object.fromEntries(d.coverageAreas.map(area=>[area.key,area]));
  assert.equal(areas.identification.percentage,100);
  assert.equal(areas.planning.percentage,75);
  assert.equal(areas.financial.percentage,75);
  assert.equal(areas.physical.percentage,100);
  assert.equal(areas.accountability.percentage,0);
  assert.equal(areas.accountability.status,'unavailable');
});
