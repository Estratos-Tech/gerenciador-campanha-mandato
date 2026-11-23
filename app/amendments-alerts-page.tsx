import {useCallback,useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions} from '@/lib/firebase';
import {Button} from '@/components/ui/button';
import {TransferProgramsView,type TransferProgram,type ProgramNotification} from './transfer-programs-view';
import {formatAmendmentMoneyText} from '@/lib/format-amendment-money';

type AlertsState={programsUf:string;programMonitor:{status:string;count:number;message:string;checkedAt?:string;successAt?:string}|null;notifications:{id:string;title:string;read:boolean;createdAt:string;row:{amendment:string;source:string;detail:string}}[]};
type ProgramsState={programsUf:string;programs:TransferProgram[];programNotifications:ProgramNotification[]};

export function AmendmentsAlertsPage({tenantId,kind}:{tenantId:string;kind:'programs'|'amendments'}) {
  const [state,setState]=useState<AlertsState|null>(null);
  const [programs,setPrograms]=useState<ProgramsState|null>(null);
  const [error,setError]=useState('');
  const [reading,setReading]=useState(false);
  const [loading,setLoading]=useState(true);
  const request=useCallback(async<T,>(action:string,extra:Record<string,unknown>={})=>(await httpsCallable<unknown,T>(functions,'createPerson',{timeout:540000})({tenantId,action:'amendments',amendmentsAction:action,clientRequestId:crypto.randomUUID(),...extra})).data,[tenantId]);
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{
      try {
        const next=await request<AlertsState>('state');
        const catalog=kind==='programs'?await request<ProgramsState>('programAlerts'):null;
        if(active){setState(next);setPrograms(catalog);setError('');}
      }catch(reason){if(active)setError(reason instanceof Error?reason.message:'Não foi possível carregar os alertas.');}
      finally{if(active)setLoading(false);}
    };
    void refresh();
    const timer=setInterval(()=>{if(!document.hidden)void refresh();},60000);
    return()=>{active=false;clearInterval(timer);};
  },[request,kind]);
  async function read(id:string) {
    setReading(true);setError('');
    try {
      const next=await request<AlertsState>(kind==='programs'?'readProgram':'read',{id});
      setState(next);
      window.dispatchEvent(new CustomEvent('amendments-notifications',{detail:{tenantId,state:next}}));
      setPrograms(current=>current?{...current,programNotifications:current.programNotifications.map(n=>n.id===id?{...n,read:true}:n)}:current);
    }catch(reason){setError(reason instanceof Error?reason.message:'Não foi possível marcar como lido.');}
    finally{setReading(false);}
  }
  return <section className="space-y-5"><header><p className="eyebrow">Monitoramento de emendas</p><h1 className="text-3xl font-black">{kind==='programs'?'Alertas de programas':'Alertas de emendas'}</h1><p className="mt-2 text-sm text-muted-foreground">Abrir esta página preserva os alertas não lidos. As notificações são limitadas ao retrato retornado pelo monitor.</p></header>
    {error&&<p role="alert" className="rounded-xl border border-destructive p-4">{error}</p>}
    {loading&&<p role="status">Carregando alertas…</p>}
    {kind==='programs'&&<TransferProgramsView tenantId={tenantId} uf={programs?.programsUf||state?.programsUf||''} monitor={state?.programMonitor||null} programs={programs?.programs||[]} notifications={programs?.programNotifications||[]} loading={loading} markingRead={reading} onRead={id=>void read(id)} onPeriodChange={async(start,end)=>{setLoading(true);try{setPrograms(await request<ProgramsState>('programAlerts',{periodStart:start,periodEnd:end}));}catch(reason){setError(reason instanceof Error?reason.message:'Consulta indisponível.');}finally{setLoading(false);}}}/>}
    {kind==='amendments'&&state&&<div className="space-y-3">{!state.notifications.length&&<p>Nenhuma novidade no retrato disponível.</p>}{state.notifications.map(n=><article key={n.id} className="rounded-2xl border bg-card p-5"><h2 className="font-bold">{n.title}{n.read?' · lido':''}</h2><p className="text-sm text-muted-foreground">{n.row.amendment} · {n.row.source} · {new Date(n.createdAt).toLocaleString('pt-BR')}</p><p className="my-3 text-sm">{formatAmendmentMoneyText(n.row.detail)}</p>{!n.read&&<Button disabled={reading} variant="outline" onClick={()=>void read(n.id)}>Marcar como lido</Button>}</article>)}</div>}
  </section>;
}
