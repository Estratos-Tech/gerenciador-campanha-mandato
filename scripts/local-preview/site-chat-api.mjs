import {randomBytes} from 'node:crypto';
import {createSiteChatStore} from './site-chat-store.mjs';
import {geminiOperatorPage} from './gemini-operator-page.mjs';
import {createChatSimulationApi} from './chat-simulation.mjs';
import {createLocalApi} from './real-api.mjs';
const failure=(code,message)=>Object.assign(Error(message),{code});
const statuses={'unauthenticated':401,'permission-denied':403,'invalid-argument':400,'failed-precondition':409,'resource-exhausted':429,'cancelled':408};
const messages={'unauthenticated':'Entre com sua conta da homologação.','permission-denied':'Seu login não possui o acesso de leitura necessário nesta consulta.','invalid-argument':'Pergunta ou argumentos inválidos.','failed-precondition':'Configure o Gemini local e teste a conexão antes de consultar.','resource-exhausted':'Limite, cota ou saldo indisponível. Tente mais tarde.','cancelled':'Consulta cancelada.'};
const providerMessages=new Set(['Credencial Gemini não autorizada.','Saldo de Gemini indisponível. Confira o faturamento do provedor.','Cota de Gemini indisponível. Tente novamente mais tarde.','Modelo Gemini configurado não disponível. Confira o nome e o acesso.','Confira a configuração de Gemini e os pré-requisitos do projeto.','Gemini indisponível nesta consulta.']);
export function createSiteApis(backend,{origin,mode='gemini',firebaseConfig,credentials,inlabsCredentials,authorizeResearch,fetcher=globalThis.fetch}){
 const api=createLocalApi(backend,{origin,credentials:inlabsCredentials,authorizeResearch,fetcher});
 const chatApi=createSiteChatApi(backend,{origin,mode,...firebaseConfig,credentials,dataFetcher:fetcher,geminiFetcher:fetcher,withOfficialRead:api.withOfficialRead,authorizeSimulation:async(req,data)=>authorizeResearch(req,{tenantId:data.tenantId}),getInlabsCredentials:inlabsCredentials.get});
 return {api,chatApi};
}
export function createSiteChatApi(backend,{origin,mode='gemini',projectId,apiKey,credentials,dataFetcher=fetch,geminiFetcher=fetch,withOfficialRead=work=>work(),authorizeSimulation,getInlabsCredentials}={}){
 const base=new URL(origin);if(base.protocol!=='http:'||base.hostname!=='127.0.0.1'||projectId!=='campanha-ulissis-lima-hml'||!apiKey||!['gemini','simulation'].includes(mode))throw Error('Configuração do chat local inválida.');
 const csrf=randomBytes(32).toString('hex'),busy=new Set();let verifiedVersion='',diagnosticBusy=false,nextDiagnostic=0;
 const simulation=mode==='simulation'?createChatSimulationApi(backend,{origin,authorize:authorizeSimulation}):null;
 const metadata=async()=>{try{const c=await credentials.get();return {mode,configured:true,verified:c.version===verifiedVersion,model:c.model};}catch{return {mode,configured:false,verified:false};}};
 const send=(res,status,value)=>{res.statusCode=status;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value));};
 async function body(req){
  if(!String(req.headers['content-type']).startsWith('application/json'))throw failure('invalid-argument','Envie JSON.');let bytes=0;const chunks=[];
  for await(const chunk of req){bytes+=chunk.length;if(bytes>9000)throw failure('invalid-argument','Entrada acima do limite.');chunks.push(chunk);}
  let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw failure('invalid-argument','JSON inválido.');}
  if(!value||typeof value!=='object'||Array.isArray(value))throw failure('invalid-argument','Entrada inválida.');return value;
 }
 async function lookup(authorization,signal){
  if(typeof authorization!=='string'||!/^Bearer [^\s]{1,16000}$/.test(authorization))throw failure('unauthenticated','Entre no sistema.');
  let response;try{response=await dataFetcher(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:authorization.slice(7)}),redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});}catch{throw failure('unauthenticated','Sessão indisponível.');}
  if(!response.ok){await response.body?.cancel();throw failure('unauthenticated','Sessão inválida.');}
  let users;try{users=(await response.json()).users;}catch{throw failure('unauthenticated','Sessão inválida.');}
  if(!Array.isArray(users)||users.length!==1||!/^[-\w]{1,128}$/.test(users[0].localId||'')||users[0].disabled===true)throw failure('unauthenticated','Sessão inválida.');return users[0].localId;
 }
 async function ask(req,input,signal){
  if(Object.keys(input).some(k=>!['message','tenantId'].includes(k)))throw failure('invalid-argument','Argumentos inválidos.');
  const authorization=req.headers.authorization,uid=await lookup(authorization,signal);
  const config=await credentials.get();if(config.version!==verifiedVersion)throw failure('failed-precondition','Teste a conexão local primeiro.');
  if(busy.has(uid)||busy.size>=8)throw failure('resource-exhausted','Aguarde a consulta anterior.');busy.add(uid);
  try{
   const db=createSiteChatStore({projectId,authorization,fetcher:dataFetcher,signal});
   const governance=async id=>{
    try{return (await db.doc('mandatoGovernance/'+id).get()).data();}
    catch(error){if(error?.code==='permission-denied')throw Object.assign(failure('failed-precondition','Leitura técnica da política indisponível.'),{reason:'LOCAL_POLICY_READ_UNAVAILABLE'});throw error;}
   };
   const auth=backend.createChatAuthorization({user:async id=>(await db.doc('users/'+id).get()).data(),tenant:async id=>(await db.doc('tenants/'+id).get()).data(),governance,contact:async()=>undefined,userEnabled:async id=>(await lookup(authorization,signal))===id,operational:async id=>db.runTransaction(async tx=>{const {actor}=await backend.readMandatoAuthorization(db,tx,id);return {permissions:actor.permissions||[],revision:JSON.stringify(actor)};})});
   const authorize=async caller=>{const actor=await auth(caller);if(input.tenantId!==undefined&&input.tenantId!==actor.tenantId)throw failure('permission-denied','Gabinete divergente.');return actor;};
   const read=backend.createChatDataReader({workspace:async actor=>({...backend.projectRecord(actor.tenantId,actor.tenant,['name','clientName','systemMode','status']),parliamentarian:actor.tenant.parliamentarian?backend.projectRecord('',actor.tenant.parliamentarian,['name','source','id']):null}),
    records:async(actor,query)=>query.module==='resultados'?backend.readClientElectionResults(actor.tenant):query.module==='configuracoes'?{records:[backend.projectRecord(actor.tenantId,actor.tenant,['name','clientName','systemMode','status'])]}:backend.readWorkspaceInternalRecords(db,{tenantId:actor.tenantId,userId:actor.uid,linkedRole:actor.profile.role,leaderId:actor.profile.leaderId||''},query.module,query),
    budget:(actor,year,page)=>backend.readChatBudgetFromStore(db,actor,year,page),
    research:()=>{const runtime=backend.createResearchSources({getInlabsCredentials});const service=backend.createOfficialSourceSearch(runtime);const dispose=service.dispose.bind(service);service.dispose=()=>{dispose();runtime.clearInlabsSession?.();};return service;},
    tracking:async(input,signal)=>backend.withOfficialSourceRead(signal,()=>backend.readLegislativeProposition(input))});
   const started=Date.now(),metrics={requests:0};
   const model=backend.createGeminiChatModel({getConfig:async()=>{const c=await credentials.get();if(c.version!==config.version)throw failure('failed-precondition','Configuração alterada.');return c;},fetcher:geminiFetcher,onUsage:usage=>{metrics.requests+=usage.requests;for(const key of ['inputTokens','outputTokens','totalTokens'])if(usage[key]!==undefined)metrics[key]=(metrics[key]||0)+usage[key];}});
   const response=await backend.createReadChat({authorize,read:(...args)=>withOfficialRead(()=>read(...args)),model}).ask({uid,channel:'site'},{message:input.message},signal);
   return {...response,simulation:false,provider:'gemini',metrics:{...metrics,durationMs:Date.now()-started}};
  }finally{busy.delete(uid);}
 }
 return async(req,res,next)=>{
  const route=req.url?.split('?')[0];if(!['/__preview/chat','/__preview/chat/status','/__preview/gemini','/__preview/gemini/config','/__preview/gemini/test'].includes(route))return next();
  if(req.headers.host!==base.host||req.headers.origin&&req.headers.origin!==base.origin)return send(res,403,{error:'Origem local inválida.'});
  const controller=new AbortController();res.once('close',()=>{if(!res.writableEnded)controller.abort();});
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(120000)]);
  try{
   if(req.method==='GET'&&route==='/__preview/chat/status')return send(res,200,await metadata());
   if(req.method==='GET'&&route==='/__preview/gemini'){
    const nonce=randomBytes(18).toString('base64');res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`);res.setHeader('X-Frame-Options','DENY');return res.end(geminiOperatorPage(nonce));
   }
   if(req.method==='GET'&&route==='/__preview/gemini/config')return send(res,200,{...await metadata(),csrf});
   if(req.method!=='POST'||req.headers.origin!==base.origin)return send(res,405,{error:'Operação local indisponível.'});
   if(route==='/__preview/chat'){
    if(mode==='simulation')return simulation(req,res,next);
    return send(res,200,await ask(req,await body(req),signal));
   }
   if(req.headers['x-mandato-operator']!==csrf)return send(res,403,{error:'Controle local inválido.'});
   const input=await body(req);
   if(route==='/__preview/gemini/config'){
    verifiedVersion='';nextDiagnostic=0;if(Object.keys(input).some(k=>!['apiKey','model','credentialType'].includes(k)))throw failure('invalid-argument','Campos inválidos.');await credentials.configure(input);return send(res,200,await metadata());
   }
   if(route==='/__preview/gemini/test'){
    if(Object.keys(input).length)throw failure('invalid-argument','O teste não recebe dados de gabinete.');
    if(diagnosticBusy||Date.now()<nextDiagnostic)throw failure('resource-exhausted','Aguarde antes de testar novamente.');diagnosticBusy=true;nextDiagnostic=Date.now()+10000;
    try{
    const c=await credentials.get();const model=backend.createGeminiChatModel({getConfig:async()=>c,fetcher:geminiFetcher});
    await model.plan('Teste técnico com dados fictícios. Solicite get_my_workspace, sem dados de pessoas.',{uid:'synthetic-diagnostic',tenantId:'synthetic-diagnostic',scope:'diagnostic',modules:[],recordModules:[]},signal);
    if((await credentials.get()).version!==c.version)throw failure('failed-precondition','Configuração alterada durante o teste.');verifiedVersion=c.version;
    return send(res,200,{providerResponded:true,requests:1,...await metadata()});
    }finally{diagnosticBusy=false;}
   }
   return send(res,404,{error:'Rota local indisponível.'});
  }catch(error){
   const reason=error?.reason||error?.details?.reason;
   if(reason==='LOCAL_POLICY_READ_UNAVAILABLE')return send(res,409,{reason,error:'O backend local não tem acesso à política de permissões do gabinete. É necessário configurar acesso técnico de leitura na homologação.'});
   if(reason==='POLICY_UNAVAILABLE')return send(res,409,{error:'A política do gabinete está indisponível ou em migração. Confira o acesso de leitura com o administrador.'});
   if(['AUTH_REQUIRED','ACTION_FORBIDDEN','TENANT_UNAVAILABLE'].includes(reason))return send(res,reason==='AUTH_REQUIRED'?401:403,{error:'Login ou gabinete indisponível para esta consulta.'});
   return send(res,statuses[error?.code]||503,{error:providerMessages.has(error?.message)?error.message:messages[error?.code]||'Não foi possível concluir a consulta. Confira a configuração e os acessos.'});
  }
 };
}
