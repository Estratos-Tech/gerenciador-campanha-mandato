import type {ExecutiveData} from './whatsapp-budget-executive';

const labels:Record<string,string>={budget:'Dotação',indications:'Indicações',committed:'Empenhado',settled:'Liquidado',paid:'Pago total'};
export function organEntries(data:ExecutiveData):string[]{
  const organs=data.executiveSummary?.ministries.organs??[];
  const lines=organs.map(organ=>[`${organ.year} — ${organ.code} · ${organ.name}: ${organ.amendments} emenda(s) com classificação.`,
    ...organ.metrics.map(metric=>`${labels[metric.key]}: ${metric.knownAmount===null?'indisponível':
      metric.knownAmount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+' de parcelas conhecidas'}; ${metric.coverage==='conflict'?'conflito':metric.coverage==='partial'?'cobertura parcial':'cobertura indisponível'}.`)].join('\n'));
  if(!organs.length)lines.push('Classificação por ministério/órgão indisponível neste recorte. Não confirma ausência de destinação.');
  lines.push(...(data.exercises??[]).map(exercise=>`${exercise.year}: posição ${exercise.generatedAt?new Date(exercise.generatedAt).toISOString():'indisponível'}.`));
  return lines;
}
export function renderBudgetOrgans(data:ExecutiveData,withEntries=true):string{
  const summary=data.executiveSummary;if(!summary)return data.notice;
  const period=summary.year===null?summary.years.join(', '):String(summary.year);
  const lines=[`Emendas por ministério/órgão orçamentário — ${period}`,
    `Universo autorizado: ${summary.amendments} emenda(s); ${summary.ministries.unclassifiedAmendments} com classificação incompleta.`,
    'Subtotais de parcelas atribuíveis; totais completos dos órgãos e taxas indisponíveis. Ausência de valor não é zero.',
    'Classificação oficial da UO no respectivo exercício. Uma emenda pode aparecer em mais de um órgão; contagens não são aditivas.'];
  if(!summary.scopeComplete)lines.push('Cobertura parcial do retrato.');
  if(data.unavailableYears?.length)lines.push(`Exercícios sem retrato confirmado: ${data.unavailableYears.join(', ')}.`);
  if(summary.year===null)lines.push('Valores nominais sem correção monetária; órgãos de exercícios distintos permanecem separados.');
  if(withEntries)lines.push(...organEntries(data));
  lines.push(data.notice,'Pagamento publicado não confirma crédito bancário.');return lines.join('\n');
}
