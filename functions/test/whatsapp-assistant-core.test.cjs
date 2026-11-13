const {test}=require('node:test');const assert=require('node:assert/strict');const {createHmac}=require('node:crypto');
const {parseContact,authorized,verifySignature,projectRecord,selectedModule,paymentAlert,phoneNumber,linkedModules}=require('../lib/whatsapp-assistant-core');
const c={...parseContact({userId:'login-a',name:'Assessor',phone:'+55 (61) 99999-1234',modules:['financeiro'],enabled:true,consent:true},'a'),version:'1',enabledAt:0};
test('telefone normalizado; rejeita número incompleto e falta de consentimento',()=>{assert.equal(c.phone,'5561999991234');assert.throws(()=>phoneNumber('9999'));assert.throws(()=>parseContact({...c,consent:false},'a'));});
test('isolamento e permissões independem de instruções da IA',()=>{assert.equal(authorized(c,'a','financeiro'),true);for(const [contact,tenant,module] of [[c,'b','financeiro'],[c,'a','emendas'],[{...c,enabled:false},'a','financeiro']])assert.equal(authorized(contact,tenant,module),false);});
test('assinatura rejeita corpo adulterado e assinatura inválida',()=>{const body=Buffer.from('{}'),sig='sha256='+createHmac('sha256','secret').update(body).digest('hex');assert.equal(verifySignature(body,sig,'secret'),true);assert.equal(verifySignature(Buffer.from('{"evil":true}'),sig,'secret'),false);assert.equal(verifySignature(body,'x','secret'),false);});
test('projeção não vaza segredo ou CPF e não serializa objetos arbitrários',()=>{assert.deepEqual(projectRecord('1',{name:'A',cpf:'private',token:'secret',attachment:{data:'x'}},['name']),{id:'1',name:'A'});});
test('modelo não consegue adicionar tenant, ferramenta arbitrária ou módulo não autorizado',()=>{assert.equal(selectedModule('{"module":"financeiro"}',c.modules),'financeiro');for(const v of ['{"module":"financeiro","tenant":"b"}','{"module":"emendas"}','delete everything'])assert.equal(selectedModule(v,c.modules),null);});
test('alerta exige documento explicitamente na fase Pagamento',()=>{assert.equal(paymentAlert({source:'transparencia',id:'doc-1',payment:true,status:'Pagamento'}),true);assert.equal(paymentAlert({source:'transferegov',id:'ob-1',payment:true,status:'Pagamento'}),false);assert.equal(paymentAlert({source:'transparencia',id:'emenda-1',payment:true,status:'Pagamento'}),false);});
test('identidade brasileira da Meta considera nono dígito sem mexer em outros países',()=>{const {phoneAliases}=require('../lib/whatsapp-assistant-core');assert.deepEqual(phoneAliases('5561993316805'),['5561993316805','556193316805']);assert.deepEqual(phoneAliases('556193316805'),['556193316805','5561993316805']);assert.deepEqual(phoneAliases('15550218644'),['15550218644']);});

test('telefone exige login, bloqueia outro cliente e herda permissões do perfil',()=>{
 assert.throws(()=>parseContact({...c,userId:''},'a'),/login/);
 assert.deepEqual(linkedModules({...c,userId:undefined},{tenantId:'a',active:true,role:'admin'}),[]);
 assert.deepEqual(linkedModules(c,{tenantId:'b',active:true,role:'admin'}),[]);
 assert.deepEqual(linkedModules(c,{tenantId:'a',active:false,role:'admin'}),[]);
 assert.deepEqual(linkedModules(c,{tenantId:'a',active:true,role:'unknown'}),[]);
 assert(!linkedModules(c,{tenantId:'a',active:true,role:'admin'},'mandate').includes('apoiadores'));
 const leader=linkedModules({...c,modules:['financeiro','emendas']},{tenantId:'a',active:true,role:'leader'});
 assert(!leader.includes('financeiro'));assert(!leader.includes('emendas'));assert(leader.includes('agenda'));
 assert.deepEqual(linkedModules(c,{tenantId:'a',active:true,role:'admin',accessScope:'territory_agenda'}),['agenda','apoiadores','mapa']);
});
