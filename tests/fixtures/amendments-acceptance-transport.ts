export const functions={};
export const useFunctionsEmulator=false;
export const auth={currentUser:null};
export const httpsCallable=()=>async (request:any)=>{
 const seed=(window as any).__acceptance;
 seed.calls.push(request.action);
 if(request.action==='context')return {data:{name:'Revisão local',identityKey:'fixture-parliamentarian',years:seed.years||[2026]}};
 if(request.action==='state')return {data:{settings:{sourceMode:'public',version:'review'},sources:[],programsUf:'RO',programMonitor:seed.programMonitor||null,notifications:seed.alerts||[],programNotifications:seed.programAlerts||[],unreadCounts:{amendments:(seed.alerts||[]).filter((item:any)=>!item.read).length,programs:(seed.programAlerts||[]).filter((item:any)=>!item.read).length,total:[...(seed.alerts||[]),...(seed.programAlerts||[])].filter((item:any)=>!item.read).length}}};
 if(request.action==='readAll'){for(const item of [...(seed.alerts||[]),...(seed.programAlerts||[])])item.read=true;return {data:{settings:{sourceMode:'public',version:'review'},sources:[],programsUf:'RO',programMonitor:seed.programMonitor||null,notifications:seed.alerts||[],programNotifications:seed.programAlerts||[],unreadCounts:{amendments:0,programs:0,total:0}}};}
 if(request.action==='notificationPage')return {data:{items:request.kind==='programs'?seed.programAlerts||[]:seed.alerts||[],hasMore:false,nextCursor:null}};
 if(request.action==='programAlerts')return {data:{programsUf:'RO',programs:seed.programs||[],programNotifications:seed.programAlerts||[]}};
 if(request.action==='programDetails'||request.amendmentsAction==='programDetails'){seed.programDetailRequests?.push({tenantId:request.tenantId,sourceId:request.sourceId,code:request.code,programNotificationId:request.programNotificationId});if(seed.programDetailsDelayMs)await new Promise(resolve=>setTimeout(resolve,seed.programDetailsDelayMs));return {data:{sourceId:request.sourceId||'source-1',code:request.code||'1234',year:2026,name:'Programa fictício',description:'Descrição oficial fictícia para conferir a leitura e os espaçamentos do modal.',observation:'Observação fictícia publicada.',selectionCriteria:'Critérios de seleção publicados para validação visual.',ministryCode:'123',ministry:'Ministério fictício',executor:'Executor',budgetAction:'Ação',actionCode:'1234',situation:'Aberto',availabilityDate:'2026-11-01',availabilityYear:2026,publicationDate:'2026-11-01',instruments:['Convênio'],eligibilities:['Fundo municipal'],states:['RO'],qualification:'Não informada',callForProjects:false,amendmentProgram:true,subtypeId:'1',subtypeModality:'Transferência',subtypeName:'Subtipo fictício',subtypeDescription:'Detalhe do subtipo publicado.',temporaryCalamityProject:false,proposalCount:2,windows:[{kind:'amendment',label:'Emenda parlamentar',startDate:'2026-11-01',endDate:'2026-12-31',status:'open',daysToDeadline:30,sourceExpiration:''}],sourceUrl:'https://example.test',apiDocumentationUrl:'https://example.test/api'}};}
 if(request.action==='beneficiaryProfile')return {data:seed.beneficiaryProfile};
 if(request.action==='unifiedDetails')return {data:{rows:[],sources:[],financialFacts:[]}};
 if(request.action==='unifiedSearch'){
  const page=request.filter.page||1,all=seed.rows.filter((row:any)=>row.essential.year===request.filter.year),rows=all.slice((page-1)*20,page*20);
  return {data:{rows,total:all.length,page,hasMore:page*20<all.length,partial:true,sources:seed.sources||[],cacheStatus:'partial',generatedAt:1795513200000,lastAttemptAt:1795513200000,lastSuccessAt:null,nextScheduledRefreshAt:null,cacheAgeMs:0,contentHash:`acceptance-${request.filter.year}`,schemaVersion:1,programKey:'all',programFilterVersion:1,programCatalogAvailable:false,conflictCount:0,conflicts:[]}};
 }
 throw Error('Unsupported fixture request');
};
