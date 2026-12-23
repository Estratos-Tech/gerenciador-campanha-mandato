"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { useInitialRead } from "@/components/useInitialRead";
import { fetchTerritoryJson, loadTerritoryMesh, nationalMeshOptions, politicalAccessDenied, territoryResultOptions } from "@/lib/political-query-options";
import { BRAZIL_STATES, HISTORICAL_YEARS, prepareMunicipalityIndex, type TerritoryRepresentative } from "@/lib/territory-data";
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
  const authorized = Boolean(user && accessContext?.workspace && hasDestination("political.territory"));
  const national = useQuery({ ...nationalMeshOptions(), enabled: authorized });
  const stateEnabled = authorized && !!uf && uf !== "df";
  const stateMesh = useQuery({
    queryKey: ["territory-mesh", uf],
    enabled: stateEnabled,
    staleTime: 15 * 60_000,
    queryFn: ({ signal }) => loadTerritoryMesh(
      `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${UF_IDS[uf]}?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio`,
      signal,
    ),
  });
  const municipalitiesQuery = useQuery({
    queryKey: ["territory-cities", uf],
    enabled: stateEnabled,
    staleTime: 15 * 60_000,
    queryFn: async ({ signal }): Promise<Municipality[]> => {
      const data = await fetchTerritoryJson(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${UF_IDS[uf]}/municipios`, signal);
      if (!Array.isArray(data)) throw Error("Lista de municípios inválida.");
      return data;
    },
  });
  const mesh = uf ? stateMesh : national;
  const features = uf === "df" ? dfFeatures : mesh.data ?? [];
  const baseFeatures = national.data ?? [];
  const cities = municipalitiesQuery.data ?? [];
  const mapLoading = uf !== "df" && mesh.isPending;
  const mapError = uf !== "df" && mesh.error ? mesh.error.message : municipalitiesQuery.isError
    ? "Lista de municípios indisponível. Use o mapa se estiver carregado." : "";

  const setState = useCallback((next: string) => {
    setUf(next);
    setCity("");
    setRa("");
    setOffice("");
    setSearch("");
  }, []);

  const resultQuery = useInitialRead({
    ...territoryResultOptions(user?.uid, accessContext?.workspace?.tenantId, navigationContext?.policyRevision, uf, city, period),
    enabled: authorized,
  });
  const denied = politicalAccessDenied(resultQuery.error);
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
        <SpatialButton variant="outline" type="button" className={chipClass} onClick={() => setState("")}>Brasil</SpatialButton>
        {uf && <><span aria-hidden="true">›</span><SpatialButton variant="outline" type="button" className={chipClass} onClick={() => { setCity(""); setRa(""); setOffice(""); }}>{stateName}</SpatialButton></>}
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
            : mapLoading ? <LoadingIndicator className="min-h-64">Carregando mapa…</LoadingIndicator>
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
            {municipalities.map(item => <SpatialButton variant="outline" key={item.id} type="button" className={chipClass} aria-pressed={(city || ra) === item.id}
              onClick={() => selectMap(item.id)}>{item.name}</SpatialButton>)}
          </div>
          {!municipalities.length && !mapLoading && <p className="mt-3 text-body-sm">Nenhum território encontrado nesta lista.</p>}
        </div>}
      </GlassPanel>
      <GlassPanel className="p-gutter-md sm:p-gutter-lg min-w-0">
        <h2 className="font-headline text-headline-md">{selectedPlace || stateName}</h2>
        {uf === "df" && <p className="mt-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">O DF não possui prefeitos ou vereadores. A seleção de RA mantém os representantes do Distrito Federal.</p>}
        <label className="mt-5 flex flex-col gap-1 text-label-sm max-w-xs">Período
          <select className={fieldClass} value={period} onChange={event => { setPeriod(event.target.value); setOffice(""); }} onFocus={authorized && city ? prepareMunicipalityIndex : undefined}>
            <option value="current">Panorama atual</option>
            <option value="2026">2026 · Eleição geral</option>
            {HISTORICAL_YEARS.map(year => <option key={year} value={year}>{year} · {year % 4 === 0 ? "Municipal" : "Geral"}</option>)}
          </select>
        </label>
        {result?.note && <p className="mt-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{result.note}</p>}
        {result?.checkedAt && <p className="mt-1 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Consulta: {new Date(result.checkedAt).toLocaleString("pt-BR")}</p>}
        {result && resultQuery.isFetching && <LoadingIndicator>Atualizando dados…</LoadingIndicator>}
        {result && resultQuery.isError && !denied && <p role="status" className="mt-3 text-label-sm">Não foi possível atualizar; exibindo dados anteriores.</p>}
        {resultLoading ? <LoadingIndicator>Carregando representantes…</LoadingIndicator>
          : resultQuery.isError && !result ? <p role="alert" className="mt-6 text-body-sm text-light-error dark:text-dark-error">{resultError}</p>
          : <>
            {!!offices.length && <div className="mt-5 flex flex-wrap gap-2" aria-label="Filtrar por cargo">
              {offices.map(name => <SpatialButton variant="outline" key={name} type="button" className={chipClass} aria-pressed={office === name}
                onClick={() => setOffice(current => current === name ? "" : name)}>{name} · {(result?.rows || []).filter(row => row.office === name).length}</SpatialButton>)}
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
