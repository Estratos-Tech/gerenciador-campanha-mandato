require('./helpers/integration-network.cjs');
const {test,before,after}=require('node:test');const assert=require('node:assert/strict');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180')throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT='demo-campanha-bb';
const {getFirestore}=require('firebase-admin/firestore');
const {handleWhatsAppAssistant,assistantData}=require('../lib/whatsapp-assistant');
const {getAuth}=require('firebase-admin/auth');
const authFixture=getAuth(),originalGetUser=authFixture.getUser;
// Firestore integration suite: Auth is a fixture, not a live Google request.
authFixture.getUser=async id=>({uid:id,disabled:false});
const originalFetch=global.fetch;global.fetch=async(url,...args)=>String(url).includes('fields=display_phone_number')?Response.json({display_phone_number:'+55 61 99999-0001',code_verification_status:'VERIFIED'}):originalFetch(url,...args);
const db=getFirestore(),prefix='wa-'+Date.now(),a=prefix+'-a',b=prefix+'-b',uid=prefix+'-u';
const req=(data,tenantId=a)=>({auth:{uid,token:{email:'admin@example.test'}},data:{tenantId,...data}});
let contact;
before(async()=>{await db.collection('users').doc(uid).set({active:true,role:'admin',tenantId:a});for(const id of [a,b])await db.collection('tenants').doc(id).set({status:'active'});});
after(()=>{global.fetch=originalFetch;authFixture.getUser=originalGetUser;return db.terminate();});
test('configuração e consultas isoladas por cliente',async()=>{
 const result=await handleWhatsAppAssistant(req({assistantAction:'saveContact',contact:{userId:uid,name:'Teste',phone:'5561999995555',modules:['financeiro'],enabled:true,consent:true}}));contact=result.contacts[0];assert.equal(contact.tenantId,a);
 await assert.rejects(handleWhatsAppAssistant(req({assistantAction:'state'},b)),{code:'permission-denied'});
 await assert.rejects(handleWhatsAppAssistant(req({assistantAction:'saveIntegration',values:{enabled:true}})),{code:'permission-denied'});
 await db.collection('campaignExpenses').doc(a).set({tenantId:a,description:'OWN',totalValue:40,cpfCnpj:'secret'});await db.collection('campaignExpenses').doc(b).set({tenantId:b,description:'OTHER',totalValue:99});
 const data=await assistantData(contact,'financeiro');assert.equal(data.records.length,1);assert.equal(data.records[0].description,'OWN');assert.equal(data.records[0].totalValue,40);assert.equal(data.records[0].cpfCnpj,undefined);
 await db.collection('users').doc(uid).update({role:'leader',leaderId:'own-network'});
 await assert.rejects(assistantData(contact,'emendas'),/não autorizado/);
 await db.collection('users').doc(uid).update({role:'admin'});
});
test('telefone não pode ser apropriado por outro cliente',async()=>{
 await db.collection('users').doc(uid).update({tenantId:b});await assert.rejects(handleWhatsAppAssistant(req({assistantAction:'saveContact',contact:{...contact,name:'Other'}},b)),{code:'already-exists'});await assert.rejects(handleWhatsAppAssistant(req({assistantAction:'saveContact',contact:{...contact,phone:contact.phone.slice(0,4)+contact.phone.slice(5),name:'Other'}},b)),{code:'already-exists'});await db.collection('users').doc(uid).update({tenantId:a});
});
test('revogação e suspensão impedem acesso',async()=>{
 await handleWhatsAppAssistant(req({assistantAction:'saveContact',contact:{...contact,enabled:false},version:contact.version}));
 await assert.rejects(assistantData({...contact,enabled:false},'financeiro'),/não autorizado/);
 await db.collection('tenants').doc(a).update({status:'paused'});await assert.rejects(assistantData(contact,'financeiro'),/inativo/);
});
test('webhook assinado, deduplicação e resposta usam somente o cliente do contato',async()=>{
 process.env.BB_BANK_CONFIG_KEY=Buffer.alloc(32,7).toString('base64');
 const {assistantWhatsAppWebhook,processAssistantWhatsApp}=require('../lib/whatsapp-assistant');
 const {hash}=require('../lib/whatsapp-assistant-core');const {createHmac}=require('node:crypto');
 await db.collection('tenants').doc(a).update({status:'active'});await db.collection('users').doc(uid).update({platformRole:'platform_admin'});
 let state=await handleWhatsAppAssistant(req({assistantAction:'state'}));let old=state.contacts[0];
 state=await handleWhatsAppAssistant(req({assistantAction:'saveContact',contact:{...old,enabled:true},version:old.version}));
 await handleWhatsAppAssistant(req({assistantAction:'saveIntegration',version:state.integration.version,values:{enabled:true,businessPhone:'5561999990001',accountId:'a'.repeat(32),aiToken:'test',phoneNumberId:'123',metaToken:'test',appSecret:'test-secret',verifyToken:'verify'}}));
 const message={id:'wamid-'+prefix,from:contact.phone.slice(0,4)+contact.phone.slice(5),type:'text',timestamp:String(Math.floor(Date.now()/1000)),text:{body:'Consultar financeiro'}};
 async function receive(m,signed=true){const body={entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'123'},messages:[m]}}]}]},rawBody=Buffer.from(JSON.stringify(body));let status;
  await assistantWhatsAppWebhook({method:'POST',body,rawBody,get:()=>signed?'sha256='+createHmac('sha256','test-secret').update(rawBody).digest('hex'):'bad'},{sendStatus:s=>status=s,status(s){status=s;return this;},send(){}});return status;
 }
 assert.equal(await receive(message,false),403);assert.equal(await receive(message),200);assert.equal(await receive(message),200);
 const ref=db.collection('whatsappAssistantJobs').doc(hash(message.id));assert.equal((await ref.get()).data().status,'queued');
 const unknown={...message,id:'unknown-'+prefix,from:'5561999990000'};await receive(unknown);assert.equal((await db.collection('whatsappAssistantJobs').doc(hash(unknown.id)).get()).exists,false);
 const original=global.fetch;let aiCalls=0,sendCalls=0;
 global.fetch=async(url,options)=>{const payload=JSON.parse(options.body);if(String(url).includes('cloudflare')){aiCalls++;assert.doesNotMatch(options.body,/OWN|OTHER|cpfCnpj/);return {ok:true,json:async()=>({success:true,result:{response:aiCalls===1?{action:'consult',query:{module:'financeiro'}}:{mode:'focused',fields:['totalValue']}}})};}assert.equal(payload.to,contact.phone);sendCalls++;return {ok:true,json:async()=>({messages:[{id:'out-'+prefix}]})};};
 try{await processAssistantWhatsApp.run({data:await ref.get()});await processAssistantWhatsApp.run({data:await ref.get()});assert.equal(aiCalls,2);assert.equal(sendCalls,1);assert.equal((await ref.get()).data().status,'accepted');}finally{global.fetch=original;}
});
test('contato revogado após entrada na fila não recebe resposta',async()=>{
 const {processAssistantWhatsApp}=require('../lib/whatsapp-assistant');const {hash}=require('../lib/whatsapp-assistant-core');
 const ref=db.collection('whatsappAssistantJobs').doc(prefix+'-revoked'),current=(await db.collection('whatsappAssistantContacts').doc(hash(contact.phone)).get()).data();
 await ref.set({tenantId:a,contactId:hash(contact.phone),contactVersion:current.version,status:'queued',kind:'reply',text:'financeiro'});await db.collection('whatsappAssistantContacts').doc(hash(contact.phone)).update({enabled:false});
 const original=global.fetch;global.fetch=()=>{throw Error('Não deve chamar provedor');};try{await processAssistantWhatsApp.run({data:await ref.get()});assert.equal((await ref.get()).data().status,'cancelled');}finally{global.fetch=original;}
});
test('alertas: pagamento explícito, escopo atual e deduplicação por documento',async()=>{
 const {queueAssistantPaymentAlerts}=require('../lib/whatsapp-assistant');const {hash}=require('../lib/whatsapp-assistant-core');const {createCipheriv,randomBytes}=require('node:crypto');const {Timestamp}=require('firebase-admin/firestore');
 const s=await handleWhatsAppAssistant(req({assistantAction:'state'}));const old=s.contacts[0];await handleWhatsAppAssistant(req({assistantAction:'saveContact',version:old.version,contact:{...old,enabled:true,modules:['emendas'],paymentAlerts:true}}));await handleWhatsAppAssistant(req({assistantAction:'saveIntegration',version:s.integration.version,values:{enabled:true,alertTemplate:'pagamento_emenda'}}));
 const cfg={name:'Parlamentar Teste',authorCode:'9999',year:2025};await db.collection('tenants').doc(a).update({parliamentarian:{name:cfg.name,budgetAuthorCode:cfg.authorCode}});
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(process.env.BB_BANK_CONFIG_KEY,'base64'),iv);cipher.setAAD(Buffer.from('amendments:'+a));const ciphertext=Buffer.concat([cipher.update(JSON.stringify(cfg)),cipher.final()]).toString('base64');const root=db.collection('amendmentMonitors').doc(a);await root.set({encrypted:{iv:iv.toString('base64'),ciphertext,tag:cipher.getAuthTag().toString('base64')}});
 const scope=hash(JSON.stringify([cfg.name,cfg.year,cfg.authorCode]));const row={source:'transparencia',id:'doc-test-payment',amendment:'202599990001',payment:true,status:'Pagamento',date:'2026-10-20',amount:100};await root.collection('sources').doc('transparencia').set({scope,rows:[row]});await root.collection('sources').doc('siop').set({scope:'old',rows:[]});
 for(const [id,eventScope,data] of [['valid',scope,row],['repeated',scope,{...row,amount:101}],['stale','old',{...row,id:'doc-other'}],['not-paid',scope,{...row,id:'doc-commitment',payment:false,status:'Empenho'}]])await root.collection('notifications').doc(id).set({scope:eventScope,row:data,createdAt:Timestamp.now()});
 await queueAssistantPaymentAlerts.run({});await queueAssistantPaymentAlerts.run({});const queued=await db.collection('whatsappAssistantJobs').where('tenantId','==',a).get();assert.equal(queued.docs.filter(d=>d.data().kind==='alert').length,1);
});
test('áudio autorizado usa os mesmos limites de cliente e áudio de desconhecido é ignorado',async()=>{
 const {assistantWhatsAppWebhook,processAssistantWhatsApp}=require('../lib/whatsapp-assistant');const {hash}=require('../lib/whatsapp-assistant-core');const {createHmac,createHash}=require('node:crypto');
 let s=await handleWhatsAppAssistant(req({assistantAction:'state'}));const old=s.contacts[0];s=await handleWhatsAppAssistant(req({assistantAction:'saveContact',version:old.version,contact:{...old,enabled:true,modules:['financeiro'],paymentAlerts:false}}));
 const bytes=Buffer.from('test audio');const message={id:'audio-'+prefix,from:contact.phone,type:'audio',timestamp:String(Math.floor(Date.now()/1000)),audio:{id:'987',sha256:createHash('sha256').update(bytes).digest('base64')}};
 async function receive(m){const body={entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'123'},messages:[m]}}]}]},rawBody=Buffer.from(JSON.stringify(body));await assistantWhatsAppWebhook({method:'POST',body,rawBody,get:()=> 'sha256='+createHmac('sha256','test-secret').update(rawBody).digest('hex')},{sendStatus(){}});}
 await receive({...message,id:'unknown-audio-'+prefix,from:'5561999990000'});assert.equal((await db.collection('whatsappAssistantJobs').doc(hash('unknown-audio-'+prefix)).get()).exists,false);
 await receive(message);const ref=db.collection('whatsappAssistantJobs').doc(hash(message.id));
 const original=global.fetch;let inference=0,send=0;
 global.fetch=async(url,opts)=>{
  if(String(url).includes('/987?'))return Response.json({id:'987',file_size:bytes.length,mime_type:'audio/ogg',url:'https://lookaside.fbsbx.com/audio'});
  if(String(url).includes('lookaside.fbsbx.com'))return new Response(bytes);
  if(String(url).includes('whisper'))return Response.json({success:true,result:{text:'Consultar financeiro'}});
  if(String(url).includes('cloudflare')){inference++;assert.doesNotMatch(opts.body,/OWN|OTHER/);return Response.json({success:true,result:{response:JSON.stringify({action:'consult',query:{module:'financeiro'}})}});}
  send++;assert.equal(JSON.parse(opts.body).to,contact.phone);return Response.json({messages:[{id:'out-audio-'+prefix}]});
 };
 try{await processAssistantWhatsApp.run({data:await ref.get()});const saved=(await ref.get()).data();assert.equal(saved.status,'accepted');assert.equal(saved.audioId,'');assert.equal(saved.text,'');assert.equal(send,1);}finally{global.fetch=original;}
});
test('relatório anexa somente projeções do cliente e a IA não recebe os registros',async()=>{
 const {processAssistantWhatsApp}=require('../lib/whatsapp-assistant');const {hash}=require('../lib/whatsapp-assistant-core');
 const current=(await db.collection('whatsappAssistantContacts').doc(hash(contact.phone)).get()).data(),ref=db.collection('whatsappAssistantJobs').doc(prefix+'-report');
 await ref.set({tenantId:a,contactId:hash(contact.phone),contactVersion:current.version,status:'queued',kind:'reply',text:'Exportar relatório financeiro'});
 const original=global.fetch;let uploaded=false,sent=false;
 global.fetch=async(url,opts)=>{
  if(String(url).includes('cloudflare')){assert.doesNotMatch(opts.body,/OWN|OTHER|cpfCnpj/);return Response.json({success:true,result:{response:{action:'consult',query:{module:'financeiro',format:'txt'}}}});}
  if(String(url).endsWith('/media')){const content=await opts.body.get('file').text();assert.match(content,/OWN/);assert.doesNotMatch(content,/OTHER|cpfCnpj|secret/);uploaded=true;return Response.json({id:'456'});}
  const payload=JSON.parse(opts.body);assert.equal(payload.to,contact.phone);assert.equal(payload.type,'document');assert.equal(payload.document.id,'456');sent=true;return Response.json({messages:[{id:'report-out'}]});
 };
 try{await processAssistantWhatsApp.run({data:await ref.get()});assert.equal((await ref.get()).data().status,'accepted');assert.equal(uploaded,true);assert.equal(sent,true);}finally{global.fetch=original;}
});

test('agenda pelo WhatsApp exige campos, grava no parlamentar correto e não duplica',async()=>{
 const {processAssistantWhatsApp}=require('../lib/whatsapp-assistant');const {hash}=require('../lib/whatsapp-assistant-core');const {Timestamp}=require('firebase-admin/firestore');
 await db.collection('tenants').doc(a).update({systemMode:'mandate'});
 await db.collection('users').doc(uid).update({active:true,role:'admin',tenantId:a});
 const current=(await db.collection('whatsappAssistantContacts').doc(hash(contact.phone)).get()).data();
 const futureDate=new Date(Date.now()+7*24*60*60*1000).toISOString().slice(0,10);
 const event={title:'Visita parlamentar ao hospital',date:futureDate,time:'14:30',location:'Hospital municipal'};
 const original=global.fetch;let sent=[];
 async function run(suffix,intent,text){
  const ref=db.collection('whatsappAssistantJobs').doc(prefix+suffix);
  await ref.set({tenantId:a,contactId:hash(contact.phone),contactVersion:current.version,status:'queued',kind:'reply',text,createdAt:Timestamp.now()});
  global.fetch=async(url,opts)=>{if(String(url).includes('cloudflare'))return Response.json({success:true,result:{response:intent}});sent.push(JSON.parse(opts.body));return Response.json({messages:[{id:'sent-'+suffix}]});};
  await processAssistantWhatsApp.run({data:await ref.get()});assert.equal((await ref.get()).data().status,'accepted');return ref;
 }
 try{
  await run('-agenda-draft',{action:'agenda.create',event:{title:event.title}},'Agende uma visita parlamentar ao hospital');
  assert.equal((await db.collection('events').where('tenantId','==',a).get()).size,0);assert.match(sent.at(-1).text.body,/preciso também/);
  const ref=await run('-agenda-complete',{action:'agenda.create',event},`${futureDate.split('-').reverse().join('/')} às 14:30 no Hospital municipal`);
  const saved=(await db.collection('events').where('tenantId','==',a).get()).docs;assert.equal(saved.length,1,sent.at(-1).text.body);assert.equal(saved[0].data().tenantId,a);assert.equal(saved[0].data().createdBy,uid);assert.equal(saved[0].data().calendarType,'ulissis');assert.equal(saved[0].data().startsAt.toDate().toISOString(),`${futureDate}T17:30:00.000Z`);assert.equal((await db.collection('events').where('tenantId','==',b).get()).size,0);
  await processAssistantWhatsApp.run({data:await ref.get()});assert.equal((await db.collection('events').where('tenantId','==',a).get()).size,1);
  await run('-agenda-same',{action:'agenda.create',event},'Registrar o mesmo compromisso');assert.match(sent.at(-1).text.body,/não dupliquei/);assert.equal((await db.collection('events').where('tenantId','==',a).get()).size,1);
 }finally{global.fetch=original;}
});
test('login com consulta de agenda não ganha permissão de gravar pelo WhatsApp',async()=>{
 const {processAssistantWhatsApp}=require('../lib/whatsapp-assistant');const {hash}=require('../lib/whatsapp-assistant-core');
 const current=(await db.collection('whatsappAssistantContacts').doc(hash(contact.phone)).get()).data();
 await db.collection('users').doc(uid).update({role:'leader',name:'Assessor comum'});
 const ref=db.collection('whatsappAssistantJobs').doc(prefix+'-agenda-forbidden');await ref.set({tenantId:a,contactId:hash(contact.phone),contactVersion:current.version,status:'queued',kind:'reply',text:'Agende visita 21/11/2026 às 9h na Câmara'});
 const original=global.fetch;let answer;
 global.fetch=async(url,opts)=>{if(String(url).includes('cloudflare'))return Response.json({success:true,result:{response:{action:'agenda.create',event:{title:'Visita',date:'2026-11-21',time:'09:00',location:'Câmara'}}}});answer=JSON.parse(opts.body).text.body;return Response.json({messages:[{id:'no-write'}]});};
 try{await processAssistantWhatsApp.run({data:await ref.get()});assert.match(answer,/não cadastrar/);assert.equal((await db.collection('events').where('tenantId','==',a).get()).size,1);}finally{global.fetch=original;await db.collection('users').doc(uid).update({role:'admin'});}
});
test('revogação do módulo durante geração do relatório bloqueia a resposta final',async()=>{
 const {processAssistantWhatsApp}=require('../lib/whatsapp-assistant');const {hash}=require('../lib/whatsapp-assistant-core');
 const current=(await db.collection('whatsappAssistantContacts').doc(hash(contact.phone)).get()).data(),ref=db.collection('whatsappAssistantJobs').doc(prefix+'-race-revoke');
 await ref.set({tenantId:a,contactId:hash(contact.phone),contactVersion:current.version,status:'queued',kind:'reply',text:'Envie o relatório financeiro em arquivo TXT'});
 const original=global.fetch;let sent=false;
 global.fetch=async(url,opts)=>{
  if(String(url).includes('cloudflare'))return Response.json({success:true,result:{response:{action:'consult',query:{module:'financeiro',format:'txt'}}}});
  if(String(url).endsWith('/media')){await db.collection('users').doc(uid).update({role:'leader'});return Response.json({id:'900'});}
  sent=true;throw Error('Não deveria enviar');
 };
 try{await processAssistantWhatsApp.run({data:await ref.get()});assert.equal((await ref.get()).data().status,'cancelled');assert.equal(sent,false);}finally{global.fetch=original;await db.collection('users').doc(uid).update({role:'admin'});}
});
test('pagamentos pelo assistente consultam apenas produção e não o sandbox',async()=>{
 await db.collection('bbPixProductionBatches').doc(prefix+'-production').set({tenantId:a,status:'sent',totalCents:50000});
 await db.collection('bbPixSandboxBatches').doc(prefix+'-sandbox').set({tenantId:a,status:'sandbox-only',totalCents:1});
 const data=await assistantData(contact,'pagamentos');assert.equal(data.records.length,1);assert.equal(data.records[0].status,'sent');assert.match(data.notice,/produção/);
});
test('ativação com número fictício é rejeitada e não altera a integração',async()=>{
 const state=await handleWhatsAppAssistant(req({assistantAction:'state'}));
 await assert.rejects(handleWhatsAppAssistant(req({assistantAction:'saveIntegration',version:state.integration.version,values:{enabled:true,businessPhone:'15550218644'}})),/fictícios/);
 const after=await handleWhatsAppAssistant(req({assistantAction:'state'}));assert.equal(after.integration.version,state.integration.version);assert.equal(after.integration.businessPhone,'5561999990001');
});

test('novo chat factual usa Gemini simulado, não cria agenda e não duplica envio',async()=>{
 const {processAssistantWhatsApp}=require('../lib/whatsapp-assistant'),{createCipheriv,randomBytes}=require('node:crypto'),{Timestamp,FieldValue}=require('firebase-admin/firestore');
 const oldEnv={flag:process.env.WHATSAPP_READ_CHAT_ENABLED,key:process.env.GEMINI_API_KEY,model:process.env.MANDATO_AI_CHAT_MODEL};
 process.env.WHATSAPP_READ_CHAT_ENABLED='true';process.env.GEMINI_API_KEY='synthetic-not-real';process.env.MANDATO_AI_CHAT_MODEL='synthetic-model';
 const config={enabled:true,businessPhone:'5561999990001',phoneNumberId:'123',metaToken:'synthetic-meta',appSecret:'synthetic-secret',verifyToken:'synthetic-verify'};
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(process.env.BB_BANK_CONFIG_KEY,'base64'),iv);cipher.setAAD(Buffer.from('whatsapp-assistant-v1'));
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()]).toString('base64');
 await db.doc('whatsappAssistantPrivate/integration').set({enabled:true,version:'synthetic-read-config',encrypted:{iv:iv.toString('base64'),ciphertext,tag:cipher.getAuthTag().toString('base64')}});
 await db.doc('users/'+uid).update({active:true,role:'admin',accessScope:'full',platformRole:FieldValue.delete()});
 const contactId=prefix+'-read-contact';await db.doc('whatsappAssistantContacts/'+contactId).set({userId:uid,tenantId:a,name:'Synthetic',phone:'5561999991111',modules:['agenda'],enabled:true,consent:true,version:'read-v1',enabledAt:0});
 const fetchBefore=global.fetch,sent=[];let unsafe=true,ai=0;
 global.fetch=async(url,options)=>{
  const body=JSON.parse(options.body);
  if(String(url).includes('generativelanguage.googleapis.com')){ai++;assert.equal(body.store,false);return Response.json(body.generation_config.tool_choice==='none'?{status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Resposta sintética de consulta'}]}]}:{status:'requires_action',steps:[{type:'function_call',id:'read-call',name:unsafe?'agenda.create':'consult_records',arguments:unsafe?{}:{module:'agenda'}}]});}
  assert.match(String(url),/^https:\/\/graph.facebook.com\//);sent.push(body);return Response.json({messages:[{id:'read-message-'+sent.length}]});
 };
 try{
  const before=(await db.collection('events').where('tenantId','==',a).get()).size;
  for(const suffix of ['blocked','allowed']){
   unsafe=suffix==='blocked';const ref=db.doc('whatsappAssistantJobs/'+prefix+'-read-'+suffix);
   await ref.set({tenantId:a,contactId,contactVersion:'read-v1',kind:'reply',text:unsafe?'Agende uma visita':'Minha agenda',status:'queued',createdAt:Timestamp.now()});
   await processAssistantWhatsApp.run({data:await ref.get()});await processAssistantWhatsApp.run({data:await ref.get()});
   assert.equal((await ref.get()).data().status,'accepted');assert.equal((await ref.get()).data().text,'');
  }
  assert.equal((await db.collection('events').where('tenantId','==',a).get()).size,before);assert.equal(sent.length,2);assert.equal(ai,3);
  assert.match(sent[0].text.body,/Nenhuma alteração/);assert.match(sent[1].text.body,/Resposta sintética/);
 }finally{global.fetch=fetchBefore;for(const [key,value] of [['WHATSAPP_READ_CHAT_ENABLED',oldEnv.flag],['GEMINI_API_KEY',oldEnv.key],['MANDATO_AI_CHAT_MODEL',oldEnv.model]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
