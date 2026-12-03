import {useEffect,useState} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {httpsCallable} from 'firebase/functions';
import {functions,useFunctionsEmulator} from '@/lib/firebase';
import {requestAmendments} from './amendments-client';
import {useAmendmentNotifications} from './use-amendment-notifications';
import type {State} from './amendments-types';
import {clearAmendmentsCachePrefix} from './amendments-dashboard-cache';
import {AmendmentsAlertsPage} from './amendments-alerts-page';
import {MandateAlerts} from './mandate-alerts';
import {AlertTestPanel} from './alert-test-panel';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {notificationCounts} from '@/lib/amendment-notifications-store';
import {AmendmentsDashboardBanner} from './amendments-dashboard-layout';
import {alertTestChanged,useAlertTestNotifications} from './use-alert-test-notifications';

type Source='amendments'|'programs'|'publications'|'tests';
const choices:readonly {id:Source;label:string}[]=[
  {id:'amendments',label:'Emendas'},
  {id:'programs',label:'Programas'},
  {id:'publications',label:'Comunicação e notícias'},
  ...(import.meta.env.DEV&&useFunctionsEmulator?[{id:'tests' as const,label:'Testes de entrega'}]:[]),
];
const sectionDescriptions:Record<Source,string>={
  amendments:'Alterações publicadas nas emendas do escopo atual.',
  programs:'Prazos e atualizações dos programas monitorados.',
  publications:'Publicações oficiais e notícias monitoradas.',
  tests:'Disparos diagnósticos disponíveis somente no desenvolvimento local.',
};
const sourceFromSearch=(search:string):Source=>{
  const value=new URLSearchParams(search).get('origem');
  return choices.some(choice=>choice.id===value)?value as Source:'amendments';
};

export function AlertCenter({tenantId,userId}:{tenantId:string;userId:string}){
  const location=useLocation();
  const navigate=useNavigate();
  const amendmentAlerts=useAmendmentNotifications(tenantId,userId);
  const testAlerts=useAlertTestNotifications(tenantId);
  const source=sourceFromSearch(location.search);
  const [visited,setVisited]=useState<Source[]>(()=>[sourceFromSearch(location.search)]);
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [publicationsUnread,setPublicationsUnread]=useState<number|null>(null);
  const sourceLabel=choices.find(choice=>choice.id===source)?.label||source;
  const amendmentCounts=amendmentAlerts.data?notificationCounts(amendmentAlerts.data):null;
  const unreadBySource:Record<Source,number|null>={
    amendments:amendmentCounts?amendmentCounts.amendments+testAlerts.events.filter(event=>event.kind==='amendments'&&!event.readAt).length:null,
    programs:amendmentCounts?.programs??null,
    publications:publicationsUnread,
    tests:testAlerts.events.filter(event=>!event.readAt).length,
  };
  useEffect(()=>{
    setVisited(current=>current.includes(source)?current:[...current,source]);
  },[source]);
  useEffect(()=>{
    const params=new URLSearchParams(location.search),id=params.get('alerta');
    if(!id||!/^[a-f0-9-]{36,64}$/i.test(id))return;
    const targetId=`${source}-${id}`;
    let highlighted:HTMLElement|null=null;
    const locate=()=>{
      const element=document.getElementById(targetId);
      if(!element)return;
      observer.disconnect();
      highlighted=element;
      element.classList.add('alert-target');
      requestAnimationFrame(()=>element.scrollIntoView({block:'center',behavior:'smooth'}));
    };
    const observer=new MutationObserver(locate);
    observer.observe(document.body,{childList:true,subtree:true});
    locate();
    return()=>{observer.disconnect();highlighted?.classList.remove('alert-target');};
  },[location.key,location.search,source]);
  useEffect(()=>{
    let active=true;
    void httpsCallable<Record<string,unknown>,{unread:number}>(functions,'manageMandateAlerts')({tenantId,action:'state'})
      .then(result=>{if(active)setPublicationsUnread(result.data.unread);})
      .catch(()=>{if(active)setPublicationsUnread(null);});
    return()=>{active=false;};
  },[tenantId,userId,revision]);
  async function markAll(){
    setBusy(true);setError('');
    const results=await Promise.allSettled([
      requestAmendments<State>(tenantId,'readAll'),
      httpsCallable<Record<string,unknown>,unknown>(functions,'manageMandateAlerts')({tenantId,action:'readAll'}),
      ...(import.meta.env.DEV&&useFunctionsEmulator?[httpsCallable<Record<string,unknown>,unknown>(functions,'manageAlertDeliveryTest')({tenantId,action:'readAll'})]:[]),
    ]);
    if(results.some(result=>result.status==='rejected')){
      setError('Uma das fontes não confirmou a leitura. Atualize os alertas e tente novamente.');
    }
    if(results[0].status==='fulfilled')amendmentAlerts.accept(results[0].value.data);
    if(results[1].status==='fulfilled')setPublicationsUnread(0);
    if(results[2]?.status==='fulfilled')alertTestChanged();
    clearAmendmentsCachePrefix('notification-page',[userId,tenantId]);
    clearAmendmentsCachePrefix('program-alerts',[userId,tenantId]);
    setRevision(value=>value+1);
    setBusy(false);
  }
  async function markSource(){
    const selected=source;
    setBusy(true);setError('');
    const calls=selected==='amendments'?[
      requestAmendments<State>(tenantId,'readAll',{kind:'amendments'}),
      ...(import.meta.env.DEV&&useFunctionsEmulator?[httpsCallable<Record<string,unknown>,unknown>(functions,'manageAlertDeliveryTest')({tenantId,action:'readAll',kind:'amendments'})]:[]),
    ]:selected==='programs'?[requestAmendments<State>(tenantId,'readAll',{kind:'programs'})]:selected==='publications'?
      [httpsCallable<Record<string,unknown>,unknown>(functions,'manageMandateAlerts')({tenantId,action:'readAll'})]:
      [httpsCallable<Record<string,unknown>,unknown>(functions,'manageAlertDeliveryTest')({tenantId,action:'readAll'})];
    const results=await Promise.allSettled(calls);
    if(results.some(result=>result.status==='rejected'))setError('Não foi possível confirmar todas as leituras desta seção. Atualize os alertas e tente novamente.');
    if(selected==='amendments'||selected==='programs'){
      if(results[0].status==='fulfilled')amendmentAlerts.accept(results[0].value.data as State);
      clearAmendmentsCachePrefix('notification-page',[userId,tenantId]);
      if(selected==='programs')clearAmendmentsCachePrefix('program-alerts',[userId,tenantId]);
    }
    if(selected==='publications'&&results[0].status==='fulfilled')setPublicationsUnread(0);
    if(selected==='tests'||selected==='amendments'&&results[1]?.status==='fulfilled'){
      alertTestChanged();
    }
    setRevision(value=>value+1);setBusy(false);
  }
  function openSource(selected:Source){
    setVisited(current=>current.includes(selected)?current:[...current,selected]);
    const params=new URLSearchParams(location.search);
    params.set('origem',selected);
    params.delete('alerta');
    navigate({pathname:location.pathname,search:`?${params.toString()}`});
  }
  return <section className="amendments-prototype alert-center-page">
    <AmendmentsDashboardBanner titleId="alert-center-title" eyebrow="Monitoramento do mandato" title="Alertas" description="Emendas, programas, publicações oficiais e notícias em um só lugar. A leitura pertence apenas à sua conta." status={<>
        <Button variant="outline" disabled={busy} onClick={()=>void markAll()}>{busy?'Marcando…':'Marcar alertas de todas as origens como lidos'}</Button>
    </>}/>
    {error&&<p role="alert" className="rounded-xl border border-destructive p-4 text-sm text-destructive">{error}</p>}
    <nav aria-label="Origem dos alertas" className="alert-center-navigation flex flex-wrap gap-2">
      {choices.map(choice=>{
        const count=unreadBySource[choice.id];
        return <Button key={choice.id} type="button" variant="outline" aria-current={source===choice.id?'page':undefined} onClick={()=>openSource(choice.id)}>{choice.label}{typeof count==='number'&&count>0?<span className="alert-unread-count" aria-label={`${count} não lidos`}>{count>99?'99+':count}</span>:null}</Button>;
      })}
    </nav>
    <div className="alert-center-panel amendments-standard-card p-4 sm:p-6">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div><p className="eyebrow">Origem dos alertas</p><div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-black">{sourceLabel}</h2>{typeof unreadBySource[source]==='number'&&<Badge variant={unreadBySource[source]?'secondary':'outline'}>{unreadBySource[source]} não lidos</Badge>}</div><p className="mt-1 text-sm text-muted-foreground">{sectionDescriptions[source]}</p></div>
        <Button type="button" variant="outline" aria-label={`Marcar todos os alertas de ${sourceLabel} como lidos`} title={`Marcar todos os alertas de ${sourceLabel} como lidos`} disabled={busy} onClick={()=>void markSource()}>{busy?'Marcando…':'Marcar todos'}</Button>
      </header>
      <div hidden={source!=='amendments'}><AmendmentsAlertsPage key={`amendments:${revision}`} tenantId={tenantId} cacheUserId={userId} kind="amendments" embedded/></div>
      {visited.includes('programs')&&<div hidden={source!=='programs'}><AmendmentsAlertsPage key={`programs:${revision}`} tenantId={tenantId} cacheUserId={userId} kind="programs" programView="alerts" embedded/></div>}
      {visited.includes('publications')&&<div hidden={source!=='publications'}><MandateAlerts key={`publications:${revision}`} tenantId={tenantId} initiallyExpanded embedded onUnreadChange={setPublicationsUnread}/></div>}
      {import.meta.env.DEV&&useFunctionsEmulator&&visited.includes('tests')&&<div hidden={source!=='tests'}><AlertTestPanel tenantId={tenantId}/></div>}
    </div>
  </section>;
}
