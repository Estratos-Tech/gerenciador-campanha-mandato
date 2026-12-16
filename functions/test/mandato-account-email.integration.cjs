const {test,after}=require('node:test');const assert=require('node:assert/strict');const {randomUUID,randomBytes}=require('node:crypto');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180'||process.env.GCLOUD_PROJECT!=='demo-campanha-bb')throw Error('Somente emulador demo local.');
const {initializeApp}=require('firebase-admin/app');const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const db=getFirestore(initializeApp({projectId:'demo-campanha-bb'},'email-'+randomUUID()));after(()=>db.terminate());
const {handleMandatoAccountEmail:handle}=require('../lib/mandato-account-email');
const {emailDeliveryId,recoverEmailHistory}=require('../lib/platform-email-history');
function fixture(){const uid=randomUUID(),calls=[],user={uid,email:'owner@example.invalid',emailVerified:false,disabled:false};let at=Date.now();
 const options={key:Buffer.alloc(32,2).toString('base64'),recipientKey:randomBytes(32),origins:['http://127.0.0.1:5173'],now:()=>at,
 getUser:async()=>user,generateLink:async(email,url)=>{calls.push({email,url});return 'https://example.invalid/__/auth/action?mode=verifyEmail&oobCode='+randomUUID();},
 deliver:async(email,subject,html)=>{calls.push({email,subject,html});return 'synthetic-provider-id';}};
 const q={version:1,action:'sendVerification',operationId:randomUUID(),origin:'http://127.0.0.1:5173'};
 return {uid,user,calls,options,q,call:(request=q)=>handle(db,uid,request,options),advance:()=>{at+=61_000;}};
}
test('confirmação própria não exige gabinete, gera link no servidor e não duplica em concorrência',async()=>{
 const f=fixture();const result=await Promise.all([f.call(),f.call()]);assert.ok(result.some(r=>r.deliveryState==='accepted'));assert.equal(f.calls.length,2);
 assert.equal(f.calls[0].email,f.user.email);assert.equal(f.calls[0].url,'http://127.0.0.1:5173/ativar-mandato');
 assert.ok(f.calls[1].html.includes('SEGURANÇA DA CONTA'));assert.ok(f.calls[1].html.includes('Confirmar meu e-mail'));
 assert.equal((await f.call()).deliveryState,'accepted');assert.equal(f.calls.length,2);
 const id=emailDeliveryId(`account_verification:${f.uid}:${f.q.operationId}`),row=(await db.doc(`platformEmailDeliveries/${id}`).get()).data();
 assert.equal(row.tenantId,null);assert.equal(row.status,'accepted');const raw=JSON.stringify(row);assert.ok(!raw.includes(f.user.email));assert.ok(!raw.includes('oobCode'));
 const receipt=await f.call({version:1,action:'inspectOperation',operationId:f.q.operationId});assert.equal(receipt.deliveryState,'accepted');
 await assert.rejects(f.call({...f.q,operationId:randomUUID()}),e=>e.code==='resource-exhausted');
});
test('não aceita destinatário/tenant injetados, origem externa ou conta desativada',async()=>{
 const f=fixture();for(const injected of [{recipient:'other@example.invalid'},{tenantId:'other'},{origin:'https://external.invalid'},{returnPath:'https://external.invalid'},{action:['sendVerification']}])await assert.rejects(f.call({...f.q,...injected}),e=>e.code==='invalid-argument');
 await assert.rejects(handle(db,undefined,f.q,f.options),e=>e.code==='unauthenticated');
 f.user.disabled=true;await assert.rejects(f.call(),e=>e.code==='permission-denied');assert.equal(f.calls.length,0);
});
test('confirmação iniciada no perfil retorna ao perfil sem aceitar caminho arbitrário',async()=>{
 const f=fixture();await f.call({...f.q,returnPath:'/meu-perfil'});
 assert.equal(f.calls[0].url,'http://127.0.0.1:5173/meu-perfil');
 await assert.rejects(f.call({...f.q,returnPath:'/ativar-mandato'}),e=>e.code==='invalid-argument');
});
test('conta já verificada não dispara e-mail; falha/timeout mantêm recibo sem reenvio automático',async()=>{
 const f=fixture();f.user.emailVerified=true;assert.equal((await f.call()).alreadyVerified,true);assert.equal(f.calls.length,0);
 f.user.emailVerified=false;f.options.deliver=async()=>{throw Error('SMTP timeout com dado que não pode ser exposto');};
 assert.equal((await f.call()).deliveryState,'delivery_unknown');assert.equal((await f.call()).deliveryState,'delivery_unknown');assert.equal(f.calls.length,1);
 const serialized=JSON.stringify((await db.doc(`platformEmailDeliveries/${emailDeliveryId(`account_verification:${f.uid}:${f.q.operationId}`)}`).get()).data());assert.ok(!serialized.includes('dado que'));
 const g=fixture();g.options.generateLink=async()=>{throw Error('Firebase indisponível');};assert.equal((await g.call()).deliveryState,'failed');assert.equal(g.calls.length,0);
});
test('associação ao gabinete só decorre de vínculo persistido íntegro',async()=>{
 const f=fixture(),tenantId=randomUUID();await db.doc(`users/${f.uid}`).set({active:true,tenantId,governanceTenantId:tenantId});await db.doc(`mandatoActivation/v1/bindings/${f.uid}`).set({tenantId});await db.doc(`tenants/${tenantId}`).set({status:'active'});
 await f.call();const row=await db.doc(`platformEmailDeliveries/${emailDeliveryId(`account_verification:${f.uid}:${f.q.operationId}`)}`).get();assert.equal(row.get('tenantId'),tenantId);
});
test('recuperação de processamento vencido marca resultado incerto sem enviar mensagens',async()=>{
 const f=fixture(),id=emailDeliveryId(randomUUID());await db.doc(`platformEmailDeliveries/${id}`).set({status:'sending',leaseUntil:Timestamp.fromMillis(Date.now()-10000)});
 await recoverEmailHistory(db);assert.equal((await db.doc(`platformEmailDeliveries/${id}`).get()).get('status'),'delivery_unknown');assert.equal(f.calls.length,0);
});

test('convite associa somente o destinatário correspondente e não concede vínculo de aplicação',async()=>{
 const {createHash,createHmac}=require('node:crypto');
 const f=fixture(),tenantId=randomUUID(),token=randomBytes(32).toString('base64url');
 const tokenHash=createHash('sha256').update(JSON.stringify(token)).digest('hex');
 const recipientHash=createHmac('sha256',f.options.recipientKey).update(JSON.stringify(['deployment.recipient.v1',f.user.email])).digest('hex');
 await db.doc(`tenants/${tenantId}`).set({status:'onboarding'});
 await db.doc(`mandatoBillingAgreements/${tenantId}`).set({invitation:{state:'pending',tokenHash,revision:1,expiresAt:Date.now()+60000,recipientHash}});
 await db.doc(`mandatoDeploymentTokens/${tokenHash}`).set({tenantId,revision:1});
 await f.call({...f.q,invitationToken:token});
 assert.equal((await db.doc(`platformEmailDeliveries/${emailDeliveryId(`account_verification:${f.uid}:${f.q.operationId}`)}`).get()).get('tenantId'),tenantId);
 assert.equal((await db.doc(`users/${f.uid}`).get()).exists,false);
 const g=fixture();g.options.recipientKey=f.options.recipientKey;g.user.email='different@example.invalid';
 await g.call({...g.q,invitationToken:token});
 assert.equal((await db.doc(`platformEmailDeliveries/${emailDeliveryId(`account_verification:${g.uid}:${g.q.operationId}`)}`).get()).get('tenantId'),null);
});
