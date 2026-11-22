import {createServer,IncomingMessage,ServerResponse} from 'node:http';
import {createHash} from 'node:crypto';
import {getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {captureSourcePayloads} from './amendments-core';
import {fnsForPublicReference,fnsRetryAfterAt,withFnsCollection,FNS_CONNECTOR_VERSION} from './amendments-fns';

export const LOCAL_FNS_PROJECT='campanha-ulissis-lima-hml';
export const LOCAL_FNS_PORT=5174;
export const LOCAL_FNS_PATH='/local-fns-validation/v1';
const origins=new Set(['http://127.0.0.1:5173','http://localhost:5173','http://[::1]:5173']);
const idPattern=/^[\w-]{1,128}$/;
class LocalError extends Error{constructor(readonly status:number,message:string){super(message);}}
type Document={fields?:Record<string,any>};
type Dependencies={
 verifyToken:(token:string)=>Promise<{uid:string;aud:string;iss:string}>;
 readDocument:(path:string,token:string)=>Promise<Document>;
 collect:typeof fnsForPublicReference;
};
function stringField(doc:Document,name:string){return doc.fields?.[name]?.stringValue;}
export function localFnsRuntimeAllowed(env:NodeJS.ProcessEnv){
 return !env.FIREBASE_AUTH_EMULATOR_HOST&&!env.FIRESTORE_EMULATOR_HOST&&['GCLOUD_PROJECT','GOOGLE_CLOUD_PROJECT'].every(key=>!env[key]||env[key]===LOCAL_FNS_PROJECT);
}
function defaults():Dependencies{
 const name='fns-local-validation-homologacao';
 // ID-token verification uses public certificates; administrative token discovery is forbidden.
 const app=getApps().find(app=>app.name===name)||initializeApp({projectId:LOCAL_FNS_PROJECT,credential:{getAccessToken:async()=>{throw new Error('Credenciais administrativas indisponíveis na validação local.');}}},name);
 return {
  verifyToken:async token=>{
   try{return await getAuth(app).verifyIdToken(token);}catch{throw new LocalError(401,'Sessão de homologação inválida ou expirada. Entre novamente.');}
  },
  readDocument:async(path,token)=>{
   // Forward the user's verified token only to their own profile/tenant in homologacao.
   let response:Response;
   try{response=await fetch(`https://firestore.googleapis.com/v1/projects/${LOCAL_FNS_PROJECT}/databases/(default)/documents/${path}`,{headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(15000)});}
   catch{throw new LocalError(503,'Não foi possível verificar o acesso na homologação.');}
   if(response.status===401||response.status===403||response.status===404)throw new LocalError(403,'Perfil ou cliente não autorizado na homologação.');
   if(!response.ok)throw new LocalError(503,'A verificação de acesso na homologação está indisponível.');
   return await response.json();
  },
  collect:fnsForPublicReference,
 };
}
async function body(req:IncomingMessage){
 if(!req.headers['content-type']?.startsWith('application/json'))throw new LocalError(415,'Use JSON para a consulta local.');
 if(Number(req.headers['content-length']||0)>4096){req.resume();throw new LocalError(413,'Consulta local acima do limite.');}
 const chunks:Buffer[]=[];let length=0;
 for await(const chunk of req){length+=chunk.length;if(length>4096)throw new LocalError(413,'Consulta local acima do limite.');chunks.push(chunk);}
 try{const value=JSON.parse(Buffer.concat(chunks).toString());if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw new LocalError(400,'Consulta local inválida.');}
}
export function createFnsLocalValidationServer(injected?:Dependencies){
 if(!injected&&!localFnsRuntimeAllowed(process.env))throw new Error('Ambiente incompatível com a validação FNS local.');
 const deps=injected||defaults();
 type Result={rows:Awaited<ReturnType<typeof fnsForPublicReference>>;provenance:{url:string;payloadHash:string;capturedAt?:string;payload:string}[];generatedAt:string;coverage:string;inputOrigin:string};
 const cache=new Map<string,{until:number;result:Result}>();let collecting=false;
 const send=(res:ServerResponse,status:number,value:unknown)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
 const server=createServer(async(req,res)=>{
  try{
   if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress||''))throw new LocalError(403,'Acesso somente local.');
   if(!/^(?:127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(req.headers.host||''))throw new LocalError(403,'Host local inválido.');
   const origin=req.headers.origin;
   if(origin&&!origins.has(origin))throw new LocalError(403,'Origem não autorizada para validação local.');
   if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
   if(req.method==='OPTIONS'){
    if(req.url!==`${LOCAL_FNS_PATH}/proposals`)throw new LocalError(404,'Rota de validação FNS não encontrada.');
    if(!origin||req.headers['access-control-request-method']!=='POST'||String(req.headers['access-control-request-headers']||'').split(',').some(header=>!['authorization','content-type'].includes(header.trim().toLowerCase())))throw new LocalError(403,'Preflight local não autorizado.');
    res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Max-Age':'300'});res.end();return;
   }
   if(req.url===`${LOCAL_FNS_PATH}/health`&&req.method==='GET'){send(res,200,{service:'local-fns-validation',projectId:LOCAL_FNS_PROJECT,readOnly:true,connectorVersion:FNS_CONNECTOR_VERSION});return;}
   if(req.url!==`${LOCAL_FNS_PATH}/proposals`||req.method!=='POST')throw new LocalError(404,'Rota de validação FNS não encontrada.');
   if(!origin)throw new LocalError(403,'Origem local obrigatória.');
   const match=/^Bearer (\S{20,20000})$/.exec(req.headers.authorization||'');
   if(!match)throw new LocalError(401,'Entre na homologação para consultar o FNS.');
   const token=match[1],identity=await deps.verifyToken(token);
   if(identity.aud!==LOCAL_FNS_PROJECT||identity.iss!==`https://securetoken.google.com/${LOCAL_FNS_PROJECT}`||!idPattern.test(identity.uid))throw new LocalError(401,'A sessão deve pertencer à homologação.');
   const input=await body(req);
   if(Object.keys(input).some(key=>!['tenantId','amendment','beneficiary'].includes(key))||typeof input.tenantId!=='string'||!idPattern.test(input.tenantId)||typeof input.amendment!=='string'||!/^\d{12}$/.test(input.amendment)||typeof input.beneficiary!=='string'||input.beneficiary.length>24)throw new LocalError(400,'Informe código completo da emenda e CNPJ.');
   const cnpj=input.beneficiary.replace(/\D/g,''),year=Number(input.amendment.slice(0,4));
   if(!/^\d{14}$/.test(cnpj)||year<2009||year>new Date().getUTCFullYear())throw new LocalError(400,'CNPJ ou exercício inválido.');
   const profile=await deps.readDocument(`users/${identity.uid}`,token);
   if(profile.fields?.active?.booleanValue!==true||stringField(profile,'role')!=='admin'||stringField(profile,'accessScope')==='territory_agenda'||stringField(profile,'tenantId')!==input.tenantId)throw new LocalError(403,'Consulta restrita ao administrador do próprio cliente.');
   const tenant=await deps.readDocument(`tenants/${input.tenantId}`,token);
   const author=tenant.fields?.parliamentarian?.mapValue?.fields?.budgetAuthorCode?.stringValue;
   if(stringField(tenant,'status')!=='active'||stringField(tenant,'systemMode')!=='mandate')throw new LocalError(403,'Cliente de mandato ativo necessário.');
   if(!/^\d{4}$/.test(author||''))throw new LocalError(412,'Cadastre o código oficial do autor no cliente para esta validação.');
   if(input.amendment.slice(4,8)!==author)throw new LocalError(403,'A emenda não pertence ao autor do cliente autenticado.');
   // Reauthorize every request, including hits; no tokens or user profiles enter the cache.
   const key=createHash('sha256').update(JSON.stringify([input.tenantId,input.amendment,cnpj])).digest('hex');
   const hit=cache.get(key);if(hit&&hit.until>Date.now()){send(res,200,{...hit.result,cacheHit:true});return;}
   if(collecting)throw new LocalError(409,'Uma coleta FNS local está em andamento. Aguarde e tente novamente.');
   collecting=true;
   try{
    const captured=await captureSourcePayloads(()=>withFnsCollection(()=>deps.collect(input.amendment,year,cnpj)));
    if(captured.error){
     const until=fnsRetryAfterAt();
     if(until){res.setHeader('Retry-After',String(Math.max(1,Math.ceil((until-Date.now())/1000))));throw new LocalError(429,'O portal FNS limitou as consultas. Aguarde antes de tentar novamente.');}
     throw new LocalError(502,'A coleta pública FNS não pôde ser concluída. Nenhum dado foi gravado; tente novamente mais tarde.');
    }
    const result:Result={rows:captured.result!,provenance:captured.payloads,generatedAt:new Date().toISOString(),coverage:'partial',inputOrigin:'Referência pública informada pelo usuário; não consultada no SIOP.'};
    for(const [k,value] of cache)if(value.until<=Date.now())cache.delete(k);
    if(cache.size>=10)cache.delete(cache.keys().next().value!);
    cache.set(key,{until:Date.now()+300000,result});send(res,200,{...result,cacheHit:false});
   }finally{collecting=false;}
  }catch(error){if(!res.headersSent)send(res,error instanceof LocalError?error.status:503,{error:error instanceof LocalError?error.message:'Validação local indisponível; nenhum dado foi gravado.'});else res.end();}
 });
 server.requestTimeout=120000;server.headersTimeout=10000;
 return server;
}
if(require.main===module){
 if(!localFnsRuntimeAllowed(process.env))throw new Error('Validação FNS exige homologação remota, sem flags de emulador ou projeto de produção.');
 const server=createFnsLocalValidationServer();
 server.listen(LOCAL_FNS_PORT,'127.0.0.1',()=>console.log(`Consulta FNS local de leitura: http://127.0.0.1:${LOCAL_FNS_PORT}${LOCAL_FNS_PATH}/health — Firebase ${LOCAL_FNS_PROJECT}`));
}
