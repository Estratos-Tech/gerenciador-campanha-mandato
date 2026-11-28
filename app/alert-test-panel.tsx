import {useCallback,useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {Button} from '@/components/ui/button';

type Kind='amendments'|'programs'|'official'|'news';
type Channel={status:string;message?:string};
type Event={id:string;kind:Kind;title:string;createdAt:string;readAt:string|null;from:string;to:string;email:Channel;whatsapp:Channel};
type State={defaultFrom:string;defaultTo:string;contacts:{id:string;name:string;lastDigits:string}[];events:Event[]};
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
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [progress,setProgress]=useState('');
  const refresh=useCallback(async()=>{
    const result=await httpsCallable<Record<string,unknown>,State>(functions,'manageAlertDeliveryTest')({tenantId,action:'state'});
    setState(result.data);
    onUnreadChange?.(result.data.events.filter(event=>!event.readAt).length);
    return result.data;
  },[tenantId,onUnreadChange]);
  useEffect(()=>{let active=true;
    void httpsCallable<Record<string,unknown>,State>(functions,'manageAlertDeliveryTest')({tenantId,action:'state'})
      .then(result=>{if(!active)return;setError('');setState(result.data);setFrom(result.data.defaultFrom);setTo(result.data.defaultTo);
        setContactId(result.data.contacts[0]?.id||'');onUnreadChange?.(result.data.events.filter(event=>!event.readAt).length);})
      .catch(reason=>{if(active)setError(reason?.message||'Não foi possível abrir o painel de testes.');});
    return()=>{active=false;};
  },[tenantId,onUnreadChange]);
  async function send(selected:Kind[]){
    if(!from.trim()||!to.trim()){setError('Informe o remetente e o destinatário do e-mail.');return;}
    setBusy(true);setError('');
    try{
      for(const [index,kind] of selected.entries()){
        setProgress(`Enviando ${index+1} de ${selected.length}: ${kinds.find(item=>item.id===kind)?.label}`);
        await httpsCallable<Record<string,unknown>,unknown>(functions,'manageAlertDeliveryTest')({tenantId,action:'send',
          id:crypto.randomUUID(),kind,from:from.trim(),to:to.trim(),contactId});
        await refresh();
      }
    }catch(reason:any){setError(reason?.message||'Não foi possível concluir o teste. Os alertas já criados permanecem abaixo.');void refresh().catch(()=>{});}
    finally{setBusy(false);setProgress('');}
  }
  async function markRead(id:string){
    try{await httpsCallable<Record<string,unknown>,unknown>(functions,'manageAlertDeliveryTest')({tenantId,action:'read',id});await refresh();}
    catch{setError('Não foi possível marcar o teste como lido.');}
  }
  return <div className="space-y-5">
    <div className="rounded-2xl border bg-card p-5 sm:p-6">
      <p className="eyebrow">Somente desenvolvimento local</p>
      <h2 className="mt-1 text-2xl font-black">Teste de entrega dos alertas</h2>
      <p className="mt-2 text-sm text-muted-foreground">Cada teste cria uma notificação identificada como teste e tenta enviar e-mail e WhatsApp reais. O provedor precisa aceitar o remetente e os templates configurados. Este disparo verifica os canais, sem executar a coleta das fontes ou o agendamento automático.</p>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <label className="space-y-2 text-sm font-bold">E-mail remetente
          <input type="email" required value={from} onChange={event=>setFrom(event.target.value)} placeholder="alertas@dominio-verificado.com" className="h-11 w-full rounded-xl border bg-background px-3 text-base font-normal focus-visible:outline-2 focus-visible:outline-primary"/>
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
      <div className="mt-5 flex flex-wrap gap-2">
        <Button disabled={busy||!state} onClick={()=>void send(kinds.map(item=>item.id))}>{busy?'Enviando…':'Testar todas as origens'}</Button>
        {kinds.map(kind=><Button key={kind.id} type="button" variant="outline" disabled={busy||!state} onClick={()=>void send([kind.id])}>{kind.label}</Button>)}
      </div>
      {progress&&<p role="status" className="mt-3 text-sm font-semibold">{progress}</p>}
      {error&&<p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </div>
    <div className="space-y-3">
      <h3 className="text-xl font-black">Notificações de teste</h3>
      {!state&&<p className="text-sm text-muted-foreground">Carregando testes…</p>}
      {state&&state.events.length===0&&<p className="text-sm text-muted-foreground">Nenhum alerta de teste enviado nesta conta.</p>}
      {state?.events.map(event=><article key={event.id} className="rounded-2xl border border-l-4 border-l-primary bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-wide text-primary">{kinds.find(item=>item.id===event.kind)?.label} · teste</p>
            <h4 className="mt-1 text-lg font-black">{event.title}</h4>
            <p className="mt-1 text-sm text-muted-foreground">{event.createdAt?new Date(event.createdAt).toLocaleString('pt-BR'):''} · {event.readAt?'Lido':'Não lido'}</p></div>
          {!event.readAt&&<Button type="button" variant="outline" onClick={()=>void markRead(event.id)}>Marcar como lido</Button>}
        </div>
        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <p><strong>E-mail:</strong> {statusLabel(event.email)}{event.email.message?` · ${event.email.message}`:''}</p>
          <p><strong>WhatsApp:</strong> {statusLabel(event.whatsapp)}{event.whatsapp.message?` · ${event.whatsapp.message}`:''}</p>
        </div>
      </article>)}
    </div>
  </div>;
}
