export type FinancialCoverage='confirmed'|'partial'|'unavailable'|'conflict';
export type FinancialMemoryItem={source:string;sourceRecordId:string;value:number|null;deduplicationKey:string;snapshotAt:string|null;status:string;reason:string};
export type FinancialMetric={amount:number|null;coverage:FinancialCoverage;formula:string;included:FinancialMemoryItem[];excluded:FinancialMemoryItem[]};
export type AmendmentFinancialProjection={
  amendment:string;paidIncludesRemains:true;reconciliationAlert:string|null;
  sourceCoverage:{source:string;status:string;message?:string;checkedAt?:string|null;successAt?:string|null;sourcePublishedAt?:string|null}[];
  metrics:Record<'budget'|'indications'|'proposals'|'committed'|'paidInYear'|'remainsPaid'|'paid'|'withoutCommitment'|'withoutIndication'|'excessIndication'|'indicatedNotCommitted',FinancialMetric>;
};

const sourceLabel:Record<string,string>={siop:'SIOP',parcerias:'Transferegov — Parcerias',transferegov:'Transferegov — transferências especiais','investsus-fns':'FNS — portal público',transparencia:'Portal da Transparência',projection:'Cálculo da emenda'};
type FinancialMetricKey=keyof AmendmentFinancialProjection['metrics'];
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

