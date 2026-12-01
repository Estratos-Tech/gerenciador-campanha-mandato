import {useCallback,useEffect,useState} from 'react';
import {httpsCallable} from 'firebase/functions';
import {functions,useFunctionsEmulator} from '@/lib/firebase';

export type AlertTestEvent={id:string;kind:'amendments'|'programs'|'official'|'news';title:string;detail?:string;amendmentCode?:string;previousValue?:string;currentValue?:string;createdAt:string;readAt:string|null;panelEnabled?:boolean};
const enabled=import.meta.env.DEV&&useFunctionsEmulator;
export const alertTestChanged=()=>window.dispatchEvent(new Event('alert-test-changed'));

export function useAlertTestNotifications(tenantId:string){
 const [events,setEvents]=useState<AlertTestEvent[]>([]);
 const refresh=useCallback(async()=>{
  if(!enabled)return;
  try{
   const result=await httpsCallable<Record<string,unknown>,{events:AlertTestEvent[]}>(functions,'manageAlertDeliveryTest')({tenantId,action:'state'});
   setEvents(result.data.events.filter(event=>event.panelEnabled!==false));
  }catch{setEvents([]);}
 },[tenantId]);
 useEffect(()=>{
  if(!enabled)return;
  void refresh();
  const timer=setInterval(()=>{if(!document.hidden)void refresh();},60000);
  const changed=()=>{void refresh();};
  window.addEventListener('alert-test-changed',changed);
  document.addEventListener('visibilitychange',changed);
  return()=>{clearInterval(timer);window.removeEventListener('alert-test-changed',changed);document.removeEventListener('visibilitychange',changed);};
 },[refresh]);
 const read=useCallback(async(id:string)=>{
  await httpsCallable<Record<string,unknown>,unknown>(functions,'manageAlertDeliveryTest')({tenantId,action:'read',id});
  alertTestChanged();
 },[tenantId]);
 return {events,read,refresh};
}
