import {useCallback,useEffect,useRef,useState} from 'react';
import {useAmendmentNotifications} from './use-amendment-notifications';
import {requestAmendments} from './amendments-client';
import {Button} from '@/components/ui/button';
import {TransferProgramsView,type TransferProgram,type ProgramNotification} from './transfer-programs-view';
import {formatAmendmentMoneyText} from '@/lib/format-amendment-money';
import {Link} from 'react-router-dom';
import {amendmentAlertPresentation} from './amendment-alert-model';
import {reportSources} from './amendment-report-projection';
import {cachedAmendmentsRead,clearAmendmentsCache,peekAmendmentsCache,writeAmendmentsCache} from './amendments-dashboard-cache';
import {AmendmentNumberLink,type AmendmentNumberContext} from './amendment-number-link';
import {sourcePublication} from './amendment-alert-publication';
import './amendments-dashboard.css';
import {AmendmentsDashboardBanner} from './amendments-dashboard-layout';
import {useAlertTestNotifications} from './use-alert-test-notifications';

type ProgramsState={programsUf:string;programs:TransferProgram[];programNotifications:ProgramNotification[]};
type Alert={id:string;title:string;read:boolean;createdAt:string;reason?:{type:string;title:string;changes:{field:string;label:string;previous:string|null;current:string|null}[]};row?:{amendment:string;source:string;detail:string;status?:string;date?:string;sourcePublishedAt?:string;proposalNumber?:string;operationKind?:string;objectStage?:string;instrumentId?:string;documentCode?:string;payment?:boolean;rp?:string};program?:TransferProgram;note?:string};
type AlertPage={items:Alert[];hasMore:boolean;nextCursor:string|null};

export function AmendmentsAlertsPage({tenantId,kind,embedded=false,cacheUserId='preview',programView='all',amendmentContexts,onSelectAmendment}:{tenantId:string;kind:'programs'|'amendments';embedded?:boolean;cacheUserId?:string;programView?:'all'|'alerts'|'programs';amendmentContexts?:ReadonlyMap<string,AmendmentNumberContext>;onSelectAmendment?:(amendment:string,rp?:string)=>void}) {
  const cacheScope=[cacheUserId,tenantId] as const;
  const shared=useAmendmentNotifications(tenantId,cacheUserId);
  const testNotifications=useAlertTestNotifications(tenantId);
  const state=shared.data;
  const [programs,setPrograms]=useState<ProgramsState|null>(()=>peekAmendmentsCache<ProgramsState>('program-alerts',[...cacheScope,'',''])||null);
  const [period,setPeriod]=useState({start:'',end:''});
  const [error,setError]=useState('');
  const [readingId,setReadingId]=useState('');
  const reading=shared.reading;
  const [catalogLoading,setLoading]=useState(kind==='programs'&&!programs);
  const catalogRequest=useRef(0);
  const pageRequest=useRef(0);
  const [cursors,setCursors]=useState<(string|undefined)[]>([undefined]);
  const cursor=cursors[cursors.length-1];
  const [pageResult,setPageResult]=useState<{cursor:string|undefined;page:AlertPage}|null>(()=>{
    const cached=peekAmendmentsCache<AlertPage>('notification-page',[...cacheScope,kind,'']);
    return cached?{cursor:undefined,page:cached}:null;
  });
  const [pageLoading,setPageLoading]=useState(programView!=='programs'&&!pageResult);
  const [refreshRevision,setRefreshRevision]=useState(0);
  const page=pageResult&&pageResult.cursor===cursor?pageResult.page:null;
  const loading=catalogLoading||(shared.loading&&!programs&&!page);
  const request=useCallback(async<T,>(action:string,extra:Record<string,unknown>={})=>(await requestAmendments<T>(tenantId,action,extra)).data,[tenantId]);
  useEffect(()=>{
    if(kind==='programs')void loadPrograms('','');
    return()=>{catalogRequest.current++;};
  },[request,kind]);
  useEffect(()=>{
    const version=++pageRequest.current;
    if(programView==='programs'){setPageLoading(false);return;}
    const scope=[...cacheScope,kind,cursor||''];
    const immediate=peekAmendmentsCache<AlertPage>('notification-page',scope);
    if(immediate)setPageResult({cursor,page:immediate});
    setPageLoading(!immediate);
    void cachedAmendmentsRead('notification-page',scope,()=>request<AlertPage>('notificationPage',{kind,...(cursor?{after:cursor}:{})})).then(result=>{
      if(version===pageRequest.current){setPageResult({cursor,page:result});setError('');}
    }).catch(reason=>{if(version===pageRequest.current)setError(reason instanceof Error?reason.message:'Não foi possível carregar esta página de alertas.');})
      .finally(()=>{if(version===pageRequest.current)setPageLoading(false);});
    return()=>{pageRequest.current++;};
  },[request,kind,cursor,cacheUserId,refreshRevision,programView]);
  async function loadPrograms(start:string,end:string){
    const version=++catalogRequest.current;
    setPeriod({start,end});
    const scope=[...cacheScope,start,end];
    const immediate=peekAmendmentsCache<ProgramsState>('program-alerts',scope);
    setPrograms(immediate||null);
    setLoading(!immediate);setError('');
    try{const result=await cachedAmendmentsRead('program-alerts',scope,()=>request<ProgramsState>('programAlerts',{periodStart:start,periodEnd:end}));if(version===catalogRequest.current)setPrograms(result);}
    catch(reason){if(version===catalogRequest.current)setError(reason instanceof Error?reason.message:'Consulta indisponível.');}
    finally{if(version===catalogRequest.current)setLoading(false);}
  }
  async function read(id:string) {
    setError('');
    setReadingId(id);
    pageRequest.current++;
    try {
      await shared.read(kind==='programs'?'readProgram':'read',id);
      const updatedPage=page&&{...page,items:page.items.map(item=>item.id===id?{...item,read:true}:item)};
      if(updatedPage){setPageResult({cursor,page:updatedPage});writeAmendmentsCache('notification-page',[...cacheScope,kind,cursor||''],updatedPage);}
      if(programs){const updated={...programs,programNotifications:programs.programNotifications.map(n=>n.id===id?{...n,read:true}:n)};setPrograms(updated);writeAmendmentsCache('program-alerts',[...cacheScope,period.start,period.end],updated);}
    }catch(reason){setError(reason instanceof Error?reason.message:'Não foi possível marcar como lido.');}
    finally{setReadingId('');}
  }
  const Heading=embedded?'h2':'h1';
  const programConsultation=kind==='programs'&&programView==='programs';
  return <section className={programConsultation?"amendments-prototype amendments-programs-page":"amendments-alerts-content space-y-5"}>{programConsultation&&<AmendmentsDashboardBanner titleId="programs-page-title" eyebrow="Programas e oportunidades" title="Consulta de programas" description="Acompanhe os programas disponíveis no Transferegov e seus prazos para apresentação de propostas." status={<><span className="chip">{programs?.programsUf||state?.programsUf||"UF em consulta"}</span><span className="chip">{loading?"Carregando programas…":programs?`${programs.programs.length} programas no retrato`:"Consulta indisponível"}</span></>}/>}{!embedded&&<header><p className="eyebrow">Monitoramento de emendas</p><Heading className="text-3xl font-black">{kind==='programs'?'Alertas de programas':'Alertas de emendas'}</Heading><p className="mt-2 text-sm text-muted-foreground">Alertas do escopo atual do tenant, do mais recente ao mais antigo. Abrir a página preserva os não lidos.{kind==='programs'?' Os filtros de programas refinam os alertas desta página.':' A leitura é marcada somente pelo botão de cada alerta.'}</p></header>}
    {(error||shared.error)&&<p role="alert" className="rounded-xl border border-destructive p-4">{error||shared.error}</p>}
    {(loading||pageLoading)&&programView!=='programs'&&<p role="status">Carregando alertas…</p>}
    {kind==='programs'&&(!programConsultation||programs||loading||pageLoading)&&<TransferProgramsView tenantId={tenantId} uf={programs?.programsUf||state?.programsUf||''} monitor={state?.programMonitor||null} programs={programs?.programs||[]} notifications={(page?.items||[]) as ProgramNotification[]} loading={loading||pageLoading} markingRead={reading||pageLoading} markingReadId={readingId} mode={programView} onRead={id=>void read(id)} onPeriodChange={(start,end)=>void loadPrograms(start,end)}/>}
    {kind==='amendments'&&page&&!pageLoading&&<div className="amendment-alert-list space-y-3">{!page.items.length&&!testNotifications.events.some(event=>event.kind==='amendments')&&<p>Nenhum alerta nesta página.</p>}{cursor===undefined&&testNotifications.events.filter(event=>event.kind==='amendments').map(event=><article key={`test:${event.id}`} className={`amendment-alert-item amendments-standard-card rounded-2xl border bg-card p-5${event.readAt?' is-read':''}`} data-read={!!event.readAt}><div className="amendment-alert-heading"><p className="text-xs font-semibold text-muted-foreground">Emenda · Teste de entrega</p><span className={`amendment-alert-state${event.readAt?' read':' unread'}`}>{event.readAt?'✓ Lido':'Não lido'}</span></div><h2 className="font-bold">{event.title}</h2><p className="amendment-alert-meta text-sm text-muted-foreground">{event.amendmentCode?`Emenda ${event.amendmentCode} · `:''}Simulação de notificação interna · {new Date(event.createdAt).toLocaleString('pt-BR')}</p>{event.detail&&<p className="my-3 text-sm">{event.detail}</p>}<div className="amendment-alert-footer"><span className="text-sm">Nenhuma movimentação real foi criada.</span>{!event.readAt&&<Button variant="outline" onClick={()=>void testNotifications.read(event.id).catch(()=>setError('Não foi possível marcar o teste como lido.'))}>Marcar como lido</Button>}</div></article>)}{page.items.map(n=>{
      const display=amendmentAlertPresentation(n.row),code=n.row?.amendment||'';
      const context=/^\d{12}$/.test(code)?amendmentContexts?.get(code)||{amendment:code,programs:[],ministries:[],areas:[],actions:[]}:null;
      return <article id={`amendments-${n.id}`} key={n.id} className={`amendment-alert-item amendments-standard-card rounded-2xl border bg-card p-5${n.read?' is-read':''}`} data-read={n.read}>
        <div className="amendment-alert-heading"><p className="text-xs font-semibold text-muted-foreground">{display.subject} · {reportSources[n.row?.source||'']||n.row?.source||'Fonte não informada'}</p><span className={`amendment-alert-state${n.read?' read':' unread'}`}>{n.read?'✓ Lido':'Não lido'}</span></div>
        <h2 className="font-bold">{n.reason?.title||'Atualização sem detalhamento · alerta anterior'}</h2>
        <p className="amendment-alert-meta text-sm text-muted-foreground">{context?<AmendmentNumberLink context={context} prefix="Emenda " onClick={()=>onSelectAmendment?onSelectAmendment(code,n.row?.rp):window.location.assign(display.href)}/>:<span>Emenda não identificada</span>}<span>· Alerta publicado em {new Date(n.createdAt).toLocaleString('pt-BR')}</span><span>· Publicação na fonte: {sourcePublication(n.row?.sourcePublishedAt,n.row?.source==='impedimentos-publicos')}</span>{n.row?.date&&<span>· Fato em {n.row.date}</span>}</p>
        {n.reason?.changes.length?<ul className="my-3 space-y-1 text-sm">{n.reason.changes.map(change=><li key={change.field}>{change.label}: {change.previous??'Não informado'} → {change.current??'Não informado'}</li>)}</ul>:null}
        <p className="my-3 line-clamp-3 text-sm">{formatAmendmentMoneyText(n.row?.detail||n.note||'Detalhe não publicado neste alerta.')}</p>
        <div className="amendment-alert-footer"><Link className="text-sm font-semibold underline" to={display.href}>Abrir emenda</Link>{!n.read&&<Button disabled={reading||pageLoading} variant="outline" onClick={()=>void read(n.id)}>{readingId===n.id?'Marcando…':'Marcar como lido'}</Button>}</div>
      </article>;
    })}</div>}
    {programView!=='programs'&&<nav aria-label="Páginas de alertas" className="flex flex-wrap items-center gap-3">
      <Button variant="outline" disabled={pageLoading||reading||cursors.length===1} onClick={()=>setCursors(current=>current.slice(0,-1))}>Anterior</Button>
      <span className="text-sm text-muted-foreground">Página {cursors.length} · até 20 alertas</span>
      <Button variant="outline" disabled={pageLoading||reading||!page?.hasMore||!page.nextCursor} onClick={()=>setCursors(current=>[...current,page?.nextCursor||undefined])}>Próxima</Button>
      <Button variant="ghost" disabled={pageLoading||reading} onClick={()=>{clearAmendmentsCache('notification-page',[...cacheScope,kind,'']);if(kind==='programs')clearAmendmentsCache('program-alerts',[...cacheScope,period.start,period.end]);setCursors([undefined]);setPageResult(null);setPageLoading(true);setRefreshRevision(value=>value+1);if(kind==='programs')void loadPrograms(period.start,period.end);void shared.refresh();}}>Atualizar e voltar ao início</Button>
    </nav>}
  </section>;
}
