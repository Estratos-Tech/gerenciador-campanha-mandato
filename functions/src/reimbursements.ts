import {requireLegacyMandatoBoundary} from './mandato-authorization';
import { CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';
import { json } from './amendments-core';
import { invoiceKey, parseInvoice, parseAttachment, transition, verifyAttachment } from './reimbursements-core';
if(!getApps().length)initializeApp();
const db=getFirestore();
async function authorized(req:CallableRequest){
 if(!req.auth)throw new HttpsError('unauthenticated','Entre no sistema.');
 const tenantId=String(req.data?.tenantId||'');
 if(!/^[\w-]{1,100}$/.test(tenantId))throw new HttpsError('invalid-argument','Cliente inválido.');
 const profile=(await db.collection('users').doc(req.auth.uid).get()).data();
 await requireLegacyMandatoBoundary(db,req.auth.uid,tenantId);
 if(!profile?.active||profile.role!=='admin'||profile.accessScope==='territory_agenda'||(profile.tenantId!==tenantId&&profile.platformRole!=='platform_admin'&&req.auth.token.email!=='gabrielols381@gmail.com'))throw new HttpsError('permission-denied','Cliente não autorizado.');
 const tenant=(await db.collection('tenants').doc(tenantId).get()).data();
 if(tenant?.status!=='active'||tenant.systemMode!=='mandate')throw new HttpsError('failed-precondition','Disponível para clientes ativos no modo Mandato.');
 return {tenantId,tenant,uid:req.auth.uid};
}
export async function handleReimbursements(req:CallableRequest) {
 const {tenantId,tenant,uid}=await authorized(req);
 const action=req.data.reimbursementAction, root=db.collection('reimbursementClients').doc(tenantId),invoices=root.collection('invoices');
 try{
  if(action==='public'){
   const p=tenant.parliamentarian, year=Number(req.data.year),page=Number(req.data.page||1);
   if(p?.source!=='camara'||!/^\d+$/.test(p.id))throw new Error('Vincule o deputado federal no cadastro deste cliente.');
   if(!Number.isInteger(year)||year<2008||year>new Date().getFullYear()||!Number.isInteger(page)||page<1||page>500)throw new Error('Ano ou página inválida.');
   const url=`https://dadosabertos.camara.leg.br/api/v2/deputados/${p.id}/despesas?${new URLSearchParams({ano:String(year),pagina:String(page),itens:'50',ordem:'DESC',ordenarPor:'dataDocumento'})}`;
   const data=await json(url,{headers:{Accept:'application/json'}});
   if(!Array.isArray(data.dados)||!Array.isArray(data.links))throw new Error('Resposta inesperada da Câmara.');
   return {rows:data.dados,page,hasMore:data.links.some((l:any)=>l.rel==='next'),url,parliamentarian:p.name,year};
  }
  if(action==='list'){
   const snapshot=await invoices.orderBy('updatedAt','desc').limit(200).get();
   return {rows:snapshot.docs.map(d=>({id:d.id,...d.data(),updatedAt:d.data().updatedAt.toDate().toISOString()})),limited:snapshot.size===200};
  }
  if(action==='save'){
   const v=parseInvoice(req.data.values), id=invoiceKey(v),ref=invoices.doc(id), attachment=req.data.attachment?parseAttachment(req.data.attachment):null;
   const version=randomUUID();
   await db.runTransaction(async tx=>{
    const old=(await tx.get(ref)).data();
    if(req.data.id&&req.data.id!==id)throw new Error('CPF/CNPJ, número e data identificam a nota. Para corrigir a identificação, arquive o registro e cadastre a nota correta.');
    if(old){
     if(!req.data.id)throw new Error('Esta nota já foi cadastrada para este cliente.');
     if(old.version!==req.data.version)throw new Error('O registro foi alterado. Atualize a lista antes de salvar.');
     if(old.status!=='draft')throw new Error('Reabra a nota como rascunho antes de editar.');
    }else if(req.data.id)throw new Error('Nota não encontrada.');
    const now=Timestamp.now();
    const meta=attachment?{name:attachment.name,type:attachment.type,size:attachment.size,sha256:attachment.sha256,count:attachment.chunks.length}:old?.attachment||null;
    tx.set(ref,{...v,tenantId,status:'draft',version,attachment:meta,createdAt:old?.createdAt||now,createdBy:old?.createdBy||uid,updatedAt:now,updatedBy:uid,reviewReason:'',integrationStatus:'not_sent'});
    if(attachment){
     for(let i=0;i<attachment.chunks.length;i++)tx.set(ref.collection('attachment').doc(String(i)),{data:attachment.chunks[i]});
     for(let i=attachment.chunks.length;i<(old?.attachment?.count||0);i++)tx.delete(ref.collection('attachment').doc(String(i)));
    }
    tx.set(ref.collection('audit').doc(version),{action:old?'edit':'create',at:now,by:uid,version,status:'draft'});
   });
   return {id,version};
  }
  const id=String(req.data.id||'');if(!/^[a-f0-9]{64}$/.test(id))throw new Error('Identificação da nota inválida.');
  const ref=invoices.doc(id);
  if(action==='attachment'){
   // Read metadata and chunks in one snapshot; edits cannot mix two versions.
   return await db.runTransaction(async tx=>{
    const row=(await tx.get(ref)).data();if(!row?.attachment)throw new Error('Anexo não encontrado.');
    const chunks:string[]=[];
    for(let i=0;i<row.attachment.count;i++){const d=await tx.get(ref.collection('attachment').doc(String(i)));if(typeof d.data()?.data!=='string')throw new Error('Anexo incompleto.');chunks.push(d.data()!.data);}
    return {...row.attachment,base64:verifyAttachment(chunks,row.attachment.sha256)};
   });
  }
  if(action==='audit'){
   const result=await ref.collection('audit').orderBy('at','desc').limit(100).get();
   return {rows:result.docs.map(d=>({...d.data(),at:d.data().at.toDate().toISOString()}))};
  }
  if(!['submit','approve','reject','reopen','archive'].includes(action))throw new Error('Envio ao Cotas Net ainda não habilitado; aguarda acesso e documentação oficial.');
  const reason=String(req.data.reason||'').trim();if(reason.length>2000)throw new Error('Motivo muito longo.');
  await db.runTransaction(async tx=>{
   const row=(await tx.get(ref)).data();if(!row)throw new Error('Nota não encontrada.');
   if(row.version!==req.data.version)throw new Error('O registro foi alterado. Atualize a lista.');
   const status=transition(row.status,action,!!row.attachment,row.paid,reason),version=randomUUID(),at=Timestamp.now();
   tx.update(ref,{status,version,updatedAt:at,updatedBy:uid,reviewReason:action==='reject'?reason:'',integrationStatus:'not_sent'});
   tx.set(ref.collection('audit').doc(version),{action,status,by:uid,at,version,reason});
  });
  return {ok:true};
 }catch(e){if(e instanceof HttpsError)throw e;throw new HttpsError('failed-precondition',e instanceof Error?e.message:'Não foi possível concluir a operação.');}
}
