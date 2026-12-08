import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Icon, StitchPageLoading } from '../components/stitch/components';
import { createStitchTestBudgetSource } from '../app/stitch-test/budget-source';
import { createStitchBudgetSource } from '../lib/stitch-budget-source';
import { budgetFailure, budgetLabels, coverageLabels, money, validBudgetResponse, type BudgetMetric, type BudgetResponse, type BudgetScope } from '../lib/mandato-budget-design';
import { validHousePosition, type HousePosition } from '../lib/mandato-house-design';

const bandLabels = { conflict: 'Em conflito', paid: 'Com pagamento', committed_unpaid: 'Empenhadas sem pagamento', budget_uncommitted: 'Dotação sem empenho', unconfirmed: 'Sem confirmação suficiente' } as const;
const bandColors = { conflict: 'bg-light-error dark:bg-dark-error', paid: 'bg-light-secondary dark:bg-dark-secondary', committed_unpaid: 'prime-gradient', budget_uncommitted: 'bg-light-tertiary dark:bg-dark-tertiary', unconfirmed: 'bg-light-outline-variant dark:bg-dark-outline-variant' } as const;
const text = (coverage: string) => coverageLabels[coverage as keyof typeof coverageLabels] ?? 'Indisponível';
const metric = (metrics: BudgetMetric[], key: string) => metrics.find(item => item.key === key);
const contribution = (item: BudgetMetric | undefined, amendment: string) => item?.contributions?.find(value => value.amendment === amendment);
const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const shortCode = (value: string) => `EM-${value.slice(0, 4)}-${value.slice(-4)}`;
const percent = (value: number | null | undefined) => value == null ? 'Indisponível' : `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value)}%`;

function CoverageMark({ coverage }: { coverage: string | undefined }) {
  const known = coverage === 'confirmed';
  const conflict = coverage === 'conflict';
  return <span title={text(coverage ?? 'unavailable')} className={`inline-flex w-6 h-6 items-center justify-center rounded text-label-sm ${known ? 'bg-light-secondary-container text-light-on-secondary-container' : conflict ? 'bg-light-error-container text-light-on-error-container font-bold' : 'bg-light-surface-variant text-light-on-surface-variant'}`} aria-label={text(coverage ?? 'unavailable')}>{known ? '✓' : conflict ? '!' : '—'}</span>;
}

function unavailableMessage(reason: string) {
  return reason === 'MONTHLY_HISTORY_NOT_MATERIALIZED' ? 'Indisponível: o SIOP mensal ainda não está conectado e não há retratos mensais armazenados.' : 'Indisponível: ainda não há retratos mensais comparáveis para este grupo.';
}

function ScenarioCard({ position }: { position: HousePosition | null }) {
  const scenario = position?.status === 'available' ? position.scenario : null;
  return <Card hideTitle className="lg:col-span-5" title="Cenário preditivo"><div className="flex flex-col justify-between gap-3 h-full"><div className="flex items-start justify-between gap-3"><div><span className="text-label-sm uppercase text-light-secondary dark:text-dark-secondary">Cenário Preditivo</span><h2 className="font-headline text-title-md mt-0.5">{scenario ? `Projeção simulada: ${scenario.rank}º lugar` : 'Projeção indisponível'}</h2></div><span className="shrink-0 px-2.5 py-1 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">{scenario ? 'Simulação hipotética' : 'Sem dados confirmados'}</span></div>{scenario ? <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Se os {money(position!.committedAwaitingPayment)} empenhados e ainda não pagos fossem pagos, a posição simulada iria de {position!.rank}º para {scenario.rank}º lugar. O cenário não prevê pagamento nem altera a posição publicada.</p> : <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">O C05 só apresenta a simulação quando posição, empenho pendente e universo comparável estão confirmados.</p>}</div></Card>;
}

export function StitchBudgetDashboard({ uid, tenantId, permissions, year, onDenied, registerRefresh }: { uid: string; tenantId: string; permissions: string[]; year: number; onDenied: () => void; registerRefresh: (refresh: () => void) => void }) {
  const source = useMemo(() => createStitchBudgetSource(import.meta.env.MODE.toUpperCase(), tenantId, createStitchTestBudgetSource()), [tenantId]);
  const canRead = permissions.includes('orcamento.emendas.read');
  const [data, setData] = useState<BudgetResponse | null>(null);
  const [position, setPosition] = useState<HousePosition | null>(null);
  const [positionLoading, setPositionLoading] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [selectedOrgan, setSelectedOrgan] = useState('all');
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const pdfDialog = useRef<HTMLDialogElement>(null);
  const scope: BudgetScope = { uid, tenantId, identityKey: uid, canRead, years: [2026, 2025] };
  useEffect(() => {
    let active = true;
    setLoading(true); setPositionLoading(true); setError(''); setData(null); setPosition(null); setSelectedOrgan('all'); setPdfPreviewOpen(false); setPdfError('');
    if (!scope.canRead || !scope.uid || !scope.tenantId || !scope.years.includes(year)) { setLoading(false); setPositionLoading(false); return; }
    source.unifiedSearch({ action: 'unifiedSearch', filter: { year, page: 1, programKey: 'all' } }).then(value => {
      if (!validBudgetResponse(value, year)) throw new Error('Invalid C05 projection');
      if (active) setData(value);
    }).catch(reason => {
      if (active) { const failure = budgetFailure(reason); setError(failure.message); if (failure.denied) onDenied(); }
    }).finally(() => { if (active) setLoading(false); });
    source.housePosition({ action: 'housePosition', year }).then(value => {
      if (!validHousePosition(value, year)) throw new Error('Invalid C05 house position');
      if (active) { setPosition(value); setPositionLoading(false); }
    }).catch(() => { if (active) { setPosition(null); setPositionLoading(false); } });
    return () => { active = false; };
  }, [year, uid, tenantId, canRead, onDenied, retry]);
  useEffect(() => registerRefresh(() => setRetry(value => value + 1)), [registerRefresh]);
  useEffect(() => {
    const open = () => { setPdfError(data?.executiveSummary ? '' : loading ? 'O resumo ainda está carregando. Tente abrir a prévia novamente em instantes.' : 'Nenhum retrato C05 confirmado está disponível para exportação.'); setPdfPreviewOpen(true); };
    window.addEventListener('mandato-budget-pdf-preview', open);
    return () => window.removeEventListener('mandato-budget-pdf-preview', open);
  }, [data, loading]);
  useEffect(() => {
    const dialog = pdfDialog.current;
    if (pdfPreviewOpen && dialog && !dialog.open) dialog.showModal();
    if (!pdfPreviewOpen && dialog?.open) dialog.close();
  }, [pdfPreviewOpen]);

  const summary = data?.executiveSummary;
  const metrics = summary?.metrics ?? [];
  const extensions = summary?.extensions;
  const selectedOrg = useMemo(() => summary?.ministries.organs.find(item => `${item.year}:${item.code}` === selectedOrgan), [summary, selectedOrgan]);
  const stages = [
    { key: 'budget', label: 'Autorizado (LOA)', color: 'bg-light-outline dark:bg-dark-outline' },
    { key: 'indications', label: 'Indicações Formalizadas', color: 'bg-light-tertiary dark:bg-dark-tertiary' },
    { key: 'committed', label: 'Empenhado', color: 'prime-gradient' },
    { key: 'paid', label: 'Pago', color: 'bg-light-secondary dark:bg-dark-secondary' },
  ];
  const comparisonKeys = ['budget', 'committed', 'paid'];
  const visibleAssignments = summary?.bands.assignments.slice(0, 5) ?? [];
  const comparisonScale = Math.max(1, ...comparisonKeys.flatMap(key => metrics.find(item => item.key === key)?.contributions?.map(item => item.coverage === 'confirmed' ? Math.max(0, item.amount ?? 0) : 0) ?? []));
  const matrixKeys = ['budget', 'indications', 'committed', 'paid'];
  const pdfMetric = (key: string) => metrics.find(item => item.key === key);
  async function downloadDashboardPdf() {
    if (!data || pdfDownloading) return;
    setPdfDownloading(true); setPdfError('');
    try {
      const { createBudgetDashboardPdf } = await import('../lib/mandato-budget-pdf');
      const bytes = await createBudgetDashboardPdf({ response: data, position, selectedOrgan: selectedOrg?.name ?? null });
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url; link.download = `mandato-dashboard-orcamentario-${year}.pdf`; document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      setPdfPreviewOpen(false);
    } catch {
      setPdfError('Não foi possível gerar o PDF. Tente novamente; os dados do dashboard continuam disponíveis.');
    } finally { setPdfDownloading(false); }
  }

  if (loading) return <StitchPageLoading label="Consultando resumo C05…"/>;
  return <div className="flex flex-col gap-gutter-lg min-w-0">
    {error && <Card hideTitle title="Resumo indisponível"><p role="alert">{error}</p><Button className="mt-4" onClick={() => setRetry(value => value + 1)}>Tentar novamente</Button></Card>}
    {!canRead && <Card hideTitle title="Acesso ao resumo"><p>Seu perfil não tem permissão para consultar emendas.</p></Card>}
    {summary && extensions && <>
      {(data?.partial || data?.stale || !summary.scopeComplete) && <p className="stitch-panel rounded-lg p-4 text-label-lg" role="status"><Icon name="info"/> A cobertura do retrato é parcial ou desatualizada. Ausência de informação não equivale a zero.</p>}

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch" aria-label="Posição parlamentar e cenário">
        <Card hideTitle className="lg:col-span-7" title="Benchmark Parlamentar"><div className="flex flex-col justify-between gap-4 h-full"><div className="flex items-center justify-between gap-3"><div><span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">Benchmark Parlamentar</span><h2 className="font-headline text-headline-md mt-0.5">Posição na Câmara dos Deputados</h2></div><span className="shrink-0 px-2.5 py-1 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container text-label-sm">{position?.status === 'available' ? 'Posição publicada' : 'Posição indisponível'}</span></div><div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant"><div><span className="text-body-sm">Classificação</span><strong className="block font-headline text-headline-md mt-1">{position?.status === 'available' ? <>{position.rank}º <small className="text-body-sm font-normal">de {position.totalDeputies}</small></> : 'Indisponível'}</strong></div><div><span className="text-body-sm">Cota paga</span><strong className="block font-headline text-headline-md text-light-secondary dark:text-dark-secondary mt-1">{position?.status === 'available' ? percent(position.paidPercentage) : 'Indisponível'}</strong></div><div><span className="text-body-sm">Média da Casa</span><strong className="block font-headline text-headline-md mt-1">{percent(position?.houseAveragePercentage)}</strong></div><div><span className="text-body-sm">Média da Bancada</span><strong className="block font-headline text-headline-md mt-1">{percent(position?.stateAveragePercentage)}</strong></div></div></div></Card>
        <ScenarioCard position={position}/>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch" aria-label="Indicadores orçamentários">
        {[
          { key: 'budget', label: 'Dotação Atual (LOA)', sub: `${summary.amendments} emendas`, icon: 'account_balance_wallet' },
          { key: 'indications', label: 'Indicações', sub: text(metric(metrics, 'indications')?.coverage ?? 'unavailable'), icon: 'assignment_turned_in' },
          { key: 'committed', label: 'Empenhado', sub: text(metric(metrics, 'committed')?.coverage ?? 'unavailable'), icon: 'account_balance' },
          { key: 'paid', label: 'Pago', sub: 'Pagamento publicado', icon: 'payments' },
        ].map(item => <Card hideTitle key={item.key} title={item.label}><div className="flex flex-col justify-between gap-2"><div className="flex justify-between items-center"><span className="text-label-sm uppercase">{item.label}</span><Icon name={item.icon}/></div><strong className="font-headline text-headline-md tabular-nums">{money(metric(metrics, item.key)?.amount ?? null)}</strong><span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{item.sub}</span></div></Card>)}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3" aria-label="Filtro de órgão orçamentário">
        <div className="flex flex-wrap items-center gap-2"><span className="text-label-sm uppercase text-light-outline dark:text-dark-outline mr-1">Órgão Orçamentário:</span>
          <button type="button" onClick={() => setSelectedOrgan('all')} className={`px-3 py-1 rounded-full text-label-sm ${selectedOrgan === 'all' ? 'prime-gradient text-light-on-primary dark:text-dark-on-primary' : 'bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant'}`}>Todos</button>
          {extensions.ministerialAxes.options.map(option => <button key={option.key} type="button" onClick={() => setSelectedOrgan(option.key)} className={`px-3 py-1 rounded-full text-label-sm ${selectedOrgan === option.key ? 'prime-gradient text-light-on-primary dark:text-dark-on-primary' : 'bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant'}`}>{option.name}</button>)}
        </div><span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-outline">{data?.generatedAt ? `Retrato ${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(data.generatedAt)}` : 'Atualização indisponível'}</span>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch" aria-label="Análises orçamentárias">
        <Card hideTitle title="Funil Orçamentário"><div className="flex flex-col gap-4"><div><h3 className="text-title-md">Funil Orçamentário</h3><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Conversão escalonada da LOA até o pagamento</p></div>{stages.map(stage => { const value = metric(metrics, stage.key); const progress = extensions.budgetStageProgress.stages.find(item => item.key === stage.key); return <div key={stage.key} className="flex flex-col gap-1"><div className="flex justify-between text-body-sm"><span>{stage.label}</span><strong className="tabular-nums">{money(value?.amount ?? null)}{progress?.ratePercent !== null && progress?.ratePercent !== undefined ? ` (${percent(progress.ratePercent)})` : ''}</strong></div><div className="h-3 w-full rounded-full bg-light-surface-variant dark:bg-dark-surface-variant overflow-hidden"><div className={`h-full rounded-full ${stage.color}`} style={{ width: progress?.ratePercent === null || progress?.ratePercent === undefined ? '0%' : `${Math.min(100, Math.max(0, progress.ratePercent))}%` }}/></div><span className="text-label-sm text-light-outline dark:text-dark-outline">{progress?.reason === 'CALCULATED' ? 'Percentual sobre a dotação' : text(progress?.coverage ?? 'unavailable')}</span></div>})}</div></Card>

        <Card hideTitle title="Execução Temporal"><div className="flex flex-col justify-between gap-4 h-full"><div><h3 className="text-title-md">Execução Temporal ({year})</h3><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Curva acumulada comparativa (%) · Pago ÷ Dotação</p><div className="flex flex-wrap gap-3 text-label-sm mt-3"><span>● Mandato</span><span className="text-light-outline dark:text-dark-outline">● Bancada</span><span className="text-light-outline dark:text-dark-outline">● Câmara</span></div></div><svg viewBox="0 0 420 150" className="w-full h-36 overflow-visible" role="img" aria-label={`Curva mensal de execução ${year}; séries indisponíveis`}><line x1="0" y1="30" x2="420" y2="30" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3"/><line x1="0" y1="75" x2="420" y2="75" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant" strokeDasharray="3 3"/><line x1="0" y1="120" x2="420" y2="120" stroke="currentColor" className="text-light-outline-variant dark:text-dark-outline-variant"/>{[0,1,2,3].map((index) => <text key={index} x={index * 140} y="140" className="fill-current text-light-outline dark:text-dark-outline text-[10px]">{monthNames[index * 4]}</text>)}</svg><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{unavailableMessage(extensions.temporalExecution.series[0]?.reason ?? 'MONTHLY_HISTORY_NOT_MATERIALIZED')}</p><p className="text-label-sm">Bancada e Câmara sem retratos mensais comparáveis.</p></div></Card>

        <Card hideTitle title="Distribuição por órgão"><div className="flex flex-col gap-4"><div><h3 className="text-title-md">Distribuição por Órgão</h3><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Participação financeira por classificação oficial SIOP</p></div><div className="flex flex-wrap items-center gap-5"><svg viewBox="0 0 120 120" className="w-32 h-32 shrink-0" role="img" aria-label="Distribuição financeira indisponível"><circle cx="60" cy="60" r="45" fill="none" stroke="currentColor" strokeWidth="18" className="text-light-surface-variant dark:text-dark-surface-variant"/><text x="60" y="64" textAnchor="middle" className="fill-current text-light-on-surface dark:text-dark-on-surface text-[12px]">—</text></svg><div className="flex flex-col gap-2.5 flex-1 min-w-[180px]">{(selectedOrg ? [selectedOrg] : summary.ministries.organs.slice(0, 4)).map(group => <div key={`${group.year}-${group.code}`} className="flex items-center justify-between gap-3 text-body-sm"><span>{group.name}</span><span className="font-semibold tabular-nums">{money(group.metrics.find(value => value.key === 'paid')?.amount ?? null)}</span></div>)}{!summary.ministries.organs.length && <p>Classificação oficial indisponível.</p>}</div></div><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{selectedOrgan !== 'all' ? `Órgão selecionado: ${selectedOrg?.name ?? 'sem contribuição no recorte'}.` : 'A distribuição percentual está indisponível sem cobertura financeira completa por órgão.'}</p></div></Card>

        <Card hideTitle title="Execução Territorial"><div className="flex flex-col gap-4"><div><h3 className="text-title-md">Execução Territorial</h3><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Principais municípios contemplados</p></div><div className="flex flex-col gap-3">{summary.municipalTerritory.municipalities.slice(0, 3).map(group => { const paid = group.metrics.find(value => value.key === 'paid'); return <div key={`${group.uf}-${group.municipality}`} className="flex flex-col gap-1"><div className="flex justify-between text-body-sm"><span>{group.municipality} — {group.uf}</span><strong>{money(paid?.amount ?? paid?.knownAmount ?? null)}</strong></div><div className="h-2.5 w-full rounded-full bg-light-surface-variant dark:bg-dark-surface-variant"/><span className="text-label-sm">{text(paid?.coverage ?? 'unavailable')} · parcelas conhecidas; não representam o total do município</span></div>})}{!summary.municipalTerritory.municipalities.length && <p>Detalhamento municipal indisponível.</p>}</div></div></Card>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch" aria-label="Etapas financeiras e alertas">
        <Card hideTitle title="Etapa Financeira (5 Faixas)"><div className="flex flex-col gap-4"><div className="flex items-start justify-between gap-3"><div><span className="text-label-sm uppercase">Retrato das Emendas</span><h3 className="text-title-md mt-0.5">Etapa Financeira (5 Faixas)</h3></div><span className="px-2.5 py-1 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-label-sm">{summary.amendments} emendas</span></div><div className="h-3.5 w-full rounded-full bg-light-surface-variant dark:bg-dark-surface-variant flex overflow-hidden">{Object.entries(bandLabels).map(([key]) => <div key={key} className={bandColors[key as keyof typeof bandLabels]} style={{ width: summary.amendments ? `${summary.bands.counts[key as keyof typeof bandLabels] / summary.amendments * 100}%` : '0%' }} title={`${bandLabels[key as keyof typeof bandLabels]}: ${summary.bands.counts[key as keyof typeof bandLabels]}`}/>)}</div><div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-body-sm">{Object.entries(bandLabels).map(([key, label]) => <div key={key} className="flex items-center justify-between p-2 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40"><span className="inline-flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-full ${bandColors[key as keyof typeof bandLabels]}`}/>{label}</span><strong>{summary.bands.counts[key as keyof typeof bandLabels]}</strong></div>)}</div><div className="p-3 rounded bg-light-primary-container/40 dark:bg-dark-primary-container/40 border border-light-primary/20 dark:border-dark-primary/20 flex justify-between gap-3"><span className="text-body-sm">Empenhado aguardando pagamento (incl. restos)</span><strong className="font-headline text-title-md text-light-primary dark:text-dark-primary">Indisponível · C05 não define esse subtotal</strong></div></div></Card>

        <Card hideTitle title="Indicações que Pedem Atenção"><div className="flex flex-col gap-4"><div className="flex items-start justify-between gap-3"><div><span className="text-label-sm uppercase">Leitura por Emenda</span><h3 className="text-title-md mt-0.5">Indicações que Pedem Atenção</h3></div><span className="px-2.5 py-1 rounded-full bg-light-error-container dark:bg-dark-error-container text-label-sm">{extensions.attentionIndications.eligible} em alerta</span></div><div className="flex flex-col gap-2.5">{extensions.attentionIndications.items.map(item => <article key={item.amendment} className="p-3 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-3"><div className="flex flex-col gap-0.5"><span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">{shortCode(item.amendment)}</span><span className="text-body-sm">Saldos confirmados individualmente</span></div><div className="flex flex-wrap gap-2"><span className="px-2 py-0.5 rounded-full bg-light-error-container dark:bg-dark-error-container text-label-sm">Acima da dotação: {money(item.excessIndication.amount)}</span><span className="px-2 py-0.5 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-label-sm">Não empenhado: {money(item.indicatedNotCommitted.amount)}</span></div></article>)}{!extensions.attentionIndications.items.length && <p>Nenhuma indicação com saldo confirmado positivo nesta consulta.</p>}</div></div></Card>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch" aria-label="Cobertura e comparação financeira">
        <Card hideTitle title="Matriz de Cobertura"><div className="flex flex-col gap-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><span className="text-label-sm uppercase">Qualidade da Leitura</span><h3 className="text-title-md mt-0.5">Matriz de Cobertura</h3></div><div className="flex flex-wrap gap-2 text-label-sm"><span>✓ Confirmado</span><span>! Conflito</span><span>— Sem dado</span></div></div><div className="overflow-x-auto"><table className="w-full text-left border-collapse text-body-sm"><thead><tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm"><th className="py-2 pr-3">Emenda</th>{matrixKeys.map(key => <th key={key} className="py-2 px-2 text-center">{budgetLabels[key]}</th>)}</tr></thead><tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">{visibleAssignments.map(item => <tr key={item.amendment}><td className="py-2 pr-3 font-mono text-mono-sm text-light-primary dark:text-dark-primary">{shortCode(item.amendment)}</td>{matrixKeys.map(key => <td key={key} className="py-2 px-2 text-center"><CoverageMark coverage={contribution(metric(metrics, key), item.amendment)?.coverage}/></td>)}</tr>)}</tbody></table></div><p className="text-label-sm">Exibindo até cinco emendas; estados de cobertura refletem as métricas canônicas.</p></div></Card>

        <Card hideTitle title="Dotação, Empenhado e Pago"><div className="flex flex-col gap-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><span className="text-label-sm uppercase">Escala Única</span><h3 className="text-title-md mt-0.5">Dotação, Empenhado e Pago</h3></div><div className="flex gap-2 text-label-sm"><span>● Dot.</span><span>● Emp.</span><span>● Pago</span></div></div><div className="flex flex-col gap-3 text-body-sm">{visibleAssignments.map(item => <div key={item.amendment} className="flex flex-col gap-1"><div className="flex flex-wrap justify-between gap-2"><span className="font-mono text-mono-sm">{shortCode(item.amendment)}</span><span className="tabular-nums text-right text-xs">{comparisonKeys.map(key => money(contribution(metric(metrics, key), item.amendment)?.amount ?? null)).join(' / ')}</span></div>{comparisonKeys.map(key => { const itemValue = contribution(metric(metrics, key), item.amendment); return <div key={key} className={`h-1.5 rounded-full ${key === 'budget' ? 'bg-light-outline' : key === 'committed' ? 'prime-gradient' : 'bg-light-secondary'}`} style={{ width: itemValue?.amount == null || itemValue.amount <= 0 ? '0%' : `${Math.min(100, itemValue.amount / comparisonScale * 100)}%` }} title={`${budgetLabels[key]} · ${text(itemValue?.coverage ?? 'unavailable')}`}/>})}</div>)}</div><p className="text-label-sm">Valores confirmados por emenda; — indica indisponibilidade, não valor zero.</p></div></Card>
      </section>

      <section aria-label="Limites da consulta e interpretação"><details className="rounded-lg bg-light-surface/75 dark:bg-dark-surface/75 p-gutter-md shadow-soft-premium atomic-border backdrop-blur-xl"><summary className="cursor-pointer flex items-center justify-between gap-3 text-title-md font-headline"><span>Limites da Consulta &amp; Regras de Interpretação</span><span className="text-label-sm text-light-primary dark:text-dark-primary">Expandir notas técnicas</span></summary><div className="mt-3 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant grid grid-cols-1 md:grid-cols-2 gap-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"><p><strong>Etapas distintas:</strong> Dotação, indicação, empenho, liquidação e pagamento pertencem a momentos diferentes e não devem ser somados entre si.</p><p><strong>Cobertura parcial:</strong> Ausência de confirmação não equivale a zero; parcelas municipais não representam o total do município.</p><p><strong>Execução temporal:</strong> A curva só usa posições mensais confirmadas. Totais anuais não são distribuídos entre meses.</p><p><strong>Órgãos:</strong> A seleção usa classificações oficiais SIOP; não transforma órgãos em eixos temáticos sem taxonomia.</p></div></details></section>

      <footer className="bg-light-surface/85 dark:bg-dark-surface/85 backdrop-blur-md rounded-lg border border-light-outline-variant dark:border-dark-outline-variant px-gutter-lg py-3 flex flex-wrap items-center justify-between gap-4"><span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">Saúde das Fontes Oficiais</span><div className="flex flex-wrap items-center gap-6"><div className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-light-outline"/><span className="text-body-sm font-medium">Portal da Transparência</span><span className="font-mono text-mono-sm text-light-outline dark:text-dark-outline">Estado indisponível nesta prévia</span></div><div className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-light-outline"/><span className="text-body-sm font-medium">SIOP (Orçamento)</span><span className="font-mono text-mono-sm text-light-outline dark:text-dark-outline">Conector mensal não disponível</span></div><div className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-light-outline"/><span className="text-body-sm font-medium">Transferegov</span><span className="font-mono text-mono-sm text-light-outline dark:text-dark-outline">Estado indisponível nesta prévia</span></div><div className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-light-outline"/><span className="text-body-sm font-medium">FNS (Saúde)</span><span className="font-mono text-mono-sm text-light-outline dark:text-dark-outline">Estado indisponível nesta prévia</span></div></div></footer>
      <dialog ref={pdfDialog} onClose={() => setPdfPreviewOpen(false)} aria-labelledby="budget-pdf-title" aria-describedby="budget-pdf-description" className="stitch-dialog max-w-2xl rounded-lg bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shadow-soft-premium p-gutter-lg">
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3"><div><h2 id="budget-pdf-title" className="font-headline text-title-md">Prévia do Dashboard Executivo</h2><p id="budget-pdf-description" className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Confira o retrato C05 autorizado antes de baixar o PDF. O relatório mantém a cobertura e os limites das fontes.</p></div><button type="button" onClick={() => setPdfPreviewOpen(false)} aria-label="Fechar prévia" className="stitch-icon-button"><Icon name="close"/></button></div>
          {summary ? <div className="p-4 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 text-body-sm"><div className="flex flex-wrap justify-between gap-2"><span>Recorte selecionado ({year} · {selectedOrg?.name ?? 'Todos os órgãos'}):</span><strong className="tabular-nums">{summary.amendments} emendas</strong></div><div className="flex flex-wrap justify-between gap-2"><span>Dotação total confirmada:</span><strong className="tabular-nums">{money(pdfMetric('budget')?.amount ?? null)}</strong></div><div className="flex flex-wrap justify-between gap-2"><span>Empenhado · Pago:</span><strong className="tabular-nums">{money(pdfMetric('committed')?.amount ?? pdfMetric('committed')?.knownAmount ?? null)} · {money(pdfMetric('paid')?.amount ?? pdfMetric('paid')?.knownAmount ?? null)}</strong></div><div className="flex flex-wrap justify-between gap-2"><span>Posição publicada · Simulação:</span><strong className="tabular-nums">{positionLoading ? 'Consultando posição…' : position?.status === 'available' ? `${position.rank}º · ${position.scenario?.rank ?? 'Indisponível'}º hipotético` : 'Indisponível'}</strong></div></div> : <p role="status" className="text-body-sm">{loading ? 'O resumo C05 está carregando.' : 'Não há retrato C05 confirmado para exportação.'}</p>}
          <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">A escolha de órgão identifica a análise por classificação SIOP; os totais executivos permanecem no exercício completo. O PDF inclui indicadores, comparação, faixas, alertas, cobertura e limites do retrato.</p>
          {pdfError && <p role="alert" className="text-body-sm text-light-error dark:text-dark-error">{pdfError}</p>}
          <div className="flex items-center justify-end gap-2"><Button variant="secondary" onClick={() => setPdfPreviewOpen(false)}>Fechar</Button><Button disabled={pdfDownloading || !data || positionLoading} onClick={() => void downloadDashboardPdf()}><Icon name={pdfDownloading ? 'progress_activity' : 'picture_as_pdf'}/>{pdfDownloading ? 'Gerando PDF…' : positionLoading ? 'Consultando posição…' : 'Baixar PDF'}</Button></div>
        </div>
      </dialog>
      <Button disabled variant="secondary" aria-label="AI Mandato Coach indisponível nesta prévia" className="fixed bottom-16 right-6 z-40 rounded-full prime-gradient text-light-on-primary dark:text-dark-on-primary shadow-soft-premium"><Icon name="auto_awesome"/>AI Mandato Coach · Indisponível</Button>
      <p className="text-label-sm text-light-outline dark:text-dark-outline">Prévia TEST com dados sintéticos fiéis ao formato C05 v1 + extensão v2. Nenhuma consulta de produção foi executada.</p>
    </>}
  </div>;
}
