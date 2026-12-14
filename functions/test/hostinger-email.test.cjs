const {test}=require('node:test');
const assert=require('node:assert/strict');
const {hostingerMailbox,hostingerSender,sendHostingerEmail}=require('../lib/hostinger-email');

test('a caixa autenticada corresponde ao remetente da Hostinger',()=>{
 assert.equal(hostingerMailbox('Alertas <alertas@example.test>'),'alertas@example.test');
 assert.equal(hostingerMailbox('alertas@example.test\r\nBcc:outro@example.test'),null);
 assert.equal(hostingerMailbox('endereço inválido'),null);
 assert.deepEqual(hostingerSender('Alertas <alertas@example.test>'),{from:'Alertas <alertas@example.test>',mailbox:'alertas@example.test'});
});

test('remetente cadastrado atende HML e produção, com substituição explícita',()=>{
 const previousProject=process.env.GCLOUD_PROJECT,previousFrom=process.env.MANDATE_ALERT_EMAIL_FROM;
 try{
  delete process.env.MANDATE_ALERT_EMAIL_FROM;
  for(const project of ['campanha-ulissis-lima-hml','campanha-ulissis-lima']){
   process.env.GCLOUD_PROJECT=project;
   assert.equal(hostingerSender().mailbox,'contato@mandatoprime.com.br');
  }
  process.env.MANDATE_ALERT_EMAIL_FROM='outra@example.test';
  assert.equal(hostingerSender().mailbox,'outra@example.test');
  delete process.env.MANDATE_ALERT_EMAIL_FROM;
  process.env.GCLOUD_PROJECT='demo-campanha-bb';
  assert.equal(hostingerSender(),null);
 }finally{
  if(previousProject===undefined)delete process.env.GCLOUD_PROJECT;else process.env.GCLOUD_PROJECT=previousProject;
  if(previousFrom===undefined)delete process.env.MANDATE_ALERT_EMAIL_FROM;else process.env.MANDATE_ALERT_EMAIL_FROM=previousFrom;
 }
});

test('SMTP seguro aceita somente o destinatário confirmado e fecha a conexão',async()=>{
 let closed=0;
 const factory=options=>{
  assert.deepEqual({host:options.host,port:options.port,secure:options.secure,auth:options.auth},
   {host:'smtp.hostinger.com',port:465,secure:true,auth:{user:'alertas@example.test',pass:'senha-de-teste'}});
  return {sendMail:async message=>{assert.equal(message.to,'destino@example.test');return {accepted:['destino@example.test'],messageId:'message-id-test'};},close:()=>{closed++;}};
 };
 assert.equal(await sendHostingerEmail({from:'alertas@example.test',to:'destino@example.test',subject:'Teste',html:'<p>Teste</p>',password:'senha-de-teste'},factory),'message-id-test');
 assert.equal(closed,1);
 await assert.rejects(sendHostingerEmail({from:'alertas@example.test',to:'destino@example.test',subject:'Teste',html:'<p>Teste</p>',password:'senha-de-teste'},()=>({sendMail:async()=>({accepted:[],messageId:''}),close:()=>{closed++;}})),{code:'EENVELOPE'});
 assert.equal(closed,2);
});

test('configuração inválida falha antes de criar o transporte SMTP',async()=>{
 let transports=0;
 await assert.rejects(sendHostingerEmail({from:'invalid',to:'recipient@example.invalid',subject:'Teste',html:'Teste',password:'synthetic'},()=>{transports++;throw Error('Não deve iniciar');}),error=>error.code==='EINVAL'&&error.beforeSmtp===true);
 assert.equal(transports,0);
});
