import {useId,useRef,useState,type CSSProperties} from 'react';

export type AmendmentNumberContext={
  amendment:string;
  programs:readonly string[];
  areas:readonly string[];
  actions:readonly string[];
};

export function AmendmentNumberLink({context,onClick,prefix}:{context:AmendmentNumberContext;onClick:()=>void;prefix?:string}){
  const id=useId();
  const button=useRef<HTMLButtonElement>(null);
  const [position,setPosition]=useState<{top:number;left:number}|null>(null);
  const show=()=>{
    const rect=button.current?.getBoundingClientRect();
    if(!rect)return;
    const width=Math.min(320,window.innerWidth-20);
    setPosition({
      top:window.innerHeight-rect.bottom<155?Math.max(8,rect.top-155):rect.bottom+8,
      left:Math.max(10,Math.min(rect.left,window.innerWidth-width-10)),
    });
  };
  return <>
    <button ref={button} type="button" className="amendment-number-link" onClick={onClick} onMouseEnter={show} onMouseLeave={()=>setPosition(null)} onFocus={show} onBlur={()=>setPosition(null)} aria-label={`Ver emenda ${context.amendment}`} aria-describedby={position?id:undefined}>
      {prefix}{context.amendment}<span aria-hidden="true">↗</span>
    </button>
    {position&&<div className="matrix-context-tooltip amendment-number-tooltip" role="tooltip" id={id} style={position as CSSProperties}>
      <strong>Emenda {context.amendment}</strong>
      <span><b>Programa:</b> {context.programs.join(' / ')||'Nome não publicado'}</span>
      <span><b>Área/órgão:</b> {context.areas.join(' / ')||'Não publicado'}</span>
      <span><b>Ação:</b> {context.actions.join(' / ')||'Nome não publicado'}</span>
    </div>}
  </>;
}
