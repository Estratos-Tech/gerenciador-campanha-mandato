const {test,before,after}=require('node:test');const assert=require('node:assert/strict');
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Somente emulador.');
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

test('resumo executivo C05 usa projeção do gabinete sem envelope e respeita revogação e autoria',async()=>{
 const {Timestamp}=require('firebase-admin/firestore');
 const {amendmentIdentityFingerprint,amendmentScopeHash}=require('../lib/amendment-cache');
 const {mergeAmendments}=require('../lib/amendments-unified');
 const {executiveBudgetContinuation,renderBudgetExecutive,renderBudgetExecutivePage}=require('../lib/whatsapp-budget-executive');
 const tenantId=prefix+'-executive',userId=prefix+'-executive-user';
 const owner={source:'camara',id:'99998888',name:'AUTORIA SINTÉTICA',budgetAuthorCode:'9999'};
 const user=db.collection('users').doc(userId),tenantRef=db.collection('tenants').doc(tenantId);
 await tenantRef.set({status:'active',parliamentarian:owner});
 await user.set({active:true,role:'admin',tenantId});
 const saved=await handleWhatsAppAssistant({auth:{uid:userId,token:{}},data:{tenantId,assistantAction:'saveContact',
  contact:{userId,name:'Equipe Sintética',phone:'5561999994444',modules:['emendas'],enabled:true,consent:true}}});
 const linked=saved.contacts[0];
 const monitor=db.collection('amendmentMonitors').doc(tenantId);
 const amendment='202699990001',year=2026;
 const raw=(source,id,extra)=>({source,id,amendment,year,beneficiary:'',status:'',date:'',amount:null,payment:false,detail:'',...extra});
 const rows=[raw('siop','siop-synthetic',{budgetAmount:100,beneficiaryAmount:100,committed:50,budgetProgrammingCode:'p',budgetClassificationCode:'c',
  beneficiaryDocument:'00000000000001',municipality:'Cidade Sintética',uf:'RO',budgetUnit:'36901'}),
  raw('transparencia','portal-synthetic',{committed:50,paid:20,remainsPaid:0})];
 const sources=[{source:'siop',status:'ok'},{source:'transparencia',status:'ok'}];
 const scope=monitor.collection('scopes').doc(amendmentScopeHash(year,'9999'));
 const batch=db.batch();
 batch.set(monitor,{identityFingerprint:amendmentIdentityFingerprint(owner),
  activeScopes:[{year,authorCode:'9999',scope:'a'.repeat(64),verified:true}],sourceMode:'public'});
 batch.set(scope,{year,authorCode:'9999',schemaVersion:2,generatedAt:Timestamp.now(),sourceStatuses:{siop:'ok',transparencia:'ok'}});
 batch.set(scope.collection('amendments').doc(amendment),{active:true,row:mergeAmendments(rows,year,'9999',sources)[0]});
 for(const source of sources)batch.set(scope.collection('sources').doc(source.source),{...source,successAt:Timestamp.now()});
 await batch.commit();
 const query={module:'emendas',view:'executive',year};
 const result=await assistantData(linked,'emendas',query);
 assert.equal(result.executiveSummary.amendments,1);
 assert.equal(result.executiveSummary.funnel.comparisons.find(item=>item.key==='paid').ratePercent,40);
 assert.match(renderBudgetExecutive(result),/Pago total \/ Empenhado: 40%/);
 assert.equal((await monitor.get()).get('encrypted'),undefined);
 const oldYear=2025,oldCode='202599990001';
 const oldRows=rows.map(row=>({...row,year:oldYear,amendment:oldCode,
   ...(row.source==='siop'?{budgetAmount:200,beneficiaryAmount:200,committed:100}:{committed:100,paid:90,remainsPaid:0})}));
 const oldScope=monitor.collection('scopes').doc(amendmentScopeHash(oldYear,'9999'));
 const next=db.batch();
 next.update(monitor,{activeScopes:[
  {year,authorCode:'9999',scope:'a'.repeat(64),verified:true},
  {year:oldYear,authorCode:'9999',scope:'b'.repeat(64),verified:true},
 ]});
 next.set(oldScope,{year:oldYear,authorCode:'9999',schemaVersion:2,generatedAt:Timestamp.fromDate(new Date('2025-12-01T12:00:00Z')),
  sourceStatuses:{siop:'ok',transparencia:'ok'}});
 next.set(oldScope.collection('amendments').doc(oldCode),{active:true,row:mergeAmendments(oldRows,oldYear,'9999',sources)[0]});
 for(const source of sources)next.set(oldScope.collection('sources').doc(source.source),{...source,successAt:Timestamp.now()});
 await next.commit();
 const multiple=await assistantData(linked,'emendas',{module:'emendas',view:'executive',years:[2025,2026]});
 assert.deepEqual(multiple.executiveSummary.years,[2025,2026]);
 assert.equal(multiple.executiveSummary.metrics.find(item=>item.key==='paid').amount,110);
 assert.equal(multiple.executiveSummary.funnel.comparisons.find(item=>item.key==='paid').ratePercent,73.33);
 assert.equal(multiple.exercises.length,2);
 assert.equal(multiple.executiveSummary.territory.states[0].uf,'RO');
 assert.equal(multiple.executiveSummary.territory.states[0].metrics.find(item=>item.key==='indications').knownAmount,300);
 assert.equal(multiple.executiveSummary.territory.states[0].metrics.find(item=>item.key==='indications').amount,null);
 const municipal=await assistantData(linked,'emendas',{module:'emendas',view:'executive',years:[2025,2026],groupBy:'municipality',uf:'RO',municipality:'Cidade Sintética'});
 assert.match(renderBudgetExecutive(municipal),/Cidade Sintética\/RO: 2 emenda/);
 assert.match(renderBudgetExecutive(municipal),/Indicações: R\$\s*300,00 de parcelas conhecidas/);
 const ministerial=await assistantData(linked,'emendas',{module:'emendas',view:'executive',years:[2025,2026],groupBy:'ministry'});
 assert.deepEqual(ministerial.executiveSummary.ministries.organs.map(item=>item.key),['2025:36000','2026:36000']);
 assert.match(renderBudgetExecutive(ministerial),/2025 — 36000/);
 const territorialQuery={module:'emendas',view:'executive',years:[2025,2026],groupBy:'uf',uf:'RO'};
 const territorial=await assistantData(linked,'emendas',territorialQuery);
 const territorialText=renderBudgetExecutive(territorial);
 assert.match(territorialText,/RO: 2 emenda/);
 assert.match(territorialText,/Indicações: R\$\s*300,00 de parcelas conhecidas/);
 assert.match(territorialText,/Pago: indisponível/);
 assert.match(territorialText,/total completo da UF e taxas de execução indisponíveis/);
 assert.doesNotMatch(territorialText,/Pago total: R\$\s*110,00|73,33%/);
 const missingTerritory=await assistantData(linked,'emendas',{...territorialQuery,uf:'SC'});
 assert.match(renderBudgetExecutive(missingTerritory),/SC: projeção territorial indisponível/);
 for(const invalid of [{...territorialQuery,uf:'XX'},{...territorialQuery,rp:'RP6'},
  {...territorialQuery,groupBy:undefined},{...territorialQuery,municipality:'1100205'}]){
  const invalidResult=await assistantData(linked,'emendas',invalid);
  assert.equal(invalidResult.executiveSummary,undefined);
 }
 // Run the real conversation/job path with provider mocks: no model arithmetic or live sends.
 const {processAssistantWhatsApp}=require('../lib/whatsapp-assistant');
 const {hash}=require('../lib/whatsapp-assistant-core');
 process.env.BB_BANK_CONFIG_KEY=Buffer.alloc(32,7).toString('base64');
 await user.update({platformRole:'platform_admin'});
 const stateRequest={auth:{uid:userId,token:{}},data:{tenantId,assistantAction:'state'}};
 const configuration=await handleWhatsAppAssistant(stateRequest);
 await handleWhatsAppAssistant({...stateRequest,data:{tenantId,assistantAction:'saveIntegration',version:configuration.integration.version,
  values:{enabled:true,businessPhone:'5561999990001',accountId:'a'.repeat(32),aiToken:'test',phoneNumberId:'123',metaToken:'test',appSecret:'test-secret',verifyToken:'verify'}}});
 const fetchBefore=global.fetch,sent=[],files=[];
 global.fetch=async(url,options)=>{
  if(String(url).endsWith('/media')){
   files.push(await options.body.get('file').text());return Response.json({id:'1234'});
  }
  assert.match(String(url),/graph\.facebook\.com\/v23\.0\/123\/messages$/);
  const payload=JSON.parse(options.body);assert.equal(payload.to,linked.phone);sent.push(payload);
  return Response.json({messages:[{id:'synthetic-budget-'+sent.length}]});
 };
 try{
  for(const [index,text] of ['Resumo de emendas por UF em RO 2025 e 2026',
   'Resumo de emendas por UF em RO 2025 e 2026 em arquivo TXT',
   'Resumo de emendas no ro e sc em 2025 e 2026',
   'Resumo de emendas do município de Cidade Sintética em RO em 2025 e 2026',
   'Resumo de emendas por ministério em 2025 e 2026'].entries()){
   const job=db.collection('whatsappAssistantJobs').doc(prefix+'-territorial-'+index);
   await job.set({tenantId,contactId:hash(linked.phone),contactVersion:linked.version,status:'queued',kind:'reply',text,createdAt:Timestamp.now()});
   await processAssistantWhatsApp.run({data:await job.get()});
   assert.equal((await job.get()).get('status'),'accepted');
  }
  assert.match(sent[0].text.body,/RO: 2 emenda/);assert.match(sent[0].text.body,/Pago: indisponível/);
  assert.equal(sent[1].type,'document');assert.equal(files.length,1);
  assert.match(files[0],/Indicações: R\$\s*300,00 de parcelas conhecidas/);
  assert.match(files[0],/2025: posição/);assert.match(files[0],/2026: posição/);
  assert.match(sent[2].text.body,/todas as UFs ou uma UF válida/);
  assert.doesNotMatch(sent[2].text.body,/Indicações:|Pago:/);
  assert.match(sent[3].text.body,/Cidade Sintética\/RO: 2 emenda/);
  assert.match(sent[4].text.body,/2025 — 36000/);
 }finally{global.fetch=fetchBefore;}
 assert.match(renderBudgetExecutive(multiple),/2025: pago/);
 assert.match(renderBudgetExecutive(multiple),/2026: pago/);
 const change=multiple.executiveSummary.yearComparisons[0].metrics.find(item=>item.key==='paid');
 assert.equal(change.amountChange,-70);
 assert.equal(change.changePercent,-77.78);
 assert.match(renderBudgetExecutive(multiple),/variação nominal do pago vs 2025: -R\$\s*70,00 \(-77,78%\)/);
 const all=await assistantData(linked,'emendas',{module:'emendas',view:'executive'});
 assert.deepEqual(all.executiveSummary,multiple.executiveSummary);
 assert.deepEqual(all.query.years,[2025,2026]);
 const broad=await assistantData(linked,'emendas',{module:'emendas',view:'executive',years:[2021,2022,2023,2024,2025,2026]});
 const firstPage=renderBudgetExecutivePage(broad);
 assert.equal(firstPage.nextOffset,5);
 assert.match(firstPage.body,/2025: pago/);
 assert.doesNotMatch(firstPage.body,/2026: pago/);
 assert.match(firstPage.body,/Exercícios sem retrato confirmado/);
 const nextQuery=executiveBudgetContinuation('mais',broad.query,firstPage.nextOffset);
 const nextData=await assistantData(linked,'emendas',nextQuery);
 const lastPage=renderBudgetExecutivePage(nextData);
 assert.equal(lastPage.nextOffset,0);
 assert.match(lastPage.body,/2026: pago/);
 assert.doesNotMatch(lastPage.body,/2025: pago/);
 assert.match(lastPage.body,/Exercícios sem retrato confirmado/);
 assert.ok(firstPage.body.length<4000&&lastPage.body.length<4000);
 const partial=await assistantData(linked,'emendas',{module:'emendas',view:'executive',years:[2024,2025,2026]});
 assert.deepEqual(partial.unavailableYears,[2024]);
 assert.equal(partial.executiveSummary.metrics.find(item=>item.key==='paid').amount,null);
 assert.equal(partial.executiveSummary.metrics.find(item=>item.key==='paid').knownAmount,110);
 assert.equal(partial.executiveSummary.funnel.comparisons.find(item=>item.key==='paid').ratePercent,null);
 assert.equal(partial.executiveSummary.yearComparisons[0].metrics.find(item=>item.key==='paid').reason,'MISSING_EXERCISE');
 assert.equal(partial.executiveSummary.yearComparisons[1].metrics.find(item=>item.key==='paid').changePercent,-77.78);
 const territorialPartial=await assistantData(linked,'emendas',{...territorialQuery,years:[2024,2025,2026]});
 assert.match(renderBudgetExecutive(territorialPartial),/Exercícios sem retrato confirmado: 2024/);
 assert.match(renderBudgetExecutive(territorialPartial),/Indicações: R\$\s*300,00 de parcelas conhecidas/);
 const oldDocument=oldScope.collection('amendments').doc(oldCode);
 const originalOld=(await oldDocument.get()).data();
 await oldDocument.update({'row.amendment':'202588880001'});
 const failedYear=await assistantData(linked,'emendas',{module:'emendas',view:'executive',years:[2025,2026]});
 assert.deepEqual(failedYear.unavailableYears,[2025]);
 assert.equal(failedYear.executiveSummary.metrics.find(item=>item.key==='paid').amount,null);
 assert.equal(failedYear.executiveSummary.metrics.find(item=>item.key==='paid').knownAmount,20);
 assert.equal(failedYear.executiveSummary.yearComparisons[0].metrics.find(item=>item.key==='paid').amountChange,null);
 assert.match(renderBudgetExecutive(failedYear),/percentual indisponível; exercício sem retrato confirmado/);
 await oldDocument.set(originalOld);
 const unsupported=await assistantData(linked,'emendas',{...query,rp:'RP6'});
 assert.equal(unsupported.executiveSummary,undefined);
 await user.update({active:false});
 await assert.rejects(assistantData(linked,'emendas',query),/não autorizado/);
 await assert.rejects(assistantData(linked,'emendas',territorialQuery),/não autorizado/);
 await user.update({active:true});
 await tenantRef.update({'parliamentarian.id':'99998887'});
 const unknown=await assistantData(linked,'emendas',query);
 assert.equal(unknown.executiveSummary,undefined);
 assert.match(unknown.notice,/Autoria materializada indisponível/);
 await assert.rejects(assistantData({...linked,tenantId:b},'emendas',query));
});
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
 const central=(await db.collection('alertDeliveryTenants').doc(a).collection('recipients').doc('whatsapp_'+hash(contact.phone)).get()).data();
 assert.equal(central.userId,uid);assert.equal(central.paymentAlerts,true);assert.ok(central.paymentAlertsAt>0);
 const cfg={name:'Parlamentar Teste',authorCode:'9999',year:2025};await db.collection('tenants').doc(a).update({parliamentarian:{name:cfg.name,budgetAuthorCode:cfg.authorCode}});
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(process.env.BB_BANK_CONFIG_KEY,'base64'),iv);cipher.setAAD(Buffer.from('amendments:'+a));const ciphertext=Buffer.concat([cipher.update(JSON.stringify(cfg)),cipher.final()]).toString('base64');const root=db.collection('amendmentMonitors').doc(a);await root.set({encrypted:{iv:iv.toString('base64'),ciphertext,tag:cipher.getAuthTag().toString('base64')}});
 const scope=hash(JSON.stringify([cfg.name,cfg.year,cfg.authorCode]));const row={source:'transparencia',id:'doc-test-payment',amendment:'202599990001',payment:true,status:'Pagamento',date:'2026-10-20',amount:100};await root.collection('sources').doc('transparencia').set({scope,rows:[row]});await root.collection('sources').doc('siop').set({scope:'old',rows:[]});
 for(const [id,eventScope,data] of [['valid',scope,row],['repeated',scope,{...row,amount:101}],['stale','old',{...row,id:'doc-other'}],['not-paid',scope,{...row,id:'doc-commitment',payment:false,status:'Empenho'}]])await root.collection('notifications').doc(id).set({scope:eventScope,row:data,createdAt:Timestamp.now()});
 await queueAssistantPaymentAlerts.run({});await queueAssistantPaymentAlerts.run({});
 const intents=await db.collection('alertDeliveryOutbox').where('tenantId','==',a).get();
 assert.equal(intents.docs.filter(d=>d.data().kind==='amendment_payment').length,2,'cada evento entra uma vez na outbox');
 const {queueMandateAlertDeliveries}=require('../lib/mandate-alerts');
 await queueMandateAlertDeliveries.run({});await queueMandateAlertDeliveries.run({});
 const queued=await db.collection('whatsappAssistantJobs').where('tenantId','==',a).get();assert.equal(queued.docs.filter(d=>d.data().kind==='alert').length,1);
});
test('teste local usa templates e contato autorizado nas quatro origens',async()=>{
 const {sendAlertTestWhatsApp}=require('../lib/whatsapp-assistant');
 const {hash}=require('../lib/whatsapp-assistant-core');
 let state=await handleWhatsAppAssistant(req({assistantAction:'state'}));
 const previous=state.contacts[0];
 await handleWhatsAppAssistant(req({assistantAction:'saveContact',version:previous.version,
  contact:{...previous,enabled:true,modules:['emendas','comunicacao'],paymentAlerts:true,communicationAlerts:true,newsAlerts:true}}));
 state=await handleWhatsAppAssistant(req({assistantAction:'state'}));
 await handleWhatsAppAssistant(req({assistantAction:'saveIntegration',version:state.integration.version,
  values:{enabled:true,mandateAlertTemplate:'teste_comunicacao'}}));
 const originalFetch=global.fetch,templates=[];
 global.fetch=async(url,options)=>{assert.match(String(url),/graph.facebook.com/);const body=JSON.parse(options.body);
  assert.equal(body.to,contact.phone);templates.push(body.template.name);return Response.json({messages:[{id:'test-'+templates.length}]});};
 try{
  for(const kind of ['amendments','programs','official','news'])
   assert.match(await sendAlertTestWhatsApp(a,uid,hash(contact.phone),kind,'Cliente Teste'),/^test-/);
  assert.deepEqual(templates,['pagamento_emenda','pagamento_emenda','teste_comunicacao','teste_comunicacao']);
  await assert.rejects(sendAlertTestWhatsApp(b,uid,hash(contact.phone),'official','Outro'),/vinculado/);
 }finally{global.fetch=originalFetch;}
 const latest=(await handleWhatsAppAssistant(req({assistantAction:'state'}))).contacts[0];
 await handleWhatsAppAssistant(req({assistantAction:'saveContact',version:latest.version,
  contact:{...latest,modules:['emendas'],paymentAlerts:true,communicationAlerts:false,newsAlerts:false}}));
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
 const oldContact=(await db.collection('whatsappAssistantContacts').doc(hash(contact.phone)).get()).data();
 const updated=await handleWhatsAppAssistant(req({assistantAction:'saveContact',version:oldContact.version,contact:{...oldContact,modules:['financeiro','agenda'],enabled:true}}));contact=updated.contacts.find(item=>item.phone===contact.phone);
 const current=(await db.collection('whatsappAssistantContacts').doc(hash(contact.phone)).get()).data();
 const event={title:'Visita parlamentar ao hospital',date:'2099-11-20',time:'14:30',location:'Hospital municipal'};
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
  const ref=await run('-agenda-complete',{action:'agenda.create',event},'20/11/2099 às 14:30 no Hospital municipal');
  const saved=(await db.collection('events').where('tenantId','==',a).get()).docs;assert.equal(saved.length,1);assert.equal(saved[0].data().tenantId,a);assert.equal(saved[0].data().createdBy,uid);assert.equal(saved[0].data().calendarType,'ulissis');assert.equal(saved[0].data().startsAt.toDate().toISOString(),'2099-11-20T17:30:00.000Z');assert.equal((await db.collection('events').where('tenantId','==',b).get()).size,0);
  await processAssistantWhatsApp.run({data:await ref.get()});assert.equal((await db.collection('events').where('tenantId','==',a).get()).size,1);
  await run('-agenda-same',{action:'agenda.create',event},'Registrar o mesmo compromisso');assert.match(sent.at(-1).text.body,/não dupliquei/);assert.equal((await db.collection('events').where('tenantId','==',a).get()).size,1);
 }finally{global.fetch=original;}
});
test('login com consulta de agenda não ganha permissão de gravar pelo WhatsApp',async()=>{
 const {processAssistantWhatsApp}=require('../lib/whatsapp-assistant');const {hash}=require('../lib/whatsapp-assistant-core');
 const current=(await db.collection('whatsappAssistantContacts').doc(hash(contact.phone)).get()).data();
 await db.collection('users').doc(uid).update({role:'leader',name:'Assessor comum'});
 const ref=db.collection('whatsappAssistantJobs').doc(prefix+'-agenda-forbidden');await ref.set({tenantId:a,contactId:hash(contact.phone),contactVersion:current.version,status:'queued',kind:'reply',text:'Agende visita 21/11/2099 às 9h na Câmara'});
 const original=global.fetch;let answer;
 global.fetch=async(url,opts)=>{if(String(url).includes('cloudflare'))return Response.json({success:true,result:{response:{action:'agenda.create',event:{title:'Visita',date:'2099-11-21',time:'09:00',location:'Câmara'}}}});answer=JSON.parse(opts.body).text.body;return Response.json({messages:[{id:'no-write'}]});};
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
