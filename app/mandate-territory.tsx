'use client';
import { useEffect, useState } from 'react';
import type { MandatePublicQuery } from '@/lib/mandate-public-client';
const queryMandatePublic: MandatePublicQuery = async data =>
  (await import('@/lib/mandate-public-client')).queryMandatePublic(data);
import { latestGeneralElectionYear, loadTerritoryPoliticians } from '@/lib/mandate-territory-data';
import { BRAZIL_STATES } from '@/lib/tse-results';
import { ELECTION_YEARS, loadMandateHistory } from '@/lib/mandate-history';
import { MandatePortrait } from './mandate-portrait';
import df from '@/lib/df-administrative-regions.json';
import {
  GeometryMap,
  StatePicker,
  UF_IDS,
  type GeoFeature,
} from './mandate-geography';
const voteNumber = new Intl.NumberFormat('pt-BR');
export function MandateTerritory({
  publicQuery = queryMandatePublic,
}: { publicQuery?: MandatePublicQuery } = {}) {
  const latestYear = latestGeneralElectionYear();
  const electionYears = [...new Set([latestYear, ...ELECTION_YEARS])].sort((a, b) => b - a);
  const [baseFeatures, setBaseFeatures] = useState<GeoFeature[]>([]);
  const [period, setPeriod] = useState('current');
  const [office, setOffice] = useState('');
  const [uf, setUf] = useState(''),
    [city, setCity] = useState(''),
    [ra, setRa] = useState(''),
    [features, setFeatures] = useState<GeoFeature[]>([]),
    [cities, setCities] = useState<{ id: number; nome: string }[]>([]),
    [rows, setRows] = useState<any[]>([]),
    [note, setNote] = useState(''),
    [warnings, setWarnings] = useState<string[]>([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [search, setSearch] = useState(''),
    [mapError, setMapError] = useState('');
  useEffect(() => {
    let current = true;

    setCities([]);
    setMapError('');
    const controller = new AbortController();
    const url = !uf
      ? '/data/brazil-states.geojson'
      : `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${UF_IDS[uf]}?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio`;
    if (uf === 'df') setFeatures(df.features as GeoFeature[]);
    else
      fetch(url, { signal: controller.signal })
        .then((r) => {
          if (!r.ok) throw Error('Mapa indisponível no IBGE.');
          return r.json();
        })
        .then((d: any) => {
          if (current) {
            setFeatures(d.features);
            if (!uf) setBaseFeatures(d.features);
          }
        })
        .catch((e) => {
          if (current) setMapError(e.message);
        });
    if (uf && uf !== 'df')
      fetch(
        `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${UF_IDS[uf]}/municipios`,
        { signal: controller.signal },
      )
        .then((r) => {
          if (!r.ok) throw Error('Lista de municípios indisponível.');
          return r.json();
        })
        .then((d: any) => {
          if (current) setCities(d);
        })
        .catch((e) => {
          if (current) setMapError(e.message);
        });
    return () => {
      current = false;
      controller.abort();
    };
  }, [uf]);
  useEffect(() => {
    let current = true;
    setRows([]);
    setWarnings([]);
    setError('');
    setNote('');
    setLoading(true);
    const selectedYear = period === 'current' ? latestYear : Number(period);
    const query =
      period !== 'current' && city && selectedYear % 4 !== 0
        ? Promise.resolve({ data: { rows: [], warnings: ['Eleição geral: volte ao estado para consultar os eleitos ou selecione uma eleição municipal.'], note: `Eleição de ${selectedYear} · TSE` } })
        : selectedYear < 2026 || (period !== 'current' && selectedYear % 4 === 0)
          ? loadMandateHistory(selectedYear, uf || 'br', city || undefined)
          : loadTerritoryPoliticians(publicQuery, {
              action: 'politicians', uf: uf || 'br',
              municipality: city || undefined, period: String(selectedYear),
            });
    query
      .then((r: any) => {
        if (current) {
          setRows(r.data.rows);
          setWarnings(r.data.warnings);
          setNote(r.data.note);
        }
      })
      .catch((e) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [uf, city, period, publicQuery, latestYear]);
  function state(v: string) {
    setUf(v);
    setCity('');
    setRa('');
    setSearch('');
    setOffice('');
  }
  const stateName = BRAZIL_STATES.find((s) => s[0] === uf)?.[1] || 'Brasil';
  const places =
    uf === 'df'
      ? df.features.map((f) => ({
          id: f.properties.ra_codigo,
          name: f.properties.ra_nome,
        }))
      : cities.map((c) => ({ id: String(c.id), name: c.nome }));
  const label = (id: string) =>
    (uf === 'df' ? places.find((p) => p.id === id)?.name : undefined) ||
    BRAZIL_STATES.find((s) => UF_IDS[s[0]] === id)?.[1] ||
    places.find((p) => p.id === id)?.name ||
    '';
  function select(id: string) {
    if (!uf) state(Object.keys(UF_IDS).find((k) => UF_IDS[k] === id) || '');
    else if (uf === 'df') setRa(id);
    else {
      setCity(id);
      setOffice('');
    }
  }
  return (
    <section className="space-y-6">
      <div>
        <p className="eyebrow">Uma visão do território</p>
        <h1 className="mt-2">Mapa territorial</h1>
        <p className="mt-3 text-muted-foreground">
          Explore o Brasil. Selecione um estado e aproxime a consulta até o
          município.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => state('')}
          className="mandate-action rounded-xl border bg-card px-4 py-2 font-bold"
        >
          Brasil
        </button>
        {uf && (
          <>
            <span>›</span>
            <button
              onClick={() => {
                setCity('');
                setRa('');
                setOffice('');
              }}
              className="mandate-action rounded-xl border bg-card px-4 py-2 font-bold"
            >
              {stateName}
            </button>
          </>
        )}
        {(city || ra) && (
          <>
            <span>›</span>
            <strong>{label(city || ra)}</strong>
          </>
        )}
        <select
          aria-label="Estado"
          className="mandate-control ml-auto rounded-xl border bg-card p-3"
          value={uf}
          onChange={(e) => state(e.target.value)}
        >
          <option value="">Brasil inteiro</option>
          {BRAZIL_STATES.map(([id, n]) => (
            <option key={id} value={id}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
        <article className="mandate-surface rounded-3xl border bg-card p-4">
          <div className="relative min-h-64">
            {features.length ? (
              <GeometryMap
                features={features}
                projectionFeatures={baseFeatures}
                selected={city || ra}
                onSelect={select}
                label={label}
                stateLabels={!uf}
                mapLabel={!uf ? (id) => Object.keys(UF_IDS).find(key => UF_IDS[key] === id)?.toUpperCase() || '' : label}
              />
            ) : (
              <p
                role="status"
                className="grid min-h-64 place-items-center text-muted-foreground"
              >
                {mapError
                  ? 'Use a lista de territórios abaixo.'
                  : 'Carregando o mapa…'}
              </p>
            )}
            {(city || ra) && (
              <span className="absolute left-2 top-2 rounded-full border bg-card px-3 py-2 text-sm font-bold">
                {label(city || ra)}
              </span>
            )}
          </div>
          {mapError && <p role="alert">{mapError}</p>}
          <p className="text-xs text-muted-foreground">
            Malhas: IBGE · Regiões administrativas do DF: base territorial do
            sistema.
          </p>
          {uf && (
            <>
              <input
                aria-label="Buscar território"
                className="mandate-control my-4 w-full rounded-xl border bg-background p-3"
                placeholder={
                  uf === 'df'
                    ? 'Buscar região administrativa'
                    : 'Buscar município'
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="flex max-h-56 flex-wrap gap-2 overflow-auto">
                {places
                  .filter((p) =>
                    p.name
                      .toLocaleLowerCase()
                      .includes(search.toLocaleLowerCase()),
                  )
                  .map((p) => (
                    <button
                      aria-pressed={(city || ra) === p.id}
                      key={p.id}
                      onClick={() => select(p.id)}
                      className={`mandate-action rounded-xl border px-3 py-2 text-sm ${(city || ra) === p.id ? 'bg-primary text-primary-foreground' : ''}`}
                    >
                      {p.name}
                    </button>
                  ))}
              </div>
            </>
          )}
        </article>
        <div>
          <h2 className="text-3xl font-black">
            {city || ra ? label(city || ra) : stateName}
          </h2>
          {uf === 'df' && (
            <p className="my-3 text-sm text-muted-foreground">
              O DF não possui prefeitos ou vereadores. Ao selecionar uma RA, os
              representantes exibidos continuam sendo os do Distrito Federal.
            </p>
          )}
          <>
            <p className="my-3 text-sm">
              Escolha um ano de eleição para consultar o acervo histórico. Para
              panorama mais recente, use “Última eleição geral”.
            </p>
            <div className="my-4">
              <label className="text-sm font-bold">
                Ano da eleição{' '}
                <select
                  aria-label="Ano da eleição"
                  className="mandate-control ml-2 rounded-xl border bg-card p-2"
                  value={period}
                  onChange={(e) => {
                    setPeriod(e.target.value);
                    setOffice('');
                  }}
                >
                  <option value="current">Última eleição geral · {latestYear}</option>
                  {electionYears.map((year) => (
                    <option key={year} value={year}>
                      {year} · {year % 4 === 0 ? 'Municipal' : 'Geral'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="my-4 text-sm text-muted-foreground">{note}</p>
            {loading ? (
              <p role="status">Consultando as fontes oficiais…</p>
            ) : error ? (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            ) : (
              <>
                <div className="mb-5 flex flex-wrap gap-2">
                  {[...new Set(rows.map((r) => r.office))].map((officeName) => (
                    <button
                      key={officeName}
                      onClick={() =>
                        setOffice((current) =>
                          current === officeName ? '' : officeName,
                        )
                      }
                      aria-pressed={office === officeName}
                      className={`mandate-action rounded-xl border px-3 py-2 text-xs font-bold ${office === officeName ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}
                    >
                      {officeName} ·{' '}
                      {rows.filter((r) => r.office === officeName).length}
                    </button>
                  ))}
                </div>
                <div className="grid max-h-[680px] gap-3 overflow-auto sm:grid-cols-2">
                  {rows
                    .filter((r) => !office || r.office === office)
                    .sort((a, b) => {
                      const order = [
                        'Presidente',
                        'Vice-presidente',
                        'Governador',
                        'Vice-governador',
                        'Prefeito',
                        'Vice-prefeito',
                        'Senador',
                        'Deputado federal',
                        'Deputado estadual',
                        'Deputado distrital',
                        'Vereador',
                      ];
                      return order.indexOf(a.office) - order.indexOf(b.office);
                    })
                    .map((r, i) => (
                      <article
                        key={`${period}-${uf}-${city}-${r.id}-${i}`}
                        className="mandate-surface rounded-2xl border bg-card p-4"
                      >
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          {(() => {
                            const codes: Record<string, string> = {
                              presidente: '1',
                              governador: '3',
                              senador: '5',
                              'deputado federal': '6',
                              'deputado estadual': '7',
                              'deputado distrital': '8',
                              prefeito: '11',
                              vereador: '13',
                            };
                            const cargo =
                              codes[String(r.office).toLowerCase()];
                            const latest = ['11', '13'].includes(cargo)
                              ? '2024'
                              : '2026';
                            if (
                              !cargo ||
                              (period !== 'current' && period !== latest)
                            )
                              return null;
                            return (
                              <a
                                className="rounded-full border px-4 py-2 text-sm font-bold text-primary"
                                href={
                                  '/propostas?' +
                                  new URLSearchParams({
                                    cargo,
                                    uf: r.uf || uf || 'df',
                                    municipio: city,
                                    nome: r.name,
                                  })
                                }
                              >
                                Propostas · {latest} ↗
                              </a>
                            );
                          })()}
                          {Number.isFinite(Number(r.votes)) && (
                            <a
                              href={r.voteSource || r.url}
                              target="_blank"
                              rel="noreferrer"
                              title={`Votação oficial do ${r.voteTurn || 1}º turno de ${r.voteYear || r.year}`}
                              className="rounded-full bg-primary px-4 py-2 text-sm font-black text-primary-foreground"
                            >
                              {voteNumber.format(Number(r.votes))}{' '}
                              {r.voteType === 'ticket'
                                ? 'votos da chapa'
                                : 'votos'}{' '}
                              · {r.voteYear || r.year}
                            </a>
                          )}
                        </div>
                        <MandatePortrait
                          person={r}
                          uf={r.uf || uf || 'br'}
                          publicQuery={publicQuery}
                        />
                        <p className="eyebrow">{r.office}</p>
                        <h3 className="my-2 font-black">{r.name}</h3>
                        <p className="text-xs text-muted-foreground">
                          {r.party} · {r.status}
                        </p>
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-3 inline-block text-xs font-bold text-primary underline"
                        >
                          Fonte oficial ↗
                        </a>
                      </article>
                    ))}
                </div>
                {!rows.length && !warnings.length && (
                  <p>Nenhum representante retornado pela fonte.</p>
                )}
              </>
            )}
            {warnings.map((w) => (
              <p
                key={w}
                className="mandate-source-warning mt-3 border p-3 text-sm"
              >
                {w}
              </p>
            ))}
          </>
        </div>
      </div>
      {!uf && <StatePicker value={uf} onChange={state} />}
    </section>
  );
}
