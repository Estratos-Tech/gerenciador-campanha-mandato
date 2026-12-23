'use client';
import { SpatialButton } from '@/design-system';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Bookmark, Search } from 'lucide-react';
import { LegislativeInterests } from './LegislativeInterests';
import { OwnProduction } from './OwnProduction';
import { Pagination } from './PaginatedList';
import { propositionSearchRequest } from './legislative-tracking-contract.js';
import type { LegislativeHouse, LegislativeProposition, LegislativeSearchResult } from './legislative-tracking-types';
import { requestResearch } from './research-api';
import styles from './production.module.css';
import { TrackingDialog } from './TrackingDialog';
import { useTrackingPrefetch } from './use-tracking-prefetch';

type Target = { house: LegislativeHouse; id: string };
const keyOf = (item: Target) => `${item.house}:${item.id}`;

export function ProductionWorkspace({ tenantId }: { tenantId: string }) {
  const params = useSearchParams();
  const prefetch = useTrackingPrefetch();
  const linkedHouse = params.get('house');
  const linkedId = params.get('id');
  const initialTarget: Target | null = (linkedHouse === 'camara' || linkedHouse === 'senado') && /^[1-9]\d{0,17}$/.test(linkedId || '') ? { house: linkedHouse, id: linkedId! } : null;
  const [tab, setTab] = useState<'general' | 'own'>('general');
  const [house, setHouse] = useState<LegislativeHouse>(initialTarget?.house || 'camara');
  const [type, setType] = useState(() => params.get('type') || 'PL');
  const [number, setNumber] = useState(() => params.get('number') || '');
  const [year, setYear] = useState(() => params.get('year') || String(new Date().getFullYear()));
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<LegislativeProposition[]>([]);
  const [report, setReport] = useState<LegislativeSearchResult | null>(null);
  const [selected, setSelected] = useState<Target | null>(null);
  const [busy, setBusy] = useState<'search' | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const generation = useRef(0);

  useEffect(() => () => { generation.current++; }, []);
  useEffect(() => {
    if (initialTarget) {
      setTab('general');
      setHouse(initialTarget.house);
      setSelected(initialTarget);
    }
    // The deep link identifies one official proposition; changes to the URL reload its detail.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedHouse, linkedId, tenantId]);

  function clear() {
    generation.current++;
    setRows([]); setReport(null); setSelected(null);
    setError(''); setPage(1); setBusy(null);
  }

  function inspect(target: Target) {
    setSelected(target);
  }

  async function search(nextPage = 1) {
    const requestId = ++generation.current;
    setBusy('search'); setError('');
    if (nextPage === 1) {
        setRows([]); setReport(null); setSelected(null); setPage(1);
    }
    try {
      const result = await requestResearch(propositionSearchRequest(tenantId, { house, type, number, year, query }, nextPage)) as LegislativeSearchResult;
      if (requestId !== generation.current) return;
      setRows(previous => [...new Map([...previous, ...result.rows].map(item => [keyOf(item), item])).values()].slice(0, 2000));
      setReport(result);
    } catch (cause) {
      if (requestId === generation.current) setError(cause instanceof Error ? cause.message : 'Não foi possível consultar as proposições.');
    } finally { if (requestId === generation.current) setBusy(value => value === 'search' ? null : value); }
  }

  const pages = Math.max(1, Math.ceil(rows.length / 10));
  const currentPage = Math.min(page, pages);
  return <div className={styles.page}>
    <div className={styles.topline}>
      <nav aria-label="Consultas de produção legislativa" className={styles.tabs}>
        <SpatialButton variant="outline" type="button" aria-current={tab === 'general' ? 'page' : undefined} onClick={() => setTab('general')}>Consulta geral e interesses</SpatialButton>
        <SpatialButton variant="outline" type="button" aria-current={tab === 'own' ? 'page' : undefined} onClick={() => setTab('own')}>Autoria: parlamentar e bancadas</SpatialButton>
      </nav>
    </div>
    <header className={styles.heading}><h1>Produção &amp; Tramitação Legislativa</h1><p>Localize proposições oficiais, confira movimentações em linha do tempo, gerencie interesses do gabinete e vincule projetos a minutas internas.</p></header>
    {tab === 'own' ? <div className={styles.own}><OwnProduction /></div> : <>
      <form className={styles.filters} onSubmit={event => { event.preventDefault(); void search(); }}>
        <div className={styles.fields}>
          <label>Casa legislativa<select value={house} disabled={!!busy} onChange={event => { clear(); setHouse(event.target.value as LegislativeHouse); }}><option value="camara">Câmara dos Deputados</option><option value="senado">Senado / Congresso</option></select></label>
          <label>Tipo<input value={type} maxLength={8} pattern="[A-Za-z]{1,8}" disabled={!!busy} onChange={event => { clear(); setType(event.target.value.toUpperCase()); }} placeholder="PL" /></label>
          <label>Número<input type="number" min={1} max={999999999} value={number} disabled={!!busy} onChange={event => { clear(); setNumber(event.target.value); }} placeholder="Ex.: 418" /></label>
          <label>Ano<input type="number" min={1800} max={new Date().getFullYear()} value={year} required disabled={!!busy} onChange={event => { clear(); setYear(event.target.value); }} /></label>
          <label className={styles.keyword}>Palavra-chave (complementar)<input value={query} maxLength={160} disabled={!!busy} onChange={event => { clear(); setQuery(event.target.value); }} placeholder="Ex.: saúde, mobilidade..." /></label>
        </div>
        <div className={styles.filterFooter}><div className={styles.interests}><Bookmark size={16} aria-hidden="true" /><LegislativeInterests /></div><div className={styles.filterActions}><SpatialButton variant="secondary" type="button" onClick={clear} className={styles.secondary}>Limpar</SpatialButton><SpatialButton variant="primary" type="submit" disabled={!!busy} className={styles.primary}><Search size={16} aria-hidden="true" />{busy === 'search' ? 'Consultando…' : 'Consultar proposições'}</SpatialButton></div></div>
      </form>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.columns}>
        <section aria-label="Lista de proposições" className={styles.list}>
          {busy === 'search' && <p role="status" className={styles.notice}>Consultando o catálogo oficial…</p>}
          {report && <p className={styles.coverage}>{report.capturedAt && !Number.isNaN(Date.parse(report.capturedAt)) ? `Consulta em ${new Date(report.capturedAt).toLocaleString('pt-BR')}. ` : 'Consulta realizada. '}{report.warnings.join(' ')}</p>}
          {!rows.length && busy !== 'search' && <div className={styles.empty}><h2>Consulte proposições oficiais</h2><p>Use os filtros acima ou abra um interesse salvo para conferir a tramitação.</p></div>}
          <ol className={styles.cards}>{rows.slice((currentPage - 1) * 10, currentPage * 10).map(row => <li key={keyOf(row)}><SpatialButton variant="outline" type="button" aria-pressed={selected?.house === row.house && selected.id === row.id} onClick={() => inspect({ house: row.house, id: row.id })} onMouseEnter={() => prefetch.prepare({ house: row.house, id: row.id })} onMouseLeave={prefetch.cancel} onFocus={() => prefetch.prepare({ house: row.house, id: row.id })} onBlur={prefetch.cancel}><span className={styles.cardTop}><span className={styles.mono}>{row.title || `ID ${row.id}`}</span><span>{row.house === 'camara' ? 'Câmara' : 'Senado'}</span></span><strong>{row.summary || 'Ementa não informada pela fonte.'}</strong><span className={styles.cardBottom}><span>Situação: {row.status || 'Não informada'}</span><span>{row.organ || 'Órgão não informado'}</span></span></SpatialButton></li>)}</ol>
          {!!rows.length && <div className={styles.pagination}><Pagination page={currentPage} pages={pages} total={rows.length} label="Páginas de proposições carregadas" onChange={setPage} />{report?.nextPage && rows.length < 2000 && <SpatialButton variant="outline" type="button" disabled={!!busy} onClick={() => void search(report.nextPage)} className={styles.more}>Recuperar mais</SpatialButton>}</div>}
        </section>
        {selected && <TrackingDialog key={keyOf(selected)} target={selected} onClose={() => setSelected(null)} />}
      </div>
    </>}
  </div>;
}
