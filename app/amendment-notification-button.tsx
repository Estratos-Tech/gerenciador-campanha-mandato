'use client';
import {useAmendmentNotifications} from './use-amendment-notifications';
import {notificationCounts} from '@/lib/amendment-notifications-store';
import {Bell} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {useState} from 'react';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {useAlertTestNotifications} from './use-alert-test-notifications';
export function AmendmentNotificationButton({tenantId,userId,onOpen}:{tenantId:string;userId?:string;onOpen:(target?:{source:'amendments'|'programs'|'tests';id:string})=>void}){
 const [open,setOpen]=useState(false);
 const {data,error,loading}=useAmendmentNotifications(tenantId,userId);
 const tests=useAlertTestNotifications(tenantId);
 const counts=data?notificationCounts(data):null,count=(counts?.total||0)+tests.events.filter(event=>!event.readAt).length;
 const failed=!!error;
 const label=failed?'Alertas de emendas: não foi possível atualizar':loading?'Carregando alertas de emendas':`Alertas de emendas: ${count} não lidos ${counts?.global?'no escopo do tenant':'no retrato disponível'}${data?.settings?.enabled?'':' · monitoramento desativado'}`;
 const recent=[...(data?.notifications||[]).map(item=>{const change=item.reason?.changes?.[0];return {...item,kind:'Emenda',detail:[item.row?.amendment?`Emenda ${item.row.amendment}`:'',change?`${change.label}: ${change.previous??'Não informado'} → ${change.current??'Não informado'}${(item.reason?.changes.length||0)>1?` (+${item.reason!.changes.length-1} alterações)`:''}`:''].filter(Boolean).join(' · ')};}),...(data?.programNotifications||[]).map(item=>({...item,kind:'Programa'})),...tests.events.map(item=>({...item,kind:'Teste',read:!!item.readAt}))].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,8);
 const goToAlerts=(item?:{kind:string;id:string})=>{setOpen(false);onOpen(item?{source:item.kind==='Emenda'?'amendments':item.kind==='Programa'?'programs':'tests',id:item.id}:undefined);};
 return <Popover open={open} onOpenChange={setOpen}>
   <PopoverTrigger render={<Button className="ml-2 gap-2" variant="outline" size="sm" title={label} aria-label={label}/> }><Bell className="size-4"/><span>{failed?'!':count||'Alertas'}</span></PopoverTrigger>
   <PopoverContent align="end" className="w-[min(380px,calc(100vw-24px))] p-3" aria-label="Notificações recentes">
     <div className="flex items-center justify-between gap-3 border-b pb-3"><strong>Notificações</strong><span className="text-xs text-muted-foreground">{count} não lidos</span></div>
     {failed?<p role="alert" className="py-3 text-sm">Não foi possível atualizar os alertas.</p>:loading&&!data?<p role="status" className="py-3 text-sm">Carregando alertas…</p>:!recent.length?<p className="py-3 text-sm text-muted-foreground">Nenhum alerta no retrato disponível.</p>:<ul className="max-h-80 overflow-y-auto divide-y">{recent.map(item=><li key={`${item.kind}:${item.id}`}><button type="button" className="w-full rounded-lg p-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring" onClick={()=>goToAlerts(item)}><span className="flex justify-between gap-2 text-xs text-muted-foreground"><span>{item.kind}</span><span>{item.read?'Lido':'Não lido'}</span></span><span className="mt-1 block text-sm font-semibold">{item.title}</span>{'detail' in item&&item.detail&&<span className="mt-1 block text-xs">{item.detail}</span>}<time className="mt-1 block text-xs text-muted-foreground" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('pt-BR')}</time></button></li>)}</ul>}
     <Button variant="outline" onClick={()=>goToAlerts()}>Ver todos os alertas</Button>
   </PopoverContent>
 </Popover>;
}
