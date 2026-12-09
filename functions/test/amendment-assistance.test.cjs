const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Timestamp,FieldValue}=require('firebase-admin/firestore');
const {amendmentAssistance,assistanceInput,assistancePrompt,parseAssistance}=require('../lib/amendment-assistance');
const amendment='202699990001',stamp=n=>Timestamp.fromMillis(n);
const base=()=>({amendment,active:true,contentHash:'hash-1',updatedAt:stamp(1000),freshnessBySource:{siop:'2026-01-01'},partial:true,row:{amendment,paid:null,rows:[{id:'record-1',source:'siop',amendment,status:'Empenhado',amount:10,detail:'Não comprova crédito em conta.'}]}});
const metadata=()=>({year:2026,authorCode:'9999',schemaVersion:1,sourceStatuses:{siop:'ok',transparencia:'error',fnas:'not_connected'},generatedAt:stamp(1000)});
// Serialized transaction fake with staged writes; integration tests exercise real Firestore separately.
function fixture(){
 const store=new Map([['scope',metadata()],['scope/amendments/'+amendment,base()]]);let queue=Promise.resolve(),time=2000,calls=0;
 const ref=path=>({path,collection:name=>({doc:id=>ref(path+'/'+name+'/'+id)})}),scope=ref('scope'),path='scope/amendments/'+amendment;
 const db={runTransaction:work=>{const pending=queue.then(async()=>{const writes=[];const result=await work({get:async r=>({data:()=>store.get(r.path)}),update:(r,patch)=>writes.push([r.path,patch])});for(const [key,patch]of writes){const next={...store.get(key)};for(const [field,value]of Object.entries(patch)){const [root,child]=field.split('.');if(child){next[root]={...next[root]};if(value instanceof FieldValue&&value.isEqual(FieldValue.delete()))delete next[root][child];else next[root][child]=value;}else next[root]=value;}store.set(key,next);}return result;});queue=pending.catch(()=>{});return pending;}};
 const options={db,scope,year:2026,authorCode:'9999',amendment,kind:'whatToDo',generate:true,now:()=>time,reauthorize:async()=>{},infer:async()=>{calls++;return JSON.stringify({text:'Verifique o registro SIOP; não há comprovação de crédito em conta.',evidenceIds:['e1']});}};
 return {store,path,options,calls:()=>calls,setTime:n=>time=n,data:()=>store.get(path),change:patch=>store.set(path,{...store.get(path),...patch}),run:patch=>amendmentAssistance({...options,...patch})};
}
test('payload estrito: ano, código completo e apenas os dois tipos',()=>{
 assert.deepEqual(assistanceInput({year:2026,amendment,kind:'queryLimits',snapshot:{fake:true}}),{year:2026,amendment,kind:'queryLimits'});
 for(const patch of [{year:'2026'},{year:Infinity},{amendment:'202599990001'},{amendment:'../x'},{kind:'other'}])assert.throws(()=>assistanceInput({year:2026,amendment,kind:'whatToDo',...patch}),{code:'invalid-argument'});
});
test('prompt usa o retrato e cobertura persistidos, sem configurações, e não trunca dados',()=>{
 const d={...base(),encrypted:{secret:'DO-NOT-SEND'},aiAssistance:{fake:true}};
 const p=assistancePrompt(d,metadata(),'queryLimits'),input=JSON.parse(p.messages[1].content);
 assert.equal(input.summary.paid,null);assert.equal(input.sourceStatuses.transparencia,'error');assert.equal(input.sourceStatuses.fnas,'not_connected');assert.equal(input.evidence[0].record.id,'record-1');assert.ok(!JSON.stringify(p).includes('DO-NOT-SEND'));assert.match(p.messages[0].content,/Limites da consulta/);assert.match(p.messages[0].content,/não comprovam crédito em conta/);
 d.row={...d.row,large:'á'.repeat(45000)};assert.throws(()=>assistancePrompt(d,metadata(),'whatToDo'),{code:'resource-exhausted'});
});
test('validação rejeita saída inválida e referências inventadas, sem heurística',()=>{
 for(const raw of ['not json','{}','null',JSON.stringify({text:'',evidenceIds:['e1']}),JSON.stringify({text:'teste',evidenceIds:['inventado']}),JSON.stringify({text:'teste',evidenceIds:[]}),JSON.stringify({text:'x'.repeat(12001),evidenceIds:['e1']})])assert.throws(()=>parseAssistance(raw,['e1']));
 assert.deepEqual(parseAssistance('{"text":" texto ","evidenceIds":["e1"]}',['e1']),{text:'texto',evidenceIds:['e1']});
});
test('leitura não chama IA; geração persiste junto à emenda sem alterar dados; retry reutiliza',async()=>{
 const f=fixture(),before=f.data();assert.equal((await f.run({generate:false})).status,'missing');assert.equal(f.calls(),0);
 const generated=await f.run();assert.equal(generated.status,'ready');assert.equal(generated.assistance.sourceUpdatedAt,new Date(1000).toISOString());assert.deepEqual(generated.assistance.evidence,[{evidenceId:'e1',source:'siop',id:'record-1'}]);
 assert.equal(f.data().row,before.row);assert.equal(f.data().updatedAt,before.updatedAt);assert.equal(f.data().contentHash,before.contentHash);assert.deepEqual(f.data().aiAssistance.whatToDo,generated.assistance);
 assert.deepEqual(await f.run(),generated);assert.deepEqual(await f.run({generate:false}),generated);assert.equal(f.calls(),1);
 const limits=await f.run({kind:'queryLimits'});assert.equal(limits.status,'ready');assert.equal(f.calls(),2);assert.ok(f.data().aiAssistance.whatToDo);assert.ok(f.data().aiAssistance.queryLimits);
});
test('cliques concorrentes compartilham lock; apenas uma chamada ao provedor',async()=>{
 const f=fixture();let release,started;const gate=new Promise(r=>release=r),start=new Promise(r=>started=r);
 const first=f.run({infer:async()=>{started();await gate;return f.options.infer();}});await start;
 const duplicate=await f.run();assert.equal(duplicate.status,'generating');assert.ok(duplicate.retryAfterMs>0);assert.equal((await f.run({generate:false})).status,'generating');release();assert.equal((await first).status,'ready');assert.equal(f.calls(),1);
});
test('updatedAt posterior apaga resultado mesmo com hash igual; ausência não chama IA',async()=>{
 const f=fixture();await f.run();f.change({updatedAt:stamp(3000)});assert.equal((await f.run({generate:false})).status,'missing');assert.equal(f.data().aiAssistance.whatToDo,undefined);assert.equal(f.calls(),1);
});
test('cobertura ou data do escopo invalidam ambos os tipos sem alterar hash/updatedAt da emenda nem gerar no get',async()=>{
 for(const patch of [{sourceStatuses:{...metadata().sourceStatuses,transparencia:'ok'}},{generatedAt:stamp(1500)}]){
  const f=fixture(),before=f.data();
  const old=await f.run();await f.run({kind:'queryLimits'});assert.equal(f.calls(),2);
  f.store.set('scope',{...metadata(),...patch});
  for(const kind of ['whatToDo','queryLimits']){assert.equal((await f.run({kind,generate:false})).status,'missing');assert.equal(f.data().aiAssistance[kind],undefined);}
  assert.equal(f.calls(),2);assert.equal(f.data().contentHash,before.contentHash);assert.equal(f.data().updatedAt,before.updatedAt);
  const regenerated=await f.run();assert.equal(regenerated.status,'ready');assert.notEqual(regenerated.assistance.snapshotFingerprint,old.assistance.snapshotFingerprint);assert.equal(f.calls(),3);
 }
});
test('fingerprint é persistido no lock/resultado; retrato igual e ordem diferente das chaves reutilizam',async()=>{
 const f=fixture();let fingerprint;
 const generated=await f.run({infer:async()=>{fingerprint=f.data().aiAssistanceLocks.whatToDo.snapshotFingerprint;assert.match(fingerprint,/^[a-f0-9]{64}$/);return f.options.infer();}});
 assert.equal(generated.assistance.snapshotFingerprint,fingerprint);
 f.store.set('scope',{...metadata(),sourceStatuses:{fnas:'not_connected',transparencia:'error',siop:'ok'},lastAttemptAt:stamp(5000)});f.setTime(6000);
 assert.deepEqual(await f.run({generate:false}),generated);assert.deepEqual(await f.run(),generated);assert.equal(f.calls(),1);
});
test('resultado legado sem fingerprint é removido pelo get sem chamar IA',async()=>{
 const f=fixture();await f.run();const {snapshotFingerprint:_,...legacy}=f.data().aiAssistance.whatToDo;
 f.change({aiAssistance:{whatToDo:legacy}});assert.equal((await f.run({generate:false})).status,'missing');assert.equal(f.data().aiAssistance.whatToDo,undefined);assert.equal(f.calls(),1);
});
test('mudança apenas no escopo durante inferência impede persistência e libera lock próprio',async()=>{
 for(const patch of [{sourceStatuses:{siop:'error'}},{generatedAt:stamp(1500)},{authorCode:'8888'},null]){
  const f=fixture(),before=f.data();
  const result=await f.run({infer:async()=>{if(patch)f.store.set('scope',{...metadata(),...patch});else f.store.delete('scope');return f.options.infer();}});
  assert.equal(result.status,'obsolete');assert.equal(result.assistance,null);assert.equal(f.data().aiAssistance,undefined);assert.equal(f.data().aiAssistanceLocks.whatToDo,undefined);assert.equal(f.data().contentHash,before.contentHash);assert.equal(f.data().updatedAt,before.updatedAt);
 }
});
test('lock de outra cobertura não bloqueia nova geração nem permite resultado antigo sobrescrevê-la',async()=>{
 const f=fixture();let release,started;const gate=new Promise(r=>release=r),start=new Promise(r=>started=r);
 const old=f.run({infer:async()=>{started();await gate;return f.options.infer();}});await start;
 const oldFingerprint=f.data().aiAssistanceLocks.whatToDo.snapshotFingerprint;
 f.store.set('scope',{...metadata(),sourceStatuses:{siop:'error'}});
 assert.equal((await f.run({generate:false})).status,'missing');assert.equal(f.calls(),0);assert.equal(f.data().aiAssistanceLocks.whatToDo,undefined);
 const fresh=await f.run();assert.equal(fresh.status,'ready');assert.notEqual(fresh.assistance.snapshotFingerprint,oldFingerprint);
 release();assert.equal((await old).status,'obsolete');assert.deepEqual(f.data().aiAssistance.whatToDo,fresh.assistance);
});
test('atualização durante inferência descarta resposta sem alterar a nova versão',async()=>{
 const f=fixture();const result=await f.run({infer:async()=>{f.change({updatedAt:stamp(3000),contentHash:'hash-2'});return f.options.infer();}});
 assert.equal(result.status,'obsolete');assert.equal(result.assistance,null);assert.equal(f.data().aiAssistance?.whatToDo,undefined);assert.equal(f.data().aiAssistanceLocks.whatToDo,undefined);assert.equal(f.data().contentHash,'hash-2');
});
test('desativação ou remoção durante geração não ressuscita a emenda',async()=>{
 for(const remove of [false,true]){const f=fixture();assert.equal((await f.run({infer:async()=>{if(remove)f.store.delete(f.path);else f.change({active:false});return f.options.infer();}})).status,'obsolete');assert.equal(f.data()?.aiAssistance,undefined);}
});
test('lease vencido permite recuperação; dono antigo não sobrescreve novo resultado',async()=>{
 const f=fixture();let release,started;const start=new Promise(r=>started=r),gate=new Promise(r=>release=r);
 const old=f.run({infer:async()=>{started();await gate;return f.options.infer();}});await start;f.setTime(130000);
 const recovered=await f.run();assert.equal(recovered.status,'ready');release();assert.equal((await old).status,'obsolete');assert.deepEqual(f.data().aiAssistance.whatToDo,recovered.assistance);
});
test('falha do provedor ou saída inválida limpa lock e não cria texto de fallback',async()=>{
 for(const infer of [async()=>{throw Error('secret provider response');},async()=>'{"text":"falso","evidenceIds":["other"]}']){const f=fixture();await assert.rejects(f.run({infer}),error=>error.code==='unavailable'&&!error.message.includes('secret'));assert.equal(f.data().aiAssistance,undefined);assert.equal(f.data().aiAssistanceLocks.whatToDo,undefined);assert.equal((await f.run()).status,'ready');}
});
test('revogação durante geração impede persistência e libera lock',async()=>{
 const f=fixture();await assert.rejects(f.run({reauthorize:async()=>{throw Error('revoked');}}),{code:'unavailable'});assert.equal(f.data().aiAssistance,undefined);assert.equal(f.data().aiAssistanceLocks.whatToDo,undefined);
});
test('escopo divergente, documento inativo ou código incorreto bloqueiam IA',async()=>{
 for(const patch of [{authorCode:'8888'},{year:2025},{schemaVersion:0}]){const f=fixture();f.store.set('scope',{...metadata(),...patch});await assert.rejects(f.run(),{code:'failed-precondition'});assert.equal(f.calls(),0);}
 for(const patch of [{active:false},{amendment:'202688880001'},{updatedAt:null}]){const f=fixture();f.change(patch);await assert.rejects(f.run());assert.equal(f.calls(),0);}
});
