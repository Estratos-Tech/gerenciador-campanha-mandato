export const functions={};
export const httpsCallable=()=>async (request:any)=>{
 const seed=(window as any).__acceptance;
 seed.calls.push(request.amendmentsAction);
 if(request.amendmentsAction==='context')return {data:{name:'Revisão local',years:[2026]}};
 if(request.amendmentsAction==='state')return {data:{settings:{sourceMode:'public',version:'review'},sources:[],notifications:seed.alerts||[],programNotifications:seed.programAlerts||[],unreadCounts:{amendments:(seed.alerts||[]).filter((item:any)=>!item.read).length,programs:(seed.programAlerts||[]).filter((item:any)=>!item.read).length,total:[...(seed.alerts||[]),...(seed.programAlerts||[])].filter((item:any)=>!item.read).length}}};
 if(request.amendmentsAction==='readAll'){for(const item of [...(seed.alerts||[]),...(seed.programAlerts||[])])item.read=true;return {data:{settings:{sourceMode:'public',version:'review'},sources:[],notifications:seed.alerts||[],programNotifications:seed.programAlerts||[],unreadCounts:{amendments:0,programs:0,total:0}}};}
 if(request.amendmentsAction==='notificationPage')return {data:{items:request.kind==='programs'?seed.programAlerts||[]:seed.alerts||[],hasMore:false,nextCursor:null}};
 if(request.amendmentsAction==='programAlerts')return {data:{programsUf:'RO',programs:seed.programs||[],programNotifications:seed.programAlerts||[]}};
 if(request.amendmentsAction==='unifiedDetails')return {data:{rows:[],sources:[],financialFacts:[]}};
 if(request.amendmentsAction==='unifiedSearch'){
  const page=request.filter.page||1,rows=seed.rows.slice((page-1)*20,page*20);
  return {data:{rows,total:seed.rows.length,page,hasMore:page*20<seed.rows.length,partial:true,sources:seed.sources||[],cacheStatus:'partial',generatedAt:1795513200000,lastAttemptAt:1795513200000,lastSuccessAt:null,nextScheduledRefreshAt:null,cacheAgeMs:0,contentHash:'acceptance-v1',schemaVersion:1,programKey:'all',programFilterVersion:1,programCatalogAvailable:false,conflictCount:0,conflicts:[]}};
 }
 throw Error('Unsupported fixture request');
};
