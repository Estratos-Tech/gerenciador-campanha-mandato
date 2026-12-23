'use client';
import { SpatialButton } from '@/design-system';
import { InterestButton, LegislativeInterests } from './LegislativeInterests';
import { Pagination } from './PaginatedList';
import { useEffect, useRef, useState } from 'react';
import { ListFilter, RefreshCw, Search } from 'lucide-react';
import { requestResearch } from './research-api';
import { propositionSearchRequest, propositionDetailRequest } from './legislative-tracking-contract.js';
import type { LegislativeHouse, LegislativeProposition, LegislativeSearchResult, LegislativeTrackingResult } from './legislative-tracking-types';
import { LegislativePropositionList, LegislativeTrackingPanel, type PropositionTarget } from './legislative-tracking-panels';

const keyOf = (row: PropositionTarget) => `${row.house}:${row.id}`;
const field = 'legislative-field';
export function LegislativeTrackingView({ tenantId, active = true, initialTarget }: { tenantId: string; active?: boolean; initialTarget?: PropositionTarget | null }) {
  const [house, setHouse] = useState<LegislativeHouse>('camara'), [type, setType] = useState('PL'), [number, setNumber] = useState(''), [year, setYear] = useState(String(new Date().getFullYear())), [query, setQuery] = useState('');
  const [rows, setRows] = useState<LegislativeProposition[]>([]), [report, setReport] = useState<LegislativeSearchResult | null>(null), [selected, setSelected] = useState<PropositionTarget | null>(null), [detail, setDetail] = useState<LegislativeTrackingResult | null>(null);
  const [busy, setBusy] = useState<'list' | 'detail' | null>(null), [error, setError] = useState(''), [detailError, setDetailError] = useState(''), [page, setPage] = useState(1);
  const generation = useRef(0), currentTenant = useRef(tenantId); currentTenant.current = tenantId;
  const filters = { house, type, number, year, query };
  useEffect(() => () => { generation.current++; }, [tenantId]);
  useEffect(() => { if (!active) { generation.current++; setBusy(null); } }, [active]);
  useEffect(() => { if (active && initialTarget) { clear(); setHouse(initialTarget.house); void inspect(initialTarget); } }, [initialTarget, tenantId]);
  function clear() { generation.current++; setRows([]); setReport(null); setSelected(null); setDetail(null); setError(''); setDetailError(''); setPage(1); setBusy(null); }
  async function search(nextPage = 1) {
    if (busy) return;
    const requestId = ++generation.current, owner = tenantId; setBusy('list'); setError('');
    if (nextPage === 1) { setRows([]); setReport(null); setDetail(null); setSelected(null); setDetailError(''); setPage(1); }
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
  const visible = rows;
  const pages = Math.max(1, Math.ceil(visible.length / 10));
  const currentPage = Math.min(page, pages);
  return <section aria-label="Consulta e tramitação legislativa" className="space-y-5">
    <form className="legislative-surface legislative-identification" onSubmit={event => { event.preventDefault(); void search(); }}>
      <div className="legislative-filter-grid">
      <label className="grid gap-1 text-sm font-semibold">Casa legislativa<select className={field} value={house} disabled={!!busy} onChange={event => { clear(); setHouse(event.target.value as LegislativeHouse); }}><option value="camara">Câmara dos Deputados</option><option value="senado">Senado / Congresso</option></select></label>
      <label className="grid gap-1 text-sm font-semibold">Tipo da proposição<input className={field} value={type} maxLength={8} pattern="[A-Za-z]{1,8}" placeholder="PL, PEC, PLP…" disabled={!!busy} onChange={event => { clear(); setType(event.target.value.toUpperCase()); }} /></label>
      <label className="grid gap-1 text-sm font-semibold">Número (opcional)<input className={field} type="number" min={1} max={999999999} value={number} disabled={!!busy} placeholder="Ex.: 123" onChange={event => { clear(); setNumber(event.target.value); }} /></label>
      <label className="grid gap-1 text-sm font-semibold">Ano<input className={field} type="number" min={1800} max={new Date().getFullYear()} value={year} disabled={!!busy} required onChange={event => { clear(); setYear(event.target.value); }} /></label>
      <label className="grid gap-1 text-sm font-semibold legislative-keyword">Palavra-chave (opcional)<input className={field} value={query} maxLength={160} disabled={!!busy} onChange={event => { clear(); setQuery(event.target.value); }} placeholder="Buscar nas palavras-chave disponibilizadas pela casa" /></label>
      </div><div className="legislative-filter-footer"><LegislativeInterests /><div className="flex flex-wrap items-center gap-2"><SpatialButton variant="outline" type="submit" disabled={!!busy} className="legislative-button legislative-action"><Search size={16} aria-hidden="true" />{busy === 'list' ? 'Consultando…' : 'Consultar proposições'}</SpatialButton><SpatialButton variant="outline" type="button" className="legislative-button" onClick={clear}>Limpar</SpatialButton></div></div>
      <p className="text-xs leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant sm:col-span-2 xl:col-span-4">Cada casa aplica seus próprios filtros de catálogo; esta busca não substitui a pesquisa literal por temas. No Senado, a fonte não documenta paginação ou total; listas grandes exigem filtros mais específicos. Dados e seleções ficam somente nesta sessão.</p>
    </form>
    {error && <p role="alert" className="rounded-xl border border-destructive p-4 text-sm text-light-error dark:text-dark-error">{error}</p>}
    <div className="legislative-tracking-grid">
      <section aria-label="Lista de proposições" className="legislative-results">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-lg font-bold"><ListFilter size={19} aria-hidden="true" />Proposições consultadas</h2><span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">{rows.length ? `${rows.length} recuperadas nesta sessão` : report ? 'Consulta realizada; nenhum item recuperado' : 'Nenhuma consulta realizada'}</span></div>
        {report && <p className="mb-4 text-xs leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">Resposta da fonte consultada em {new Date(report.capturedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. {report.warnings.join(' ')}</p>}
        {busy === 'list' && <p role="status" className="mb-4 flex items-center gap-2 text-sm"><RefreshCw size={16} className="animate-spin" aria-hidden="true" />Consultando o catálogo oficial…</p>}
        {!visible.length && busy !== 'list' && <p className="py-6 text-body-sm">Nenhuma proposição recuperada neste recorte. Confira a cobertura e os filtros.</p>}
        <LegislativePropositionList rows={visible.slice((currentPage - 1) * 10, currentPage * 10)} selected={selected} onSelect={target => void inspect(target)} busy={!!busy} />
        <Pagination page={currentPage} pages={pages} total={visible.length} label="Páginas de proposições carregadas" onChange={setPage} />
        {report?.nextPage && rows.length < 2000 && <SpatialButton variant="outline" type="button" className="legislative-button mt-4" disabled={!!busy} onClick={() => void search(report.nextPage)}>Ler próxima página da fonte</SpatialButton>}
        {rows.length >= 2000 && <p className="legislative-notice mt-4">Limite local de 2.000 proposições atingido. Refine os filtros; a lista não certifica cobertura integral.</p>}
      </section>
      <LegislativeTrackingPanel result={detail} busy={busy === 'detail'} error={detailError} onRefresh={selected ? () => void inspect(selected) : undefined}>{selected && detail && <InterestButton key={keyOf(selected)} target={selected} />}</LegislativeTrackingPanel>
    </div>
    <p className="text-xs leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">A tramitação é consultada sob demanda. Os interesses são salvos para o gabinete; esse vínculo é independente da autoria oficial.</p>
  </section>;
}
