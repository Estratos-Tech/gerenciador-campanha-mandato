import type {Unified} from './amendments-types';
import {reportCnpj} from './amendment-report-projection';

export const dashboardFields=[['budget','Dotação atual'],['committed','Empenhado'],['paid','Pago'],['withoutCommitment','Sem empenho']] as const;
export function dashboardModel(rows:readonly Unified[]){
  const unique=[...new Map(rows.map(row=>[row.amendment,row])).values()];
  const metrics=dashboardFields.map(([key,label])=>{
    const confirmed=unique.map(row=>row.financial?.metrics[key]).filter(metric=>metric?.coverage==='confirmed'&&metric.amount!==null&&Number.isFinite(metric.amount));
    return {key,label,amount:confirmed.length?confirmed.reduce((sum,metric)=>sum+metric!.amount!,0):null,covered:confirmed.length,total:unique.length};
  });
  const beneficiaries=new Map<string,{key:string;document:string|null;names:Set<string>;amendments:Map<string,Unified>}>();
  for(const row of unique)for(const record of row.rows||[]){
    if(record.amendment!==row.amendment||(record.year!==undefined&&record.year!==row.essential?.year))continue;
    const document=reportCnpj(record.beneficiaryDocument||'')||reportCnpj(record.beneficiary||'');
    if(record.officialClassification&&!document)continue;
    if(!document&&!record.beneficiary?.trim())continue;
    // Without a full CNPJ, names never unite identities across records or sources.
    const key=document||JSON.stringify([row.amendment,record.source,record.id]);
    const item=beneficiaries.get(key)||{key,document,names:new Set<string>(),amendments:new Map<string,Unified>()};
    if(record.beneficiary&&!reportCnpj(record.beneficiary))item.names.add(record.beneficiary);
    item.amendments.set(row.amendment,row);beneficiaries.set(key,item);
  }
  const paid=unique.filter(row=>{const metric=row.financial?.metrics.paid;return metric?.coverage==='confirmed'&&metric.amount!==null&&metric.amount>0;}).length;
  const pending=unique.filter(row=>{const metric=row.financial?.metrics.withoutCommitment;return metric?.coverage==='confirmed'&&metric.amount!==null&&metric.amount>0;}).length;
  const incomplete=unique.filter(row=>dashboardFields.some(([key])=>row.financial?.metrics[key]?.coverage!=='confirmed'||row.financial.metrics[key].amount===null)).length;
  return {metrics,beneficiaries:[...beneficiaries.values()],total:unique.length,paid,pending,incomplete};
}
