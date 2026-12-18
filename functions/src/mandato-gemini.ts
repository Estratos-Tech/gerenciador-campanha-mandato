import {HttpsError} from 'firebase-functions/v2/https';
import {warn} from 'firebase-functions/logger';

export type GeminiStep={type?:string;id?:string;name?:string;arguments?:unknown;content?:{type?:string;text?:string}[]};
export async function requestMandatoGemini(key:string,input:unknown[],instructions:string,tools:unknown[],choice:'any'|'none'){
  let response:Response;
  try{
    response=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{
      method:'POST',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},
      body:JSON.stringify({model:process.env.MANDATO_AI_CHAT_MODEL||'gemini-4-hydrogen',store:false,
        system_instruction:instructions,input,tools,
        generation_config:{tool_choice:choice,max_output_tokens:2400}}),
      signal:AbortSignal.timeout(45000),redirect:'error',
    });
  }catch{throw new HttpsError('unavailable','Não foi possível conectar ao Gemini.');}
  if(!response.ok){
    if(response.status===400){
      try{
        const body=await response.json() as unknown;
        const error=Array.isArray(body)?body[0]?.error:(body as {error?:unknown})?.error;
        const details=(error as {details?:{reason?:string}[]})?.details;
        if(Array.isArray(details)&&details.some(detail=>detail.reason==='API_KEY_INVALID'))
          throw new HttpsError('failed-precondition','A chave Gemini cadastrada em homologação é inválida. Substitua-a por uma chave válida da Gemini API.');
      }catch(error){if(error instanceof HttpsError)throw error;}
    }
    if(response.status===429)throw new HttpsError('resource-exhausted','O Gemini atingiu o limite de uso ou a cota do projeto.');
    if(response.status===401||response.status===403)throw new HttpsError('failed-precondition','A chave Gemini foi recusada. Confira chave, projeto e restrições da API.');
    if(response.status===404)throw new HttpsError('failed-precondition','O modelo Gemini configurado não está disponível neste projeto.');
    throw new HttpsError('unavailable','A solicitação ao Gemini não foi atendida.',{provider:'gemini',httpStatus:response.status});
  }
  let payload:{steps?:GeminiStep[];status?:string;error?:unknown};
  try{payload=await response.json() as typeof payload;}
  catch{
    warn('mandato_ai_chat_gemini_invalid_json',{phase:choice});
    throw new HttpsError('unavailable','O Gemini não devolveu uma resposta legível.');
  }
  const hasCalls=Array.isArray(payload.steps)&&payload.steps.some(step=>step.type==='function_call');
  const statusValid=choice==='none'?payload.status==='completed':
    payload.status==='requires_action'||(payload.status==='completed'&&hasCalls);
  if(!Array.isArray(payload.steps)||payload.error||!statusValid){
    warn('mandato_ai_chat_gemini_unexpected_state',{phase:choice,status:typeof payload.status==='string'?payload.status.slice(0,40):null,
      stepCount:Array.isArray(payload.steps)?payload.steps.length:null,hasError:!!payload.error});
    throw new HttpsError('unavailable','O Gemini não concluiu uma resposta válida.');
  }
  return payload.steps;
}

export function geminiAnswer(steps:GeminiStep[]):string{
  if(steps.some(step=>step.type==='function_call'))throw new HttpsError('unavailable','O Gemini solicitou outra ferramenta além do limite desta consulta.');
  return steps.filter(step=>step.type==='model_output').flatMap(step=>step.content||[])
    .filter(part=>part.type==='text').map(part=>part.text||'').join('\n').trim();
}
