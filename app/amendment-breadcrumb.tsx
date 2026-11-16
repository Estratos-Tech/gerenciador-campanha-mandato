import {formatCnpjInText} from '@/lib/format-cnpj';
import type {DetailTarget} from './amendment-detail-navigation';

const sameTarget=(left:DetailTarget,right:DetailTarget)=>left.kind===right.kind&&left.key===right.key&&(left.source||'')===(right.source||'');

export function nextAmendmentTrail(current:DetailTarget[],target:DetailTarget,linked=false):DetailTarget[]{
  if(target.kind==='amendment')return [target];
  const root=current[0];
  if(!root||root.kind!=='amendment')return [target];
  const previous=current.findIndex(item=>sameTarget(item,target));
  if(previous>=0)return current.slice(0,previous+1);
  return linked&&current.length>1?[...current,target]:[root,target];
}

function label(target:DetailTarget){
  if(target.kind==='amendment')return `Emenda ${target.key}`;
  if(target.kind==='document')return `Documento ${target.documentCode||target.key}`;
  if(target.kind==='beneficiary')return `Beneficiário ${formatCnpjInText(target.name||target.key)}`;
  return `Registro ${target.key}`;
}

export function AmendmentBreadcrumb({trail,onSelect}:{trail:DetailTarget[];onSelect:(target:DetailTarget)=>void}){
  if(!trail.length)return null;
  return <nav aria-label="Caminho de navegação da emenda" className="rounded-xl border bg-muted/30 px-3 py-2 text-sm">
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">{trail.map((item,index)=><li key={`${item.kind}:${item.source||''}:${item.key}:${index}`} className="flex min-w-0 items-center gap-2">{index>0&&<span aria-hidden="true" className="text-muted-foreground">/</span>}{index===trail.length-1?<span aria-current="page" className="break-all font-semibold">{label(item)}</span>:<button type="button" onClick={()=>onSelect(item)} className="break-all text-left text-primary underline underline-offset-2">{label(item)}</button>}</li>)}</ol>
  </nav>;
}
