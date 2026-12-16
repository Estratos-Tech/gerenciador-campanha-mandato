// Scoped C02 v1 reconciliation. Does not activate v2 or team management.
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const rootRequire=createRequire(new URL('../package.json',import.meta.url));
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,refreshToken,deleteApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');

const {resolveMandatoPolicy,assertMandatoGovernanceReady,assertMandatoAction}=require('./lib/mandato-policy');
const projectId='campanha-ulissis-lima-hml';
const tenantId='fernando-maximo-mandato';
const email='contato@medinhouse.com';
const profileIds=['assessor_orcamento','gestor_gabinete'];
export function validateSource(members,tenant,guard,uid){
  if(tenant?.status!=='active'||tenant.systemMode!=='mandate')throw Error('Gabinete indisponível.');
  if(guard)throw Error('Governança já existe; reconciliação recusada.');
  if(members.length!==1||members[0].id!==uid)throw Error('Inventário diverge do administrador único autorizado.');
  const row=members[0].data;
  if(row.tenantId!==tenantId||row.active!==true||row.role!=='admin'||row.accessScope!=='full'||row.onboardingOnly===true)throw Error('Perfil de origem incompatível.');
  if(['policyVersion','revision','profileIds','governanceTenantId'].some(k=>Object.hasOwn(row,k)))throw Error('Origem já possui campos C02; revisar em vez de sobrescrever.');
}
export async function main(args=process.argv.slice(2)){
  if(args.length>1||args.some(x=>x!=='--apply'))throw Error('Uso: node scripts/reconcile-single-admin-hml.mjs [--apply]');
  if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Somente HML remoto.');
  for(const p of [process.env.GCLOUD_PROJECT,process.env.GOOGLE_CLOUD_PROJECT])if(p&&p!==projectId)throw Error('Projeto divergente.');
  const cli=rootRequire('firebase-tools/lib/auth'),api=rootRequire('firebase-tools/lib/api');
  const account=cli.getProjectDefaultAccount(process.cwd())||cli.getGlobalDefaultAccount();
  if(!account?.tokens?.refresh_token)throw Error('Execute npm run firebase:login.');
  const app=initializeApp({projectId,credential:refreshToken({client_id:api.clientId(),client_secret:api.clientSecret(),refresh_token:account.tokens.refresh_token,type:'authorized_user'})},'scoped-hml-reconciliation');
  try{
    const user=await getAuth(app).getUserByEmail(email);if(user.disabled)throw Error('Conta desativada.');
    cli.setRefreshToken(account.tokens.refresh_token);
    const getToken=()=>rootRequire('firebase-tools/lib/apiv2').getAccessToken();
    const base=`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
    async function request(url,body){const res=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${await getToken()}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});if(res.status===404)return null;const data=await res.json();if(!res.ok)throw Error(`Firestore HTTP ${res.status}: ${data.error?.message||'erro'}`);return data;}
    const decode=v=>'stringValue'in v?v.stringValue:'integerValue'in v?Number(v.integerValue):'booleanValue'in v?v.booleanValue:'nullValue'in v?null:'arrayValue'in v?(v.arrayValue.values||[]).map(decode):'mapValue'in v?Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decode(x)])):v.timestampValue;
    const encode=v=>v===null?{nullValue:null}:typeof v==='string'?{stringValue:v}:typeof v==='number'?{integerValue:String(v)}:typeof v==='boolean'?{booleanValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(encode)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]))}};
    const ref=path=>({path,collection:name=>({doc:id=>ref(`${path}/${name}/${id}`)})});
    const db={doc:ref,collection:name=>({where:(field,op,value)=>({query:{from:[{collectionId:name}],where:{fieldFilter:{field:{fieldPath:field},op:'EQUAL',value:encode(value)}}}})}),runTransaction:async fn=>{
      const {transaction}=await request(`${base}:beginTransaction`,{options:{readWrite:{}}});const writes=[];
      const snapshot=d=>({id:d?.name?.split('/').at(-1),updateTime:d?.updateTime,data:()=>d?Object.fromEntries(Object.entries(d.fields||{}).map(([k,v])=>[k,decode(v)])):undefined});
      const tx={get:async r=>r.query?{docs:(await request(`${base}:runQuery`,{structuredQuery:r.query,transaction})).filter(x=>x.document).map(x=>snapshot(x.document))}:snapshot(await request(`${base}/${r.path}?transaction=${encodeURIComponent(transaction)}`)),create:(r,data)=>writes.push({update:{name:`projects/${projectId}/databases/(default)/documents/${r.path}`,fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,encode(v)]))},currentDocument:{exists:false}}),update:(r,data)=>writes.push({update:{name:`projects/${projectId}/databases/(default)/documents/${r.path}`,fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,encode(v)]))},updateMask:{fieldPaths:Object.keys(data)},currentDocument:{exists:true}})};
      try{const result=await fn(tx);if(writes.length)await request(`${base}:commit`,{transaction,writes});else await request(`${base}:rollback`,{transaction});return result;}catch(e){await request(`${base}:rollback`,{transaction}).catch(()=>{});throw e;}
    }};
    const root=db.doc(`mandatoGovernance/${tenantId}`),member=db.doc(`users/${user.uid}`);
    const operationId=randomUUID();
    const result=await db.runTransaction(async tx=>{
      const [t,g,m]=await Promise.all([tx.get(db.doc(`tenants/${tenantId}`)),tx.get(root),tx.get(db.collection('users').where('tenantId','==',tenantId))]);
      const rows=m.docs.map(d=>({id:d.id,data:d.data()}));validateSource(rows,t.data(),g.data(),user.uid);
      const patch={policyVersion:1,revision:1,profileIds};
      const guard={policyVersion:1,state:'ready',managerCount:1,revision:1};
      const actor=resolveMandatoPolicy(user.uid,{...rows[0].data,...patch},tenantId,t.data());
      assertMandatoGovernanceReady(guard);assertMandatoAction(actor,'orcamento.emendas.read',tenantId);
      if(args.includes('--apply')){
        tx.create(root.collection('reconciliations').doc(operationId),{schemaVersion:1,state:'applied',actor:account.user?.email||'firebase-cli',memberUid:user.uid,sourceAuthority:{policyVersionPresent:false,revisionPresent:false,profileIdsPresent:false,governanceTenantIdPresent:false},targetAuthority:patch,sourceMemberUpdateTime:m.docs[0].updateTime,createdAt:new Date().toISOString(),recovery:'Restore absent source authority fields and remove guard only after verifying unchanged target revisions and inventory.'});
        tx.create(root,{...guard,reconciliationId:operationId});tx.update(member,patch);
      }
      return {projectId,tenantId,memberCount:1,profileIds,operationId,applied:args.includes('--apply')};
    });
    console.log(JSON.stringify(result,null,2));
  }finally{await deleteApp(app);}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1;});
