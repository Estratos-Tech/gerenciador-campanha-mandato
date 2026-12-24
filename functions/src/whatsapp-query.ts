import {Module,modules} from './whatsapp-assistant-core';
import {stateByIbgeCode} from './amendment-territory';
export type Query={module:Module;search?:string;status?:string;year?:number;years?:number[];groupBy?:'uf'|'municipality'|'ministry';turn?:number;offset?:number;id?:string;format?:'txt';rp?:string;beneficiary?:string;minAmount?:number;maxAmount?:number;date?:string;endDate?:string;source?:'parlamentar'|'camara'|'senado'|'stf';view?:'inventory'|'records'|'votes'|'laws'|'items'|'document'|'executive'|'bankOrders'|'orderProposal'|'savedExecution';uf?:string;municipality?:string;office?:string;execution?:'paid'|'committed'|'afterCommitment'|'awaitingPayment'|'uncommitted'|'unpaid'|'partialPayment'|'fullPayment'|'incompletePayment';documentCode?:string};
export const validExecutiveYear=(year:unknown):year is number=>typeof year==='number'&&Number.isInteger(year)&&year>=2009&&year<=new Date().getFullYear();
export function validExecutiveYears(q:Pick<Query,'year'|'years'>){
 if(q.year!==undefined&&q.years!==undefined)return false;
 if(q.year!==undefined)return validExecutiveYear(q.year);
 return q.years===undefined||(Array.isArray(q.years)&&q.years.length>0&&
   q.years.length<=new Date().getFullYear()-2008&&q.years.every(validExecutiveYear)&&new Set(q.years).size===q.years.length);
}
export function validExecutiveQuery(q:Query){
 return q.module==='emendas'&&q.view==='executive'&&validExecutiveYears(q)&&
   Object.keys(q).every(key=>['module','view','year','years','format','offset','groupBy','uf','municipality'].includes(key))&&
   (q.format===undefined||q.format==='txt')&&
   (q.offset===undefined||(Number.isInteger(q.offset)&&q.offset>=0&&q.offset<=10000))&&
   (q.groupBy===undefined||q.groupBy==='uf'||q.groupBy==='municipality'||q.groupBy==='ministry')&&
   (q.groupBy!=='municipality'||q.uf!==undefined)&&
   (q.municipality===undefined||(q.groupBy==='municipality'&&typeof q.municipality==='string'&&q.municipality.trim().length>0&&q.municipality.length<=150))&&
   (q.uf===undefined||((q.groupBy==='uf'||q.groupBy==='municipality')&&Object.values(stateByIbgeCode).includes(q.uf)));
}
export const validDate=(v:unknown):boolean=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function parseQuery(raw:string,allowed:readonly string[]):Query|null{
 try{const q=JSON.parse(raw);if(!q||Array.isArray(q)||Object.keys(q).some(k=>!['module','search','status','year','years','groupBy','turn','offset','id','format','rp','beneficiary','minAmount','maxAmount','date','endDate','source','view','uf','municipality','office','execution','documentCode'].includes(k))||!modules.includes(q.module)||!allowed.includes(q.module))return null;
 if(q.module==='pagamentos'&&typeof q.search==='string'&&/^produ[cç][aã]o$/i.test(q.search.trim()))delete q.search;
 if(q.format!==undefined&&q.format!=='txt')return null;
 for(const k of ['search','status','id','beneficiary'])if(q[k]!==undefined&&(typeof q[k]!=='string'||!q[k].trim()||q[k].length>150))return null;
 if(q.year!==undefined&&(!Number.isInteger(q.year)||q.year<1990||q.year>new Date().getFullYear()))return null;
 if(q.turn!==undefined&&![1,2].includes(q.turn))return null;
 if(q.offset!==undefined&&(!Number.isInteger(q.offset)||q.offset<0||q.offset>10000))return null;
 if(q.execution!==undefined&&(q.module!=='emendas'||!['paid','committed','afterCommitment','awaitingPayment','uncommitted','unpaid','partialPayment','fullPayment','incompletePayment'].includes(q.execution)))return null;
 if(q.documentCode!==undefined&&(q.module!=='emendas'||typeof q.documentCode!=='string'||! /^(?:\d{15}[A-Z]{2}\d{6}|(?:\d{4})?[A-Z]{2}\d{6})$/.test(q.documentCode)))return null;
 if(q.rp!==undefined&&(!/^RP[0-9]$/.test(q.rp)||q.module!=='emendas'))return null;
 for(const k of ['minAmount','maxAmount'])if(q[k]!==undefined&&(typeof q[k]!=='number'||!Number.isFinite(q[k])||q[k]<0))return null;
 if(q.minAmount!==undefined&&q.maxAmount!==undefined&&q.minAmount>q.maxAmount)return null;
 for(const k of ['date','endDate'])if(q[k]!==undefined&&!validDate(q[k]))return null;
 if(q.endDate&&(!q.date||q.endDate<q.date||Date.parse(q.endDate)-Date.parse(q.date)>30*86400000))return null;
 if(q.source!==undefined&&(q.module!=='agenda'||!['parlamentar','camara','senado','stf'].includes(q.source)))return null;
 const views:Partial<Record<Module,string[]>>={emendas:['inventory','records','executive','bankOrders','orderProposal','savedExecution'],agenda:['records','votes','laws'],pagamentos:['records','items'],propostas:['records','document']};
 if(['bankOrders','orderProposal','savedExecution'].includes(q.view) && (!/^20\d{10}$/.test(q.id||'')||q.year!==Number(q.id.slice(0,4))||Object.keys(q).some(k=>!['module','view','id','year','format','documentCode'].includes(k))))return null;
 if(q.view!==undefined&&!views[q.module as Module]?.includes(q.view))return null;
 if(typeof q.uf==='string')q.uf=q.uf.toUpperCase();
 if(q.view==='executive'&&!validExecutiveQuery(q))return null;
 if(q.groupBy!==undefined&&q.view!=='executive')return null;
 if(q.years!==undefined&&q.view!=='executive')return null;
 if(q.module==='propostas'&&Number.isInteger(q.office))q.office=String(q.office);
 if(q.uf!==undefined&&(!/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO|BR)$/.test(q.uf)||!(['mapa','propostas'].includes(q.module)||q.module==='emendas'&&q.view==='executive'&&(q.groupBy==='uf'||q.groupBy==='municipality'))))return null;
 if(q.municipality!==undefined&&q.view!=='executive'&&(!/^\d{5}(?:\d{2})?$/.test(q.municipality)||!['mapa','propostas'].includes(q.module)))return null;
 if(q.office!==undefined&&(!['1','3','5','6','7','8','11','13'].includes(q.office)||q.module!=='propostas'))return null;
 return q;
 }catch{return null;}
}
export const normal=(s:unknown)=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function consultationRows(data:any):any[]{return (Array.isArray(data.records)?data.records:[]).filter((g:any)=>g.status!=='error').flatMap((g:any)=>Array.isArray(g.records)?g.records.map((r:any)=>({...r,source:r.source||g.source,year:r.year||g.year,checkedAt:g.checkedAt,sourcePartial:g.status==='partial'||g.coverageStatus==='partial'})):g);}
export function filterConsultation(data:any,q:Query){
 const groups=Array.isArray(data.records)?data.records:[];
 const records=consultationRows(data).filter((r:any)=>{
  if(q.id&&!(q.module==='pagamentos'&&q.view==='items')&&r.id!==q.id&&r.amendment!==q.id&&String(r.requestNumber)!==q.id)return false;
  if(q.turn&&Number(r.turn)!==q.turn)return false;
  if(q.status&&normal(r.status)!==normal(q.status))return false;
  if(q.year&&Number(r.year||String(r.date||r.dueDate||r.issuedAt||r.startsAt||r.generatedAt||'').match(/\b(?:19|20)\d{2}\b/)?.[0])!==q.year)return false;
  if(q.rp&&r.rp!==q.rp)return false;
  if(q.beneficiary&&!normal(r.beneficiary).includes(normal(q.beneficiary)))return false;
  const amount=typeof r.amount==='number'?r.amount:typeof r.totalValue==='number'?r.totalValue:typeof r.amountCents==='number'?r.amountCents/100:typeof r.totalCents==='number'?r.totalCents/100:null;
  if(q.minAmount!==undefined&&(amount===null||amount<q.minAmount)||q.maxAmount!==undefined&&(amount===null||amount>q.maxAmount))return false;
  const rawDate=String(r.date||r.startsAt||r.issuedAt||r.dueDate||'').slice(0,10), day=validDate(rawDate)?rawDate:/^\d{2}\/\d{2}\/\d{4}$/.test(rawDate)?rawDate.split('/').reverse().join('-'):'';
  if(q.date&&(!day||day<q.date||day>(q.endDate||q.date)))return false;
  if(q.search&&!['name','title','description','supplier','beneficiary','amendment','category','city','region','topic','number','summary','text','office'].some(k=>normal(r[k]).includes(normal(q.search))))return false;
  return true;
 });
 const offset=q.offset||0;
 return {...data,records:records.slice(offset),query:q,matched:records.length,offset,notice:[data.notice,groups.filter((g:any)=>g.status==='error').map((g:any)=>`${g.source} ${g.year}: consulta indisponível.`).join(' ')].filter(Boolean).join(' ')};
}
