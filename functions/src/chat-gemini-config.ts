import {createDecipheriv} from 'node:crypto';
import {chatFailure} from './chat-engine';
import {runtimeProjectId} from './runtime-environment';

const hmlProject='campanha-ulissis-lima-hml';
const credentialName='GEMINI_API_KEY';
const configurationFailure=()=>chatFailure('failed-precondition','Configuração protegida do Gemini ausente, inválida ou incompatível com o ambiente.');
function credentialSource(env:NodeJS.ProcessEnv){
 let project:string|undefined;try{project=runtimeProjectId(env);}catch{throw configurationFailure();}
 const configured=env.INTEGRATION_CREDENTIALS_SOURCE;
 if(configured&&!['firestore','secret-manager'].includes(configured)||configured==='firestore'&&project!==hmlProject||project===hmlProject&&(configured==='secret-manager'||!!env.FIRESTORE_EMULATOR_HOST))throw configurationFailure();
 return {project,protectedStore:project===hmlProject};
}
/** Reuse the Assistente's existing master binding; no remote secret provisioning. */
export function geminiChatSecretNames(env:NodeJS.ProcessEnv=process.env){return credentialSource(env).protectedStore?['BB_BANK_CONFIG_KEY']:['GEMINI_API_KEY'];}

type Dependencies={env:NodeJS.ProcessEnv;connectedProject:()=>string;readDocument:(path:string)=>Promise<Record<string,any>|undefined>;protectionKey:()=>string;secretValue:()=>string};
/** Read-only compatibility with the protected envelope documented in f32a996. No cache/fallback. */
export async function readGeminiChatConfig(deps:Dependencies){
 const source=credentialSource(deps.env),model=deps.env.MANDATO_AI_CHAT_MODEL??'gemini-4-hydrogen';
 if(!source.project||!model||!/^[a-zA-Z0-9._/-]{1,100}$/.test(model))throw configurationFailure();
 let connected:string;try{connected=deps.connectedProject();}catch{throw configurationFailure();}
 if(connected!==source.project)throw configurationFailure();
 let apiKey:unknown;
 if(source.protectedStore){
  let document:Record<string,any>|undefined;
  try{document=await deps.readDocument(`integrationCredentials/${credentialName}`);}catch{throw chatFailure('unavailable','Não foi possível ler a configuração protegida do Gemini.');}
  if(!document||document.projectId!==hmlProject||document.scope!=='platform'||document.tenantId!==undefined||document.enabled!==true||typeof document.version!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(document.version))throw configurationFailure();
  const envelope=document.encrypted;
  if(!envelope||!['iv','tag','ciphertext'].every(k=>typeof envelope[k]==='string'&&envelope[k].length<=16384&&/^[A-Za-z0-9+/]+={0,2}$/.test(envelope[k]))||Buffer.from(envelope.iv,'base64').length!==12||Buffer.from(envelope.tag,'base64').length!==16)throw configurationFailure();
  try{
   const master=deps.protectionKey();if(!/^[A-Za-z0-9+/]{43}=$/.test(master)||Buffer.from(master,'base64').length!==32)throw configurationFailure();
   const decipher=createDecipheriv('aes-256-gcm',Buffer.from(master,'base64'),Buffer.from(envelope.iv,'base64'));
   decipher.setAAD(Buffer.from(`integration-credentials:${hmlProject}:${credentialName}:${document.version}`));decipher.setAuthTag(Buffer.from(envelope.tag,'base64'));
   const value=JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext,'base64')),decipher.final()]).toString('utf8'));
   if(!value||typeof value!=='object'||Array.isArray(value))throw configurationFailure();apiKey=value.value;
  }catch{throw configurationFailure();}
 }else{try{apiKey=deps.secretValue();}catch{throw configurationFailure();}}
 if(typeof apiKey!=='string'||!apiKey.trim()||apiKey.length>4096||['\r','\n','\0'].some(value=>apiKey.includes(value)))throw configurationFailure();
 return {apiKey:apiKey.trim(),model};
}
