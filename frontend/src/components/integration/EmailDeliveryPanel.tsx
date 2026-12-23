"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import {useCallback,useEffect,useRef,useState} from 'react';
import {EmailDeliveryTest} from './EmailDeliveryTest';
import {callCallable} from '@/lib/backend/callables';
export const EMAIL_TYPES:Record<string,string>={invitation:'Convite de implantação',account_verification:'Confirmação de conta',official_alert:'Alerta oficial',news_alert:'Notícia',delivery_test:'Teste de entrega'};
export const EMAIL_STATES:Record<string,string>={queued:'Na fila',sending:'Em processamento',accepted:'Aceito pelo servidor',failed:'Falha',blocked_configuration:'Configuração pendente',cancelled:'Cancelado',delivery_unknown:'Resultado incerto'};
type Row={id:string;recipient:string;type:string;tenantId:string|null;createdAt:string;updatedAt:string;status:string;errorCode:string|null};
type Filters={type:string;tenantId:string;status:string;from:string;to:string};
const civil=(date:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
const initialFilters=():Filters=>({type:'',tenantId:'',status:'',from:civil(new Date(Date.now()-29*86400000)),to:civil(new Date())});
export function EmailDeliveryPanel({cabinets}:{cabinets:Array<{id:string;name:string}>}){
 const [filters,setFilters]=useState(initialFilters),[rows,setRows]=useState<Row[]>([]),[cursor,setCursor]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const generation=useRef(0),applied=useRef<Filters>(filters);
 const [directory,setDirectory]=useState<Array<{id:string;name:string}>>([]),[cabinetCursor,setCabinetCursor]=useState<string|null>(null),[cabinetError,setCabinetError]=useState(''),[cabinetBusy,setCabinetBusy]=useState(false);
 const cabinetGeneration=useRef(0);
 const loadCabinets=useCallback(async(next?:string)=>{
   const g=++cabinetGeneration.current;setCabinetBusy(true);setCabinetError('');
   try{
     const res=await callCallable<Record<string,unknown>,{items:Array<{id:string;displayName:string}>;nextCursor:string|null}>('mandatoPlatform',{version:1,action:'listTenants',pageSize:50,...(next?{cursor:next}:{})});
     if(g!==cabinetGeneration.current)return;
     if(!Array.isArray(res.items))throw Error('Resposta incompatível');
     setDirectory(old=>next?[...old,...res.items.map(r=>({id:r.id,name:r.displayName}))]:res.items.map(r=>({id:r.id,name:r.displayName})));setCabinetCursor(res.nextCursor??null);
   }catch{if(g===cabinetGeneration.current)setCabinetError('Não foi possível carregar a lista completa de gabinetes.');}
   finally{if(g===cabinetGeneration.current)setCabinetBusy(false);}
 },[]);
 useEffect(()=>{void loadCabinets();return()=>{cabinetGeneration.current++;};},[loadCabinets]);
 const allCabinets=Array.from(new Map([...cabinets,...directory].map(c=>[c.id,c])).values());

 const load=useCallback(async(f:Filters,next?:string)=>{
   const g=++generation.current;setError('');
   const from=Date.parse(f.from+'T00:00:00-03:00'),to=Date.parse(f.to+'T00:00:00-03:00')+86400000;
   if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to){setError('Informe um período válido.');setBusy(false);return;}
   if(!next){setRows([]);setCursor(null);applied.current={...f};}setBusy(true);
   try{
     const res=await callCallable<Record<string,unknown>,{version:number;items:Row[];nextCursor:string|null}>('mandatoPlatformBilling',{
       version:1,action:'listEmailDeliveries',from:new Date(from).toISOString(),to:new Date(to).toISOString(),
       ...(f.type?{type:f.type}:{}),...(f.status?{status:f.status}:{}),...(f.tenantId?{tenantId:f.tenantId==='__none__'?null:f.tenantId}:{}),...(next?{cursor:next}:{})});
     if(g!==generation.current)return;
     if(res.version!==1||!Array.isArray(res.items))throw Error('Resposta inválida');
     setRows(old=>next?[...old,...res.items]:res.items);setCursor(res.nextCursor);
   }catch{if(g===generation.current)setError('Não foi possível consultar o histórico de e-mails. Tente novamente.');}
   finally{if(g===generation.current)setBusy(false);}
 },[]);
 useEffect(()=>{void load(initialFilters());return()=>{generation.current++;};},[load]);
 const names=new Map(allCabinets.map(c=>[c.id,c.name]));
 function field(k:keyof Filters,value:string){setFilters(f=>({...f,[k]:value}));}
 return <section aria-labelledby="emails-heading" className="p-4 rounded atomic-border flex flex-col gap-4 min-w-0">
  <h2 id="emails-heading" className="font-headline text-title-lg">Histórico de e-mails</h2>
  <p>Somente novos envios pela Hostinger. Aceite pelo servidor não comprova entrega ou leitura.</p>
  <EmailDeliveryTest cabinets={allCabinets} onResult={()=>void load(applied.current)}/>
  <form onSubmit={e=>{e.preventDefault();void load(filters);}} className="flex flex-wrap gap-3">
   <label className="min-w-0 max-w-full">Tipo de e-mail<select aria-label="Tipo de e-mail" value={filters.type} onChange={e=>field('type',e.target.value)} className="block max-w-full p-2 rounded bg-light-surface dark:bg-dark-surface atomic-border"><option value="">Todos os tipos</option>{Object.entries(EMAIL_TYPES).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   <label className="min-w-0 max-w-full">Gabinete<select aria-label="Gabinete dos e-mails" value={filters.tenantId} onChange={e=>field('tenantId',e.target.value)} className="block max-w-full p-2 rounded bg-light-surface dark:bg-dark-surface atomic-border"><option value="">Todos os gabinetes</option><option value="__none__">Sem gabinete</option>{allCabinets.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label className="min-w-0 max-w-full">Status<select aria-label="Status do e-mail" value={filters.status} onChange={e=>field('status',e.target.value)} className="block max-w-full p-2 rounded bg-light-surface dark:bg-dark-surface atomic-border"><option value="">Todos os status</option>{Object.entries(EMAIL_STATES).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   <label className="min-w-0 max-w-full">De<input aria-label="Data inicial dos e-mails" type="date" required value={filters.from} onChange={e=>field('from',e.target.value)} className="block max-w-full p-2 rounded bg-light-surface dark:bg-dark-surface atomic-border"/></label>
   <label className="min-w-0 max-w-full">Até<input aria-label="Data final dos e-mails" type="date" required value={filters.to} onChange={e=>field('to',e.target.value)} className="block max-w-full p-2 rounded bg-light-surface dark:bg-dark-surface atomic-border"/></label>
   <SpatialButton variant="primary" disabled={busy} type="submit" className="self-end p-2 rounded prime-gradient text-light-on-primary disabled:opacity-50">Atualizar e-mails</SpatialButton>
  </form>
  {cabinetError&&<p role="alert">{cabinetError} <SpatialButton variant="outline" type="button" disabled={cabinetBusy} onClick={()=>void loadCabinets()}>Tentar carregar gabinetes novamente</SpatialButton></p>}
  {cabinetCursor&&<SpatialButton variant="outline" type="button" disabled={cabinetBusy} onClick={()=>void loadCabinets(cabinetCursor)} className="self-start p-2 rounded atomic-border">Carregar mais gabinetes</SpatialButton>}
  {busy&&<LoadingIndicator>Consultando e-mails...</LoadingIndicator>}
  {error&&<p role="alert">{error}</p>}
  {!busy&&!error&&rows.length===0&&<p role="status">Nenhum e-mail encontrado neste período e filtros.</p>}
  {rows.length>0&&<div className="overflow-x-auto"><table className="w-full text-body-sm"><thead><tr>{['Destinatário','Tipo','Gabinete','Data','Status'].map(s=><th key={s} className="text-left p-2">{s}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id} className="border-t border-light-outline-variant"><td className="p-2 break-all">{r.recipient}</td><td className="p-2">{EMAIL_TYPES[r.type]??r.type}</td><td className="p-2">{r.tenantId ? names.get(r.tenantId)??r.tenantId : 'Sem gabinete'}</td><td className="p-2 whitespace-nowrap">{new Date(r.createdAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</td><td className="p-2">{EMAIL_STATES[r.status]??r.status}{r.errorCode&&<span className="block text-light-outline">{r.errorCode==='SMTP_AUTH_REJECTED'?'Remetente recusado':r.errorCode==='SMTP_RECIPIENT_REJECTED'?'Destinatário recusado':r.errorCode==='EMAIL_CONFIGURATION_UNAVAILABLE'?'Confira a configuração de envio':r.errorCode==='SMTP_RESULT_UNKNOWN'?'Confira o resultado antes de reenviar':'Envio não iniciado'}</span>}</td></tr>)}</tbody></table></div>}
  {cursor&&<SpatialButton variant="outline" disabled={busy} type="button" onClick={()=>void load(applied.current,cursor)} className="self-start p-2 rounded atomic-border">Carregar mais e-mails</SpatialButton>}
 </section>;
}
