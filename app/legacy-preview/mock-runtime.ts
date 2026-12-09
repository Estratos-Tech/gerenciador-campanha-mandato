// Only imported by the ?legacyMock Vite graph. No network transport.
export const db={},functions={},storage={},auth={currentUser:{uid:'preview-operator'}},useFunctionsEmulator=false;
export class Timestamp {constructor(public seconds:number){} static now(){return new Timestamp(Date.now()/1000);} static fromDate(d:Date){return new Timestamp(d.getTime()/1000);} toDate(){return new Date(this.seconds*1000);} toMillis(){return this.seconds*1000;} }
export const serverTimestamp=()=>Timestamp.now();
export const collection=(...parts:any[])=>({path:parts.filter(p=>typeof p==='string').join('/')});
export const doc=collection,query=collection,where=collection,orderBy=collection,limit=collection;
export const arrayUnion=(...v:any[])=>v;
const empty={docs:[],empty:true,size:0,exists:()=>false,data:()=>undefined};
export const onSnapshot=(_q:any,next:any)=>{queueMicrotask(()=>next(empty));return ()=>{};};
export const getDocs=async()=>empty,getDoc=async()=>empty;
export const fixtureCollections:Record<string,any[]>={};
export const previewChanges=new EventTarget();
export const setDoc=async(ref:any,value:any)=>{const parts=ref.path.split('/'),id=parts.pop(),key=parts.join('/');const rows=fixtureCollections[key]||[];fixtureCollections[key]=[...rows.filter(r=>r.id!==id),{...rows.find(r=>r.id===id),...value,id}];previewChanges.dispatchEvent(new Event('change'));return {id};};
export const updateDoc=setDoc;
export const addDoc=async(ref:any,value:any)=>setDoc({path:ref.path+'/'+crypto.randomUUID()},value);
export const deleteDoc=async(ref:any)=>{const parts=ref.path.split('/'),id=parts.pop(),key=parts.join('/');fixtureCollections[key]=(fixtureCollections[key]||[]).filter(r=>r.id!==id);previewChanges.dispatchEvent(new Event('change'));};
export const writeBatch=()=>({set:setDoc,update:setDoc,delete:setDoc,commit:setDoc});
let strategies:any[]=[{id:'strategy-1',title:'Saúde nos bairros',objective:'Informar sobre o atendimento regional',context:'Agenda de escuta e acompanhamento das demandas.',scripts:'Apresentar o tema, ouvir as demandas e registrar os encaminhamentos.',status:'active',selectedPosts:[],updatedAt:new Date().toISOString()}];
let invoices:any[]=[{id:'invoice-1',version:'1',supplier:'Fornecedor Alfa',supplierDocument:'',number:'001',issuedAt:'2026-06-15',amountCents:48000,category:'Material de escritório',description:'Material para atividades do gabinete.',paid:false,status:'review',reviewReason:'',updatedAt:new Date().toISOString(),attachment:null}];
const messages:any[]=[];
export function httpsCallable<_T=any,_R=any>(_functions:any,endpoint:string,_options?:any){return async(q:any):Promise<{data:any}>=>{
 let data:any;
 if(q.namespace==='instagram'){
 if(q.action==='status')data={connected:true,username:'gabinete_parlamentar',accountType:'BUSINESS'};
 else if(q.action==='metrics')data={period:{start:q.start,end:q.end},account:{username:'gabinete_parlamentar',followers:12840,followersGained:120},totals:{posts:12,reels:5,stories:20,likes:2840,comments:400},topContent:[],byType:[],notes:{stories:'Métricas do período selecionado.',interactions:'Curtidas e comentários.',followers:'Variação no período.'}};
 else throw Error('Análise e conexão externa indisponíveis na prévia local.');
 }else if(q.namespace==='strategy'){
 switch(q.action){case 'bootstrap': data={profile:{name:'Candidatura A',candidateNumber:'1000',uf:'SP',context:'Mandato e acompanhamento territorial.'},strategies,overviewMessages:messages,intelligence:{election:{candidate:{votes:56840,status:'Eleito'},regions:[{name:'Campinas',votes:18420}]},finance:{campaignCost:240000,paid:0,pending:240000,costPerVote:4.22},instagram:null}};break;
 case 'strategyMessages':case 'strategyPosts':case 'posts':data={messages,posts:[],postsAvailable:true};break;
 case 'saveStrategy':{const row={title:q.title,objective:q.objective,context:q.context,scripts:q.scripts,selectedPosts:q.selectedPosts||[],status:'active',id:q.strategyId||crypto.randomUUID()};strategies=[...strategies.filter(s=>s.id!==row.id),row];data={strategy:row};break;}
 case 'candidateChatBootstrap':data={messages,profile:{context:'Contexto do gabinete'}};break;
 case 'saveCandidateContext': data={};break;
 default:throw Error('Resposta de IA não disponível nesta prévia local.');}
 }else if(q.action==='legislativeResearch'){
 const row={id:'research-1',topic:q.topic||'Atenção básica',checkedAt:new Date().toISOString(),limits:'Consulta temática por palavras-chave; cobertura parcial.',rows:[{id:'evidence-1',source:'Câmara',kind:'projeto',title:'Projeto sobre acesso à atenção básica',summary:'Organização dos serviços e acompanhamento de indicadores de atendimento.',status:'Em tramitação',url:'https://www.camara.leg.br'}],sources:[{source:'Câmara',status:'ok',message:'Consulta por palavras-chave',url:'https://www.camara.leg.br'}]};
 data=q.researchAction==='history'?{history:[{id:row.id,topic:row.topic,checkedAt:row.checkedAt,analyzed:false}]}:row;
 if(q.researchAction==='analyze')throw Error('A análise exige o serviço de IA; nenhum parecer foi gerado.');
 }else if(q.action==='reimbursements'){
 if(q.reimbursementAction==='list')data={rows:invoices,limited:false};
 else if(q.reimbursementAction==='published')data={rows:[],page:1,hasMore:false,url:'https://www.camara.leg.br',year:q.year};
 else if(q.reimbursementAction==='save'){invoices=[...invoices,{...q.values,id:crypto.randomUUID(),version:'1',status:'draft',attachment:null}];data={};}
 else if(q.reimbursementAction==='audit')data={rows:[]};
 else {invoices=invoices.map(r=>r.id!==q.id?r:{...r,status:({approve:'approved',reject:'rejected',archive:'archived',reopen:'draft',submit:'review'} as any)[q.reimbursementAction]||r.status,reviewReason:q.reason||''});data={};}
 }else if(endpoint==='manageMandateAlerts'){
 const events=[{id:'publication-1',source:'camara',category:'official',title:'Audiência pública sobre atenção básica',summary:'Discussão sobre acesso aos serviços de saúde.',relation:'Tema acompanhado pelo gabinete',evidence:'Registro institucional',url:'https://www.camara.leg.br',publishedAt:new Date().toISOString(),observedAt:new Date().toISOString(),read:false,baseline:false}];
 const state={unread:1,preferences:{emailOfficial:false,emailNews:false},sources:[{source:'camara',status:'ok',baselineComplete:true,lastSuccessAt:new Date().toISOString(),message:'Consulta local',warnings:[],unavailable:[]}],events,emailDeliveries:[]};
 data=q.action==='publicationPage'?{events,nextCursor:null}:q.action==='searchLogs'?{logs:[]}:q.action==='backfillPeriod'?{queued:0}:state;
 }else if(endpoint==='manageAmendments'){
 data=q.action==='notificationPage'?{items:[],nextCursor:null}:q.action==='programs'?{programs:[],programsUf:'SP'}:{notifications:[],programNotifications:[],programs:[],programsUf:'SP',unreadCounts:{amendments:0,programs:0,total:0}};
 }else if(endpoint==='manageBbPixSandbox'){
 if(q.action==='status')data={environment:'sandbox',configured:false,enabled:false,missing:['Integração bancária'],message:'Ambiente local sem transporte bancário.'};
 else if(q.action==='list')data={batches:[]};else if(q.action==='payables')data={expenses:[]};else throw Error('Operação bancária indisponível na prévia.');
 }else throw Error(`Operação sem dados simulados: ${endpoint}.`);
 return {data};
};}
