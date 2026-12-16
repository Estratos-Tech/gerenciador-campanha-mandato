"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ExternalLink, MapPin, RefreshCw, Search, Settings2, UserRound } from "lucide-react";
import { Badge, CursorCard, GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { MyResultSocial } from "./MyResultSocial";
import type { Overview, Territory } from "./MyResultPanel";
import styles from "./MyResultOverview.module.css";

const count = (value?: number | null) => (value == null ? "—" : value.toLocaleString("pt-BR"));
const money = (value?: number | null) =>
  value == null
    ? "—"
    : (value / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const percentText = (value: number) => value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const officeNames: Record<number, string> = {
  1: "Presidente",
  3: "Governador",
  5: "Senador",
  6: "Deputado Federal",
  7: "Deputado Estadual",
  8: "Deputado Distrital",
};
const button =
  "inline-flex items-center justify-center gap-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/70 dark:bg-dark-surface/70 px-3 py-2 text-label-sm transition-colors hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary disabled:opacity-50 disabled:cursor-not-allowed";
function Portrait({ src, name }: { src?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <div className={styles.portrait}>
      {src && !failed ? (
        <img src={src} alt={`Foto oficial de ${name}`} onError={() => setFailed(true)} />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-1 px-1 text-center text-label-sm">
          <UserRound className="h-7 w-7" />
          <span>Foto indisponível</span>
        </div>
      )}
    </div>
  );
}
function VoteRing({ percent }: { percent?: number | null }) {
  const known =
    typeof percent === "number" && Number.isFinite(percent) && percent >= 0 && percent <= 100;
  return (
    <div
      className={styles.ring}
      aria-label={
        known
          ? `${percentText(percent)} por cento dos votos válidos`
          : "Percentual indisponível"
      }
    >
      <svg viewBox="0 0 80 80" aria-hidden="true">
        <circle
          cx="40"
          cy="40"
          r="35"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.25"
          strokeWidth="4"
        />
        <circle
          cx="40"
          cy="40"
          r="35"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${known ? percent * 2.199 : 0} 220`}
        />
      </svg>
      <div className={styles.ringText}>
        <strong className="text-label-lg tabular-nums">
          {known ? `${percentText(percent)}%` : "—"}
        </strong>
        <span className="text-[10px] opacity-80">{known ? "válidos" : "sem percentual"}</span>
      </div>
    </div>
  );
}

export function MyResultOverview({
  data,
  loading,
  refreshing,
  error,
  year,
  turn,
  canManage,
  busy,
  territory,
  territoryLoading,
  territoryError,
  onYear,
  onTurn,
  onRefresh,
  onConfigure,
  onTerritory,
}: {
  data: Overview | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  year?: number;
  turn: number;
  canManage: boolean;
  busy: boolean;
  territory: Territory | null;
  territoryLoading: boolean;
  territoryError: boolean;
  onYear: (year: number) => void;
  onTurn: (turn: number) => void;
  onRefresh: () => void;
  onConfigure: () => void;
  onTerritory: () => void;
}) {
  const candidate = data?.election?.candidate;
  const selectedYear = year ?? data?.binding?.year ?? data?.year ?? 2026;
  const name =
    candidate?.name || data?.parliamentarian?.name || "Resultado não confirmado pelo TSE";
  const uf = data?.binding?.uf?.toUpperCase() ?? data?.parliamentarian?.uf?.toUpperCase();
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(9);
  useEffect(() => {
    setSearch("");
    setVisibleCount(9);
  }, [data?.binding?.year, data?.binding?.sequence, turn]);
  const rows = territory?.rows ?? [];
  const filtered = useMemo(
    () =>
      rows.filter((row) =>
        row.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")),
      ),
    [rows, search],
  );
  const places = uf === "DF" ? "Regiões Administrativas" : "municípios";
  const top = rows.slice(0, 6);
  const maxVotes = Math.max(1, ...top.map((row) => row.votes));
  const costAvailable = data?.costs?.state === "available";
  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        eyebrow={`DADOS OFICIAIS TSE${data?.binding?.year || data?.year ? ` · ELEIÇÃO ${data.binding?.year ?? data.year}` : ""}`}
        title="Meu Resultado"
        description="Resultado eleitoral da candidatura vinculada ao gabinete, com votos por Região Administrativa no DF e por município nos demais estados."
        actions={
          <div className="flex flex-wrap items-end gap-2 [&_button]:min-h-11 [&_a]:min-h-11">
            <label className="text-label-sm">
              Exercício eleitoral
              <select
                aria-label="Exercício eleitoral"
                value={selectedYear}
                disabled={loading || busy}
                onChange={(event) => onYear(Number(event.target.value))}
                className="mt-1 block min-h-11 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-3 py-2 text-body-sm focus-visible:outline-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary"
              >
                {(data?.years ?? [2026, 2022, 2018]).map((exercise) => (
                  <option key={exercise} value={exercise}>
                    {exercise}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={button}
              disabled={loading || refreshing || busy}
              onClick={onRefresh}
              aria-label="Atualizar Meu Resultado"
            >
              <RefreshCw className={`h-4 w-4 ${loading || refreshing ? "motion-safe:animate-spin" : ""}`} />
              Atualizar
            </button>
            <a
              className={button}
              href="https://www.tse.jus.br/eleicoes/resultados-eleicoes"
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink className="h-4 w-4" />
              Conferir no TSE
            </a>
            {canManage && data && !data.parliamentarian && selectedYear === 2026 && (
              <button
                type="button"
                className={`${button} prime-gradient text-light-on-primary`}
                disabled={loading || busy}
                onClick={onConfigure}
              >
                <Settings2 className="h-4 w-4" />
                Vincular candidatura
              </button>
            )}
          </div>
        }
      />
      {loading && (
        <div role="status">
          <span className="sr-only">Consultando resultado e indicadores</span>
          <div aria-hidden="true" className="flex flex-col gap-4">
            <GlassPanel className="flex flex-wrap items-center gap-4 p-5 sm:p-6">
              <div className="skeleton-shimmer h-20 w-20 rounded-full motion-reduce:animate-none" />
              <div className="min-w-32 flex-1 space-y-3">
                <div className="skeleton-shimmer h-4 w-1/2 rounded motion-reduce:animate-none" />
                <div className="skeleton-shimmer h-7 w-4/5 rounded motion-reduce:animate-none" />
              </div>
              <div className="skeleton-shimmer h-12 w-28 rounded motion-reduce:animate-none" />
            </GlassPanel>
            <div className="grid gap-4 md:grid-cols-3">
              {[1, 2, 3].map(card => <GlassPanel key={card} className="space-y-3 p-5 sm:p-6">
                <div className="skeleton-shimmer h-4 w-1/2 rounded motion-reduce:animate-none" />
                <div className="skeleton-shimmer h-8 w-2/3 rounded motion-reduce:animate-none" />
              </GlassPanel>)}
            </div>
          </div>
        </div>
      )}
      {refreshing && <p role="status" className="text-label-sm">Atualizando resultado…</p>}
      {error && (
        <GlassPanel className="p-6">
          <p role="alert">{error}</p>
        </GlassPanel>
      )}
      {!loading && data?.state === "not_linked" && (
        <GlassPanel className="p-6">
          <h2 className="font-headline text-title-md">Candidatura ainda não vinculada</h2>
          <p className="mt-2 text-body-sm">
            Não há candidatura vinculada ao gabinete neste exercício.
          </p>
        </GlassPanel>
      )}
      {!loading && data?.state === "identity_pending" && (
        <GlassPanel className="p-6">
          <h2 className="font-headline text-title-md">{data.parliamentarian?.name}</h2>
          <p role="status" className="mt-2 text-body-sm">
            Não foi possível confirmar a candidatura deste parlamentar na eleição de {data.year}.
            Atualize a consulta ou selecione outro exercício.
          </p>
        </GlassPanel>
      )}
      {!!data?.unavailableYears?.length && (
        <p role="status" className="text-body-sm">
          Não foi possível consultar os exercícios {data.unavailableYears.join(", ")}. Exibindo a
          candidatura mais recente confirmada.
        </p>
      )}
      {!loading && data?.state === "linked" && (
        <>
          <section
            className={`${styles.hero} flex flex-col items-stretch justify-between gap-5 rounded-lg p-5 sm:flex-row sm:flex-wrap sm:items-center sm:p-6`}
            aria-label="Candidato vinculado ao gabinete"
          >
            <div className="flex w-full min-w-0 items-center gap-4 sm:w-auto sm:flex-1">
              <Portrait src={data.photoUrl} name={name} />
              <div className="min-w-0">
                <p className="text-label-sm uppercase tracking-wide opacity-75">
                  Candidato vinculado ao gabinete
                </p>
                <h2 className="mt-1 break-words font-headline text-headline-md sm:text-headline-lg">
                  {name}
                </h2>
                <p className="mt-1 text-body-sm opacity-90">
                  {candidate?.party ? `${candidate.party} · ` : ""}Número {data.binding?.number} ·{" "}
                  {officeNames[data.binding?.office ?? 0]} · {uf}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge tone={candidate ? "secondary" : "tertiary"}>
                    Situação eleitoral: {candidate?.status || "Não confirmada"}
                  </Badge>
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-label-sm">
                    {[1, 3].includes(data.binding?.office ?? 0) ? `${turn}º turno` : "Turno único"}{" "}
                    · {data.binding?.year}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex w-full items-center justify-between gap-5 sm:ml-auto sm:w-auto sm:justify-end">
              <div className="text-left sm:text-right">
                <p className="text-label-sm uppercase tracking-wide opacity-75">Total de votos</p>
                <strong className="mt-1 block font-display text-display-lg tabular-nums">
                  {count(candidate?.votes)}
                </strong>
                <p className="text-label-sm opacity-80">
                  {candidate?.percent == null
                    ? "Percentual indisponível"
                    : `${percentText(candidate.percent)}% dos votos válidos`}
                </p>
              </div>
              <VoteRing percent={candidate?.percent} />
            </div>
          </section>
          {[1, 3].includes(data.binding?.office ?? 0) && (
            <label className="text-label-sm">
              Turno
              <select
                aria-label="Turno"
                value={turn}
                onChange={(event) => onTurn(Number(event.target.value))}
                className="ml-2 rounded-md border bg-light-surface dark:bg-dark-surface p-2"
              >
                <option value={1}>1º turno</option>
                <option value={2}>2º turno</option>
              </select>
            </label>
          )}
          <div className="grid gap-4 md:grid-cols-3">
            <CursorCard className="p-5 sm:p-6">
              <h3 className="text-label-sm uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Votos {uf === "DF" ? "no DF" : `em ${uf}`}
              </h3>
              <p className="mt-2 font-display text-display-lg tabular-nums">
                {count(candidate?.votes)}
              </p>
              <p className="mt-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {candidate
                  ? `Dados oficiais do TSE${candidate.percent == null ? " · Percentual indisponível" : ` · ${percentText(candidate.percent)}% dos válidos`}`
                  : "Resultado não confirmado pelo TSE"}
              </p>
            </CursorCard>
            <CursorCard className="p-5 sm:p-6">
              <h3 className="text-label-sm uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Valor da campanha
              </h3>
              <p className="mt-2 font-display text-headline-lg tabular-nums">
                {costAvailable ? money(data.costs?.amountCents) : "—"}
              </p>
              <p className="mt-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {costAvailable
                  ? `${count(data.costs?.expenseCount)} despesas não canceladas do gabinete, de todos os períodos cadastrados.`
                  : data.costs?.state === "forbidden"
                    ? "Seu perfil não possui acesso ao agregado financeiro."
                    : "Agregado financeiro indisponível."}
              </p>
            </CursorCard>
            <CursorCard className="p-5 sm:p-6">
              <h3 className="text-label-sm uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Custo por voto
              </h3>
              <p className="mt-2 font-display text-headline-lg tabular-nums text-light-secondary dark:text-dark-secondary">
                {costAvailable ? money(data.costs?.costPerVoteCents) : "—"}
              </p>
              <p className="mt-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Valor das despesas registradas ÷ votos confirmados no turno selecionado.
              </p>
            </CursorCard>
          </div>
          <GlassPanel className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-label-sm uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Presença no território · {uf}
                </p>
                <h2 className="mt-1 font-headline text-title-lg">Regiões com mais votos</h2>
              </div>
              <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Recorte por {uf === "DF" ? "RA" : "município"} · Fonte: TSE
              </p>
            </div>
            <div className="mt-5 flex flex-col gap-3">
              {top.map((row) => (
                <div key={row.name}>
                  <div className="mb-1 flex justify-between gap-3 text-label-sm">
                    <span className="uppercase">{row.name}</span>
                    <strong className="shrink-0 tabular-nums">{count(row.votes)} votos</strong>
                  </div>
                  <div className={styles.bar}>
                    <div
                      className={styles.fill}
                      style={{ width: `${Math.max(0, (row.votes / maxVotes) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
              {territoryLoading && !territory && (
                <div role="status" className="space-y-3">
                  <span className="sr-only">Consultando distribuição territorial</span>
                  {[1, 2, 3].map(row => <div key={row} aria-hidden="true" className="skeleton-shimmer h-7 rounded motion-reduce:animate-none" />)}
                </div>
              )}
              {territoryError && top.length > 0 && (
                <p role="status" className="text-label-sm">Falha ao atualizar a distribuição. Exibindo a última consulta.</p>
              )}
              {!territoryLoading && !top.length && (
                <p
                  role="status"
                  className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Distribuição territorial indisponível neste recorte.
                </p>
              )}
            </div>
            {territory?.state === "partial" && (
              <p role="status" className="mt-4 text-body-sm">
                Cobertura parcial. Os locais confirmados não substituem a votação total oficial.
              </p>
            )}
          </GlassPanel>
          <GlassPanel className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <MapPin className="mt-1 h-4 w-4 text-light-primary dark:text-dark-primary" />
                <div>
                  <h2 className="font-headline text-title-lg">
                    Votos por {uf === "DF" ? "Região Administrativa" : "município"}
                  </h2>
                  <p className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Distribuição detalhada{" "}
                    {uf === "DF" ? "no Distrito Federal" : `nos municípios de ${uf}`}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className={button}
                disabled={territoryLoading}
                onClick={onTerritory}
              >
                <RefreshCw className={`h-4 w-4 ${territoryLoading ? "animate-spin" : ""}`} />
                {territoryLoading ? "Consultando..." : "Consultar distribuição"}
              </button>
            </div>
            {!!rows.length && (
              <>
                <label className="relative mt-4 block max-w-sm">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-light-outline" />
                  <span className="sr-only">Filtrar locais da votação</span>
                  <input
                    aria-label="Filtrar locais da votação"
                    placeholder={`Buscar ${uf === "DF" ? "Região Administrativa" : "município"}`}
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setVisibleCount(9);
                    }}
                    className="w-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 py-2 pl-9 pr-3 text-body-sm"
                  />
                </label>
                <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {filtered.slice(0, visibleCount).map((row) => (
                    <div
                      key={row.name}
                      className="flex items-center justify-between gap-3 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 px-3 py-2"
                    >
                      <span className="text-label-sm uppercase">{row.name}</span>
                      <strong className="shrink-0 text-body-sm tabular-nums">
                        {count(row.votes)}
                      </strong>
                    </div>
                  ))}
                </div>
                {!filtered.length && (
                  <p className="mt-3 text-body-sm">Nenhum local corresponde à busca.</p>
                )}
                {filtered.length > visibleCount && (
                  <button
                    type="button"
                    className={`${button} mt-4`}
                    onClick={() => setVisibleCount(count => count + 24)}
                  >
                    Mostrar mais locais
                  </button>
                )}
              </>
            )}
            {territory && (
              <p className="mt-4 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {rows.length} de {territory.total ?? 0} locais confirmados.
                {territory.state === "partial" ? " Cobertura parcial." : ""}
                {territory.unmapped
                  ? ` ${count(territory.unmapped)} votos sem associação a uma RA.`
                  : ""}{" "}
                {territory.source && (
                  <a href={territory.source} target="_blank" rel="noreferrer" className="underline">
                    Fonte da distribuição
                  </a>
                )}
              </p>
            )}
          </GlassPanel>
          <MyResultSocial
            key={`${data.binding?.year}-${data.binding?.sequence}`}
            year={data.binding!.year}
            initial={data.instagram}
          />
          <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {data.checkedAt
              ? `Consultado em ${new Date(data.checkedAt).toLocaleString("pt-BR")}. `
              : ""}
            {data.election?.sourceUpdatedAt
              ? `Fonte atualizada em ${data.election.sourceUpdatedAt}. `
              : ""}
            {data.election?.source && (
              <a href={data.election.source} target="_blank" rel="noreferrer" className="underline">
                Dados de origem no TSE
              </a>
            )}
          </p>
        </>
      )}
    </div>
  );
}
