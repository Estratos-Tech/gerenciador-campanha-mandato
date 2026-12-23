"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, RefreshCw, Search, Vote } from "lucide-react";
import { MyResultPanel } from "@/components/integration/MyResultPanel";
import { TerritoryMapPanel } from "@/components/integration/TerritoryMapPanel";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { BRAZIL_STATES, TSE_OFFICES, officialResultUrl, type TseMunicipality, type TseResult } from "@/lib/tse-results";

type RaResult = { source: string; generatedAt: string; candidate: null | { candidateName: string; totalVotes: number; unmappedVotes: number; regions: { ra: string; votes: number }[] } };

function CandidatePhoto({ sequence, name, election, uf }: { sequence?: string; name?: string; election: string; uf: string }) {
  const [failed, setFailed] = useState(false);
  const scope = election === "6257" || uf === "br" ? "br" : uf;
  const src = sequence ? `https://resultados.tse.jus.br/oficial/ele2026/${election}/fotos/${scope}/${sequence}.jpeg` : "";
  useEffect(() => setFailed(false), [src]);
  return src && !failed ? <img src={src} alt={`Foto oficial de ${name}`} loading="lazy" onError={() => setFailed(true)} className="h-20 w-16 shrink-0 rounded-md border border-light-outline-variant object-cover object-top dark:border-dark-outline-variant" /> : <span aria-label="Foto oficial indisponível" className="grid h-20 w-16 shrink-0 place-items-center rounded-md bg-light-primary-container text-light-primary dark:bg-dark-primary-container dark:text-dark-primary"><Vote className="h-7 w-7" /></span>;
}

const format = new Intl.NumberFormat("pt-BR");
const percent = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const field = "w-full rounded-md border border-light-outline-variant bg-light-surface px-3 py-2.5 text-body-sm text-light-on-surface focus-visible:outline-2 focus-visible:outline-light-primary dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-on-surface dark:focus-visible:outline-dark-primary";

async function getTse<T>(params: URLSearchParams): Promise<T> {
  const response = await fetch(`/api/tse-2026?${params}`);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Consulta ao TSE indisponível.");
  return body as T;
}

export function MeuResultadoView(_props: { initialDark?: boolean; initialMobile?: boolean; showStatesBar?: boolean } = {}) {
  return <MyResultPanel />;
}

export function Resultados2026View() {
  const [officeCode, setOfficeCode] = useState("6");
  const [uf, setUf] = useState("df");
  const [city, setCity] = useState("");
  const [turn, setTurn] = useState<1 | 2>(1);
  const [party, setParty] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedSequence, setSelectedSequence] = useState("");
  const office = TSE_OFFICES.find(item => item.code === officeCode)!;
  const offices = TSE_OFFICES.filter(item => uf === "br" ? item.code === "1" : uf === "df" ? item.code !== "7" : item.code !== "8");
  const cities = useQuery({
    queryKey: ["tse-2026-cities", uf], enabled: uf !== "br", staleTime: 60 * 60_000,
    queryFn: () => getTse<TseMunicipality[]>(new URLSearchParams({ kind: "cities", uf })),
  });
  const result = useQuery({
    queryKey: ["tse-2026-result", officeCode, uf, city, turn], staleTime: 60_000,
    queryFn: () => getTse<TseResult>(new URLSearchParams({ kind: "result", office: officeCode, uf, city, turn: String(turn) })),
  });
  const parties = useMemo(() => [...new Set((result.data?.candidates || []).map(item => item.party).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [result.data]);
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("pt-BR");
    return (result.data?.candidates || []).filter(item =>
      (party === "all" || item.party === party) &&
      (!needle || item.ballotName.toLocaleLowerCase("pt-BR").includes(needle) || item.name.toLocaleLowerCase("pt-BR").includes(needle) || item.number.includes(needle))
    );
  }, [result.data, party, search]);
  const selected = result.data?.candidates.find(item => item.sequence === selectedSequence) || filtered[0];
  const canHaveRunoff = officeCode === "1" || officeCode === "3";
  const scopeName = city ? `${cities.data?.find(item => item.code === city)?.name || city}/${uf.toUpperCase()}` : result.data?.scopeName;
  const ra = useQuery({
    queryKey: ["tse-2026-ra", officeCode, uf, city, turn, selected?.number],
    enabled: uf === "df" && !city && turn === 1 && Boolean(selected?.number), staleTime: 60 * 60_000,
    queryFn: () => getTse<RaResult>(new URLSearchParams({ kind: "ra", office: officeCode, uf, candidate: selected!.number })),
  });

  function chooseUf(next: string) {
    setUf(next); setCity(""); setParty("all"); setSearch(""); setSelectedSequence(""); setTurn(1);
    if (next === "df" && officeCode === "7") setOfficeCode("8");
    if (next !== "df" && officeCode === "8") setOfficeCode("7");
  }

  return <div className="flex flex-col gap-gutter-lg">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <PageHeader eyebrow="Dados oficiais TSE • eleição 2026" title="Resultado Eleições 2026" description="Consulte candidatos e votos oficiais do TSE por Brasil, estado e município." />
      <a href={officialResultUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-md border border-light-outline-variant bg-light-surface px-4 py-2 text-label-sm font-semibold text-light-primary hover:bg-light-surface-variant focus-visible:outline-2 focus-visible:outline-light-primary dark:border-dark-outline-variant dark:bg-dark-surface dark:text-dark-primary"><ExternalLink className="h-4 w-4" />Conferir no TSE</a>
    </div>
    <GlassPanel className="p-gutter-md sm:p-gutter-lg">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label className="grid gap-2 text-label-sm font-semibold">Cargo<select className={field} value={officeCode} onChange={event => { setOfficeCode(event.target.value); setTurn(1); setParty("all"); setSelectedSequence(""); }}>{offices.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
        <label className="grid gap-2 text-label-sm font-semibold">Estado<select className={field} value={uf} onChange={event => chooseUf(event.target.value)}>{officeCode === "1" && <option value="br">Brasil — resultado nacional</option>}{BRAZIL_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
        <label className="grid gap-2 text-label-sm font-semibold">Cidade / local de votação<select className={field} value={city} disabled={uf === "br" || cities.isPending || cities.isError} onChange={event => { setCity(event.target.value); setSelectedSequence(""); }}><option value="">Total do estado</option>{(cities.data || []).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
        <label className="grid gap-2 text-label-sm font-semibold">Partido<select className={field} value={party} onChange={event => { setParty(event.target.value); setSelectedSequence(""); }}><option value="all">Todos os partidos</option>{parties.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
      </div>
      {cities.isError && <p role="alert" className="mt-3 text-label-sm text-light-error dark:text-dark-error">Lista de cidades indisponível. O total do estado continua disponível.</p>}
      <div className="mt-5 flex flex-wrap items-center gap-3 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
        {canHaveRunoff ? <div className="inline-flex gap-1 rounded-md bg-light-surface-variant p-1 dark:bg-dark-surface-variant" role="group" aria-label="Turno da eleição">{([1, 2] as const).map(value => <SpatialButton variant="primary" key={value} type="button" aria-pressed={turn === value} onClick={() => { setTurn(value); setSelectedSequence(""); }} className="rounded px-3 py-1.5 font-semibold aria-pressed:bg-light-primary aria-pressed:text-white dark:aria-pressed:bg-dark-primary dark:aria-pressed:text-dark-on-primary">{value}º turno</SpatialButton>)}</div> : <Badge tone="primary">1º turno</Badge>}
        {result.data && <Badge tone={result.data.totalized ? "secondary" : "tertiary"}>{result.data.totalized ? "Totalização encerrada" : "Totalização em andamento"}</Badge>}
        {result.data?.generatedAt && <span>Arquivo gerado em {result.data.generatedAt}</span>}
        <SpatialButton variant="primary" type="button" onClick={() => void result.refetch()} disabled={result.isFetching} className="inline-flex items-center gap-1 rounded px-2 py-1 font-semibold text-light-primary hover:bg-light-primary-container focus-visible:outline-2 dark:text-dark-primary disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${result.isFetching ? "animate-spin" : ""}`} />Atualizar</SpatialButton>
      </div>
    </GlassPanel>
    {result.isPending && <GlassPanel className="p-8"><LoadingIndicator>Carregando resultado eleitoral do TSE...</LoadingIndicator></GlassPanel>}
    {result.isError && <GlassPanel className="p-6"><p role="alert" className="font-semibold text-light-error dark:text-dark-error">{result.error.message}</p><p className="mt-2 text-body-sm">Confira o recorte ou tente atualizar a consulta.</p></GlassPanel>}
    {result.data && !result.data.countingStarted && <GlassPanel className="p-6"><p role="status" className="font-semibold">Aguardando início da apuração pelo TSE neste recorte.</p><p className="mt-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Nenhum resultado de candidato será apresentado até a fonte indicar apuração.</p></GlassPanel>}
    {result.data?.countingStarted && <>
      <div className="grid gap-4 lg:grid-cols-3">
        <GlassPanel className="p-5"><p className="text-label-sm font-semibold uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">Candidato selecionado</p><div className="mt-4 flex items-center gap-3"><CandidatePhoto sequence={selected?.sequence} name={selected?.ballotName} election={office.election} uf={uf} /><div><h2 className="font-headline text-headline-sm font-bold">{selected?.ballotName || "Nenhum candidato"}</h2><p className="text-body-sm">{selected ? `${selected.party} • ${selected.number}` : "Selecione outro recorte"}</p>{selected?.status && <Badge tone={selected.elected ? "secondary" : "neutral"}>{selected.status}</Badge>}</div></div></GlassPanel>
        <GlassPanel className="p-5"><p className="text-label-sm font-semibold uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">Votos em {scopeName}</p><p className="mt-3 font-headline text-display-lg font-bold tabular-nums">{selected ? format.format(selected.votes) : "—"}</p><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{selected ? `${percent.format(selected.percent)}% dos votos válidos` : "Candidato indisponível"}</p></GlassPanel>
        <GlassPanel className="p-5"><p className="text-label-sm font-semibold uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">Votos válidos no recorte</p><p className="mt-3 font-headline text-display-lg font-bold tabular-nums">{format.format(result.data.statistics.validVotes)}</p><p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{office.label} · {turn}º turno</p></GlassPanel>
      </div>
      <GlassPanel className="p-5"><h2 className="font-headline text-headline-sm font-bold">Brancos e nulos — {office.label}</h2><p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Totais de {scopeName} para o cargo selecionado.</p><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Votos em branco", result.data.statistics.blankVotes], ["Votos nulos", result.data.statistics.nullVotes], ["Abstenções", result.data.statistics.abstentions], ["Comparecimento", result.data.statistics.turnout]].map(([label, value]) => <div key={label} className="rounded-md bg-light-surface-variant p-4 dark:bg-dark-surface-variant"><p className="text-label-sm">{label}</p><strong className="mt-2 block font-headline text-headline-sm tabular-nums">{format.format(Number(value))}</strong></div>)}</div></GlassPanel>
      <GlassPanel className="overflow-hidden"><div className="p-5"><h2 className="font-headline text-headline-sm font-bold">Resultados dos candidatos</h2><div className="relative mt-4"><Search className="absolute left-3 top-3 h-4 w-4 text-light-on-surface-variant" /><input className={`${field} pl-9`} aria-label="Buscar candidato, nome ou número" placeholder="Buscar candidato, nome ou número" value={search} onChange={event => setSearch(event.target.value)} /></div></div><div className="max-h-[540px] overflow-auto"><table className="w-full min-w-[620px] text-left text-body-sm"><thead className="sticky top-0 bg-light-surface-variant dark:bg-dark-surface-variant"><tr><th className="p-3">Candidato</th><th className="p-3">Partido</th><th className="p-3 text-right">Votos</th><th className="p-3 text-right">%</th></tr></thead><tbody>{filtered.map(candidate => <tr key={candidate.sequence} className="border-t border-light-outline-variant dark:border-dark-outline-variant"><td className="p-3"><SpatialButton variant="ghost" type="button" aria-pressed={selected?.sequence === candidate.sequence} onClick={() => setSelectedSequence(candidate.sequence)} className="font-semibold text-light-primary hover:underline focus-visible:outline-2 dark:text-dark-primary">{candidate.ballotName} <span className="font-mono text-label-sm">{candidate.number}</span></SpatialButton></td><td className="p-3">{candidate.party}</td><td className="p-3 text-right tabular-nums">{format.format(candidate.votes)}</td><td className="p-3 text-right tabular-nums">{percent.format(candidate.percent)}%</td></tr>)}{filtered.length === 0 && <tr><td colSpan={4} className="p-6 text-center">Nenhum candidato corresponde aos filtros.</td></tr>}</tbody></table></div></GlassPanel>
      {uf === "df" && <GlassPanel className="p-5"><h2 className="font-headline text-headline-sm font-bold">Votos por Região Administrativa</h2><p className="mt-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Cruzamento entre seção e local de votação do TSE e a RA do endereço. Não representa residência individual do eleitor.</p>
        {city || turn === 2 ? <p className="mt-4 text-body-sm">O recorte por RA está disponível somente para o total do DF no 1º turno.</p> : ra.isPending ? <LoadingIndicator>Carregando regiões...</LoadingIndicator> : ra.isError ? <p role="alert" className="mt-4 text-body-sm text-light-error dark:text-dark-error">Não foi possível carregar a distribuição por RA.</p> : ra.data?.candidate ? <><p className="mt-3 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Fonte: {ra.data.source}. Arquivo gerado em {ra.data.generatedAt}. Os totais desta distribuição podem diferir da apuração acima.</p><div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{ra.data.candidate.regions.map(region => <div key={region.ra} className="flex items-center justify-between gap-3 rounded-md bg-light-surface-variant p-3 text-body-sm dark:bg-dark-surface-variant"><span className="font-semibold">{region.ra}</span><strong className="tabular-nums">{format.format(region.votes)}</strong></div>)}</div>{ra.data.candidate.unmappedVotes > 0 && <p className="mt-3 text-label-sm">{format.format(ra.data.candidate.unmappedVotes)} votos sem RA associada neste cruzamento.</p>}</> : <p className="mt-4 text-body-sm">Distribuição por RA não disponível para este candidato.</p>}
      </GlassPanel>}
    </>}
  </div>;
}

export function MapaTerritorialView() { return <TerritoryMapPanel />; }
