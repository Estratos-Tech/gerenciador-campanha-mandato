import {createHash} from 'node:crypto';
import {json,money,MonitorConfig,isCapturingSourcePayloads} from './amendments-core';

type PortalDocument={id?:number;codigoDocumento:string;fase?:string;data?:string;especieTipo?:string};
const base='https://api.portaldatransparencia.gov.br/api-de-dados';
const cache=new Map<string,{until:number;rows:PortalDocument[]}>();
async function portalDocumentsByCode(c:MonitorConfig,code:string):Promise<PortalDocument[]> {
  if(!c.portalKey)throw new Error('Chave do Portal ainda não configurada.');
  if(!new RegExp(`^${c.year}\\d{8}$`).test(code))throw new Error('Código de emenda inválido para o exercício autorizado.');
  const key=createHash('sha256').update(c.portalKey+'\0'+code).digest('hex'),old=cache.get(key);
  if(old&&old.until>Date.now()&&!isCapturingSourcePayloads())return old.rows;
  const rows:PortalDocument[]=[];
  for(let page=1;page<=100;page++){
    const list=await json(`${base}/emendas/documentos/${code}?pagina=${page}`,{headers:{'chave-api-dados':c.portalKey}});
    if(!Array.isArray(list))throw new Error('Formato inesperado dos documentos do Portal.');
    if(!list.length){
      if(cache.size>=50)cache.clear();cache.set(key,{until:Date.now()+60000,rows});return rows;
    }
    for(const d of list){
      if(typeof d.codigoDocumento!=='string'||!d.codigoDocumento)throw new Error('Documento sem identificação na fonte.');
      if(rows.some(r=>r.codigoDocumento===d.codigoDocumento))throw new Error('Documentos repetidos durante a paginação; atualize a consulta.');
      rows.push(d);
    }
  }
  throw new Error('Documentos excederam o limite da consulta; resultado incompleto descartado.');
}
export async function portalDocuments(c:MonitorConfig,code:string):Promise<PortalDocument[]> {
  if(!new RegExp(`^${c.year}${c.authorCode}\\d{4}$`).test(code))throw new Error('Emenda fora do parlamentar e exercício autorizados.');
  return portalDocumentsByCode(c,code);
}
export async function collectivePortalDocuments(c:MonitorConfig,code:string,allowedCodes:readonly string[]):Promise<PortalDocument[]> {
  if(!allowedCodes.includes(code))throw new Error('A fonte oficial não vinculou esta emenda coletiva ao cliente.');
  return portalDocumentsByCode(c,code);
}
export function executionFields(d:Record<string,unknown>,code:string,amendment:string){
  if(d.documento!==code)throw new Error('A fonte retornou outro documento; detalhe descartado.');
  return {
    amendment,year:Number(amendment.slice(0,4)),document:code,
    commitment:code.includes('NE')?code:'',paymentDocument:code.includes('OB')?code:'',
    beneficiary:String(d.nomeFavorecido||d.favorecido||''),beneficiaryDocument:String(d.codigoFavorecido||''),
    budgetUnit:[d.codigoUo,d.uo].filter(Boolean).join(' — '),
    phase:String(d.fase||''),date:String(d.data||''),amount:money(d.valor),species:String(d.especie||''),
    checkedAt:new Date().toISOString(),
  };
}
export async function executionDocument(c:MonitorConfig,amendment:string,code:string){
  if(!/^\d{15}[A-Z]{2}\d{6}$/.test(code))throw new Error('Código completo do documento inválido.');
  // Membership is established by the official amendment endpoint, never by a
  // document supplied by the browser or a matching beneficiary/name alone.
  const documents=await portalDocuments(c,amendment);
  if(!documents.some(d=>d.codigoDocumento===code))throw new Error('Documento não vinculado a esta emenda na fonte oficial.');
  return executionFields(await json(`${base}/despesas/documentos/${code}`,{headers:{'chave-api-dados':c.portalKey!}}),code,amendment);
}
export async function collectiveExecutionDocument(c:MonitorConfig,amendment:string,code:string,allowedCodes:readonly string[]){
  if(!/^\d{15}[A-Z]{2}\d{6}$/.test(code))throw new Error('Código completo do documento inválido.');
  const documents=await collectivePortalDocuments(c,amendment,allowedCodes);
  if(!documents.some(d=>d.codigoDocumento===code))throw new Error('Documento não vinculado a esta emenda coletiva na fonte oficial.');
  return executionFields(await json(`${base}/despesas/documentos/${code}`,{headers:{'chave-api-dados':c.portalKey!}}),code,amendment);
}
