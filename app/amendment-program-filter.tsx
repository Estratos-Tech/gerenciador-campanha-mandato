import {useId} from 'react';
import type {AmendmentProgramIdentity} from '@/functions/src/amendment-program';

export function AmendmentProgramFilter({value,options,disabled,onChange}:{value:string;options:readonly AmendmentProgramIdentity[];disabled:boolean;onChange:(key:string)=>void}){
  const id=useId(),descriptionId=`${id}-description`;
  return <div className="max-w-xl space-y-1 text-sm">
    <label htmlFor={id} className="font-medium">Programa</label>
    <select id={id} aria-describedby={descriptionId} className="block w-full rounded border bg-background p-2" disabled={disabled} value={value} onChange={event=>onChange(event.target.value)}>
      <option value="all">Todos os programas</option>
      <option value="unidentified">Sem programa identificado</option>
      {options.map(program=><option key={program.key} value={program.key}>{[program.name||'Nome não informado',program.code].filter(Boolean).join(' · ')}</option>)}
      {value!=='all'&&value!=='unidentified'&&!options.some(program=>program.key===value)&&<option value={value}>Programa selecionado · indisponível neste recorte</option>}
    </select>
    <p id={descriptionId} className="text-xs text-muted-foreground">Considera todas as emendas individuais do exercício, inclusive outras páginas. O total acompanha programa e pagamentos; coletivas e alertas de programas mantêm seus próprios recortes.</p>
  </div>;
}
