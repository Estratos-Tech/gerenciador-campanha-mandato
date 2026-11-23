export type FinancialCoverage='confirmed'|'partial'|'unavailable'|'conflict';
export type FinancialMemoryItem={source:string;sourceRecordId:string;value:number|null;deduplicationKey:string;snapshotAt:string|null;status:string;reason:string};
export type FinancialMetric={amount:number|null;coverage:FinancialCoverage;formula:string;included:FinancialMemoryItem[];excluded:FinancialMemoryItem[]};
export type AmendmentFinancialProjection={
  amendment:string;paidIncludesRemains:true;reconciliationAlert:string|null;
  sourceCoverage:{source:string;status:string;message?:string;checkedAt?:string|null;successAt?:string|null;sourcePublishedAt?:string|null}[];
  metrics:Record<'budget'|'indications'|'proposals'|'committed'|'paidInYear'|'remainsPaid'|'paid'|'withoutCommitment'|'withoutIndication'|'excessIndication',FinancialMetric>;
};

const money=(value:number|null)=>value===null?'Não informado':value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const snapshotText=(value:string)=>{const parsed=new Date(value);return Number.isNaN(parsed.getTime())?value:parsed.toLocaleString('pt-BR');};
const coverageLabel:Record<FinancialCoverage,string>={confirmed:'Confirmado',partial:'Cobertura parcial',unavailable:'Não informado',conflict:'Conferência necessária'};
const sourceLabel:Record<string,string>={siop:'SIOP',parcerias:'Transferegov — Parcerias',transferegov:'Transferegov — transferências especiais','investsus-fns':'FNS — portal público',transparencia:'Portal da Transparência',projection:'Cálculo da emenda'};
const fields:{key:keyof AmendmentFinancialProjection['metrics'];label:string;note?:string;conditional?:boolean}[]=[
  {key:'budget',label:'Dotação atual'},
  {key:'indications',label:'Indicações publicadas'},
  {key:'proposals',label:'Propostas vigentes'},
  {key:'committed',label:'Empenhado'},
  {key:'paid',label:'Pago',note:'Inclui pago no exercício e restos pagos.'},
  {key:'withoutCommitment',label:'Sem empenho'},
  {key:'withoutIndication',label:'Sem indicação'},
  {key:'excessIndication',label:'Indicações acima da dotação',conditional:true},
];

function Memory({metric}:{metric:FinancialMetric}){
  return <div className="amendment-financial-memory">
    <p>{metric.formula}</p>
    <p className="font-semibold">Parcelas incluídas ({metric.included.length})</p>
    {metric.included.length?<ul>{metric.included.map((item,index)=><li key={`${item.source}:${item.sourceRecordId}:${index}`}><strong>{sourceLabel[item.source]||item.source}</strong> · <span className="font-mono break-all">{item.sourceRecordId}</span> · {money(item.value)}{item.snapshotAt?` · retrato ${snapshotText(item.snapshotAt)}`:''}<span className="block text-muted-foreground">{item.reason}</span></li>)}</ul>:<p>Nenhuma parcela confirmada para este total.</p>}
    {metric.excluded.length>0&&<><p className="font-semibold">Parcelas excluídas ({metric.excluded.length})</p><ul>{metric.excluded.map((item,index)=><li key={`${item.source}:${item.sourceRecordId}:excluded:${index}`}><strong>{sourceLabel[item.source]||item.source}</strong> · <span className="font-mono break-all">{item.sourceRecordId}</span>{item.value!==null?` · ${money(item.value)}`:''}<span className="block text-muted-foreground">{item.reason}</span></li>)}</ul></>}
  </div>;
}

export function AmendmentFinancialSummary({financial,compact=false}:{financial:AmendmentFinancialProjection;compact?:boolean}){
  const visible=fields.filter(field=>!field.conditional||financial.metrics[field.key].amount!==null&&financial.metrics[field.key].amount!>0);
  return <section className={`amendment-financial-summary${compact?' amendment-financial-summary--compact':''}`} aria-label="Indicadores financeiros consolidados da emenda">
    <div className="amendment-financial-grid">{visible.map(field=>{const metric=financial.metrics[field.key];return <div key={field.key} className={field.key==='excessIndication'?'amendment-financial-indicator amendment-financial-indicator--alert':'amendment-financial-indicator'}>
      <span>{field.label}</span><strong>{money(metric.amount)}</strong><small>{coverageLabel[metric.coverage]}{field.note?` · ${field.note}`:''}</small>
      {!compact&&<details><summary>Ver composição</summary><Memory metric={metric}/></details>}
    </div>;})}</div>
    {financial.reconciliationAlert&&<p role="alert" className="amendment-financial-alert">{financial.reconciliationAlert}</p>}
    {!compact&&<details className="amendment-financial-paid-detail"><summary>Composição do valor pago</summary><div className="grid gap-3 sm:grid-cols-2"><div><span>Pago no exercício</span><strong>{money(financial.metrics.paidInYear.amount)}</strong><small>{coverageLabel[financial.metrics.paidInYear.coverage]}</small></div><div><span>Restos a pagar pagos</span><strong>{money(financial.metrics.remainsPaid.amount)}</strong><small>{coverageLabel[financial.metrics.remainsPaid.coverage]}</small></div></div></details>}
  </section>;
}
