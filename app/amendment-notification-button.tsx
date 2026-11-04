'use client';
import {useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {Bell} from 'lucide-react';
import {functions} from '@/lib/firebase';
import {Button} from '@/components/ui/button';
export function AmendmentNotificationButton({tenantId,onOpen}:{tenantId:string;onOpen:()=>void}){
 const [count,setCount]=useState(0),[enabled,setEnabled]=useState(false),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true,loading=false;const refresh=async()=>{if(loading||document.hidden)return;loading=true;try{const r=await httpsCallable<unknown,{settings:{enabled:boolean}|null;notifications:{read:boolean}[];programNotifications:{read:boolean}[]}>(functions,'createPerson')({tenantId,action:'amendments',amendmentsAction:'state'});if(active){setCount([...r.data.notifications,...(r.data.programNotifications||[])].filter(n=>!n.read).length);setEnabled(r.data.settings?.enabled===true);setFailed(false);}}catch{if(active)setFailed(true);}finally{loading=false;}};void refresh();const timer=setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};},[tenantId]);
 const label=failed?'Alertas de emendas: não foi possível atualizar':!enabled?'Alertas de emendas: monitoramento desativado':`Alertas de emendas: ${count} não lidos`;
 return <Button className="ml-2 gap-2" variant="outline" size="sm" title={label} aria-label={label} onClick={onOpen}><Bell className="size-4"/><span>{failed?'!':count||'Alertas'}</span></Button>;
}
