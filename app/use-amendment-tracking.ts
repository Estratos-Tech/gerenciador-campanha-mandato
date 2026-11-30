import {useCallback,useEffect,useMemo,useState} from 'react';
import {auth} from '@/lib/firebase';
import type {Unified} from './amendments-types';
import {cachedAmendmentsRead,clearAmendmentsCache,peekAmendmentsCache} from './amendments-dashboard-cache';
import {requestAmendments} from './amendments-client';

export type TrackingStage='queue'|'reviewing'|'waiting'|'reviewed';
export type TrackedAmendment={amendment:string;year:number;stage:TrackingStage;priority:'normal'|'high'|'critical';ownerLabel:string;nextReviewDate:string|null;noteCount:number;latestNote:string|null;latestNoteAt:string|null;latestNoteBy:string|null;updatedAt:string|null;row:Unified|null};
export type TrackedList={items:TrackedAmendment[];total:number;unavailableYears:number[]};
export type TrackedNote={id:string;text:string;authorName:string;createdAt:string};
export type TrackedNotesPage={notes:TrackedNote[];next:string|null};

function trackingError(error:unknown):string {
  const message=error instanceof Error?error.message:'';
  if(message.includes('Ação inválida')) return 'O acompanhamento ainda não está disponível neste backend de homologação. Publique as funções atualizadas para habilitar esta seção.';
  return message?'Não foi possível carregar o acompanhamento: '+message:'Não foi possível carregar o acompanhamento.';
}

export function useAmendmentTracking(tenantId:string){
  const userId=auth.currentUser?.uid||'anonymous';
  const scope=useMemo(()=>[userId,tenantId] as const,[userId,tenantId]);
  const [data,setData]=useState<TrackedList|null>(()=>peekAmendmentsCache<TrackedList>('tracking-list',scope)||null);
  const [dataScope,setDataScope]=useState(JSON.stringify(scope));
  const [loading,setLoading]=useState(!data),[error,setError]=useState(''),[mutating,setMutating]=useState('');
  const refresh=useCallback(async(force=false)=>{
    if(force)clearAmendmentsCache('tracking-list',scope);
    const value=await cachedAmendmentsRead('tracking-list',scope,async()=>(await requestAmendments<TrackedList>(tenantId,'trackedList')).data,{ttl:60_000});
    setData(value);setDataScope(JSON.stringify(scope));setError('');return value;
  },[tenantId,scope]);
  useEffect(()=>{let active=true;const cached=peekAmendmentsCache<TrackedList>('tracking-list',scope);if(cached){setData(cached);setDataScope(JSON.stringify(scope));setLoading(false);}else{setData(null);setLoading(true);}
    void cachedAmendmentsRead('tracking-list',scope,async()=>(await requestAmendments<TrackedList>(tenantId,'trackedList')).data,{ttl:60_000})
      .then(value=>{if(active){setData(value);setDataScope(JSON.stringify(scope));setError('');}})
      .catch(error=>{if(active)setError(trackingError(error));})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[tenantId,scope]);
  const change=useCallback(async(action:string,code:string,extra:Record<string,unknown>)=>{
    setMutating(code);setError('');
    try{await requestAmendments(tenantId,action,{amendment:code,...extra});await refresh(true);}
    catch(e){setError(e instanceof Error?e.message:'Não foi possível salvar o acompanhamento.');throw e;}
    finally{setMutating('');}
  },[tenantId,refresh]);
  return {data:dataScope===JSON.stringify(scope)?data:null,ready:dataScope===JSON.stringify(scope)&&!!data&&!loading&&!error,loading,error,mutating,refresh,
    setTracked:(code:string,active:boolean)=>change('trackAmendment',code,{active}),
    update:(code:string,fields:{priority:TrackedAmendment['priority'];ownerLabel:string;nextReviewDate:string|null})=>change('updateTrackedAmendment',code,{fields}),
    move:(code:string,stage:TrackingStage)=>change('moveTrackedAmendment',code,{stage}),
    addNote:(code:string,text:string,noteId:string)=>change('addTrackedNote',code,{text,noteId})};
}
