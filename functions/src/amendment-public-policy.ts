import {createHash} from 'node:crypto';
import {AmendmentRow,MonitorConfig} from './amendments-core';

export function publicRow(row:AmendmentRow):AmendmentRow{return Object.fromEntries(Object.entries(row).filter(([,value])=>value!==undefined)) as AmendmentRow;}
export const PUBLIC_SOURCE_POLICY_VERSION='public-first-v1';
export const hasSiopAccess=(c:Partial<MonitorConfig>)=>!!(c.siopToken||(c.siopCpf&&c.siopPassword));
export function publicSourceRequired(source:string){return ['transparencia','transferegov','parcerias'].includes(source);}
export function publicSourcesComplete(statuses:Record<string,string>){return ['transparencia','transferegov','parcerias'].every(s=>['ok','empty'].includes(statuses[s]));}
export function sourceIsPartial(status:string){return !['ok','empty','not_configured','not_applicable'].includes(status);}
const fingerprint=(row:AmendmentRow)=>{
  const {sourcePublishedAt:_,firstObservedAt:__,diagnosticProvenance:___,...content}=row;
  return createHash('sha256').update(JSON.stringify(Object.entries(content).sort(([a],[b])=>a.localeCompare(b)))).digest('hex');
};
/** Missing rows are not removals. Only a valid matching connector baseline yields alerts. */
export function publicMonitorDelta(previous:readonly AmendmentRow[]|null,current:readonly AmendmentRow[],observedAt:string){
  const old=new Map((previous||[]).map(r=>[r.id,r]));
  if(old.size!==(previous||[]).length||new Set(current.map(r=>r.id)).size!==current.length)throw new Error('Identificadores repetidos no monitor; mudança não confirmada.');
  const rows=current.map(r=>publicRow({...r,firstObservedAt:old.get(r.id)?.firstObservedAt||observedAt}));
  const changed=previous===null?[]:rows.filter(r=>!old.has(r.id)||fingerprint(old.get(r.id)!)!==fingerprint(r));
  return {rows,changed};
}

export function sourceRefreshDeferred(input:{scopeMatches:boolean;connectorMatches:boolean;configMatches:boolean;retryAfterAt:number|null;checkedAt:number|null;message:string},now:number,cooldownMs:number,force:boolean){
  if(!input.scopeMatches)return false;
  const rateLimited=/HTTP 429/i.test(input.message);
  if(input.retryAfterAt!==null&&input.retryAfterAt>now&&(!force||rateLimited))return true;
  if(force)return false;
  return input.connectorMatches&&input.configMatches&&input.checkedAt!==null&&input.checkedAt>now-cooldownMs;
}
/** Repeated delivery is idempotent; a real A→B→A transition can produce a new alert. */
export function publicEventId(scope:string,source:string,row:AmendmentRow,previous?:AmendmentRow,revision=0){
  return createHash('sha256').update(JSON.stringify([scope,source,row.id,previous?fingerprint(previous):null,fingerprint(row),revision])).digest('hex');
}
export function verifiedBudgetRows(rows:readonly AmendmentRow[]){return rows.filter(r=>r.source==='siop'||r.source==='transparencia'&&r.officialClassification===true);}
export function verifiedIndicationDocuments(rows:readonly AmendmentRow[],code:string){
  return [...new Set(rows.filter(r=>r.amendment===code&&(r.source==='siop'||r.source==='parcerias'&&r.beneficiaryRole==='indication')).map(r=>(r.source==='siop'?r.beneficiary:r.beneficiaryDocument||'').replace(/\D/g,'')).filter(v=>/^\d{14}$/.test(v)&&! /^(\d)\1{13}$/.test(v)))];
}

export function sourceRetryAfter(value:string|null|undefined,now=Date.now()):number{
  const raw=value?.trim()||'',parsed=/^\d+$/.test(raw)?now+Number(raw)*1000:Date.parse(raw);
  return Number.isFinite(parsed)&&parsed>now&&parsed<=253402300799999?parsed:now+5*60_000;
}
export function sourceFailureRetry(failures:number,providerUntil=0,now=Date.now()){
  return Math.max(now+Math.min(60*60_000,5*60_000*2**Math.min(Math.max(failures-1,0),4)),Number.isFinite(providerUntil)?providerUntil:0);
}
