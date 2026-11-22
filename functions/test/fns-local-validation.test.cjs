const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {createFnsLocalValidationServer,LOCAL_FNS_PATH,LOCAL_FNS_PROJECT,localFnsRuntimeAllowed}=require('../lib/fns-local-validation');
const {capturePublicSourcePayload}=require('../lib/amendments-core');
const {normalizeFnsProposal}=require('../lib/amendments-fns');
const fixture=require('./fixtures/fns-public-proposal.json');
const token='firebase-test-token-not-a-real-token';
const code='202643600007',tenantId='tenant-a';
const doc=values=>({fields:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,typeof v==='boolean'?{booleanValue:v}:{stringValue:v}]))});
const profile=()=>doc({active:true,role:'admin',tenantId,accessScope:'full'});
const tenant=()=>({...doc({status:'active',systemMode:'mandate'}),fields:{...doc({status:'active',systemMode:'mandate'}).fields,parliamentarian:{mapValue:doc({budgetAuthorCode:'4360'})}}});
const input={tenantId,amendment:code,beneficiary:fixture.cnpj};
async function harness(t,overrides={}){
 const reads=[];let collections=0,identities=0,currentProfile=profile(),currentTenant=tenant();
 const deps={verifyToken:async supplied=>{identities++;assert.equal(supplied,token);return {uid:'user-a',aud:LOCAL_FNS_PROJECT,iss:`https://securetoken.google.com/${LOCAL_FNS_PROJECT}`};},readDocument:async(path,supplied)=>{assert.equal(supplied,token);reads.push(path);return path.startsWith('users/')?currentProfile:currentTenant;},collect:async(code,year,cnpj)=>{collections++;capturePublicSourcePayload('https://consultafns.saude.gov.br/recursos/proposta/obter-proposta?nuProposta='+fixture.nuProposta,JSON.stringify({resultado:fixture}));return normalizeFnsProposal(fixture,code,year,cnpj);},...overrides};
 const server=createFnsLocalValidationServer(deps);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 const request=(method='POST',value=input,headers={},path=LOCAL_FNS_PATH+'/proposals')=>new Promise((resolve,reject)=>{
  const data=value===null?'':JSON.stringify(value);
  const req=http.request({host:'127.0.0.1',port:server.address().port,path,method,headers:{Origin:'http://127.0.0.1:5173',Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(data),...headers}},res=>{let text='';res.on('data',chunk=>text+=chunk);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,data:text?JSON.parse(text):null}));});req.on('error',reject);req.end(data);
 });
 return {request,reads,get collections(){return collections;},get identities(){return identities;},setProfile:value=>{currentProfile=value;},setTenant:value=>{currentTenant=value;}};
}

test('API FNS local tem preflight restrito, saúde de homologação e nenhuma rota de callable',async t=>{
 const h=await harness(t);
 const preflight=await h.request('OPTIONS',null,{'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'});
 assert.equal(preflight.status,204);assert.equal(preflight.headers['access-control-allow-origin'],'http://127.0.0.1:5173');
 const health=await h.request('GET',null,{},LOCAL_FNS_PATH+'/health');assert.equal(health.data.projectId,LOCAL_FNS_PROJECT);assert.equal(health.data.readOnly,true);
 assert.equal((await h.request('OPTIONS',null,{'Access-Control-Request-Method':'POST'},'/createPerson')).status,404);
 assert.equal((await h.request('POST',input,{},'/manageAmendments')).status,404);
 const foreign=await h.request('POST',input,{Origin:'https://evil.example'});assert.equal(foreign.status,403);assert.equal(foreign.headers['access-control-allow-origin'],undefined);
 assert.equal((await h.request('POST',input,{Host:'evil.example'})).status,403);
 assert.equal(h.identities,0);assert.equal(h.reads.length,0);assert.equal(h.collections,0);
});

test('API FNS local preserva indicação, evidência e timestamps; cache revalida perfil e tenant',async t=>{
 const h=await harness(t),first=await h.request();assert.equal(first.status,200);
 assert.equal(first.data.rows.length,1);assert.equal(first.data.rows[0].amount,100);assert.equal(first.data.rows[0].payment,false);assert.equal(first.data.coverage,'partial');
 assert.match(first.data.inputOrigin,/não consultada no SIOP/);assert.equal(first.data.provenance.length,1);assert.ok(first.data.provenance[0].capturedAt);assert.match(first.data.provenance[0].payloadHash,/^[a-f0-9]{64}$/);
 const hit=await h.request();assert.equal(hit.data.cacheHit,true);assert.equal(hit.data.generatedAt,first.data.generatedAt);assert.equal(h.collections,1);assert.equal(h.reads.length,4);
 assert.ok(!JSON.stringify(hit.data).includes(token));
 h.setProfile(doc({active:false,role:'admin',tenantId}));assert.equal((await h.request()).status,403);assert.equal(h.collections,1);
});

test('API FNS local nega outro tenant, papel territorial, cliente inativo e autor divergente antes do portal',async t=>{
 const h=await harness(t);
 assert.equal((await h.request('POST',{...input,tenantId:'tenant-b'})).status,403);assert.deepEqual(h.reads,['users/user-a']);
 h.setProfile(doc({active:true,role:'admin',tenantId,accessScope:'territory_agenda'}));assert.equal((await h.request()).status,403);
 h.setProfile(profile());h.setTenant(doc({status:'paused',systemMode:'mandate'}));assert.equal((await h.request()).status,403);
 h.setTenant(tenant());assert.equal((await h.request('POST',{...input,amendment:'202699990007'})).status,403);
 h.setTenant(doc({status:'active',systemMode:'mandate'}));assert.equal((await h.request()).status,412);assert.equal(h.collections,0);
});

test('API FNS local rejeita token de produção e entradas inválidas; não envia credencial ao coletor',async t=>{
 const prod=await harness(t,{verifyToken:async()=>({uid:'user-a',aud:'campanha-ulissis-lima',iss:'https://securetoken.google.com/campanha-ulissis-lima'})});
 assert.equal((await prod.request()).status,401);assert.equal(prod.reads.length,0);
 const h=await harness(t);
 assert.equal((await h.request('POST',input,{Authorization:''})).status,401);
 assert.equal((await h.request('POST',{...input,endpoint:'https://evil.example'})).status,400);
 assert.equal((await h.request('POST',{...input,amendment:'43600007'})).status,400);
 assert.equal((await h.request('POST',{...input,beneficiary:'123'})).status,400);
 assert.equal((await h.request('POST',{...input,extra:'x'.repeat(5000)})).status,413);
 assert.equal(h.reads.length,0);assert.equal(h.collections,0);
 assert.equal(localFnsRuntimeAllowed({GCLOUD_PROJECT:'campanha-ulissis-lima'}),false);assert.equal(localFnsRuntimeAllowed({FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080'}),false);assert.equal(localFnsRuntimeAllowed({GCLOUD_PROJECT:LOCAL_FNS_PROJECT}),true);
});

test('API FNS local conserva falha de fonte como erro, sem resposta vazia ou pagamento falso',async t=>{
 const h=await harness(t,{collect:async()=>{throw Error('Falha de fonte com dados que não devem vazar');}});
 const result=await h.request();assert.equal(result.status,502);assert.equal(result.data.rows,undefined);assert.ok(!JSON.stringify(result.data).includes('dados que não devem vazar'));
});

test('cache FNS local não atravessa tenant e uma segunda coleta simultânea é recusada',async t=>{
 const h=await harness(t);await h.request();
 h.setProfile(doc({active:true,role:'admin',tenantId:'tenant-b',accessScope:'full'}));
 const other=await h.request('POST',{...input,tenantId:'tenant-b'});assert.equal(other.status,200);assert.equal(other.data.cacheHit,false);assert.equal(h.collections,2);
 assert.equal((await h.request()).status,403);
 let finish,started;const collecting=new Promise(resolve=>{started=resolve;});
 const concurrent=await harness(t,{collect:async()=>{started();return await new Promise(resolve=>{finish=resolve;});}});
 const pending=concurrent.request();await collecting;
 assert.equal((await concurrent.request()).status,409);finish([]);assert.equal((await pending).status,200);
});
