'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import {StatePicker} from './mandate-geography';
import { CandidateTerritoryDialog } from './candidate-territory-dialog';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  ExternalLink,
  LoaderCircle,
  MapPinned,
  RefreshCw,
  Search,
  Vote,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import ulissisRaResults from '@/lib/tse-ra-results-2026-ulissis.json';
import {
  BRAZIL_STATES,
  TSE_OFFICES,
  candidatePhotoUrl,
  loadMunicipalities,
  loadTseResult,
  officialResultUrl,
  linkedCandidate,
  type TseCandidateResult,
  type TseMunicipality,
  type TseOffice,
  type TseResultPayload,
} from '@/lib/tse-results';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SemanticText } from '@/components/prime/semantic-text';
import '@/components/prime/console.css';
import '@/components/prime/focus.css';
import './my-result.css';

type RaResult = {
  id: string;
  candidateNumber: string;
  officeCode: string;
  ra: string;
  votes: number;
  source?: string;
};

type CityResult = {
  code: string;
  city: string;
  votes: number;
};

const numberFormat = new Intl.NumberFormat('pt-BR');
const percentFormat = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function ElectionResultsView({
  initialOfficeCode = '6',
  initialUf = 'df',
  initialCandidateNumber,
  initialCandidateSequence,
  candidateName,
  candidateOfficeLabel,
  title = 'Resultado Eleições 2026',
  description = 'Consulte candidatos e votos oficiais do TSE por Brasil, estado e município.',
  campaignCost,
  personalized = false,
  mandate = false,
}: {
  initialOfficeCode?: string;
  initialUf?: string;
  initialCandidateNumber?: string;
  initialCandidateSequence?: string;
  candidateName?: string;
  candidateOfficeLabel?: string;
  title?: string;
  description?: string;
  campaignCost?: number;
  personalized?: boolean;
  mandate?: boolean;
}) {
  const [turn,setTurn]=useState<1|2>(1);
  const [firstRound,setFirstRound]=useState<TseResultPayload|null>(null);
  const requestVersion=useRef(0);
  const [allRa,setAllRa]=useState<Record<string,{regions:{ra:string;votes:number}[]}>>({});
  useEffect(()=>{fetch('/data/tse-df-ra-2026.json').then(r=>r.json()).then((d:any)=>setAllRa(d.candidates||{})).catch(()=>{});},[]);
  const [territoryCandidate, setTerritoryCandidate] = useState<TseCandidateResult | null>(null);
  const [officeCode, setOfficeCode] = useState(initialOfficeCode);
  const [uf, setUf] = useState(initialUf);
  const [municipalities, setMunicipalities] = useState<TseMunicipality[]>([]);
  const [municipalityCode, setMunicipalityCode] = useState('');
  const [result, setResult] = useState<TseResultPayload | null>(null);
  const [selectedNumber, setSelectedNumber] = useState(
    initialCandidateNumber || '',
  );
  const [search, setSearch] = useState('');
  const [party, setParty] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [raResults, setRaResults] = useState<RaResult[]>([]);
  const [cityResults, setCityResults] = useState<CityResult[]>([]);
  const [cityResultsLoading, setCityResultsLoading] = useState(false);
  const [cityResultsError, setCityResultsError] = useState('');
  const office =
    TSE_OFFICES.find((item) => item.code === officeCode) || TSE_OFFICES[0];
  const availableOffices = TSE_OFFICES.filter((item) =>
    uf === 'df' ? item.code !== '7' : item.code !== '8',
  );
  const municipality = municipalities.find(
    (item) => item.code === municipalityCode,
  );
  const officialRaFallback = useMemo<RaResult[]>(() => {
    const candidateNumber = selectedNumber || initialCandidateNumber;
    if (
      uf !== 'df' ||
      office.code !== ulissisRaResults.officeCode ||
      candidateNumber !== ulissisRaResults.candidateNumber
    )
      return [];

    return ulissisRaResults.regions.map((item) => ({
      id: `tse-2026-${office.code}-${candidateNumber}-${item.ra}`,
      candidateNumber,
      officeCode: office.code,
      ra: item.ra,
      votes: item.votes,
      source: ulissisRaResults.source,
    }));
  }, [initialCandidateNumber, office.code, selectedNumber, uf]);
  const raCandidate=personalized?initialCandidateNumber:selectedNumber;
  const displayedRaResults = turn===2 ? [] : (allRa[`${office.code}-${raCandidate}`]?.regions.map((r,i)=>({id:String(i),ra:r.ra,votes:r.votes})) || (raResults.length ? raResults : officialRaFallback));

  useEffect(() => {
    let active = true;
    setMunicipalityCode('');
    loadMunicipalities(uf)
      .then((items) => {
        if (active) setMunicipalities(items);
      })
      .catch(() => {
        if (active) setMunicipalities([]);
      });
    return () => {
      active = false;
    };
  }, [uf]);

  useEffect(() => {
    if (!availableOffices.some((item) => item.code === officeCode))
      setOfficeCode(uf === 'df' ? '8' : '7');
    if (uf === 'br' && officeCode !== '1') setUf('df');
  }, [uf, officeCode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const candidateNumber = selectedNumber || initialCandidateNumber;
    if (!candidateNumber || uf !== 'df') {
      setRaResults([]);
      return;
    }
    return onSnapshot(
      query(
        collection(db, 'tseRaResults2026'),
        where('officeCode', '==', office.code),
        where('candidateNumber', '==', candidateNumber),
      ),
      (snapshot) =>
        setRaResults(
          snapshot.docs
            .map((item) => ({ id: item.id, ...item.data() }) as RaResult)
            .sort((a, b) => b.votes - a.votes),
        ),
      () => setRaResults([]),
    );
  }, [office.code, selectedNumber, initialCandidateNumber, uf]);

  useEffect(() => {
    const candidateNumber = initialCandidateNumber || selectedNumber;
    if (
      !personalized ||
      !candidateNumber ||
      uf === 'df' ||
      uf === 'br' ||
      !municipalities.length
    ) {
      setCityResults([]);
      setCityResultsLoading(false);
      setCityResultsError('');
      return;
    }

    let active = true;
    setCityResultsLoading(true);
    setCityResultsError('');

    async function loadCityResults() {
      const collected: CityResult[] = [];
      const batchSize = 8;
      for (let index = 0; index < municipalities.length; index += batchSize) {
        if (!active) return;
        const batch = municipalities.slice(index, index + batchSize);
        const results = await Promise.allSettled(
          batch.map(async (city) => {
            const cityResult = await loadTseResult({
              office,
              uf,
              municipality: city,
              turn,
            });
            const candidate = cityResult.candidates.find(
              (item) => item.number === candidateNumber,
            );
            return {
              code: city.code,
              city: city.name,
              votes: candidate?.votes || 0,
            } satisfies CityResult;
          }),
        );
        for (const item of results) {
          if (item.status === 'fulfilled' && item.value.votes > 0)
            collected.push(item.value);
        }
      }
      if (active)
        setCityResults(
          collected.sort(
            (a, b) => b.votes - a.votes || a.city.localeCompare(b.city, 'pt-BR'),
          ),
        );
    }

    loadCityResults()
      .catch((cause: any) => {
        if (active)
          setCityResultsError(
            cause?.message || 'Não foi possível carregar os votos por cidade.',
          );
      })
      .finally(() => {
        if (active) setCityResultsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    personalized,
    initialCandidateNumber,
    selectedNumber,
    uf,
    office,
    municipalities,
    turn,
  ]);

  async function load(scopeMunicipality = municipality) {
    const version=++requestVersion.current;
    setLoading(true);
    setResult(null);
    setError('');
    try {
      const next = await loadTseResult({
        office,
        uf: office.code === '1' && uf === 'br' ? undefined : uf,
        municipality: scopeMunicipality,
        turn,
      });
      if(version!==requestVersion.current)return;
      if(turn===2&&!next.countingStarted){setResult(null);setError('2º turno: aguardando início da apuração pelo TSE. Nenhuma seção foi apurada. Consulte os votos já disponíveis no botão 1º turno.');return;}
      setResult(next);
      if(turn===1)setFirstRound(next);
      if (personalized)
        setSelectedNumber(initialCandidateNumber || '');
      else if (
        initialCandidateNumber &&
        next.candidates.some((item) => item.number === initialCandidateNumber)
      )
        setSelectedNumber(initialCandidateNumber);
      else if (!next.candidates.some((item) => item.number === selectedNumber))
        setSelectedNumber(next.candidates[0]?.number || '');
    } catch (cause: any) {
      if(version!==requestVersion.current)return;
      setError(
        (turn===2 && String(cause?.message).includes('404') ? 'O TSE ainda não publicou os resultados do 2º turno. Os dados do 1º turno continuam disponíveis no outro botão.' : cause?.message) ||
          'Não foi possível consultar o arquivo oficial do TSE.',
      );
      setResult(null);
    } finally {
      if(version===requestVersion.current)setLoading(false);
    }
  }

  useEffect(() => {
    load(undefined);
  }, [officeCode, uf, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (municipalityCode) load(municipality);
  }, [municipalityCode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(()=>{setTurn(1);setFirstRound(null);setTerritoryCandidate(null);},[officeCode,uf]);
  const runoffCandidates=(firstRound?.candidates||[]).filter(c=>/2.*turno/i.test(c.status||''));
  const hasRunoff=['1','3'].includes(office.code)&&(personalized ? runoffCandidates.some(c=>c.number===initialCandidateNumber) : runoffCandidates.length>0);
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('pt-BR');
    return (result?.candidates || []).filter((candidate) => {
      const matchesName =
        !needle ||
        candidate.name.toLocaleLowerCase('pt-BR').includes(needle) ||
        candidate.ballotName.toLocaleLowerCase('pt-BR').includes(needle) ||
        candidate.number.includes(needle);
      return (
        matchesName &&
        (needle ? true : party === 'all' || candidate.party === party)
      );
    });
  }, [result, search, party]);
  const parties = useMemo(
    () =>
      [
        ...new Set(
          (result?.candidates || []).map((item) => item.party).filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [result],
  );
  const selected = personalized
    ? linkedCandidate(result?.candidates || [],initialCandidateNumber,initialCandidateSequence)
    : result?.candidates.find(item => item.number === selectedNumber) || filtered[0];
  const costPerVote =
    selected && typeof campaignCost === 'number' && selected.votes > 0
      ? campaignCost / selected.votes
      : undefined;
  const consoleView = mandate && personalized;
  const resultPanel = consoleView ? 'mp-console-panel mp-result-panel' : 'mandate-result-panel';

  return (
    <section className="space-y-6">
      <CandidateTerritoryDialog candidate={territoryCandidate} office={office} uf={uf} turn={turn} onClose={() => setTerritoryCandidate(null)} />
      <div className={consoleView ? 'mp-console-intro mp-result-intro' : 'flex flex-wrap items-start justify-between gap-4'}>
        <div>
          <p className={consoleView ? 'mp-eyebrow' : 'eyebrow'}>Dados oficiais TSE • eleição 2026</p>
          <h1 className="mt-2 text-3xl font-black">{title}</h1>
          {personalized && candidateName && <p className="mt-2 font-bold">{candidateName} · {candidateOfficeLabel || office.label} · {uf.toUpperCase()}{initialCandidateNumber ? ` · ${initialCandidateNumber}` : ''}</p>}
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
            {description}
          </p>
        </div>
        <a
          className={consoleView ? 'mp-console-secondary inline-flex items-center justify-center' : 'mandate-action inline-flex h-10 items-center justify-center gap-2 rounded-md border bg-background px-4 text-sm font-semibold hover:bg-muted'}
          href={officialResultUrl(turn)}
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink className="size-4" /> Conferir no TSE
        </a>
      </div>

      {mandate && !personalized && <StatePicker value={uf} onChange={value=>{setMunicipalityCode('');setUf(value)}}/>}
      {hasRunoff&&<div className="flex gap-2" role="group" aria-label="Turno da eleição">{([1,2] as const).map(t=><Button key={t} aria-pressed={turn===t} variant={turn===t?'default':'outline'} className={consoleView ? 'mp-result-turn mp-console-secondary' : undefined} onClick={()=>{if(t===turn)return;requestVersion.current++;setResult(null);setTurn(t);setTerritoryCandidate(null);setCityResults([]);}}>{t}º turno</Button>)}</div>}
      {!personalized && (
      <article className="mandate-surface rounded-2xl border bg-card p-5">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <label className="grid gap-2 text-sm font-bold">
            Cargo
            <select
              className="mandate-control h-10 rounded-md border bg-background px-3"
              value={officeCode}
              onChange={(event) => setOfficeCode(event.target.value)}
            >
              {availableOffices.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold">
            Estado
            <select
              className="mandate-control h-10 rounded-md border bg-background px-3"
              value={uf}
              onChange={(event) => setUf(event.target.value)}
            >
              {office.code === '1' && (
                <option value="br">Brasil — resultado nacional</option>
              )}
              {BRAZIL_STATES.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold">
            Cidade / local de votação
            <select
              className="mandate-control h-10 rounded-md border bg-background px-3 disabled:opacity-50"
              value={municipalityCode}
              onChange={(event) => setMunicipalityCode(event.target.value)}
              disabled={uf === 'br'}
            >
              <option value="">Total do estado</option>
              {municipalities.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold">
            Partido
            <select
              className="mandate-control h-10 rounded-md border bg-background px-3"
              value={party}
              onChange={(event) => setParty(event.target.value)}
            >
              <option value="all">Todos os partidos</option>
              {parties.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <Badge variant="outline">{turn}º turno</Badge>
          <span>
            {result?.totalized
              ? 'Totalização encerrada'
              : 'Totalização em andamento'}
          </span>
          {result?.generatedAt && (
            <span>Arquivo gerado em {result.generatedAt}</span>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => load()}
            disabled={loading}
          >
            <RefreshCw className={loading ? 'animate-spin' : ''} /> Atualizar
          </Button>
        </div>
      </article>
      )}

      {error && (
        <div role="alert" className={consoleView ? 'mp-result-error' : 'rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive'}>
          {error}
        </div>
      )}
      {loading && (
        <div role="status" aria-label="Carregando resultado eleitoral" className={`${resultPanel} grid min-h-40 place-items-center rounded-2xl border bg-card`}>
          <LoaderCircle className="animate-spin text-primary" />
        </div>
      )}
      {!loading && !error && personalized && !selected && <p role="status" className={`${resultPanel} rounded-xl border p-5`}>Nenhum candidato desta eleição foi vinculado a este cliente. Selecione o parlamentar no cadastro; nenhum resultado de outra pessoa será exibido.</p>}
      {!loading && result && personalized && selected && (
        <>
          <article className={consoleView ? 'mp-console-panel mp-result-panel mp-result-candidate' : 'result-hero rounded-2xl border bg-card p-5'}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <CandidatePhoto
                  candidate={selected}
                  office={office}
                  uf={uf}
                  className={consoleView ? 'mp-result-portrait' : 'h-32 w-28'}
                />
                <div>
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  {mandate ? 'Seu resultado nas urnas' : 'Candidato vinculado a esta campanha'}
                </p>
                <h2 className="mt-2 text-2xl font-black">
                  {selected?.ballotName || 'Candidato não localizado'}
                </h2>
                {selected && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selected.party} • {selected.number} •{' '}
                    {numberFormat.format(selected.votes)} votos no total de{' '}
                    {result.scopeName}
                  </p>
                )}
                {selected && (
                  <div className="mt-3">
                    <CandidateStatusBadge candidate={selected} consoleView={consoleView} />
                  </div>
                )}
                </div>
              </div>
              {mandate ? (
                <div className="mp-result-share">
                  <div className="mp-result-gauge">
                    <svg viewBox="0 0 120 120" aria-hidden="true">
                      <circle cx="60" cy="60" r="48" fill="none" stroke="var(--mp-border)" strokeWidth="10" />
                      <circle cx="60" cy="60" r="48" fill="none" stroke="var(--mp-accent)" strokeWidth="10" strokeLinecap="round" pathLength="100" strokeDasharray={`${Math.max(0, Math.min(100, selected.percent))} 100`} transform="rotate(-90 60 60)" />
                    </svg>
                    <span>{percentFormat.format(selected.percent)}%</span>
                  </div>
                  <div><strong>dos votos válidos</strong><p className="text-muted-foreground">{turn}º turno · 2026</p></div>
                </div>
              ) : <Badge variant="outline">{turn}º turno</Badge>}
            </div>
          </article>

          <div className={`${consoleView ? 'mp-result-metrics' : 'result-metrics'} grid gap-4 md:grid-cols-3`}>
            <article className={consoleView ? resultPanel : 'rounded-2xl border bg-card p-5'}>
              <p className="text-xs font-bold uppercase text-muted-foreground">
                Votos em {result.scopeName}
              </p>
              <p className="mt-3 text-3xl font-black">
                {numberFormat.format(selected?.votes || 0)}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {percentFormat.format(selected?.percent || 0)}% dos votos
                válidos
              </p>
            </article>
            <article className={consoleView ? resultPanel : 'rounded-2xl border bg-card p-5'}>
              <p className="text-xs font-bold uppercase text-muted-foreground">
                Valor da campanha
              </p>
              <p className="mt-3 text-3xl font-black">
                {(campaignCost || 0).toLocaleString('pt-BR', {
                  style: 'currency',
                  currency: 'BRL',
                })}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Total das despesas registradas no financeiro
              </p>
            </article>
            <article className={consoleView ? resultPanel : 'rounded-2xl border bg-card p-5'}>
              <p className="text-xs font-bold uppercase text-muted-foreground">
                Custo por voto
              </p>
              <p className="mt-3 text-3xl font-black">
                {costPerVote === undefined
                  ? '—'
                  : costPerVote.toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Valor da campanha ÷ votos recebidos
              </p>
            </article>
          </div>

          {mandate && (displayedRaResults.length > 0 || cityResults.length > 0) && (
            <article className={resultPanel}>
              <h2 className="mp-result-section-title">Regiões com mais votos</h2>
              <div className="mp-result-bars">
                {(uf === 'df' ? displayedRaResults.map(r => ({ name: r.ra, votes: r.votes })) : cityResults.map(r => ({ name: r.city, votes: r.votes })))
                  .sort((a, b) => b.votes - a.votes).slice(0, 8).map(region => (
                    <div key={region.name}>
                      <div className="flex flex-wrap justify-between gap-x-3 text-sm">
                        <strong>{region.name}</strong><span>{numberFormat.format(region.votes)} votos</span>
                      </div>
                      <div role="meter" aria-valuemin={0} aria-valuemax={Math.max(1, selected.votes)} aria-valuenow={region.votes} aria-label={`${region.name}: ${region.votes} votos`} className="mp-result-meter">
                        <div style={{ width: `${Math.min(100, 100 * region.votes / Math.max(1, selected.votes))}%` }} />
                      </div>
                    </div>
                  ))}
              </div>
            </article>
          )}
          <article className={`${resultPanel} rounded-2xl border bg-card p-5`}>
            <div className="flex items-center gap-3">
              <MapPinned className="text-primary" />
              <div>
                <h2 className="font-black">
                  {uf === 'df'
                    ? 'Votos por Região Administrativa'
                    : 'Votos por cidade'}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {uf === 'df'
                    ? 'Distribuição dos votos do candidato por RA, conforme o local de votação.'
                    : `Distribuição dos votos do candidato nos municípios de ${result.scopeName}.`}
                </p>
              </div>
            </div>

            {uf === 'df' && displayedRaResults.length > 0 && (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {displayedRaResults.map((item) => (
                  <div
                    key={item.id}
                    className="mp-result-row flex items-center justify-between gap-3 rounded-xl border p-3"
                  >
                    <span className="font-semibold">{item.ra}</span>
                    <strong>{numberFormat.format(item.votes)}</strong>
                  </div>
                ))}
              </div>
            )}
            {uf === 'df' && displayedRaResults.length > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                Fonte: TSE, votação por seção e locais de votação de 2026. Os
                {` ${numberFormat.format(displayedRaResults.reduce((sum, item) => sum + item.votes, 0))} `}
                votos foram associados à RA pelas coordenadas oficiais dos
                locais de votação.
              </p>
            )}
            {uf === 'df' && !displayedRaResults.length && (
              <div className="mandate-result-empty mt-4 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                A distribuição por RA aparecerá assim que o cruzamento oficial
                das seções eleitorais estiver concluído.
              </div>
            )}

            {uf !== 'df' && cityResultsLoading && (
              <div role="status" className="mt-4 flex items-center gap-2 rounded-xl border p-5 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" /> Carregando votos
                por cidade...
              </div>
            )}
            {uf !== 'df' && cityResultsError && (
              <div role="alert" className={consoleView ? 'mp-result-error mt-4' : 'mt-4 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive'}>
                {cityResultsError}
              </div>
            )}
            {uf !== 'df' && !cityResultsLoading && cityResults.length > 0 && (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {cityResults.map((item) => (
                  <div
                    key={item.code}
                    className="mp-result-row flex items-center justify-between gap-3 rounded-xl border p-3"
                  >
                    <span className="font-semibold">{item.city}</span>
                    <strong>{numberFormat.format(item.votes)}</strong>
                  </div>
                ))}
              </div>
            )}
            {uf !== 'df' &&
              !cityResultsLoading &&
              !cityResultsError &&
              !cityResults.length && (
                <div className="mandate-result-empty mt-4 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                  Nenhum voto por cidade foi localizado para o candidato
                  vinculado.
                </div>
              )}
          </article>
        </>
      )}
      {!loading && result && !personalized && (
        <>
          <div className="result-metrics grid gap-4 md:grid-cols-3">
            <article className="rounded-2xl border bg-card p-5">
              <div className="flex items-center gap-4">
                <CandidatePhoto
                  candidate={selected}
                  office={office}
                  uf={uf}
                  className="h-28 w-24"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase text-muted-foreground">
                    Candidato selecionado
                  </p>
                  <p className="mt-1 text-xl font-black">
                    {selected?.ballotName || '—'}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {selected?.party} • {selected?.number}
                  </p>
                  {selected && (
                    <div className="mt-2">
                      <CandidateStatusBadge candidate={selected} />
                    </div>
                  )}
                </div>
              </div>
            </article>
            <article className="rounded-2xl border bg-card p-5">
              <p className="text-xs font-bold uppercase text-muted-foreground">
                Votos em {result.scopeName}
              </p>
              <p className="mt-3 text-3xl font-black">
                {numberFormat.format(selected?.votes || 0)}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {percentFormat.format(selected?.percent || 0)}% dos votos
                válidos
              </p>
            </article>
            <article className="rounded-2xl border bg-card p-5">
              <p className="text-xs font-bold uppercase text-muted-foreground">
                Custo por voto
              </p>
              <p className="mt-3 text-3xl font-black">
                {costPerVote === undefined
                  ? '—'
                  : costPerVote.toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Despesa da campanha ÷ votos
              </p>
            </article>
          </div>

          <article className="mandate-result-panel rounded-2xl border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-black">Brancos e nulos — {office.label}</h2>
                <p className="text-sm text-muted-foreground">
                  Totais de {result.scopeName} para o cargo selecionado. O
                  sigilo do voto impede associar esses dados a nomes de
                  eleitores.
                </p>
              </div>
              <Badge variant="outline">{result.scopeName} · {turn}º turno</Badge>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                label="Votos em branco"
                value={result.statistics.blankVotes}
              />
              <Stat label="Votos nulos" value={result.statistics.nullVotes} />
              <Stat label="Abstenções" value={result.statistics.abstentions} />
              <Stat label="Comparecimento" value={result.statistics.turnout} />
            </div>
          </article>

          <article className="mandate-result-panel rounded-2xl border bg-card p-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-64 flex-1">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  aria-label="Buscar candidato, nome ou número"
                  placeholder="Buscar candidato, nome ou número"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </div>
            <div className="mandate-result-table mt-4 max-h-[540px] overflow-auto rounded-xl border">
              <table aria-label="Resultados dos candidatos" className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    <th className="p-3">Candidato</th>
                    <th className="p-3">Partido</th>
                    <th className="p-3 text-right">Votos</th>
                    <th className="p-3 text-right">%</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((candidate) => (
                    <CandidateRow
                      key={`${candidate.sequence}-${candidate.number}`}
                      candidate={candidate}
                      selected={candidate.number === selected?.number}
                      onSelect={() => { setSelectedNumber(candidate.number); setTerritoryCandidate(candidate); }}
                    />
                  ))}
                  {filtered.length === 0 && (
                    <tr><td colSpan={4} className="p-5 text-center text-muted-foreground">Nenhum candidato corresponde à busca.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>

          {uf === 'df' && selected && (
            <article className="mandate-result-panel rounded-2xl border bg-card p-5">
              <div className="flex items-center gap-3">
                <MapPinned className="text-primary" />
                <div>
                  <h2 className="font-black">
                    Votos por Região Administrativa
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Cruzamento entre seção/local de votação do TSE e a RA do
                    endereço. Não representa residência individual do eleitor.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="mandate-action mt-4 rounded-xl bg-primary px-4 py-2 font-semibold text-primary-foreground"
                onClick={() => setTerritoryCandidate(selected)}
              >
                Ver votos de {selected.ballotName} por RA
              </button>
            </article>
          )}
        </>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="mandate-result-stat rounded-xl border bg-muted/30 p-4">
      <p className="text-xs font-bold uppercase text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-2xl font-black">{numberFormat.format(value)}</p>
    </div>
  );
}

function CandidatePhoto({
  candidate,
  office,
  uf,
  className,
}: {
  candidate?: TseCandidateResult;
  office: TseOffice;
  uf: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  const photoUrl = candidate
    ? candidatePhotoUrl({ office, uf, sequence: candidate.sequence })
    : '';

  useEffect(() => setFailed(false), [photoUrl]);

  if (!photoUrl || failed)
    return (
      <div
        className={`${className} grid shrink-0 place-items-center rounded-2xl border bg-muted text-primary`}
        aria-label="Foto oficial indisponível"
      >
        <Vote className="size-8" />
      </div>
    );

  return (
    <img
      src={photoUrl}
      alt={`Foto oficial de ${candidate?.ballotName || 'candidato'}`}
      className={`${className} shrink-0 rounded-2xl border bg-muted object-cover object-top`}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

function CandidateStatusBadge({
  candidate,
  consoleView = false,
}: {
  candidate: TseCandidateResult;
  consoleView?: boolean;
}) {
  const raw = candidate.status?.trim() || '';
  const normalized = raw.toLocaleLowerCase('pt-BR');
  const label = candidate.elected
    ? raw || 'Eleito'
    : normalized.includes('suplente')
      ? 'Suplente'
      : raw || 'Aguardando informação do TSE';
  if (consoleView) {
    const tone = candidate.elected ? 'confirmed' : label === 'Suplente' ? 'information' : 'neutral';
    return <SemanticText className="mp-result-election-status" tone={tone}>Situação eleitoral: {label}</SemanticText>;
  }
  const color = candidate.elected
    ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
    : label === 'Suplente'
      ? 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300'
      : 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300';

  return (
    <Badge variant="outline" className={color}>
      Situação eleitoral: {label}
    </Badge>
  );
}

function CandidateRow({
  candidate,
  selected,
  onSelect,
}: {
  candidate: TseCandidateResult;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <tr
      className="cursor-pointer border-t"
      data-selected={selected}
      onClick={onSelect}
    >
      <td className="p-3">
        <div className="font-bold"><button type="button" aria-pressed={selected} className="text-left underline underline-offset-4" onClick={e => { e.stopPropagation(); onSelect(); }}>{candidate.ballotName}</button></div>
        <div className="text-xs text-muted-foreground">
          {candidate.number} • {candidate.status || 'Resultado oficial'}
        </div>
      </td>
      <td className="p-3">{candidate.party}</td>
      <td className="p-3 text-right font-black">
        {numberFormat.format(candidate.votes)}
      </td>
      <td className="p-3 text-right">
        {percentFormat.format(candidate.percent)}%
      </td>
    </tr>
  );
}
