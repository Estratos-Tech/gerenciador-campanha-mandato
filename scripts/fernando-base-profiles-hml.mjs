import {createRequire} from 'node:module';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const rootRequire=createRequire(new URL('../package.json',import.meta.url));
const f=createRequire(new URL('../functions/package.json',import.meta.url));
const {MANDATO_PROFILES}=f('./lib/mandato-policy');
const {v2ReadMember,v2ReadProfile,v2PermissionIds,v2NameKey}=f('./lib/mandato-policy-v2');
const {mandatoMigrationDigest:digest}=f('./lib/mandato-migration-v2');
export const PROJECT='campanha-ulissis-lima-hml',TENANT='fernando-maximo-mandato';
export const EXTRA_ID='leitura-matriz-e-menus';
export const EXTRA_PERMISSIONS=['gabinete.perfis.read','politica.estrategias.read','politica.territorio.read'];
const EXTRA_NAME='Leitura da matriz e menus do gabinete';
const authority=m=>({profileIds:m.profileIds,revision:m.revision,policyVersion:m.policyVersion,tenantId:m.tenantId,governanceTenantId:m.governanceTenantId,active:m.active,role:m.role,accessScope:m.accessScope,platformRole:m.platformRole??null});
export function planBaseProfiles({tenant,guard,members,profiles},{baseOnly=false}={}){
 if(tenant?.status!=='active'||tenant.systemMode!=='mandate'||tenant.platformBillingVersion!==undefined||guard?.policyVersion!==2||guard.catalogVersion!==2||guard.state!=='ready'||guard.legacyConverged!==true||guard.managerCount!==1||members.length!==1||profiles.length!==guard.profileCount||profiles.length>=200)throw Error('Recorte administrativo requer revisão.');
 for(const key of ['revision','policyRevision'])if(!Number.isSafeInteger(guard[key])||guard[key]<0||guard[key]>=Number.MAX_SAFE_INTEGER-1)throw Error('Revisão inválida.');
 const member=members[0];v2ReadMember(member.id,member.row,TENANT);
 if(member.row.active!==true||member.row.role!=='admin'||member.row.accessScope!=='full'||member.row.platformRole==='platform_admin'||!member.row.profileIds.includes('gestor_gabinete')||member.row.revision>=Number.MAX_SAFE_INTEGER-1)throw Error('Membro alvo requer revisão.');
 for(const p of profiles)v2ReadProfile(p.id,p.row,TENANT);
 const baseIds=Object.keys(MANDATO_PROFILES).sort();
 if(baseIds.some(id=>!profiles.some(p=>p.id===id))||(!baseOnly&&profiles.some(p=>p.id===EXTRA_ID||p.row.nameKey===v2NameKey(EXTRA_NAME))))throw Error('Perfis base ou nome do complemento requerem revisão.');
 const extra={schemaVersion:2,tenantId:TENANT,name:EXTRA_NAME,nameKey:v2NameKey(EXTRA_NAME),kind:'custom',status:'active',revision:1,permissionIds:v2PermissionIds(EXTRA_PERMISSIONS)};
 v2ReadProfile(EXTRA_ID,extra,TENANT);
 const profileIds=[...new Set([...member.row.profileIds,...baseIds,...(baseOnly?[]:[EXTRA_ID])])].sort();
 const effectivePermissionIds=v2PermissionIds([...new Set([...profiles.filter(p=>profileIds.includes(p.id)).flatMap(p=>p.row.permissionIds),...(baseOnly?[]:extra.permissionIds)])]);
 const delegablePermissionIds=v2PermissionIds(guard.delegablePermissionIds);
 return {createComplement:!baseOnly,sourceHash:digest({tenant,guard,member:[member.id,authority(member.row)],profiles:profiles.map(p=>[p.id,p.row]).sort()}),baseProfileIds:baseIds,profileIds,effectivePermissionIds,delegablePermissionIds,extra,memberRevision:member.row.revision+1,policyRevision:guard.policyRevision+1,guardRevision:guard.revision+1,profileCount:guard.profileCount+(baseOnly?0:1),addedPermissions:effectivePermissionIds.filter(id=>!profiles.filter(p=>member.row.profileIds.includes(p.id)).some(p=>p.row.permissionIds.includes(id)))};
}
export async function main(args=process.argv.slice(2)){
 if(args.length!==1||!['--preview','--apply','--base-only-preview','--base-only-apply'].includes(args[0]))throw Error('Use --preview ou --apply.');
 if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST||[process.env.GCLOUD_PROJECT,process.env.GOOGLE_CLOUD_PROJECT].some(x=>x&&x!==PROJECT))throw Error('Somente HML remoto.');
 process.env.GCLOUD_PROJECT=PROJECT;
 const baseOnly=args[0].startsWith('--base-only-');
 const cli=rootRequire('firebase-tools/lib/auth'),api=rootRequire('firebase-tools/lib/api');const a=cli.getProjectDefaultAccount(process.cwd())||cli.getGlobalDefaultAccount();if(!a?.tokens?.refresh_token)throw Error('Identidade administrativa indisponível.');
 const {Firestore}=f('@google-cloud/firestore'),{Timestamp}=f('firebase-admin/firestore');
 const db=new Firestore({projectId:PROJECT,preferRest:true,credentials:{client_id:api.clientId(),client_secret:api.clientSecret(),refresh_token:a.tokens.refresh_token,type:'authorized_user'}});
 const folder=new URL(baseOnly?'../.local/fernando-base-profiles-only/':'../.local/fernando-base-profiles/',import.meta.url),requestFile=new URL('./request.json',folder),resultFile=new URL('./result.json',folder);
 const operatorHash=createHash('sha256').update(a.user.email).digest('hex');
 try{
  const root=db.doc(`mandatoGovernance/${TENANT}`);
  const read=async tx=>{const [t,g,u,p]=await Promise.all([tx.get(db.doc(`tenants/${TENANT}`)),tx.get(root),tx.get(db.collection('users').where('tenantId','==',TENANT).limit(2)),tx.get(root.collection('profiles').limit(201))]);return {tenant:t.data(),guard:g.data(),members:u.docs.map(d=>({id:d.id,row:d.data()})),profiles:p.docs.map(d=>({id:d.id,row:d.data()}))};};
  if(args[0].endsWith('preview')){
   const plan=await db.runTransaction(async tx=>planBaseProfiles(await read(tx),{baseOnly}),{readOnly:true});
   if(existsSync(requestFile))throw Error('Prévia anterior existe; inspecionar antes de substituir.');
   mkdirSync(folder,{recursive:true,mode:0o700});const request={project:PROJECT,tenant:TENANT,operationId:randomUUID(),operatorHash,sourceHash:plan.sourceHash,profileIds:plan.profileIds,baseProfileIds:plan.baseProfileIds,extraPermissionIds:plan.createComplement?plan.extra.permissionIds:[],addedPermissions:plan.addedPermissions,expectedMemberRevision:plan.memberRevision,expectedPolicyRevision:plan.policyRevision};
   writeFileSync(requestFile,JSON.stringify(request,null,2)+'\n',{mode:0o600});console.log(JSON.stringify({...request,operatorHash:undefined}));return;
  }
  const request=JSON.parse(readFileSync(requestFile));
  if(request.project!==PROJECT||request.tenant!==TENANT||request.operatorHash!==operatorHash||!/^[a-f0-9-]{36}$/.test(request.operationId))throw Error('Pedido divergente.');
  const result=await db.runTransaction(async tx=>{
   const operation=root.collection('administrativeAccessChanges').doc(request.operationId),saved=(await tx.get(operation)).data();
   const data=await read(tx);
   if(saved){if(saved.operatorHash!==operatorHash||saved.sourceHash!==request.sourceHash||saved.memberAuthorityHash!==digest(authority(data.members[0]?.row??{}))||saved.targetPolicyRevision!==data.guard.policyRevision)throw Error('Operação existente requer inspeção.');return saved.summary;}
   const plan=planBaseProfiles(data,{baseOnly});if(plan.sourceHash!==request.sourceHash||digest(plan.profileIds)!==digest(request.profileIds)||digest(plan.createComplement?plan.extra.permissionIds:[])!==digest(request.extraPermissionIds))throw Error('Prévia mudou; nenhuma escrita aplicada.');
   const nameRef=root.collection('profileNames').doc(digest(plan.extra.nameKey));if(plan.createComplement&&(await tx.get(nameRef)).exists)throw Error('Nome já reservado.');
   const now=Timestamp.now(),member=data.members[0],targetMember={...member.row,profileIds:plan.profileIds,revision:plan.memberRevision};
   v2ReadMember(member.id,targetMember,TENANT);
   const summary={project:PROJECT,tenant:TENANT,state:'applied',operationId:request.operationId,baseProfileIds:plan.baseProfileIds,profileIds:plan.profileIds,effectivePermissionIds:plan.effectivePermissionIds,memberRevision:plan.memberRevision,policyRevision:plan.policyRevision,profileCount:plan.profileCount};
   if(plan.createComplement){tx.create(root.collection('profiles').doc(EXTRA_ID),{...plan.extra,createdAt:now,updatedAt:now});tx.create(nameRef,{profileId:EXTRA_ID});}
   tx.update(db.doc(`users/${member.id}`),{profileIds:plan.profileIds,revision:plan.memberRevision});
   tx.update(root,{revision:plan.guardRevision,policyRevision:plan.policyRevision,profileCount:plan.profileCount,delegablePermissionIds:plan.delegablePermissionIds});
   tx.create(operation,{schemaVersion:1,operatorHash,sourceHash:plan.sourceHash,memberUid:member.id,memberBefore:authority(member.row),guardBefore:data.guard,memberAuthorityHash:digest(authority(targetMember)),targetPolicyRevision:plan.policyRevision,summary,createdAt:now});
   tx.create(root.collection('v2Audit').doc(digest(['adminBaseProfiles',request.operationId])),{action:'administrativeBaseProfileAssignment',operatorHash,operationId:request.operationId,profileIds:plan.profileIds,policyRevision:plan.policyRevision,createdAt:now});return summary;
  });
  writeFileSync(resultFile,JSON.stringify(result,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(result));
 }finally{await db.terminate();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.code??e.message);process.exitCode=1;});
