import {chatFailure,type ChatModel,type ChatPlan} from './chat-engine';
import {chatToolDefinitions,chatReadInstructions} from './chat-gemini';
type Config={apiKey:string;model:string};
type Usage={requests:number;inputTokens?:number;outputTokens?:number;totalTokens?:number};
const stageInstructions={
 auto:'Etapa atual: planejamento de todas as leituras necessárias, de uma vez, até três. Selecione diretamente a ferramenta dos dados pedidos. get_my_workspace é somente para perguntas sobre a identidade ou o cadastro do próprio gabinete; não é pré-requisito para outras leituras. Para agenda interna, selecione consult_records com module agenda; não consulte apenas o gabinete. Não invente filtros ou período que o usuário não pediu. O executor já conhece o usuário e o gabinete autorizados. A próxima etapa será apenas o resumo: não haverá oportunidade de pedir outra leitura depois.',
 none:'Etapa atual: resumo. Use somente os resultados das ferramentas fornecidos nesta pergunta. Responda em português, em texto simples, sem marcações Markdown ou JSON, salvo formato explicitamente solicitado. Preserve contagens, dados, evidências e avisos de cobertura. Não peça outra ferramenta nem afirme ter consultado uma fonte que não foi lida.',
};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
type Parameters={properties:Record<string,Record<string,unknown>>;required?:string[]};
function strictTool(tool:Record<string,unknown>){
 const parameters=tool.parameters as Parameters;
 const properties=Object.fromEntries(Object.entries(parameters.properties).map(([key,schema])=>[key,parameters.required?.includes(key)?schema:{...schema,type:[schema.type,'null'],...(Array.isArray(schema.enum)?{enum:[...schema.enum,null]}:{})}]));
 return {...tool,strict:true,parameters:{...parameters,properties,required:Object.keys(properties)}};
}
async function json(response:Response,max:number){
 const reader=response.body?.getReader();if(!reader)throw Error('Empty response');const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('Response limit');chunks.push(value);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
 catch(error){await reader.cancel().catch(()=>undefined);throw error;}finally{reader.releaseLock();}
}
export function createOpenAiChatModel({getConfig,fetcher=fetch,timeoutMs=55000,onUsage}:{getConfig:()=>Promise<Config>;fetcher?:typeof fetch;timeoutMs?:number;onUsage?:(usage:Usage)=>void}):ChatModel{
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>55000)throw chatFailure('failed-precondition','Prazo OpenAI inválido.');
 const plans=new WeakMap<ChatPlan,{config:Config;tools:Array<Record<string,unknown>>}>();
 const post=async(c:Config,input:unknown[],tools:Array<Record<string,unknown>>,choice:'auto'|'none',signal:AbortSignal)=>{
  if(!c?.apiKey||/[\r\n\0]/.test(c.apiKey)||c.apiKey.length>4096||c.model!=='gpt-5.4-mini')throw chatFailure('failed-precondition','Confira a configuração local da OpenAI.');
  const requestSignal=AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]);
  const failure=()=>chatFailure(signal.aborted?'cancelled':'unavailable',signal.aborted?'Consulta cancelada.':requestSignal.aborted?'A OpenAI não respondeu no prazo da consulta. Tente novamente.':'OpenAI indisponível nesta consulta.');
  if(requestSignal.aborted)throw failure();let response:Response;
  try{response=await fetcher('https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${c.apiKey}`},redirect:'error',signal:requestSignal,body:JSON.stringify({model:c.model,instructions:chatReadInstructions+' '+stageInstructions[choice],input,tools,tool_choice:choice,parallel_tool_calls:true,store:false,max_output_tokens:2048,reasoning:{effort:'none'},include:['reasoning.encrypted_content']})});}catch{throw failure();}
  if(!response.ok){
   let code='';try{const value=await json(response,16384);code=typeof value.error?.code==='string'?value.error.code:'';}catch{if(requestSignal.aborted)throw failure();}
   if([401,403].includes(response.status))throw chatFailure('failed-precondition','Credencial OpenAI não autorizada.');
   if(response.status===402||response.status===429&&['insufficient_quota','billing_hard_limit_reached'].includes(code))throw chatFailure('resource-exhausted','Saldo ou cota da OpenAI indisponível. Confira o faturamento.');
   if(response.status===429)throw chatFailure('resource-exhausted','Limite de requisições da OpenAI atingido. Tente novamente mais tarde.');
   if(response.status===404)throw chatFailure('failed-precondition','Modelo OpenAI não disponível para esta chave.');
   if(response.status===400)throw chatFailure('failed-precondition','Confira a configuração local da OpenAI.');
   throw failure();
  }
  let value;try{value=await json(response,1_000_000);}catch{throw failure();}
  if(value.status!=='completed'||!Array.isArray(value.output)||value.output.length>50)throw chatFailure('unavailable','A OpenAI não concluiu uma resposta válida.');
  const count=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0?Number(v):undefined;
  onUsage?.({requests:1,inputTokens:count(value.usage?.input_tokens),outputTokens:count(value.usage?.output_tokens),totalTokens:count(value.usage?.total_tokens)});
  return value.output as Array<Record<string,unknown>>;
 };
 const initial=(message:string)=>({role:'user',content:message});
 return {
  async plan(message,actor,signal){
   const config={...await getConfig()},definitions=chatToolDefinitions(actor),tools=definitions.map(strictTool);const steps=await post(config,[initial(message)],tools,'auto',signal);
   let calls;try{calls=steps.filter(s=>s.type==='function_call').map(s=>{const raw=JSON.parse(String(s.arguments));if(!object(raw)||typeof s.call_id!=='string'||typeof s.name!=='string')throw Error();const parameters=definitions.find(t=>t.name===s.name)?.parameters as Parameters|undefined;
    const args=Object.fromEntries(Object.entries(raw).filter(([key,value])=>!(value===null&&parameters&&Object.hasOwn(parameters.properties,key)&&!parameters.required?.includes(key))));
    return {id:s.call_id,name:s.name,arguments:args};});}catch{throw chatFailure('unavailable','A OpenAI selecionou uma consulta inválida.');}
   const plan={calls,steps};plans.set(plan,{config,tools});return plan;
  },
  async answer(message,plan,results,signal){
   const saved=plans.get(plan);if(!saved)throw chatFailure('failed-precondition','A consulta da OpenAI expirou.');
   try{
    if(results.length!==plan.calls.length||results.some((r,i)=>r.tool!==plan.calls[i].name))throw chatFailure('failed-precondition','Resultados divergentes da consulta.');
    const input=[initial(message),...plan.steps,...results.map((r,i)=>({type:'function_call_output',call_id:plan.calls[i].id,output:JSON.stringify(r.result)}))];
    const output=await post(saved.config,input,saved.tools,'none',signal);if(output.some(s=>s.type==='function_call'))throw chatFailure('unavailable','A OpenAI tentou executar nova consulta no resumo.');
    return output.filter(s=>s.type==='message').flatMap(s=>Array.isArray(s.content)?s.content:[]).filter(p=>p?.type==='output_text'&&typeof p.text==='string').map(p=>p.text).join('\n');
   }finally{plans.delete(plan);}
  },
 };
}
