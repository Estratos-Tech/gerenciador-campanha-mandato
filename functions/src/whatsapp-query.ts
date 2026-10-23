import {Module,modules} from './whatsapp-assistant-core';
export type Query={module:Module;search?:string;status?:string;year?:number;turn?:number;offset?:number;id?:string;format?:'txt'};
export function parseQuery(raw:string,allowed:readonly string[]):Query|null{
 try{const q=JSON.parse(raw);if(!q||Array.isArray(q)||Object.keys(q).some(k=>!['module','search','status','year','turn','offset','id','format'].includes(k))||!modules.includes(q.module)||!allowed.includes(q.module))return null;
 if(q.format!==undefined&&q.format!=='txt')return null;
 for(const k of ['search','status','id'])if(q[k]!==undefined&&(typeof q[k]!=='string'||!q[k].trim()||q[k].length>150))return null;
 if(q.year!==undefined&&(!Number.isInteger(q.year)||q.year<2000||q.year>new Date().getFullYear()))return null;
 if(q.turn!==undefined&&![1,2].includes(q.turn))return null;
 if(q.offset!==undefined&&(!Number.isInteger(q.offset)||q.offset<0||q.offset>1000))return null;
 return q;
 }catch{return null;}
}
const normal=(s:unknown)=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function filterConsultation(data:any,q:Query){
 const groups=Array.isArray(data.records)?data.records:[];
 const rows=groups.filter((g:any)=>g.status!=='error').flatMap((g:any)=>Array.isArray(g.records)?g.records.map((r:any)=>({...r,source:g.source,year:g.year,checkedAt:g.checkedAt})):g);
 const records=rows.filter((r:any)=>{
  if(q.id&&r.id!==q.id)return false;
  if(q.turn&&Number(r.turn)!==q.turn)return false;
  if(q.status&&normal(r.status)!==normal(q.status))return false;
  if(q.year&&Number(r.year||String(r.date||r.dueDate||r.issuedAt||r.startsAt||r.generatedAt||'').match(/\b(?:19|20)\d{2}\b/)?.[0])!==q.year)return false;
  if(q.search&&!['name','title','description','supplier','beneficiary','amendment','category','city','region','topic','number'].some(k=>normal(r[k]).includes(normal(q.search))))return false;
  return true;
 });
 const offset=q.offset||0;
 return {...data,records:records.slice(offset),query:q,matched:records.length,offset,notice:[data.notice,groups.filter((g:any)=>g.status==='error').map((g:any)=>`${g.source} ${g.year}: consulta indisponível.`).join(' ')].filter(Boolean).join(' ')};
}
