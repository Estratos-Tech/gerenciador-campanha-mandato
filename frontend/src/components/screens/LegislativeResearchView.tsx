"use client";

import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, History, LibraryBig, Search, Sparkles } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { callCallable, mapReasonToPtBr, normalizeCallableError } from "@/lib/backend/callables";

type Evidence = { id: string; source: string; kind: "projeto" | "norma"; title: string; summary: string; status: string; url: string; documentUrl?: string; author?: string };
type Analysis = { analyzedAt: string; evidenceCount: number; ideas: { title: string; gap: string; proposal: string; differences: string; review: string; evidenceIds: string[] }[] };
type Result = { id: string; topic: string; author?: string; checkedAt: string; limits: string; rows: Evidence[]; sources: { source: string; status: string; message: string; url: string }[]; analysis?: Analysis };
type History = { history: { id: string; topic: string; author?: string; checkedAt: string; analyzed: boolean }[] };
type Action = "history" | "get" | "search" | "analyze";
const PAGE_SIZE = 10;

const field = "min-h-12 w-full transition-colors motion-reduce:transition-none rounded-md border border-light-outline-variant bg-light-surface px-3 py-2.5 text-body-sm text-light-on-surface focus-visible:outline-2 focus-visible:outline-light-primary dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-on-surface dark:focus-visible:outline-dark-primary";
const secondaryButton = "min-h-11 rounded-md transition-colors motion-reduce:transition-none disabled:cursor-not-allowed border border-light-outline-variant bg-light-surface px-3 py-2 text-label-sm text-light-on-surface hover:bg-light-surface-variant focus-visible:outline-2 focus-visible:outline-light-primary disabled:opacity-50 dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-on-surface dark:hover:bg-dark-surface-variant";
const primaryButton = "min-h-11 transition-opacity hover:opacity-90 motion-reduce:transition-none disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 rounded-md prime-gradient px-4 py-2.5 text-label-sm font-semibold text-light-on-primary shadow-soft-btn focus-visible:outline-2 focus-visible:outline-light-primary disabled:opacity-50";
const date = (value: string) => Number.isNaN(Date.parse(value)) ? "data indisponível" : new Date(value).toLocaleString("pt-BR");
const officialUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ["camara.leg.br", "senado.leg.br", "senado.gov.br", "planalto.gov.br"].some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`)) ? url.href : null;
  } catch { return null; }
};
const errorMessage = (error: unknown) => {
  const normalized = normalizeCallableError(error);
  if (normalized.code === "permission-denied") return "Seu acesso à pesquisa foi alterado. Atualize a sessão para continuar.";
  if (normalized.code === "failed-precondition" && normalized.reason === "POLICY_UNAVAILABLE") return "Pesquisa legislativa ainda não está habilitada neste ambiente.";
  return mapReasonToPtBr(normalized.reason, normalized.message);
};

async function research<T>(action: Action, extra: Record<string, string> = {}): Promise<T> {
  return callCallable("mandatoLegislativeResearch", { version: 1, action, ...extra });
}

export function LegislativeResearchView() {
  const { user, accessContext, navigationContext, refreshSessionContext } = useMandato();
  const client = useQueryClient();
  const tenantId = accessContext?.workspace?.tenantId;
  const scope = ["legislative-research", user?.uid, tenantId] as const;
  const canRead = Boolean(navigationContext?.effectivePermissionIds.includes("legislativo.pesquisa.read"));
  const canAnalyze = Boolean(navigationContext?.effectivePermissionIds.includes("legislativo.pesquisa.analyze"));
  const [topic, setTopic] = useState("");
  const [author, setAuthor] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [filter, setFilter] = useState<"all" | "projeto" | "norma">("all");
  const [page, setPage] = useState(1);
  const evidenceSectionRef = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const history = useQuery({ queryKey: [...scope, "history"], queryFn: () => research<History>("history"), enabled: canRead && Boolean(tenantId), staleTime: 30_000 });

  async function run(action: Exclude<Action, "history">, extra: Record<string, string>) {
    if (busy || !canRead || (action === "analyze" && !canAnalyze)) return;
    setBusy(action);
    setError("");
    try {
      const next = await research<Result>(action, extra);
      if (!next || !Array.isArray(next.rows) || !Array.isArray(next.sources)) throw new Error("Resposta da pesquisa inválida.");
      setResult(next);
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
    void run("search", { ...(clean ? { topic: clean } : {}), ...(cleanAuthor ? { author: cleanAuthor } : {}) });
  }

  function goToPage(next: number) {
    setPage(next);
    evidenceSectionRef.current?.scrollIntoView({ block: "start" });
  }

  if (!canRead) return <GlassPanel className="p-gutter-lg"><p role="alert">Acesso à Pesquisa Legislativa indisponível para este perfil.</p></GlassPanel>;
  const rows = result?.rows.filter(row => filter === "all" || row.kind === filter) ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const evidence = new Map(result?.rows.map(row => [row.id, row]) ?? []);

  return <div className="flex min-w-0 flex-col gap-gutter-lg">
    <PageHeader eyebrow="Assessoria parlamentar · fontes oficiais" title="Pesquisa Legislativa" description="Consulte temas na Câmara e no Senado e organize evidências para a revisão da equipe." />
    <div className="grid items-start gap-gutter-lg xl:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="min-w-0 space-y-gutter-lg">
        <GlassPanel className="p-gutter-md sm:p-gutter-lg">
          <div className="mb-6 flex items-center gap-3 border-b border-light-outline-variant/60 pb-5 dark:border-dark-outline-variant/60">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-light-primary/10 text-light-primary dark:bg-dark-primary/10 dark:text-dark-primary"><LibraryBig aria-hidden="true" className="h-5 w-5" /></span>
            <h2 className="font-headline text-headline-md">Consultar fontes oficiais</h2>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <label htmlFor="legislative-topic" className="block text-label-sm font-semibold">Tema ou palavra-chave <span className="font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">(opcional se informar autor)</span></label>
            <div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" /><input id="legislative-topic" className={`${field} pl-10`} type="search" minLength={3} maxLength={150} value={topic} onChange={event => setTopic(event.target.value)} placeholder="Ex.: transporte escolar, saúde mental" /></div>
            <div className="space-y-2"><label htmlFor="legislative-author" className="block text-label-sm font-semibold">Autor do projeto <span className="font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">(opcional se informar tema)</span></label><input id="legislative-author" className={field} type="text" minLength={2} maxLength={120} value={author} onChange={event => setAuthor(event.target.value)} placeholder="Digite o nome do autor" aria-describedby="legislative-author-help" /><p id="legislative-author-help" className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Preencha o tema, o autor ou ambos. Leis citadas aparecem como contexto.</p></div>
            <div className="flex flex-wrap items-center gap-3"><button className={`${primaryButton} w-full sm:w-auto`} type="submit" disabled={Boolean(busy)}><Search aria-hidden="true" className="h-4 w-4 shrink-0" />{busy === "search" ? "Pesquisando fontes…" : "Pesquisar leis e projetos"}</button><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Use sinônimos para ampliar a consulta por tema.</p></div>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Câmara e Senado: projetos por tema ou autor. Leis federais: referências encontradas nas ementas. A pesquisa não é um inventário exaustivo.</p>
          </form>
        </GlassPanel>
        {error && <GlassPanel className="border-light-error p-gutter-md dark:border-dark-error"><p role="alert" className="text-body-sm text-light-error dark:text-dark-error">{error}</p></GlassPanel>}
        {result && <>
          <GlassPanel className="space-y-4 p-gutter-md sm:p-gutter-lg">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-headline text-headline-md">{result.topic || "Projetos por autor"}</h2>{result.author && <p className="mt-1 text-body-sm">Autor pesquisado: <strong>{result.author}</strong></p>}<p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Consultado em {date(result.checkedAt)} · <span className="tabular-nums">{result.rows.length}</span> registros</p></div><Badge tone="neutral">Pesquisa salva</Badge></div>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{result.limits}</p>
            <div className="grid gap-2 sm:grid-cols-2">{result.sources.map(source => <div key={source.source} className="rounded-md border border-light-outline-variant/60 bg-light-surface-variant/60 p-4 text-body-sm dark:border-dark-outline-variant/60 dark:bg-dark-surface-variant/60"><div className="flex items-center gap-2"><Badge tone={source.status === "ok" ? "secondary" : "tertiary"}>{source.status === "ok" ? "Disponível" : source.status === "error" ? "Indisponível" : "Cobertura parcial"}</Badge>{officialUrl(source.url) && <a className="inline-flex items-center gap-1 text-light-primary underline dark:text-dark-primary" href={officialUrl(source.url)!} target="_blank" rel="noopener noreferrer">{source.source}<ExternalLink className="h-3 w-3" /></a>}</div><p className="mt-2">{source.message}</p></div>)}</div>
            {canAnalyze ? <div className="space-y-2"><button type="button" className={primaryButton} disabled={Boolean(busy) || !result.rows.length} onClick={() => void run("analyze", { searchId: result.id })}><Sparkles className="h-4 w-4" />{busy === "analyze" ? "Analisando evidências…" : result.analysis ? "Refazer análise com IA" : "Analisar e sugerir ideias com IA"}</button><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">A análise usa até 60 ementas. Não confirma ineditismo, vigência ou viabilidade jurídica.</p></div> : <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">A análise com IA exige uma permissão adicional.</p>}
          </GlassPanel>
          {result.analysis && <GlassPanel className="space-y-4 p-gutter-md sm:p-gutter-lg"><div><h2 className="font-headline text-headline-md">Ideias preliminares para revisão</h2><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{result.analysis.evidenceCount} documentos · {date(result.analysis.analyzedAt)}</p></div>{result.analysis.ideas.map((idea, index) => <article key={`${index}-${idea.title}`} className="space-y-2 rounded-md border border-light-outline-variant p-4 dark:border-dark-outline-variant"><h3 className="font-headline text-title-md">{index + 1}. {idea.title}</h3><p><strong>Hipótese de lacuna: </strong>{idea.gap}</p><p><strong>Proposta: </strong>{idea.proposal}</p><p><strong>Comparação: </strong>{idea.differences}</p><p><strong>Antes de elaborar: </strong>{idea.review}</p><div className="flex flex-wrap gap-2">{idea.evidenceIds.map(id => { const row = evidence.get(id); const url = row && officialUrl(row.url); return row && url ? <a key={id} href={url} target="_blank" rel="noopener noreferrer" className="text-body-sm text-light-primary underline dark:text-dark-primary">{row.source}: {row.title}</a> : null; })}</div></article>)}</GlassPanel>}
          <section ref={evidenceSectionRef} className="scroll-mt-24 space-y-3" aria-label="Evidências da pesquisa"><div className="flex flex-wrap gap-2">{([ ["all", "Todos"], ["projeto", "Projetos"], ["norma", "Leis referenciadas"] ] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => { setFilter(value); setPage(1); }} className={filter === value ? primaryButton : secondaryButton}>{label}</button>)}</div>{rows.length > 0 && <p className="text-body-sm text-light-on-surface-variant tabular-nums dark:text-dark-on-surface-variant" aria-live="polite">Exibindo {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, rows.length)} de {rows.length} registros</p>}{visibleRows.map(row => <GlassPanel key={row.id} className="space-y-3 break-words p-gutter-md sm:p-gutter-lg"><div className="flex flex-wrap items-center gap-2"><Badge tone={row.kind === "norma" ? "tertiary" : "primary"}>{row.kind === "norma" ? "Lei referenciada" : "Projeto"}</Badge><span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{row.source}</span></div><h3 className="font-headline text-title-md">{row.title}</h3><p className="text-body-sm">{row.summary}</p>{row.author && <p className="text-body-sm">Autoria: {row.author}</p>}<p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{row.status}</p><div className="flex flex-wrap gap-4 text-body-sm">{officialUrl(row.url) && <a href={officialUrl(row.url)!} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-light-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-light-primary dark:text-dark-primary dark:focus-visible:outline-dark-primary">Conferir fonte oficial</a>}{row.documentUrl && officialUrl(row.documentUrl) && <a href={officialUrl(row.documentUrl)!} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-light-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-light-primary dark:text-dark-primary dark:focus-visible:outline-dark-primary">Abrir documento</a>}</div></GlassPanel>)}{!rows.length && <GlassPanel className="p-gutter-md"><p className="text-body-sm">{filter === "all" ? "Nenhum registro encontrado nesta consulta. Isso não comprova ausência de leis ou projetos sobre o tema." : "Nenhum registro deste tipo no recorte consultado."}</p></GlassPanel>}{totalPages > 1 && <nav aria-label="Páginas das evidências" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-light-outline-variant bg-light-surface/80 p-3 dark:border-dark-outline-variant dark:bg-dark-surface/80"><button type="button" className={secondaryButton} disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)}>Anterior</button><span className="text-label-sm text-light-on-surface-variant tabular-nums dark:text-dark-on-surface-variant" aria-live="polite">Página {currentPage} de {totalPages}</span><button type="button" className={secondaryButton} disabled={currentPage === totalPages} onClick={() => goToPage(currentPage + 1)}>Próxima</button></nav>}</section>
        </>}
      </div>
      <GlassPanel className="p-gutter-md sm:p-gutter-lg xl:sticky xl:top-24"><h2 className="flex items-center gap-2 font-headline text-headline-md"><History aria-hidden="true" className="h-5 w-5 shrink-0 text-light-primary dark:text-dark-primary" />Pesquisas do gabinete</h2><p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Últimas 15 consultas salvas.</p>{history.isPending ? <div role="status" className="mt-4 space-y-2"><span className="sr-only">Carregando histórico</span><div className="skeleton-shimmer h-12 rounded-md" /><div className="skeleton-shimmer h-12 rounded-md" /></div> : history.isError ? <div className="mt-4 space-y-2"><p role="alert" className="text-body-sm text-light-error dark:text-dark-error">{errorMessage(history.error)}</p><button type="button" className={secondaryButton} onClick={() => void history.refetch()}>Tentar novamente</button></div> : !history.data?.history.length ? <p className="mt-4 text-body-sm">Nenhuma pesquisa salva neste gabinete.</p> : <div className="mt-4 max-h-[32rem] space-y-2 overflow-y-auto">{history.data.history.map(item => <button key={item.id} type="button" disabled={Boolean(busy)} onClick={() => void run("get", { searchId: item.id })} aria-current={result?.id === item.id ? "true" : undefined} className="w-full break-words rounded-md border border-light-outline-variant/70 bg-light-surface/50 p-4 text-left transition-colors hover:bg-light-surface-variant focus-visible:outline-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-50 aria-[current=true]:border-light-primary aria-[current=true]:bg-light-primary/5 motion-reduce:transition-none dark:border-dark-outline-variant/70 dark:bg-dark-surface/50 dark:hover:bg-dark-surface-variant dark:focus-visible:outline-dark-primary dark:aria-[current=true]:border-dark-primary dark:aria-[current=true]:bg-dark-primary/10"><span className="block font-semibold">{item.topic || "Projetos por autor"}</span>{item.author && <span className="mt-1 block text-label-sm">Autor: {item.author}</span>}<span className="mt-1 block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{date(item.checkedAt)}{item.analyzed ? " · Com análise" : ""}</span></button>)}</div>}</GlassPanel>
    </div>
  </div>;
}
