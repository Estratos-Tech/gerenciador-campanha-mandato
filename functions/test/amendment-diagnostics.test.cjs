const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {Timestamp,nativeRequire}=require('./helpers/fns-monitor-memory.cjs');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function load(filename,overrides={},globals={}){
 const result={};vm.runInNewContext('(function(require,exports,module){'+fs.readFileSync(path.join(__dirname,'../lib',filename+'.js'),'utf8')+'\n})',{process,Buffer,Date,console,URL,Response,AbortSignal,setTimeout,clearTimeout,...globals})(id=>overrides[id]||nativeRequire(id),result,{exports:result});return result;
}
const diagnostic=require('../lib/amendment-diagnostics');
const core=require('../lib/amendments-core');
const {publicMonitorDelta,publicEventId}=require('../lib/amendment-public-policy');
const tenant='synthetic-tenant',code='202600010001';
const row={id:'summary',source:'transparencia',amendment:code,year:2026,beneficiary:'',date:'',status:'Individual',amount:null,payment:false,detail:'',committed:100,paid:10,remainsPaid:0};
const own={active:true,role:'admin',tenantId:tenant};

test('diagnóstico requer emulador, perfil persistido ativo e vínculo tenant sem exceção por email',()=>{
 const env={FUNCTIONS_EMULATOR:'true'},client={status:'active'};
 assert.equal(diagnostic.diagnosticAccess(env,own,tenant,client),true);
 for(const profile of [{...own,active:false},{...own,role:'leader'},{...own,tenantId:'other',email:'administrador@example.test'},{...own,accessScope:'territory_agenda'}])assert.equal(diagnostic.diagnosticAccess(env,profile,tenant,client),false);
 assert.equal(diagnostic.diagnosticAccess({},own,tenant,client),false);
 assert.equal(diagnostic.diagnosticAccess(env,{...own,tenantId:'other',platformRole:'platform_admin'},tenant,client),true);
});
test('autoria histórica exige escopo autorizado e resolve autor daquele exercício',()=>{
 const owner={source:'camara',id:'1',name:'PARLAMENTAR FICTICIO',budgetAuthorCode:'0001'};
 const fingerprint=createHash('sha256').update(JSON.stringify([owner.source,owner.id,owner.name,owner.budgetAuthorCode])).digest('hex');
 assert.equal(diagnostic.diagnosticAuthor(owner,{identityFingerprint:fingerprint,activeScopes:[{year:2020,authorCode:'0002'}]},2020),'0002');
 assert.throws(()=>diagnostic.diagnosticAuthor(owner,{identityFingerprint:'wrong',activeScopes:[{year:2020,authorCode:'0002'}]},2020));
 assert.throws(()=>diagnostic.diagnosticAuthor(owner,{activeScopes:[]},2026));
});
test('DTO elimina identificadores pessoais, texto de erros e caminhos arbitrários',()=>{
 const sensitive='Pessoa Ficticia 00000000000001 token-secreto';
 const projection=diagnostic.diagnosticProjection(tenant,{amendment:code,rows:[{...row,id:sensitive,beneficiary:sensitive}]},[{source:'transparencia',status:'ok'}],{contentHash:'a'.repeat(64)});
 assert.doesNotMatch(JSON.stringify(projection),/Pessoa Ficticia|00000000000001|token-secreto/);
 const entry=projection.metrics.find(item=>item.metric==='paid').entries[0];assert.equal(entry.association,'not-recorded');assert.equal(entry.evidence.length,0);
 assert.notEqual(diagnostic.diagnosticHash(tenant,sensitive),diagnostic.diagnosticHash('other',sensitive));
 const step=diagnostic.diagnosticStep(tenant,sensitive,{kind:'api',source:sensitive,endpointKey:'https://fonte.test/JoaoSilva?token=secreto',errorMessage:sensitive,transformation:sensitive});
 assert.doesNotMatch(JSON.stringify(step),/JoaoSilva|secreto|Pessoa|00000000000001/);
 assert.doesNotMatch(diagnostic.diagnosticEndpoint('https://consultafns.saude.gov.br/JoaoSilva?token=secreto'),/JoaoSilva|secreto/);
});
test('memória do painel usa projeção real e preserva zero confirmado, exclusões e cobertura',()=>{
 const actual=require('../lib/amendment-financial-projection').projectAmendmentFinancials(code,[row,{...row,id:'duplicate'}],[{source:'transparencia',status:'ok'}]);
 const result=diagnostic.diagnosticProjection(tenant,{amendment:code,rows:[row,{...row,id:'duplicate'}]},[{source:'transparencia',status:'ok'}],{});
 for(const metric of result.metrics){assert.equal(metric.amount,actual.metrics[metric.metric].amount);assert.equal(metric.coverage,actual.metrics[metric.metric].coverage);}
 const paid=result.metrics.find(item=>item.metric==='paid');assert.equal(paid.amount,10);assert.ok(paid.entries.some(item=>item.decision==='excluded'));
});
test('proveniência não muda conteúdo financeiro, delta nem identificador de alerta',()=>{
 const before={...row,diagnosticProvenance:{operationId:'operation-one',evidence:[]}};
 const after={...row,diagnosticProvenance:{operationId:'operation-two',apiCallId:'call-two',evidence:[]}};
 assert.equal(publicMonitorDelta([before],[after],'2026-01-01T00:00:00Z').changed.length,0);
 assert.deepEqual(diagnostic.semanticDiagnosticContent(before),diagnostic.semanticDiagnosticContent(after));
 assert.equal(publicEventId('scope','transparencia',before),publicEventId('scope','transparencia',after));
});
test('captura mantém associação exata do objeto sem poluir payload e batch não multiplica hashes',async()=>{
 const original={items:[{id:1}]};const captured=core.capturePublicSourcePayload('https://example.test',JSON.stringify(original));
 core.registerSourceEvidence(original,{payloadHash:captured.payloadHash,association:'record'});
 assert.deepEqual(original,{items:[{id:1}]});assert.equal(core.sourceRecordEvidence(original.items[0])[0].payloadHash,captured.payloadHash);
 const result=await core.captureSourcePayloads(async()=>{for(let index=0;index<100;index++)core.capturePublicSourcePayload('https://example.test',String(index));return [{...row}];});
 assert.equal(result.result[0].diagnosticProvenance.evidence.length,0);
});
function dbFixture(){
 const records=new Map(),reads=[];
 function snap(path){return {id:path.split('/').at(-1),exists:records.has(path),data:()=>records.get(path),ref:doc(path)};}
 function doc(path){return {path,get:async()=>{reads.push(path);return snap(path);},collection:name=>collection(path+'/'+name)};}
 function collection(path){const filters=[];let size=100,after='';const q={doc:name=>doc(path+'/'+name),where:(field,_op,value)=>{filters.push([field,value]);return q;},orderBy:()=>q,limit:n=>{size=n;return q;},startAfter:snapshot=>{after=snapshot.id;return q;},get:async()=>{reads.push(path);let docs=[...records.keys()].filter(key=>key.startsWith(path+'/')&&!key.slice(path.length+1).includes('/')).sort().map(snap).filter(s=>s.id>after&&filters.every(([key,value])=>s.data()[key]===value));return {docs:docs.slice(0,size)};}};return q;}
 const parent='amendmentMonitors/'+tenant,owner={source:'camara',id:'1',name:'SYNTHETIC',budgetAuthorCode:'0001'};
 records.set('users/admin',own);records.set('tenants/'+tenant,{status:'active',parliamentarian:owner});records.set(parent,{activeScopes:[{year:2026,authorCode:'0001'}]});
 const scope=parent+'/scopes/'+require('../lib/amendment-cache').amendmentScopeHash(2026,'0001');records.set(scope,{year:2026,authorCode:'0001'});records.set(scope+'/amendments/'+code,{amendment:code,row:{amendment:code,rows:[row]}});
 return {db:{collection,doc,runTransaction:work=>work({get:r=>r.get()})},records,reads};
}
test('handler nega produção antes de ler banco; rejeita cursor e emenda de outro escopo',async()=>{
 const fixture=dbFixture(),env={...process.env,FUNCTIONS_EMULATOR:'true'};
 const module=load('amendment-diagnostics',{'firebase-admin/firestore':{getFirestore:()=>fixture.db,Timestamp,FieldPath:{documentId:()=> '__name__'}}});
 const original=process.env.FUNCTIONS_EMULATOR;try{
 delete process.env.FUNCTIONS_EMULATOR;await assert.rejects(module.handleAmendmentDiagnostics({data:{},auth:{uid:'admin'}}),{code:'permission-denied'});assert.equal(fixture.reads.length,0);
 process.env.FUNCTIONS_EMULATOR=env.FUNCTIONS_EMULATOR;
 await assert.rejects(module.handleAmendmentDiagnostics({data:{tenantId:tenant,year:2026,kind:'values',amendment:'202600020001'},auth:{uid:'admin'}}),{code:'permission-denied'});
 await assert.rejects(module.handleAmendmentDiagnostics({data:{tenantId:tenant,year:2026,kind:'values',after:'other'},auth:{uid:'admin'}}),{code:'invalid-argument'});
 const result=await module.handleAmendmentDiagnostics({data:{tenantId:tenant,year:2026,kind:'values',amendment:code},auth:{uid:'admin'}});assert.equal(result.values.length,1);assert.equal(result.values[0].amendment,code);
 }finally{if(original===undefined)delete process.env.FUNCTIONS_EMULATOR;else process.env.FUNCTIONS_EMULATOR=original;}
});

test('chamada exata encontra API após 50 etapas e cursores ficam presos ao tenant e operação',async()=>{
 const fixture=dbFixture(),operation='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',api='33333333-3333-4333-8333-333333333333';
 fixture.records.set('operationRuns/'+operation,{tenantId:tenant,module:'amendments',startedAt:Timestamp.now()});
 fixture.records.set('operationRuns/'+other,{tenantId:'another-tenant',module:'amendments'});
 for(let index=0;index<75;index++)fixture.records.set(`operationRuns/${operation}/steps/step-${String(index).padStart(3,'0')}`,{kind:'api',source:'siop',apiCallId:index===74?api:'44444444-4444-4444-8444-444444444444',operationId:operation,createdAt:Timestamp.now(),status:'ok'});
 const module=load('amendment-diagnostics',{'firebase-admin/firestore':{getFirestore:()=>fixture.db,Timestamp,FieldPath:{documentId:()=> '__name__'}}});
 const original=process.env.FUNCTIONS_EMULATOR;try{process.env.FUNCTIONS_EMULATOR='true';
 const invoke=data=>module.handleAmendmentDiagnostics({auth:{uid:'admin'},data:{tenantId:tenant,year:2026,...data}});
 const first=await invoke({kind:'steps',operationId:operation});assert.equal(first.steps.length,50);assert.equal(first.hasMore,true);
 const exact=await invoke({kind:'steps',operationId:operation,apiCallId:api});assert.equal(exact.steps.length,1);assert.equal(exact.steps[0].apiCallId,api);
 await assert.rejects(invoke({kind:'steps',operationId:other}),{code:'permission-denied'});
 await assert.rejects(invoke({kind:'operations',after:other}),{code:'invalid-argument'});
 await assert.rejects(invoke({kind:'steps',operationId:operation,apiCallId:api,after:'step-001'}),{code:'invalid-argument'});
 }finally{if(original===undefined)delete process.env.FUNCTIONS_EMULATOR;else process.env.FUNCTIONS_EMULATOR=original;}
});
test('HTTP observado liga chamada real do transporte mockado à captura sem registrar corpo ou segredo',async()=>{
 const writes=[];const db={collection:()=>({doc:()=>({set:async data=>writes.push(data),collection:()=>({doc:()=>({create:async data=>writes.push(data)})})})})};
 const observability=load('observability',{'firebase-admin/firestore':{getFirestore:()=>db,Timestamp},'firebase-functions/logger':{debug:()=>{},info:()=>{},warn:()=>{},error:()=>{}}},{fetch:async()=>new Response(JSON.stringify({items:[{id:'synthetic',value:12}]}),{status:200,headers:{'content-type':'application/json'}})});
 const observedCore=load('amendments-core',{'./observability':observability});
 const result=await observability.runObservedOperation({tenantId:tenant,module:'amendments',action:'sync',trigger:'callable'},()=>observedCore.captureSourcePayloads(async()=>{
   const payload=await observedCore.json('https://consultafns.saude.gov.br/recursos/consulta?documento=00000000000001&token=synthetic');
   return [{...row,diagnosticProvenance:{evidence:observedCore.sourceRecordEvidence(payload.items[0])}}];
 }));
 const apiEvent=writes.find(item=>item.kind==='api');assert.ok(apiEvent.apiCallId);assert.equal(result.payloads[0].apiCallId,apiEvent.apiCallId);assert.equal(result.result[0].diagnosticProvenance.evidence[0].apiCallId,apiEvent.apiCallId);
 assert.doesNotMatch(JSON.stringify(writes),/00000000000001|token=synthetic|"items"/);
});
test('proveniência por lote resolve hashes por conector em leitura pontual',async()=>{
 const fixture=dbFixture(),run='55555555-5555-4555-8555-555555555555-2026-transparencia',operation='11111111-1111-4111-8111-111111111111',api='33333333-3333-4333-8333-333333333333';
 const scope='amendmentMonitors/'+tenant+'/scopes/'+require('../lib/amendment-cache').amendmentScopeHash(2026,'0001');
 fixture.records.set(scope+'/amendments/'+code,{amendment:code,row:{amendment:code,rows:[{...row,diagnosticProvenance:{connectorRunId:run,operationId:operation,evidence:[]}}]}});
 fixture.records.set(`amendmentMonitors/${tenant}/connectorRuns/${run}`,{year:2026,operationId:operation,payloadHashes:['a'.repeat(64)]});
 fixture.records.set(`amendmentMonitors/${tenant}/rawPayloads/${run}-0`,{payloadHash:'a'.repeat(64),apiCallId:api});
 const module=load('amendment-diagnostics',{'firebase-admin/firestore':{getFirestore:()=>fixture.db,Timestamp,FieldPath:{documentId:()=> '__name__'}}});
 const original=process.env.FUNCTIONS_EMULATOR;try{process.env.FUNCTIONS_EMULATOR='true';
 const result=await module.handleAmendmentDiagnostics({auth:{uid:'admin'},data:{tenantId:tenant,year:2026,kind:'values',amendment:code}});
 const entry=result.values[0].metrics.find(item=>item.metric==='paid').entries[0];assert.equal(entry.association,'source-batch');assert.equal(entry.evidence[0].apiCallId,api);
 assert.equal(fixture.reads.filter(path=>path.endsWith('/connectorRuns/'+run)).length,1);
 }finally{if(original===undefined)delete process.env.FUNCTIONS_EMULATOR;else process.env.FUNCTIONS_EMULATOR=original;}
});


test('fonte de API normaliza aliases conhecidos e mantém provedor compartilhado sem inferir associações',()=>{
 assert.equal(diagnostic.diagnosticStep(tenant,'one',{source:'portal-transparencia',kind:'api',provider:'portal-transparencia'}).source,'transparencia');
 assert.equal(diagnostic.diagnosticStep(tenant,'two',{source:'fns-public',kind:'api'}).source,'investsus-fns');
 assert.equal(diagnostic.diagnosticStep(tenant,'three',{source:'transferegov',provider:'transferegov',endpointKey:'api-publica.transferegov.gestao.gov.br/parcerias/proposta'}).source,'transferegov');
});


test('memória financeira pagina sem truncar silenciosamente e dá identidade única a cada operando',()=>{
 const rows=Array.from({length:120},(_,index)=>({...row,id:'source-'+index}));
 const first=diagnostic.diagnosticProjection(tenant,{amendment:code,rows},[{source:'transparencia',status:'ok'}],{},undefined,0,'paid');
 const second=diagnostic.diagnosticProjection(tenant,{amendment:code,rows},[{source:'transparencia',status:'ok'}],{},undefined,1,'paid');
 assert.equal(first.metrics.length,1);assert.equal(first.metrics[0].entries.length,50);assert.equal(first.metrics[0].memoryHasMore,true);
 assert.ok(first.metrics[0].entriesTotal>100);assert.equal(second.metrics[0].entries.length,50);
 assert.equal(new Set(first.metrics[0].entries.map(item=>item.id)).size,50);
 assert.equal(first.metrics[0].amount,second.metrics[0].amount);
});


test('diagnóstico municipal usa helper canônico, separa localidades e oculta identidade das associações',()=>{
 const sourceRow={...row,source:'siop',id:'siop-00000000000001',beneficiaryDocument:'00000000000001',beneficiaryAmount:100,budgetProgrammingCode:'one',budgetClassificationCode:'one'};
 const recipient={...row,source:'parcerias',id:'part-00000000000001',beneficiaryDocument:'00000000000001',objectStage:'proposal',beneficiaryRole:'proposal_recipient',municipality:'Porto Velho',uf:'RO'};
 const result=diagnostic.diagnosticProjection(tenant,{amendment:code,rows:[sourceRow,recipient]},[{source:'siop',status:'ok'},{source:'parcerias',status:'ok'}],{},undefined,0,'municipalIndications',{uf:'RO',municipality:'Porto Velho'});
 assert.equal(result.metrics.length,1);const metric=result.metrics[0];assert.equal(metric.amount,100);assert.equal(metric.municipality,'Porto Velho');assert.equal(metric.entries.find(e=>e.decision==='included').territorialAssociation,'same_cnpj');
 assert.ok(metric.entries.some(e=>e.reason==='NOT_INDICATION'));assert.doesNotMatch(JSON.stringify(result),/00000000000001/);
});
