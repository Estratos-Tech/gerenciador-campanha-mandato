const{test,after}=require('node:test');
const assert=require('node:assert/strict');
const{initializeApp,getApps}=require('firebase-admin/app');
const{getFirestore}=require('firebase-admin/firestore');
if(!getApps().length)initializeApp({projectId:'program-filter-unit-isolated'});
const db=getFirestore(),originalCollection=db.collection,originalDoc=db.doc,originalTransaction=db.runTransaction,originalFetch=global.fetch;
global.fetch=async()=>{throw new Error('External network is forbidden in this test');};
const observed=require('../lib/observability');
const originalObserved={runObservedOperation:observed.runObservedOperation,recordLineageStep:observed.recordLineageStep,recordCacheObservation:observed.recordCacheObservation};
observed.runObservedOperation=async(_meta,work)=>work();observed.recordLineageStep=async()=>{};observed.recordCacheObservation=()=>{};
const docs=new Map(),reads=[];
function ref(path,collection=false){return {id:path.split('/').at(-1),collection:name=>ref(`${path}/${name}`,true),doc:id=>ref(`${path}/${id}`),get:async()=>{
 reads.push(path);
 if(!collection)return {exists:docs.has(path),data:()=>docs.get(path)};
 const matching=[...docs].filter(([key])=>key.startsWith(path+'/')&&!key.slice(path.length+1).includes('/'));
 return {size:matching.length,docs:matching.map(([key,value])=>({id:key.split('/').at(-1),data:()=>value}))};
}};}
db.collection=name=>ref(name,true);
db.doc=path=>ref(path);
db.runTransaction=work=>work({get:r=>r.get(),getAll:async(...refs)=>Promise.all(refs.filter(r=>!Object.hasOwn(r,'fieldMask')).map(r=>r.get()))});
after(()=>{db.collection=originalCollection;db.doc=originalDoc;db.runTransaction=originalTransaction;global.fetch=originalFetch;Object.assign(observed,originalObserved);});
const{amendmentScopeHash}=require('../lib/amendment-cache');
const{handleAmendments}=require('../lib/amendments');
const root='amendmentMonitors/tenant-a',scope=`${root}/scopes/${amendmentScopeHash(2026,'9999')}`,catalogue=`${root}/sources/programas-transferegov`;
const stamp={toMillis:()=>Date.now()-1000};
docs.set('users/admin',{role:'admin',active:true,tenantId:'tenant-a'});
docs.set('tenants/tenant-a',{status:'active',parliamentarian:{name:'FICTITIOUS AUTHOR',budgetAuthorCode:'9999',uf:'RO'}});
docs.set(root,{programScope:'trusted-program-scope'});
docs.set(scope,{year:2026,authorCode:'9999',schemaVersion:1,generatedAt:stamp,lastAttemptAt:stamp,lastSuccessAt:stamp,sourceStatuses:{siop:'ok'}});
for(let i=0;i<45;i++){
 const amendment=`20269999${String(i+1).padStart(4,'0')}`,program=i<25?'5018':'7777';
 const row={id:amendment,amendment,essential:{year:2026},paymentStatus:i%2===0?'Pagamento registrado':'Pagamento não informado',paid:i+1,conflicts:[{id:`conflict-${i}`}],rows:[{amendment,year:2026,source:'siop',id:`${amendment.slice(4)}-10.36901.10.302.${program}.2E90.0001-0000.0.1000.3390.6-total`}]};
 docs.set(`${scope}/amendments/${amendment}`,{active:true,row});
}
docs.set(catalogue,{scope:'trusted-program-scope',rows:[{year:2026,code:'360002026001',sourceId:'12',name:'Programa oficial fictício',eligibilities:[],matches:[{kind:'explicit',amendment:'202699990026'}]}]});
const req=(filter={},extra={})=>({auth:{uid:'admin',token:{}},data:{tenantId:'tenant-a',action:'unifiedSearch',filter:{year:2026,page:1,...filter},...extra}});

test('Callable filtra acervo completo, antes da página, e mantém total e conflitos no recorte',async()=>{
 const first=await handleAmendments(req({programKey:'siop:2026:5018',authorCode:'8888'}));
 const second=await handleAmendments(req({programKey:'siop:2026:5018',page:2}));
 assert.equal(first.total,25);assert.equal(first.rows.length,20);assert.equal(second.rows.length,5);assert.equal(second.total,25);
 assert.equal(first.conflictCount,25);assert.equal(second.conflictCount,25);
 assert.equal(first.programFilterVersion,1);assert.equal(first.programKey,'siop:2026:5018');assert.equal(first.programCatalogAvailable,true);
 assert.deepEqual(first.programOptions,second.programOptions);
 assert.ok(first.rows.every(row=>row.amendment.startsWith('20269999')));
});
test('Callable compõe programa com pagamentos e usa catálogo autorizado, ignorando catálogo do cliente',async()=>{
 const paid=await handleAmendments(req({programKey:'siop:2026:5018',onlyPaid:true,page:2}));assert.equal(paid.total,13);assert.equal(paid.page,1);
 const transfer=await handleAmendments(req({programKey:'transferegov:2026:360002026001'},{programs:[],programScope:'forged'}));
 assert.equal(transfer.total,1);assert.equal(transfer.rows[0].amendment,'202699990026');assert.equal(transfer.rows[0].programIdentities[0].name,'Programa oficial fictício');
});
test('catálogo de outro escopo não certifica nome nem transforma transferência selecionada em zero',async()=>{
 const source=docs.get(catalogue);docs.set(catalogue,{...source,scope:'other-scope'});
 try{
  const all=await handleAmendments(req());assert.equal(all.total,45);assert.equal(all.programCatalogAvailable,false);assert.ok(all.programOptions.every(p=>p.source==='siop'));
  await assert.rejects(handleAmendments(req({programKey:'transferegov:2026:360002026001'})),{code:'failed-precondition'});
 }finally{docs.set(catalogue,source);}
});
test('sem programa, ano inválido e tenant alheio preservam o contrato e a autorização',async()=>{
 const empty=await handleAmendments(req({programKey:'unidentified',page:9}));assert.equal(empty.total,0);assert.equal(empty.page,1);
 reads.length=0;await assert.rejects(handleAmendments(req({programKey:'siop:2025:5018'})),{code:'invalid-argument'});
 assert.equal(reads.includes(`${scope}/amendments`),false);
 reads.length=0;await assert.rejects(handleAmendments(req({}, {tenantId:'tenant-b'})),{code:'permission-denied'});
 assert.deepEqual(reads,['users/admin','users/admin','mandatoGovernance/tenant-a','mandatoGovernance/tenant-b']);
});

test('detalhes revalidam a conta antes de devolver o programa',async()=>{
 const programs=require('../lib/transfer-programs'),original=programs.transferProgramDetails,user=docs.get('users/admin');
 programs.transferProgramDetails=async()=>{docs.set('users/admin',{...user,active:false});return {sourceId:'12',code:'360002026001',year:2026,name:'Não deve ser devolvido'};};
 try{await assert.rejects(handleAmendments(req({},{action:'programDetails',sourceId:'12',code:'360002026001'})),{code:'permission-denied'});}
 finally{programs.transferProgramDetails=original;docs.set('users/admin',user);}
});
test('detalhes não devolvem conteúdo se o vínculo mudar durante a consulta',async()=>{
 const programs=require('../lib/transfer-programs'),original=programs.transferProgramDetails,source=docs.get(catalogue);
 programs.transferProgramDetails=async()=>{docs.set(catalogue,{...source,scope:'retired'});return {sourceId:'12',code:'360002026001',year:2026,name:'Não deve ser devolvido'};};
 try{await assert.rejects(handleAmendments(req({},{action:'programDetails',sourceId:'12',code:'360002026001'})),{code:'permission-denied'});}
 finally{programs.transferProgramDetails=original;docs.set(catalogue,source);}
});
test('programNotificationId mantém a consulta autorizada fora da baseline atual',async()=>{
 const programs=require('../lib/transfer-programs'),original=programs.transferProgramDetails,source=docs.get(catalogue),id='a'.repeat(64),notice=`${root}/programNotifications/${id}`;
 docs.set(catalogue,{...source,rows:[]});docs.set(notice,{scope:'trusted-program-scope',program:source.rows[0]});
 programs.transferProgramDetails=async()=>({sourceId:'12',code:'360002026001',year:2026,name:'Programa autorizado pelo alerta'});
 try{const result=await handleAmendments(req({},{action:'programDetails',sourceId:'12',code:'360002026001',programNotificationId:id}));assert.equal(result.name,'Programa autorizado pelo alerta');}
 finally{programs.transferProgramDetails=original;docs.set(catalogue,source);docs.delete(notice);}
});

test('catálogo reutiliza o gabinete autorizado, sobrepõe configuração e busca e rejeita troca de UF', async t => {
  const programs = require('../lib/transfer-programs');
  const scope = require('../lib/amendment-scope');
  const tenantPath = 'tenants/tenant-a', initial = docs.get(tenantPath);
  let changeState = false, concurrent = false;
  t.mock.method(programs, 'searchTransferPrograms', async (year, states) => {
    assert.equal(year, 2026);
    assert.deepEqual(states, ['RO']);
    await new Promise(resolve => setImmediate(resolve));
    concurrent = reads.includes(root);
    if (changeState) docs.set(tenantPath, {...initial, parliamentarian: {...initial.parliamentarian, uf: 'SP'}});
    return {rows: [], total: 0, page: 1};
  });
  t.mock.method(programs, 'addExplicitProgramMatches', async (rows, year, name) => {
    assert.equal(name, initial.parliamentarian.name);
    return rows;
  });
  t.mock.method(scope, 'clientAuthor', async () => { throw new Error('Fonte opcional ausente'); });
  try {
    reads.length = 0;
    const result = await handleAmendments(req({uf:'SP'}, {action:'programs'}));
    assert.equal(result.uf, 'RO');
    assert.equal(concurrent, true);
    assert.equal(reads.filter(path => path === tenantPath).length, 2, 'autorização inicial e final');
    changeState = true;
    await assert.rejects(handleAmendments(req({}, {action:'programs'})), {code:'aborted'});
  } finally {
    docs.set(tenantPath, initial);
  }
});
