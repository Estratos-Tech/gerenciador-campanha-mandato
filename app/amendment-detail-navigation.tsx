import {ArrowLeft,ArrowRight} from 'lucide-react';

export type DetailTarget={kind:'amendment'|'document'|'beneficiary'|'record';key:string;source?:string;name?:string;documentCode?:string};
export type DetailNavigationItem={target:DetailTarget;label:string;description?:string};
export type DetailNavigationGroup={title:string;items:DetailNavigationItem[]};

const targetKey=(target:DetailTarget)=>`${target.kind}:${target.source||''}:${target.key}`;

export function AmendmentDetailNavigation({groups,active,onSelect}:{groups:DetailNavigationGroup[];active:DetailTarget;onSelect:(target:DetailTarget)=>void}){
  const targets=groups.flatMap(group=>group.items.map(item=>item.target));
  const current=targets.findIndex(target=>targetKey(target)===targetKey(active));
  const move=(delta:number)=>{const next=targets[current+delta];if(next)onSelect(next);};
  return <nav aria-label="Navegação sequencial do detalhe" className="flex justify-end gap-2">
    <button type="button" aria-label="Item anterior" disabled={current<=0} onClick={()=>move(-1)} className="inline-flex items-center justify-center gap-1 rounded-lg border px-3 py-2 text-xs disabled:opacity-40"><ArrowLeft className="size-4"/>Anterior</button>
    <button type="button" aria-label="Próximo item" disabled={current<0||current>=targets.length-1} onClick={()=>move(1)} className="inline-flex items-center justify-center gap-1 rounded-lg border px-3 py-2 text-xs disabled:opacity-40">Próximo<ArrowRight className="size-4"/></button>
  </nav>;
}
