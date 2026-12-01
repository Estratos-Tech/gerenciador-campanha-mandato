import {useCallback,useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {Button} from '@/components/ui/button';
import {alertTestChanged} from './use-alert-test-notifications';

type Kind='amendments'|'programs'|'official'|'news';
type Channel={status:string;message?:string};
type Event={id:string;kind:Kind;title:string;detail?:string;amendmentCode?:string;createdAt:string;readAt:string|null;panelEnabled?:boolean;from:string;to:string;email:Channel;whatsapp:Channel};
type Scenario={id:string;kind:Kind;label:string;amendmentCode?:string;previousValue?:string;currentValue?:string};
type State={defaultFrom:string;defaultTo:string;scenarios:Scenario[];contacts:{id:string;name:string;lastDigits:string}[];events:Event[]};
const kinds:{id:Kind;label:string}[]=[
  {id:'amendments',label:'Emendas'},{id:'programs',label:'Programas'},
  {id:'official',label:'Comunicação oficial'},{id:'news',label:'Notícias'},
];
const statusLabel=(channel:Channel)=>({accepted:'Aceito pelo provedor',failed:'Falhou',unknown:'Resposta incerta',sending:'Enviando',skipped:'Não enviado'}[channel.status]||channel.status);

export function AlertTestPanel({tenantId,onUnreadChange}:{tenantId:string;onUnreadChange?:(count:number)=>void}){
  const [state,setState]=useState<State|null>(null);
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [contactId,setContactId]=useState('');
  const [channels,setChannels]=useState<Record<string,{panel:boolean;email:boolean;whatsapp:boolean}>>({});
  const choiceFor=(id:string)=>channels[id]||{panel:true,email:true,whatsapp:false};
  const selectedFor=(id:string)=>{const choice=choiceFor(id);return choice.panel||choice.email||choice.whatsapp;};
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [progress,setProgress]=useState('');
  const refresh=useCallback(async()=>{
    const result=await httpsCallable<Record<string,unknown>,State>(functions,'manageAlertDeliveryTest')({tenantId,action:'state'});
    setState(result.data);
    alertTestChanged();
    onUnreadChange?.(result.data.events.filter(event=>event.panelEnabled!==false&&!event.readAt).length);
    return result.data;
  },[tenantId,onUnreadChange]);
  useEffect(()=>{let active=true;
    void httpsCallable<Record<string,unknown>,State>(functions,'manageAlertDeliveryTest')({tenantId,action:'state'})
      .then(result=>{if(!active)return;setError('');setState(result.data);setFrom(result.data.defaultFrom);setTo(result.data.defaultTo);
        setContactId(result.data.contacts[0]?.id||'');onUnreadChange?.(result.data.events.filter(event=>event.panelEnabled!==false&&!event.readAt).length);})
      .catch(reason=>{if(active)setError(reason?.message||'Não foi possível abrir o painel de testes.');});
    return()=>{active=false;};
  },[tenantId,onUnreadChange]);
  async function send(selected:Scenario[]){
    if(selected.some(s=>channels[s.id]?.email!==false)&&(!from.trim()||!to.trim())){setError('Informe o remetente e o destinatário do e-mail.');return;}
    if(selected.some(s=>channels[s.id]?.whatsapp===true)&&!contactId){setError('Selecione um WhatsApp vinculado.');return;}
    setBusy(true);setError('');
    try{
      for(const [index,scenario] of selected.entries()){
        setProgress(`Enviando ${index+1} de ${selected.length}: ${scenario.label}`);
        await httpsCallable<Record<string,unknown>,unknown>(functions,'manageAlertDeliveryTest')({tenantId,action:'send',
          id:crypto.randomUUID(),kind:scenario.kind,scenarioId:scenario.id,from:from.trim(),to:to.trim(),contactId,
          panelEnabled:choiceFor(scenario.id).panel,emailEnabled:choiceFor(scenario.id).email,whatsappEnabled:choiceFor(scenario.id).whatsapp});
        await refresh();
      }
    }catch(reason:any){setError(reason?.message||'Não foi possível concluir o teste. Os alertas já criados permanecem abaixo.');void refresh().catch(()=>{});}
    finally{setBusy(false);setProgress('');}
  }
  async function markRead(id:string){
    try{await httpsCallable<Record<string,unknown>,unknown>(functions,'manageAlertDeliveryTest')({tenantId,action:'read',id});alertTestChanged();await refresh();}
    catch{setError('Não foi possível marcar o teste como lido.');}
  }
  return <div className="space-y-5">
    <div className="rounded-2xl border bg-card p-5 sm:p-6">
      <p className="text-sm text-muted-foreground">Escolha os destinos para cada situação. Os dados da emenda de teste são exemplos fixos, identificados como simulação. “Painel” cria uma notificação interna não lida. O teste não executa a coleta nem comprova uma movimentação real. Limite de 32 disparos por hora.</p>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <label className="space-y-2 text-sm font-bold">E-mail remetente · Hostinger
          <input type="email" readOnly value={from} placeholder="Configure MANDATE_ALERT_EMAIL_FROM" className="h-11 w-full rounded-xl border bg-muted px-3 text-base font-normal focus-visible:outline-2 focus-visible:outline-primary"/>
        </label>
        <label className="space-y-2 text-sm font-bold">E-mail destinatário
          <input type="email" required value={to} onChange={event=>setTo(event.target.value)} placeholder="voce@exemplo.com" className="h-11 w-full rounded-xl border bg-background px-3 text-base font-normal focus-visible:outline-2 focus-visible:outline-primary"/>
        </label>
        <label className="space-y-2 text-sm font-bold">WhatsApp vinculado
          <select value={contactId} onChange={event=>setContactId(event.target.value)} className="h-11 w-full rounded-xl border bg-background px-3 text-base font-normal focus-visible:outline-2 focus-visible:outline-primary">
            <option value="">Sem contato selecionado</option>
            {state?.contacts.map(contact=><option key={contact.id} value={contact.id}>{contact.name} · final {contact.lastDigits}</option>)}
          </select>
        </label>
      </div>
      {!state?.contacts.length&&<p className="mt-3 text-sm text-muted-foreground">Cadastre e autorize um WhatsApp vinculado ao seu login para testar esse canal.</p>}
      <div className="mt-5 space-y-2"><div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] gap-2 text-xs font-bold"><span>Situação</span><span>Painel</span><span>E-mail</span><span>WhatsApp</span><span>Disparar</span></div>
        {(state?.scenarios||[]).map(scenario=>{const choice=choiceFor(scenario.id);return <div key={scenario.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] items-center gap-2 rounded-lg border p-2 text-sm">
          <span>{scenario.label}{scenario.kind==='amendments'&&<small className="mt-1 block text-muted-foreground">Emenda {scenario.amendmentCode} · {scenario.previousValue||'Não informado'} → {scenario.currentValue||'Não informado'}</small>}</span>
          <label className="flex min-h-11 items-center justify-center px-2" aria-label={`Painel para ${scenario.label}`}><input type="checkbox" checked={choice.panel} disabled={busy} onChange={event=>setChannels(current=>({...current,[scenario.id]:{...choice,panel:event.target.checked}}))}/></label>
          <label className="flex min-h-11 items-center justify-center px-2" aria-label={`E-mail para ${scenario.label}`}><input type="checkbox" checked={choice.email} disabled={busy} onChange={event=>setChannels(current=>({...current,[scenario.id]:{...choice,email:event.target.checked}}))}/></label>
          <label className="flex min-h-11 items-center justify-center px-2" aria-label={`WhatsApp para ${scenario.label}`}><input type="checkbox" checked={choice.whatsapp} disabled={busy||!contactId} onChange={event=>setChannels(current=>({...current,[scenario.id]:{...choice,whatsapp:event.target.checked}}))}/></label>
          <Button type="button" variant="outline" disabled={busy||!selectedFor(scenario.id)} onClick={()=>void send([scenario])}>Testar</Button>
        </div>;})}
      </div>
      {state&&!Array.isArray(state.scenarios)&&<p role="status" className="mt-3 text-sm text-muted-foreground">Os cenários de teste ainda não estão disponíveis nesta versão das Functions locais. Reinicie o serviço de desenvolvimento para carregar a versão atual.</p>}
      <Button className="mt-4" disabled={busy||!state?.scenarios?.some(s=>selectedFor(s.id))} onClick={()=>void send(state?.scenarios?.filter(s=>selectedFor(s.id))||[])}>{busy?'Enviando…':'Testar situações marcadas'}</Button>
      {progress&&<p role="status" className="mt-3 text-sm font-semibold">{progress}</p>}
      {error&&<p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </div>
    <div className="space-y-3">
      <h3 className="text-xl font-black">Histórico dos testes</h3>
      {!state&&<p className="text-sm text-muted-foreground">Carregando testes…</p>}
      {state&&state.events.length===0&&<p className="text-sm text-muted-foreground">Nenhum alerta de teste enviado nesta conta.</p>}
      {state?.events.map(event=><article id={`tests-${event.id}`} key={event.id} className="rounded-2xl border border-l-4 border-l-primary bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-wide text-primary">{kinds.find(item=>item.id===event.kind)?.label} · teste</p>
            <h4 className="mt-1 text-lg font-black">{event.title}</h4>
            {event.detail&&<p className="mt-1 text-sm">{event.detail}</p>}
            <p className="mt-1 text-sm text-muted-foreground">{event.createdAt?new Date(event.createdAt).toLocaleString('pt-BR'):''} · {event.panelEnabled===false?'Sem notificação no painel':event.readAt?'Lido':'Não lido'}</p></div>
          {event.panelEnabled!==false&&!event.readAt&&<Button type="button" variant="outline" onClick={()=>void markRead(event.id)}>Marcar como lido</Button>}
        </div>
        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <p><strong>Painel:</strong> {event.panelEnabled===false?'Não enviado':'Notificação criada'}</p>
          <p><strong>E-mail:</strong> {statusLabel(event.email)}{event.email.message?` · ${event.email.message}`:''}</p>
          <p><strong>WhatsApp:</strong> {statusLabel(event.whatsapp)}{event.whatsapp.message?` · ${event.whatsapp.message}`:''}</p>
        </div>
      </article>)}
    </div>
  </div>;
}
