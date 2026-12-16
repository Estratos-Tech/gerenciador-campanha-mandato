"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { BackendCallableError, callCallable } from "@/lib/backend/callables";
import { BRAZIL_STATES, HISTORICAL_YEARS, loadTerritoryHistory, type TerritoryRepresentative, type TerritoryResult } from "@/lib/territory-data";
import dfRegions from "@/lib/df-administrative-regions.json";
import { GeometryMap, UF_IDS, type GeoFeature } from "./TerritoryGeography";
import { TerritoryPortrait } from "./TerritoryPortrait";
import "./territory-map.css";

const voteNumber = new Intl.NumberFormat("pt-BR");
const officeOrder = ["Presidente", "Vice-presidente", "Governador", "Vice-governador", "Prefeito", "Vice-prefeito", "Senador", "Deputado federal", "Deputado estadual", "Deputado distrital", "Vereador"];
const fieldClass = "w-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface px-3 py-2.5 text-body-sm focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary";
const chipClass = "rounded-md border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 text-body-sm hover:bg-light-primary-container dark:hover:bg-dark-primary-container focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary aria-pressed:bg-light-primary aria-pressed:text-white dark:aria-pressed:bg-dark-primary dark:aria-pressed:text-dark-on-primary";
type Municipality = { id: number; nome: string };
const states = Object.fromEntries(BRAZIL_STATES);
const statesById = new Map(BRAZIL_STATES.map(([uf, name]) => [UF_IDS[uf], { uf, name }]));
const stateAbbreviation = (id: string) => statesById.get(id)?.uf.toUpperCase() || "";
const dfFeatures = dfRegions.features as GeoFeature[];

async function fetchJson(url: string, signal: AbortSignal): Promise<any> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error("Mapa ou catálogo territorial indisponível.");
  return response.json();
}

function officialLink(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch { return null; }
}

function proposalHref(person: TerritoryRepresentative, uf: string, city: string, period: string): string | null {
  const codes: Record<string, string> = { presidente: "1", governador: "3", senador: "5", "deputado federal": "6", "deputado estadual": "7", "deputado distrital": "8", prefeito: "11", vereador: "13" };
  const office = codes[person.office.toLocaleLowerCase("pt-BR")];
  if (!office || period !== (office === "11" || office === "13" ? "2024" : "2026")) return null;
  return "/propostas?" + new URLSearchParams({ cargo: office, uf: person.uf || uf || "df", municipio: city, nome: person.name });
}

export function TerritoryMapPanel() {
  const { hasDestination, user, accessContext, navigationContext, markSessionRevoked } = useMandato();
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [ra, setRa] = useState("");
  const [period, setPeriod] = useState("current");
  const [office, setOffice] = useState("");
  const [search, setSearch] = useState("");
  const [mesh, setMesh] = useState<{ uf: string; features: GeoFeature[] } | null>(null);
  const features = mesh?.uf === uf ? mesh.features : [];
  const [baseFeatures, setBaseFeatures] = useState<GeoFeature[]>([]);
  const [cities, setCities] = useState<Municipality[]>([]);
  const [mapError, setMapError] = useState("");
  const [mapLoading, setMapLoading] = useState(true);

  const setState = useCallback((next: string) => {
    setUf(next);
    setCity("");
    setRa("");
    setOffice("");
    setSearch("");
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setMapError("");
    setMapLoading(true);
    setCities([]);
    if (uf === "df") {
      setMesh({ uf, features: dfFeatures });
      setMapLoading(false);
      return () => controller.abort();
    }
    const mapUrl = uf
      ? `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${UF_IDS[uf]}?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio`
      : "/data/brazil-states.geojson";
    void fetchJson(mapUrl, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data.features)) throw Error("Malha territorial inválida.");
        setMesh({ uf, features: data.features });
        if (!uf) setBaseFeatures(data.features);
      })
      .catch(error => { if (!controller.signal.aborted) { setMesh({ uf, features: [] }); setMapError(error.message); } })
      .finally(() => { if (!controller.signal.aborted) setMapLoading(false); });
    if (uf) void fetchJson(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${UF_IDS[uf]}/municipios`, controller.signal)
      .then(data => { if (!controller.signal.aborted) setCities(Array.isArray(data) ? data : []); })
      .catch(() => { if (!controller.signal.aborted) setMapError("Lista de municípios indisponível; use o mapa se estiver carregado."); });
    return () => controller.abort();
  }, [uf]);

  const resultQuery = useQuery({
    queryKey: ["territory", user?.uid, accessContext?.workspace?.tenantId, navigationContext?.policyRevision, uf, city, period],
    enabled: Boolean(user && accessContext?.workspace && hasDestination("political.territory")),
    queryFn: async (): Promise<TerritoryResult> => {
    const selectedYear = Number(period);
    return period === "current" || selectedYear === 2026
      ? city && selectedYear === 2026
        ? Promise.resolve({ rows: [], warnings: ["Eleição geral: volte ao estado para consultar os eleitos ou selecione uma eleição municipal."], note: "Eleição de 2026 · TSE" })
        : callCallable<Record<string, unknown>, TerritoryResult>("mandatePublicData", {
            action: "politicians", uf: uf || "br", ...(city ? { municipality: city } : {}),
            period: period === "current" ? "current" : period,
          })
      : loadTerritoryHistory(selectedYear, uf || "br", city || undefined);
    },
  });
  const denied = resultQuery.error instanceof BackendCallableError &&
    (["permission-denied", "unauthenticated"].includes(resultQuery.error.code) || ["ACTION_FORBIDDEN", "AUTH_REQUIRED", "TENANT_UNAVAILABLE"].includes(resultQuery.error.reason || ""));
  useEffect(() => { if (denied) markSessionRevoked("ACTION_FORBIDDEN"); }, [denied, markSessionRevoked]);
  const result = denied ? null : resultQuery.data ?? null;
  const resultError = resultQuery.error instanceof Error ? resultQuery.error.message : "Consulta indisponível.";
  const resultLoading = resultQuery.isPending;

  const places = useMemo(() => uf === "df"
    ? dfFeatures.map(feature => ({ id: feature.properties.ra_codigo, name: feature.properties.ra_nome }))
    : cities.map(item => ({ id: String(item.id), name: item.nome })), [uf, cities]);
  const placesById = useMemo(() => new Map(places.map(({ id, name }) => [id, name])), [places]);
  const placeName = useCallback((id: string) =>
    placesById.get(id) || statesById.get(id)?.name || "", [placesById]);
  const stateName = states[uf] || "Brasil";
  const selectedPlace = placeName(city || ra) || (city ? `Município ${city}` : "");
  const selectMap = useCallback((id: string) => {
    if (!uf) setState(statesById.get(id)?.uf || "");
    else if (uf === "df") setRa(id);
    else if (/^\d{7}$/.test(id) && id.startsWith(UF_IDS[uf])) {
      setCity(id);
      setOffice("");
    }
  }, [uf, setState]);
  const selectedRows = useMemo(() => (result?.rows || [])
    .filter(row => !office || row.office === office)
    .sort((a, b) => officeOrder.indexOf(a.office) - officeOrder.indexOf(b.office) || a.name.localeCompare(b.name, "pt-BR")), [result, office]);
  const offices = useMemo(() => [...new Set((result?.rows || []).map(row => row.office))], [result]);
  const municipalities = places.filter(item => item.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  const showProposals = hasDestination("legislative.electoralPlans");

  return <div className="territory-map flex flex-col gap-gutter-lg">
    <PageHeader eyebrow="Atuação política · Território" title="Mapa territorial"
      description="Explore o Brasil, escolha um estado e consulte representantes e eleições até o município ou região administrativa." />
    <nav aria-label="Navegação territorial" className="flex flex-col gap-2 text-body-sm sm:flex-row sm:items-end">
      <div className="flex min-w-0 items-center gap-2 overflow-x-auto whitespace-nowrap sm:flex-1">
        <button type="button" className={chipClass} onClick={() => setState("")}>Brasil</button>
        {uf && <><span aria-hidden="true">›</span><button type="button" className={chipClass} onClick={() => { setCity(""); setRa(""); setOffice(""); }}>{stateName}</button></>}
        {selectedPlace && <><span aria-hidden="true">›</span><strong>{selectedPlace}</strong></>}
      </div>
      <label className="min-w-48 flex shrink-0 flex-col gap-1 text-label-sm sm:ml-auto">Estado
        <select className={fieldClass} value={uf} onChange={event => setState(event.target.value)}>
          <option value="">Brasil inteiro</option>{BRAZIL_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
    </nav>
    <div className="grid gap-gutter-lg xl:grid-cols-[1.15fr_1fr]">
      <GlassPanel className="p-gutter-md sm:p-gutter-lg min-w-0">
        <h2 className="font-headline text-headline-md mb-4">Explorar regiões</h2>
        <div className="relative min-h-64">
          {features.length ? <GeometryMap features={features} projectionFeatures={baseFeatures}
            selected={city || ra} onSelect={selectMap} label={placeName} stateLabels={!uf}
            mapLabel={!uf ? stateAbbreviation : placeName} />
            : mapLoading || mesh?.uf !== uf ? <div role="status" aria-label="Carregando mapa" className="min-h-64 rounded-md bg-gradient-to-r from-light-surface-variant via-light-surface to-light-surface-variant dark:from-dark-surface-variant dark:via-dark-surface dark:to-dark-surface-variant"><span className="sr-only">Carregando mapa</span></div>
            : <p role="status" className="min-h-64 grid place-items-center text-body-sm">Use a lista de territórios abaixo.</p>}
          {selectedPlace && <span className="territory-map-selection">{selectedPlace}</span>}
        </div>
        {mapError && <p role="alert" className="mt-3 text-body-sm text-light-error dark:text-dark-error">{mapError}</p>}
        <p className="mt-3 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Malhas municipais: IBGE. Brasil e RAs do DF: acervo geográfico versionado.
        </p>
        {uf && <div className="mt-5">
          <label className="relative block"><span className="sr-only">Buscar território</span><Search className="absolute left-3 top-3 w-4 h-4" />
            <input className={fieldClass + " pl-9"} value={search} onChange={event => setSearch(event.target.value)}
              placeholder={uf === "df" ? "Buscar região administrativa" : "Buscar município"} /></label>
          <div className="mt-3 flex flex-wrap gap-2 max-h-52 overflow-auto" aria-label="Lista de territórios">
            {municipalities.map(item => <button key={item.id} type="button" className={chipClass} aria-pressed={(city || ra) === item.id}
              onClick={() => selectMap(item.id)}>{item.name}</button>)}
          </div>
          {!municipalities.length && !mapLoading && <p className="mt-3 text-body-sm">Nenhum território encontrado nesta lista.</p>}
        </div>}
      </GlassPanel>
      <GlassPanel className="p-gutter-md sm:p-gutter-lg min-w-0">
        <h2 className="font-headline text-headline-md">{selectedPlace || stateName}</h2>
        {uf === "df" && <p className="mt-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">O DF não possui prefeitos ou vereadores. A seleção de RA mantém os representantes do Distrito Federal.</p>}
        <label className="mt-5 flex flex-col gap-1 text-label-sm max-w-xs">Período
          <select className={fieldClass} value={period} onChange={event => { setPeriod(event.target.value); setOffice(""); }}>
            <option value="current">Panorama atual</option>
            <option value="2026">2026 · Eleição geral</option>
            {HISTORICAL_YEARS.map(year => <option key={year} value={year}>{year} · {year % 4 === 0 ? "Municipal" : "Geral"}</option>)}
          </select>
        </label>
        {result?.note && <p className="mt-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{result.note}</p>}
        {result?.checkedAt && <p className="mt-1 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Consulta: {new Date(result.checkedAt).toLocaleString("pt-BR")}</p>}
        {result && resultQuery.isFetching && <p role="status" className="mt-3 text-label-sm">Atualizando dados…</p>}
        {result && resultQuery.isError && !denied && <p role="status" className="mt-3 text-label-sm">Não foi possível atualizar; exibindo dados anteriores.</p>}
        {resultLoading ? <div role="status" aria-label="Carregando representantes" className="mt-5 grid gap-3 sm:grid-cols-2">
          <span className="sr-only">Carregando representantes</span>
          {[0, 1, 2, 3].map(item => <div key={item} aria-hidden="true" className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 p-4 min-w-0">
            <div className="mb-3 h-28 w-24 rounded-md bg-gradient-to-r from-light-surface via-light-surface-variant to-light-surface dark:from-dark-surface dark:via-dark-surface-variant dark:to-dark-surface" />
            <div className="h-3 w-24 rounded bg-light-outline-variant/60 dark:bg-dark-outline-variant/60" />
            <div className="mt-3 h-4 w-4/5 rounded bg-light-outline-variant/60 dark:bg-dark-outline-variant/60" />
            <div className="mt-2 h-3 w-3/5 rounded bg-light-outline-variant/60 dark:bg-dark-outline-variant/60" />
            <div className="mt-4 h-3 w-20 rounded bg-light-outline-variant/60 dark:bg-dark-outline-variant/60" />
          </div>)}
        </div>
          : resultQuery.isError && !result ? <p role="alert" className="mt-6 text-body-sm text-light-error dark:text-dark-error">{resultError}</p>
          : <>
            {!!offices.length && <div className="mt-5 flex flex-wrap gap-2" aria-label="Filtrar por cargo">
              {offices.map(name => <button key={name} type="button" className={chipClass} aria-pressed={office === name}
                onClick={() => setOffice(current => current === name ? "" : name)}>{name} · {(result?.rows || []).filter(row => row.office === name).length}</button>)}
            </div>}
            <div className="mt-5 grid gap-3 sm:grid-cols-2 max-h-[680px] overflow-auto">
              {selectedRows.map((person, index) => {
                const source = officialLink(person.url);
                const voteSource = officialLink(person.voteSource || person.url);
                const proposal = showProposals ? proposalHref(person, uf, city, period) : null;
                return <article key={`${period}-${uf}-${city}-${person.id}-${index}`}
                  className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 p-4 min-w-0">
                  <TerritoryPortrait person={person} uf={person.uf || uf || "br"} />
                  <p className="text-label-sm uppercase text-light-primary dark:text-dark-primary">{person.office}</p>
                  <h3 className="font-headline text-title-md mt-1 break-words">{person.name}</h3>
                  <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{person.party} · {person.status || "Resultado eleitoral"}</p>
                  {Number.isFinite(Number(person.votes)) && voteSource && <a href={voteSource} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-label-sm text-light-primary dark:text-dark-primary underline tabular-nums">
                    {voteNumber.format(Number(person.votes))} {person.voteType === "ticket" ? "votos da chapa" : "votos"} · {person.voteYear || person.year}
                  </a>}
                  <div className="mt-3 flex flex-wrap gap-3 text-label-sm">
                    {source && <a href={source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary underline">Fonte oficial <ArrowUpRight className="w-3 h-3" /></a>}
                    {proposal && <Link href={proposal} className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary underline">Comparar Propostas <ArrowUpRight className="w-3 h-3" /></Link>}
                  </div>
                </article>;
              })}
            </div>
            {!selectedRows.length && !(result?.warnings || []).length && <p role="status" className="mt-5 text-body-sm">Nenhum representante retornado pela fonte neste recorte.</p>}
          </>}
        {(result?.warnings || []).map((warning, index) => <p key={index} role="status" className="mt-3 rounded-md bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container p-3 text-body-sm">{warning}</p>)}
      </GlassPanel>
    </div>
  </div>;
}
