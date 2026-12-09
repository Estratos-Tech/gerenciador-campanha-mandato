import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, CircleHelp, ExternalLink, Landmark, LoaderCircle, RefreshCw, Search, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ConsoleTemplate } from "@/components/prime/console-template";
import { SemanticText } from "@/components/prime/semantic-text";
import { usePrimeTheme } from "@/components/prime/use-prime-theme";
import { useDialogOrigin } from "@/components/prime/use-dialog-origin";
import { releaseControlSpring, releaseKeyboardSpring } from "@/components/prime/motion";
import { legislativeFailure, officialPropositionLink, productionDate, validProductionPage, validProductionQuery, type LegislativeScope, type LegislativeSource, type OfficialProposition, type ProductionPage, type ProductionQuery } from "@/lib/mandato-legislative-design";
import "./production.css";

export function LegislativeProductionDesign({ source, scope, navigationPaths, onNavigate }: { source: LegislativeSource; scope: LegislativeScope; navigationPaths?: readonly string[]; onNavigate?: (path: string) => void }) {
  const { theme, changeTheme } = usePrimeTheme();
  const allowed = !!scope.uid && !!scope.tenantId && !!scope.identityKey && ["camara", "senado"].includes(scope.house) && /^\d{1,18}$/.test(scope.parliamentarianId) && Array.isArray(scope.permissions) && scope.permissions.includes("legislativo.proposicoes.read") && Array.isArray(scope.years) && scope.years.length > 0 && new Set(scope.years).size === scope.years.length && scope.years.every(y => Number.isInteger(y) && y >= 1990 && y <= new Date().getUTCFullYear());
  return <ConsoleTemplate area="legislative" theme={theme} onThemeChange={changeTheme} navigationPaths={allowed ? navigationPaths ?? ["/propostas"] : []} onNavigate={onNavigate}>
    {allowed ? <ProductionContent key={`${scope.uid}:${scope.tenantId}:${scope.identityKey}:${scope.house}:${scope.parliamentarianId}:${scope.years.join()}`} source={source} scope={scope} theme={theme} /> : <section className="mp-console-panel mp-console-empty"><ShieldCheck /><h1>Produção legislativa protegida</h1><p>É necessário acesso de leitura autorizado ao gabinete. Administração da plataforma não concede esse acesso.</p></section>}
  </ConsoleTemplate>;
}
const relationNames = { author: "Autoria", rapporteur: "Relatoria" };
function ProductionContent({ source, scope, theme }: { source: LegislativeSource; scope: LegislativeScope; theme: "light" | "dark" }) {
  const defaults: ProductionQuery = { year: scope.years[0], relation: "author", page: 1 };
  function fromUrl(): ProductionQuery | null {
    const p = new URLSearchParams(location.search), year = p.get("year"), page = p.get("page");
    if (year !== null && !/^\d{4}$/.test(year) || page !== null && !/^\d{1,3}$/.test(page)) return null;
    const q = { year: year === null ? defaults.year : Number(year), page: page === null ? 1 : Number(page), relation: p.get("relation") ?? "author", ...(p.has("commission") ? { commission: p.get("commission")! } : {}), ...(p.has("phase") ? { phase: p.get("phase")! } : {}) } as ProductionQuery;
    return validProductionQuery(q, scope) ? q : null;
  }
  const [applied, setApplied] = useState<ProductionQuery | null>(fromUrl), [draft, setDraft] = useState<ProductionQuery>(() => fromUrl() ?? defaults);
  const [data, setData] = useState<ProductionPage | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(""), [formError, setFormError] = useState(""), [denied, setDenied] = useState(false), [refresh, setRefresh] = useState(0);
  const [retryAt, setRetryAt] = useState(0), [now, setNow] = useState(Date.now);
  const [selected, setSelected] = useState<OfficialProposition | null>(null), [closing, setClosing] = useState(false);
  const generation = useRef(0), { trigger, popupRef } = useDialogOrigin();
  const queryKey = JSON.stringify(applied), remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  useEffect(() => { const listener = () => { const q = fromUrl(); setApplied(q); setDraft(q ?? defaults); setFormError(""); }; window.addEventListener("popstate", listener); return () => window.removeEventListener("popstate", listener); }, [scope]);
  useEffect(() => { if (!retryAt) return; const timer = window.setInterval(() => { const current = Date.now(); setNow(current); if (current >= retryAt) { clearInterval(timer); setRetryAt(0); } }, 250); return () => clearInterval(timer); }, [retryAt]);
  useEffect(() => {
    if (denied) { setData(null); setSelected(null); setLoading(false); return; }
    const request = ++generation.current; setData(null); setSelected(null); setClosing(false); setLoading(true); setError("");
    if (!applied) { setLoading(false); setError("Os filtros da URL são inválidos. Escolha um exercício e filtros disponíveis para consultar."); return; }
    source.getProduction({ version: 1, action: "getProduction", ...applied }).then(value => {
      if (request !== generation.current) return;
      if (!validProductionPage(value, applied, scope)) throw new Error("Invalid production projection");
      setData(value);
    }).catch(value => { if (request !== generation.current) return; const failure = legislativeFailure(value); setError(failure.message); if (failure.denied) setDenied(true); if (failure.limited) { const current = Date.now(); setNow(current); setRetryAt(current + 10000); } })
      .finally(() => { if (request === generation.current) setLoading(false); });
    return () => { ++generation.current; };
  }, [source, queryKey, refresh, scope, denied]);
  function navigate(q: ProductionQuery) {
    if (denied || remaining || !validProductionQuery(q, scope)) { setFormError("Confira exercício, página e códigos: comissão numérica; fase conforme a fonte selecionada."); return; }
    const url = new URL(location.href); for (const key of ["year", "relation", "page", "commission", "phase"] as const) { const value = q[key]; if (value === undefined) url.searchParams.delete(key); else url.searchParams.set(key, String(value)); }
    history.pushState(null, "", url); setApplied(q); setDraft(q); setFormError("");
    if (JSON.stringify(q) === queryKey) setRefresh(n => n + 1);
  }
  function open(row: OfficialProposition, element: HTMLElement) { trigger.current = element; setSelected(row); setClosing(false); }
  const dirty = JSON.stringify({ ...draft, page: 1 }) !== JSON.stringify(applied ? { ...applied, page: 1 } : null);
  return <>
    <section className="mp-console-panel mp-console-hero mp-leg-hero"><div><p className="mp-eyebrow">Legislativo · Produção oficial</p><h1>Da proposição<br /><span>à atuação pública.</span></h1><p>Acompanhe os vínculos publicados do parlamentar, com fonte e cobertura em cada consulta.</p></div><Landmark aria-hidden="true" className="mp-leg-hero-icon" /></section>
    <div className="mp-leg-source"><Landmark aria-hidden="true" /><strong>{scope.house === "camara" ? "Câmara dos Deputados" : "Senado Federal"}</strong><SemanticText tone="information">Atuação do parlamentar vinculado ao gabinete</SemanticText></div>
    <form className="mp-console-panel mp-leg-filters" onSubmit={event => { event.preventDefault(); navigate({ ...draft, page: 1 }); }} aria-label="Filtros da produção legislativa">
      <label className="mp-console-field">Exercício<select aria-label="Exercício legislativo" disabled={denied || !!selected} value={draft.year} onChange={e => setDraft({ ...draft, year: Number(e.target.value) })}>{scope.years.map(y => <option key={y}>{y}</option>)}</select></label>
      <label className="mp-console-field">Vínculo<select aria-label="Vínculo parlamentar" disabled={denied || !!selected} value={draft.relation} onChange={e => setDraft({ ...draft, relation: e.target.value as ProductionQuery["relation"] })}><option value="author">Autoria</option><option value="rapporteur">Relatoria</option></select></label>
      <label className="mp-console-field">Órgão/comissão · código<Input aria-label="Código da comissão" inputMode="numeric" maxLength={18} disabled={denied || !!selected} value={draft.commission ?? ""} onChange={e => setDraft({ ...draft, commission: e.target.value || undefined })} placeholder="Todos" /></label>
      <label className="mp-console-field">Fase · código<Input aria-label="Código da fase" maxLength={scope.house === "camara" ? 8 : 20} disabled={denied || !!selected} value={draft.phase ?? ""} onChange={e => setDraft({ ...draft, phase: e.target.value.toUpperCase() || undefined })} placeholder="Todas" /></label>
      <Button className="mp-console-primary" type="submit" disabled={loading && !dirty || denied || !!selected || remaining > 0}><Search />Aplicar filtros</Button>
      <p className="mp-field-hint mp-leg-filter-help">{scope.house === "camara" ? "Use o código numérico do órgão e da situação publicados na Câmara. Esses filtros atuam sobre a página carregada." : "Use o código numérico do colegiado e a sigla da situação publicados no Senado. Esses filtros são enviados à consulta da fonte."}</p>
      {dirty && <SemanticText as="p" tone="attention" className="mp-field-hint">Há filtros alterados ainda não aplicados.</SemanticText>}{formError && <p role="alert" className="mp-console-error">{formError}</p>}
    </form>
    {loading && <p className="mp-inline-progress" role="status"><LoaderCircle className="mp-spinner" />Consultando produção legislativa…</p>}
    {error && <p className="mp-console-error" role="alert">{error}</p>}
    {remaining > 0 && <p role="status" className="mp-field-hint">Nova consulta disponível em {remaining}s.</p>}
    {!loading && error && !denied && <Button className="mp-console-secondary" disabled={remaining > 0 || !applied} onClick={() => setRefresh(n => n + 1)}><RefreshCw />Tentar consulta novamente</Button>}
    {data && applied && <>
      <section className="mp-console-panel mp-leg-coverage" aria-label="Cobertura da consulta"><div><BookOpen /><strong>{relationNames[data.relation]} · {data.year} · página {data.page}</strong><SemanticText tone={data.coverage === "confirmed_page" ? "confirmed" : data.coverage === "partial" ? "attention" : "neutral"}>{data.coverage === "confirmed_page" ? "Página confirmada" : data.coverage === "partial" ? "Cobertura parcial" : "Indisponível"}</SemanticText></div>
        <p>{data.loaded} registros carregados nesta página · {data.matched} correspondem aos filtros · {data.unverified} sem detalhe/campo necessário confirmado.</p><p>Consulta em {productionDate(data.checkedAt)}{data.fromCache ? " · resultado preservado em cache" : ""}.</p>
        <SemanticText as="p" tone={data.stale ? "attention" : "neutral"}>{data.stale ? "A fonte falhou. O último resultado autorizado foi preservado com sua posição original e pode estar desatualizado." : data.filterScope === "PROVIDER_PAGE" ? "Filtros restritos à página da Câmara. Os números não representam um total exaustivo de proposições." : "Filtros da consulta do Senado. O recorte retido pode ser limitado a 500 registros; os números não representam um total exaustivo."}</SemanticText>
        <p className="mp-field-hint">Este catálogo contém proposições oficiais. Minutas internas são documentos separados; uma proposição não representa aprovação ou transformação em lei.</p>
      </section>
      {!data.supported ? <section className="mp-console-panel mp-console-empty"><CircleHelp /><h2>Relatoria da Câmara indisponível</h2><p>Este conector não oferece uma rota documentada para essa relação. Não foi consultada a autoria como substituta e isso não confirma ausência de relatorias.</p></section> : data.rows.length === 0 ? <section className="mp-console-panel mp-console-empty"><Search /><h2>Nenhum resultado nesta página</h2><p>A ausência neste recorte não confirma inexistência global de proposições. Verifique filtros e outras páginas disponíveis.</p></section> : <div className="mp-leg-cards" aria-label="Proposições oficiais">{data.rows.map(row => <PropositionCard key={row.id} row={row} house={scope.house} onOpen={element => open(row, element)} />)}</div>}
      <nav className="mp-console-pagination" aria-label="Páginas da produção legislativa"><span>Página {data.page} · {data.matched} exibidos · total exaustivo indisponível</span><div><Button className="mp-console-icon" aria-label="Página legislativa anterior" disabled={data.page <= 1 || loading || remaining > 0} onClick={() => navigate({ ...applied, page: data.page - 1 })}><ArrowLeft /></Button><Button className="mp-console-icon" aria-label="Próxima página legislativa" disabled={!data.hasMore || data.page >= 100 || loading || remaining > 0} onClick={() => navigate({ ...applied, page: data.page + 1 })}><ArrowRight /></Button></div></nav>
      {data.page === 100 && data.hasMore && <SemanticText as="p" tone="attention">Limite de 100 páginas atingido. O restante da fonte não foi representado como consulta completa.</SemanticText>}
    </>}
    <Dialog open={!!selected && !closing} onOpenChange={value => { if (!value) setClosing(true); }} onOpenChangeComplete={value => { if (!value && closing) { setSelected(null); setClosing(false); } }}>
      <DialogContent ref={popupRef} showCloseButton={false} className="mp-theme mp-console-surface mp-console-dialog" overlayClassName="mp-console-backdrop" data-mp-theme={theme} onPointerUpCapture={releaseControlSpring} onKeyUpCapture={releaseKeyboardSpring}>
        <header className="mp-console-dialog-header"><BookOpen /><DialogClose render={<Button className="mp-console-icon" aria-label="Fechar proposição" />}><X /></DialogClose></header>
        <p className="mp-eyebrow">Proposição oficial · {scope.house === "camara" ? "Câmara" : "Senado"}</p><DialogTitle className="mp-console-dialog-title">{selected?.title}</DialogTitle><DialogDescription className="mp-dialog-description">Vínculo publicado de {applied ? relationNames[applied.relation].toLowerCase() : "atuação"}. Não equivale a protocolo de minuta ou aprovação legislativa.</DialogDescription>
        <div className="mp-dialog-body">{selected && <><p className="mp-leg-full-summary">{selected.summary || "Ementa não informada pela fonte."}</p><PropositionFacts row={selected} /><p className="mp-field-hint">Consulta: {productionDate(data?.checkedAt)}. {selected.detailAvailable ? "Detalhe recebido da fonte." : "Detalhe ausente; a cobertura está limitada."}</p><a className="mp-leg-official-link" href={officialPropositionLink(selected, scope.house)!} target="_blank" rel="noreferrer"><ExternalLink />Abrir proposição na fonte oficial</a><details className="mp-leg-evidence"><summary>Referência da evidência</summary><p>Registro da fonte: {selected.id}</p><p>Execução vinculada: <code>{data?.evidenceRunId}</code></p></details></>}</div>
      </DialogContent>
    </Dialog>
  </>;
}
function PropositionCard({ row, house, onOpen }: { row: OfficialProposition; house: LegislativeScope["house"]; onOpen: (element: HTMLElement) => void }) {
  return <article className="mp-console-panel mp-leg-card" aria-label={row.title}><div className="mp-leg-card-heading"><SemanticText tone="information">{relationNames[row.relation]} publicada</SemanticText>{!row.detailAvailable && <SemanticText tone="attention"><AlertTriangle aria-hidden="true" />Detalhe parcial</SemanticText>}</div><h2>{row.title}</h2><p className="mp-leg-summary">{row.summary || "Ementa não informada pela fonte."}</p><div className="mp-leg-stage"><span>{row.commissionLabel || (row.commission ? `Órgão ${row.commission}` : "Órgão não informado")}</span><SemanticText tone={row.phaseLabel ? "information" : "neutral"}>{row.phaseLabel || "Fase não informada"}</SemanticText></div>{row.relationshipStatus && <SemanticText tone={row.relationshipStatus === "ended" ? "attention" : "information"}>{row.relationshipStatus === "ended" ? "Vínculo encerrado na fonte" : "Designação publicada · atualidade não confirmada"}</SemanticText>}<div className="mp-leg-card-actions"><Button className="mp-console-secondary" aria-label={`Ver detalhes de ${row.title}`} onClick={e => onOpen(e.currentTarget)}>Ver detalhes<ArrowRight /></Button><a href={officialPropositionLink(row, house)!} target="_blank" rel="noreferrer" aria-label={`Abrir ${row.title} na fonte oficial`}><ExternalLink />Fonte oficial</a></div></article>;
}
function PropositionFacts({ row }: { row: OfficialProposition }) {
  return <dl className="mp-console-dl"><div><dt>Órgão/comissão</dt><dd>{row.commissionLabel || "Não informado"}{row.commission ? ` · código ${row.commission}` : ""}</dd></div><div><dt>Fase/situação publicada</dt><dd>{row.phaseLabel || "Não informada"}{row.phase ? ` · código ${row.phase}` : ""}</dd></div><div><dt>Posição temporal publicada</dt><dd>{productionDate(row.sourceUpdatedAt)}</dd></div>{row.relation === "rapporteur" && <><div><dt>Designação publicada</dt><dd>{productionDate(row.relationshipStartedAt)}</dd></div><div><dt>Encerramento publicado</dt><dd>{productionDate(row.relationshipEndedAt)}</dd></div><div><dt>Estado do vínculo</dt><dd>{row.relationshipStatus === "ended" ? "Encerrado na fonte" : "Atualidade não confirmada"}</dd></div></>}</dl>;
}
