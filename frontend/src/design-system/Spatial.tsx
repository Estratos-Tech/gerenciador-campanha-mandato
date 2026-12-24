'use client';
import {forwardRef, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ReactNode, type HTMLAttributes} from 'react';

const icons = {
  sun:'e0eae8677dc51f1e.svg', moon:'083d8b9683fd6371.svg', check:'4612e85873e9b527.svg', error:'9f987bb1d5143331.svg',
  search:'616f83de83992833.svg', chevron:'ce39ab13010ad15e.svg', upload:'0034997f06ec87bf.svg',
  download:'ff733fd5fef8f44d.svg', payment:'371cca7398f0db2c.svg', refresh:'7bd2a0fc0066cd65.svg', shield:'cfccbeb25554746a.svg',
  loading:'3a4e36fd3266da12.svg', filters:'798f3aa5fe1f3534.svg', bell:'23f29f6ad625dbd2.svg', external:'52f7dd6c29726888.svg',
  closePrimary:'5dfaaa72b0fa2880.svg', closeSecondary:'499efb49e9bc1c8e.svg', closeTertiary:'c31359f7f78386ef.svg',
  checkboxChecked:'ee291b8c289664ea.svg', radioChecked:'2202e0e5eafd5a3f.svg', menuChevron:'780367344e58c64c.svg', menuCheck:'da9409e34893b682.svg', chamber:'5935f7169212fccd.svg', history:'23057398ff6d6065.svg', ai:'9f945951c58120bc.svg', send:'363a01f4d36f50e3.svg',
} as const;
export type SpatialIconName = keyof typeof icons;
export type SpatialTone = 'primary'|'secondary'|'tertiary'|'error'|'neutral';
export type SpatialButtonVariant = 'primary'|'secondary'|'outline'|'ghost'|'destructive';
export type SpatialButtonSize = 'sm'|'md'|'lg'|'icon';
export type SpatialButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {variant?:SpatialButtonVariant;size?:SpatialButtonSize;loading?:boolean;loadingText?:string;icon?:ReactNode};
export function SpatialIcon({name, className=''}: {name:SpatialIconName; className?:string}) {
  return <img className={`mp-icon ${className}`} src={'/assets/figma/design-system/'+icons[name]} alt="" aria-hidden="true" />;
}
/**
 * Ação local: mutação, abertura de painel, seleção ou envio de formulário.
 * Não use para mudar a URL; navegação deve permanecer em SpatialLinkButton.
 */
export const SpatialButton = forwardRef<HTMLButtonElement, SpatialButtonProps>(function SpatialButton({variant='primary',size='md',loading=false,loadingText,icon,children,className='',disabled,type='button',style,...props}, ref) {
  const primaryTextStyle = variant === 'primary' ? { color: '#F3F6FF', ...style } : style;
  return <button {...props} ref={ref} style={primaryTextStyle} type={type} className={`mp-button ${className}`} data-variant={variant} data-size={size} data-loading={loading} disabled={disabled||loading} aria-busy={loading||undefined}>{loading?<SpatialIcon name="loading" className="mp-spinner"/>:icon}{loading&&loadingText?loadingText:children}</button>;
});
export function SpatialInput({icon,prefix,suffix,valid=false,mono=false,className='',...props}: Omit<InputHTMLAttributes<HTMLInputElement>,'prefix'> & {icon?:ReactNode;prefix?:ReactNode;suffix?:ReactNode;valid?:boolean;mono?:boolean}) {
  return <span className="mp-field-wrap" data-leading={Boolean(icon||prefix)} data-trailing={Boolean(suffix||valid||props['aria-invalid'])}><span className="mp-field-icon">{icon||prefix}</span><input {...props} data-valid={valid||undefined} data-mono={mono||undefined} className={`mp-field ${className}`}/>{(suffix||valid||props['aria-invalid'])&&<span className="mp-field-suffix">{props['aria-invalid']===true||props['aria-invalid']==='true'?<SpatialIcon name="error"/>:valid?<SpatialIcon name="check"/>:suffix}</span>}</span>;
}
export function SpatialSelect({children,className='',...props}: SelectHTMLAttributes<HTMLSelectElement>) {
  return <span className="mp-field-wrap"><select {...props} className={`mp-field mp-select ${className}`}>{children}</select><span className="mp-select-arrow"><SpatialIcon name="chevron"/></span></span>;
}
export function SpatialTextarea({className='',showCount=false,onChange,...props}: TextareaHTMLAttributes<HTMLTextAreaElement> & {showCount?:boolean}) {
  const [length,setLength]=useState(String(props.value??props.defaultValue??'').length);
  const field=<textarea {...props} onChange={event=>{setLength(event.target.value.length);onChange?.(event);}} className={`mp-field mp-textarea ${className}`}/>;
  return showCount ? <div>{field}<p className="mp-field-counter" aria-live="polite">{props.value===undefined?length:String(props.value).length}{props.maxLength?' / '+props.maxLength:''}</p></div> : field;
}
export function SpatialField({label,help,error,children,className=''}: {label:string;help?:ReactNode;error?:string;children:(ids:{id:string;describedBy:string|undefined;invalid:boolean})=>ReactNode;className?:string}) {
  const id=useId();const description=help||error?id+'-help':undefined;
  return <div className={`mp-form-field ${className}`}><label htmlFor={id}>{label}</label>{children({id,describedBy:description,invalid:Boolean(error)})}{description&&<p id={description} role={error?'alert':undefined} className={error?'mp-field-error':'mp-field-help'}>{error||help}</p>}</div>;
}
/** Alterna uma preferência global da interface; aria-pressed expõe o modo ativo sem depender da cor. */
export function SpatialThemeSwitch({dark,onChange,compact=false}: {dark:boolean;onChange:(dark:boolean)=>void;compact?:boolean}) {
  return <div role="group" aria-label="Tema da interface" className="mp-theme-switch" data-compact={compact}><button type="button" aria-label="Ativar modo claro" aria-pressed={!dark} onClick={()=>onChange(false)}><SpatialIcon name="sun"/><span>Glacial Slate</span></button><button type="button" aria-label="Alternar modo escuro" aria-pressed={dark} onClick={()=>onChange(true)}><SpatialIcon name="moon"/><span>Deep Space Navy</span></button></div>;
}
/** Seleção exclusiva de opções relacionadas, como exercício, densidade ou modo de visualização. */
export function SpatialSegmented<T extends string>({label,value,onChange,options,disabled=false}: {label:string;value:T;onChange:(value:T)=>void;options:readonly {value:T;label:ReactNode}[];disabled?:boolean}) {
  return <div role="group" aria-label={label} className="mp-segmented">{options.map(option=>{const pressed=value===option.value;return <button type="button" key={option.value} disabled={disabled} aria-pressed={pressed} onClick={()=>onChange(option.value)}>{option.label}</button>;})}</div>;
}
export function SpatialBadge({tone='neutral',children,className=''}: {tone?:SpatialTone;children:ReactNode;className?:string}) {return <span className={`mp-badge ${className}`} data-tone={tone}>{children}</span>;}
export function SpatialChip({tone='primary',children,onRemove,removeLabel,className='',disabled=false}: {tone?:SpatialTone;children:ReactNode;onRemove?:()=>void;removeLabel?:string;className?:string;disabled?:boolean}) {
  return <SpatialBadge tone={tone} className={`mp-chip ${className}`}>{children}{onRemove&&<button type="button" disabled={disabled} onClick={onRemove} aria-label={removeLabel||'Remover filtro'}><SpatialIcon name={tone==='secondary'?'closeSecondary':tone==='tertiary'?'closeTertiary':'closePrimary'}/></button>}</SpatialBadge>;
}
export function SpatialCheckbox({label,...props}: Omit<InputHTMLAttributes<HTMLInputElement>,'type'> & {label:ReactNode}) {return <label className="mp-check-label"><span className="mp-checkbox-control"><input {...props} type="checkbox"/><span className="mp-checkbox-mark"><SpatialIcon name="checkboxChecked"/></span></span>{label}</label>;}
export function SpatialSwitch({label,...props}: Omit<InputHTMLAttributes<HTMLInputElement>,'type'> & {label:ReactNode}) {return <label className="mp-check-label"><span className="mp-switch"><input {...props} type="checkbox" role="switch"/><span className="mp-switch-track"/></span>{label}</label>;}
export function SpatialRadioCard({label,description,...props}: Omit<InputHTMLAttributes<HTMLInputElement>,'type'> & {label:string;description?:string}) {return <label className="mp-radio-card"><input {...props} type="radio"/><span className="mp-radio-mark"><SpatialIcon name="radioChecked"/></span><strong>{label}</strong>{description&&<small>{description}</small>}</label>;}
export function SpatialSlider({label,value,onChange,min=0,max=100,step=1}: {label:string;value:number;onChange:(value:number)=>void;min?:number;max?:number;step?:number}) {
  const id=useId();return <div className="mp-form-field"><label htmlFor={id}>{label} <output htmlFor={id}>{value}</output></label><input id={id} className="mp-range" type="range" min={min} max={max} step={step} value={value} onChange={event=>onChange(Number(event.target.value))}/></div>;
}
export function SpatialFileUpload({label,help,accept,maxBytes,onSelect,disabled=false}: {label:string;help?:string;accept?:string;maxBytes?:number;onSelect:(file:File)=>void;disabled?:boolean}) {
  const [error,setError]=useState('');const [name,setName]=useState('');const id=useId();
  return <div><label className="mp-upload" htmlFor={id}><span className="mp-upload-icon"><SpatialIcon name="upload"/></span><strong>{label}</strong><p>{name||help}</p><input id={id} className="sr-only" type="file" accept={accept} disabled={disabled} aria-describedby={error?id+'-error':undefined} onChange={event=>{const file=event.target.files?.[0];if(!file)return;if(maxBytes&&file.size>maxBytes){setError('Arquivo acima do tamanho permitido.');event.target.value='';return;}setError('');setName(file.name);onSelect(file);}}/></label>{error&&<p id={id+'-error'} className="mp-field-error" role="alert">{error}</p>}</div>;
}
export function SpatialPhotoUploadButton({label='Anexar foto',help,accept='image/jpeg,image/png,image/webp',maxBytes,onSelect,disabled=false,size='sm'}: {label?:string;help?:string;accept?:string;maxBytes?:number;onSelect:(file:File)=>void;disabled?:boolean;size?:SpatialButtonSize}) {
  const [error,setError]=useState('');const [name,setName]=useState('');const id=useId();const inputRef=useRef<HTMLInputElement>(null);
  return <div className="grid min-w-0 gap-1.5">
    <SpatialButton variant="outline" size={size} type="button" className="mp-photo-upload-button" icon={<SpatialIcon name="upload"/>} disabled={disabled} onClick={()=>inputRef.current?.click()}>{label}</SpatialButton>
    <input ref={inputRef} id={id} className="sr-only" type="file" accept={accept} disabled={disabled} aria-describedby={error?id+'-error':undefined} onChange={event=>{const file=event.target.files?.[0];if(!file)return;if(maxBytes&&file.size>maxBytes){setError('Arquivo acima do tamanho permitido.');event.target.value='';return;}setError('');setName(file.name);onSelect(file);}}/>
    {(name||help)&&<p className="mp-field-help truncate">{name||help}</p>}
    {error&&<p id={id+'-error'} className="mp-field-error" role="alert">{error}</p>}
  </div>;
}
export function SpatialPanel({children,className='',padding,elevation='card',...props}: HTMLAttributes<HTMLElement> & {padding?:'none'|'md'|'lg';elevation?:'card'|'overlay'}) {return <section {...props} className={`mp-panel ${className}`} data-padding={padding} data-elevation={elevation}>{children}</section>;}
export function SpatialMetricCard({label,value,detail,tone='neutral',badge,icon,className=''}: {label:string;value:ReactNode;detail?:ReactNode;tone?:SpatialTone;badge?:ReactNode;icon?:ReactNode;className?:string}) {
  return <article className={`mp-panel mp-metric cursor-card ${className}`} data-tone={tone} onPointerMove={event=>{const rect=event.currentTarget.getBoundingClientRect();event.currentTarget.style.setProperty('--mouse-x',`${event.clientX-rect.left}px`);event.currentTarget.style.setProperty('--mouse-y',`${event.clientY-rect.top}px`);}}><header><span>{label}</span>{badge||icon}</header><div className="mp-metric-value">{value}</div>{detail&&<footer>{detail}</footer>}</article>;
}
export function SpatialDisclosure({title,children,defaultOpen=false}: {title:ReactNode;children:ReactNode;defaultOpen?:boolean}) {return <details className="mp-panel mp-disclosure" open={defaultOpen||undefined}><summary>{title}</summary><div>{children}</div></details>;}
export function SpatialTelemetry({sources,label='Fontes oficiais'}:{sources:{name:string;status:'ok'|'partial'|'error'|'not_consulted';detail?:string}[];label?:string}) {return <section className="mp-panel mp-telemetry" aria-label={label}>{sources.map(source=><span key={source.name} data-status={source.status}><i aria-hidden="true"/>{source.name}<small>{source.detail||({ok:'Consultada',partial:'Parcial',error:'Indisponível',not_consulted:'Não consultada'}[source.status])}</small></span>)}</section>;}
export function SpatialSkeleton({className='',...props}:HTMLAttributes<HTMLDivElement>) {return <div {...props} aria-hidden="true" className={`mp-skeleton skeleton-shimmer ${className}`}/>;}
export function SpatialText({variant='body',children,className=''}:{variant?:'display'|'headline'|'heading'|'title'|'body'|'label'|'mono';children:ReactNode;className?:string}) {
  const classes={display:'font-display text-display-lg',headline:'font-headline text-headline-lg',heading:'font-headline text-headline-md',title:'font-title text-title-md',body:'font-body text-body-md',label:'font-label text-label-sm',mono:'font-mono text-mono-sm'};
  return <span className={`${classes[variant]} ${className}`}>{children}</span>;
}

export function SpatialKanbanCard({reference,title,status,amount,note,priority,actions,...props}:HTMLAttributes<HTMLElement>&{reference:string;title:string;status:ReactNode;amount?:ReactNode;note?:ReactNode;priority?:string;actions?:ReactNode}) {
 return <article {...props} className={`mp-panel mp-kanban ${props.className||''}`}><header><code>{reference}</code>{priority&&<SpatialBadge tone="error">{priority}</SpatialBadge>}</header><h3>{title}</h3><div className="mp-kanban-status"><span>{status}</span>{amount&&<strong>{amount}</strong>}</div>{note&&<div className="mp-kanban-note">{note}</div>}{actions}</article>;
}
export function SpatialPredictionCard({label,title,children,badge,actions}:{label:string;title:string;children:ReactNode;badge?:ReactNode;actions?:ReactNode}) {
 return <SpatialPanel padding="lg" className="mp-prediction"><header><SpatialText variant="label">{label}</SpatialText>{badge}</header><h3>{title}</h3><div>{children}</div>{actions&&<footer>{actions}</footer>}</SpatialPanel>;
}
export function SpatialHistoryPanel({title,items}:{title:string;items:{id:string;label:string;time:string}[]}) {
 return <SpatialPanel padding="lg" elevation="overlay" className="mp-history"><h3><SpatialIcon name="history"/>{title}</h3><ul>{items.map(item=><li key={item.id}><span>{item.label}</span><time>{item.time}</time></li>)}</ul></SpatialPanel>;
}
export function SpatialAssistantPanel({title,children,onSend,busy=false}:{title:string;children:ReactNode;onSend:(message:string)=>void;busy?:boolean}) {
 const [message,setMessage]=useState('');return <SpatialPanel padding="lg" elevation="overlay" className="mp-assistant"><h3><span className="mp-assistant-mark"><SpatialIcon name="ai"/></span>{title}</h3><div>{children}</div><form onSubmit={event=>{event.preventDefault();if(message.trim()&&!busy){onSend(message.trim());setMessage('');}}}><SpatialInput aria-label="Mensagem para o assistente" placeholder="Perguntar ao assistente…" value={message} onChange={event=>setMessage(event.target.value)} disabled={busy}/><SpatialButton size="icon" aria-label="Enviar mensagem" type="submit" disabled={!message.trim()} loading={busy} icon={<SpatialIcon name="send"/>}/></form></SpatialPanel>;
}
