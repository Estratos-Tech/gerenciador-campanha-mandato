import {useEffect, useRef, useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {AmendmentAssistanceRequest, initialAssistanceState} from './amendment-assistance-state';
import type {AssistanceKind, AssistanceRequest, AssistanceResult, AssistanceState} from './amendment-assistance-state';

const invoke = async (request: AssistanceRequest) => (await httpsCallable<AssistanceRequest, AssistanceResult>(functions, 'createPerson', {timeout: 540000})(request)).data;
const titles = {whatToDo: 'O que fazer', queryLimits: 'Limites da consulta'};
type Scope = {tenantId: string; year: number; amendment: string; scopeVersion: string};

export function AssistanceContent({kind, state, now, onRead, onGenerate}: {
  kind: AssistanceKind; state: AssistanceState; now: number; onRead: () => void; onGenerate: () => void;
}) {
  const title = titles[kind], waiting = state.retryAt > now;
  return <section aria-label={`${title} — assistência IA`} className="space-y-2 text-sm" onClick={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()}>
    <p className="whitespace-pre-wrap break-words"><strong>{title}: </strong>{state.assistance?.text || 'Assistência IA ainda não disponível para este retrato.'}</p>
    {state.status === 'loading' && <p role="status">Carregando assistência IA…</p>}
    {state.status === 'error' && <p role="alert" className="text-destructive">{state.error}</p>}
    {state.status === 'obsolete' && <p role="status">O retrato foi atualizado. A resposta anterior foi descartada; consulte novamente antes de gerar.</p>}
    {state.status === 'generating' && <p role="status">Geração em andamento. {waiting ? `Consulte novamente em ${Math.ceil((state.retryAt-now)/1000)} s.` : 'Já é possível consultar o resultado.'}</p>}
    {state.assistance && <details><summary className="cursor-pointer">Sobre esta resposta de IA</summary>
      <p>{state.assistance.disclaimer}</p>
      <p>Gerada em {state.assistance.generatedAt} · Retrato atualizado em {state.assistance.sourceUpdatedAt}</p>
      <ul>{state.assistance.evidenceIds.map(id=>{const evidence=state.assistance!.evidence.find(item=>item.evidenceId===id);return <li key={id} className="break-all">{id}{evidence ? ` · ${evidence.source} · ${evidence.id}` : ' · Referência sem identificação publicada'}</li>;})}</ul>
    </details>}
    {state.status !== 'ready' && state.status !== 'loading' && <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded border px-3 py-2 disabled:opacity-50" disabled={waiting} onClick={onRead}>{state.status === 'error' ? 'Tentar consultar novamente' : 'Consultar resultado salvo'}</button>
      {state.status === 'missing' && <button type="button" className="rounded border px-3 py-2 font-semibold" onClick={onGenerate}>Gerar {title.toLocaleLowerCase('pt-BR')} com IA</button>}
    </div>}
  </section>;
}
function AssistanceItem({tenantId, year, amendment, kind}: Omit<Scope, 'scopeVersion'> & {kind: AssistanceKind}) {
  const [state, setState] = useState(initialAssistanceState);
  const [now, setNow] = useState(Date.now);
  const request = useRef<AmendmentAssistanceRequest | null>(null);
  useEffect(()=>{
    const current = new AmendmentAssistanceRequest({tenantId, year, amendment, kind}, invoke, setState);
    request.current = current;
    void current.run();
    return ()=>{current.dispose();request.current=null;};
  }, [tenantId, year, amendment, kind]);
  useEffect(()=>{
    setNow(Date.now());
    if (!state.retryAt) return;
    const timer = setInterval(()=>{const time=Date.now();setNow(time);if(time>=state.retryAt)clearInterval(timer);}, 1000);
    return ()=>clearInterval(timer);
  }, [state.retryAt]);
  return <AssistanceContent kind={kind} state={state} now={now} onRead={()=>void request.current?.run()} onGenerate={()=>void request.current?.run(true)}/>;
}
export function AmendmentAssistance(props: Scope) {
  // A new key removes the old result immediately, before effect cleanup or late replies.
  const key=JSON.stringify([props.tenantId, props.year, props.amendment, props.scopeVersion]);
  return <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
    <p className="text-xs text-muted-foreground">IA sobre o retrato salvo no servidor. Geração somente ao clicar; sujeita à revisão humana. Não confirma crédito em conta nem substitui fontes oficiais.</p>
    {(['whatToDo', 'queryLimits'] as const).map(kind=><AssistanceItem key={`${key}:${kind}`} tenantId={props.tenantId} year={props.year} amendment={props.amendment} kind={kind}/>)}
  </div>;
}
