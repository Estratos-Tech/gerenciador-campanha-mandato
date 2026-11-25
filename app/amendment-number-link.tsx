import {useId,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';

export type AmendmentNumberContext={
  amendment:string;
  programs:readonly string[];
  ministries:readonly string[];
  areas:readonly string[];
  actions:readonly string[];
};

function useAmendmentTooltip<T extends HTMLElement>(){
  const id=useId();
  const trigger=useRef<T>(null);
  const [position,setPosition]=useState<{top:number;left:number}|null>(null);
  const show=()=>{
    const rect=trigger.current?.getBoundingClientRect();
    if(!rect)return;
    const width=Math.min(320,window.innerWidth-20);
    const estimatedHeight=185;
    setPosition({
      top:window.innerHeight-rect.bottom<estimatedHeight?Math.max(8,rect.top-estimatedHeight):rect.bottom+8,
      left:Math.max(10,Math.min(rect.left,window.innerWidth-width-10)),
    });
  };
  return {id,trigger,position,show,hide:()=>setPosition(null)};
}

function AmendmentContextTooltip({context,id,position}:{context:AmendmentNumberContext;id:string;position:{top:number;left:number}}){
  return <div className="matrix-context-tooltip amendment-number-tooltip" role="tooltip" id={id} style={position as CSSProperties}>
    <strong>Emenda {context.amendment}</strong>
    <span><b>Programa:</b> {context.programs.join(' / ')||'Nome não publicado'}</span>
    <span><b>Ministério:</b> {context.ministries.join(' / ')||'Não publicado'}</span>
    <span><b>Área/órgão:</b> {context.areas.join(' / ')||'Não publicado'}</span>
    <span><b>Ação:</b> {context.actions.join(' / ')||'Nome não publicado'}</span>
  </div>;
}

export function AmendmentNumberLink({context,onClick,prefix}:{context:AmendmentNumberContext;onClick:()=>void;prefix?:string}){
  const {id,trigger,position,show,hide}=useAmendmentTooltip<HTMLButtonElement>();
  return <>
    <button ref={trigger} type="button" className="amendment-number-link" onClick={onClick} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} aria-label={`Ver emenda ${context.amendment}`} aria-describedby={position?id:undefined}>
      {prefix}{context.amendment}<span aria-hidden="true">↗</span>
    </button>
    {position&&<AmendmentContextTooltip context={context} id={id} position={position}/>}
  </>;
}

export function AmendmentLimitSummary({title,context}:{title:string;context?:AmendmentNumberContext}){
  const {id,trigger,position,show,hide}=useAmendmentTooltip<HTMLElement>();
  return <>
    <summary ref={trigger} onMouseEnter={context?show:undefined} onMouseLeave={hide} onFocus={context?show:undefined} onBlur={hide} aria-describedby={context&&position?id:undefined}>
      <strong>{title}</strong><span className="query-limit-chevron" aria-hidden="true">⌄</span>
    </summary>
    {context&&position&&trigger.current&&createPortal(
      <AmendmentContextTooltip context={context} id={id} position={position}/>,
      trigger.current.closest('.amendments-prototype')||document.body,
    )}
  </>;
}
