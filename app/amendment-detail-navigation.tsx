import {useState} from 'react';
import type {KeyboardEvent} from 'react';
import {Input} from '@/components/ui/input';
import {ArrowLeft,ArrowRight} from 'lucide-react';
import {AmendmentDetailList} from './amendment-detail-pagination';

export type DetailTarget={kind:'amendment'|'document'|'beneficiary'|'record';key:string;source?:string;name?:string;documentCode?:string};
export type DetailNavigationItem={target:DetailTarget;label:string;description?:string};
export type DetailNavigationGroup={title:string;items:DetailNavigationItem[]};

const targetKey=(target:DetailTarget)=>`${target.kind}:${target.source||''}:${target.key}`;

export function AmendmentDetailNavigation({groups,active,onSelect}:{groups:DetailNavigationGroup[];active:DetailTarget;onSelect:(target:DetailTarget)=>void}){
  const [query,setQuery]=useState('');
  const [mobileOpen,setMobileOpen]=useState(false);
  const visible=groups.map(group=>({...group,items:group.items.filter(item=>`${item.label} ${item.description||''}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')))})).filter(group=>group.items.length);
  const targets=visible.flatMap(group=>group.items.map(item=>item.target));
  const current=targets.findIndex(target=>targetKey(target)===targetKey(active));
  const move=(delta:number)=>{const next=targets[current+delta];if(next)onSelect(next);};
  const onArrowKey=(event:KeyboardEvent<HTMLElement>)=>{if(event.target instanceof HTMLInputElement)return;if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();move(event.key==='ArrowLeft'?-1:1);}};
  const arrows=<div className="flex gap-2"><button type="button" aria-label="Item anterior" disabled={current<=0} onClick={()=>move(-1)} className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs disabled:opacity-40"><ArrowLeft className="size-4"/>Anterior</button><button type="button" aria-label="Próximo item" disabled={current<0||current>=targets.length-1} onClick={()=>move(1)} className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs disabled:opacity-40">Próximo<ArrowRight className="size-4"/></button></div>;
  const list=<div className="space-y-4">{visible.length?visible.map(group=><section key={group.title}><h3 className="px-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">{group.title}</h3><div className="mt-1 space-y-1"><AmendmentDetailList items={group.items} label={group.title.toLocaleLowerCase('pt-BR')} activeIndex={group.items.findIndex(item=>targetKey(item.target)===targetKey(active))} render={item=>{
    const selected=targetKey(item.target)===targetKey(active);
    return <button key={targetKey(item.target)} type="button" aria-current={selected?'page':undefined} onClick={()=>{onSelect(item.target);setMobileOpen(false);}} className={`block w-full rounded-lg px-3 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected?'bg-primary/10 font-semibold text-primary':'hover:bg-muted'}`}><span className="block break-all">{item.label}</span>{item.description&&<span className="block truncate text-xs font-normal text-muted-foreground">{item.description}</span>}</button>;
  }}/></div></section>):<p className="px-2 text-sm text-muted-foreground">Nenhum item encontrado.</p>}</div>;
  return <>
    <details className="rounded-xl border p-3 md:hidden" open={mobileOpen} onToggle={event=>setMobileOpen(event.currentTarget.open)} onKeyDown={onArrowKey}><summary className="cursor-pointer font-semibold">Navegar por emendas, documentos e beneficiários</summary><div className="mt-3 space-y-3"><Input aria-label="Filtrar itens do detalhe" placeholder="Buscar número ou beneficiário" value={query} onChange={event=>setQuery(event.target.value)}/>{arrows}{list}</div></details>
    <nav aria-label="Navegação do detalhe da emenda" onKeyDown={onArrowKey} className="hidden max-h-[calc(100vh-9rem)] space-y-3 overflow-y-auto rounded-xl border bg-muted/20 p-3 md:sticky md:top-0 md:block"><Input aria-label="Filtrar itens do detalhe" placeholder="Buscar número ou beneficiário" value={query} onChange={event=>setQuery(event.target.value)}/>{arrows}{list}</nav>
  </>;
}
