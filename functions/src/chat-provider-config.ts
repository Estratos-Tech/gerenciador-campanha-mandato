import {chatFailure} from './chat-engine';
import {geminiChatSecretNames} from './chat-gemini-config';
import {runtimeProjectId} from './runtime-environment';
import environments from './firebase-environments.json';
const invalid=()=>chatFailure('failed-precondition','Configuração protegida da OpenAI ausente, inválida ou incompatível com o ambiente.');
export function siteChatProvider(env:NodeJS.ProcessEnv=process.env):'gemini'|'openai'{
 const provider=env.MANDATO_AI_CHAT_PROVIDER??'gemini';
 if(provider!=='gemini'&&provider!=='openai')throw chatFailure('failed-precondition','Provedor do Assistente inválido. Configure gemini ou openai.');
 return provider;
}
/** Logical requirements; the Callable deduplicates secrets already used by other modules. */
export function siteChatSecretNames(env:NodeJS.ProcessEnv=process.env){
 if(env.MANDATO_AI_CHAT_ENABLED!=='true')return [];
 return siteChatProvider(env)==='openai'?['OPENAI_API_KEY']:geminiChatSecretNames(env);
}
export async function readOpenAiSiteConfig(deps:{env:NodeJS.ProcessEnv;connectedProject:()=>string;secretValue:()=>string}){
 try{
  if(deps.env.MANDATO_AI_CHAT_ENABLED!=='true'||siteChatProvider(deps.env)!=='openai')throw invalid();
  const project=runtimeProjectId(deps.env),demo=project==='demo-campanha-bb'&&deps.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8180';
  if(!project||(!demo&&!Object.values(environments).some(e=>e.projectId===project))||(!demo&&!!deps.env.FIRESTORE_EMULATOR_HOST)||deps.connectedProject()!==project)throw invalid();
  const model=deps.env.MANDATO_OPENAI_CHAT_MODEL??'gpt-5.4-mini',apiKey=deps.secretValue();
  if(model!=='gpt-5.4-mini'||typeof apiKey!=='string'||!apiKey.trim()||apiKey.length>4096||/[\r\n\0]/.test(apiKey))throw invalid();
  return {apiKey:apiKey.trim(),model};
 }catch{throw invalid();}
}
