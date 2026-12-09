import type { Unified, Row } from '../app/amendments-types';
import type { AmendmentRow } from '../functions/src/amendments-core';
import { projectAmendmentFinancials } from '../functions/src/amendment-financial-projection';
import { prototypeAmendment } from '../app/amendment-prototype-model';
import { amendmentBadgeKeys } from '../app/amendments-advanced-filter-model';
import { reportSources } from '../app/amendment-report-projection';
import report from '../app/stitch-test/fixtures/consultation-report.json';

export const reportProvenance = report.provenance;
export type SampleAmendment = {
  code: string; year: number; type: string; organ: string; program: string;
  title: string; beneficiary: string; amount: number; committed: number | null; paid: number | null;
  status: string; locations: {uf:string;municipality:string}[]; badges: string[]; source: string;
};

function buildSnapshot(entry: typeof report.amendments[number]): Unified {
  const {code,year,records,observedTotals:totals}=entry;
  const basis:Row = {id:`report-budget-${code}`,source:'siop',amendment:code,year,beneficiary:'',status:'Dotação informada no relatório arquivado',date:'',amount:null,detail:'Valor de entrada do relatório, sem consulta oficial atual.',payment:false,budgetAmount:totals.budget,officialClassification:true,budgetUnitName:entry.unitName,actionCode:entry.actionCode,actionName:entry.actionName};
  // Preserve aggregate commitments separately from per-beneficiary proposal amounts.
  const execution:Row={id:`report-execution-${code}`,source:'transparencia',amendment:code,year,beneficiary:'',status:'Total empenhado informado no relatório arquivado',date:'',amount:null,detail:'Total da emenda; não atribuído a um beneficiário.',payment:false,committed:totals.committed,beneficiaryRole:'execution'};
  // Canonical FNAS adapter identity, selected by the explicit fund name in the report.
  const budgetUnits=entry.unitName==='Fundo Nacional de Assistência Social'?['55901']:[];
  const observations = records.map(record=>({...record,...(budgetUnits.length?{budgetUnit:budgetUnits[0]}:{}),object:('proposalType' in record?record.proposalType:'')||'',amount:record.amount})) as Row[];
  const indications:Row[]=entry.allocations.map(allocation=>{const observed=observations.find(record=>(record as Row&{sourceRow?:number}).sourceRow===allocation.sourceRow);return {id:allocation.id,source:'siop',amendment:code,year,beneficiary:allocation.beneficiary,beneficiaryDocument:allocation.beneficiaryDocument||undefined,municipality:observed?.municipality,uf:observed?.uf,status:'Indicação informada no relatório arquivado',date:'',amount:null,beneficiaryAmount:allocation.amount,budgetProgrammingCode:'report-input',budgetClassificationCode:allocation.id,beneficiaryRole:'indication',detail:'Indicação do relatório por beneficiário/grupo; não soma novamente o total repetido nas propostas.',payment:false};});
  // Avoid counting the original indication-only row twice in the financial projector.
  const financialRows=[basis,execution,...observations.map(record=>record.source==='siop'?{...record,beneficiaryAmount:undefined}:record),...indications];
  const financial=projectAmendmentFinancials(code,financialRows as AmendmentRow[]);
  financial.metrics.paid={amount:totals.paid,coverage:totals.paid===null?'unavailable':'partial',formula:'Total pago informado no relatório arquivado. A composição entre pago no exercício e restos pagos não está disponível.',included:totals.paid===null?[]:[{source:'saved-html-report',sourceRecordId:`report-paid-${code}`,value:totals.paid,deduplicationKey:`${code}:reported-paid`,snapshotAt:report.provenance.snapshotDate,status:'archived',reason:'Total do relatório fornecido; não distribuído artificialmente entre exercício e restos.'}],excluded:[]};
  if(entry.indicationVisibility==='unavailable'){
    const metric=financial.metrics.indications;
    metric.coverage=metric.amount===null?'unavailable':'partial';
    for(const key of ['withoutIndication','excessIndication','indicatedNotCommitted'] as const)financial.metrics[key]={amount:null,coverage:'unavailable',formula:'A visibilidade das indicações é incompleta no relatório; cálculo não confirmado.',included:[],excluded:[]};
  }
  return {id:code,amendment:code,rows:financialRows,essential:{year,rp:entry.rp,amendment:code,budgetUnits,beneficiaries:[...new Set(observations.map(row=>row.beneficiary))],commitments:[],liquidations:[],payments:[],totalPaid:totals.paid,clientAttributedPaid:null,clientAttributionStatus:'not_confirmed'},financial,conflicts:[],paymentStatus:'',paid:totals.paid,committed:totals.committed,settled:null,programIdentities:entry.programCode?[{key:`report:${year}:${entry.programCode}`,source:'transferegov',code:entry.programCode,name:null,ministry:entry.organName,ministryCode:entry.organCode,...(entry.programEndDate?{endDate:entry.programEndDate}:{})}]:[]};
}
const snapshots=new Map(report.amendments.map(entry=>[entry.code,buildSnapshot(entry)]));
export function toUnified(row: Pick<SampleAmendment,'code'>):Unified {
  const value=snapshots.get(row.code);
  if(!value)throw new Error('Emenda não encontrada na fixture do relatório.');
  return value;
}
export const samples:SampleAmendment[]=report.amendments.map(entry=>{
  const row=toUnified(entry),view=prototypeAmendment(row);
  const locations=[...new Map(row.rows.filter(record=>record.municipality&&record.uf).map(record=>[`${record.uf}:${record.municipality}`,{uf:record.uf!,municipality:record.municipality!}])).values()];
  return {code:entry.code,year:entry.year,type:entry.rp,organ:`${entry.organCode} · ${entry.organName}`,program:entry.programCode||'Programa não publicado',title:entry.actionName,beneficiary:row.essential.beneficiaries.join(' · '),amount:entry.observedTotals.budget!,committed:entry.observedTotals.committed,paid:entry.observedTotals.paid,status:view.proposal.label,locations,badges:[...amendmentBadgeKeys(row)],source:[...new Set(row.rows.map(record=>reportSources[record.source]||record.source))].join(' · ')};
});
export const money=(value:number|null)=>value===null?'Não informado':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:2}).format(value);
export const filterOptions={years:['2026','2025'],types:['RP6','RP7','RP8','RP9','RP3','RP5'],organs:[...new Set(samples.map(item=>item.organ))],programs:[...new Set(samples.map(item=>item.program))],states:[...new Set(samples.flatMap(item=>item.locations.map(location=>location.uf)))],municipalities:[...new Set(samples.flatMap(item=>item.locations.map(location=>`${location.municipality} · ${location.uf}`)))],badges:['Cobertura confirmada','Cobertura parcial','Em acompanhamento']};
export type Filters={years:string[];types:string[];organs:string[];programs:string[];states:string[];municipalities:string[];badges:string[];search:string};
export const defaults:Filters={years:['2026'],types:[...new Set(samples.map(sample=>sample.type))],organs:[],programs:[],states:[],municipalities:[],badges:[],search:''};
