import {onAuthStateChanged, signInWithEmailAndPassword, signOut} from 'firebase/auth';
import {httpsCallable} from 'firebase/functions';
import {auth, functions, useFunctionsEmulator} from '../lib/firebase';
import {initializeBrowserSession} from './browser-session';

type ChatResult={status:string;asOf:string|null;warnings:string[];evidence:{source:string;checkedAt:string|null;successAt:string|null}[];data:unknown};
type ChatResponse={version:number;answer:string;tool:string;result:ChatResult;toolResults?:{tool:string;result:ChatResult}[]};
const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const loginPanel=get<HTMLElement>('login-panel');
const chatPanel=get<HTMLElement>('chat-panel');
const loginForm=get<HTMLFormElement>('login-form');
const questionForm=get<HTMLFormElement>('question-form');
const status=get<HTMLElement>('status');
const send=get<HTMLButtonElement>('send');
const conversation=get<HTMLElement>('conversation');
const ask=httpsCallable<{message:string},ChatResponse>(functions,'mandatoAiChat');
get<HTMLElement>('backend-target').textContent=useFunctionsEmulator?'Emulador local (porta 5011)':'Firebase de homologação';
get<HTMLElement>('backend-note').textContent='Esta consulta usa autenticação Firebase, sem App Check.';

function setStatus(message:string,error=false){status.textContent=message;status.dataset.error=String(error);}
function errorCode(error:unknown){
  return typeof error==='object'&&error&&'code' in error?String(error.code):'';
}
function loginFailure(error:unknown){
  const code=errorCode(error);
  if(['auth/invalid-credential','auth/wrong-password','auth/user-not-found','auth/invalid-email'].includes(code))return 'E-mail ou senha inválidos.';
  if(code==='auth/too-many-requests')return 'Muitas tentativas. Aguarde antes de entrar novamente.';
  if(code==='auth/network-request-failed')return 'Falha de rede ao acessar o Firebase Auth.';
  if(code==='auth/unauthorized-domain')return 'Este endereço local não está autorizado no Firebase Auth.';
  return `Não foi possível entrar${code?` (${code})`:''}.`;
}
function queryFailure(error:unknown){
  const code=errorCode(error);
  if(error instanceof Error&&error.message.includes('App Check não configurado'))return 'App Check não está configurado neste servidor.';
  if(code.includes('permission-denied'))return 'A conta não tem permissão para esta consulta.';
  if(code.includes('unauthenticated'))return 'Faça login novamente.';
  if(code.includes('failed-precondition'))return error instanceof Error?error.message:'Configuração do chat indisponível.';
  if(code.includes('invalid-argument'))return 'A pergunta ou a chamada da ferramenta foi recusada.';
  if(code.includes('not-found'))return 'A função mandatoAiChat não está disponível no backend selecionado.';
  if(code.includes('unavailable')||code.includes('resource-exhausted'))return error instanceof Error?error.message:'Serviço de IA indisponível.';
  return `Não foi possível concluir a consulta${code?` (${code})`:''}.`;
}
function addTurn(question:string,response:ChatResponse){
  const reads=response.toolResults?.length?response.toolResults:[{tool:response.tool,result:response.result}];
  const article=document.createElement('article');
  const q=document.createElement('div');q.className='question';q.textContent=question;
  const answer=document.createElement('p');answer.className='answer';answer.textContent=response.answer;
  const info=document.createElement('small');
  info.textContent=`Consultas: ${reads.map(read=>`${read.tool} (${read.result.status}${read.result.asOf?`, posição ${read.result.asOf}`:''})`).join(' · ')}`;
  article.appendChild(q);article.appendChild(answer);article.appendChild(info);
  for(const read of reads)for(const warning of read.result.warnings||[]){const item=document.createElement('small');item.textContent=`${read.tool}: ${warning}`;article.appendChild(item);}
  const details=document.createElement('details');
  const summary=document.createElement('summary');summary.textContent='Ver dados e fontes da resposta';
  const raw=document.createElement('pre');raw.textContent=JSON.stringify(reads,null,2);
  details.appendChild(summary);details.appendChild(raw);article.appendChild(details);
  conversation.insertBefore(article,conversation.firstChild);
}

void initializeBrowserSession(auth).then(()=>{
  onAuthStateChanged(auth,user=>{
    loginPanel.hidden=!!user;
    chatPanel.hidden=!user;
    get<HTMLElement>('account').textContent=user?.email||user?.uid||'';
    conversation.replaceChildren();
    setStatus(user?'Pronto para consultar.':'Entre com uma conta do gabinete.');
  });
}).catch(()=>setStatus('Não foi possível iniciar a sessão Firebase.',true));

loginForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const button=loginForm.querySelector('button')!;button.disabled=true;
  setStatus('Entrando…');
  try{
    await signInWithEmailAndPassword(auth,get<HTMLInputElement>('email').value,get<HTMLInputElement>('password').value);
    get<HTMLInputElement>('password').value='';
  }catch(error){setStatus(loginFailure(error),true);}finally{button.disabled=false;}
});
get<HTMLButtonElement>('sign-out').addEventListener('click',()=>{void signOut(auth).catch(error=>setStatus(loginFailure(error),true));});
questionForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const question=get<HTMLTextAreaElement>('question').value.trim();
  if(!question||send.disabled)return;
  send.disabled=true;setStatus('Consultando…');
  try{
    const response=(await ask({message:question})).data;
    if(response.version!==1||typeof response.answer!=='string'||!response.result)throw Error('Resposta inválida.');
    addTurn(question,response);
    get<HTMLTextAreaElement>('question').value='';
    setStatus('Resposta recebida.');
  }catch(error){setStatus(queryFailure(error),true);}finally{send.disabled=false;}
});
