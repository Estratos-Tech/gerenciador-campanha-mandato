import type {AmendmentFinancialProjection,FinancialMetricKey} from './amendment-financial-projection';
import type {ReconciliationConflict} from './amendment-reconciliation';

export type BudgetBandInput={
  amendment:string;
  financial?:AmendmentFinancialProjection;
  conflicts?:readonly Pick<ReconciliationConflict,'amendment'|'id'>[];
};
const bandKeys=['conflict','paid','committed_unpaid','budget_uncommitted','unconfirmed'] as const;
type BudgetBand=typeof bandKeys[number];

function confirmedCents(row:BudgetBandInput,key:FinancialMetricKey):number|null {
  const metric=row.financial?.metrics?.[key];
  if(metric?.coverage!=='confirmed'||typeof metric.amount!=='number'||!Number.isFinite(metric.amount))return null;
  const cents=Math.round(metric.amount*100);
  return Number.isSafeInteger(cents)?cents:null;
}

function assignment(row:BudgetBandInput){
  const paid=confirmedCents(row,'paid');
  const committed=confirmedCents(row,'committed');
  const budget=confirmedCents(row,'budget');
  const conflictIds=(row.conflicts??[]).filter(conflict=>conflict.amendment===row.amendment&&
    typeof conflict.id==='string'&&conflict.id.length>0).map(conflict=>conflict.id);
  const metricConflicts=Object.entries(row.financial?.metrics??{})
    .filter(([,metric])=>metric.coverage==='conflict').map(([key])=>key);
  const evidence={conflictIds,metricConflicts,hasPositivePaidAmount:paid===null?null:paid>0};
  if(conflictIds.length||metricConflicts.length)return {
    amendment:row.amendment,band:'conflict' as const,reason:'RECORDED_CONFLICT' as const,...evidence,
  };
  if(paid!==null&&paid>0)return {
    amendment:row.amendment,band:'paid' as const,reason:'POSITIVE_PAID_CONFIRMED' as const,...evidence,
  };
  if(paid===0&&committed!==null&&committed>0)return {
    amendment:row.amendment,band:'committed_unpaid' as const,reason:'COMMITTED_AND_ZERO_PAID_CONFIRMED' as const,...evidence,
  };
  if(paid===0&&committed===0&&budget!==null&&budget>0)return {
    amendment:row.amendment,band:'budget_uncommitted' as const,reason:'BUDGET_AND_ZERO_EXECUTION_CONFIRMED' as const,...evidence,
  };
  return {amendment:row.amendment,band:'unconfirmed' as const,reason:'NO_CONFIRMED_BAND' as const,...evidence};
}

/** Call after the summary has validated scope and uniqueness of the projections. */
export function projectMandatoBudgetBands(rows:readonly BudgetBandInput[]){
  const counts:Record<BudgetBand,number>={conflict:0,paid:0,committed_unpaid:0,budget_uncommitted:0,unconfirmed:0};
  const assignments=rows.map(assignment);
  for(const item of assignments)counts[item.band]++;
  return {version:1 as const,precedence:[...bandKeys],counts,assignments};
}
