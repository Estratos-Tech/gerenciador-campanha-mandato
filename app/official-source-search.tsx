'use client';
import { useEffect, useRef, useState } from 'react';
import { requestResearch } from '@/lib/research-api';
import { BRAZIL_STATES } from '@/lib/tse-results';
import { OfficialPublicationGroups, type OfficialSourceRow } from './official-source-results';
import { officialSourcesRequest } from '@/lib/official-source-contract.js';
import { createOfficialQueryRunner } from '@/lib/official-query-runner.mjs';

type Source = { id: string; uf?: string; label: string };
type Row = OfficialSourceRow;
type Report = { sourceId: string; status: 'ok' | 'partial' | 'error'; observationsRead?: number; documentsRead?: number; checkedAt?: string; warning?: string; error?: string; canContinue: boolean };
type Result = { rows: Row[]; reports: Report[]; batches: number; warning: string; cancelled: boolean; currentSource?: string };
const day = (delta = 0) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + delta * 86400000));
const field = 'min-h-11 w-full rounded-xl border bg-background px-3 py-2 text-foreground placeholder:text-muted-foreground dark:[color-scheme:dark]';
const button = 'min-h-11 rounded-full border px-5 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-50';

export function OfficialSourceSearch({ tenantId }: { tenantId: string }) {
  const [sources, setSources] = useState<Source[]>([]), [catalogError, setCatalogError] = useState('');
  const [selected, setSelected] = useState(['camara']), [ufs, setUfs] = useState<string[]>([]);
  const [themes, setThemes] = useState(''), [start, setStart] = useState(day(-7)), [end, setEnd] = useState(day());
  const [result, setResult] = useState<Result | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [page, setPage] = useState(1);
  const runner = useRef<ReturnType<typeof createOfficialQueryRunner> | null>(null);
  const generation = useRef(0), currentTenant = useRef(tenantId); currentTenant.current = tenantId;
  const api = requestResearch;
  async function catalog() {
    const current = tenantId; setCatalogError('');
    try { const value = await api(officialSourcesRequest(tenantId)); if (currentTenant.current === current) setSources(value.details || value.sources.map((id: string) => ({ id, label: id }))); }
    catch (cause) { if (currentTenant.current === current) setCatalogError(cause instanceof Error ? cause.message : 'Não foi possível consultar as fontes.'); }
  }
  useEffect(() => { setResult(null); setSources([]); setError(''); setThemes(''); setBusy(false); void catalog(); return () => { generation.current++; void runner.current?.cancel(); runner.current = null; }; }, [tenantId]);
  const reset = () => { generation.current++; void runner.current?.cancel(); runner.current = null; setResult(null); setError(''); setBusy(false); setPage(1); };
  const visibleSources = sources.filter(source => !ufs.length || !source.uf || ufs.includes(source.uf));
  const selectedSources = visibleSources.filter(source => selected.includes(source.id));
  const label = (id: string) => sources.find(source => source.id === id)?.label || id;
  async function run() {
    if (busy) return;
    const requestId = ++generation.current, tenant = tenantId;
    const current = createOfficialQueryRunner({ api }); runner.current = current;
    setBusy(true); setError(''); setResult(null); setPage(1);
    const relevant = () => requestId === generation.current && tenant === currentTenant.current;
    const deadline = setTimeout(() => { if (relevant()) { generation.current++; void current.cancel(); setBusy(false); setError('Tempo máximo de 15 minutos atingido. A leitura foi encerrada com cobertura parcial; restrinja o período ou as fontes.'); } }, 15 * 60_000);
    try {
      const value = await current.run({ tenantId, sourceIds: selectedSources.map(source => source.id), start, end, themes,
        onBatch: (value: Result) => { if (relevant()) setResult(value); } });
      if (relevant()) setResult(value);
    } catch (cause) { if (relevant()) setError(cause instanceof Error ? cause.message : 'A consulta não concluiu.'); }
    finally { clearTimeout(deadline); if (runner.current === current) runner.current = null; if (relevant()) setBusy(false); }
  }
  const pages = Math.max(1, Math.ceil((result?.rows.length || 0) / 100));
  return <section className="space-y-5" aria-labelledby="official-search-title">
    <header><p className="eyebrow">Área do candidato e do mandato</p><h1 id="official-search-title" className="mt-2 text-3xl font-black">Consultar fontes oficiais</h1><p className="mt-2 text-sm text-muted-foreground">Escolha livremente os temas e as fontes. Basta uma das expressões aparecer na publicação (OU). Caixa e acentos são ignorados; SUS é tratado como palavra inteira.</p></header>
    <form className="space-y-4 rounded-2xl border bg-card p-5" onSubmit={event => { event.preventDefault(); void run(); }}>
      <label className="grid gap-1 text-sm font-semibold">Temas de interesse<textarea className={field + ' min-h-24'} value={themes} disabled={busy} onChange={event => { setThemes(event.target.value); reset(); }} placeholder="Digite os temas escolhidos por você, separados por ponto e vírgula ou por linha" required /></label>
      <p className="text-xs text-muted-foreground">Até 50 expressões de 100 caracteres cada. Nenhum tema é obrigatório ou predefinido.</p>
      <details className="rounded-xl border p-3"><summary className="min-h-11 cursor-pointer font-semibold">UFs: {ufs.length ? ufs.join(', ') : 'todas disponíveis'}</summary><fieldset disabled={busy} className="mt-3"><legend className="text-sm">Escolha uma, várias ou todas as UFs para filtrar as fontes estaduais e distritais.</legend><button type="button" className={button + ' my-2'} onClick={() => { setUfs([]); reset(); }}>Todas as UFs</button><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{BRAZIL_STATES.map(([code, name]) => { const uf = code.toUpperCase(); return <label key={uf} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={ufs.includes(uf)} onChange={() => { setUfs(ufs.includes(uf) ? ufs.filter(value => value !== uf) : [...ufs, uf]); reset(); }} />{name}</label>; })}</div></fieldset></details>
      <fieldset disabled={busy || !sources.length} className="rounded-xl border p-3"><legend className="px-1 text-sm font-semibold">Fontes oficiais ({selectedSources.length} selecionadas)</legend><div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={() => { setSelected(visibleSources.map(source => source.id)); reset(); }}>Selecionar fontes visíveis</button><button type="button" className={button} onClick={() => { setSelected([]); reset(); }}>Limpar seleção</button></div><div className="mt-3 grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{visibleSources.map(source => <label key={source.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(source.id)} onChange={() => { setSelected(selected.includes(source.id) ? selected.filter(id => id !== source.id) : [...selected, source.id]); reset(); }} />{source.label}</label>)}</div></fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">Data inicial<input className={field} type="date" value={start} max={end} disabled={busy} required onInput={event => { setStart(event.currentTarget.value); reset(); }} onChange={event => { setStart(event.target.value); reset(); }} /></label>
        <label className="grid gap-1 text-sm font-semibold">Data final<input className={field} type="date" value={end} min={start} max={day()} disabled={busy} required onInput={event => { setEnd(event.currentTarget.value); reset(); }} onChange={event => { setEnd(event.target.value); reset(); }} /></label>
      </div>
      <p className="text-xs text-muted-foreground">UF filtra as opções estaduais e distritais; Câmara, Senado, comissões e DOU continuam disponíveis no recorte nacional. Cada consulta permite até 32 dias corridos, contando as duas datas.</p>
      {selectedSources.some(source => source.id === 'dou') && <p className="rounded-xl bg-secondary p-3 text-sm">O recorte atual do DOU cobre a Seção 1 regular e extra: medidas provisórias, decretos regulamentadores, portarias normativas do Ministério da Saúde relacionadas ao SUS e portarias de orçamento do Ministério do Planejamento e Orçamento. A cobertura integral ainda está em validação.</p>}
      {selectedSources.some(source => source.id.startsWith('executivo-')) && <p className="rounded-xl bg-secondary p-3 text-sm">Piloto do Executivo de DF e do estado de São Paulo. A consulta busca os órgãos e atos disponíveis no diário oficial; edições ou documentos sem validação ficam sinalizados como cobertura parcial.</p>}
      {catalogError && <div role="alert" className="text-sm text-destructive">{catalogError} <button className={button} type="button" onClick={() => void catalog()}>Recarregar fontes</button></div>}
      <button className={button + ' bg-primary text-primary-foreground'} disabled={busy || !themes.trim() || !selectedSources.length} type="submit">{busy ? 'Consultando as fontes…' : 'Pesquisar temas nas fontes oficiais'}</button>
      {(busy || result) && <button className={button + ' ml-2'} type="button" onClick={reset}>{busy ? 'Cancelar consulta e limpar' : 'Limpar resultados'}</button>}
    </form>
    {busy && <p role="status" aria-live="polite">Lendo páginas e documentos oficiais em sequência. {result ? `${result.batches} lotes recebidos. Fonte atual: ${label(result.currentSource || '')}.` : `Iniciando ${label(selectedSources[0]?.id || '')}.`} A consulta pode levar alguns minutos.</p>}
    {error && <p role="alert" className="rounded-xl border border-destructive p-4 text-destructive">{error}</p>}
    {result && <div className="space-y-4" aria-busy={busy}><div className="rounded-2xl border bg-secondary p-5 text-sm"><strong>{result.rows.length} correspondências recuperadas · {busy ? 'leitura em andamento' : 'leitura encerrada'}</strong><p className="mt-2">Confira a cobertura por fonte. Zero resultados com falhas ou cobertura parcial não comprova ausência de publicações.</p>{result.warning && <p role="alert" className="mt-2">{result.warning}</p>}{result.reports.map(report => <details key={report.sourceId} className="mt-3 border-t pt-3"><summary className="min-h-11 cursor-pointer font-semibold">{label(report.sourceId)} · {report.status === 'error' ? 'indisponível' : report.status === 'partial' ? 'cobertura parcial' : 'recorte consultado'}{busy && report.canContinue ? ' · lendo' : ''}</summary>{report.checkedAt && <p>Consultado em {new Date(report.checkedAt).toLocaleString('pt-BR')} · {report.observationsRead} eventos{report.documentsRead ? ` e ${report.documentsRead} trechos documentais` : ''} lidos no último lote</p>}{report.error && <p className="text-destructive">{report.error}</p>}{report.warning && <p className="mt-2 whitespace-pre-wrap">{report.warning}</p>}</details>)}</div>
      {!result.rows.length && <p>Nenhuma correspondência recuperada. Confira o estado de cobertura acima.</p>}
      <OfficialPublicationGroups rows={result.rows.slice((page - 1) * 100, page * 100)} label={label} />
      {pages > 1 && <nav aria-label="Páginas de resultados oficiais" className="flex flex-wrap items-center gap-3"><button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Página anterior</button><span className="text-sm">{page} de {pages}</span><button type="button" className={button} disabled={page >= pages} onClick={() => setPage(page + 1)}>Próxima página</button></nav>}
      <p className="text-xs text-muted-foreground">Resultados somente na memória desta tela, até limpar, sair ou atualizar. O servidor descarta os documentos ao encerrar cada consulta. Nada é salvo em banco ou arquivo; uma nova pesquisa consulta as fontes novamente.</p>
    </div>}
  </section>;
}
