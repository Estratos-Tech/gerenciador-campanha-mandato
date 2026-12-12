'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {createReadChatRunner} from '@/lib/read-chat-runner.mjs';
export type ChatReadResponse={version:1;answer:string;tool:string;result:any;toolResults:{tool:string;result:{status:string;data:unknown;asOf:string|null;evidence:{source:string;url?:string;checkedAt?:string}[];warnings:string[]}}[];simulation?:boolean;provider?:'gemini'|'openai';metrics?:{requests:number;inputTokens?:number;outputTokens?:number;totalTokens?:number;durationMs:number}};
type Request=(message:string,signal:AbortSignal)=>Promise<ChatReadResponse>;
const labels:Record<string,string>={get_my_workspace:'Gabinete',get_budget_summary:'Resumo de emendas',search_amendments:'Emendas',consult_records:'Registros do gabinete',get_proposition:'Tramitação oficial',search_official_sources:'Pesquisa em fontes oficiais'};
const statuses:Record<string,string>={ok:'Leitura disponível',empty:'Nenhum registro no recorte',partial:'Cobertura parcial',stale:'Posição desatualizada',unavailable:'Dados indisponíveis'};
const safeUrl=(value:string|undefined)=>{try{const u=new URL(value||'');return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const field='w-full rounded-xl border bg-background px-4 py-3 text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-primary';
const button='min-h-11 rounded-full border px-5 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50';
export function ChatReadEvidence({response}:{response:ChatReadResponse}){
 return <div className="space-y-4">{response.simulation&&<p role="status" className="rounded-xl border border-amber-500 p-3">Simulação local: dados fictícios e IA simulada. Nenhuma informação deste teste representa um gabinete real.</p>}
  {response.toolResults.map((read,i)=><section key={i} className="rounded-xl border p-4" aria-label={labels[read.tool]||'Dados consultados'}>
   <p className="font-semibold">{labels[read.tool]||'Dados consultados'} — {statuses[read.result.status]||'Confira os limites'}</p>
   <p className="mt-1 text-sm text-muted-foreground">Posição informada: {read.result.asOf?new Date(read.result.asOf).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'não disponível'}</p>
   {read.result.warnings.map((warning,n)=><p key={n} className="mt-2 break-words text-sm">Aviso: {warning}</p>)}
   {read.result.evidence.length>0&&<ul aria-label="Fontes da leitura" className="mt-3 space-y-1 text-sm">{read.result.evidence.map((e,n)=><li key={n} className="break-words">{safeUrl(e.url)?<a className="underline" href={safeUrl(e.url)!} target="_blank" rel="noopener noreferrer">{e.source}</a>:e.source}</li>)}</ul>}
   <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold">Ver dados usados na resposta</summary><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(read.result.data,null,2)}</pre></details>
  </section>)}
 </div>;
}
export function ReadChatView({request,simulation=false}:{request:Request;simulation?:boolean}){
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [turns,setTurns]=useState<Array<{question:string;response:ChatReadResponse}>>([]);const currentQuestion=useRef('');
 const runner=useMemo(()=>createReadChatRunner({request,onResult:(response:ChatReadResponse)=>setTurns(previous=>[...previous.slice(-9),{question:currentQuestion.current,response}]),onError:setError,onBusy:setBusy}),[request]);
 useEffect(()=>()=>runner.clear(),[runner]);
 const clear=()=>{runner.clear();setTurns([]);setMessage('');setError('');};
 const submit=(event:React.FormEvent)=>{event.preventDefault();if(!message.trim()||busy)return;currentQuestion.current=message.trim();setError('');void runner.send(message.trim());setMessage('');};
 return <section className="mx-auto max-w-4xl space-y-6" aria-labelledby="read-chat-title">
  <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 id="read-chat-title" className="text-3xl font-bold tracking-tight">Converse com os dados do gabinete</h1><p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">Consulte informações que seu login pode acessar. Cada pergunta faz uma nova leitura, sem criar cadastros, compromissos ou pagamentos.</p></div><button type="button" className={button} onClick={clear}>Limpar conversa</button></header>
  {simulation&&<p role="status" className="rounded-xl border border-amber-500 p-4 font-semibold">Ambiente de demonstração local — dados fictícios e IA simulada, sem envio pelo WhatsApp.</p>}
  <div role="log" aria-label="Perguntas e respostas desta sessão" aria-live="polite" className="space-y-6">
   {!turns.length&&<div className="rounded-2xl border bg-card p-6"><p className="font-semibold">O que você quer conferir?</p><p className="mt-2 text-sm text-muted-foreground">Você pode perguntar sobre agenda, emendas ou uma proposição oficial. Informe o período ou o ID quando necessário. As ferramentas disponíveis dependem das permissões do seu login.</p></div>}
   {turns.map((turn,i)=><article key={i} className="space-y-4 rounded-2xl border bg-card p-5"><h2 className="break-words font-semibold">{turn.question}</h2><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{turn.response.answer}</p><p className="text-xs text-muted-foreground">Resumo gerado por IA. Confira os dados, as fontes e os avisos de cobertura.</p><ChatReadEvidence response={turn.response}/></article>)}
  </div>
  {busy&&<p role="status" className="text-sm">Consultando os dados autorizados. Fontes oficiais podem levar mais tempo.</p>}
  {error&&<p role="alert" className="rounded-xl border border-destructive p-4 text-sm">{error}</p>}
  <form onSubmit={submit} className="rounded-2xl border bg-card p-5"><label htmlFor="read-chat-message" className="mb-2 block font-semibold">Sua pergunta</label><textarea id="read-chat-message" className={field} rows={3} maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Ex.: quais são os compromissos de amanhã?" aria-describedby="read-chat-help"/><div className="mt-3 flex flex-wrap items-center gap-3"><button className={button+' bg-primary text-primary-foreground'} disabled={busy||!message.trim()}>Consultar dados</button>{busy&&<button type="button" className={button} onClick={()=>{runner.clear();setError('Consulta interrompida nesta tela. Nenhuma resposta atrasada será exibida.');}}>Cancelar consulta</button>}<span className="text-xs text-muted-foreground">{message.length}/2.000</span></div><p id="read-chat-help" className="mt-3 text-xs text-muted-foreground">Cada pergunta é independente. A conversa fica somente na memória desta página, até limpar, sair ou atualizar. Consultas parciais não comprovam ausência de registros.</p></form>
 </section>;
}
