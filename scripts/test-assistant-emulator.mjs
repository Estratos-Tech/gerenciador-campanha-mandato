import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const project='demo-campanha-bb';
export function assertEmulatorTargets(env){
 let config;try{config=env.FIREBASE_CONFIG?JSON.parse(env.FIREBASE_CONFIG):{};}catch{throw Error('Configuração de teste inválida.');}
 if(env.GCLOUD_PROJECT!==project||[env.GOOGLE_CLOUD_PROJECT,env.GCP_PROJECT,config.projectId].some(v=>v&&v!==project)||env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180'||env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||env.GOOGLE_APPLICATION_CREDENTIALS)throw Error('Diagnóstico permitido somente em Auth/Firestore locais e projeto fictício.');
}
export function createDiagnosticFetch(nativeFetch,{realGemini=false,maxRequests=12}={}){
 let requests=0;
 return async(input,init={})=>{
  const u=new URL(typeof input==='string'||input instanceof URL?input.toString():input.url),method=(init.method||(input instanceof Request?input.method:'GET')).toUpperCase();
  const local=u.protocol==='http:'&&u.hostname==='127.0.0.1';
  const auth=local&&u.port==='9099'&&u.pathname==='/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword'&&method==='POST';
  const data=local&&u.port==='8180'&&u.pathname.startsWith(`/v1/projects/${project}/databases/(default)/documents/`)&&method==='GET';
  const gemini=realGemini&&u.origin==='https://generativelanguage.googleapis.com'&&u.pathname==='/v1beta/interactions'&&!u.search&&method==='POST';
  if(u.username||u.password||u.hash||!(auth||data||gemini)||gemini&&JSON.parse(init.body||'{}').store!==false)throw Error('Destino ou operação bloqueado no diagnóstico.');
  if(++requests>maxRequests)throw Error('Limite do diagnóstico atingido.');
  return nativeFetch(input,{...init,redirect:'error',signal:init.signal?AbortSignal.any([init.signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000)});
 };
}

export async function runAssistantEmulatorDiagnostic({realGemini=false}={}){
 assertEmulatorTargets(process.env);
 const names=['METADATA_SERVER_DETECTION','MANDATO_AI_CHAT_ENABLED','WHATSAPP_READ_CHAT_ENABLED','MANDATO_AI_CHAT_MODEL','GEMINI_API_KEY','INTEGRATION_CREDENTIALS_SOURCE'];
 const previous=Object.fromEntries(names.map(n=>[n,process.env[n]])),originalFetch=globalThis.fetch;
 const summary={date:new Date().toISOString(),scope:'isolated-backend-emulator',project,providerMode:realGemini?'real-gemini':'fixture',providerRequests:0,providerHttp:[],checks:{}};
 let db,auth,userCreated=false;const namespace='assistant-local-'+randomUUID(),uid=namespace+'-user',tenantA=namespace+'-a',tenantB=namespace+'-b',refs=[];
 try{
  process.env.METADATA_SERVER_DETECTION='none';
  const require=createRequire(new URL('../functions/package.json',import.meta.url));
  const {initializeApp}=require('firebase-admin/app');initializeApp({projectId:project});
  db=require('firebase-admin/firestore').getFirestore();db.settings({host:process.env.FIRESTORE_EMULATOR_HOST,ssl:false});
  auth=require('firebase-admin/auth').getAuth();
  const {handleReadChat}=require('./lib/chat-runtime');
  summary.phase='local-configuration';
  const local=realGemini?await (await import('./local-preview/protected-gemini-credentials.mjs')).createProtectedGeminiCredentials().get():{apiKey:'synthetic-only',model:'synthetic-model'};
  const configRef=db.doc('assistantLocalTestConfig/'+namespace);
  const fixtures=[['tenants/'+tenantA,{status:'active',systemMode:'mandate',name:'Gabinete fictício Alfa'}],['tenants/'+tenantB,{status:'active',systemMode:'mandate',name:'Gabinete fictício Beta'}],['users/'+uid,{active:true,role:'admin',tenantId:tenantA,accessScope:'territory_agenda'}],['mandatoGovernance/'+tenantA,{policyVersion:1,state:'ready'}],['events/'+namespace+'-own',{tenantId:tenantA,title:'LOCAL-AGENDA-ALFA',calendarType:'ulissis'}],['events/'+namespace+'-foreign',{tenantId:tenantB,title:'FOREIGN-GABINETE-BETA',calendarType:'ulissis'}],[configRef.path,{enabled:true,model:local.model,credentialSource:'protected-local',projectId:project}]];
  for(const [path,value] of fixtures){const ref=db.doc(path);refs.push(ref);await ref.set(value);}
  const config=(await configRef.get()).data();assert.equal(config.projectId,project);assert.equal(config.credentialSource,'protected-local');
  process.env.MANDATO_AI_CHAT_ENABLED=String(config.enabled);process.env.WHATSAPP_READ_CHAT_ENABLED='false';process.env.MANDATO_AI_CHAT_MODEL=config.model;process.env.GEMINI_API_KEY=local.apiKey;
  delete process.env.INTEGRATION_CREDENTIALS_SOURCE;
  summary.checks.localAiConfiguration=true;summary.checks.localPolicyReadable=(await db.doc('mandatoGovernance/'+tenantA).get()).exists;
  const nativeFetch=globalThis.fetch,transport=createDiagnosticFetch(nativeFetch,{realGemini});
  globalThis.fetch=async(input,init={})=>{
   if(String(input)==='https://generativelanguage.googleapis.com/v1beta/interactions'){
    const body=JSON.parse(init.body);assert.equal(body.store,false);assert.equal(body.model,config.model);summary.providerRequests++;
    if(!realGemini)return Response.json(body.generation_config.tool_choice==='none'?{status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'LOCAL-AGENDA-ALFA'}]}]}:{status:'requires_action',steps:[{type:'function_call',id:'local-agenda',name:'consult_records',arguments:{module:'agenda'}}]});
    const started=Date.now();
    try{const response=await transport(input,init);summary.providerHttp.push(response.status);return response;}
    catch(error){summary.providerTransportFailure={name:['TimeoutError','AbortError','TypeError','Error'].includes(error?.name)?error.name:'transport-error',...(typeof error?.cause?.code==='string'&&/^[A-Z_]{1,60}$/.test(error.cause.code)?{code:error.cause.code}:{})};throw error;}
    finally{summary.providerDurationMs=(summary.providerDurationMs||0)+Date.now()-started;}
   }
   return transport(input,init);
  };
  summary.phase='local-auth';const password=randomUUID()+'aA1!';
  await auth.createUser({uid,email:namespace+'@example.invalid',password});userCreated=true;
  const login=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=synthetic-only',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:namespace+'@example.invalid',password,returnSecureToken:true})});assert.equal(login.status,200);
  const {idToken}=await login.json(),token=await auth.verifyIdToken(idToken);assert.equal(token.uid,uid);summary.checks.localAuthVerified=true;
  const dataUrl=`http://127.0.0.1:8180/v1/projects/${project}/databases/(default)/documents/events/`;
  for(const [id,expected] of [[namespace+'-own',200],[namespace+'-foreign',403]]){const r=await fetch(dataUrl+id,{headers:{Authorization:'Bearer '+idToken}});assert.equal(r.status,expected);await r.body?.cancel();}summary.checks.clientTenantIsolation=true;
  const before=summary.providerRequests;
  await assert.rejects(handleReadChat({data:{message:'Minha agenda'}}),{code:'unauthenticated'});
  await assert.rejects(handleReadChat({auth:{uid,token},data:{message:'Minha agenda',tenantId:tenantB}}));
  await db.doc('users/'+uid).update({active:false});await assert.rejects(handleReadChat({auth:{uid,token},data:{message:'Minha agenda'}}),{code:'permission-denied'});await db.doc('users/'+uid).update({active:true});
  assert.equal(summary.providerRequests,before);summary.checks.unauthorizedCallsBlockedBeforeGemini=true;
  summary.phase='assistant-query';
  const answer=await handleReadChat({auth:{uid,token},data:{message:'Consulte somente os registros da minha agenda interna, sem filtros. Liste os títulos encontrados.'}});
  const results=answer.toolResults.filter(r=>r.tool==='consult_records');assert.ok(results.length>0);
  assert.ok(results.some(r=>r.result.data.records.some(v=>v.title==='LOCAL-AGENDA-ALFA')));assert.doesNotMatch(JSON.stringify(answer),/FOREIGN-GABINETE-BETA/);assert.ok(answer.answer.trim());
  summary.checks.ownAgendaReturned=true;summary.checks.otherTenantExcluded=true;summary.checks.nonemptyAnswer=true;summary.ok=true;
 }catch(error){summary.ok=false;summary.errorCode=['unauthenticated','permission-denied','failed-precondition','unavailable','cancelled','resource-exhausted','invalid-argument'].includes(error?.code)?error.code:'local-test-failed';}
 finally{
  globalThis.fetch=originalFetch;
  const cleanup=await Promise.allSettled([...refs.map(ref=>ref.delete()),...(userCreated?[auth.deleteUser(uid)]:[])]);summary.cleanupOk=cleanup.every(r=>r.status==='fulfilled');if(!summary.cleanupOk)summary.ok=false;
  if(db)await db.terminate();
  for(const name of names){if(previous[name]===undefined)delete process.env[name];else process.env[name]=previous[name];}
 }
 await mkdir('.local',{recursive:true});await writeFile('.local/assistant-emulator-'+(realGemini?'real':'fixture')+'-summary.json',JSON.stringify(summary,null,2)+'\n');
 return summary;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{if(process.argv.slice(2).some(a=>a!=='--real-gemini'))throw Error();const summary=await runAssistantEmulatorDiagnostic({realGemini:process.argv.includes('--real-gemini')});console.log(JSON.stringify(summary));process.exitCode=summary.ok?0:1;}
 catch{console.error('Diagnóstico recusado: confira somente a configuração local dos emuladores.');process.exitCode=1;}
}
