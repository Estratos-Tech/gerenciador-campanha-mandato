"use client";

import {SpatialButton, SpatialInput, SpatialSelect, SpatialPanel} from '@/design-system';
import {ResearchDesignIcon} from './legislative-research/ResearchDesignIcon';
import copyStyles from "./legislative-research/research-copy.module.css";
import { OfficialSourceMultiselect } from './legislative-research/OfficialSourceMultiselect';
import { researchSourcesOptions, researchHistoryOptions, legislativeAccessDenied } from './legislative-research/legislative-query-options';
import { TrackingButton } from './legislative-research/TrackingDialog';
import { propositionFromOfficialRow } from './legislative-research/legislative-tracking-contract.js';
import Link from 'next/link';
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { PaginatedList } from './legislative-research/PaginatedList';
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Sparkles } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel } from "@/components/ui/SpatialPrimitives";
import { callCallable, mapReasonToPtBr, normalizeCallableError } from "@/lib/backend/callables";

type Evidence = { id: string; source: string; kind: "projeto" | "norma" | "movimentacao" | "publicacao"; title: string; summary: string; status: string; url: string; sourceId?: string; documentUrl?: string; author?: string; date?: string; organ?: string };
type Analysis = { analyzedAt: string; evidenceCount: number; ideas: { title: string; gap: string; proposal: string; differences: string; review: string; evidenceIds: string[] }[] };
type Result = { id: string; topic: string; author?: string; checkedAt: string; limits: string; rows: Evidence[]; sources: { source: string; status: string; message: string; url?: string }[]; sourceIds?: string[]; start?: string; end?: string; analysis?: Analysis };
type Action = "history" | "get" | "search" | "analyze";
const PAGE_SIZE = 3;

const date = (value: string) => Number.isNaN(Date.parse(value)) ? "data indisponível" : new Date(value).toLocaleString("pt-BR");
const officialUrl = (value?: string) => {
  try {
    const url = new URL(value || "");
    return url.protocol === "https:" && !url.username && !url.password && !url.port && /(?:^|\.)(?:gov|leg)\.br$/i.test(url.hostname) ? url.href : null;
  } catch { return null; }
};
const errorMessage = (error: unknown) => {
  const normalized = normalizeCallableError(error);
  if (normalized.code === "permission-denied") return "Seu acesso à pesquisa foi alterado. Atualize a sessão para continuar.";
  if (normalized.code === "failed-precondition" && normalized.reason === "POLICY_UNAVAILABLE") return "Pesquisa legislativa ainda não está habilitada neste ambiente.";
  return mapReasonToPtBr(normalized.reason, normalized.message);
};

async function research<T>(action: Action, extra: Record<string, unknown> = {}): Promise<T> {
  return callCallable("mandatoLegislativeResearch", { version: 1, action, ...extra });
}

export function SavedLegislativeResearchView() {
  const { user, accessContext, navigationContext, refreshSessionContext } = useMandato();
  const client = useQueryClient();
  const tenantId = accessContext?.workspace?.tenantId;
  const scope = ["legislative-research", user?.uid, tenantId] as const;
  const canRead = Boolean(navigationContext?.effectivePermissionIds.includes("legislativo.pesquisa.read"));
  const canAnalyze = Boolean(navigationContext?.effectivePermissionIds.includes("legislativo.pesquisa.analyze"));
  const [blocked, setBlocked] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [topic, setTopic] = useState("");
  const [author, setAuthor] = useState("");
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const [sourceIds, setSourceIds] = useState<string[]>(['camara', 'senado']);
  const [start, setStart] = useState(() => new Date(Date.parse(today + 'T12:00:00Z') - 6 * 86400000).toISOString().slice(0,10));
  const [end, setEnd] = useState(today);
  const catalog = useQuery({ ...researchSourcesOptions(scope, tenantId), enabled: !blocked && canRead && Boolean(tenantId) });
  const [result, setResult] = useState<Result | null>(null);
  const [filter, setFilter] = useState<"all" | "projeto" | "norma" | "movimentacao">("all");
  const [page, setPage] = useState(1);
  const evidenceSectionRef = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const history = useQuery({ ...researchHistoryOptions(scope), enabled: !blocked && canRead && Boolean(tenantId) });
  const accessDenied = legislativeAccessDenied(catalog.error) || legislativeAccessDenied(history.error);
  useEffect(() => {
    if (!accessDenied || blocked) return;
    setBlocked(true);
    setResult(null);
    void client.cancelQueries({ queryKey: scope });
    client.removeQueries({ queryKey: scope });
    void refreshSessionContext();
  }, [accessDenied, blocked, client, user?.uid, tenantId, refreshSessionContext]);


  async function run(action: Exclude<Action, "history">, extra: Record<string, unknown>) {
    if (busy || !canRead || (action === "analyze" && !canAnalyze)) return;
    setBusy(action);
    if (action === 'search' || action === 'get') {
      requestAnimationFrame(() => evidenceSectionRef.current?.scrollIntoView({block: 'start'}));
    }
    setError("");
    try {
      const next = await research<Result>(action, extra);
      if (!next || !Array.isArray(next.rows) || !Array.isArray(next.sources)) throw new Error("Resposta da pesquisa inválida.");
      setResult(next);
      if (action === 'get') {
        setTopic(next.topic || ''); setAuthor(next.author || '');
        setSourceIds(next.sourceIds ?? ['camara','senado']);
        if (next.start && next.end) { setStart(next.start); setEnd(next.end); }
      }
      if (action !== "analyze") {
        setFilter("all");
        setPage(1);
      }
      await client.invalidateQueries({ queryKey: [...scope, "history"] });
    } catch (cause) {
      const normalized = normalizeCallableError(cause);
      if (normalized.code === "permission-denied") {
        setResult(null);
        setPage(1);
        client.removeQueries({ queryKey: scope });
        void refreshSessionContext();
      }
      setError(errorMessage(cause));
    } finally { setBusy(null); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = topic.trim();
    const cleanAuthor = author.trim();
    if (!clean && !cleanAuthor) {
      setError("Informe um tema ou o nome de um autor.");
      return;
    }
    if (clean && (clean.length < 3 || clean.length > 150)) {
      setError("Informe um tema entre 3 e 150 caracteres.");
      return;
    }
    if (cleanAuthor && (cleanAuthor.length < 2 || cleanAuthor.length > 120 || /["\u0000-\u001f\u007f]/u.test(cleanAuthor))) {
      setError("Informe um autor entre 2 e 120 caracteres, sem aspas.");
      return;
    }
    if (!sourceIds.length || !catalog.data || sourceIds.some(id => !catalog.data.details.some(option => option.id === id))) { setError('Selecione ao menos uma fonte oficial disponível.'); return; }
    if (!start || !end || start > end || end > today) { setError('Informe datas válidas, com início anterior ao fim e sem datas futuras.'); return; }
    if (cleanAuthor && sourceIds.some(id => id !== 'camara' && id !== 'senado')) { setError('O filtro por autor está disponível para Câmara e Senado. Para outras fontes, pesquise pelo tema.'); return; }
    if (!cleanAuthor && clean.length > 100) { setError('Use um tema de até 100 caracteres para consultar as fontes selecionadas.'); return; }
    void run("search", { sourceIds, start, end, ...(clean ? { topic: clean } : {}), ...(cleanAuthor ? { author: cleanAuthor } : {}) });
  }

  function goToPage(next: number) {
    setPage(next);
    evidenceSectionRef.current?.scrollIntoView({ block: "start" });
  }

  if (!canRead) return <GlassPanel className="p-gutter-lg"><p role="alert">Acesso à Pesquisa Legislativa indisponível para este perfil.</p></GlassPanel>;
  const rows = result?.rows.filter(row => filter === "all" || row.kind === filter || filter === "norma" && row.kind === "publicacao") ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const evidence = new Map(result?.rows.map(row => [row.id, row]) ?? []);

  const period = end === today && [7,15,32,90,365].includes(Math.round((Date.parse(end)-Date.parse(start))/86400000)+1) ? String(Math.round((Date.parse(end)-Date.parse(start))/86400000)+1) : 'custom';
  const covered = result?.sources.filter(source => source.status === 'ok').length ?? 0;
  return <div className={copyStyles.copy}>
    <header className="research-copy-heading">
      <h1>Pesquisa Legislativa</h1>
      <p>Descubra referências oficiais, analise um tema com apoio de IA e encaminhe achados diretamente para tramitação, minuta ou monitoramento contínuo.</p>
      <div className="research-query-state"><span className={result ? 'is-saved' : ''}><ResearchDesignIcon name="saved" />{result ? 'Consulta salva no gabinete' : 'Pesquisas salvas no gabinete'}</span><SpatialButton variant="outline" size="sm" type="button" className="legislative-button research-new-query" disabled={Boolean(busy)} onClick={() => {setResult(null); setTopic(''); setAuthor(''); setError(''); setPage(1);}}>Nova pesquisa</SpatialButton></div>
    </header>
    <GlassPanel className="research-copy-search">
      <form onSubmit={submit}>
        <div className="research-search-row">
          <label className="research-topic-label" htmlFor="legislative-topic">Tema ou palavra-chave<SpatialInput icon={<ResearchDesignIcon name="searchField" />} id="legislative-topic" className="legislative-field" type="search" minLength={3} maxLength={150} value={topic} onChange={event => setTopic(event.target.value)} placeholder="Ex.: Santas Casas, SUS, mobilidade…" /></label>
          <label>Período da consulta<SpatialSelect className="legislative-field" value={period} onChange={event => { const value=event.target.value; if(value === 'custom') { setFiltersOpen(true); return; } setStart(new Date(Date.parse(today+'T12:00:00Z')-(Number(value)-1)*86400000).toISOString().slice(0,10)); setEnd(today); }}><option value="7">Últimos 7 dias</option><option value="15">Últimos 15 dias</option><option value="32">Últimos 32 dias</option><option value="90">Últimos 90 dias</option><option value="365">Último ano</option><option value="custom">Período personalizado (sem limite)</option></SpatialSelect></label>
          <div className="research-search-actions"><SpatialButton variant="primary" size="sm" className="legislative-button legislative-action" type="submit" aria-label="Pesquisar leis e projetos" disabled={Boolean(busy) || !catalog.data || catalog.isError || !sourceIds.length}><ResearchDesignIcon name="search" />{busy === 'search' ? 'Pesquisando…' : 'Pesquisar'}</SpatialButton><SpatialButton variant="outline" size="sm" className="legislative-button" type="button" aria-expanded={filtersOpen} aria-controls="research-copy-filters" onClick={() => setFiltersOpen(!filtersOpen)}><ResearchDesignIcon name="filters" />Filtros</SpatialButton></div>
        </div>
        <div className="research-copy-sources"><OfficialSourceMultiselect options={catalog.data?.details ?? []} value={sourceIds} onChange={setSourceIds} disabled={Boolean(busy) || catalog.isPending || catalog.isError} /></div>
        {catalog.isPending && <p role="status" className="text-body-sm">Carregando fontes oficiais…</p>}
        {catalog.isError && <p role="alert" className="text-body-sm text-light-error">Não foi possível carregar as fontes. <SpatialButton variant="outline" size="sm" type="button" className="underline" onClick={() => void catalog.refetch()}>Tentar novamente</SpatialButton></p>}
        <div id="research-copy-filters" hidden={!filtersOpen} className="research-copy-filters">
          <label>Autor do projeto<SpatialInput id="legislative-author" className="legislative-field" type="text" minLength={2} maxLength={120} value={author} onChange={event => setAuthor(event.target.value)} placeholder="Nome do parlamentar" /></label>
          <label>Data inicial<SpatialInput className="legislative-field" type="date" required value={start} max={end || today} disabled={Boolean(busy)} onChange={event => setStart(event.target.value)} /></label>
          <label>Data final<SpatialInput className="legislative-field" type="date" required value={end} min={start} max={today} disabled={Boolean(busy)} onChange={event => setEnd(event.target.value)} /></label>
          <label>Tipo de registro<SpatialSelect className="legislative-field" value={filter} onChange={event => { setFilter(event.target.value as typeof filter); setPage(1); }}><option value="all">Todos os registros</option><option value="projeto">Proposições</option><option value="norma">Normas e publicações</option><option value="movimentacao">Movimentações</option></SpatialSelect></label>
          <p>Intervalo livre, sem limite de duração. Autor é opcional e está disponível para Câmara e Senado. Preencha tema, autor ou ambos.</p>
        </div>
        <div className="research-applied-filters"><div className="research-filter-values"><span>{result ? 'Aplicados:' : 'Filtros:'}</span>{(result?.topic || topic.trim()) && <span className="research-filter-chip research-topic-chip" title={result?.topic || topic.trim()}>Tema: {result?.topic || topic.trim()}</span>}<span className="research-filter-chip">Fontes: {(result?.sourceIds || sourceIds).length} selecionadas</span>{result?.author && <span className="research-filter-chip">Autor: {result.author}</span>}{result?.start && result.end && period === 'custom' && <span className="research-filter-chip research-period-chip">{result.start.split('-').reverse().join('/')} a {result.end.split('-').reverse().join('/')}</span>}</div><div className="research-query-actions">{result && navigationContext?.destinationIds.includes('legislative.drafts') && navigationContext.effectivePermissionIds.includes('legislativo.proposicoes.read') && navigationContext.effectivePermissionIds.includes('legislativo.minutas.write') && <Link className="legislative-button research-create-draft" aria-disabled={Boolean(busy)} onClick={event => {if(busy) event.preventDefault();}} href={'/cadastro-proposicao?' + new URLSearchParams({pesquisa:result.id})}><ResearchDesignIcon name="draftAction" />Criar minuta a partir da pesquisa</Link>}{navigationContext?.destinationIds.includes('legislative.monitors') && navigationContext.effectivePermissionIds.includes('legislativo.monitores.manage') && <Link className="legislative-button research-create-monitor" aria-disabled={Boolean(busy) || !(result?.topic || topic.trim())} onClick={event => {if(busy || !(result?.topic || topic.trim())) event.preventDefault();}} href={'/monitoramento-legislativo?' + new URLSearchParams({tema:result?.topic || topic.trim()})}><ResearchDesignIcon name="monitorAction" />Criar monitor deste tema</Link>}</div></div>
      </form>
    </GlassPanel>
    {error && <div role="alert" className="research-copy-error">{error}</div>}
    <div className="research-copy-columns">
      <section ref={evidenceSectionRef} className="research-copy-results" aria-label="Evidências da pesquisa" aria-busy={busy === 'search' || busy === 'get'}>
        {(busy === 'search' || busy === 'get') && <GlassPanel className="research-copy-loading"><LoadingIndicator compact>{busy === 'get' ? 'Abrindo pesquisa…' : 'Consultando fontes oficiais…'}</LoadingIndicator></GlassPanel>}
        {result ? <>
          <div className="research-result-meta"><span aria-live="polite">Exibindo {visibleRows.length} de {rows.length} registros carregados • Cobertura: {covered}/{result.sources.length} fontes</span><time dateTime={result.checkedAt}>Atualizado em {date(result.checkedAt)}</time></div>
          {visibleRows.map((row,index) => {
            const target = propositionFromOfficialRow({ ...row, sourceId: row.sourceId || row.id.split('-')[0], kind: row.kind === 'projeto' ? 'proposal' : row.kind === 'movimentacao' ? 'movement' : 'publication' });
            const reference = row.title.match(/(?:PLP|PL|PEC|MPV|PDL)\s+[\d.]+\/\d{4}/i)?.[0];
            const summaryAsTitle = Boolean(reference && row.title.trim().toUpperCase() === reference.toUpperCase() && row.summary);
            const title = summaryAsTitle ? row.summary.length > 180 ? row.summary.slice(0,180).replace(/\s+\S*$/, '') + '…' : row.summary : row.title;
            const tone = row.kind === 'norma' || row.kind === 'publicacao' ? 'secondary' : row.kind === 'movimentacao' ? 'tertiary' : 'primary';
            return <GlassPanel key={row.id} className={'research-result-card' + (index === 0 ? ' research-result-featured' : '')}>
              <div className="research-result-identification"><Badge tone={tone}>{row.kind === 'norma' ? 'Norma referenciada' : row.kind === 'publicacao' ? 'Norma / Publicação' : row.kind === 'movimentacao' ? 'Movimentação' : 'Proposição'}</Badge><span className="research-record-reference">{reference}</span><span>{row.source}</span>{row.date && <time dateTime={row.date}>• {row.date.split('-').reverse().join('/')}</time>}{row.organ && <span className="research-record-organ">Órgão: {row.organ}</span>}</div>
              <h2 className="research-result-title">{summaryAsTitle ? <HighlightedText text={title} query={result.topic} /> : title}</h2>
              {!summaryAsTitle && <p className="research-result-summary"><HighlightedText text={row.summary} query={result.topic} /></p>}
              {summaryAsTitle && row.summary.length > 180 && <details className="research-full-summary"><summary>Ementa completa</summary><p><HighlightedText text={row.summary} query={result.topic} /></p></details>}
              {row.author && <p className="research-result-author">Autoria: {row.author}</p>}
              <div className="research-result-footer"><span>Situação: {row.status || 'Não informada'}</span><div>{officialUrl(row.url) && <a href={officialUrl(row.url)!} target="_blank" rel="noopener noreferrer">Publicação oficial</a>}{row.documentUrl && officialUrl(row.documentUrl) && <a href={officialUrl(row.documentUrl)!} target="_blank" rel="noopener noreferrer">Abrir documento</a>}{target && (target.house === 'camara' || target.house === 'senado') && navigationContext?.effectivePermissionIds.includes('legislativo.proposicoes.read') && <TrackingButton target={{house:target.house,id:target.id}} className="research-tracking-link"><ResearchDesignIcon name={index === 0 ? "proceeding" : "proceedingMuted"} />Ver tramitação</TrackingButton>}</div></div>
            </GlassPanel>;
          })}
          {!rows.length && <GlassPanel className="research-copy-empty"><h2>Nenhum registro encontrado</h2><p>Confira os filtros e a cobertura das fontes. O resultado não comprova ausência de propostas sobre o tema.</p></GlassPanel>}
          <nav aria-label="Páginas das evidências" className="research-results-pagination"><SpatialButton variant="outline" size="sm" type="button" className="legislative-button" disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)}>Anterior</SpatialButton><span aria-live="polite">Página {currentPage} de {totalPages} (carregados)</span><SpatialButton variant="outline" size="sm" type="button" className="legislative-button" disabled={currentPage === totalPages} onClick={() => goToPage(currentPage + 1)}>Próxima</SpatialButton></nav>
          <details className="research-source-details"><summary>Cobertura e evidências da consulta</summary><p>{result.limits}</p><p>{result.start && result.end ? `Período: ${result.start} a ${result.end}` : 'Consulta anterior sem filtro de período.'}</p>{result.sources.map(source => <div key={source.source}><Badge tone={source.status === 'ok' ? 'secondary' : 'tertiary'}>{source.status === 'ok' ? 'Disponível' : source.status === 'error' ? 'Indisponível' : 'Cobertura parcial'}</Badge><strong>{source.source}</strong><p>{source.message}</p>{officialUrl(source.url) && <a href={officialUrl(source.url)!} target="_blank" rel="noopener noreferrer">Conferir fonte oficial</a>}</div>)}</details>
        </> : busy === 'search' || busy === 'get' ? null : <GlassPanel className="research-copy-empty"><Search size={24} aria-hidden="true" /><h2>Pesquise nas fontes oficiais</h2><p>Informe um tema ou autor, escolha as fontes e o período. As consultas ficam salvas no histórico do gabinete.</p></GlassPanel>}
      </section>
      <aside className="research-copy-aside">
        <SpatialPanel className="card-surface research-copy-ai" aria-busy={busy === 'analyze'}><header><h2><ResearchDesignIcon name="ai" />Análise com IA</h2>{result?.analysis && <Badge tone="primary">{result.analysis.evidenceCount} {result.analysis.evidenceCount === 1 ? "ref" : "refs"}</Badge>}</header>
          {busy === 'analyze' && <LoadingIndicator compact className="research-ai-loading">Analisando evidências…</LoadingIndicator>}
          {result?.analysis ? result.analysis.ideas.map((idea,index) => <article key={index}><h3>Ideias preliminares</h3><p>{idea.proposal}</p><div className="research-ai-review"><strong>Orientação de revisão</strong><p>{idea.review}</p></div><details><summary>Fundamentação e referências</summary><h4>{idea.title}</h4><p><strong>Hipótese de lacuna: </strong>{idea.gap}</p><p><strong>Comparação: </strong>{idea.differences}</p>{idea.evidenceIds.map(id => { const row=evidence.get(id); const url=row && officialUrl(row.url); return row && url ? <a href={url} key={id} target="_blank" rel="noopener noreferrer">{row.source}: {row.title}</a> : null; })}{index === 0 && canAnalyze && <SpatialButton variant="outline" size="sm" className="legislative-button research-repeat-analysis" disabled={Boolean(busy)} onClick={() => result && void run('analyze', {searchId: result.id})}>Refazer análise com IA</SpatialButton>}</details></article>) : <><h3>Ideias preliminares</h3><p>Analise os registros encontrados para organizar ideias preliminares e pontos de revisão da equipe.</p><div className="research-ai-review"><strong>Orientação de revisão</strong><p>Confira o inteiro teor, a competência legislativa e o impacto orçamentário antes de elaborar a minuta.</p></div></>}
          {result?.analysis?.ideas.length && navigationContext?.destinationIds.includes('legislative.drafts') && navigationContext.effectivePermissionIds.includes('legislativo.proposicoes.read') && navigationContext.effectivePermissionIds.includes('legislativo.minutas.write') ? <Link className="legislative-button legislative-action research-take-to-draft" aria-disabled={Boolean(busy)} onClick={event => { if (busy) event.preventDefault(); }} href={'/cadastro-proposicao?' + new URLSearchParams({pesquisa:result.id})}><ResearchDesignIcon name="export" />Levar referências para Minuta</Link> : null}
          {!result?.analysis && (canAnalyze ? <SpatialButton variant={result?.analysis ? "outline" : "primary"} size="sm" type="button" className={'legislative-button' + (result?.analysis ? '' : ' legislative-action')} disabled={Boolean(busy) || !result?.rows.length} onClick={() => result && void run('analyze', {searchId:result.id})}><Sparkles size={14} aria-hidden="true" />{busy === 'analyze' ? 'Analisando evidências…' : result?.analysis ? 'Refazer análise com IA' : 'Analisar e sugerir ideias com IA'}</SpatialButton> : <p className="research-ai-help">A análise com IA exige uma permissão adicional.</p>)}

        </SpatialPanel>
        <GlassPanel className="research-copy-history"><h2>Histórico de pesquisas salvas</h2>{history.isPending ? <LoadingIndicator>Carregando histórico de pesquisas…</LoadingIndicator> : history.isError ? <div><p role="alert">{errorMessage(history.error)}</p><SpatialButton variant="outline" size="sm" type="button" className="legislative-button" onClick={() => void history.refetch()}>Tentar novamente</SpatialButton></div> : !history.data?.history.length ? <p>Nenhuma pesquisa salva neste gabinete.</p> : <PaginatedList items={history.data.history} label="Páginas do histórico" pageSize={3}>{items => <div className="research-history-items">{items.map(item => <SpatialButton variant="outline" size="sm" key={item.id} type="button" disabled={Boolean(busy)} onClick={() => void run('get',{searchId:item.id})} aria-current={result?.id === item.id ? 'true' : undefined}><strong>{item.topic || 'Projetos por autor'}</strong>{item.author && <span>Autor: {item.author}</span>}<span>Salva em {date(item.checkedAt)}{item.analyzed ? ' • Com análise' : ''}</span></SpatialButton>)}</div>}</PaginatedList>}</GlassPanel>
      </aside>
    </div>
    {<footer className="research-source-health"><span>Saúde das fontes oficiais</span><div>{(result?.sources ?? (catalog.data?.details ?? []).filter(source => sourceIds.includes(source.id)).map(source => ({source:source.label,status:'not_consulted'}))).map(source => <span key={source.source}><i data-status={source.status} />{source.source}<small>{source.status === 'ok' ? 'Consultada' : source.status === 'error' ? 'Indisponível' : source.status === 'not_consulted' ? 'Não consultada' : 'Parcial'}</small></span>)}</div></footer>}
  </div>;
}

function HighlightedText({text,query}:{text:string;query:string}) {
  const words=[...new Set(query.split(/\s+/).filter(word=>word.length >= 3 && !['para','com','das','dos','uma','por','que'].includes(word.toLowerCase())))].slice(0,12);
  if(!words.length) return <>{text}</>;
  const escape=(word:string)=>word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const pattern=new RegExp('('+words.map(escape).join('|')+')','gi');
  return <>{text.split(pattern).map((part,index)=>index % 2 ? <mark key={index}>{part}</mark> : part)}</>;
}
