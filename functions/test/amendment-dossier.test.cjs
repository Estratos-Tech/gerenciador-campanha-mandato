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

test('rota social e educacional indica fonte nova sem atribuir consulta a snapshot legado',()=>{
  for(const [unit,source,legacy] of [['55901','fnas','estruturasuas'],['26901','fnde','simec-fnde']]){
    const d=buildDossier([row('siop','s1',{budgetUnit:unit}),row(legacy,'antigo')],[],{committed:null,settled:null,paid:null},[]);
    assert.equal(d.route.coverage.find(c=>c.source===source).status,'not_connected');
    assert.ok(!d.route.coverage.some(c=>c.source===legacy));
  }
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
