import {PaymentDateCache} from './amendment-payments';
import {executionDocument} from './amendment-documents';
import { collectiveSearch, collectiveMonitor, collectiveDocuments, collectiveDocumentDetail } from './amendments-collective';
import { authorCatalog, unifiedSearch, unifiedDetails } from './amendments-unified';
import { clientMandates, clientAuthor, assertClientAmendment, Identity } from './amendment-scope';
import { legislativeEvidence } from './amendment-legislative';
import { amendmentVotes } from './amendment-votes';
import { createCipheriv, createDecipheriv, randomBytes, createHash, randomUUID } from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { siopCredentials, json, browseAmendments, changes, siop, transferegov, transparencia, MonitorConfig, AmendmentRow, Source, normalize } from './amendments-core';
import { matchTransferPrograms, programChanges, searchTransferPrograms, transferPrograms } from './transfer-programs';
if (!getApps().length) initializeApp();
const db=getFirestore(), master=defineSecret('BB_BANK_CONFIG_KEY');
const options={region:'southamerica-east1', serviceAccount:'firebase-adminsdk-fbsvc@campanha-ulissis-lima.iam.gserviceaccount.com', secrets:[master], timeoutSeconds:540, memory:'512MiB' as const};
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function seal(value: MonitorConfig, tenant:string) {
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',Buffer.from(master.value(),'base64'),iv);cipher.setAAD(Buffer.from(`amendments:${tenant}`));
  return {iv:iv.toString('base64'),ciphertext:Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]).toString('base64'),...{tag:cipher.getAuthTag().toString('base64')}};
}
function unseal(value:any, tenant:string): MonitorConfig {
  const d=createDecipheriv('aes-256-gcm',Buffer.from(master.value(),'base64'),Buffer.from(value.iv,'base64'));d.setAAD(Buffer.from(`amendments:${tenant}`));d.setAuthTag(Buffer.from(value.tag,'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(value.ciphertext,'base64')),d.final()]).toString());
}
function root(tenant:string){return db.collection('amendmentMonitors').doc(tenant);}
function paymentDateCache(tenant:string,config:MonitorConfig):PaymentDateCache {
  const ref=(code:string)=>root(tenant).collection('paymentDates').doc(digest([config.name,config.year,config.authorCode,config.portalKey||'',code]));
  return {read:async code=>(await ref(code).get()).data()?.summary,write:async(code,summary)=>{await ref(code).set({amendment:code,year:config.year,source:'transparencia',summary});}};
}
async function programUf(tenant:string) {
  const data=(await db.collection('tenants').doc(tenant).get()).data();
  const uf=String(data?.parliamentarian?.uf||data?.tseUf||'').toUpperCase();
  if(!/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(uf))throw new Error('UF do parlamentar não está configurada no cliente.');
  return uf;
}
async function identity(tenant:string):Promise<Identity> {
 const data=(await db.collection('tenants').doc(tenant).get()).data();
 if(!data?.parliamentarian)throw new HttpsError('failed-precondition','Selecione o parlamentar no cadastro do cliente.');
 return data.parliamentarian;
}
async function scopedAuthor(tenant:string,year:number) {
 try{return await clientAuthor(await identity(tenant),year);}catch(e){throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Parlamentar não confirmado.');}
}
async function authorize(req:CallableRequest) {
  if (!req.auth) throw new HttpsError('unauthenticated','Entre no sistema.');
  const p=(await db.collection('users').doc(req.auth.uid).get()).data();
  const tenant=String(req.data?.tenantId || '');
  if(!/^[\w-]{1,100}$/.test(tenant)||!p?.active||p.role!=='admin'||p.accessScope==='territory_agenda')throw new HttpsError('permission-denied','Acesso restrito ao administrador do mandato.');
  if(p.platformRole!=='platform_admin' && req.auth.token.email!=='gabrielols381@gmail.com' && p.tenantId!==tenant)throw new HttpsError('permission-denied','Cliente não autorizado.');
  const t=(await db.collection('tenants').doc(tenant).get()).data();
  if(t?.status!=='active')throw new HttpsError('failed-precondition','Disponível para clientes ativos.');
  return tenant;
}
async function state(tenant:string) {
  const doc=await root(tenant).get(), raw=doc.data();
  const config=raw?.encrypted ? unseal(raw.encrypted,tenant) : null;
  const owner=await identity(tenant);
  const belongs=config&&(owner.budgetAuthorCode?config.authorCode===owner.budgetAuthorCode:normalize(config.name)===normalize(owner.name));
  const scopes=new Set<string>(belongs?(raw?.activeScopes?.filter((x:any)=>x.authorCode===config!.authorCode&&(config!.monitorAllYears||x.year===config!.year)).map((x:any)=>x.scope)||[digest([config!.name,config!.year,config!.authorCode])]):[]);
  const snapshots=await root(tenant).collection('sources').get();
  const notices=await root(tenant).collection('notifications').orderBy('createdAt','desc').limit(100).get();
  const programNotices=await root(tenant).collection('programNotifications').orderBy('createdAt','desc').limit(100).get();
  return { settings:config?{name:owner.name,year:config.year,authorCode:owner.budgetAuthorCode||'',enabled:config.enabled,monitorAllYears:config.monitorAllYears===true,portalKeyStored:!!config.portalKey,siopTokenStored:!!config.siopToken,siopLoginStored:!!(config.siopCpf&&config.siopPassword),version:raw?.version}:null,
    sources:snapshots.docs.filter(d=>scopes.has(d.data().scope)).map(d=>({source:d.id,...d.data(),checkedAt:d.data().checkedAt?.toDate().toISOString(),successAt:d.data().successAt?.toDate().toISOString()})),
    notifications:notices.docs.filter(d=>scopes.has(d.data().scope)).map(d=>({id:d.id,...d.data(),createdAt:d.data().createdAt?.toDate().toISOString()})),
    programNotifications:programNotices.docs.filter(d=>d.data().scope===raw?.programScope).map(d=>({id:d.id,...d.data(),createdAt:d.data().createdAt?.toDate().toISOString()})) };
}

async function syncPrograms(tenant:string, raw:any, saved:MonitorConfig, run:string) {
  const r=root(tenant),year=new Date().getFullYear(),uf=await programUf(tenant),scope=digest(['programs',year,uf]);
  const ref=r.collection('sources').doc('programas-transferegov');
  try{
    let rows=await transferPrograms(year,uf);
    try{
      const own=await scopedAuthor(tenant,year);
      const indicated=await siop({...saved,...own});
      rows=matchTransferPrograms(rows,indicated);
    }catch{/* Programas continuam disponíveis; o cruzamento SIOP fica sem confirmação. */}
    if(Buffer.byteLength(JSON.stringify(rows))>650000)throw new Error('Catálogo de programas acima do limite de armazenamento.');
    await db.runTransaction(async tx=>{
      const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();
      if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta de programas.');
      const previous=before?.scope===scope&&Array.isArray(before.rows)?before.rows:null;
      const changed=programChanges(previous,rows);
      if(changed.length>400)throw new Error('Mais de 400 alterações de programas nesta consulta. Revisão necessária.');
      const now=Timestamp.now();
      tx.update(r,{programScope:scope});
      tx.set(ref,{scope,source:'programas-transferegov',year,uf,rows,status:'ok',message:`${rows.length} programas e janelas de prazo consultados para ${uf}.`,checkedAt:now,successAt:now});
      for(const program of changed){
        const eventId=digest([scope,program.id,program.status,program.startDate,program.endDate,program.rps]);
        const title=program.status==='closing'?'Prazo de programa prestes a vencer':'Programa aberto no Transferegov';
        const match=program.matchedAmendments.length?` Cruzamento: ${program.matchedAmendments.join(', ')}.`:'';
        tx.set(r.collection('programNotifications').doc(eventId),{scope,source:'programas-transferegov',createdAt:now,read:false,program,title,note:`${program.windowLabel}. Confira elegibilidade e instrumento na fonte oficial.${match}`});
      }
    });
  }catch(e){
    const message=e instanceof Error?e.message:'Falha ao consultar programas.';
    await db.runTransaction(async tx=>{
      const current=(await tx.get(r)).data(),before=(await tx.get(ref)).data();
      if(current?.version!==raw.version||current?.run!==run)return;
      tx.update(r,{programScope:scope});
      tx.set(ref,{...(before?.scope===scope?before:{}),scope,source:'programas-transferegov',year,uf,status:'error',message,checkedAt:Timestamp.now()});
    });
  }
}
export async function syncAmendments(tenant:string) {
  const r=root(tenant), run=randomUUID();
  const raw=await db.runTransaction(async tx=>{
    const d=(await tx.get(r)).data(); if(!d?.encrypted)throw new HttpsError('failed-precondition','Salve as configurações primeiro.');
    if(d.lockUntil?.toMillis()>Date.now())throw new HttpsError('aborted','Já existe uma consulta em andamento. Aguarde.');
    tx.update(r,{lockUntil:Timestamp.fromMillis(Date.now()+570000),run});return d;
  });
  try {
    const saved=unseal(raw.encrypted,tenant);
    const years=saved.monitorAllYears?(await clientMandates(await identity(tenant))).years:[saved.year];
    const resolved=await Promise.all(years.map(async year=>{
      try{return {config:{...saved,...await scopedAuthor(tenant,year)},error:''};}
      catch(e){return {config:{...saved,year},error:e instanceof Error?e.message:'Autor não confirmado neste ano.'};}
    }));
    const activeScopes=resolved.map(({config:c})=>({year:c.year,authorCode:c.authorCode,scope:digest([c.name,c.year,c.authorCode])}));
    await db.runTransaction(async tx=>{const current=(await tx.get(r)).data();if(current?.version!==raw.version||current?.run!==run)throw Error('Configuração alterada.');tx.update(r,{activeScopes});});
    for(const {config,error} of resolved){const scope=digest([config.name,config.year,config.authorCode]);
    for (const [source,adapter] of Object.entries({transferegov,transparencia,siop,coletivas:collectiveMonitor}) as [Source,(c:MonitorConfig)=>Promise<AmendmentRow[]>][]) {
      const ref=r.collection('sources').doc(saved.monitorAllYears?`${config.year}-${source}`:source);
      try {
        if(error)throw new Error(error);
        const rows=await adapter(config);
        if(Buffer.byteLength(JSON.stringify(rows))>650000)throw new Error('Volume acima do limite desta consulta. Restrinja o ano/parlamentar.');
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(), before=(await tx.get(ref)).data();
          if(current?.version!==raw.version||current?.run!==run)throw new Error('Configuração alterada durante a consulta. Execute novamente.');
          const previous=before?.scope===scope && Array.isArray(before.rows)?before.rows:null;
          const partial=rows.some(row=>row.coverageStatus==='partial');
          const incompleteCodes=new Set(rows.filter(row=>row.coverageStatus==='partial').map(row=>row.amendment));
          const currentIds=new Set(rows.map(row=>row.id));
          const retained=partial?(previous||[]).filter((row:AmendmentRow)=>!currentIds.has(row.id)).map((row:AmendmentRow)=>({...row,coverageStatus:'partial' as const,coverageMessage:'Registro anterior preservado; a fonte correspondente não foi atualizada nesta consulta.'})):[];
          const persisted=[...rows.map(row=>{const old=row.coverageStatus==='partial'?(previous||[]).find((r:AmendmentRow)=>r.id===row.id):null;return old?{...old,coverageStatus:'partial' as const,coverageMessage:row.coverageMessage}:row;}),...retained];
          if(Buffer.byteLength(JSON.stringify(persisted))>650000)throw new Error('Volume acima do limite desta consulta. Restrinja o ano/parlamentar.');
          const changed=changes(previous,rows.filter(row=>!row.coverageStatus));
          if(changed.length>400)throw new Error('Mais de 400 alterações nesta consulta. Revisão necessária.');
          const now=Timestamp.now();
          const events=changed.map(row=>({row,eventId:digest([scope,source,row.id,row.status,row.date,row.amount])}));
          const existing=events.length?await tx.getAll(...events.map(e=>r.collection('notifications').doc(e.eventId))):[];
          tx.set(ref,{scope,source,year:config.year,rows:persisted,status:partial?'partial':'ok',message:partial?`${rows.length} registros consultados. Fontes incompletas em ${incompleteCodes.size} emenda(s); histórico anterior preservado. ${[...new Set(rows.filter(row=>row.coverageMessage).map(row=>row.coverageMessage))].join(' ')}`:rows.length?`${rows.length} registros consultados.`:'Nenhum registro encontrado para o filtro. Confira nome e código do autor.',checkedAt:now,...(!partial?{successAt:now}:before?.successAt?{successAt:before.successAt}:{})});
          for(const [i,{row,eventId}] of events.entries()) {
            if(existing[i]?.exists)continue;
            tx.create(r.collection('notifications').doc(eventId),{scope,source,createdAt:now,read:false,row,title:row.payment?'Pagamento registrado na fonte oficial':'Atualização de emenda',note:'Não confirma crédito em conta. Consulte a fonte e o documento.'});
          }
        });
      } catch(e) {
        const message=e instanceof Error?e.message:'Falha na fonte.';
        await db.runTransaction(async tx=>{
          const current=(await tx.get(r)).data(), before=(await tx.get(ref)).data();
          if(current?.version!==raw.version)return;
          tx.set(ref,{...(before?.scope===scope?before:{}),scope,source,year:config.year,status:'error',message,checkedAt:Timestamp.now()});
        });
      }
    }
    }
    await syncPrograms(tenant,raw,saved,run);
  } finally {await db.runTransaction(async tx=>{const d=(await tx.get(r)).data();if(d?.run===run)tx.update(r,{lockUntil:Timestamp.fromMillis(0)});});}
}
export async function handleAmendments(req:CallableRequest) {
  const tenant=await authorize(req), action=req.data?.action;
  if(action==='context'){try{return await clientMandates(await identity(tenant));}catch(e){throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Histórico indisponível.');}}
  if(action==='programs'){
    const filter=req.data.filter||{},year=Number(filter.year||new Date().getFullYear());
    if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1)throw new HttpsError('invalid-argument','Ano inválido.');
    try{
      const uf=await programUf(tenant),result=await searchTransferPrograms(year,uf,filter);
      const stored=(await root(tenant).get()).data(),saved:Partial<MonitorConfig>=stored?.encrypted?unseal(stored.encrypted,tenant):{};
      let rows=result.rows;
      try{const own=await scopedAuthor(tenant,year);rows=matchTransferPrograms(rows,await siop({...saved,...own,enabled:false} as MonitorConfig));}catch{}
      return {...result,rows,uf};
    }catch(e){throw new HttpsError('unavailable',e instanceof Error?e.message:'Catálogo de programas indisponível.');}
  }
  if(['authors','unifiedSearch','unifiedDetails','executionDocument','collectiveSearch','collectiveDocuments','collectiveExecutionDocument'].includes(action)) {
    const v=req.data.filter||{}, year=Number(v.year||req.data.year),page=Number(v.page||1);
    if(!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1||!Number.isInteger(page)||page<1||page>10000)throw new HttpsError('invalid-argument','Ano ou página inválida.');
    const stored=(await root(tenant).get()).data(), saved=stored?.encrypted?unseal(stored.encrypted,tenant):{};
    if(v.all===true)throw new HttpsError('permission-denied','A consulta está limitada ao parlamentar deste cliente.');
    const own=action==='authors'?{name:'',authorCode:'',year}:await scopedAuthor(tenant,year);
    const config:MonitorConfig={...saved,...own,enabled:false};
    if(config.name.length>120||!/^\d{0,8}$/.test(config.authorCode))throw new HttpsError('invalid-argument','Autor inválido.');
    try {
      if(action==='authors')return await authorCatalog(year);
      if(action==='collectiveSearch')return await collectiveSearch(config,true,paymentDateCache(tenant,config));
      if(action==='collectiveDocuments'||action==='collectiveExecutionDocument'){
        const code=String(req.data.amendment||'');if(!new RegExp(`^${year}\\d{8}$`).test(code))throw new Error('Código completo da emenda coletiva inválido.');
        return action==='collectiveDocuments'?await collectiveDocuments(config,code,page):await collectiveDocumentDetail(config,code,String(req.data.document||''),page);
      }
      if(action==='unifiedDetails'||action==='executionDocument'){
        const code=String(req.data.amendment||'');if(!new RegExp(`^${year}\\d{8}$`).test(code))throw new Error('Não há código completo confirmado para cruzar esta emenda.');
        assertClientAmendment(code,year,config.authorCode);
        return action==='executionDocument'?await executionDocument(config,code,String(req.data.document||'')):await unifiedDetails(config,code);
      }
      if(!v.all&&config.name.length<3)throw new Error('Selecione um parlamentar.');
      return await unifiedSearch(config,v.all===true,page,v.onlyPaid===true,paymentDateCache(tenant,config));
    }catch(e){throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Consulta indisponível.');}
  }
  if(action==='votes') {
    const amendment=String(req.data.amendment||''),year=Number(req.data.year);
    if(!/^\d{1,20}$/.test(amendment)||!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1)throw new HttpsError('invalid-argument','Identificação da emenda inválida.');
    try{const own=await scopedAuthor(tenant,year);assertClientAmendment(amendment,year,own.authorCode);const result=await amendmentVotes(amendment,year);
      let legislative;try{legislative=await legislativeEvidence(amendment,year);}catch(e){legislative={status:'unavailable',message:e instanceof Error?e.message:'Fonte legislativa indisponível.'};}
      return {...result,legislative};}catch(e){throw new HttpsError('unavailable',e instanceof Error?e.message:'Não foi possível verificar a votação.');}
  }
  if(action==='details'||action==='search')throw new HttpsError('failed-precondition','Atualize a página para usar a consulta restrita ao cliente.');
  if(action==='save') {
    const v=req.data.values || {}, year=Number(v.year);
    const {name,authorCode}=await scopedAuthor(tenant,year);
    if(name.length<3||name.length>120||!Number.isInteger(year)||year<2009||year>new Date().getFullYear()+1||!/^\d{0,8}$/.test(authorCode))throw new HttpsError('invalid-argument','Confira o nome, ano e código do autor.');
    await db.runTransaction(async tx=>{
      const doc=await tx.get(root(tenant)),raw=doc.data();
      if((raw?.version||'')!==(req.data.version||''))throw new HttpsError('aborted','Configuração alterada. Recarregue.');
      if(raw?.lockUntil?.toMillis()>Date.now())throw new HttpsError('aborted','Aguarde a consulta em andamento antes de alterar.');
      const old:Partial<MonitorConfig>=raw?.encrypted?unseal(raw.encrypted,tenant):{};
      const config:MonitorConfig={name,year,authorCode,enabled:v.enabled===true,monitorAllYears:v.monitorAllYears===true};
      for(const k of ['portalKey','siopToken'] as const){const input=v[k];if(input!==undefined&&(typeof input!=='string'||input.length>12000))throw new HttpsError('invalid-argument','Credencial inválida.');config[k]=input?.trim()||old[k]||'';if(v[`clear_${k}`]===true)config[k]='';}
      try { Object.assign(config,siopCredentials(v,old)); } catch(e) { throw new HttpsError('invalid-argument',e instanceof Error?e.message:'Credencial inválida.'); }
      tx.set(root(tenant),{encrypted:seal(config,tenant),enabled:config.enabled,version:randomUUID(),updatedAt:Timestamp.now(),updatedBy:req.auth!.uid},{merge:true});
    });
  } else if(action==='sync') await syncAmendments(tenant);
  else if(action==='readProgram') {
    const id=String(req.data.id||'');if(!/^[a-f0-9]{64}$/.test(id))throw new HttpsError('invalid-argument','Alerta inválido.');
    await root(tenant).collection('programNotifications').doc(id).update({read:true});
  }
  else if(action==='read') {
    const id=String(req.data.id||'');if(!/^[a-f0-9]{64}$/.test(id))throw new HttpsError('invalid-argument','Alerta inválido.');
    await root(tenant).collection('notifications').doc(id).update({read:true});
  } else if(action!=='state')throw new HttpsError('invalid-argument','Ação inválida.');
  return state(tenant);
}
export const manageAmendments=onCall({...options,cors:true,invoker:'private'},handleAmendments);
export const pollAmendments=onSchedule({...options,schedule:'every 60 minutes',timeZone:'America/Sao_Paulo',retryCount:0},async()=>{
  const monitors=await db.collection('amendmentMonitors').where('enabled','==',true).get();
  for(const doc of monitors.docs){
    const tenant=(await db.collection('tenants').doc(doc.id).get()).data();
    if(tenant?.status!=='active')continue;
    try{await syncAmendments(doc.id);}catch{console.warn('Amendment sync pending for tenant',doc.id);}
  }
});
