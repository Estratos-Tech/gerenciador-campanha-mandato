import {join} from 'node:path';import {homedir} from 'node:os';
import {createProtectedGeminiCredentials} from './protected-gemini-credentials.mjs';
const invalid=()=>Error('Configuração protegida da OpenAI ausente ou inválida. Configure-a neste computador.');
export function createProtectedOpenAiCredentials({env=process.env,file=join(process.env.LOCALAPPDATA||join(homedir(),'AppData','Local'),'MandatoPrime','credentials','openai.protected'),...options}={}){
 const mapped={};for(const [from,to] of [['MANDATO_OPENAI_LOCAL_KEY','MANDATO_GEMINI_LOCAL_KEY'],['MANDATO_OPENAI_LOCAL_MODEL','MANDATO_GEMINI_LOCAL_MODEL']])if(Object.hasOwn(env,from))mapped[to]=env[from];
 const store=createProtectedGeminiCredentials({...options,file,env:mapped});
 const get=async()=>{try{const c=await store.get();if(c.model!=='gpt-5.4-mini')throw invalid();return c;}catch{throw invalid();}};
 const status=async()=>{try{const c=await get();return {configured:true,model:c.model,version:c.version};}catch{return {configured:false};}};
 return {get,status,clear:store.clear,async configure(value){try{if(value?.model!=='gpt-5.4-mini'){await store.clear();throw invalid();}await store.configure(value);return status();}catch{throw invalid();}}};
}
