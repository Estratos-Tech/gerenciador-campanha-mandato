import {assertEmulatorTargets} from '../test-assistant-emulator.mjs';
import {randomBytes} from 'node:crypto';
import {openAiOperatorPage} from './openai-operator-page.mjs';
const fail=(code)=>Object.assign(Error('Local request rejected.'),{code});
export function createAssistantEmulatorApi({env=process.env,origin,db,auth,ids,configRef,credentials,modelFactory,ask,fixture=false,provider='gemini'}){
 assertEmulatorTargets(env);const base=new URL(origin);
 if(base.protocol!=='http:'||base.hostname!=='127.0.0.1'||db.projectId!=='demo-campanha-bb'||auth.app.options.projectId!=='demo-campanha-bb')throw Error('Contexto emulado inválido.');
 if(!['gemini','openai'].includes(provider)||provider==='openai'&&fixture)throw Error('Provedor local inválido.');
 const label=provider==='openai'?'OpenAI':'Gemini',csrf=randomBytes(32).toString('hex'),busy=new Set();let verified=false;
 const config=async()=>{const c=(await configRef.get()).data();if(!c?.enabled||c.credentialSource!=='protected-local'||(c.provider||'gemini')!==provider)throw fail('failed-precondition');const secret=await credentials.get();if(c.model!==secret.model)throw fail('failed-precondition');return secret;};
 const metadata=async()=>{let c;try{c=await config();}catch{}return {mode:fixture?'simulation':provider,environment:'emulator',configured:!!c,verified:!!c&&verified,model:c?.model};};
 const send=(res,status,body)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(body));};
 const body=async req=>{if(!req.headers['content-type']?.startsWith('application/json'))throw fail('invalid-argument');const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>9000)throw fail('invalid-argument');chunks.push(chunk);}try{const value=JSON.parse(Buffer.concat(chunks).toString());if(!value||Array.isArray(value)||typeof value!=='object')throw Error();return value;}catch{throw fail('invalid-argument');}};
 return async(req,res,next)=>{
  const path=req.url?.split('?')[0];if(!path?.startsWith('/__preview/'))return next();
  if(req.headers.host!==base.host||req.headers.origin&&req.headers.origin!==base.origin)return send(res,403,{error:'Origem local inválida.'});
  const controller=new AbortController();res.once('close',()=>{if(!res.writableEnded)controller.abort();});const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(120000)]);
  try{
   if(req.method==='GET'&&path==='/__preview/chat/status'){
    return send(res,200,await metadata());
   }
   if(provider==='openai'&&req.method==='GET'&&path==='/__preview/openai'){
    const nonce=randomBytes(18).toString('base64');res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`);res.setHeader('X-Frame-Options','DENY');return res.end(openAiOperatorPage(nonce));
   }
   if(provider==='openai'&&path==='/__preview/openai/config'){
    if(req.method==='GET')return send(res,200,{...await metadata(),csrf});
    if(req.method!=='POST'||req.headers.origin!==base.origin||req.headers['x-mandato-operator']!==csrf)return send(res,403,{error:'Controle local inválido.'});
    if(busy.size)throw fail('resource-exhausted');const input=await body(req);if(Object.keys(input).some(k=>!['credentialType','apiKey','model'].includes(k)))throw fail('invalid-argument');verified=false;
    await credentials.configure(input);await configRef.set({enabled:true,provider,model:input.model,credentialSource:'protected-local',projectId:'demo-campanha-bb'});return send(res,200,await metadata());
   }
   if(!['/__preview/emulator/login','/__preview/chat'].includes(path))return send(res,404,{error:'Operação indisponível neste teste local.'});
   if(req.method!=='POST'||req.headers.origin!==base.origin)return send(res,403,{error:'Operação exige a página local.'});
   const input=await body(req);
   if(path==='/__preview/emulator/login'){
    if(Object.keys(input).some(k=>k!=='cabinet')||typeof input.cabinet!=='string'||!Object.hasOwn(ids,input.cabinet))throw fail('invalid-argument');const uid=ids[input.cabinet];
    if((await auth.getUser(uid)).disabled||(await db.doc('users/'+uid).get()).data()?.active!==true)throw fail('permission-denied');
    return send(res,200,{token:await auth.createCustomToken(uid)});
   }
   if(Object.keys(input).some(k=>!['message','tenantId'].includes(k)))throw fail('invalid-argument');
   if(typeof req.headers.authorization!=='string'||!/^Bearer [^\s]{1,16000}$/.test(req.headers.authorization))throw fail('unauthenticated');
   let token;try{token=await auth.verifyIdToken(req.headers.authorization.slice(7));}catch{throw fail('unauthenticated');}
   if(!Object.values(ids).includes(token.uid))throw fail('permission-denied');const member=(await db.doc('users/'+token.uid).get()).data();
   if(!member||input.tenantId!==undefined&&input.tenantId!==member.tenantId)throw fail('permission-denied');
   if(busy.has(token.uid)||busy.size>=8)throw fail('resource-exhausted');busy.add(token.uid);
   try{
   const metrics={requests:0},started=performance.now();
   const model=modelFactory({getConfig:config,timeoutMs:55000,onUsage:usage=>{verified=true;metrics.requests+=usage.requests;for(const k of ['inputTokens','outputTokens','totalTokens'])if(usage[k]!==undefined)metrics[k]=(metrics[k]||0)+usage[k];}});
   const result=await ask({uid:token.uid,channel:'site'},{message:input.message},model,signal);
   return send(res,200,{...result,simulation:fixture,...(!fixture?{provider}:{}),metrics:{...metrics,durationMs:Math.round(performance.now()-started)}});
   }finally{busy.delete(token.uid);}
  }catch(error){
   const codes={'unauthenticated':401,'permission-denied':403,'invalid-argument':400,'failed-precondition':409,'resource-exhausted':429,'cancelled':408};
   const messages={'unauthenticated':'Entre em um gabinete fictício pelos botões do teste.','permission-denied':'Acesso negado ao gabinete desta consulta.','invalid-argument':'Pergunta ou argumentos inválidos.','failed-precondition':'Confira a configuração local de IA no emulador.','resource-exhausted':`Aguarde a consulta anterior ou confira a cota de ${label}.`,'cancelled':'Consulta cancelada.'};
   const allowed=new Set(['O Gemini não respondeu no prazo da consulta. Tente novamente.','Gemini indisponível nesta consulta.','Credencial Gemini não autorizada.','Modelo Gemini configurado não disponível. Confira o nome e o acesso.','Cota de Gemini indisponível. Tente novamente mais tarde.','Saldo de Gemini indisponível. Confira o faturamento do provedor.','A OpenAI não respondeu no prazo da consulta. Tente novamente.','OpenAI indisponível nesta consulta.','Credencial OpenAI não autorizada.','Saldo ou cota da OpenAI indisponível. Confira o faturamento.','Limite de requisições da OpenAI atingido. Tente novamente mais tarde.','Modelo OpenAI não disponível para esta chave.','Confira a configuração local da OpenAI.']);
   return send(res,codes[error?.code]||503,{error:allowed.has(error?.message)?error.message:messages[error?.code]||`${label} não concluiu esta consulta. Tente novamente.`});
  }
 };
}
