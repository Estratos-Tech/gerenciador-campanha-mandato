#!/usr/bin/env node

import {createHmac,randomBytes} from 'node:crypto';
import {createReadStream,createWriteStream,existsSync} from 'node:fs';
import {mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {basename,resolve} from 'node:path';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';

const rootRequire=createRequire(new URL('../package.json',import.meta.url));
const functionsRequire=createRequire(new URL('../functions/package.json',import.meta.url));
const {applicationDefault,deleteApp,initializeApp,refreshToken}=functionsRequire('firebase-admin/app');
const {getAuth}=functionsRequire('firebase-admin/auth');
const {GeoPoint,Timestamp,getFirestore}=functionsRequire('firebase-admin/firestore');

const SNAPSHOT_VERSION=1;
const DEFAULT_PROJECT='campanha-ulissis-lima';
const DEFAULT_LOCAL_PROJECT='demo-campanha-local';
const DEFAULT_OUTPUT='.local/firebase-prod-sanitized';
const DEFAULT_LEAN_OUTPUT='.local/firebase-prod-lean';
const DEFAULT_PASSWORD='Demo@123456';
const AGENDA_ROOT_COLLECTIONS=['events','people','sources'];
const TARGET_ROOT_COLLECTIONS=new Set(['tenants','users','sources','people','groups','engagements','events','communityNotes','campaignExpenses','fuelEntries','campaignVehicles','financeContractors','financeDuplicateReviews','financeSettings','music_event_candidates','music_venues','sunday_mass_schedules','sunday_mobilizations','weekday_mass_schedules','assistant_notifications','communication_campaigns','amendmentMonitors','legislativeResearchClients','reimbursementClients','campaignAiProfiles','campaignStrategies','candidateAiChats','strategyOverviewAiChats','complianceCnpjQueries','complianceCnpjLatest','whatsappAssistantContacts','instagramFollowerSnapshots','instagramStoryMedia','tseRaResults2026']);
const TENANT_KEYED_ROOTS=new Set(['amendmentMonitors','legislativeResearchClients','reimbursementClients','campaignAiProfiles','candidateAiChats','strategyOverviewAiChats']);
const EXCLUDED_CHILD_COLLECTIONS=new Set(['rawPayloads','connectorRuns','attachment']);
const SECRET_KEY=/authorization|cookie|token|secret|password|senha|certificate|certificado|private.?key|api.?key|access.?key|credential|credencial|webhook.?secret|encrypted|ciphertext|refresh.?token|client.?secret/i;
const CPF_CNPJ_KEY=/cpf|cnpj|tax.?id|documento.?fiscal/i;
const PHONE_KEY=/phone|telefone|celular|whatsapp|mobile/i;
const EMAIL_KEY=/e-?mail/i;
const ADDRESS_KEY=/address|endereco|logradouro|cep|postal|bairro|complemento/i;
const BANK_KEY=/agencia|conta.?bancaria|pix.?key|chave.?pix|bank.?account|routing/i;
const CONTENT_KEY=/message|mensagem|transcript|transcricao|prompt|answer|resposta|conteudo|content|attachment|anexo|audio|caption/i;
const PERSONAL_COLLECTIONS=new Set(['users','people','sources','financeContractors','whatsappAssistantContacts','assistant_notifications','publicCompletionSessions','reimbursementClients']);
const NAME_KEY=/^(?:name|nome|displayName|actorName|createdByName|updatedByName|personName|supplier|owner|driver)$/i;

function parseArgs(argv){
  const positional=[],options={};
  for(const arg of argv){
    if(arg.startsWith('--')){const [key,...parts]=arg.slice(2).split('=');options[key]=parts.length?parts.join('='):true;}
    else positional.push(arg);
  }
  return {mode:positional[0]||'help',options};
}

function help(){
  console.log(`Uso:
  node scripts/firebase-prod-snapshot.mjs export --project=${DEFAULT_PROJECT} --out=${DEFAULT_OUTPUT}
  node scripts/firebase-prod-snapshot.mjs export --project=${DEFAULT_PROJECT} --parliamentarian="Dr. Fernando Máximo" --out=.local/firebase-dr-fernando-sanitized
  node scripts/firebase-prod-snapshot.mjs agenda-export --project=PROJETO_FIREBASE --out=.local/stitch-agenda-sanitized
  node scripts/firebase-prod-snapshot.mjs lean --snapshot=${DEFAULT_OUTPUT} --out=${DEFAULT_LEAN_OUTPUT} --year=2026
  node scripts/firebase-prod-snapshot.mjs lean --snapshot=.local/firebase-dr-fernando-sanitized --out=.local/firebase-dr-fernando-lean --year=2026 --programs-from-emulator
  node scripts/firebase-prod-snapshot.mjs import --snapshot=${DEFAULT_OUTPUT}

Variáveis locais:
  DEV_SNAPSHOT_PASSWORD  senha comum criada somente no Auth Emulator

O export preserva UID e e-mail de login, mas nunca copia senha ou hash de senha.
O agenda-export lê apenas Firestore e grava indicadores mínimos de events, people e sources, sem Auth ou IDs reais.
O modo lean só aceita um snapshot já sanitizado e pode ler a baseline de programas do emulador local.`);
}

function assertSafeOutput(directory){
  const absolute=resolve(directory),allowed=resolve('.local');
  if(absolute!==allowed&&!absolute.startsWith(`${allowed}\\`)&&!absolute.startsWith(`${allowed}/`))throw new Error('O snapshot deve ficar dentro de .local/.');
  return absolute;
}

function assertLocalHost(host,label){
  const hostname=String(host||'').split(':')[0].replace(/^\[|\]$/g,'');
  if(!['127.0.0.1','localhost','::1'].includes(hostname))throw new Error(`${label} deve apontar para um emulador local; recebido: ${host||'(vazio)'}.`);
}

function stableToken(secret,value,prefix,length=12){return `${prefix}${createHmac('sha256',secret).update(String(value)).digest('hex').slice(0,length)}`;}
function digitsFrom(secret,value,length){
  const hex=createHmac('sha256',secret).update(String(value)).digest('hex');
  return Array.from({length},(_,index)=>String(parseInt(hex[index%hex.length],16)%10)).join('');
}
function checkDigit(base,weights){const total=[...base].reduce((sum,digit,index)=>sum+Number(digit)*weights[index],0),rest=total%11;return rest<2?0:11-rest;}
function fakeCpf(secret,value){const base=digitsFrom(secret,`cpf:${value}`,9),d1=checkDigit(base,[10,9,8,7,6,5,4,3,2]),d2=checkDigit(`${base}${d1}`,[11,10,9,8,7,6,5,4,3,2]);return `${base}${d1}${d2}`;}
function fakeCnpj(secret,value){const base=digitsFrom(secret,`cnpj:${value}`,12),d1=checkDigit(base,[5,4,3,2,9,8,7,6,5,4,3,2]),d2=checkDigit(`${base}${d1}`,[6,5,4,3,2,9,8,7,6,5,4,3,2]);return `${base}${d1}${d2}`;}
function formatLike(original,digits,kind){
  if(!/[./-]/.test(String(original)))return digits;
  return kind==='cpf'?digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4'):digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');
}
function replaceDocuments(secret,value){
  return String(value)
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g,match=>formatLike(match,fakeCnpj(secret,match),'cnpj'))
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,match=>formatLike(match,fakeCpf(secret,match),'cpf'));
}
function fakeEmail(secret,value){return `dev+${stableToken(secret,value,'',14)}@example.invalid`;}
function fakePhone(secret,value){const suffix=digitsFrom(secret,`phone:${value}`,8);return `+55 61 9${suffix.slice(0,4)}-${suffix.slice(4)}`;}

function firestoreMarker(value){
  if(value instanceof Timestamp||value?.constructor?.name==='Timestamp')return {__snapshotType:'timestamp',value:value.toDate().toISOString()};
  if(value instanceof GeoPoint||value?.constructor?.name==='GeoPoint')return {__snapshotType:'geopoint',latitude:value.latitude,longitude:value.longitude};
  if(value?.constructor?.name==='Bytes'||value?.constructor?.name==='ByteString'||Buffer.isBuffer(value)||value instanceof Uint8Array)return {__snapshotType:'bytes-redacted',length:value.length??value.toBuffer?.().length??0};
  if(value?.constructor?.name==='DocumentReference'&&typeof value.path==='string')return {__snapshotType:'reference',path:value.path};
  return null;
}

export function createSanitizer({loginEmailsByUid=new Map(),secret=randomBytes(32)}={}){
  function sanitize(value,context){
    if(value===null||value===undefined)return value;
    const marker=firestoreMarker(value);if(marker)return marker;
    if(Array.isArray(value))return value.map((item,index)=>sanitize(item,{...context,key:`${context.key||'item'}[${index}]`}));
    if(typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,sanitize(item,{...context,key})]));
    const key=String(context.key||''),rootCollection=String(context.path||'').split('/')[0];
    if(SECRET_KEY.test(key))return null;
    if(typeof value==='string'&&CPF_CNPJ_KEY.test(key)){
      const digits=value.replace(/\D/g,'');
      if(digits.length===11)return formatLike(value,fakeCpf(secret,value),'cpf');
      if(digits.length===14)return formatLike(value,fakeCnpj(secret,value),'cnpj');
      return stableToken(secret,value,'DOC-');
    }
    if(typeof value==='string'&&PHONE_KEY.test(key))return fakePhone(secret,value);
    if(typeof value==='string'&&EMAIL_KEY.test(key)){
      const uid=context.path?.match(/^users\/([^/]+)$/)?.[1],login=uid&&loginEmailsByUid.get(uid);
      if(login&&login.toLowerCase()===value.toLowerCase())return value;
      return fakeEmail(secret,value);
    }
    if(typeof value==='string'&&ADDRESS_KEY.test(key))return `Endereço sanitizado ${stableToken(secret,value,'',8)}`;
    if(typeof value==='string'&&BANK_KEY.test(key))return stableToken(secret,value,'BANK-');
    if(typeof value==='string'&&CONTENT_KEY.test(key))return `[CONTEÚDO SANITIZADO ${stableToken(secret,value,'',8)}]`;
    if(typeof value==='string'&&PERSONAL_COLLECTIONS.has(rootCollection)&&NAME_KEY.test(key))return `Pessoa Dev ${stableToken(secret,value,'',8)}`;
    if(typeof value==='string'){
      const documents=replaceDocuments(secret,value);
      return documents.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,email=>fakeEmail(secret,email));
    }
    return value;
  }
  return sanitize;
}

async function firebaseCliCredential(projectId){
  const firebaseAuth=rootRequire('firebase-tools/lib/auth');
  const firebaseApi=rootRequire('firebase-tools/lib/api');
  const firebaseApiV2=rootRequire('firebase-tools/lib/apiv2');
  const account=firebaseAuth.getProjectDefaultAccount(process.cwd())||firebaseAuth.getGlobalDefaultAccount();
  if(!account?.tokens?.refresh_token)throw new Error('Firebase CLI não autenticada. Execute firebase login --no-localhost.');
  const clientId=firebaseApi.clientId(),clientSecret=firebaseApi.clientSecret(),token=account.tokens.refresh_token;
  firebaseAuth.setRefreshToken(token);
  let accessToken;
  return {
    admin:refreshToken({client_id:clientId,client_secret:clientSecret,refresh_token:token,type:'authorized_user'}),
    firestore:{kind:'rest',projectId,getAccessToken:async()=>accessToken||(accessToken=await firebaseApiV2.getAccessToken())},
  };
}

async function productionClients(projectId,authMode){
  if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)throw new Error('Remova variáveis de emulador antes de exportar produção.');
  if(authMode==='adc'){
    const app=initializeApp({projectId,credential:applicationDefault()},`snapshot-export-${Date.now()}`);
    return {app,db:getFirestore(app)};
  }
  const credential=await firebaseCliCredential(projectId);
  const app=initializeApp({projectId,credential:credential.admin},`snapshot-export-${Date.now()}`);
  return {app,db:credential.firestore};
}

async function writeLine(stream,value){if(!stream.write(`${JSON.stringify(value)}\n`))await once(stream,'drain');}

async function exportAuth(auth,stream,allowedUids=null){
  const emails=new Map(),users=[];let pageToken;
  do{
    const page=await auth.listUsers(1000,pageToken);pageToken=page.pageToken;
    for(const user of page.users){
      if(allowedUids&&!allowedUids.has(user.uid))continue;
      if(user.email)emails.set(user.uid,user.email);
      users.push(user);
    }
  }while(pageToken);
  const sanitize=createSanitizer({loginEmailsByUid:emails});
  for(const user of users){
    await writeLine(stream,{uid:user.uid,email:user.email||null,emailVerified:user.emailVerified===true,disabled:user.disabled===true,displayName:user.displayName?sanitize(user.displayName,{path:`users/${user.uid}`,key:'displayName'}):null,phoneNumber:user.phoneNumber?sanitize(user.phoneNumber,{path:`users/${user.uid}`,key:'phone'}):null,customClaims:sanitize(user.customClaims||{},{path:`users/${user.uid}`,key:'customClaims'})});
  }
  return {emails,count:users.length};
}

async function exportFirestore(db,stream,sanitize){
  let count=0;
  async function visitCollection(collection){
    for await(const doc of collection.stream()){
      await writeLine(stream,{path:doc.ref.path,data:sanitize(doc.data(),{path:doc.ref.path,key:'document'})});count++;
      for(const child of await doc.ref.listCollections())await visitCollection(child);
    }
  }
  for(const collection of await db.listCollections())await visitCollection(collection);
  return count;
}

function decodeRestValue(value){
  if('nullValue' in value)return null;
  if('booleanValue' in value)return value.booleanValue;
  if('integerValue' in value){const number=Number(value.integerValue);return Number.isSafeInteger(number)?number:{__snapshotType:'integer',value:value.integerValue};}
  if('doubleValue' in value)return typeof value.doubleValue==='number'?value.doubleValue:{__snapshotType:'double',value:String(value.doubleValue)};
  if('timestampValue' in value)return {__snapshotType:'timestamp',value:value.timestampValue};
  if('stringValue' in value)return value.stringValue;
  if('bytesValue' in value)return {__snapshotType:'bytes-redacted',length:Math.floor(String(value.bytesValue).length*3/4)};
  if('referenceValue' in value)return {__snapshotType:'reference',path:String(value.referenceValue).split('/documents/')[1]};
  if('geoPointValue' in value)return {__snapshotType:'geopoint',latitude:value.geoPointValue.latitude,longitude:value.geoPointValue.longitude};
  if('arrayValue' in value)return (value.arrayValue.values||[]).map(decodeRestValue);
  if('mapValue' in value)return Object.fromEntries(Object.entries(value.mapValue.fields||{}).map(([key,item])=>[key,decodeRestValue(item)]));
  throw new Error('Tipo de valor do Firestore não reconhecido.');
}

async function firestoreRestRequest(source,url,init={}){
  const response=await fetch(url,{...init,headers:{Authorization:`Bearer ${await source.getAccessToken()}`,'content-type':'application/json',...init.headers}});
  const body=await response.json();
  if(!response.ok)throw new Error(body.error?.message||`HTTP ${response.status}`);
  return body;
}

async function listRestDocuments(source,parent,collectionId){
  const rows=[];let pageToken;
  do{
    const url=new URL(`https://firestore.googleapis.com/v1/${parent}/${encodeURIComponent(collectionId)}`);url.searchParams.set('pageSize','1000');if(pageToken)url.searchParams.set('pageToken',pageToken);
    const body=await firestoreRestRequest(source,url);rows.push(...(body.documents||[]));pageToken=body.nextPageToken;
  }while(pageToken);
  return rows;
}

function restDocumentData(document){return Object.fromEntries(Object.entries(document.fields||{}).map(([key,value])=>[key,decodeRestValue(value)]));}
function normalized(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function documentId(document){return decodeURIComponent(String(document.name).split('/').at(-1)||'');}

async function resolveTenantTarget(source,search){
  const root=`projects/${source.projectId}/databases/(default)/documents`,needle=normalized(search);
  if(needle.length<5)throw new Error('Informe um nome de parlamentar mais específico.');
  const tenants=(await listRestDocuments(source,root,'tenants')).map(document=>({document,data:restDocumentData(document)}));
  const matches=tenants.filter(({data})=>[data.parliamentarian?.name,data.clientName,data.branding?.displayName].some(value=>normalized(value).includes(needle)));
  if(matches.length!==1)throw new Error(`A busca do parlamentar encontrou ${matches.length} tenants; informe um nome único.`);
  const selected=matches[0],tenantId=documentId(selected.document);
  const users=(await listRestDocuments(source,root,'users')).map(document=>({document,data:restDocumentData(document)})).filter(({data})=>data.tenantId===tenantId);
  if(!users.length)throw new Error('O tenant selecionado não possui usuários vinculados.');
  return {tenantId,userUids:new Set(users.map(({document})=>documentId(document))),candidateNumber:String(selected.data.tseCandidateNumber||selected.data.branding?.candidateNumber||''),officeCode:String(selected.data.tseOfficeCode||''),label:String(selected.data.parliamentarian?.name||selected.data.clientName||search)};
}

function targetRootDocument(collectionId,document,data,target){
  const id=documentId(document);
  if(collectionId==='tenants')return id===target.tenantId;
  if(collectionId==='users')return target.userUids.has(id);
  if(collectionId==='tseRaResults2026')return !!target.candidateNumber&&String(data.candidateNumber||'')===target.candidateNumber&&(!target.officeCode||String(data.officeCode||'')===target.officeCode);
  return data.tenantId===target.tenantId||(TENANT_KEYED_ROOTS.has(collectionId)&&id===target.tenantId);
}

function safeTargetData(data,path,sanitize){
  const result=sanitize(data,{path,key:'document'});
  if(/^amendmentMonitors\/[^/]+$/.test(path))return {...result,encrypted:null,enabled:false};
  if(/^whatsappAssistantContacts\/[^/]+$/.test(path))return {...result,enabled:false};
  return result;
}

async function exportFirestoreRest(source,stream,sanitize){
  const root=`projects/${source.projectId}/databases/(default)/documents`;let count=0,collections=0;
  async function listCollectionIds(parent){
    const ids=[];let pageToken;
    do{
      const body=await firestoreRestRequest(source,`https://firestore.googleapis.com/v1/${parent}:listCollectionIds`,{method:'POST',body:JSON.stringify({pageSize:1000,...(pageToken&&{pageToken})})});
      ids.push(...(body.collectionIds||[]));pageToken=body.nextPageToken;
    }while(pageToken);
    return ids;
  }
  async function visitCollection(parent,collectionId){
    let pageToken;
    do{
      const url=new URL(`https://firestore.googleapis.com/v1/${parent}/${encodeURIComponent(collectionId)}`);url.searchParams.set('pageSize','1000');if(pageToken)url.searchParams.set('pageToken',pageToken);
      const body=await firestoreRestRequest(source,url);
      const documents=body.documents||[];
      if(collections===0&&count===0)console.log(`Firestore: primeira página recebida com ${documents.length} documentos.`);
      for(const document of documents){
        const path=String(document.name).split('/documents/')[1];
        const data=Object.fromEntries(Object.entries(document.fields||{}).map(([key,value])=>[key,decodeRestValue(value)]));
        await writeLine(stream,{path,data:sanitize(data,{path,key:'document'})});count++;
      }
      for(let index=0;index<documents.length;index+=20){
        const batch=documents.slice(index,index+20);
        const children=await Promise.all(batch.map(async document=>({parent:document.name,ids:await listCollectionIds(document.name)})));
        for(const child of children)for(const id of child.ids)await visitCollection(child.parent,id);
      }
      pageToken=body.nextPageToken;
    }while(pageToken);
    collections++;if(collections%10===0)console.log(`Exportação em andamento: ${collections} coleções; ${count} documentos.`);
  }
  const rootCollections=await listCollectionIds(root);console.log(`Firestore: ${rootCollections.length} coleções raiz encontradas.`);
  for(const collectionId of rootCollections)await visitCollection(root,collectionId);
  return count;
}

async function exportTenantFirestoreRest(source,stream,sanitize,target){
  const root=`projects/${source.projectId}/databases/(default)/documents`;let count=0,collections=0;
  async function listCollectionIds(parent){
    const ids=[];let pageToken;
    do{const body=await firestoreRestRequest(source,`https://firestore.googleapis.com/v1/${parent}:listCollectionIds`,{method:'POST',body:JSON.stringify({pageSize:1000,...(pageToken&&{pageToken})})});ids.push(...(body.collectionIds||[]));pageToken=body.nextPageToken;}while(pageToken);
    return ids;
  }
  async function visitCollection(parent,collectionId,includeAll){
    if(includeAll&&EXCLUDED_CHILD_COLLECTIONS.has(collectionId))return;
    const candidates=await listRestDocuments(source,parent,collectionId);
    const documents=includeAll?candidates:candidates.filter(document=>targetRootDocument(collectionId,document,restDocumentData(document),target));
    for(const document of documents){
      const path=String(document.name).split('/documents/')[1],data=restDocumentData(document);
      await writeLine(stream,{path,data:safeTargetData(data,path,sanitize)});count++;
    }
    for(let index=0;index<documents.length;index+=20){
      const batch=documents.slice(index,index+20);
      const children=await Promise.all(batch.map(async document=>({parent:document.name,ids:await listCollectionIds(document.name)})));
      for(const child of children)for(const id of child.ids)await visitCollection(child.parent,id,true);
    }
    collections++;if(collections%10===0)console.log(`Recorte em andamento: ${collections} coleções; ${count} documentos.`);
  }
  const available=await listCollectionIds(root),selected=available.filter(id=>TARGET_ROOT_COLLECTIONS.has(id));
  console.log(`Recorte do tenant: ${selected.length} coleções raiz funcionais.`);
  for(const collectionId of selected)await visitCollection(root,collectionId,false);
  return count;
}

async function exportSnapshot(options){
  const project=String(options.project||DEFAULT_PROJECT),output=assertSafeOutput(String(options.out||DEFAULT_OUTPUT)),force=options.force===true||options.force==='true';
  if(project===DEFAULT_LOCAL_PROJECT||project.startsWith('demo-'))throw new Error('Informe explicitamente o projeto de produção em --project.');
  if(existsSync(output)){if(!force)throw new Error(`Snapshot já existe em ${output}. Use --force para substituir.`);await rm(output,{recursive:true,force:true});}
  await mkdir(output,{recursive:true});
  const {app,db}=await productionClients(project,String(options.auth||'firebase-cli'));
  const targetName=typeof options.parliamentarian==='string'?options.parliamentarian.trim():'';
  const target=targetName?(db.kind==='rest'?await resolveTenantTarget(db,targetName):null):null;
  if(targetName&&!target)throw new Error('O recorte por parlamentar requer autenticação pelo Firebase CLI.');
  const authStream=createWriteStream(resolve(output,'auth.ndjson'),{encoding:'utf8'}),firestoreStream=createWriteStream(resolve(output,'firestore.ndjson'),{encoding:'utf8'});
  try{
    let authResult;
    try{authResult=await exportAuth(getAuth(app),authStream,target?.userUids||null);}catch(error){throw new Error(`falha ao ler Firebase Auth: ${error instanceof Error?error.message:String(error)}`);}
    const {emails,count:authUsers}=authResult;authStream.end();await once(authStream,'finish');
    const sanitizer=createSanitizer({loginEmailsByUid:emails});
    let documents;
    try{documents=target?await exportTenantFirestoreRest(db,firestoreStream,sanitizer,target):db.kind==='rest'?await exportFirestoreRest(db,firestoreStream,sanitizer):await exportFirestore(db,firestoreStream,sanitizer);}catch(error){
      const code=error&&typeof error==='object'&&'code' in error?` [${String(error.code)}]`:'';
      const details=error&&typeof error==='object'&&'details' in error&&error.details?` (${String(error.details)})`:'';
      throw new Error(`falha ao ler Firestore${code}: ${error instanceof Error?error.message:String(error)}${details}`);
    }
    firestoreStream.end();await once(firestoreStream,'finish');
    const manifest={version:SNAPSHOT_VERSION,createdAt:new Date().toISOString(),sourceProject:project,documents,authUsers,target:target?{kind:'tenant',tenantId:target.tenantId,label:target.label}:null,policy:{preserveAuthUid:true,preserveLoginEmail:true,preservePasswords:false,sanitized:true,externalIntegrationsDisabled:!!target,rawPayloadsExcluded:!!target,attachmentsExcluded:!!target}};
    await writeFile(resolve(output,'manifest.json'),`${JSON.stringify(manifest,null,2)}\n`,'utf8');
    console.log(`Snapshot sanitizado criado em ${output}.`);console.log(`Documentos: ${documents}; usuários de login: ${authUsers}.`);
  }catch(error){authStream.destroy();firestoreStream.destroy();await rm(output,{recursive:true,force:true});throw error;}
  finally{await deleteApp(app);}
}

/** Minimal audit row: no document IDs, names, addresses, coordinates or free text leave this process. */
export function agendaAuditRow(collectionId,data,index,secret){
  const path=`${collectionId}/${index}`;
  if(collectionId!=='events')return {path,data:{}};
  const address=value=>typeof value==='string'&&value.trim()?stableToken(secret,value,'LOC-',24):null;
  const latitude=data.latitude,longitude=data.longitude,hasLatitude=latitude!=null,hasLongitude=longitude!=null;
  const validPoint=hasLatitude&&hasLongitude&&typeof latitude==='number'&&Number.isFinite(latitude)&&latitude>=-90&&latitude<=90&&
    typeof longitude==='number'&&Number.isFinite(longitude)&&longitude>=-180&&longitude<=180;
  return {path,data:{
    tenantId:typeof data.tenantId==='string'&&data.tenantId.trim()?'present':null,
    startsAt:data.startsAt?.__snapshotType==='timestamp'&&Number.isFinite(Date.parse(data.startsAt.value))
      ?{__snapshotType:'timestamp',value:'2026-01-01T00:00:00.000Z'}:null,
    address:address(data.address),churchAddress:address(data.churchAddress),
    churchCommunityId:data.churchCommunityId?'present':null,
    latitude:hasLatitude?(validPoint||!hasLongitude?0:999):null,
    longitude:hasLongitude?(validPoint||!hasLatitude?0:999):null,
  }};
}

/** Read-only root collection export for the legacy Agenda audit, including rows without tenantId. */
async function exportAgendaSnapshot(options){
  const project=String(options.project||''),output=assertSafeOutput(String(options.out||'.local/stitch-agenda-sanitized'));
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)||project===DEFAULT_LOCAL_PROJECT||project.startsWith('demo-'))
    throw new Error('Informe um ID de projeto Firebase válido em --project.');
  if(existsSync(output))throw new Error(`Snapshot já existe em ${output}. Escolha outra pasta de saída.`);
  await mkdir(output,{recursive:true});
  let app,stream;
  try{
    const clients=await productionClients(project,'firebase-cli');app=clients.app;
    const source=clients.db;
    if(source.kind!=='rest')throw new Error('O recorte da Agenda exige autenticação pelo Firebase CLI.');
    stream=createWriteStream(resolve(output,'firestore.ndjson'),{encoding:'utf8'});
    const secret=randomBytes(32),root=`projects/${project}/databases/(default)/documents`,collectionCounts={};
    for(const collectionId of AGENDA_ROOT_COLLECTIONS){
      let count=0,pageToken;
      do{
        const url=new URL(`https://firestore.googleapis.com/v1/${root}/${collectionId}`);
        url.searchParams.set('pageSize','1000');if(pageToken)url.searchParams.set('pageToken',pageToken);
        const body=await firestoreRestRequest(source,url);
        for(const document of body.documents||[]){
          await writeLine(stream,agendaAuditRow(collectionId,restDocumentData(document),count+1,secret));count++;
        }
        pageToken=body.nextPageToken;
      }while(pageToken);
      collectionCounts[collectionId]=count;
    }
    stream.end();await once(stream,'finish');
    const documents=Object.values(collectionCounts).reduce((sum,count)=>sum+count,0);
    const manifest={version:SNAPSHOT_VERSION,createdAt:new Date().toISOString(),sourceProject:project,documents,authUsers:0,
      collectionCounts,policy:{sanitized:true,agendaOnly:true,preserveAuthUid:false,preserveLoginEmail:false,preservePasswords:false}};
    await writeFile(resolve(output,'manifest.json'),`${JSON.stringify(manifest,null,2)}\n`,'utf8');
    console.log(`Recorte sanitizado da Agenda criado em ${output}.`);
    console.log(JSON.stringify({sourceProject:project,collectionCounts}));
  }catch(error){stream?.destroy();await rm(output,{recursive:true,force:true});throw error;}
  finally{if(app)await deleteApp(app);}
}

function decodeValue(value,db){
  if(Array.isArray(value))return value.map(item=>decodeValue(item,db));
  if(value&&typeof value==='object'){
    if(value.__snapshotType==='timestamp')return Timestamp.fromDate(new Date(value.value));
    if(value.__snapshotType==='geopoint')return new GeoPoint(value.latitude,value.longitude);
    if(value.__snapshotType==='reference')return db.doc(value.path);
    if(value.__snapshotType==='bytes-redacted')return Buffer.alloc(0);
    if(value.__snapshotType==='integer')return BigInt(value.value);
    if(value.__snapshotType==='double')return value.value==='NaN'?NaN:value.value==='Infinity'?Infinity:value.value==='-Infinity'?-Infinity:Number(value.value);
    return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,decodeValue(item,db)]));
  }
  return value;
}

async function* readNdjson(path){
  const input=createInterface({input:createReadStream(path,{encoding:'utf8'}),crlfDelay:Infinity});
  for await(const line of input){if(line.trim())yield JSON.parse(line);}
}

function positiveInteger(value,fallback){
  const parsed=Number(value);
  return Number.isSafeInteger(parsed)&&parsed>=0?parsed:fallback;
}

function comparableDate(value){
  const raw=value?.__snapshotType==='timestamp'?value.value:value;
  if(typeof raw!=='string'&&typeof raw!=='number')return 0;
  const parsed=Date.parse(String(raw));
  return Number.isFinite(parsed)?parsed:0;
}

function rowTime(row,fields=['createdAt','updatedAt','checkedAt','successAt','publicationDate','startDate','endDate']){
  for(const field of fields){const value=comparableDate(row?.data?.[field]??row?.[field]);if(value)return value;}
  return 0;
}

function newestFirst(left,right){return rowTime(right)-rowTime(left)||String(left.path||left.id||'').localeCompare(String(right.path||right.id||''),'pt-BR');}

function sampleGrouped(rows,limit,group){
  if(limit<=0)return [];
  const sorted=[...rows].sort(newestFirst),selected=[],seenRows=new Set(),seenGroups=new Set();
  for(const row of sorted){
    const key=String(group(row)||'sem-grupo');
    if(seenGroups.has(key))continue;
    selected.push(row);seenRows.add(row);seenGroups.add(key);
    if(selected.length===limit)return selected;
  }
  for(const row of sorted){
    if(seenRows.has(row))continue;
    selected.push(row);
    if(selected.length===limit)break;
  }
  return selected;
}

export function selectOpenPrograms(programs){
  return (Array.isArray(programs)?programs:[]).filter(program=>program?.status==='open'||program?.status==='closing');
}

function snapshotEncoded(value){
  if(value===null||value===undefined)return value;
  const marker=firestoreMarker(value);if(marker)return marker;
  if(Array.isArray(value))return value.map(snapshotEncoded);
  if(typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,snapshotEncoded(item)]));
  return value;
}

export function buildLeanFirestoreRows(rows,{tenantId,year=2026,notificationLimit=40,paymentDateLimit=12,researchLimit=2,programNotificationLimit=20,programBaseline=null}={}){
  if(!tenantId)throw new Error('O seed lean exige um tenant alvo.');
  const normalizedYear=positiveInteger(year,new Date().getFullYear());
  const rootRows=[],sourceRows=[],notifications=[],paymentDates=[],researches=[],programNotifications=[];
  for(const row of Array.isArray(rows)?rows:[]){
    const parts=String(row.path||'').split('/');
    if(parts.length===2){
      if(row.path===`amendmentMonitors/${tenantId}`&&Array.isArray(row.data?.activeScopes)){
        rootRows.push({...row,data:{...row.data,activeScopes:row.data.activeScopes.filter(scope=>Number(scope?.year)===normalizedYear)}});
      }else rootRows.push(row);
      continue;
    }
    if(parts[0]==='amendmentMonitors'&&parts[1]===tenantId&&parts[2]==='sources'){
      if(Number(row.data?.year)===normalizedYear||parts[3]==='programas-transferegov')sourceRows.push(row);
      continue;
    }
    if(parts[0]==='amendmentMonitors'&&parts[1]===tenantId&&parts[2]==='notifications'){notifications.push(row);continue;}
    if(parts[0]==='amendmentMonitors'&&parts[1]===tenantId&&parts[2]==='paymentDates'){paymentDates.push(row);continue;}
    if(parts[0]==='amendmentMonitors'&&parts[1]===tenantId&&parts[2]==='programNotifications'){programNotifications.push(row);continue;}
    if(parts[0]==='legislativeResearchClients'&&parts[1]===tenantId&&parts[2]==='searches')researches.push(row);
  }

  const programPath=`amendmentMonitors/${tenantId}/sources/programas-transferegov`;
  const baseline=programBaseline||sourceRows.find(row=>row.path===programPath)||null;
  const withoutPrograms=sourceRows.filter(row=>row.path!==programPath);
  if(baseline){
    const originalRows=Array.isArray(baseline.data?.rows)?baseline.data.rows:[],openRows=selectOpenPrograms(originalRows);
    withoutPrograms.push({...baseline,path:programPath,data:{...baseline.data,rows:openRows,catalogCount:baseline.data?.catalogCount||originalRows.length,message:`${openRows.length} programas com prazo aberto na baseline automática.`,seedLean:{originalRows:originalRows.length,retainedRows:openRows.length,rule:'all-open'}}});
    const monitorIndex=rootRows.findIndex(row=>row.path===`amendmentMonitors/${tenantId}`);
    if(monitorIndex>=0&&baseline.data?.scope)rootRows[monitorIndex]={...rootRows[monitorIndex],data:{...rootRows[monitorIndex].data,programScope:baseline.data.scope}};
  }

  const selected=[
    ...rootRows,
    ...withoutPrograms,
    ...sampleGrouped(notifications,positiveInteger(notificationLimit,40),row=>row.data?.source||row.data?.row?.source),
    ...sampleGrouped(paymentDates,positiveInteger(paymentDateLimit,12),row=>row.data?.source||row.data?.row?.source),
    ...sampleGrouped(programNotifications,positiveInteger(programNotificationLimit,20),row=>row.data?.status||row.data?.row?.status),
    ...sampleGrouped(researches,positiveInteger(researchLimit,2),row=>row.data?.type||row.data?.source),
  ];
  return selected.sort((left,right)=>left.path.localeCompare(right.path,'pt-BR'));
}

async function localProgramBaseline(options,tenantId){
  if(options['programs-from-emulator']!==true&&options['programs-from-emulator']!=='true')return null;
  const firestoreHost=process.env.FIRESTORE_EMULATOR_HOST||'127.0.0.1:8080';
  assertLocalHost(firestoreHost,'Firestore');process.env.FIRESTORE_EMULATOR_HOST=firestoreHost;
  const project=String(options.project||DEFAULT_LOCAL_PROJECT);
  if(!project.startsWith('demo-'))throw new Error('A baseline de programas deve vir de um projeto local demo-.');
  const app=initializeApp({projectId:project},`snapshot-lean-programs-${Date.now()}`);
  try{
    const path=`amendmentMonitors/${tenantId}/sources/programas-transferegov`,snapshot=await getFirestore(app).doc(path).get();
    if(!snapshot.exists)throw new Error('A baseline local de programas não existe. Use “Consultar agora” antes de gerar o seed lean.');
    return {path,data:snapshotEncoded(snapshot.data())};
  }finally{await deleteApp(app);}
}

async function createLeanSnapshot(options){
  const source=assertSafeOutput(String(options.snapshot||DEFAULT_OUTPUT)),output=assertSafeOutput(String(options.out||DEFAULT_LEAN_OUTPUT));
  if(source===output)throw new Error('O seed lean deve usar um diretório diferente do snapshot de origem.');
  const manifest=JSON.parse(await readFile(resolve(source,'manifest.json'),'utf8'));
  if(manifest.version!==SNAPSHOT_VERSION||manifest.policy?.sanitized!==true||manifest.policy?.agendaOnly===true)throw new Error('A origem do seed lean deve ser um snapshot sanitizado completo e compatível.');
  const tenantId=String(options.tenant||manifest.target?.tenantId||'');
  if(!tenantId)throw new Error('O snapshot não informa o tenant; use --tenant=<id>.');
  const force=options.force===true||options.force==='true';
  if(existsSync(output)){if(!force)throw new Error(`Seed lean já existe em ${output}. Use --force para substituir.`);await rm(output,{recursive:true,force:true});}
  await mkdir(output,{recursive:true});
  try{
    const rows=[];for await(const row of readNdjson(resolve(source,'firestore.ndjson')))rows.push(row);
    const baseline=await localProgramBaseline(options,tenantId);
    const settings={
      tenantId,
      year:positiveInteger(options.year,new Date().getFullYear()),
      notificationLimit:positiveInteger(options.notifications,40),
      paymentDateLimit:positiveInteger(options['payment-dates'],12),
      researchLimit:positiveInteger(options.researches,2),
      programNotificationLimit:positiveInteger(options['program-notifications'],20),
      programBaseline:baseline,
    };
    const selected=buildLeanFirestoreRows(rows,settings),firestoreStream=createWriteStream(resolve(output,'firestore.ndjson'),{encoding:'utf8'});
    for(const row of selected)await writeLine(firestoreStream,row);
    firestoreStream.end();await once(firestoreStream,'finish');
    await writeFile(resolve(output,'auth.ndjson'),await readFile(resolve(source,'auth.ndjson')));
    const leanManifest={
      ...manifest,
      createdAt:new Date().toISOString(),
      documents:selected.length,
      policy:{...manifest.policy,leanSeed:true,derivedFromSanitizedSnapshot:true,externalIntegrationsDisabled:true},
      lean:{source:basename(source),year:settings.year,notifications:settings.notificationLimit,paymentDates:settings.paymentDateLimit,researches:settings.researchLimit,programNotifications:settings.programNotificationLimit,programs:'all-open',programBaseline:baseline?'firestore-emulator':'snapshot'},
    };
    await writeFile(resolve(output,'manifest.json'),`${JSON.stringify(leanManifest,null,2)}\n`,'utf8');
    console.log(`Seed lean criado em ${output}.`);console.log(`Documentos: ${selected.length}; ano operacional: ${settings.year}; programas: ${selected.find(row=>row.path.endsWith('/sources/programas-transferegov'))?.data?.rows?.length||0}.`);
  }catch(error){await rm(output,{recursive:true,force:true});throw error;}
}

async function clearEmulator(db){for(const collection of await db.listCollections())await db.recursiveDelete(collection);}

async function clearAuthEmulator(authHost,project){
  const response=await fetch(`http://${authHost}/emulator/v1/projects/${encodeURIComponent(project)}/accounts`,{method:'DELETE'});
  if(!response.ok)throw new Error(`Não foi possível limpar o Auth Emulator (${response.status}).`);
}

async function importSnapshot(options){
  const snapshot=assertSafeOutput(String(options.snapshot||DEFAULT_OUTPUT)),manifest=JSON.parse(await readFile(resolve(snapshot,'manifest.json'),'utf8'));
  if(manifest.version!==SNAPSHOT_VERSION||manifest.policy?.sanitized!==true||manifest.policy?.agendaOnly===true)throw new Error('Snapshot ausente, incompatível, somente de auditoria ou não sanitizado.');
  const firestoreHost=process.env.FIRESTORE_EMULATOR_HOST||'127.0.0.1:8080',authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST||'127.0.0.1:9099';
  assertLocalHost(firestoreHost,'Firestore');assertLocalHost(authHost,'Auth');
  process.env.FIRESTORE_EMULATOR_HOST=firestoreHost;process.env.FIREBASE_AUTH_EMULATOR_HOST=authHost;
  const project=String(options.project||DEFAULT_LOCAL_PROJECT);if(!project.startsWith('demo-'))throw new Error('O projeto de importação deve começar com demo-.');
  const app=initializeApp({projectId:project},`snapshot-import-${Date.now()}`),db=getFirestore(app),auth=getAuth(app),password=process.env.DEV_SNAPSHOT_PASSWORD||DEFAULT_PASSWORD;
  try{
    await Promise.all([clearEmulator(db),clearAuthEmulator(authHost,project)]);
    let documents=0;const writer=db.bulkWriter();
    for await(const row of readNdjson(resolve(snapshot,'firestore.ndjson'))){writer.set(db.doc(row.path),decodeValue(row.data,db));documents++;}
    await writer.close();
    let authUsers=0;
    for await(const user of readNdjson(resolve(snapshot,'auth.ndjson'))){
      const values={email:user.email||undefined,emailVerified:user.emailVerified===true,disabled:user.disabled===true,displayName:user.displayName||undefined,phoneNumber:user.phoneNumber||undefined,password};
      try{await auth.updateUser(user.uid,values);}catch(error){if(error?.code!=='auth/user-not-found')throw error;await auth.createUser({uid:user.uid,...values});}
      if(user.customClaims&&Object.keys(user.customClaims).length)await auth.setCustomUserClaims(user.uid,user.customClaims);authUsers++;
    }
    console.log(`Snapshot importado somente nos emuladores ${firestoreHost} e ${authHost}.`);console.log(`Documentos: ${documents}; usuários: ${authUsers}.`);console.log(`Senha local comum: ${password===DEFAULT_PASSWORD?DEFAULT_PASSWORD:'definida por DEV_SNAPSHOT_PASSWORD'}.`);
  }finally{await deleteApp(app);}
}

async function main(){
  const {mode,options}=parseArgs(process.argv.slice(2));
  if(mode==='export')return exportSnapshot(options);
  if(mode==='agenda-export')return exportAgendaSnapshot(options);
  if(mode==='lean')return createLeanSnapshot(options);
  if(mode==='import')return importSnapshot(options);
  help();if(mode!=='help')process.exitCode=2;
}

const invoked=process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href;
if(invoked)main().catch(error=>{console.error(`Falha no snapshot: ${error instanceof Error?error.message:String(error)}`);process.exitCode=1;});
