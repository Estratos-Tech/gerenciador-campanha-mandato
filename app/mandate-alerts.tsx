import { useEffect, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';

type Alert = { id: string; source: string; category: 'official' | 'news'; title: string; summary: string;
  relation: string; evidence: string; url: string; publishedAt: string; observedAt: string; read: boolean; baseline: boolean };
type Source = { source: string; status: string; baselineComplete: boolean; lastSuccessAt: string | null;
  message: string; warnings: string[]; unavailable: unknown[] };
type State = { unread: number; preferences: { emailOfficial: boolean; emailNews: boolean };
  sources: Source[]; events: Alert[]; emailDeliveries: { id: string; status: string; eventId: string; createdAt: string; error: string }[] };
const labels: Record<string, string> = { camara: 'Câmara', senado: 'Senado', stf: 'STF', news: 'Notícias na web' };
const date = (value: string | null) => value ? /^\d{4}-\d{2}-\d{2}$/.test(value)
  ? value.split('-').reverse().join('/')
  : new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'Ainda não concluída';
const publishedDay = (value: string) => date(value.slice(0, 10));
const todayInBrazil = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const startDefault = (today: string) => {
  const value = new Date(`${today}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() - 30);
  return value.toISOString().slice(0, 10);
};
const displayDay = (value: string) => value.split('-').reverse().join('/');
const parseDay = (value: string) => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const result = `${match[3]}-${match[2]}-${match[1]}`;
  const day = new Date(`${result}T12:00:00Z`);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === result ? result : null;
};
const unsupportedHistory = (error: unknown) => error instanceof Error && /Ação inválida/i.test(error.message);
type PublicationPage = { events: Alert[]; nextCursor: string | null };
type Category = 'all' | 'official' | 'news';
type SearchLog = { source: string; period: { start: string; end: string }; status: string;
  createdAt: string | null; updatedAt: string | null; scanned: number; total: number;
  attempts: number; archiveOnly: boolean; warnings: string[]; unavailableCount: number; error: string };
const PAGE_SIZE = 10;
const CACHE_AGE_MS = 2 * 60_000;
const emptyPage = (): PublicationPage => ({ events: [], nextCursor: null });
type CachedPage = { data: PublicationPage; fetchedAt: number };
type CachedSelection = { period?: CachedPage; archive?: CachedPage };

export function MandateAlerts({ tenantId, initiallyExpanded = false, embedded = false, onUnreadChange }: { tenantId?: string; initiallyExpanded?: boolean; embedded?: boolean; onUnreadChange?: (count:number)=>void }) {
  const [state, setState] = useState<State | null>(null);
  useEffect(()=>{if(state)onUnreadChange?.(state.unread);},[state,onUnreadChange]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [today, setToday] = useState(todayInBrazil);
  const [start, setStart] = useState(() => startDefault(todayInBrazil()));
  const [startInput, setStartInput] = useState(() => displayDay(startDefault(todayInBrazil())));
  const [periodReady, setPeriodReady] = useState(false);
  const [period, setPeriod] = useState<PublicationPage>(emptyPage);
  const [archive, setArchive] = useState<PublicationPage>(emptyPage);
  const [publicationLoading, setPublicationLoading] = useState(false);
  const [publicationError, setPublicationError] = useState('');
  const [legacyPage, setLegacyPage] = useState(false);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [category, setCategory] = useState<Category>('all');
  const [periodPage, setPeriodPage] = useState(1);
  const [archivePage, setArchivePage] = useState(1);
  const [searchLogs, setSearchLogs] = useState<SearchLog[]>([]);
  const [localLogs, setLocalLogs] = useState<string[]>([]);
  const [logsUnavailable, setLogsUnavailable] = useState(false);
  const rangeEpoch = useRef(0);
  const pendingPublicationRequests = useRef(0);
  const pageCache = useRef(new Map<string, CachedSelection>());
  const backfillRequested = useRef(new Set<string>());
  const selectionKey = `${tenantId || ''}|${start}|${today}|${category}`;
  const writeCachedPage = (key: string, kind: 'period' | 'archive', data: PublicationPage) => {
    const entry = pageCache.current.get(key) || {};
    pageCache.current.delete(key);
    pageCache.current.set(key, { ...entry, [kind]: { data, fetchedAt: Date.now() } });
    if (pageCache.current.size > 12) pageCache.current.delete(pageCache.current.keys().next().value!);
  };
  const logLocal = (label: string, outcome: string) => {
    if (!import.meta.env.DEV) return;
    setLocalLogs(previous => [`${new Date().toLocaleString('pt-BR')} · ${label} · ${outcome}`, ...previous].slice(0, 30));
  };
  const publicationsCall = (extra: Record<string, unknown>) =>
    httpsCallable<Record<string, unknown>, PublicationPage>(functions, 'manageMandateAlerts')({ tenantId, action: 'publicationPage', start, end: today, ...(category === 'all' ? {} : { category }), ...extra });
  async function refreshLogs() {
    if (!tenantId || !import.meta.env.DEV) return;
    try {
      const result = await httpsCallable<Record<string, unknown>, { logs: SearchLog[] }>(functions, 'manageMandateAlerts')({ tenantId, action: 'searchLogs' });
      setSearchLogs(result.data.logs); setLogsUnavailable(false);
    } catch (reason) { if (unsupportedHistory(reason)) setLogsUnavailable(true); else logLocal('Logs do servidor', reason instanceof Error ? reason.message : 'indisponível'); }
  }
  async function loadPublications(append = false, older = false, preserve = false) {
    if (!tenantId) return;
    const kind = older ? 'archive' : 'period';
    const current = pageCache.current.get(selectionKey)?.[kind]?.data || emptyPage();
    if (append && !current.nextCursor) return;
    const epoch = rangeEpoch.current;
    const label = `${older ? 'Histórico' : 'Publicações'} · ${category === 'all' ? 'todas' : category} · ${displayDay(start)} a ${displayDay(today)}${append ? ' · próxima página' : ''}`;
    pendingPublicationRequests.current++;
    setPublicationLoading(true); setPublicationError('');
    try {
      const result = await publicationsCall({ archive: older, ...(append ? { cursor: current.nextCursor } : {}) });
      if (epoch !== rangeEpoch.current) return;
      logLocal(label, `${result.data.events.length} registros`);
      setLegacyPage(false);
      const merge = (): PublicationPage => {
        if (!append && !preserve) return result.data;
        const previous = pageCache.current.get(selectionKey)?.[kind]?.data || emptyPage();
        const rows = append ? [...previous.events, ...result.data.events] : [...result.data.events, ...previous.events];
        const unique = [...new Map(rows.map(event => [event.id, event])).values()];
        unique.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id.localeCompare(a.id));
        return { events: unique, nextCursor: append ? result.data.nextCursor : previous.nextCursor ?? result.data.nextCursor };
      };
      const data = merge();
      writeCachedPage(selectionKey, kind, data);
      if (older) setArchive(data); else setPeriod(data);
      return result.data.events.length > 0;
    } catch (reason) {
      if (epoch !== rangeEpoch.current) return;
      if (unsupportedHistory(reason)) {
        setLegacyPage(true);
        const events = (state?.events || []).filter(event => {
          const published = event.publishedAt.slice(0, 10);
          return (category === 'all' || event.category === category) &&
            (older ? published < start : published >= start && published <= today);
        }).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
        if (older) setArchive({ events, nextCursor: null });
        else setPeriod({ events, nextCursor: null });
        logLocal(label, `backend antigo; ${events.length} registros recentes disponíveis`);
      } else { setPublicationError(reason instanceof Error ? reason.message : 'Não foi possível carregar as publicações.');
        logLocal(label, reason instanceof Error ? reason.message : 'falha'); }
      return false;
    } finally { if (epoch === rangeEpoch.current) {
      pendingPublicationRequests.current--;
      setPublicationLoading(pendingPublicationRequests.current > 0);
    } }
  }
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayInBrazil()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!tenantId) return;
    pageCache.current.clear();
    backfillRequested.current.clear();
    setPeriod(emptyPage()); setArchive(emptyPage());
    setPeriodReady(false);
    const saved = window.localStorage.getItem(`mandate-publications-start:${tenantId}`);
    const valid = saved && /^\d{4}-\d{2}-\d{2}$/.test(saved) && saved <= today ? saved : startDefault(today);
    setStart(valid); setStartInput(displayDay(valid)); setPeriodReady(true);
  }, [tenantId]);
  useEffect(() => {
    if (!expanded || !tenantId || !periodReady) return;
    rangeEpoch.current++;
    pendingPublicationRequests.current = 0;
    setPublicationLoading(false);
    setPublicationError(''); setLegacyPage(false);
    const cached = pageCache.current.get(selectionKey);
    setPeriod(cached?.period?.data || emptyPage());
    setArchive(cached?.archive?.data || emptyPage());
    setPeriodPage(1); setArchivePage(1);
    if (!cached?.period || Date.now() - cached.period.fetchedAt >= CACHE_AGE_MS)
      void loadPublications(false, false, !!cached?.period);
    if (archiveOpen && (!cached?.archive || Date.now() - cached.archive.fetchedAt >= CACHE_AGE_MS))
      void loadPublications(false, true, !!cached?.archive);
    const timer = window.setInterval(() => { void loadPublications(false, false, true); }, CACHE_AGE_MS);
    return () => window.clearInterval(timer);
  }, [tenantId, expanded, periodReady, start, today, category]);
  useEffect(() => {
    if (!import.meta.env.DEV || !expanded || !tenantId) return;
    void refreshLogs();
    const timer = window.setInterval(() => { void refreshLogs(); }, CACHE_AGE_MS);
    return () => window.clearInterval(timer);
  }, [tenantId, expanded]);
  useEffect(() => {
    if (!expanded || !tenantId || !periodReady) return;
    const age = (Date.parse(today) - Date.parse(start)) / 86_400_000;
    const key = `${tenantId}|${start}|${today}`;
    if (age > 366 || backfillRequested.current.has(key)) return;
    backfillRequested.current.add(key);
    let active = true;
    void httpsCallable<Record<string, unknown>, { queued: number }>(functions, 'manageMandateAlerts')({
      tenantId, action: 'backfillPeriod', start, end: today,
    }).then(result => { if (active) { setHistoryUnavailable(false); logLocal('Recuperação histórica', `${result.data.queued} buscas agendadas`); } })
      .catch(reason => { backfillRequested.current.delete(key); if (!active) return;
        if (unsupportedHistory(reason)) { setHistoryUnavailable(true); logLocal('Recuperação histórica', 'backend antigo'); }
        else { setPublicationError(reason instanceof Error ? reason.message : 'Não foi possível recuperar o período histórico.');
          logLocal('Recuperação histórica', reason instanceof Error ? reason.message : 'falha'); }
      });
    return () => { active = false; };
  }, [tenantId, expanded, periodReady, start, today]);
  function selectStart() {
    const parsed = parseDay(startInput);
    if (!parsed || parsed > today) { setPublicationError('Informe uma data inicial válida no formato DD/MM/AAAA.'); return; }
    setPublicationError(''); setStart(parsed);
    window.localStorage.setItem(`mandate-publications-start:${tenantId}`, parsed);
  }
  function selectCategory(next: Category) {
    if (next === category) return;
    rangeEpoch.current++;
    pendingPublicationRequests.current = 0;
    setPublicationLoading(false);
    setPublicationError(''); setLegacyPage(false);
    const cached = pageCache.current.get(`${tenantId}|${start}|${today}|${next}`);
    setPeriod(cached?.period?.data || emptyPage());
    setArchive(cached?.archive?.data || emptyPage());
    setPeriodPage(1); setArchivePage(1);
    setCategory(next);
  }
  async function nextPage(older: boolean) {
    const page = older ? archivePage : periodPage;
    const data = older ? archive : period;
    if (page * PAGE_SIZE >= data.events.length && !(await loadPublications(true, older))) return;
    if (older) setArchivePage(page + 1); else setPeriodPage(page + 1);
  }
  function pagination(older: boolean) {
    const page = older ? archivePage : periodPage;
    const data = older ? archive : period;
    if (!data.events.length) return null;
    const hasNext = page * PAGE_SIZE < data.events.length || !!data.nextCursor;
    return <nav aria-label={older ? 'Páginas de publicações anteriores' : 'Páginas de publicações monitoradas'} className="flex flex-wrap items-center justify-center gap-3 pt-2">
      <button type="button" disabled={page === 1 || publicationLoading} className="rounded-full border px-4 py-2 font-bold disabled:opacity-50" onClick={() => older ? setArchivePage(page - 1) : setPeriodPage(page - 1)}>Anterior</button>
      <span className="text-sm font-semibold">Página {page}</span>
      <button type="button" disabled={!hasNext || publicationLoading} className="rounded-full border px-4 py-2 font-bold disabled:opacity-50" onClick={() => void nextPage(older)}>Próxima</button>
    </nav>;
  }
  function publicationCard(event: Alert) {
    return <article key={event.id} className="publication-alert-card amendments-standard-card rounded-xl border border-l-4 border-l-primary p-4 space-y-2" data-read={event.read}>
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold text-primary">{event.category === 'news' ? 'Notícia pelo nome · Google News RSS' : `Comunicação oficial · ${labels[event.source] || event.source}`}</span><span className="text-sm">Publicado em {publishedDay(event.publishedAt)}</span></div>
      <span className={`publication-alert-state inline-flex rounded-full border px-3 py-1 text-xs font-bold ${event.read ? 'is-read border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'is-unread border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'}`}>{event.read ? 'Lido' : 'Não lido'}</span>
      <h3 className="font-bold text-lg">{event.title}</h3>
      {event.summary && <p>{event.summary}</p>}
      <p className="text-sm text-muted-foreground">{event.relation} · {event.evidence}</p>
      <div className="publication-alert-footer flex flex-wrap justify-between gap-3"><a className="font-bold text-primary underline" href={event.url} target="_blank" rel="noopener noreferrer">Abrir na fonte ↗</a>{!event.read && <button type="button" disabled={busy} className="rounded-full border px-3 py-1 text-sm font-bold" onClick={() => void update('read', { id: event.id })}>Marcar como lido</button>}</div>
    </article>;
  }
  async function call(action = 'state', extra: Record<string, unknown> = {}) {
    if (!tenantId) return;
    const result = await httpsCallable<Record<string, unknown>, State>(functions, 'manageMandateAlerts')({ tenantId, action, ...extra });
    setState(result.data);
  }
  useEffect(() => {
    let active = true;
    setState(null); setError('');
    if (!tenantId) return;
    setLoading(true);
    httpsCallable<Record<string, unknown>, State>(functions, 'manageMandateAlerts')({ tenantId, action: 'state' })
      .then(result => { if (active) setState(result.data); })
      .catch(reason => { if (active) setError(String(reason?.code || '').includes('permission-denied') ? 'Alertas disponíveis para administradores do tenant.' : 'Não foi possível carregar os alertas.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tenantId]);
  async function update(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true); setError('');
    try { await call(action, extra); if (action === 'read' || action === 'readAll') {
      const mark = (page: PublicationPage): PublicationPage => ({ ...page, events: page.events.map(event =>
        action === 'readAll' || event.id === extra.id ? { ...event, read: true } : event) });
      for (const [key, entry] of pageCache.current) {
        pageCache.current.set(key, {
          period: entry.period && { ...entry.period, data: mark(entry.period.data) },
          archive: entry.archive && { ...entry.archive, data: mark(entry.archive.data) },
        });
      }
      setPeriod(mark); setArchive(mark);
    } }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível salvar a alteração.'); }
    finally { setBusy(false); }
  }
  if (!tenantId) return null;
  return <section className={`publication-alerts ${embedded?'space-y-4':'rounded-2xl border bg-card p-5 space-y-4'}`} aria-label="Alertas de Comunicação e Notícias">
    {!embedded&&<div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="eyebrow">Monitoramento diário</p><h2 className="text-xl font-bold">Alertas <span className="text-primary">{state?.unread ? `· ${state.unread} não lidos` : ''}</span></h2></div>
      {!embedded&&<button type="button" className="rounded-full border px-4 py-2 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Fechar alertas' : 'Ver alertas'}</button>}
    </div>}
    {loading && <p role="status">Carregando alertas…</p>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {expanded && state && <div className={`space-y-5${embedded?'':' border-t pt-4'}`}>
      <div className="publication-monitor-panel rounded-xl border p-4 space-y-3">
        <div><h3 className="font-bold text-lg">Publicações monitoradas</h3><p className="text-sm text-muted-foreground">Notícias e publicações oficiais aparecem com seu estado de leitura. A data final acompanha o dia atual; registros anteriores permanecem no histórico. A primeira leitura não envia notificações retroativas.</p></div>
        <div className="publication-alert-filters flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">Origem
            <select className="h-10 rounded-lg border bg-background px-3 text-foreground focus-visible:outline-2 focus-visible:outline-primary" value={category} onChange={event => selectCategory(event.target.value as Category)} aria-label="Tipo de publicação">
              <option value="all">Todas as publicações</option><option value="official">Comunicação oficial</option><option value="news">Notícias da web</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">Desde
            <input className="h-10 w-40 rounded-lg border bg-background px-3 text-foreground focus-visible:outline-2 focus-visible:outline-primary" type="text" inputMode="numeric" placeholder="DD/MM/AAAA" maxLength={10} value={startInput} onChange={event => setStartInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') selectStart(); }} aria-label="Data inicial no formato DD/MM/AAAA" />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">Até hoje
            <input className="h-10 w-40 rounded-lg border bg-muted px-3 text-foreground" type="text" readOnly value={displayDay(today)} aria-label="Data final automática no formato DD/MM/AAAA" />
          </label>
          <button type="button" className="publication-apply-button h-10 rounded-full border px-4 font-bold" onClick={selectStart}>Aplicar período</button>
          <button type="button" className="h-10 rounded-full border px-4 font-bold" onClick={() => { void loadPublications(false, false, true); if (archiveOpen) void loadPublications(false, true, true); }}>Atualizar publicações</button>
        </div>
        {publicationError && <p role="alert" className="text-sm text-destructive">{publicationError}</p>}
        {legacyPage && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">O servidor de HML ainda não oferece a lista completa por data. Esta é apenas uma amostra dos 30 registros recentes; publicações anteriores podem não aparecer até a atualização do backend.</p>}
        {!legacyPage && historyUnavailable && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">A recuperação do período ainda não está disponível no servidor de HML. Os registros já gravados continuam visíveis.</p>}
        {(Date.parse(today) - Date.parse(start)) / 86_400_000 > 366 && <p className="text-sm text-muted-foreground">A recuperação automática alcança o último ano. Publicações mais antigas já gravadas permanecem nesta lista.</p>}
        {publicationLoading && <p role="status" className="text-sm">Carregando publicações…</p>}
        <div className="space-y-3">{period.events.slice((periodPage - 1) * PAGE_SIZE, periodPage * PAGE_SIZE).map(publicationCard)}
          {!period.events.length && !publicationLoading && <p className="text-sm text-muted-foreground">Nenhuma publicação gravada nesse período. A coleta pode estar em andamento; confira a cobertura das fontes abaixo.</p>}
          {pagination(false)}
        </div>
        <div className="border-t pt-3 space-y-3">
          <button type="button" className="font-bold text-primary underline" aria-expanded={archiveOpen} onClick={() => { setArchiveOpen(value => !value); const cached = pageCache.current.get(selectionKey)?.archive; if (!archiveOpen && (!cached || Date.now() - cached.fetchedAt >= CACHE_AGE_MS)) void loadPublications(false, true, !!cached); }}>{archiveOpen ? 'Ocultar publicações anteriores' : 'Ver publicações anteriores à data inicial'}</button>
          {archiveOpen && <div className="space-y-3">{archive.events.slice((archivePage - 1) * PAGE_SIZE, archivePage * PAGE_SIZE).map(publicationCard)}
            {!archive.events.length && !publicationLoading && <p className="text-sm text-muted-foreground">Nenhuma publicação anterior gravada até agora.</p>}
            {pagination(true)}
          </div>}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">Notícias vêm somente dos metadados do Google News RSS; falhas e cobertura parcial ficam identificadas abaixo.</p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex items-center gap-2"><input type="checkbox" disabled={busy} checked={state.preferences.emailOfficial} onChange={event => void update('savePreferences', { ...state.preferences, emailOfficial: event.target.checked })}/> E-mail: falas e menções oficiais</label>
        <label className="flex items-center gap-2"><input type="checkbox" disabled={busy} checked={state.preferences.emailNews} onChange={event => void update('savePreferences', { ...state.preferences, emailNews: event.target.checked })}/> E-mail: notícias pelo nome</label>
      </div>
      <p className="text-sm text-muted-foreground">O WhatsApp é autorizado por contato nas configurações do assistente. O e-mail exige remetente e provedor configurados pela plataforma.</p>
      <p className="text-sm text-muted-foreground">As leituras são agendadas automaticamente todos os dias às 06h (horário de Brasília) para os tenants ativos. O processamento continua em segundo plano; use Atualizar para acompanhar.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className="rounded-full border px-4 py-2 font-bold disabled:opacity-50" onClick={() => void update('state')}>Atualizar</button>
        {!embedded&&<button type="button" disabled={busy || !state.unread} className="rounded-full border px-4 py-2 font-bold disabled:opacity-50" onClick={() => void update('readAll')}>Marcar todos como lidos</button>}
      </div>
      <div className="publication-source-grid grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {state.sources.map(source => <div className="rounded-xl border p-3 text-sm" key={source.source}><strong>{labels[source.source] || source.source}</strong><p>{source.status === 'complete' ? 'Consulta concluída' : source.status === 'partial' ? 'Cobertura parcial' : source.status === 'queued' ? 'Leitura agendada' : 'Falha na última consulta'}</p><p>Última coleta completa: {date(source.lastSuccessAt)}</p>{source.message && <p className="text-amber-700 dark:text-amber-300">{source.message}</p>}{source.unavailable.length > 0 && <p className="text-amber-700 dark:text-amber-300">{source.unavailable.length} item(ns) indisponíveis</p>}</div>)}
      </div>
      {!state.sources.length && <p>Primeira leitura diária ainda não realizada.</p>}
      {!!state.emailDeliveries?.length && <details className="rounded-xl border p-4 text-sm"><summary className="cursor-pointer font-bold">Últimas entregas por e-mail</summary><ul className="mt-3 space-y-2">{state.emailDeliveries.map(delivery => <li key={delivery.id} className="border-t pt-2">{date(delivery.createdAt)} · {delivery.status === 'accepted' ? 'Aceito pelo provedor' : delivery.status === 'blocked_configuration' ? 'Aguardando configuração' : delivery.status === 'delivery_unknown' ? 'Envio sem confirmação' : delivery.status === 'failed' ? 'Falha na entrega' : delivery.status === 'cancelled' ? 'Cancelado' : 'Na fila'}{delivery.error ? ` · ${delivery.error}` : ''}</li>)}</ul></details>}
      {import.meta.env.DEV && <details className="rounded-xl border p-4 text-sm">
        <summary className="cursor-pointer font-bold">Logs das buscas · desenvolvimento</summary>
        <div className="mt-3 space-y-3">
          <button type="button" className="rounded-full border px-3 py-1 font-bold" onClick={() => void refreshLogs()}>Atualizar logs</button>
          {logsUnavailable && <p className="text-amber-700 dark:text-amber-300">Esta versão do backend ainda não disponibiliza o histórico de execução. Eventos da interface aparecem abaixo.</p>}
          {searchLogs.map((item, index) => <div className="border-t pt-2" key={`${item.source}-${item.createdAt}-${index}`}>
            <strong>{labels[item.source] || item.source} · {item.status}{item.archiveOnly ? ' · recuperação histórica' : ''}</strong>
            <p>{date(item.period.start)} a {date(item.period.end)} · {item.scanned}/{item.total} examinados · {item.attempts} tentativa(s) · {date(item.updatedAt)}</p>
            {!!item.unavailableCount && <p>{item.unavailableCount} item(ns) indisponíveis</p>}
            {item.warnings.map((warning, i) => <p key={i}>{warning}</p>)}{item.error && <p className="text-destructive">{item.error}</p>}
          </div>)}
          {localLogs.map((entry, index) => <p className="border-t pt-2" key={`${entry}-${index}`}>{entry}</p>)}
          {!searchLogs.length && !localLogs.length && <p>Nenhuma busca registrada nesta sessão.</p>}
        </div>
      </details>}
    </div>}
  </section>;
}
