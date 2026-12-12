import {httpsCallable} from 'firebase/functions';
import {auth,functions} from '@/lib/firebase';
import type {ChatReadResponse} from '@/app/read-chat-view';
import {validateReadChatResponse} from './read-chat-response.mjs';
export const localReadChat=import.meta.env.DEV&&(import.meta.env.VITE_LOCAL_CHAT==='true'||import.meta.env.VITE_LOCAL_RESEARCH==='true');
export async function readChatStatus(signal:AbortSignal):Promise<{mode:'gemini'|'openai'|'simulation';configured:boolean;verified:boolean;model?:string;environment?:'emulator'}>{
 const response=await fetch('/__preview/chat/status',{signal,cache:'no-store'}),value=await response.json() as Record<string,unknown>;
 if(!response.ok||!['gemini','openai','simulation'].includes(String(value?.mode))||typeof value.configured!=='boolean'||typeof value.verified!=='boolean')throw Error('Não foi possível verificar o modo do Assistente local.');
 return {mode:value.mode as 'gemini'|'openai'|'simulation',configured:value.configured,verified:value.verified,...(typeof value.model==='string'?{model:value.model}:{}),...(value.environment==='emulator'&&auth.app?.options?.projectId==='demo-campanha-bb'?{environment:'emulator' as const}:{})};
}
export async function requestReadChat(message:string,signal:AbortSignal,tenantId?:string):Promise<ChatReadResponse>{
 if(signal.aborted)throw Error('Consulta cancelada.');
 if(localReadChat){
  if(!auth.currentUser)throw Error('Entre no sistema.');
  const response=await fetch('/__preview/chat',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${await auth.currentUser.getIdToken()}`},body:JSON.stringify({message,tenantId}),signal,cache:'no-store'});
  const body=await response.json();if(!response.ok)throw Error(body&&typeof body==='object'&&'error' in body&&typeof body.error==='string'?body.error:'Não foi possível consultar o chat local.');return validateReadChatResponse(body) as ChatReadResponse;
 }
 const response=await httpsCallable<unknown,ChatReadResponse>(functions,'createPerson',{timeout:180000})({action:'readChat',message});
 if(signal.aborted)throw Error('Consulta cancelada.');return validateReadChatResponse(response.data) as ChatReadResponse;
}
