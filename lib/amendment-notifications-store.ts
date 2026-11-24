export type NotificationsSnapshot<T>={data:T|null;loading:boolean;reading:boolean;error:string};
export function notificationCounts(data:{unreadCounts?:{programs:number;amendments:number;total:number};notifications:{read:boolean}[];programNotifications:{read:boolean}[]}){
  if(data.unreadCounts)return {...data.unreadCounts,global:true};
  const programs=data.programNotifications.filter(n=>!n.read).length,amendments=data.notifications.filter(n=>!n.read).length;
  return {programs,amendments,total:programs+amendments,global:false};
}

/** In-memory state for one tenant. A read mutation invalidates older refreshes. */
export function createAmendmentNotificationsStore<T>(request:(action:string,extra?:Record<string,unknown>)=>Promise<T>){
  let snapshot:NotificationsSnapshot<T>={data:null,loading:true,reading:false,error:''};
  let revision=0;
  let pending:Promise<T|null>|null=null;
  const listeners=new Set<()=>void>();
  const publish=(next:NotificationsSnapshot<T>)=>{snapshot=next;listeners.forEach(listener=>listener());};
  const accept=(data:T)=>{revision++;publish({data,loading:false,reading:false,error:''});};
  const refresh=()=>{
    if(pending)return pending;
    if(snapshot.reading)return Promise.resolve(snapshot.data);
    const version=revision;
    const task=request('state').then(data=>{
      if(version===revision)publish({...snapshot,data,loading:false,error:''});
      return snapshot.data;
    }).catch(error=>{
      if(version===revision)publish({...snapshot,loading:false,error:error instanceof Error?error.message:'Não foi possível atualizar os alertas.'});
      return snapshot.data;
    }).finally(()=>{if(pending===task)pending=null;});
    pending=task;
    return task;
  };
  const read=async(action:'read'|'readProgram',id:string)=>{
    if(snapshot.reading)throw new Error('Aguarde a leitura em andamento.');
    const version=++revision;
    pending=null;
    publish({...snapshot,reading:true,error:''});
    try{
      const data=await request(action,{id});
      if(version===revision)publish({data,loading:false,reading:false,error:''});
      return data;
    }catch(error){
      if(version===revision)publish({...snapshot,reading:false,error:error instanceof Error?error.message:'Não foi possível marcar como lido.'});
      throw error;
    }
  };
  return {getSnapshot:()=>snapshot,subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};},refresh,read,accept,
    reset:()=>{revision++;pending=null;publish({data:null,loading:true,reading:false,error:''});}};
}
