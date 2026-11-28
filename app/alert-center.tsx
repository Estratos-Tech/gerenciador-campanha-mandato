import {useEffect,useState} from 'react';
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
import {notificationCounts} from '@/lib/amendment-notifications-store';

type Source='amendments'|'programs'|'publications'|'tests';
const choices:readonly {id:Source;label:string}[]=[
  {id:'amendments',label:'Emendas'},
  {id:'programs',label:'Programas'},
  {id:'publications',label:'Comunicação e notícias'},
  ...(import.meta.env.DEV&&useFunctionsEmulator?[{id:'tests' as const,label:'Testes de entrega'}]:[]),
];

export function AlertCenter({tenantId,userId}:{tenantId:string;userId:string}){
  const amendmentAlerts=useAmendmentNotifications(tenantId,userId);
  const [source,setSource]=useState<Source>('amendments');
  const [visited,setVisited]=useState<Source[]>(['amendments']);
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [publicationsUnread,setPublicationsUnread]=useState<number|null>(null);
  const [testsUnread,setTestsUnread]=useState<number|null>(null);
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
    if(results[2]?.status==='fulfilled')setTestsUnread(0);
    clearAmendmentsCachePrefix('notification-page',[userId,tenantId]);
    clearAmendmentsCachePrefix('program-alerts',[userId,tenantId]);
    setRevision(value=>value+1);
    setBusy(false);
  }
  return <section className="space-y-5">
    <header className="rounded-2xl border bg-card p-5 sm:p-7">
      <p className="eyebrow">Monitoramento do mandato</p>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl font-black">Alertas</h1><p className="mt-2 text-sm text-muted-foreground">Emendas, programas, publicações oficiais e notícias em um só lugar. A leitura pertence apenas à sua conta.</p></div>
        <Button variant="outline" disabled={busy} onClick={()=>void markAll()}>{busy?'Marcando…':'Marcar todos como lidos'}</Button>
      </div>
    </header>
    {error&&<p role="alert" className="rounded-xl border border-destructive p-4 text-sm text-destructive">{error}</p>}
    <nav aria-label="Origem dos alertas" className="flex flex-wrap gap-2">
      {choices.map(choice=>{
        const amendmentCounts=amendmentAlerts.data?notificationCounts(amendmentAlerts.data):null;
        const count=choice.id==='amendments'?amendmentCounts?.amendments:choice.id==='programs'?amendmentCounts?.programs:choice.id==='tests'?testsUnread:publicationsUnread;
        return <Button key={choice.id} type="button" variant={source===choice.id?'default':'outline'} aria-current={source===choice.id?'page':undefined} onClick={()=>{setSource(choice.id);setVisited(current=>current.includes(choice.id)?current:[...current,choice.id]);}}>{choice.label}{typeof count==='number'&&count>0?<span className="ml-2 rounded-full bg-current/10 px-2 py-0.5 text-xs" aria-label={`${count} não lidos`}>{count>99?'99+':count}</span>:null}</Button>;
      })}
    </nav>
    <div className="rounded-2xl border bg-card p-4 sm:p-6">
      <div hidden={source!=='amendments'}><AmendmentsAlertsPage key={`amendments:${revision}`} tenantId={tenantId} cacheUserId={userId} kind="amendments" embedded/></div>
      {visited.includes('programs')&&<div hidden={source!=='programs'}><AmendmentsAlertsPage key={`programs:${revision}`} tenantId={tenantId} cacheUserId={userId} kind="programs" programView="alerts" embedded/></div>}
      {visited.includes('publications')&&<div hidden={source!=='publications'}><MandateAlerts key={`publications:${revision}`} tenantId={tenantId} initiallyExpanded embedded onUnreadChange={setPublicationsUnread}/></div>}
      {import.meta.env.DEV&&useFunctionsEmulator&&visited.includes('tests')&&<div hidden={source!=='tests'}><AlertTestPanel tenantId={tenantId} onUnreadChange={setTestsUnread}/></div>}
    </div>
  </section>;
}
