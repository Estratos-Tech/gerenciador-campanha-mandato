// Runs the real monitor against in-memory persistence; each instance has fresh FNS state.
// Adapted from the independent FNS recheck harness for a permanent regression.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash,createCipheriv}=require('node:crypto');
const base=path.join(__dirname,'../../lib'),nativeRequire=require('node:module').createRequire(base+'/amendments.js');
const {Timestamp}=nativeRequire('firebase-admin/firestore');
const {validateUserInput,Serializer}=nativeRequire('@google-cloud/firestore/build/src/serializer');
const core=nativeRequire('./amendments-core');
const transferProgramsModule=nativeRequire('./transfer-programs');
const fixture=require('../fixtures/fns-public-proposal.json');
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const code='202643600007',other='202643600009',cnpj=fixture.cnpj;
function load(filename,overrides={}){
 const exported={};
 vm.runInNewContext('(function(require,exports,module){'+fs.readFileSync(base+'/'+filename+'.js','utf8')+'\n'+'})',{Buffer,console,Date,setTimeout,clearTimeout,URL,URLSearchParams,AbortSignal,Response,Uint8Array})(id=>overrides[id]||nativeRequire(id),exported,{exports:exported});
 return exported;
}
function createStore(){
 const records=new Map(),writes=[],failures=[];
 function snapshot(ref){return {id:ref.id,ref,exists:records.has(ref.path),data:()=>records.get(ref.path),get:field=>field.split(".").reduce((value,key)=>value?.[key],records.get(ref.path))};}
 function write(p,data,update=false,create=false){
  validateUserInput('data',data,'Firestore document',false);
  const fail=failures.find(f=>f.remaining&&f.match(p));if(fail){fail.remaining--;throw Error(fail.message||'Injected persistence failure');}
  if(create&&records.has(p))throw Error('Already exists: '+p);
  records.set(p,update?{...records.get(p),...data}:data);writes.push(p);
 }
 function doc(p){return {path:p,id:p.split('/').pop(),collection:n=>collection(p+'/'+n),get:async()=>snapshot(doc(p)),set:async(data,options)=>write(p,data,options?.merge===true),update:async data=>write(p,data,true),create:async data=>write(p,data,false,true)};}
 function collection(p){return {path:p,doc:n=>doc(p+'/'+n),get:async()=>({docs:[...records.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(k=>snapshot(doc(k)))}),select(){return this;}};}
 function batch(){const pending=[];return {set:(ref,data,options)=>pending.push(()=>ref.set(data,options)),update:(ref,data)=>pending.push(()=>ref.update(data)),create:(ref,data)=>pending.push(()=>ref.create(data)),commit:async()=>{for(const w of pending)await w();}};}
 const db={collection,doc,runTransaction:async task=>{const b=batch(),result=await task({...b,get:ref=>ref.get(),getAll:async(...refs)=>Promise.all(refs.filter(r=>!Object.hasOwn(r,'fieldMask')).map(r=>r.get()))});await b.commit();return result;},batch};
 return {db,records,writes,failures};
}
function instance(store,tenant='review-a',options={}){
 const key=Buffer.alloc(32,1),root='amendmentMonitors/'+tenant,source=root+'/sources/2026-investsus-fns',scope=digest(['TEST AUTHOR',2026,'4360']);
 const fns=load('amendments-fns');
 const sector=load('amendments-sector',{'./amendments-fns':options.disableFns?{...fns,fnsForAmendment:async()=>[]}:fns});
 const fnas=nativeRequire('./amendments-fnas');
 const row=fns.normalizeFnsProposal(fixture,code,2026,cnpj)[0];
 const siopRow={id:'siop-a',source:'siop',amendment:code,beneficiary:cnpj,budgetUnit:'36901',date:'',status:'Indicação',amount:100,payment:false,detail:''};
 const control={siopRows:[siopRow],loader:sector.collectSectorMonitor,sectorCalls:0,programRows:[],programLinkFailure:false};
 const fnasAdapter={...fnas,collectFnas:async()=>{control.fnasCalls=(control.fnasCalls||0)+1;if(control.fnasFailure)throw Error('Falha FNAS simulada.');return {rows:control.fnasRows||[],unmatchedProgramming:[],workbookHash:'a'.repeat(64),publicationHash:'b'.repeat(64),exportRows:24670,programExportRows:25752,linkedPrograms:1,programmingCount:1,transferCount:1,pendingCount:0,reloadAt:'2026-11-24T17:05:43.570Z',repasseReloadAt:'2026-11-24T11:10:41.080Z'};}};
 class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
 const overrides={
  'firebase-admin/app':{getApps:()=>[{}]},'firebase-admin/firestore':{getFirestore:()=>store.db,Timestamp},
  'firebase-functions/params':{defineSecret:()=>({value:()=>key.toString('base64')})},
  'firebase-functions/v2/https':{HttpsError,onCall:(_o,h)=>h},'firebase-functions/v2/scheduler':{onSchedule:(_o,h)=>h},
  './observability':{runObservedOperation:async(_meta,task)=>task(),currentOperation:()=>({operationId:'operation-fixture'}),recordIntegrationFailure:async failure=>{control.observedFailures=(control.observedFailures||[]).concat(failure);},recordIntegrationDeferral:async deferral=>{control.observedDeferrals=(control.observedDeferrals||[]).concat(deferral);},recordLineageStep:async()=>{},recordCacheObservation:()=>{}},
  './amendment-scope':{clientMandates:async()=>({years:[2026]}),clientAuthor:async()=>({name:'TEST AUTHOR',authorCode:'4360',year:2026})},
  './amendments-core':{...core,json:async()=>({data_ultima_atualizacao:'2026-01-01T00:00:00'}),siop:async()=>{if(control.siopError)throw control.siopError;return control.siopRows;},transparencia:async()=>[],transferegov:async()=>[],transferPages:async()=>[]},
  './amendments-public-portal':{PUBLIC_PORTAL_VERSION:'portal-public-csv-v2-action-unit-names',collectPublicPortal:async()=>{if(control.publicFailure)throw Error('Synthetic public source failure');return {rows:control.publicRows||[],sourceVersions:{summary:'fixture',documents:'fixture'},sourcePublishedAt:'2026-01-01T00:00:00Z'};}},
  './amendments-parcerias':{PARCERIAS_OPERATIONAL_VERSION:'parcerias-operational-v2',operationalParcerias:async()=>control.publicBeneficiaries||[]},
  './amendments-discricionarias':{collectDiscretionaryProposals:async()=>[]},
  './amendments-public-transfers':{PUBLIC_TRANSFER_VERSION:'public-transfers-v1',publicBeneficiaries:async()=>control.publicBeneficiaries||[],publicPlanHistory:async()=>[]},
  './amendments-public-impediments':{PUBLIC_IMPEDIMENT_VERSION:'public-impediments-dated-v1',publicImpediments:async()=>({rows:[],sourcePublishedAt:'2026-05-20T00:00:00Z',reportUrl:'https://www.gov.br/planejamento/fixture'})},
  './amendments-collective':{collectiveMonitor:async()=>[],collectiveMonitorSnapshot:async()=>({rows:[],sources:[],partial:false})},
  './amendments-fns':fns,
  './amendments-fnas':fnasAdapter,
  './amendments-sector':{...sector,collectSectorMonitor:async(...args)=>{control.sectorCalls++;return control.loader(...args);}},
  './transfer-programs':{repairTransferProgramText:transferProgramsModule.repairTransferProgramText,transferPrograms:async()=>control.programRows,addExplicitProgramMatches:async rows=>{if(control.programLinkFailure)throw Error('Synthetic program-link failure');return rows;},failedProgramSnapshot:transferProgramsModule.failedProgramSnapshot,matchTransferPrograms:rows=>rows,openProgramBaselineChanges:transferProgramsModule.openProgramBaselineChanges,previousProgramBaseline:transferProgramsModule.previousProgramBaseline}
 };
 const module=load('amendments',overrides);
 if(!store.records.has(root)){
  const iv=Buffer.alloc(12,2),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from('amendments:'+tenant));
  const config={name:'TEST AUTHOR',authorCode:'4360',year:2026,enabled:true,monitorAllYears:true,siopToken:'synthetic-unit-token'};
  const encrypted={iv:iv.toString('base64'),ciphertext:Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()]).toString('base64'),tag:cipher.getAuthTag().toString('base64')};
  store.records.set(root,{encrypted,version:'v1',sourceMode:'enriched'});store.records.set('tenants/'+tenant,{status:'active',parliamentarian:{name:'TEST AUTHOR',uf:'RO',budgetAuthorCode:'4360'}});store.records.set('users/'+tenant,{active:true,role:'admin',tenantId:tenant});
 }
 const legacy={...row,id:'recurso-legacy',objectStage:'indication'};
 const seed=rows=>store.records.set(source,{scope,source:'investsus-fns',year:2026,rows,status:'ok',successAt:Timestamp.fromMillis(1)});
 const expire=()=>{if(store.records.has(source))store.records.get(source).checkedAt=Timestamp.fromMillis(1);};
 return {module,control,fns,sector,row,legacy,seed,expire,root,source,scope,tenant,code,other,cnpj,siopRow};
}
module.exports={createStore,instance,Timestamp,core,fixture,code,other,cnpj,load,Serializer,nativeRequire};
