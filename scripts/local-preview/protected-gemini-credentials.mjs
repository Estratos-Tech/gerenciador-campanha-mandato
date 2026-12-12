import {readFile,writeFile,mkdir,unlink} from 'node:fs/promises';
import {join,dirname,isAbsolute} from 'node:path';
import {homedir} from 'node:os';import {randomUUID} from 'node:crypto';
import {localDpapi} from './protected-inlabs-credentials.mjs';
const failure=()=>Error('Configuração protegida do Gemini ausente ou inválida. Configure-a neste computador.');
function validate(value){
 if(!value||value.credentialType!=='api-key'||typeof value.apiKey!=='string'||!value.apiKey.trim()||value.apiKey.length>4096||['\r','\n','\0'].some(c=>value.apiKey.includes(c))||typeof value.model!=='string'||!/^[\w./-]{1,100}$/.test(value.model))throw failure();
 return {credentialType:'api-key',apiKey:value.apiKey.trim(),model:value.model,version:typeof value.version==='string'?value.version:randomUUID()};
}
export function createProtectedGeminiCredentials({file=join(process.env.LOCALAPPDATA||join(homedir(),'AppData','Local'),'MandatoPrime','credentials','gemini.protected'),env=process.env,seal=input=>localDpapi('protect',input),unseal=input=>localDpapi('unprotect',input)}={}){
 if(!isAbsolute(file))throw failure();
 const fromEnv=()=>Object.hasOwn(env,'MANDATO_GEMINI_LOCAL_KEY')||Object.hasOwn(env,'MANDATO_GEMINI_LOCAL_MODEL');
 const clear=async()=>{await unlink(file).catch(e=>{if(e.code!=='ENOENT')throw failure();});};
 const get=async()=>{
  try{
   if(fromEnv())return validate({credentialType:'api-key',apiKey:env.MANDATO_GEMINI_LOCAL_KEY,model:env.MANDATO_GEMINI_LOCAL_MODEL,version:'environment'});
   const raw=await readFile(file);if(raw.length>20000)throw failure();return validate(JSON.parse(await unseal(raw.toString('utf8'))));
  }catch{throw failure();}
 };
 const status=async()=>{try{const c=await get();return {configured:true,model:c.model,version:c.version,source:fromEnv()?'environment':'protected-local-configuration'};}catch{return {configured:false,source:fromEnv()?'environment':'protected-local-configuration'};}};
 return {get,status,clear,async configure(value){
  if(fromEnv())throw Error('A credencial local é gerenciada pelo ambiente.');
  await clear();const config=validate({...value,version:randomUUID()});let encrypted;
  try{encrypted=await seal(JSON.stringify(config));await mkdir(dirname(file),{recursive:true});await writeFile(file,encrypted,{mode:0o600});}catch{await clear();throw failure();}
  return status();
 }};
}
