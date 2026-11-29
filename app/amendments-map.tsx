import { useEffect, useMemo, useState } from "react";
import type { Unified } from "./amendments-types";
import { GeometryMap, type GeoFeature } from "./mandate-geography";
import {
  buildAmendmentMap,
  municipalityKey,
  publishedAmendmentLocation,
  stateByIbgeCode,
  summarizeMunicipalityIndicators,
} from "./amendments-map-model";
import { reportMoney } from "./amendment-report-projection";
import { amendmentsQueryLimitsHref } from "./amendments-query-limits";
import { amendmentCoverageMatrix } from "./amendments-dashboard-model";
import { AmendmentNumberLink } from "./amendment-number-link";
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import './biblioteca-2.css';

type GeoJson = { features: GeoFeature[] };
type MunicipalityCatalog = Record<string, { uf: string; name: string }>;
type MunicipalityMap = {
  features: GeoFeature[];
  names: Map<string, string>;
};

const municipalityIndicators = [
  {
    key: "budget",
    label: "Dotação",
    purpose: "Mostra o limite orçamentário vigente das emendas vinculadas.",
    calculation: "Soma das classificações únicas da dotação confirmada.",
  },
  {
    key: "indications",
    label: "Indicações",
    purpose: "Mostra quanto foi indicado nominalmente aos beneficiários.",
    calculation:
      "Soma das indicações únicas por emenda e identidade do beneficiário.",
  },
  {
    key: "proposals",
    label: "Propostas",
    purpose: "Mostra o valor das propostas vigentes atribuído às emendas.",
    calculation:
      "Soma apenas parcelas vigentes e especificamente atribuídas à emenda.",
  },
  {
    key: "committed",
    label: "Empenhado",
    purpose: "Mostra quanto da execução já recebeu compromisso orçamentário.",
    calculation: "Total empenhado consolidado e confirmado para cada emenda.",
  },
  {
    key: "paid",
    label: "Pago",
    purpose:
      "Mostra os pagamentos confirmados, incluindo restos a pagar pagos.",
    calculation:
      "Pago no exercício mais restos a pagar pagos, ambos confirmados.",
  },
  {
    key: "withoutCommitment",
    label: "Sem empenho",
    purpose: "Mostra a parcela da dotação que ainda não foi empenhada.",
    calculation: "Máximo entre dotação menos empenhado e zero.",
  },
  {
    key: "excessIndication",
    label: "Indicado acima da dotação",
    purpose: "Sinaliza indicações que ultrapassam a dotação confirmada.",
    calculation: "Máximo entre indicações menos dotação e zero.",
  },
  {
    key: "indicatedNotCommitted",
    label: "Indicado ainda não empenhado",
    purpose:
      "Mostra indicações que ainda não encontraram cobertura no empenhado consolidado.",
    calculation: "Máximo entre indicações menos empenhado e zero.",
  },
] as const;
const municipalityMaps = new Map<string, Promise<MunicipalityMap>>();
let municipalityCatalog: Promise<MunicipalityCatalog> | null = null;

function normalized(value: string) {
  return municipalityKey(value);
}

function loadMunicipalityCatalog() {
  municipalityCatalog ||= fetch(
    "/data/mandate-history/municipalities.json",
  ).then((response) => {
    if (!response.ok) throw new Error("Cadastro municipal indisponível.");
    return response.json() as Promise<MunicipalityCatalog>;
  });
  return municipalityCatalog;
}

function loadMunicipalityMap(uf: string) {
  const cached = municipalityMaps.get(uf);
  if (cached) return cached;
  const stateCode = Object.entries(stateByIbgeCode).find(
    ([, state]) => state === uf,
  )?.[0];
  if (!stateCode)
    return Promise.reject(new Error("UF sem código cartográfico."));
  const request = Promise.all([
    loadMunicipalityCatalog(),
    fetch(
      `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${stateCode}?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio`,
    ).then((response) => {
      if (!response.ok) throw new Error("Malha municipal indisponível.");
      return response.json() as Promise<GeoJson>;
    }),
  ]).then(([catalog, data]) => {
    if (!Array.isArray(data.features) || !data.features.length)
      throw new Error("Malha municipal vazia.");
    return {
      features: data.features,
      names: new Map(
        Object.entries(catalog)
          .filter(([, place]) => place.uf.toUpperCase() === uf)
          .map(([code, place]) => [code, place.name]),
      ),
    };
  });
  municipalityMaps.set(uf, request);
  request.catch(() => municipalityMaps.delete(uf));
  return request;
}

export function AmendmentsMap({
  rows,
  loading,
  onSelectAmendment,
}: {
  rows: readonly Unified[];
  loading: boolean;
  onSelectAmendment: (amendment: string) => void;
}) {
  const [features, setFeatures] = useState<GeoFeature[] | null>(null);
  const [mapError, setMapError] = useState(false);
  const [selected, setSelected] = useState("");
  const [selectedMunicipality, setSelectedMunicipality] = useState("");
  const [municipalityDetailsOpen, setMunicipalityDetailsOpen] = useState(false);
  const [municipalityQuery, setMunicipalityQuery] = useState("");
  const [municipalityMap, setMunicipalityMap] =
    useState<MunicipalityMap | null>(null);
  const [municipalityMapLoading, setMunicipalityMapLoading] = useState(false);
  const [municipalityMapError, setMunicipalityMapError] = useState(false);
  const model = useMemo(() => buildAmendmentMap(rows), [rows]);
  const amendmentContexts = useMemo(() => new Map(amendmentCoverageMatrix(rows).map(item => [item.amendment, item])), [rows]);
  const byUf = useMemo(
    () => new Map(model.states.map((state) => [state.uf, state])),
    [model],
  );
  const selectedState = byUf.get(selected) || model.states[0] || null;
  const municipality =
    selectedState?.municipalities.find(
      (item) => item.name === selectedMunicipality,
    ) ||
    selectedState?.municipalities[0] ||
    null;
  const rowsByAmendment = useMemo(
    () => new Map(rows.map((row) => [row.amendment, row])),
    [rows],
  );
  const municipalityTotals = useMemo(
    () =>
      new Map(
        model.states.flatMap((state) =>
          state.municipalities.map((item) => [
            `${state.uf}:${item.name}`,
            summarizeMunicipalityIndicators(item.amendments, rows),
          ]),
        ),
      ),
    [model.states, rows],
  );
  const municipalityRows = (municipality?.amendments || [])
    .map((amendment) => rowsByAmendment.get(amendment))
    .filter((row): row is Unified => !!row);
  const selectedMunicipalityTotals = municipality
    ? municipalityTotals.get(`${selectedState?.uf}:${municipality.name}`)
    : null;
  const municipalityResults = useMemo(() => {
    const query = normalized(municipalityQuery);
    if (!query)
      return (selectedState?.municipalities || []).map((item) => ({
        ...item,
        uf: selectedState!.uf,
      }));
    return model.states
      .flatMap((state) =>
        state.municipalities.map((item) => ({ ...item, uf: state.uf })),
      )
      .filter((item) => normalized(`${item.name} ${item.uf}`).includes(query))
      .slice(0, 60);
  }, [model.states, municipalityQuery, selectedState]);
  useEffect(() => {
    let active = true;
    void fetch("/data/brazil-states.geojson")
      .then((response) => {
        if (!response.ok) throw new Error("Mapa indisponível.");
        return response.json() as Promise<GeoJson>;
      })
      .then((data) => {
        if (active && Array.isArray(data.features)) setFeatures(data.features);
      })
      .catch(() => {
        if (active) setMapError(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    if (!selected) {
      setMunicipalityMap(null);
      setMunicipalityMapLoading(false);
      setMunicipalityMapError(false);
      return;
    }
    setMunicipalityMap(null);
    setMunicipalityMapLoading(true);
    setMunicipalityMapError(false);
    void loadMunicipalityMap(selected)
      .then((data) => {
        if (active) setMunicipalityMap(data);
      })
      .catch(() => {
        if (active) setMunicipalityMapError(true);
      })
      .finally(() => {
        if (active) setMunicipalityMapLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selected]);
  const municipalityByName = useMemo(
    () =>
      new Map(
        (selectedState?.municipalities || []).map((item) => [
          normalized(item.name),
          item,
        ]),
      ),
    [selectedState],
  );
  const selectedStateCode = Object.entries(stateByIbgeCode).find(
    ([, uf]) => uf === selected,
  )?.[0];
  const highlightedStateCodes = useMemo(
    () =>
      model.states
        .map(
          (state) =>
            Object.entries(stateByIbgeCode).find(
              ([, uf]) => uf === state.uf,
            )?.[0],
        )
        .filter((code): code is string => Boolean(code)),
    [model.states],
  );
  const highlightedMunicipalityCodes = useMemo(
    () =>
      municipalityMap
        ? [...municipalityMap.names]
            .filter(([, name]) => municipalityByName.has(normalized(name)))
            .map(([code]) => code)
        : [],
    [municipalityByName, municipalityMap],
  );
  const selectedMunicipalityCode = municipalityMap
    ? [...municipalityMap.names].find(
        ([, name]) => normalized(name) === normalized(municipality?.name || ""),
      )?.[0]
    : undefined;
  const stateLabel = (code: string) => {
    const uf = stateByIbgeCode[code] || "";
    const count = byUf.get(uf)?.amendments.length || 0;
    return `${uf}: ${count} emenda${count === 1 ? "" : "s"} com localização publicada`;
  };
  const municipalityLabel = (code: string) => {
    const officialName = municipalityMap?.names.get(code) || "Município";
    const item = municipalityByName.get(normalized(officialName));
    if (!item)
      return `${officialName}, ${selected}: sem vínculo publicado neste recorte`;
    return `${item.name}, ${selected}: ${item.amendments.length} emenda${item.amendments.length === 1 ? "" : "s"} com vínculo territorial publicado; valor municipal não atribuído`;
  };
  const activate = (uf: string) => {
    const next = selected === uf ? "" : uf;
    setSelected(next);
    setSelectedMunicipality("");
    setMunicipalityDetailsOpen(Boolean(next));
  };
  const selectMunicipality = (uf: string, name: string) => {
    setSelected(uf);
    setSelectedMunicipality(name);
    setMunicipalityDetailsOpen(true);
  };
  return (
    <section
      className="b2 amendments-map-panel b2-map-panel"
      aria-labelledby="amendments-map-title"
    >
      <header className="panel-head">
        <div>
          <p className="eyebrow">Leitura territorial</p>
          <h2 id="amendments-map-title">Distribuição das emendas no mapa</h2>
          <p>
            Localidades explicitamente publicadas pelas fontes no recorte atual
          </p>
        </div>
        <span className="coverage">
          {loading ? (
            <span
              className="loading-skeleton line coverage-line"
              aria-hidden="true"
            />
          ) : model.mapped < model.total ? (
            <a className="query-limit-link" href={amendmentsQueryLimitsHref}>
              {model.mapped}/{model.total} com localização
            </a>
          ) : (
            `${model.mapped}/${model.total} com localização`
          )}
        </span>
      </header>
      {loading ? (
        <div
          className="map-loading"
          data-loading-skeleton="map"
          aria-hidden="true"
        >
          <span className="loading-skeleton map-shape-skeleton" />
          <div className="map-list-skeleton">
            {Array.from({ length: 5 }, (_, index) => (
              <span className="loading-skeleton line" key={index} />
            ))}
          </div>
        </div>
      ) : mapError ? (
        <p className="reference-note error-state" role="alert">
          A base cartográfica local não pôde ser carregada. Os dados da consulta
          permanecem disponíveis na listagem.
        </p>
      ) : (
        <>
          <details className="map-disclosure" open>
            <summary>
              <span>Mapa territorial</span>
              <small>Estados e municípios com emendas</small>
            </summary>
            <div className="map-layout">
              <div className="brazil-map-wrap">
                {selected && municipalityMapLoading ? (
                  <span
                    className="loading-skeleton map-shape-skeleton"
                    aria-hidden="true"
                  />
                ) : selected && municipalityMap ? (
                  <GeometryMap
                    features={municipalityMap.features}
                    projectionFeatures={features || undefined}
                    selected={selectedMunicipalityCode}
                    highlighted={highlightedMunicipalityCodes}
                    onSelect={(code) => {
                      const name = municipalityMap.names.get(code);
                      const item = name
                        ? municipalityByName.get(normalized(name))
                        : null;
                      if (item) setSelectedMunicipality(item.name);
                      if (item) setMunicipalityDetailsOpen(true);
                    }}
                    label={municipalityLabel}
                    mapLabel={(code) => municipalityMap.names.get(code) || ""}
                  />
                ) : features?.length ? (
                  <GeometryMap
                    features={features}
                    selected={selectedStateCode}
                    highlighted={highlightedStateCodes}
                    onSelect={(code) => {
                      const uf = stateByIbgeCode[code];
                      if (uf) activate(uf);
                    }}
                    label={stateLabel}
                    mapLabel={(code) => stateByIbgeCode[code] || ""}
                    stateLabels
                  />
                ) : (
                  <span
                    className="loading-skeleton map-shape-skeleton"
                    aria-hidden="true"
                  />
                )}
                {selected && (
                  <div className="map-scope">
                    <span>Malha municipal · IBGE</span>
                    <strong>
                      {municipality
                        ? `${municipality.name} · ${selected}`
                        : selected}
                    </strong>
                    <Button variant="ghost"
                      type="button"
                      onClick={() => {
                        setSelected("");
                        setSelectedMunicipality("");
                        setMunicipalityDetailsOpen(false);
                      }}
                    >
                      Ver Brasil
                    </Button>
                  </div>
                )}
                {selected && municipalityMapError && (
                  <p className="map-inline-error" role="status">
                    Malha municipal indisponível; o estado permanece destacado
                    no mapa nacional.
                  </p>
                )}
              </div>
              <aside
                className="map-ranking"
                aria-label="Localidades publicadas"
              >
                <div className="map-ranking-head">
                  <div>
                    <span>{selectedState?.uf || "Território"}</span>
                    <strong>
                      {selectedState
                        ? `${selectedState.amendments.length} emenda${selectedState.amendments.length === 1 ? "" : "s"}`
                        : "Sem localização publicada"}
                    </strong>
                  </div>
                  {selected && (
                    <Button variant="ghost"
                      type="button"
                      className="ghost-button"
                      onClick={() => {
                        setSelected("");
                        setSelectedMunicipality("");
                        setMunicipalityDetailsOpen(false);
                      }}
                    >
                      Ver principal
                    </Button>
                  )}
                </div>
                <label className="map-search">
                  <span>Buscar município</span>
                  <Input
                    type="search"
                    value={municipalityQuery}
                    onChange={(event) =>
                      setMunicipalityQuery(event.target.value)
                    }
                    placeholder="Nome do município ou UF"
                    aria-label="Buscar município no mapa"
                  />
                </label>
                {selectedState ? (
                  <ol>
                    {municipalityResults.map((item) => {
                      return (
                        <li key={`${item.uf}-${item.name}`}>
                          <Button variant="ghost"
                            type="button"
                            className={
                              selectedState?.uf === item.uf &&
                              municipality?.name === item.name
                                ? "selected"
                                : ""
                            }
                            aria-pressed={
                              selectedState?.uf === item.uf &&
                              municipality?.name === item.name
                            }
                            onClick={() =>
                              selectMunicipality(item.uf, item.name)
                            }
                          >
                            <span>
                              {item.name}
                              {municipalityQuery && <small>{item.uf}</small>}
                            </span>
                            <span className="map-municipality-total">
                              <strong>{item.amendments.length} emenda{item.amendments.length === 1 ? "" : "s"}</strong>
                              <small>
                                Valor municipal não atribuído
                              </small>
                            </span>
                          </Button>
                        </li>
                      );
                    })}
                    {municipalityQuery && municipalityResults.length === 0 && (
                      <li className="map-search-empty">
                        Nenhum município encontrado neste recorte.
                      </li>
                    )}
                  </ol>
                ) : (
                  <p>
                    Nenhuma emenda deste recorte contém município e UF
                    publicados de forma explícita.
                  </p>
                )}
                <p className="map-coverage-note">
                  <a
                    className="query-limit-link"
                    href={amendmentsQueryLimitsHref}
                  >
                    {model.unmapped} emenda{model.unmapped === 1 ? "" : "s"} sem
                    vínculo geográfico explícito. A ausência no mapa não
                    significa ausência de destinação.
                  </a>
                </p>
              </aside>
            </div>
          </details>
          {selected && municipality && (
            <details
              className="municipality-budget"
              aria-labelledby="municipality-budget-title"
              open={municipalityDetailsOpen}
              onToggle={(event) =>
                setMunicipalityDetailsOpen(event.currentTarget.open)
              }
            >
              <summary>
                <span>Detalhamento municipal</span>
                <strong>
                  {municipality.name} · {selectedState?.uf}
                </strong>
                <small>
                  {municipalityRows.length} emenda
                  {municipalityRows.length === 1 ? "" : "s"}
                </small>
              </summary>
              <div className="municipality-budget-content">
                <header>
                  <div>
                    <p className="eyebrow">
                      Detalhamento municipal · {selectedState?.uf}
                    </p>
                    <h3 id="municipality-budget-title">{municipality.name}</h3>
                    <p>
                      Indicadores orçamentários das emendas com vínculo
                      publicado para este município
                    </p>
                  </div>
                  <span className="coverage">
                    {municipalityRows.length} emenda
                    {municipalityRows.length === 1 ? "" : "s"}
                  </span>
                </header>
                <p className="municipality-budget-note">
                  Valores das emendas completas vinculadas; não representam uma parcela atribuída ao município.
                </p>
                <div
                  className="municipality-indicator-totals"
                  aria-label="Totais confirmados das emendas vinculadas ao município"
                >
                  {municipalityIndicators.map(
                    ({ key, label, purpose, calculation }) => {
                      const total = selectedMunicipalityTotals?.[key];
                      return (
                        <details key={key} className="municipality-indicator">
                          <summary>
                            <span>{label}</span>
                            <strong
                              title={`${label}: ${reportMoney(total?.amount ?? null)}`}
                            >
                              {reportMoney(total?.amount ?? null)}
                            </strong>
                            <small>
                              {total && total.confirmed < total.total ? (
                                <a
                                  className="query-limit-link"
                                  href={amendmentsQueryLimitsHref}
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  {total.confirmed}/{total.total} confirmadas
                                </a>
                              ) : total ? (
                                `${total.confirmed}/${total.total} confirmadas`
                              ) : (
                                "Cobertura indisponível"
                              )}
                            </small>
                            <i>Entenda o indicador</i>
                          </summary>
                          <div className="municipality-indicator-help">
                            <p>
                              <b>Para que serve:</b> {purpose}
                            </p>
                            <p>
                              <b>Cálculo:</b> {calculation} Depois, são somados
                              apenas os resultados confirmados das emendas
                              vinculadas.
                            </p>
                          </div>
                        </details>
                      );
                    },
                  )}
                </div>
                <div className="municipality-amendments">
                  {municipalityRows.map((row) => {
                    const linkedRecords = row.rows.filter((record) => {
                      const location = publishedAmendmentLocation(record);
                      return (
                        location?.uf === selectedState?.uf &&
                        normalized(location.municipality) === normalized(municipality.name)
                      );
                    });
                    const beneficiaries = [
                      ...new Set(
                        linkedRecords
                          .map((record) => record.beneficiary.trim())
                          .filter(Boolean),
                      ),
                    ];
                    return (
                      <article key={row.amendment}>
                        <div className="municipality-amendment-head">
                          <div>
                            <span>Emenda</span>
                            <AmendmentNumberLink context={amendmentContexts.get(row.amendment)!} onClick={() => onSelectAmendment(row.amendment)} />
                          </div>
                          <small>
                            {beneficiaries.length
                              ? beneficiaries.join(" · ")
                              : "Beneficiário não identificado no vínculo geográfico"}
                          </small>
                        </div>
                        <div className="municipality-metrics">
                          {municipalityIndicators.map(
                            ({ key, label, purpose, calculation }) => {
                              const metric = row.financial?.metrics[key];
                              const amount =
                                metric?.coverage === "conflict"
                                  ? null
                                  : metric?.amount;
                              const coverage = metric
                                ? {
                                    confirmed: "Confirmado",
                                    partial: "Cobertura parcial",
                                    unavailable: "Não informado",
                                    conflict: "Em conferência",
                                  }[metric.coverage]
                                : "Não informado";
                              return (
                                <details
                                  key={key}
                                  className="municipality-metric"
                                >
                                  <summary>
                                    <span>{label}</span>
                                    <strong>{reportMoney(amount)}</strong>
                                    <small>
                                      {metric?.coverage === "partial" ? (
                                        <a
                                          className="query-limit-link"
                                          href={amendmentsQueryLimitsHref}
                                          onClick={(event) =>
                                            event.stopPropagation()
                                          }
                                        >
                                          {coverage}
                                        </a>
                                      ) : (
                                        coverage
                                      )}
                                    </small>
                                  </summary>
                                  <div>
                                    <p>
                                      <b>Para que serve:</b> {purpose}
                                    </p>
                                    <p>
                                      <b>Cálculo:</b>{" "}
                                      {metric?.formula || calculation}
                                    </p>
                                  </div>
                                </details>
                              );
                            },
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}
