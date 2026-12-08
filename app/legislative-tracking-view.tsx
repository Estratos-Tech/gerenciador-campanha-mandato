'use client';
import { useEffect, useRef, useState } from 'react';
import { ListFilter, RefreshCw, Search } from 'lucide-react';
import { requestResearch } from '@/lib/research-api';
import { propositionSearchRequest, propositionDetailRequest } from '@/lib/legislative-tracking-contract.js';
import type { LegislativeHouse, LegislativeProposition, LegislativeSearchResult, LegislativeTrackingResult } from '@/functions/src/legislative-tracking-types';
import { LegislativePropositionList, LegislativeTrackingPanel, type PropositionTarget } from './legislative-tracking-panels';

const keyOf = (row: PropositionTarget) => `${row.house}:${row.id}`;
const field = 'legislative-field';
export function LegislativeTrackingView({ tenantId, active = true, initialTarget }: { tenantId: string; active?: boolean; initialTarget?: PropositionTarget | null }) {
  const [house, setHouse] = useState<LegislativeHouse>('camara'), [type, setType] = useState('PL'), [number, setNumber] = useState(''), [year, setYear] = useState(String(new Date().getFullYear())), [query, setQuery] = useState('');
  const [rows, setRows] = useState<LegislativeProposition[]>([]), [report, setReport] = useState<LegislativeSearchResult | null>(null), [selected, setSelected] = useState<PropositionTarget | null>(null), [detail, setDetail] = useState<LegislativeTrackingResult | null>(null);
  const [busy, setBusy] = useState<'list' | 'detail' | null>(null), [error, setError] = useState(''), [detailError, setDetailError] = useState(''), [interest, setInterest] = useState<string[]>([]), [onlyInterest, setOnlyInterest] = useState(false), [page, setPage] = useState(1);
  const generation = useRef(0), currentTenant = useRef(tenantId); currentTenant.current = tenantId;
  const filters = { house, type, number, year, query };
  useEffect(() => () => { generation.current++; }, [tenantId]);
  useEffect(() => { if (!active) { generation.current++; setBusy(null); } }, [active]);
  useEffect(() => { if (active && initialTarget) { clear(); setHouse(initialTarget.house); void inspect(initialTarget); } }, [initialTarget, tenantId]);
  function clear() { generation.current++; setRows([]); setReport(null); setSelected(null); setDetail(null); setError(''); setDetailError(''); setInterest([]); setOnlyInterest(false); setPage(1); setBusy(null); }
  async function search(nextPage = 1) {
    if (busy) return;
    const requestId = ++generation.current, owner = tenantId; setBusy('list'); setError('');
    if (nextPage === 1) { setRows([]); setReport(null); setDetail(null); setSelected(null); setDetailError(''); setInterest([]); setOnlyInterest(false); setPage(1); }
    try {
      const result = await requestResearch(propositionSearchRequest(tenantId, filters, nextPage)) as LegislativeSearchResult;
      if (generation.current !== requestId || currentTenant.current !== owner) return;
      setRows(previous => [...new Map([...previous, ...result.rows].map(row => [keyOf(row), row])).values()].slice(0,2000));
      setReport(result);
    } catch (cause) { if (generation.current === requestId && currentTenant.current === owner) setError(cause instanceof Error ? cause.message : 'Não foi possível consultar as proposições.'); }
    finally { if (generation.current === requestId && currentTenant.current === owner) setBusy(null); }
  }
  async function inspect(target: PropositionTarget) {
    if (busy) return;
    const requestId = ++generation.current, owner = tenantId; setSelected(target); setDetail(null); setDetailError(''); setBusy('detail');
    try {
      const result = await requestResearch(propositionDetailRequest(tenantId, target)) as LegislativeTrackingResult;
      if (generation.current !== requestId || currentTenant.current !== owner) return;
      setDetail(result); setRows(previous => [...new Map([...previous, result.proposition].map(row => [keyOf(row), row])).values()].slice(0,2000));
    } catch (cause) { if (generation.current === requestId && currentTenant.current === owner) setDetailError(cause instanceof Error ? cause.message : 'Não foi possível consultar a tramitação.'); }
    finally { if (generation.current === requestId && currentTenant.current === owner) setBusy(null); }
  }
  const visible = onlyInterest ? rows.filter(row => interest.includes(keyOf(row))) : rows;
  const pages = Math.max(1, Math.ceil(visible.length / 25));
  const currentPage = Math.min(page, pages);
  return <section aria-labelledby="tracking-title" className="space-y-5">
    <header className="legislative-heading"><div><p className="text-sm font-semibold text-primary">Legislativo / Proposições oficiais</p><h1 id="tracking-title" className="mt-2 text-2xl font-bold sm:text-3xl">Produção &amp; tramitação legislativa</h1><p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">Consulte proposições da Câmara e do Senado e confira suas movimentações oficiais. Atualize quando precisar, sem cadastro de proposições internas ou monitoramento automático.</p></div><span className="legislative-tag">Sob demanda</span></header>
    <form className="legislative-surface grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4" onSubmit={event => { event.preventDefault(); void search(); }}>
      <p className="text-sm font-bold sm:col-span-2 xl:col-span-4">Filtros para uma nova consulta</p>
      <label className="grid gap-1 text-sm font-semibold">Casa legislativa<select className={field} value={house} disabled={!!busy} onChange={event => { clear(); setHouse(event.target.value as LegislativeHouse); }}><option value="camara">Câmara dos Deputados</option><option value="senado">Senado / Congresso</option></select></label>
      <label className="grid gap-1 text-sm font-semibold">Tipo da proposição<input className={field} value={type} maxLength={8} pattern="[A-Za-z]{1,8}" placeholder="PL, PEC, PLP…" disabled={!!busy} onChange={event => { clear(); setType(event.target.value.toUpperCase()); }} /></label>
      <label className="grid gap-1 text-sm font-semibold">Número (opcional)<input className={field} type="number" min={1} max={999999999} value={number} disabled={!!busy} placeholder="Ex.: 123" onChange={event => { clear(); setNumber(event.target.value); }} /></label>
      <label className="grid gap-1 text-sm font-semibold">Ano<input className={field} type="number" min={1800} max={new Date().getFullYear()} value={year} disabled={!!busy} required onChange={event => { clear(); setYear(event.target.value); }} /></label>
      <label className="grid gap-1 text-sm font-semibold sm:col-span-2 xl:col-span-3">Palavra-chave (opcional)<input className={field} value={query} maxLength={160} disabled={!!busy} onChange={event => { clear(); setQuery(event.target.value); }} placeholder="Buscar nas palavras-chave disponibilizadas pela casa" /></label>
      <div className="flex flex-wrap items-end gap-2"><button type="submit" disabled={!!busy} className="legislative-button legislative-action"><Search size={16} aria-hidden="true" />{busy === 'list' ? 'Consultando…' : 'Consultar proposições'}</button><button type="button" className="legislative-button" onClick={clear}>Limpar</button></div>
      <p className="text-xs leading-relaxed text-muted-foreground sm:col-span-2 xl:col-span-4">Cada casa aplica seus próprios filtros de catálogo; esta busca não substitui a pesquisa literal por temas. No Senado, a fonte não documenta paginação ou total; listas grandes exigem filtros mais específicos. Dados e seleções ficam somente nesta sessão.</p>
    </form>
    {error && <p role="alert" className="rounded-xl border border-destructive p-4 text-sm text-destructive">{error}</p>}
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section aria-label="Lista de proposições" className="legislative-surface p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-lg font-bold"><ListFilter size={19} aria-hidden="true" />Proposições consultadas</h2><span className="text-xs text-muted-foreground">{rows.length ? `${rows.length} recuperadas nesta sessão` : report ? 'Consulta realizada; nenhum item recuperado' : 'Nenhuma consulta realizada'}</span></div>
        <div className="mb-4 flex flex-wrap gap-2"><button type="button" className="legislative-button" aria-pressed={!onlyInterest} onClick={() => { setOnlyInterest(false); setPage(1); }}>Todas</button><button type="button" className="legislative-button" aria-pressed={onlyInterest} onClick={() => { setOnlyInterest(true); setPage(1); }}>Interesse desta sessão ({interest.length})</button></div>
        {report && <p className="mb-4 text-xs leading-relaxed text-muted-foreground">Resposta da fonte consultada em {new Date(report.capturedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. {report.warnings.join(' ')}</p>}
        {busy === 'list' && <p role="status" className="mb-4 flex items-center gap-2 text-sm"><RefreshCw size={16} className="animate-spin" aria-hidden="true" />Consultando o catálogo oficial…</p>}
        {!visible.length && busy !== 'list' && <p className="py-6 text-sm leading-relaxed text-muted-foreground">{onlyInterest ? 'Nenhuma proposição selecionada como interesse nesta sessão.' : report ? 'Nenhuma proposição recuperada com estes filtros. Confira os avisos da fonte; resultado vazio não comprova inexistência.' : 'Escolha os filtros acima ou abra a tramitação de um resultado da consulta por temas.'}</p>}
        <LegislativePropositionList rows={visible.slice((currentPage - 1) * 25, currentPage * 25)} selected={selected} onSelect={target => void inspect(target)} busy={!!busy} />
        {pages > 1 && <nav aria-label="Páginas de proposições carregadas" className="mt-4 flex flex-wrap items-center gap-3"><button type="button" className="legislative-button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Anterior</button><span className="text-xs">{currentPage} de {pages}</span><button type="button" className="legislative-button" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Próxima</button></nav>}
        {report?.nextPage && rows.length < 2000 && <button type="button" className="legislative-button mt-4" disabled={!!busy} onClick={() => void search(report.nextPage)}>Ler próxima página da fonte</button>}
        {rows.length >= 2000 && <p className="legislative-notice mt-4">Limite local de 2.000 proposições atingido. Refine os filtros; a lista não certifica cobertura integral.</p>}
      </section>
      <LegislativeTrackingPanel result={detail} busy={busy === 'detail'} error={detailError} onRefresh={selected ? () => void inspect(selected) : undefined}
        interested={!!selected && interest.includes(keyOf(selected))} onToggleInterest={selected ? () => setInterest(current => current.includes(keyOf(selected)) ? current.filter(key => key !== keyOf(selected)) : [...current, keyOf(selected)]) : undefined} />
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">A seleção como interesse é temporária e não vincula autoria ao gabinete. Não há cadastro interno, histórico salvo, notificações ou envio de e-mail. Ao sair desta área ou atualizar a página, o estado é descartado.</p>
  </section>;
}
