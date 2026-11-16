'use client';
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {formatAmendmentMoneyString} from '@/lib/format-amendment-money';

export type AmendmentConflict={id:string;amendment:string;field?:string;label:string;values:{source:string;value:string}[];resolvedValue:string;authoritativeSource:string;reason:string};

export function AmendmentConflictsPanel({conflicts}:{conflicts:AmendmentConflict[]}){
  const [open,setOpen]=useState(false);
  return <div className="space-y-3">
    <Button type="button" variant="outline" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>Conflitos entre fontes · {conflicts.length}</Button>
    {open&&<section className="rounded-xl border bg-muted/30 p-4 space-y-3" aria-label="Conflitos entre fontes oficiais">
      <div><h3 className="font-bold">Conferência das fontes</h3><p className="text-sm text-muted-foreground">Só é conflito quando duas fontes informam valores diferentes para o mesmo campo. Valores de etapas distintas — indicado, empenhado, liquidado e pago — não são comparados entre si.</p></div>
      {!conflicts.length&&<p className="text-sm">Nenhum conflito foi encontrado nos campos comparáveis desta consulta. Campo ausente em uma fonte é tratado como cobertura incompleta, não como conflito.</p>}
      {conflicts.map(conflict=><article key={conflict.id} className="rounded-xl border bg-background p-4 text-sm space-y-2">
        <p className="font-semibold">Emenda {conflict.amendment} · {conflict.label}</p>
        <ul className="list-disc pl-5">{conflict.values.map((value,index)=><li key={`${value.source}:${value.value}:${index}`}><strong>{value.source}</strong>: {conflict.field==='paid'||conflict.label==='Valor pago total'?formatAmendmentMoneyString(value.value):value.value}</li>)}</ul>
        <p><span className="text-muted-foreground">Valor adotado: </span><strong>{conflict.field==='paid'||conflict.label==='Valor pago total'?formatAmendmentMoneyString(conflict.resolvedValue):conflict.resolvedValue}</strong></p>
        <p><span className="text-muted-foreground">Fonte usada para resolver: </span>{conflict.authoritativeSource}</p>
        <p className="text-muted-foreground">{conflict.reason}</p>
      </article>)}
    </section>}
  </div>;
}
