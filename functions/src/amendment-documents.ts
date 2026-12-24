import {collectPublicPortal,withPublicPortalCollection} from './amendments-public-portal';
import {createHash} from 'node:crypto';
import {json,money,MonitorConfig,isCapturingSourcePayloads,type AmendmentRow} from './amendments-core';

type PortalDocument={id?:number;codigoDocumento:string;fase?:string;data?:string;especieTipo?:string};
const base='https://api.portaldatransparencia.gov.br/api-de-dados';
const cache=new Map<string,{until:number;rows:PortalDocument[]}>();
export async function collectivePortalDocumentPage(c:MonitorConfig,code:string,allowedCodes:readonly string[],page:number){
  if(!allowedCodes.includes(code)||!new RegExp(`^${c.year}\\d{8}$`).test(code))throw new Error('A fonte oficial não vinculou esta emenda coletiva ao cliente.');
  if(!c.portalKey)throw new Error('Chave do Portal ainda não configurada.');
  if(!Number.isInteger(page)||page<1||page>10000)throw new Error('Página de documentos inválida.');
  const list=await json(`${base}/emendas/documentos/${code}?pagina=${page}`,{headers:{'chave-api-dados':c.portalKey}});
  if(!Array.isArray(list)||list.some(d=>typeof d.codigoDocumento!=='string'||!d.codigoDocumento))throw new Error('Formato inesperado dos documentos do Portal.');
  const documents=[...new Map<string,PortalDocument>(list.map(d=>[JSON.stringify([d.codigoDocumento,d.fase,d.data,d.especieTipo]),d])).values()];
  return {documents,page,hasMore:list.length>0};
}
async function portalDocumentsByCode(c:MonitorConfig,code:string):Promise<PortalDocument[]> {
  if(!c.portalKey)return (await collectPublicPortal(c)).rows.filter(r=>r.amendment===code&&r.documentCode).map(r=>({codigoDocumento:r.documentCode!,fase:r.status,data:r.date,especieTipo:''}));
  if(!new RegExp(`^${c.year}\\d{8}$`).test(code))throw new Error('Código de emenda inválido para o exercício autorizado.');
  const key=createHash('sha256').update(c.portalKey+'\0'+code).digest('hex'),old=cache.get(key);
  if(old&&old.until>Date.now()&&!isCapturingSourcePayloads())return old.rows;
  const rows:PortalDocument[]=[],pages=new Set<string>(),seen=new Set<string>();
  const deadline=Date.now()+450000;
  for(let page=1;page<=1000;page++){
    if(Date.now()>deadline)throw new Error('Leitura dos documentos excedeu 450 segundos; data mais recente não confirmada. Tente novamente.');
    const list=await json(`${base}/emendas/documentos/${code}?pagina=${page}`,{headers:{'chave-api-dados':c.portalKey}});
    if(!Array.isArray(list))throw new Error('Formato inesperado dos documentos do Portal.');
    if(!list.length){
      if(cache.size>=50)cache.clear();cache.set(key,{until:Date.now()+60000,rows});return rows;
    }
    // A document can be related to several records of the same amendment.
    // Deduplicate identical relationships, while detecting a server repeating a page.
    const signature=JSON.stringify(list.map(d=>JSON.stringify([d.codigoDocumento,d.fase,d.data,d.especieTipo])).sort());
    if(pages.has(signature))throw new Error('Documentos repetidos: a fonte repetiu uma página inteira; atualize a consulta.');
    pages.add(signature);
    for(const d of list){
      if(typeof d.codigoDocumento!=='string'||!d.codigoDocumento)throw new Error('Documento sem identificação na fonte.');
      const identity=JSON.stringify([d.codigoDocumento,d.fase,d.data,d.especieTipo]);
      if(seen.has(identity))continue;
      seen.add(identity);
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
    phase:String(d.fase||''),date:String(d.data||''),amount:money(d.valor),species:String(d.especie||''),intermediary:d.favorecidoIntermediario===true,
    checkedAt:new Date().toISOString(),
  };
}
async function executionDetails(c:MonitorConfig,amendment:string,code:string){
  const raw=await json(`${base}/despesas/documentos/${code}`,{headers:{'chave-api-dados':c.portalKey!}}),fields=executionFields(raw,code,amendment);
  const finalBeneficiaries:{id:string;name:string;document:string;amount:number|null;municipality:string;uf:string}[]=[];
  if(!fields.intermediary)return {...fields,finalBeneficiaries,finalBeneficiariesStatus:'not-applicable'};
  const seen=new Set<string>();
  try{for(let page=1;page<=100;page++){
    const list=await json(`${base}/despesas/favorecidos-finais-por-documento?${new URLSearchParams({codigoDocumento:code,pagina:String(page)})}`,{headers:{'chave-api-dados':c.portalKey!}});
    if(!Array.isArray(list))throw new Error('Formato dos favorecidos finais alterado.');
    if(!list.length)return {...fields,finalBeneficiaries,finalBeneficiariesStatus:'complete'};
    for(const row of list){
      if(row.codigoPagamento!==code||row.skFatDW===undefined||seen.has(String(row.skFatDW)))throw new Error('Identificação divergente ou repetida de favorecido final.');
      seen.add(String(row.skFatDW));finalBeneficiaries.push({id:String(row.skFatDW),name:String(row.nomeFavorecidoFinal||''),document:String(row.codigoFavorecidoFinal||''),amount:money(row.valorFinal),municipality:String(row.municipioFavorecidoFinal||''),uf:String(row.ufFavorecidoFinal||'')});
    }
  }throw new Error('Consulta de favorecidos finais excedeu o limite de páginas.');}
  catch(e){return {...fields,finalBeneficiaries,finalBeneficiariesStatus:'partial',finalBeneficiariesMessage:e instanceof Error?e.message:'Fonte indisponível.'};}
}
export async function executionDocument(c:MonitorConfig,amendment:string,code:string,savedPublicRows?:readonly AmendmentRow[]){
  return withPublicPortalCollection(async()=>{
    if(!new RegExp(`^${c.year}${c.authorCode}\\d{4}$`).test(amendment)||!/^\d{15}[A-Z]{2}\d{6}$/.test(code))throw new Error('Documento fora do escopo autorizado.');
    const publicRows=savedPublicRows||(await collectPublicPortal(c)).rows;
    const found=publicRows.filter(r=>r.source==='transparencia'&&(r.year===undefined||r.year===c.year)&&r.amendment===amendment&&r.documentCode===code);
    if(!found.length)throw new Error('Documento não vinculado a esta emenda na fonte pública.');
    const unique=(values:string[])=>{const list=[...new Set(values.filter(Boolean))];return list.length===1?list[0]:'';};
    const publicDetail={amendment,year:c.year,document:code,commitment:code.includes('NE')?code:'',paymentDocument:code.includes('OB')?code:'',beneficiary:unique(found.map(r=>r.beneficiary)),beneficiaryDocument:unique(found.map(r=>r.beneficiaryDocument||'')),budgetUnit:unique(found.map(r=>r.budgetUnit||'')),phase:unique(found.map(r=>r.status)),date:unique(found.map(r=>r.date)),amount:null,species:'CSV público por documento',intermediary:false,checkedAt:new Date().toISOString(),sourcePublishedAt:unique(found.map(r=>r.sourcePublishedAt||'')),finalBeneficiaries:[] as {id:string;name:string;document:string;amount:number|null;municipality:string;uf:string}[],finalBeneficiariesStatus:'not-queried',finalBeneficiariesMessage:'O arquivo público confirma o vínculo do documento; não confirma favorecidos finais nem crédito bancário.'};
    if(!c.portalKey)return publicDetail;
    try{return {...publicDetail,...await executionDetails(c,amendment,code),sourcePublishedAt:publicDetail.sourcePublishedAt};}
    catch{return {...publicDetail,finalBeneficiariesStatus:'partial',finalBeneficiariesMessage:'A API do Portal não respondeu. Os dados do CSV público foram preservados.'};}
  });
}
export async function collectiveExecutionDocument(c:MonitorConfig,amendment:string,code:string,allowedCodes:readonly string[],page?:number){
  if(!/^\d{15}[A-Z]{2}\d{6}$/.test(code))throw new Error('Código completo do documento inválido.');
  const documents=page===undefined?await collectivePortalDocuments(c,amendment,allowedCodes):(await collectivePortalDocumentPage(c,amendment,allowedCodes,page)).documents;
  if(!documents.some(d=>d.codigoDocumento===code))throw new Error('Documento não vinculado a esta emenda coletiva na fonte oficial.');
  return executionDetails(c,amendment,code);
}
