const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseAssistantIntent,missingAgendaFields,agendaEvent,amendmentInventory}=require('../lib/whatsapp-workflow');
const {parseQuery,filterConsultation}=require('../lib/whatsapp-query');
const {agendaWriteAllowed}=require('../lib/whatsapp-assistant-core');
test('nenhuma escrita além de agenda.create; nunca aceita tenant, URL ou campos extras',()=>{
 for(const value of [{action:'pay'},{action:'delete'},{action:'agenda.create',event:{title:'Reunião',tenantId:'other'}},{action:'agenda.create',event:{date:'2026-02-30'}},{action:'consult',query:{module:'emendas',tenantId:'other'}},{action:'consult',query:{module:'financeiro'}},{action:'cancel',id:'some-event'}])assert.equal(parseAssistantIntent(JSON.stringify(value),['agenda','emendas']),null);
});
test('rascunho exige os quatro campos e não insere horário, dia ou local padrão',()=>{
 const intent=parseAssistantIntent(JSON.stringify({action:'agenda.create',event:{title:'Reunião'}}),['agenda']);
 assert.deepEqual(missingAgendaFields(intent.event),['dia (com mês e ano)','horário','local']);
 assert.throws(()=>agendaEvent(intent.event));
 assert.equal(parseAssistantIntent(JSON.stringify({action:'agenda.create',event:{time:'25:00'}}),['agenda']),null);
});
test('evento usa horário de Brasília, agenda parlamentar e rejeita horário passado',()=>{
 const e={title:'Visita ao hospital',date:'2026-11-02',time:'14:30',location:'Hospital municipal'};
 const result=agendaEvent(e,Date.parse('2026-10-30T00:00:00Z'));
 assert.equal(result.startsAt.toISOString(),'2026-11-02T17:30:00.000Z');assert.equal(result.address,e.location);assert.equal(result.calendarType,'ulissis');
 assert.throws(()=>agendaEvent(e,Date.parse('2026-11-03T00:00:00Z')),/passou/);
});
test('gravação herda editor de agenda do login ativo e do mesmo cliente',()=>{
 const c={userId:'u',tenantId:'a'},p={active:true,role:'admin',tenantId:'a'};
 assert.equal(agendaWriteAllowed(c,p,'mandate'),true);
 for(const [profile,mode] of [[{...p,tenantId:'b'},'mandate'],[{...p,active:false},'mandate'],[{...p,role:'leader',name:'Assessor'},'mandate'],[p,'campaign']])assert.equal(agendaWriteAllowed(c,profile,mode),false);
});
test('inventário conta emendas únicas; não transforma documentos ou fontes em emendas novas',()=>{
 const data={records:[{source:'siop',year:2025,records:[{amendment:'202543600001',rp:'RP6'},{amendment:'202543600001',rp:'RP6'}]},{source:'transparencia',year:2025,records:[{amendment:'202543600001',rp:'RP6'}]},{source:'coletivas',year:2026,records:[{amendment:'202671230002',rp:'RP7'}]}]};
 const result=amendmentInventory(data);assert.match(result,/Individuais \(RP6\): 1 emenda/);assert.match(result,/Bancada \(RP7\): 1 emenda/);assert(!amendmentInventory(data,'RP7').includes('Individuais'));
});
test('pedido completo de emenda executa consulta direta e filtra RP, exercício, valor e beneficiário',()=>{
 const query={module:'emendas',rp:'RP7',year:2026,beneficiary:'Hospital',minAmount:500000,maxAmount:1000000};
 const intent=parseAssistantIntent(JSON.stringify({action:'consult',query}),['emendas']);assert.deepEqual(intent,{action:'consult',query});
 const result=filterConsultation({records:[{id:'wrong-rp',rp:'RP6',year:2026,beneficiary:'Hospital',amount:600000},{id:'ok',rp:'RP7',year:2026,beneficiary:'HOSPITAL DE AMOR',amount:800000},{id:'missing-value',rp:'RP7',year:2026,beneficiary:'Hospital',amount:null}]},query);
 assert.deepEqual(result.records.map(r=>r.id),['ok']);
});
test('consulta pelo código completo de emenda não é confundida com ID de uma única fonte',()=>{
 const result=filterConsultation({records:[{source:'siop',year:2026,records:[{id:'s1',amendment:'202643600001'}]},{source:'transparencia',year:2026,records:[{id:'p1',amendment:'202643600001'}]}]},{module:'emendas',id:'202643600001'});assert.equal(result.records.length,2);
});
test('período e parâmetros institucionais rejeitam fonte ou filtro arbitrários',()=>{
 assert(parseQuery(JSON.stringify({module:'agenda',source:'senado',date:'2026-10-30',endDate:'2026-11-02'}),['agenda']));
 for(const query of [{module:'agenda',source:'evil'},{module:'agenda',date:'2026-02-30'},{module:'agenda',date:'2026-01-01',endDate:'2026-12-31'},{module:'emendas',rp:'RP6',minAmount:100,maxAmount:1},{module:'financeiro',view:'delete'}])assert.equal(parseQuery(JSON.stringify(query),['agenda','emendas','financeiro']),null);
});
test('a IA não pode transformar uma pergunta de consulta em gravação da agenda',()=>{
 const {agendaRequested}=require('../lib/whatsapp-workflow');
 assert.equal(agendaRequested('Qual é minha agenda de amanhã?',null),false);
 assert.equal(agendaRequested('Não agende a reunião de amanhã',null),false);
 assert.equal(agendaRequested('Agende reunião amanhã às 10h no gabinete',null),true);
 assert.equal(agendaRequested('Amanhã às 10h no gabinete',{action:'agenda.create',event:{title:'Reunião'}}),true);
 assert.equal(agendaRequested('2025',{action:'consult',query:{module:'emendas'}}),false);
});
