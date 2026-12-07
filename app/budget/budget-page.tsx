import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, BarChart3, CheckCircle2, CircleHelp, Landmark, LoaderCircle, RefreshCw, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ConsoleTemplate } from "@/components/prime/console-template";
import { usePrimeTheme } from "@/components/prime/use-prime-theme";
import { useDialogOrigin } from "@/components/prime/use-dialog-origin";
import { releaseControlSpring, releaseKeyboardSpring } from "@/components/prime/motion";
import { budgetKeys, budgetLabels, coverageLabels, bandLabels, validBudgetResponse, budgetFailure, money, type BudgetSource, type BudgetScope, type BudgetResponse, type BudgetMetric, type Band, type BudgetGroup } from "@/lib/mandato-budget-design";
import { HousePositionPanel } from "./house-position";
import { SemanticText, coverageTone, type SemanticTone } from "@/components/prime/semantic-text";
import "./budget.css";

export function BudgetPageDesign({ source, scope, navigationPaths, onNavigate }: { source: BudgetSource; scope: BudgetScope; navigationPaths?: readonly string[]; onNavigate?: (path: string) => void }) {
  const { theme, changeTheme } = usePrimeTheme();
  const allowed = !!scope.uid && !!scope.tenantId && !!scope.identityKey && scope.canRead && Array.isArray(scope.years) && scope.years.length > 0 && new Set(scope.years).size === scope.years.length && scope.years.every(y => Number.isInteger(y) && y >= 2009 && y <= new Date().getUTCFullYear() + 1);
  return <ConsoleTemplate area="budget" theme={theme} onThemeChange={changeTheme} navigationPaths={allowed ? navigationPaths ?? ["/emendas"] : []} onNavigate={onNavigate}>
    {allowed ? <BudgetContent key={`${scope.uid}:${scope.tenantId}:${scope.identityKey}:${scope.years.join()}`} source={source} scope={scope} theme={theme} /> : <section className="mp-console-panel mp-console-empty"><ShieldCheck /><h1>Resumo protegido</h1><p>É necessário acesso ao gabinete e a um exercício autorizado.</p></section>}
  </ConsoleTemplate>;
}
const reasons: Record<string, string> = { CALCULATED: "Base confirmada em todo o recorte", NO_COMPARABLE_AMENDMENTS: "Não há emendas com ambas as etapas confirmadas", INCOMPLETE_COVERAGE: "Cobertura insuficiente para calcular a taxa", NO_POSITIVE_BASE: "A base não é positiva" };
const bandTones: Record<Band, SemanticTone> = { conflict: "conflict", paid: "confirmed", committed_unpaid: "attention", budget_uncommitted: "attention", unconfirmed: "neutral" };
type Selection = { kind: "metric"; value: BudgetMetric } | { kind: "band"; value: Band };
function BudgetContent({ source, scope, theme }: { source: BudgetSource; scope: BudgetScope; theme: "light" | "dark" }) {
  function yearFromUrl() { const raw = new URLSearchParams(location.search).get("year"); return raw === null ? scope.years[0] : /^\d{4}$/.test(raw) && scope.years.includes(Number(raw)) ? Number(raw) : 0; }
  const [year, setYear] = useState(yearFromUrl), [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<BudgetResponse | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(""), [denied, setDenied] = useState(false);
  const [grouping, setGrouping] = useState<"uf" | "municipality" | "organ">("uf"), [uf, setUf] = useState("all"), [groupPage, setGroupPage] = useState(0);
  const [selection, setSelection] = useState<Selection | null>(null), [closing, setClosing] = useState(false), [detailPage, setDetailPage] = useState(0);
  const generation = useRef(0), { trigger, popupRef } = useDialogOrigin();
  useEffect(() => { const listener = () => setYear(yearFromUrl()); window.addEventListener("popstate", listener); return () => window.removeEventListener("popstate", listener); }, [scope]);
  useEffect(() => {
    const request = ++generation.current; setData(null); setError(""); setLoading(true); setDenied(false); setUf("all"); setGroupPage(0); setSelection(null);
    if (!scope.years.includes(year)) { setLoading(false); setError("Escolha um exercício autorizado para consultar o resumo."); return; }
    source.unifiedSearch({ action: "unifiedSearch", filter: { year, page: 1, programKey: "all" } }).then(value => {
      if (request !== generation.current) return;
      if (!validBudgetResponse(value, year)) throw new Error("Invalid projection");
      setData(value);
    }).catch(value => { if (request === generation.current) { const failure = budgetFailure(value); setError(failure.message); setDenied(failure.denied); } }).finally(() => { if (request === generation.current) setLoading(false); });
    return () => { ++generation.current; };
  }, [source, scope.years, year, refresh]);
  function changeYear(value: number) { if (!scope.years.includes(value)) return; const url = new URL(location.href); url.searchParams.set("year", String(value)); history.replaceState(null, "", url); setYear(value); }
  function open(value: Selection, element: HTMLElement) { trigger.current = element; setSelection(value); setClosing(false); setDetailPage(0); }
  const s = data?.executiveSummary;
  const groups = s ? grouping === "uf" ? s.territory.states : grouping === "municipality" ? s.municipalTerritory.municipalities : s.ministries.organs : [];
  const filteredGroups = grouping === "organ" || uf === "all" ? groups : groups.filter(g => g.uf === uf);
  const records = selection?.kind === "metric" ? selection.value.contributions ?? [] : s?.bands.assignments.filter(a => a.band === selection?.value) ?? [];
  return <>
    <section className="mp-console-panel mp-console-hero mp-budget-hero"><div><p className="mp-eyebrow">Emendas · Visão executiva</p><h1>Recursos em perspectiva.<br /><span>Decisões com evidência.</span></h1><p>Da dotação ao pagamento, com a cobertura de cada informação à vista.</p></div><Landmark className="mp-budget-hero-icon" aria-hidden="true" /></section>
    <div className="mp-budget-toolbar"><label className="mp-console-field">Exercício<select aria-label="Exercício" value={year} disabled={!!selection} onChange={e => changeYear(Number(e.target.value))}>{!year && <option value={0}>Selecione</option>}{scope.years.map(y => <option key={y}>{y}</option>)}</select></label><Button className="mp-console-secondary" disabled={loading || denied || !!selection || !year} onClick={() => setRefresh(n => n + 1)}><RefreshCw />Recarregar resumo</Button></div>
    {loading && <p className="mp-inline-progress" role="status"><LoaderCircle className="mp-spinner" />Consultando retrato do exercício…</p>}
    {error && <p className="mp-console-error" role="alert">{error}</p>}
    {s && <>
      <section className="mp-console-panel mp-budget-position" aria-label="Posição do resumo"><div>{s.scopeComplete && !data.partial ? <CheckCircle2 data-mp-tone="confirmed" /> : <AlertTriangle data-mp-tone="attention" />}<strong>{s.amendments} emendas no exercício {s.year}</strong></div><p data-mp-tone={data.stale ? "attention" : "neutral"}>{data.generatedAt === null ? "Posição do retrato indisponível" : `Retrato gerado em ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(data.generatedAt)} · Brasília`}</p><p data-mp-tone={!s.scopeComplete || data.partial || data.stale ? "attention" : "confirmed"}>{!s.scopeComplete || data.partial ? "Cobertura incompleta: os valores conhecidos não representam o total completo." : "Cobertura do retrato completa. Cada indicador mantém sua própria cobertura."}{data.stale && " O retrato está desatualizado."}</p></section>
      <HousePositionPanel key={year} source={source} year={year} onDenied={() => { setData(null); setDenied(true); setError("Seu acesso ao resumo orçamentário não está disponível."); }} />
      {s.amendments === 0 ? <section className="mp-console-panel mp-console-empty"><BarChart3 /><h2>Nenhuma emenda neste retrato</h2><p>Ausência de registros não confirma ausência de destinação ou execução. Nenhum valor financeiro foi substituído por zero.</p></section> : <>
        <div className="mp-budget-metrics" aria-label="Indicadores financeiros">{budgetKeys.map(key => { const m = s.metrics.find(m => m.key === key)!; return <MetricCard key={key} metric={m} onOpen={element => open({ kind: "metric", value: m }, element)} />; })}</div>
        <section className="mp-console-panel mp-budget-section"><header><div><p className="mp-eyebrow">Cinco faixas exclusivas</p><h2>Onde estão as emendas</h2></div><p>Cada emenda pertence a uma única faixa. Conflitos têm precedência, inclusive quando há pagamento confirmado.</p></header><div className="mp-budget-bands">{s.bands.precedence.map(band => <button key={band} className={`mp-budget-band mp-budget-band-${band}`} onClick={e => open({ kind: "band", value: band }, e.currentTarget)}><SemanticText as="strong" tone={bandTones[band]}>{s.bands.counts[band]}</SemanticText><SemanticText tone={bandTones[band]}>{bandLabels[band]}</SemanticText><ArrowRight aria-hidden="true" /></button>)}</div></section>
        <section className="mp-console-panel mp-budget-section"><header><div><p className="mp-eyebrow">Funil de execução</p><h2>Cada etapa, sua base</h2></div><p>As taxas usam as bases confirmadas pelo serviço. Pagamento e liquidação permanecem separados.</p></header><ol className="mp-budget-stages">{s.funnel.stages.map((m, index) => <li key={m.key}><span className="mp-budget-step">{index + 1}</span><strong>{budgetLabels[m.key]}</strong><span>{money(m.amount ?? m.knownAmount)}</span><SemanticText as="small" tone={coverageTone[m.coverage]}>{coverageLabels[m.coverage]}{m.amount === null && m.knownAmount !== null ? " · subtotal conhecido" : ""}</SemanticText></li>)}</ol><div className="mp-budget-rates">{s.funnel.comparisons.map(c => <div key={c.key}><span>{budgetLabels[c.key]} / {budgetLabels[c.base]}</span><strong data-mp-tone={c.ratePercent === null ? "neutral" : "information"}>{c.ratePercent === null ? "Não disponível" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(c.ratePercent)}%`}</strong><SemanticText as="small" tone={c.reason === "INCOMPLETE_COVERAGE" ? "attention" : c.reason === "CALCULATED" ? "information" : "neutral"}>{reasons[c.reason]}</SemanticText></div>)}</div></section>
        <section className="mp-console-panel mp-budget-section"><header><div><p className="mp-eyebrow">Destino dos recursos</p><h2>Parcelas e órgãos</h2></div><p>Subtotais localizados não representam totais completos. Emendas podem aparecer em vários grupos; as contagens não devem ser somadas.</p></header><div className="mp-status-filters" role="group" aria-label="Agrupamento do resumo">{(["uf", "municipality", "organ"] as const).map(key => <button key={key} aria-pressed={grouping === key} onClick={() => { setGrouping(key); setUf("all"); setGroupPage(0); }}>{{ uf: "Por UF", municipality: "Por município", organ: "Por órgão" }[key]}</button>)}</div>
          {grouping !== "organ" && <label className="mp-console-field mp-budget-uf">UF nesta apresentação<select aria-label="UF nesta apresentação" value={uf} onChange={e => { setUf(e.target.value); setGroupPage(0); }}><option value="all">Todas as UFs disponíveis</option>{Array.from(new Set(groups.map(g => g.uf!))).sort().map(value => <option key={value}>{value}</option>)}</select></label>}
          <p className="mp-field-hint">{grouping === "organ" ? `${s.ministries.unclassifiedAmendments} emendas sem classificação completa de órgão. Órgãos são identificados por exercício e código.` : `${grouping === "uf" ? s.territory.withoutStateProjection : s.municipalTerritory.withoutMunicipalProjection} emendas sem projeção ${grouping === "uf" ? "estadual" : "municipal"}. O filtro de UF muda apenas esta apresentação; os indicadores acima permanecem no exercício completo.`}</p>
          {filteredGroups.length === 0 ? <p className="mp-field-hint">Nenhuma projeção disponível para este agrupamento.</p> : <div className="mp-budget-group-list">{filteredGroups.slice(groupPage * 10, groupPage * 10 + 10).map(g => <GroupRow key={`${g.uf}:${g.municipality}:${g.year}:${g.code}`} group={g} kind={grouping} />)}</div>}
          {filteredGroups.length > 10 && <nav className="mp-console-pagination" aria-label="Páginas dos agrupamentos"><span>{groupPage + 1} / {Math.ceil(filteredGroups.length / 10)}</span><Button className="mp-console-secondary" disabled={groupPage === 0} onClick={() => setGroupPage(n => n - 1)}>Anteriores</Button><Button className="mp-console-secondary" disabled={(groupPage + 1) * 10 >= filteredGroups.length} onClick={() => setGroupPage(n => n + 1)}>Próximos</Button></nav>}
        </section>
      </>}
    </>}
    <Dialog open={!!selection && !closing} onOpenChange={value => { if (!value) setClosing(true); }} onOpenChangeComplete={value => { if (!value && closing) { setSelection(null); setClosing(false); } }}>
      <DialogContent ref={popupRef} showCloseButton={false} className="mp-theme mp-console-surface mp-console-dialog" overlayClassName="mp-console-backdrop" data-mp-theme={theme} onPointerUpCapture={releaseControlSpring} onKeyUpCapture={releaseKeyboardSpring}>
        <header className="mp-console-dialog-header"><CircleHelp /><DialogClose render={<Button className="mp-console-icon" aria-label="Fechar memória do resumo" />}><X /></DialogClose></header>
        <DialogTitle className="mp-console-dialog-title">{selection?.kind === "metric" ? budgetLabels[selection.value.key] : selection ? bandLabels[selection.value] : "Resumo"}</DialogTitle><DialogDescription className="mp-dialog-description">Exercício {year}. Memória do mesmo retrato autorizado; abrir este painel não inicia coleta externa.</DialogDescription>
        <div className="mp-dialog-body mp-budget-memory">{selection?.kind === "metric" && <p data-mp-tone={coverageTone[selection.value.coverage]}>{selection.value.amount === null ? "Total não confirmado. Subtotal conhecido: " : "Total confirmado: "}{money(selection.value.amount ?? selection.value.knownAmount)} · {coverageLabels[selection.value.coverage]}</p>}
          {records.length === 0 && <p>Nenhum registro disponível nesta memória.</p>}{records.slice(detailPage * 20, detailPage * 20 + 20).map(record => <article key={record.amendment}><strong>Emenda {record.amendment}</strong>{"coverage" in record ? <p data-mp-tone={coverageTone[record.coverage]}>{money(record.amount)} · {coverageLabels[record.coverage]}</p> : <p data-mp-tone={bandTones[record.band]}>{bandLabels[record.band]}{record.hasPositivePaidAmount === true && <SemanticText tone="confirmed"> · possui pagamento positivo confirmado</SemanticText>}</p>}</article>)}
          {records.length > 20 && <nav className="mp-console-pagination" aria-label="Páginas da memória"><Button className="mp-console-secondary" disabled={detailPage === 0} onClick={() => setDetailPage(n => n - 1)}>Voltar registros</Button><span>Página {detailPage + 1}</span><Button className="mp-console-secondary" disabled={(detailPage + 1) * 20 >= records.length} onClick={() => setDetailPage(n => n + 1)}>Mais registros</Button></nav>}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
function MetricCard({ metric: m, onOpen }: { metric: BudgetMetric; onOpen: (element: HTMLElement) => void }) {
  return <button className="mp-console-panel mp-budget-metric" aria-label={`Ver memória de ${budgetLabels[m.key]}`} onClick={e => onOpen(e.currentTarget)}><span>{budgetLabels[m.key]}</span><strong>{money(m.amount ?? m.knownAmount)}</strong><SemanticText as="small" tone={coverageTone[m.coverage]}>{m.amount !== null ? "Total confirmado" : m.knownAmount !== null ? "Subtotal conhecido" : "Sem valor confirmado"}</SemanticText><SemanticText className={`mp-budget-coverage mp-budget-${m.coverage}`} tone={coverageTone[m.coverage]}>{coverageLabels[m.coverage]}</SemanticText></button>;
}
function GroupRow({ group: g, kind }: { group: BudgetGroup; kind: string }) {
  return <article className="mp-budget-group-row"><div><h3>{kind === "organ" ? g.name : kind === "municipality" ? `${g.municipality} · ${g.uf}` : g.uf}</h3><small>{g.amendments} emendas{kind === "organ" ? ` · ${g.year}:${g.code}` : g.ufOnlyRecords ? ` · ${g.ufOnlyRecords} registros somente estaduais excluídos dos subtotais municipais` : ""}</small></div>{["committed", "paid"].map(key => { const m = g.metrics.find(m => m.key === key); return <div key={key}><span>{budgetLabels[key]} · subtotal</span><strong>{money(m?.knownAmount ?? null)}</strong><SemanticText as="small" tone={m ? coverageTone[m.coverage] : "neutral"}>{m ? coverageLabels[m.coverage] : "Indisponível"}</SemanticText></div>; })}</article>;
}
