import { createHash } from 'node:crypto';
export type Invoice = {
 supplier:string; supplierDocument:string; number:string; issuedAt:string;
 amountCents:number; category:string; description:string; paid:boolean;
};
export type ReviewStatus='draft'|'review'|'approved'|'rejected'|'archived';
const bounded=(value:unknown,max:number,label:string)=>{
 if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw new Error(`Confira ${label}.`);
 return value.trim();
};
export function parseInvoice(v:any):Invoice {
 if(!v||typeof v!=='object')throw new Error('Confira os dados da nota.');
 const supplierDocument=String(v.supplierDocument||'').replace(/\D/g,'');
 if(!/^(?:\d{11}|\d{14})$/.test(supplierDocument))throw new Error('Informe CPF ou CNPJ do fornecedor com 11 ou 14 dígitos.');
 if(typeof v.issuedAt!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.issuedAt)||!Number.isFinite(Date.parse(`${v.issuedAt}T12:00:00Z`))||new Date(`${v.issuedAt}T12:00:00Z`).toISOString().slice(0,10)!==v.issuedAt)throw new Error('Data de emissão inválida.');
 if(!Number.isSafeInteger(v.amountCents)||v.amountCents<=0||v.amountCents>1000000000)throw new Error('Valor da nota inválido.');
 return {supplier:bounded(v.supplier,160,'o fornecedor'),supplierDocument,number:bounded(v.number,80,'o número da nota'),issuedAt:v.issuedAt,amountCents:v.amountCents,category:bounded(v.category,120,'a categoria'),description:bounded(v.description,2000,'a descrição'),paid:v.paid===true};
}
export function invoiceKey(v:Invoice) {
 const number=/^\d+$/.test(v.number)?v.number.replace(/^0+(?=\d)/,''):v.number.toUpperCase();
 return createHash('sha256').update(JSON.stringify([v.supplierDocument,number,v.issuedAt])).digest('hex');
}
export function transition(status:ReviewStatus,action:string,hasFile:boolean,paid:boolean,reason:string):ReviewStatus {
 if(action==='submit'&&status==='draft'){
  if(!hasFile)throw new Error('Anexe o documento fiscal antes de solicitar a revisão.');
  if(!paid)throw new Error('Confirme a quitação da despesa antes de solicitar a revisão.');
  return 'review';
 }
 if(action==='approve'&&status==='review')return 'approved';
 if(action==='reject'&&status==='review'){
  if(!reason.trim())throw new Error('Informe o motivo da recusa.');return 'rejected';
 }
 if(action==='reopen'&&['rejected','approved','archived'].includes(status))return 'draft';
 if(action==='archive'&&status!=='archived')return 'archived';
 throw new Error('Esta ação não está disponível para a situação atual.');
}
export function parseAttachment(v:any) {
 if(!v||typeof v.name!=='string'||v.name.length>180||typeof v.base64!=='string'||v.base64.length>2800000||!v.base64.length||!/^[A-Za-z0-9+/]*={0,2}$/.test(v.base64))throw new Error('Anexo inválido ou acima de 2 MB.');
 const buffer=Buffer.from(v.base64,'base64');
 if(buffer.length>2*1024*1024||buffer.toString('base64')!==v.base64)throw new Error('Anexo inválido ou acima de 2 MB.');
 const type=buffer.subarray(0,5).toString()==='%PDF-'?'application/pdf':
  buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':
  buffer[0]===255&&buffer[1]===216&&buffer[2]===255?'image/jpeg':null;
 if(!type)throw new Error('Envie PDF, PNG ou JPEG.');
 const chunks:string[]=[];for(let i=0;i<v.base64.length;i+=250000)chunks.push(v.base64.slice(i,i+250000));
 return {name:v.name.replace(/[/\\\u0000-\u001f]/g,'_'),type,size:buffer.length,sha256:createHash('sha256').update(buffer).digest('hex'),chunks};
}
export function verifyAttachment(chunks:string[],sha256:string) {
 const base64=chunks.join('');
 if(createHash('sha256').update(Buffer.from(base64,'base64')).digest('hex')!==sha256)throw new Error('Não foi possível confirmar a integridade do anexo.');
 return base64;
}
