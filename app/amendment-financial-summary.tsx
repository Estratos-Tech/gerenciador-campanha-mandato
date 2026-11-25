export type FinancialCoverage='confirmed'|'partial'|'unavailable'|'conflict';
export type FinancialMemoryItem={source:string;sourceRecordId:string;value:number|null;deduplicationKey:string;snapshotAt:string|null;status:string;reason:string};
export type FinancialMetric={amount:number|null;coverage:FinancialCoverage;formula:string;included:FinancialMemoryItem[];excluded:FinancialMemoryItem[]};
export type AmendmentFinancialProjection={
  amendment:string;paidIncludesRemains:true;reconciliationAlert:string|null;
  sourceCoverage:{source:string;status:string;message?:string;checkedAt?:string|null;successAt?:string|null;sourcePublishedAt?:string|null}[];
  metrics:Record<'budget'|'indications'|'proposals'|'committed'|'paidInYear'|'remainsPaid'|'paid'|'withoutCommitment'|'withoutIndication'|'excessIndication'|'indicatedNotCommitted',FinancialMetric>;
};

const money=(value:number|null)=>value===null?'Não informado':value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const snapshotText=(value:string)=>{const parsed=new Date(value);return Number.isNaN(parsed.getTime())?value:parsed.toLocaleString('pt-BR');};
const coverageLabel:Record<FinancialCoverage,string>={confirmed:'Confirmado',partial:'Cobertura parcial',unavailable:'Sem confirmação',conflict:'Conferência necessária'};
const sourceLabel:Record<string,string>={siop:'SIOP',parcerias:'Transferegov — Parcerias',transferegov:'Transferegov — transferências especiais','investsus-fns':'FNS — portal público',transparencia:'Portal da Transparência',projection:'Cálculo da emenda'};
type FinancialMetricKey=keyof AmendmentFinancialProjection['metrics'];
const fields:{key:FinancialMetricKey;label:string;note?:string;conditional?:boolean}[]=[
  {key:'budget',label:'Dotação atual'},
  {key:'indications',label:'Indicações publicadas'},
  {key:'proposals',label:'Propostas vigentes'},
  {key:'committed',label:'Empenhado'},
  {key:'paid',label:'Pago',note:'Inclui pago no exercício e restos pagos.'},
  {key:'withoutCommitment',label:'Sem empenho'},
  {key:'withoutIndication',label:'Sem indicação'},
  {key:'excessIndication',label:'Indicações acima da dotação',conditional:true},
  {key:'indicatedNotCommitted',label:'Indicado ainda não empenhado',conditional:true},
];
const metricSources:Partial<Record<FinancialMetricKey,string[]>>={budget:['siop'],indications:['siop','parcerias'],proposals:['transferegov','parcerias','investsus-fns'],committed:['transparencia'],paidInYear:['transparencia'],remainsPaid:['transparencia'],paid:['transparencia']};
const sourceStatusReason=(financial:AmendmentFinancialProjection,key:FinancialMetricKey)=>{
  const expected=metricSources[key]||[];
  const relevant=financial.sourceCoverage.filter(item=>expected.includes(item.source));
  const problems=relevant.filter(item=>item.status!=='ok');
  if(problems.length)return problems.map(item=>`${sourceLabel[item.source]||item.source}: ${item.message||({not_configured:'complemento não ativado',partial:'cobertura parcial',unavailable:'fonte indisponível',error:'falha na coleta',never_checked:'fonte ainda não consultada'}[item.status]||`situação ${item.status}`)}.`).join(' ');
  if(expected.length&&!relevant.length)return `Não há informação de cobertura para ${expected.map(source=>sourceLabel[source]||source).join(', ')}.`;
  return '';
};
export const metricReason=(financial:AmendmentFinancialProjection,key:FinancialMetricKey)=>{
  const metric=financial.metrics[key];
  if(metric.coverage==='conflict')return 'As fontes não foram conciliadas para este indicador; o total foi bloqueado para conferência. Consulte os registros incluídos e excluídos.';
  if(key==='indications'&&metric.coverage==='partial'&&metric.excluded.some(item=>item.source==='parcerias'&&/FNAS corrobora/.test(item.reason)))return 'O valor do SIOP coincide com as programações FNAS por CNPJ, mas a exportação FNAS tem cobertura parcial e Parcerias publica valores diferentes. O valor conhecido fica visível sem confirmar os saldos derivados.';
  if(key==='withoutCommitment'||key==='withoutIndication'||key==='excessIndication'||key==='indicatedNotCommitted'){
    const operands=key==='withoutCommitment'?[['dotação',financial.metrics.budget],['empenhado',financial.metrics.committed]]:key==='indicatedNotCommitted'?[['indicações',financial.metrics.indications],['empenhado',financial.metrics.committed]]:[['dotação',financial.metrics.budget],['indicações',financial.metrics.indications]];
    const missing=operands.filter(([,operand])=>(operand as FinancialMetric).amount===null||(operand as FinancialMetric).coverage!=='confirmed').map(([label])=>label);
    return missing.length?`Cálculo bloqueado porque ${missing.join(' e ')} ${missing.length>1?'não possuem confirmação completa':'não possui confirmação completa'}. O bloqueio evita fabricar saldos.`:'Todos os operandos estão confirmados; o resultado nunca é menor que zero.';
  }
  const sourceProblem=sourceStatusReason(financial,key);
  if(metric.amount===null&&key==='proposals'){
    const excluded=metric.excluded.map(item=>item.reason).join(' ');
    if(/global|não atribuído/i.test(excluded))return `As fontes publicaram proposta, mas somente com valor global ou sem parcela atribuída à emenda; esse valor foi excluído. ${sourceProblem}`.trim();
    if(/situação não (?:classificada como )?vigente/i.test(excluded))return `As propostas encontradas não possuem situação classificada como vigente. ${sourceProblem}`.trim();
    return `Nenhuma proposta vigente com valor especificamente atribuído à emenda foi confirmada. ${sourceProblem}`.trim();
  }
  if(metric.amount===null)return `Nenhuma parcela monetária foi confirmada. ${sourceProblem}`.trim();
  if(metric.coverage==='partial')return `O valor conhecido foi preservado, mas não confirma a totalidade porque uma fonte está parcial ou indisponível. ${sourceProblem}`.trim();
  return 'O valor foi calculado somente com parcelas confirmadas e após a deduplicação prevista para este indicador.';
};

function MethodHelp({financial,field}:{financial:AmendmentFinancialProjection;field:typeof fields[number]}){
  const metric=financial.metrics[field.key];
  return <details className="amendment-financial-method"><summary aria-label={`Como foi calculado: ${field.label}`} title={`Como foi calculado: ${field.label}`}><span aria-hidden="true">ⓘ</span> Como foi calculado</summary><div><p><strong>Método:</strong> {metric.formula}</p><p><strong>Razão neste retrato:</strong> {metricReason(financial,field.key)}</p></div></details>;
}

function Memory({metric}:{metric:FinancialMetric}){
  return <div className="amendment-financial-memory">
    <p>{metric.formula}</p>
    <p className="font-semibold">Parcelas incluídas ({metric.included.length})</p>
    {metric.included.length?<ul>{metric.included.map((item,index)=><li key={`${item.source}:${item.sourceRecordId}:${index}`}><strong>{sourceLabel[item.source]||item.source}</strong> · <span className="font-mono break-all">{item.sourceRecordId}</span> · {money(item.value)}{item.snapshotAt?` · retrato ${snapshotText(item.snapshotAt)}`:''}<span className="block text-muted-foreground">{item.reason}</span></li>)}</ul>:<p>Nenhuma parcela confirmada para este total.</p>}
    {metric.excluded.length>0&&<><p className="font-semibold">Parcelas excluídas ({metric.excluded.length})</p><ul>{metric.excluded.map((item,index)=><li key={`${item.source}:${item.sourceRecordId}:excluded:${index}`}><strong>{sourceLabel[item.source]||item.source}</strong> · <span className="font-mono break-all">{item.sourceRecordId}</span>{item.value!==null?` · ${money(item.value)}`:''}<span className="block text-muted-foreground">{item.reason}</span></li>)}</ul></>}
  </div>;
}

export function AmendmentFinancialSummary({financial,compact=false}:{financial:AmendmentFinancialProjection;compact?:boolean}){
  const visible=fields.filter(field=>{const metric=financial.metrics[field.key];return !field.conditional||metric!==undefined&&metric.amount!==null&&metric.amount>0;});
  if(compact)return <div className="vals" aria-label="Indicadores financeiros consolidados da emenda">{visible.map(field=>{const metric=financial.metrics[field.key];return <div key={field.key} className={`val${field.key==='withoutCommitment'?' val-saldo':''}${field.key==='excessIndication'?' val-indicar':''}`} title={`${field.label}: ${metric.formula}`}>
    <div className="rot">{field.label}</div><div className="num">{money(metric.amount)}</div><small className="amendment-metric-coverage" data-coverage={metric.coverage}>{coverageLabel[metric.coverage]}</small>
  </div>;})}{financial.reconciliationAlert&&<p role="alert" className="financial-alert">{financial.reconciliationAlert}</p>}</div>;
  return <section className={`amendment-financial-summary${compact?' amendment-financial-summary--compact':''}`} aria-label="Indicadores financeiros consolidados da emenda">
    <div className="amendment-financial-grid">{visible.map(field=>{const metric=financial.metrics[field.key];return <div key={field.key} className={field.key==='excessIndication'?'amendment-financial-indicator amendment-financial-indicator--alert':'amendment-financial-indicator'}>
      <span>{field.label}</span><strong>{money(metric.amount)}</strong><small>{coverageLabel[metric.coverage]}{field.note?` · ${field.note}`:''}</small>
      {!compact&&<MethodHelp financial={financial} field={field}/>}
      {!compact&&<details><summary>Ver composição</summary><Memory metric={metric}/></details>}
    </div>;})}</div>
    {financial.reconciliationAlert&&<p role="alert" className="amendment-financial-alert">{financial.reconciliationAlert}</p>}
    {!compact&&<details className="amendment-financial-paid-detail"><summary>Composição do valor pago</summary><div className="grid gap-3 sm:grid-cols-2"><div><span>Pago no exercício</span><strong>{money(financial.metrics.paidInYear.amount)}</strong><small>{coverageLabel[financial.metrics.paidInYear.coverage]}</small></div><div><span>Restos a pagar pagos</span><strong>{money(financial.metrics.remainsPaid.amount)}</strong><small>{coverageLabel[financial.metrics.remainsPaid.coverage]}</small></div></div></details>}
  </section>;
}
