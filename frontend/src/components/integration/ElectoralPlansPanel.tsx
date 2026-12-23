"use client";
import { SpatialButton } from "@/design-system";

import styles from "../screens/legislative-research/workspace.module.css";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, FileText, Search } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { BackendCallableError, callCallable } from "@/lib/backend/callables";
import { BRAZIL_STATES } from "@/lib/territory-data";

type Candidate = { id: string; name: string; party?: string; year: number; url?: string };
type Candidates = { rows: Candidate[]; year: number; scope: string; source: string };
type City = { id: string; ibge: string; name: string };
type Document = { id: string; title: string; url?: string; sourceUrl?: string; pages: { page: number; text: string }[]; totalPages?: number | null; extraction?: string };
type Documents = { rows: Document[]; warnings?: string[]; scope: string; source?: string; sourceUrl?: string; checkedAt?: string };
const offices = [["1", "Presidente"], ["3", "Governador"], ["5", "Senador"], ["6", "Deputado federal"], ["7", "Deputado estadual"], ["8", "Deputado distrital"], ["11", "Prefeito"], ["13", "Vereador"]] as const;
const themes = [["Todos", []], ["Saúde", ["saude", "sus", "hospital", "medic"]], ["Educação", ["educa", "escola", "professor", "ensino"]], ["Segurança", ["seguranca", "policia", "violencia"]], ["Economia e emprego", ["economia", "emprego", "trabalho", "renda"]], ["Contas públicas", ["imposto", "tribut", "fiscal", "orcamento"]], ["Meio ambiente", ["ambiente", "clima", "sustent", "floresta"]], ["Agricultura", ["agric", "rural", "campo"]], ["Infraestrutura", ["transporte", "infraestrutura", "mobilidade", "rodovia"]]] as const;
const field = "legislative-field w-full rounded-md border border-light-outline-variant bg-light-surface px-3 py-2.5 text-body-sm text-light-on-surface focus-visible:outline-2 focus-visible:outline-light-primary dark:border-dark-outline-variant dark:bg-dark-surface-variant dark:text-dark-on-surface dark:focus-visible:outline-dark-primary";
const chip = "rounded-full border border-light-outline-variant px-3 py-2 text-label-lg transition-colors hover:bg-light-primary-container focus-visible:outline-2 focus-visible:outline-light-primary aria-pressed:border-light-primary aria-pressed:bg-light-primary aria-pressed:text-light-on-primary disabled:cursor-not-allowed disabled:opacity-45 dark:border-dark-outline-variant dark:hover:bg-dark-primary-container dark:focus-visible:outline-dark-primary dark:aria-pressed:border-dark-primary dark:aria-pressed:bg-dark-primary dark:aria-pressed:text-dark-on-primary";
const norm = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const safeLink = (value?: string) => { try { const url = new URL(value || ""); return url.protocol === "https:" ? url.href : null; } catch { return null; } };
const denied = (error: unknown) => error instanceof BackendCallableError && ["permission-denied", "unauthenticated"].includes(error.code);
const errorText = (error: unknown) => error instanceof Error ? error.message : "Não foi possível consultar o TSE.";

function PlanDocument({ candidate, office, territory, theme, scopeKey }: { candidate: Candidate; office: string; territory: string; theme: string; scopeKey: string }) {
  const { markSessionRevoked } = useMandato();
  const [visible, setVisible] = useState(10);
  const query = useQuery({
    queryKey: ["electoral-plans", scopeKey, "document", office, territory, candidate.id],
    queryFn: () => callCallable<Record<string, unknown>, Documents>("mandatoElectoralPlans", { version: 1, action: "proposalDocument", office, territory, id: candidate.id }),
    staleTime: 5 * 60_000,
  });
  const accessDenied = denied(query.error);
  useEffect(() => { if (accessDenied) markSessionRevoked("ACTION_FORBIDDEN"); }, [accessDenied, markSessionRevoked]);
  const data = accessDenied ? null : query.data;
  const terms: readonly string[] = themes.find(([name]) => name === theme)?.[1] || [];
  const pages = data?.rows.flatMap(doc => (doc.pages || []).filter(page => !terms.length || terms.some(term => norm(page.text).includes(term))).map(page => ({ ...page, url: safeLink(doc.url) }))) || [];
  return <GlassPanel className="space-y-4 p-gutter-lg" >
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-label-sm uppercase tracking-wide text-light-primary dark:text-dark-primary">{theme === "Todos" ? "Plano de governo" : theme}</p><h3 className="font-headline text-headline-md">{candidate.name}</h3><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{candidate.party} · {candidate.year}</p></div>{safeLink(candidate.url) && <a href={safeLink(candidate.url)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-label-lg text-light-primary underline dark:text-dark-primary">Candidatura oficial <ArrowUpRight size={14}/></a>}</div>
    {query.isPending && <LoadingIndicator>Consultando documento oficial…</LoadingIndicator>}
    {query.isError && <div role="alert" className="rounded-md bg-light-error-container p-3 text-body-sm text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container">{errorText(query.error)} {!accessDenied && <SpatialButton variant="ghost" type="button" onClick={() => void query.refetch()} className="ml-2 underline">Tentar novamente</SpatialButton>}</div>}
    {data?.warnings?.map((warning, index) => <p key={index} role="status" className="rounded-md bg-light-tertiary-container p-3 text-body-sm text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container">{warning}</p>)}
    {data?.rows.map(doc => <div key={doc.id} className="rounded-md bg-light-surface-variant p-4 dark:bg-dark-surface-variant"><p className="font-headline text-title-md">{doc.title}{doc.totalPages ? ` · ${doc.totalPages} páginas` : ""}</p><div className="mt-2 flex flex-wrap gap-4 text-label-lg">{safeLink(doc.url) ? <a href={safeLink(doc.url)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-light-primary underline dark:text-dark-primary"><FileText size={15}/> Abrir PDF completo</a> : <span>PDF indisponível nesta consulta.</span>}{safeLink(doc.sourceUrl || data.sourceUrl) && <a href={safeLink(doc.sourceUrl || data.sourceUrl)!} target="_blank" rel="noreferrer" className="text-light-primary underline dark:text-dark-primary">Acervo original do TSE ↗</a>}</div>{doc.extraction === "image-only" && <p className="mt-2 text-body-sm">PDF digitalizado sem texto pesquisável. Consulte o arquivo completo.</p>}</div>)}
    {data && !pages.length && <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{data.rows.length ? "Nenhum trecho corresponde ao tema. Consulte o PDF completo." : "Nenhum plano publicado para esta candidatura no acervo consultado. A cobertura da fonte não confirma ausência de propostas."}</p>}
    {pages.slice(0, visible).map((page, index) => <div key={`${page.page}-${index}`} className="rounded-md border-l-4 border-light-primary bg-light-surface-variant p-4 dark:border-dark-primary dark:bg-dark-surface-variant"><p className="whitespace-pre-line text-body-sm leading-relaxed">{page.text}</p>{page.url && <a href={`${page.url}#page=${page.page}`} target="_blank" rel="noreferrer" className="mt-3 inline-block text-label-lg text-light-primary underline dark:text-dark-primary">Página {page.page} no PDF ↗</a>}</div>)}
    {pages.length > visible && <SpatialButton variant="outline" type="button" onClick={() => setVisible(value => value + 10)} className={chip}>Mostrar mais 10 páginas · {pages.length} encontradas</SpatialButton>}
    {data?.checkedAt && <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Consultado em {new Date(data.checkedAt).toLocaleString("pt-BR")}</p>}
  </GlassPanel>;
}

export function ElectoralPlansPanel() {
  const params = useSearchParams();
  const initialOffice = offices.some(([code]) => code === params.get("cargo")) ? params.get("cargo")! : "1";
  const initialUf = BRAZIL_STATES.some(([code]) => code === params.get("uf")?.toLowerCase()) ? params.get("uf")!.toLowerCase() : "df";
  const [office, setOffice] = useState(initialOffice);
  const [uf, setUf] = useState(initialOffice === "8" ? "df" : ["11", "13"].includes(initialOffice) && initialUf === "df" ? "ac" : initialUf);
  const [city, setCity] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState(params.get("nome") || "");
  const [theme, setTheme] = useState("Todos");
  const initialMunicipalityApplied = useRef(false);
  const { user, accessContext, navigationContext, hasDestination, markSessionRevoked } = useMandato();
  const scopeKey = `${user?.uid || ""}:${accessContext?.workspace?.tenantId || ""}:${navigationContext?.policyRevision || ""}:${navigationContext?.memberRevision || ""}`;
  const enabled = Boolean(user && accessContext?.workspace && hasDestination("legislative.electoralPlans"));
  const municipal = office === "11" || office === "13";
  const citiesQuery = useQuery({ queryKey: ["electoral-plans", scopeKey, "cities", uf], queryFn: () => callCallable<{version: number; action: string; uf: string}, { rows: City[] }>("mandatoElectoralPlans", { version: 1, action: "proposalCities", uf }), enabled: enabled && municipal && uf !== "df", staleTime: 60 * 60_000 });
  const cities = citiesQuery.data?.rows || [];
  useEffect(() => { if (!municipal || !cities.length || initialMunicipalityApplied.current) return; initialMunicipalityApplied.current = true; const linked = cities.find(item => item.ibge === params.get("municipio")); if (linked) setCity(linked.id); }, [municipal, cities, params]);
  const territory = office === "1" ? "BR" : municipal ? city : uf.toUpperCase();
  const ready = Boolean(territory && (!municipal || cities.some(item => item.id === city)) && !(municipal && uf === "df") && (office !== "8" || uf === "df"));
  const candidatesQuery = useQuery({ queryKey: ["electoral-plans", scopeKey, "candidates", office, territory], queryFn: () => callCallable<Record<string, unknown>, Candidates>("mandatoElectoralPlans", { version: 1, action: "proposalCandidates", office, territory }), enabled: enabled && ready, staleTime: 5 * 60_000 });
  const accessDenied = (municipal && denied(citiesQuery.error)) || (ready && denied(candidatesQuery.error));
  useEffect(() => { if (accessDenied) markSessionRevoked("ACTION_FORBIDDEN"); }, [accessDenied, markSessionRevoked]);
  const result = accessDenied ? null : candidatesQuery.data;
  const filtered = useMemo(() => (result?.rows || []).filter(item => norm(item.name).includes(norm(search))).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")), [result, search]);
  const stateName = BRAZIL_STATES.find(([code]) => code === uf)?.[1] || uf.toUpperCase();
  const place = office === "1" ? "Brasil" : municipal ? cities.find(item => item.id === city)?.name || "município" : stateName;
  const reset = () => { setCity(""); setSelected([]); setSearch(""); setTheme("Todos"); };
  return <div className={styles.workspace}><div className="legislative-proposals">
    <PageHeader eyebrow="Compromissos nas urnas · TSE" title="Propostas" description="Conheça e compare os documentos eleitorais publicados para cada candidatura e território." actions={<div className="legislative-election-context"><span>Recorte atual</span><strong>Gerais 2026 • Municipais 2024</strong></div>} />
    <GlassPanel className="space-y-5 p-gutter-lg"><div className="legislative-step-heading"><span className="legislative-step-number">1</span><div><h2 className="font-headline text-title-md">Escolha a disputa</h2><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Eleições gerais de 2026 e municipais de 2024.</p></div></div><div className="flex flex-wrap gap-2" aria-label="Cargo">{offices.map(([code, label]) => <SpatialButton variant="outline" key={code} type="button" aria-pressed={office === code} onClick={() => { reset(); setOffice(code); if (code === "8") setUf("df"); else if (["11", "13"].includes(code) && uf === "df") setUf("ac"); }} className={chip}>{label}</SpatialButton>)}</div>{office === "1" ? <p className="rounded-md bg-light-primary-container p-3 text-body-sm text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container">Presidência da República · Brasil</p> : <div className="max-w-sm"><label htmlFor="proposal-state" className="mb-1 block text-label-lg">Estado</label><select id="proposal-state" value={uf} disabled={office === "8"} onChange={event => { reset(); setUf(event.target.value); }} className={field}>{BRAZIL_STATES.filter(([code]) => !municipal || code !== "df").map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></div>}{municipal && <div className="max-w-sm"><label htmlFor="proposal-city" className="mb-1 block text-label-lg">Município de {stateName}</label><select id="proposal-city" value={city} disabled={citiesQuery.isPending || citiesQuery.isError} onChange={event => { setSelected([]); setSearch(""); setCity(event.target.value); }} className={field}><option value="">Escolha o município</option>{cities.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{citiesQuery.isPending && <LoadingIndicator compact>Carregando municípios…</LoadingIndicator>}</div>}
      <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Planos de governo são exigidos para presidente, governador e prefeito. Para os demais cargos, só aparecem documentos efetivamente publicados pelo TSE.</p></GlassPanel>
    {municipal && citiesQuery.isError && <p role="alert" className="rounded-md bg-light-error-container p-4 text-body-sm text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container">Municípios indisponíveis: {errorText(citiesQuery.error)} {!accessDenied && <SpatialButton variant="ghost" type="button" onClick={() => void citiesQuery.refetch()} className="underline">Tentar novamente</SpatialButton>}</p>}
    {ready && candidatesQuery.isPending && <GlassPanel className="p-gutter-lg" ><LoadingIndicator>Consultando candidaturas no TSE…</LoadingIndicator></GlassPanel>}
    {candidatesQuery.isError && ready && <p role="alert" className="rounded-md bg-light-error-container p-4 text-body-sm text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container">{errorText(candidatesQuery.error)} {!accessDenied && <SpatialButton variant="ghost" type="button" onClick={() => void candidatesQuery.refetch()} className="underline">Tentar novamente</SpatialButton>}</p>}
    {result && <GlassPanel className="space-y-4 p-gutter-lg"><div className="flex flex-wrap items-start justify-between gap-3"><div className="legislative-step-heading"><span className="legislative-step-number">2</span><div><h2 className="font-headline text-title-md">Quem comparar · {place}</h2><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{offices.find(([code]) => code === office)?.[1]} · {result.year} · Até quatro candidaturas</p></div></div><Badge tone="neutral">{selected.length}/4</Badge></div>{(result.rows.length > 12 || search) && <label className="relative block"><Search size={17} className="absolute left-3 top-3 text-light-on-surface-variant dark:text-dark-on-surface-variant"/><span className="sr-only">Buscar candidatura</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar pelo nome" className={`${field} pl-10`}/></label>}<div className="legislative-candidates-grid">{filtered.map(candidate => { const active = selected.includes(candidate.id); return <SpatialButton variant="outline" key={candidate.id} type="button" aria-pressed={active} disabled={!active && selected.length >= 4} onClick={() => setSelected(current => active ? current.filter(id => id !== candidate.id) : [...current, candidate.id])} className={`${chip} legislative-candidate flex min-w-0 items-center justify-between gap-3 rounded-md text-left`}><span className="min-w-0"><strong className="block truncate">{candidate.name}</strong><small>{candidate.party || "Partido não informado"} · {candidate.year}</small></span><span aria-hidden="true" className="text-title-md">{active ? "✓" : "+"}</span></SpatialButton>; })}</div>{!filtered.length && <p role="status" className="text-body-sm">{result.rows.length ? "Nenhum nome corresponde à busca." : "Nenhuma candidatura retornada pela fonte neste recorte. Isso não confirma ausência de candidatos."}</p>}<p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Fonte: {result.source || "Tribunal Superior Eleitoral"}. {result.scope}</p></GlassPanel>}
    <GlassPanel className="space-y-4 p-gutter-lg"><div className="legislative-step-heading"><span className="legislative-step-number">3</span><div><h2 className="font-headline text-title-md">O que você quer conhecer?</h2><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Os trechos vêm do texto extraído dos documentos selecionados.</p></div></div><div className="flex flex-wrap gap-2" aria-label="Temas das propostas">{themes.map(([name]) => <SpatialButton variant="outline" key={name} type="button" aria-pressed={theme === name} onClick={() => setTheme(name)} className={chip}>{name}</SpatialButton>)}</div>{!selected.length && <p className="rounded-md bg-light-surface-variant p-4 text-body-sm dark:bg-dark-surface-variant">Selecione uma candidatura acima para abrir os documentos.</p>}<p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Os filtros localizam termos, sem resumir ou classificar propostas. Leia o contexto no PDF; documentos digitalizados podem não ter texto pesquisável.</p></GlassPanel>
    {result && selected.map(id => { const candidate = result.rows.find(item => item.id === id); return candidate ? <PlanDocument key={`${office}:${territory}:${id}`} candidate={candidate} office={office} territory={territory} theme={theme} scopeKey={scopeKey}/> : null; })}
  </div></div>;
}
