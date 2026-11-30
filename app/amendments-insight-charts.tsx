import {useMemo,useState} from 'react';
import {AmendmentNumberLink} from './amendment-number-link';
import type {Coverage,Unified} from './amendments-types';
import {reportMoney} from './amendment-report-projection';
import {amendmentsQueryLimitsHref} from './amendments-query-limits';
import {
  amendmentCoverageMatrix,amendmentExecutionComparison,amendmentProposalSituations,
  amendmentTerritoryRanking,insightMetricKeys,proposalSituationLabels,
} from './amendments-dashboard-model';

const metricLabels={budget:'Dotação',indications:'Indicações',proposals:'Propostas',committed:'Empenhado',paid:'Pago',municipalIndications:'Dotação municipal'};
const comparisonKeys=['budget','committed','paid'] as const;
const territoryKeys=['municipalIndications','committed','paid'] as const;
type TerritoryKey=typeof territoryKeys[number];
const situationOrder=['complementation','overdue','analysis','formalization','approved','awaitingPayment','paid','other'] as const;
const coverageLabels:Record<string,string>={confirmed:'Confirmado',partial:'Parcial',conflict:'Conflito',unavailable:'Indisponível',not_available:'Indisponível',not_applicable:'Não se aplica'};

export function AmendmentsInsightCharts({rows,sources,loading,onSelectAmendment}:{rows:readonly Unified[];sources:readonly Coverage[];loading:boolean;onSelectAmendment:(amendment:string)=>void}){
  const situations=useMemo(()=>amendmentProposalSituations(rows,sources),[rows,sources]);
  const matrix=useMemo(()=>amendmentCoverageMatrix(rows),[rows]);
  const execution=useMemo(()=>amendmentExecutionComparison(rows),[rows]);
  const situationMax=Math.max(1,...Object.values(situations.counts));
  const executionMax=Math.max(1,...execution.flatMap(item=>comparisonKeys.map(key=>item[key]||0)));
  const contexts=useMemo(()=>new Map(matrix.map(item=>[item.amendment,item])),[matrix]);
  const pending=loading&&!rows.length;
  const empty=pending?<div className="insight-loading" role="status"><span className="sr-only">Carregando gráfico…</span><span className="loading-skeleton line"/><span className="loading-skeleton line"/><span className="loading-skeleton line"/></div>:<p className="chart-empty">Informação indisponível neste retrato.</p>;
  return <section className="insight-grid insight-grid-more" aria-label="Análises complementares das emendas">
    <article className="card panel" aria-labelledby="proposal-situations-title">
      <header className="panel-head"><div><p className="eyebrow">Situação operacional</p><h2 id="proposal-situations-title">Situação das propostas</h2><p>Propostas vigentes identificadas no retrato · estados publicados</p></div></header>
      {situations.proposals?<div className="insight-bars">{situationOrder.filter(key=>situations.counts[key]>0).map(key=><div className={`insight-bar situation-${key}`} key={key}><span>{proposalSituationLabels[key]}</span><strong>{situations.counts[key]}</strong><div className="insight-track" aria-hidden="true"><i style={{width:`${situations.counts[key]/situationMax*100}%`}}/></div></div>)}</div>:situations.total&&situations.covered===situations.total&&!situations.unrepresented?<p className="chart-empty">Nenhuma proposta vigente identificada nas fontes consultadas.</p>:empty}
      {!pending&&<p className="chart-method">{situations.proposals} propostas com situação identificada · {situations.covered}/{situations.total} emendas com cobertura de propostas completa.{situations.unrepresented>0&&` ${situations.unrepresented} emendas têm valor de propostas, mas sem situação operacional classificada neste retrato.`} {situations.covered<situations.total&&<a href={amendmentsQueryLimitsHref}>Ver limites da consulta</a>}</p>}
    </article>
    <article className="card panel coverage-panel" aria-labelledby="coverage-matrix-title">
      <header className="panel-head"><div><p className="eyebrow">Qualidade da leitura</p><h2 id="coverage-matrix-title">Cobertura por emenda</h2><p>Passe sobre a emenda para ver programa, área e ação publicados</p></div></header>
      {matrix.length?<div className="insight-matrix-scroll"><table className="insight-matrix"><thead><tr><th>Emenda</th>{insightMetricKeys.map(key=><th key={key}>{metricLabels[key]}</th>)}</tr></thead><tbody>{matrix.map(item=><tr key={item.amendment}><th><AmendmentNumberLink context={item} onClick={()=>onSelectAmendment(item.amendment)}/></th>{item.cells.map(cell=><td key={cell.key}><span className={`matrix-cell matrix-${cell.coverage}`} title={`${metricLabels[cell.key]}: ${coverageLabels[cell.coverage]||cell.coverage}${cell.coverage==='confirmed'?` · ${reportMoney(cell.amount)}`:''}`} aria-label={`${metricLabels[cell.key]}: ${coverageLabels[cell.coverage]||cell.coverage}`}>{cell.coverage==='confirmed'?'✓':cell.coverage==='conflict'?'!':'—'}</span></td>)}</tr>)}</tbody></table></div>:empty}
      {!pending&&<p className="chart-method">✓ Confirmado · — Parcial ou indisponível · ! Conflito. <a href={amendmentsQueryLimitsHref}>Ver limites da consulta</a></p>}
    </article>
    <article className="card panel" aria-labelledby="execution-comparison-title">
      <header className="panel-head"><div><p className="eyebrow">Comparação por emenda</p><h2 id="execution-comparison-title">Dotação, empenhado e pago</h2><p>Uma escala para todas as emendas · valores confirmados por etapa</p></div></header>
      {execution.length?<><div className="comparison-legend" aria-label="Legenda do gráfico">{comparisonKeys.map(key=><span className={`comparison-${key}`} key={key}><i aria-hidden="true"/>{metricLabels[key]}</span>)}<small>Escala até {reportMoney(executionMax)}</small></div><div className="comparison-plot" role="group" aria-label="Comparação financeira das emendas">{execution.map(item=><div className="comparison-row" key={item.amendment}><AmendmentNumberLink context={contexts.get(item.amendment)!} onClick={()=>onSelectAmendment(item.amendment)}/><div className="comparison-series">{comparisonKeys.map(key=><div className={`comparison-line comparison-${key}`} key={key} title={`${metricLabels[key]}: ${item[key]===null?'Não informado':reportMoney(item[key])}`}><span className="comparison-key">{metricLabels[key]}</span><span className="comparison-track" aria-hidden="true"><i style={{width:`${item[key]===null?0:item[key]!/executionMax*100}%`}}/></span><strong>{item[key]===null?'—':reportMoney(item[key])}</strong></div>)}</div></div>)}</div></>:empty}
      {!pending&&<p className="chart-method">As três barras de cada emenda compartilham a mesma escala. Elas representam etapas independentes e não devem ser somadas. “—” indica informação indisponível.</p>}
    </article>

  </section>;
}


/** Preserves the ranking projection and authorized snapshot; only its presentation location changes. */
export function AmendmentsMunicipalityRanking({rows,loading}:{rows:readonly Unified[];loading:boolean}){
  const [territoryMetric,setTerritoryMetric]=useState<TerritoryKey>('municipalIndications');
  const territory=useMemo(()=>amendmentTerritoryRanking(rows),[rows]);
  const rankedTerritories=territory.items.filter(item=>{
    const metric=item.metrics[territoryMetric];
    return metric.amount!==null;
  }).sort((a,b)=>b.metrics[territoryMetric].amount!-a.metrics[territoryMetric].amount!||a.name.localeCompare(b.name,'pt-BR'));
  const territoryMax=Math.max(1,...rankedTerritories.map(item=>item.metrics[territoryMetric].amount||0));
  const pending=loading&&!rows.length;
  const empty=<div className="insight-loading" role="status"><span className="sr-only">Carregando ranking…</span><span className="loading-skeleton line"/><span className="loading-skeleton line"/></div>;
  return (
    <details className="card panel municipality-ranking-panel map-disclosure" aria-labelledby="territory-ranking-title">
      <summary><span><small>Leitura territorial</small><strong id="territory-ranking-title">Ranking de municípios</strong></span><small>Parcelas municipais conhecidas</small></summary><div className="municipality-ranking-content">
      <div className="territory-metric-tabs" role="group" aria-label="Indicador do ranking municipal">{territoryKeys.map(key=><button type="button" key={key} aria-pressed={territoryMetric===key} onClick={()=>setTerritoryMetric(key)}>{metricLabels[key]}</button>)}</div>
      {rankedTerritories.length?<ol className="insight-territory-list">{rankedTerritories.slice(0,8).map((item,index)=>{const metric=item.metrics[territoryMetric];return <li key={`${item.uf}:${item.name}`}><div><strong><small>{String(index+1).padStart(2,'0')}</small> {item.name} · {item.uf}</strong><span>{reportMoney(metric.amount)}</span></div><div className="insight-track" aria-hidden="true"><i style={{width:`${Math.max(0,metric.amount!/territoryMax*100)}%`}}/></div><small>{item.amendments.length} {item.amendments.length===1?'emenda vinculada':'emendas vinculadas'} · {metric.confirmed}/{metric.total} confirmadas{('coverage' in metric?metric.coverage!=='confirmed':metric.confirmed<metric.total)?' · cobertura parcial':''}</small></li>})}</ol>:pending?empty:<p className="chart-empty">Nenhum valor conhecido de {metricLabels[territoryMetric].toLowerCase()} para municípios neste retrato.</p>}
      {!pending&&<p className="chart-method">{territoryMetric==='municipalIndications'?'Indicado ao município soma somente parcelas de indicação com vínculo territorial seguro; valores conhecidos podem ter cobertura parcial. Propostas, programações e repasses não são adicionados como indicação.':'Empenhado e pago usam somente parcelas municipais comprovadas pelo backend. Valores conhecidos podem ser parciais; fontes alternativas não são somadas. Pago ou repasse publicado não confirma crédito em conta.'}</p>}
    </div></details>
  );
}
