import {useCallback,useEffect,useRef,useState} from 'react';
import {useAmendmentNotifications} from './use-amendment-notifications';
import {requestAmendments} from './amendments-client';
import {Button} from '@/components/ui/button';
import {TransferProgramsView,type TransferProgram,type ProgramNotification} from './transfer-programs-view';
import {formatAmendmentMoneyText} from '@/lib/format-amendment-money';

type ProgramsState={programsUf:string;programs:TransferProgram[];programNotifications:ProgramNotification[]};
type Alert={id:string;title:string;read:boolean;createdAt:string;row?:{amendment:string;source:string;detail:string};program?:TransferProgram;note?:string};
type AlertPage={items:Alert[];hasMore:boolean;nextCursor:string|null};

export function AmendmentsAlertsPage({tenantId,kind,embedded=false}:{tenantId:string;kind:'programs'|'amendments';embedded?:boolean}) {
  const shared=useAmendmentNotifications(tenantId);
  const state=shared.data;
  const [programs,setPrograms]=useState<ProgramsState|null>(null);
  const [error,setError]=useState('');
  const reading=shared.reading;
  const [catalogLoading,setLoading]=useState(kind==='programs');
  const loading=shared.loading||catalogLoading;
  const catalogRequest=useRef(0);
  const pageRequest=useRef(0);
  const [cursors,setCursors]=useState<(string|undefined)[]>([undefined]);
  const cursor=cursors[cursors.length-1];
  const [pageResult,setPageResult]=useState<{cursor:string|undefined;page:AlertPage}|null>(null);
  const [pageLoading,setPageLoading]=useState(true);
  const page=pageResult&&pageResult.cursor===cursor?pageResult.page:null;
  const request=useCallback(async<T,>(action:string,extra:Record<string,unknown>={})=>(await requestAmendments<T>(tenantId,action,extra)).data,[tenantId]);
  useEffect(()=>{
    if(kind==='programs')void loadPrograms('','');
    return()=>{catalogRequest.current++;};
  },[request,kind]);
  useEffect(()=>{
    const version=++pageRequest.current;
    if(shared.reading)return;
    setPageLoading(true);
    void request<AlertPage>('notificationPage',{kind,...(cursor?{after:cursor}:{})}).then(result=>{
      if(version===pageRequest.current){setPageResult({cursor,page:result});setError('');}
    }).catch(reason=>{if(version===pageRequest.current)setError(reason instanceof Error?reason.message:'Não foi possível carregar esta página de alertas.');})
      .finally(()=>{if(version===pageRequest.current)setPageLoading(false);});
    return()=>{pageRequest.current++;};
  },[request,kind,cursor,shared.data,shared.reading]);
  async function loadPrograms(start:string,end:string){
    const version=++catalogRequest.current;
    setLoading(true);setError('');
    try{const result=await request<ProgramsState>('programAlerts',{periodStart:start,periodEnd:end});if(version===catalogRequest.current)setPrograms(result);}
    catch(reason){if(version===catalogRequest.current)setError(reason instanceof Error?reason.message:'Consulta indisponível.');}
    finally{if(version===catalogRequest.current)setLoading(false);}
  }
  async function read(id:string) {
    setError('');
    try {
      await shared.read(kind==='programs'?'readProgram':'read',id);
      setPrograms(current=>current?{...current,programNotifications:current.programNotifications.map(n=>n.id===id?{...n,read:true}:n)}:current);
    }catch(reason){setError(reason instanceof Error?reason.message:'Não foi possível marcar como lido.');}
  }
  const Heading=embedded?'h2':'h1';
  return <section className="space-y-5"><header><p className="eyebrow">Monitoramento de emendas</p><Heading className="text-3xl font-black">{kind==='programs'?'Alertas de programas':'Alertas de emendas'}</Heading><p className="mt-2 text-sm text-muted-foreground">Alertas do escopo atual do tenant, do mais recente ao mais antigo. Abrir a página preserva os não lidos.{kind==='programs'?' Os filtros de programas refinam os alertas desta página.':' A leitura é marcada somente pelo botão de cada alerta.'}</p></header>
    {(error||shared.error)&&<p role="alert" className="rounded-xl border border-destructive p-4">{error||shared.error}</p>}
    {(loading||pageLoading)&&<p role="status">Carregando alertas…</p>}
    {kind==='programs'&&<TransferProgramsView tenantId={tenantId} uf={programs?.programsUf||state?.programsUf||''} monitor={state?.programMonitor||null} programs={programs?.programs||[]} notifications={(page?.items||[]) as ProgramNotification[]} loading={loading||pageLoading} markingRead={reading||pageLoading} onRead={id=>void read(id)} onPeriodChange={(start,end)=>void loadPrograms(start,end)}/>}
    {kind==='amendments'&&page&&!pageLoading&&<div className="space-y-3">{!page.items.length&&<p>Nenhum alerta nesta página.</p>}{page.items.map(n=><article key={n.id} className="rounded-2xl border bg-card p-5"><h2 className="font-bold">{n.title}{n.read?' · lido':''}</h2><p className="text-sm text-muted-foreground">{n.row?.amendment} · {n.row?.source} · {new Date(n.createdAt).toLocaleString('pt-BR')}</p><p className="my-3 text-sm">{formatAmendmentMoneyText(n.row?.detail||'')}</p>{!n.read&&<Button disabled={reading||pageLoading} variant="outline" onClick={()=>void read(n.id)}>Marcar como lido</Button>}</article>)}</div>}
    <nav aria-label="Páginas de alertas" className="flex flex-wrap items-center gap-3">
      <Button variant="outline" disabled={pageLoading||reading||cursors.length===1} onClick={()=>setCursors(current=>current.slice(0,-1))}>Anterior</Button>
      <span className="text-sm text-muted-foreground">Página {cursors.length} · até 20 alertas</span>
      <Button variant="outline" disabled={pageLoading||reading||!page?.hasMore||!page.nextCursor} onClick={()=>setCursors(current=>[...current,page?.nextCursor||undefined])}>Próxima</Button>
      <Button variant="ghost" disabled={pageLoading||reading} onClick={()=>{setCursors([undefined]);void shared.refresh();}}>Atualizar e voltar ao início</Button>
    </nav>
  </section>;
}
