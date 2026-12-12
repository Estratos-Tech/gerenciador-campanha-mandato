import {createServer} from 'vite';import {fileURLToPath} from 'node:url';
import {assistantEmulatorConfig} from '../../lib/assistant-emulator-config.mjs';
import {assertEmulatorTargets} from '../test-assistant-emulator.mjs';
import {createProtectedGeminiCredentials} from './protected-gemini-credentials.mjs';
import {createProtectedOpenAiCredentials} from './protected-openai-credentials.mjs';
import {createEmulatorWorkspace} from './assistant-emulator-runtime.mjs';
import {createAssistantEmulatorApi} from './assistant-emulator-api.mjs';
assertEmulatorTargets(process.env);
if(process.argv.slice(2).some(arg=>!['--fixture','--openai'].includes(arg))||process.argv.includes('--fixture')&&process.argv.includes('--openai'))throw Error('Opção de teste inválida.');
const fixture=process.argv.includes('--fixture'),provider=process.argv.includes('--openai')?'openai':'gemini',port=5175,origin=`http://127.0.0.1:${port}`;
const credentials=fixture?{get:async()=>({apiKey:'synthetic-only',model:'synthetic-model'})}:provider==='openai'?createProtectedOpenAiCredentials():createProtectedGeminiCredentials();
let model;if(provider==='openai')model=(await credentials.status()).model||'gpt-5.4-mini';else model=(await credentials.get()).model;
const runtime=await createEmulatorWorkspace(model,provider);
process.env.VITE_ASSISTANT_EMULATOR='true';process.env.VITE_DEPLOY_ENVIRONMENT='homologacao';process.env.VITE_FIREBASE_CONFIG=JSON.stringify(assistantEmulatorConfig);process.env.VITE_LOCAL_CHAT='true';process.env.VITE_LOCAL_RESEARCH='false';
const nativeFetch=globalThis.fetch;
const fetcher=async(input,init)=>{
 const endpoint=provider==='openai'?'https://api.openai.com/v1/responses':'https://generativelanguage.googleapis.com/v1beta/interactions';
 if(String(input)!==endpoint||init.method!=='POST'||JSON.parse(init.body).store!==false)throw Error('Destino do modelo bloqueado.');
 if(!fixture)return nativeFetch(input,{...init,redirect:'error'});
 const body=JSON.parse(init.body);
 if(body.generation_config.tool_choice!=='none')return Response.json({status:'requires_action',steps:[{type:'function_call',id:'local-read',name:/gabinete/i.test(body.input[0].content[0].text)?'get_my_workspace':'consult_records',arguments:/gabinete/i.test(body.input[0].content[0].text)?{}:{module:'agenda'}}]});
 const value=JSON.parse(body.input.filter(s=>s.type==='function_result').at(-1).result[0].text).data;
 return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'Resposta fictícia: '+(value.name||value.records?.map(r=>r.title).join(', ')||'Nenhum registro neste teste.')}]}]});
};
const api=createAssistantEmulatorApi({...runtime,origin,credentials,fixture,provider,modelFactory:options=>runtime.modelFactory({...options,fetcher})});
const server=await createServer({configFile:fileURLToPath(new URL('../../vite.firebase.config.ts',import.meta.url)),cacheDir:fileURLToPath(new URL('../../node_modules/.cache/assistant-emulator-vite',import.meta.url)),logLevel:'warn',clearScreen:false,plugins:[{name:'assistant-emulator-only',configureServer(vite){vite.middlewares.use((req,res,next)=>{
 if(req.url?.startsWith('/demo-campanha-bb/')){res.statusCode=503;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({error:{status:'UNAVAILABLE',message:'Somente o Assistente está disponível neste teste local.'}}));}
 return api(req,res,next);
});}}],server:{host:'127.0.0.1',port,strictPort:true,watch:{ignored:['**/.local/**','**/*-debug.log','**/functions/lib/**']},headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':`connect-src 'self' http://127.0.0.1:8180 http://127.0.0.1:9099 ws://127.0.0.1:${port};`}}});
let closing=false;async function close(){if(closing)return;closing=true;try{await server.close();await runtime.dispose();process.exit(0);}catch{process.exit(1);}}
process.once('SIGINT',()=>void close());process.once('SIGTERM',()=>void close());
try{await server.listen();console.log(`Assistente com dados fictícios locais: ${origin}/assistente — ${provider==='openai'?'OpenAI':'Gemini'} ${fixture?'simulado':'real'}.`);}catch(error){await runtime.dispose();throw error;}
