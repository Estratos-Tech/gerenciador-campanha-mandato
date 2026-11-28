import {useMemo,useSyncExternalStore} from 'react';
import {requestAmendments} from './amendments-client';
import {createAmendmentNotificationsStore} from '@/lib/amendment-notifications-store';
import type {State} from './amendments-types';

function createTenantStore(tenantId:string,userId:string){
  const key=`${userId}|${tenantId}`;
  const store=createAmendmentNotificationsStore<State>(async(action,extra)=>(await requestAmendments<State>(tenantId,action,extra)).data);
  let subscribers=0;
  let timer:ReturnType<typeof setInterval>|undefined;
  const refreshVisible=()=>{if(!document.hidden)void store.refresh();};
  return {...store,subscribe:(listener:()=>void)=>{
    const unsubscribe=store.subscribe(listener);
    if(subscribers++===0){refreshVisible();timer=setInterval(refreshVisible,60000);document.addEventListener('visibilitychange',refreshVisible);}
    return()=>{
      unsubscribe();
      if(--subscribers===0){clearInterval(timer);document.removeEventListener('visibilitychange',refreshVisible);queueMicrotask(()=>{if(subscribers===0){store.reset();stores.delete(key);}});}
    };
  }};
}
const stores=new Map<string,ReturnType<typeof createTenantStore>>();
export function useAmendmentNotifications(tenantId:string,userId='preview'){
  const store=useMemo(()=>{
    const key=`${userId}|${tenantId}`;
    let current=stores.get(key);
    if(!current){current=createTenantStore(tenantId,userId);stores.set(key,current);}
    return current;
  },[tenantId,userId]);
  const snapshot=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);
  return {...snapshot,refresh:store.refresh,read:store.read,accept:store.accept};
}
