import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { requestAmendments } from "./amendments-client";
import type { SearchResult, Unified, Settings, State } from "./amendments-types";
import { readAmendmentsSnapshot, summarizeAmendments } from "./amendments-snapshot";
import type { AmendmentProposalCache } from "./use-amendment-proposals";
import { AmendmentResultCard } from "./amendment-result-card";
import { reportMoney, reportSources } from "./amendment-report-projection";
import { collectiveCards, type CollectiveSnapshot } from "./amendments-collective-projection";
import { AmendmentsSiopSettings, siopActivationLabel } from "./amendments-siop-settings";
import { AmendmentsMap } from "./amendments-map";
import {
  cachedAmendmentsRead,
  clearAmendmentsCache,
  peekAmendmentsCache,
} from "./amendments-dashboard-cache";
import "./amendments-dashboard.css";

type Context = { name: string; years: number[] };
type Snapshot = { rows: Unified[]; result: SearchResult; scope: string };
const tone = (color: string) => ({ "--tone": `var(--${color})` }) as CSSProperties;
const compactMoney = (value: number | null) =>
  value === null
    ? "Não informado"
    : new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL",
        notation: "compact",
        maximumFractionDigits: 2,
      }).format(value);
const stamp = (value: number | string | null | undefined) =>
  value ? new Date(value).toLocaleString("pt-BR") : "Não informado";
const sourceState: Record<string, string> = {
  ok: "Coleta concluída",
  partial: "Parcial",
  error: "Indisponível",
  not_configured: "Não ativado",
  not_connected: "Não conectado",
  not_linked: "Sem vínculo",
  refreshing: "Em atualização",
  pending: "Pendente",
};

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <span className={`loading-skeleton${className ? ` ${className}` : ""}`} aria-hidden="true" />
  );
}

function AmendmentCardSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <article className="amendment-card amendment-card-skeleton" aria-hidden="true">
      <div className="amendment-main">
        <div className="amendment-top">
          <div className="skeleton-copy">
            <Skeleton className="line eyebrow-line" />
            <Skeleton className="line title-line" />
            <Skeleton className="line meta-line" />
            <Skeleton className="line meta-line short" />
          </div>
          <div className="amendment-values">
            {Array.from({ length: compact ? 3 : 6 }, (_, index) => (
              <div className="amendment-value" key={index}>
                <Skeleton className="line metric-label-line" />
                <Skeleton className="line metric-value-line" />
              </div>
            ))}
          </div>
        </div>
        <Skeleton className="line narrative-line" />
        <Skeleton className="line narrative-line short" />
      </div>
      <div className="amendment-details skeleton-details">
        <Skeleton className="line detail-line" />
      </div>
    </article>
  );
}

export function AmendmentsDashboard({
  tenantId,
  defaultName,
  cacheUserId,
}: {
  tenantId: string;
  defaultName: string;
  cacheUserId?: string;
}) {
  const cacheOwner = cacheUserId || "preview";
  const tenantCacheScope = [cacheOwner, tenantId] as const;
  const cachedContext = peekAmendmentsCache<Context>("context", tenantCacheScope);
  const initialYear = cachedContext?.years[0] ?? null;
  const cachedSnapshot = initialYear
    ? peekAmendmentsCache<Omit<Snapshot, "scope">>("snapshot", [...tenantCacheScope, initialYear])
    : undefined;
  const cachedSettings = peekAmendmentsCache<State>("state", tenantCacheScope);
  const [sourceSettings, setSourceSettings] = useState<Settings | null | undefined>(
    cachedSettings?.settings,
  );
  const [type, setType] = useState("RP6"),
    [collective, setCollective] = useState<CollectiveSnapshot | null>(null),
    [collectiveBusy, setCollectiveBusy] = useState(false),
    [collectiveError, setCollectiveError] = useState("");
  const [context, setContext] = useState<Context | null>(cachedContext || null),
    [year, setYear] = useState<number | null>(initialYear);
  const [snapshotState, setSnapshot] = useState<Snapshot | null>(
      cachedSnapshot
        ? { ...cachedSnapshot, scope: JSON.stringify([tenantId, initialYear, 0]) }
        : null,
    ),
    [loading, setLoading] = useState(!cachedSnapshot),
    [error, setError] = useState("");
  const [revision, setRevision] = useState(0),
    [query, setQuery] = useState(""),
    [onlyPaid, setOnlyPaid] = useState(false),
    [page, setPage] = useState(1),
    [filtersOpen, setFiltersOpen] = useState(false);
  const filters = useRef<HTMLDetailsElement>(null);
  const scope = JSON.stringify([tenantId, year, revision]);
  const snapshot = snapshotState?.scope === scope ? snapshotState : null;
  const proposalScope = JSON.stringify([
    tenantId,
    year,
    revision,
    snapshot?.result.contentHash,
    snapshot?.result.generatedAt,
  ]);
  const proposalCache = useMemo<AmendmentProposalCache>(
    () => ({ scope: [cacheOwner, tenantId, proposalScope] }),
    [cacheOwner, tenantId, proposalScope],
  );
  useEffect(() => {
    let active = true;
    void cachedAmendmentsRead("context", [cacheOwner, tenantId], async () => {
      const { data } = await requestAmendments<Context>(tenantId, "context");
      return data;
    })
      .then((data) => {
        if (active) {
          setContext(data);
          setYear(data.years[0] ?? null);
          if (!data.years.length) {
            setError("Nenhum exercício autorizado disponível.");
            setLoading(false);
          }
        }
      })
      .catch((reason) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : "Não foi possível carregar os exercícios.",
          );
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [cacheOwner, tenantId]);
  useEffect(() => {
    if (!year) return;
    let active = true;
    const snapshotCacheScope = [cacheOwner, tenantId, year] as const;
    const immediate = peekAmendmentsCache<Omit<Snapshot, "scope">>("snapshot", snapshotCacheScope);
    setSnapshot(immediate ? { ...immediate, scope } : null);
    setLoading(!immediate);
    setError("");
    setPage(1);
    setQuery("");
    setOnlyPaid(false);
    void cachedAmendmentsRead(
      "snapshot",
      snapshotCacheScope,
      () =>
        readAmendmentsSnapshot(year, async (page) => {
          const { data } = await requestAmendments<SearchResult>(tenantId, "unifiedSearch", {
            dashboard: true,
            filter: { year, page, onlyPaid: false, programKey: "all" },
          });
          return data;
        }),
      { keep: (data) => data.result.cacheStatus !== "miss" },
    )
      .then((data) => {
        if (active) setSnapshot({ ...data, scope });
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Retrato indisponível.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cacheOwner, tenantId, year, revision]);
  useEffect(() => {
    if (!year || type === "RP6") return;
    let active = true;
    const collectiveCacheScope = [cacheOwner, tenantId, year] as const;
    const immediate = peekAmendmentsCache<CollectiveSnapshot>("collective", collectiveCacheScope);
    setCollective(immediate || null);
    setCollectiveBusy(!immediate);
    setCollectiveError("");
    void cachedAmendmentsRead("collective", collectiveCacheScope, async () => {
      const { data } = await requestAmendments<CollectiveSnapshot>(tenantId, "collectiveSearch", {
        filter: { year },
      });
      return data;
    })
      .then((data) => {
        if (active) setCollective(data);
      })
      .catch((reason) => {
        if (active)
          setCollectiveError(
            reason instanceof Error ? reason.message : "Consulta coletiva indisponível.",
          );
      })
      .finally(() => {
        if (active) setCollectiveBusy(false);
      });
    return () => {
      active = false;
    };
  }, [cacheOwner, tenantId, year, type, revision]);
  const ready = !!snapshot && !loading && !error && snapshot.result.cacheStatus !== "miss";
  const listingReady =
    type === "RP6" ? ready : type === "all" ? ready || !!collective : !!collective;
  const metrics = useMemo(() => summarizeAmendments(snapshot?.rows || []), [snapshot]);
  const metric = (key: string) => metrics.find((item) => item.key === key)!;
  const visible = useMemo(() => {
    const search = query.trim().toLocaleLowerCase("pt-BR");
    const rows =
      type === "RP6"
        ? snapshot?.rows || []
        : collective
          ? collectiveCards(collective, year!).filter(
              (row) => type === "all" || row.essential.rp === type,
            )
          : [];
    const selected = type === "all" ? [...(snapshot?.rows || []), ...rows] : rows;
    return selected.filter(
      (row) =>
        (!onlyPaid ||
          (row.financial?.metrics.paid.coverage === "confirmed" &&
            (row.financial.metrics.paid.amount ?? 0) > 0)) &&
        (!search ||
          [
            row.amendment,
            ...(row.programIdentities || []).flatMap((item) => [item.code, item.name]),
            ...row.rows.flatMap((record) => [
              record.actionCode,
              record.actionName,
              record.budgetProgramName,
              record.beneficiary,
            ]),
          ]
            .filter(Boolean)
            .join(" ")
            .toLocaleLowerCase("pt-BR")
            .includes(search)),
    );
  }, [snapshot, query, onlyPaid, type, collective, year]);
  const totalPages = Math.max(1, Math.ceil(visible.length / 20)),
    current = Math.min(page, totalPages);
  const maximum = Math.max(1, ...metrics.map((item) => item.amount ?? 0));
  const pending = snapshot?.rows.filter(
    (row) =>
      row.financial?.metrics.withoutCommitment.coverage === "confirmed" &&
      (row.financial.metrics.withoutCommitment.amount ?? 0) > 0,
  ).length;
  const conflicts = snapshot?.rows.filter(
    (row) =>
      row.conflicts?.length ||
      Object.values(row.financial?.metrics || {}).some((item) => item.coverage === "conflict"),
  ).length;
  const partial = snapshot?.rows.filter(
    (row) =>
      !row.financial ||
      Object.values(row.financial.metrics).some((item) => item.coverage !== "confirmed"),
  ).length;
  const coverage = (key: string) =>
    ready ? `${metric(key).covered}/${metric(key).total} confirmadas` : "Cobertura indisponível";
  const sources = snapshot?.result.sources || [];
  const sourceIds = [
    ...new Set([
      "transparencia",
      "transferegov",
      "parcerias",
      "siop",
      "investsus-fns",
      ...sources.map((source) => source.source),
    ]),
  ];
  return (
    <div className="amendments-prototype" data-loaded={ready} aria-busy={loading || collectiveBusy}>
      <header className="topbar">
        <div className="topbar-copy">
          <p>Dashboard estratégico</p>
          <strong>Emendas parlamentares</strong>
        </div>
        <div className="filters">
          <select
            className="filter"
            aria-label="Exercício"
            value={year ?? ""}
            disabled={!context?.years.length}
            onChange={(event) => setYear(Number(event.target.value))}
          >
            <option value="" disabled>
              Carregando exercícios…
            </option>
            {context?.years.map((value) => (
              <option key={value} value={value}>
                Exercício {value}
              </option>
            ))}
          </select>
          <select
            className="filter"
            aria-label="Tipo de emenda"
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              setPage(1);
            }}
          >
            <option value="RP6">Individuais · RP6</option>
            <option value="all">Todos os tipos</option>
            <option value="RP7">Bancada · RP7</option>
            <option value="RP8">Comissão · RP8</option>
            <option value="RP9">Relator · RP9</option>
            <option value="RP3">Programação · RP3</option>
            <option value="RP5">Programação · RP5</option>
          </select>
          <button
            className="ghost-button"
            type="button"
            onClick={() => {
              setFiltersOpen(true);
              filters.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
          >
            Filtros avançados
          </button>
        </div>
      </header>
      <AmendmentsSiopSettings
        key={tenantId}
        tenantId={tenantId}
        cacheUserId={cacheUserId}
        year={year}
        onSettings={setSourceSettings}
        onChanged={() => {
          if (year) {
            clearAmendmentsCache("snapshot", [cacheOwner, tenantId, year]);
            clearAmendmentsCache("collective", [cacheOwner, tenantId, year]);
          }
          setRevision((value) => value + 1);
        }}
      />
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow">Neural intelligence layer</p>
          <h1 id="hero-title">Inteligência de Emendas</h1>
          <p>
            Uma leitura conectada do orçamento à execução, com rastreabilidade das fontes e atenção
            às movimentações mais relevantes.
          </p>
          <div className="hero-status">
            <span className={`chip${ready ? " success" : ""}`}>
              {ready && <span className="pulse" />}
              {ready
                ? "Retrato armazenado"
                : loading
                  ? "Carregando retrato"
                  : "Retrato indisponível"}
            </span>
            <span className="chip" title={stamp(snapshot?.result.generatedAt)}>
              {ready
                ? `Coleta: ${snapshot?.result.generatedAt ? new Date(snapshot.result.generatedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "Não informada"}`
                : "Atualização não informada"}
            </span>
            <span className="chip warning">
              {ready
                ? snapshot?.result.partial || snapshot?.result.stale
                  ? "Cobertura parcial ou desatualizada"
                  : "Cobertura por indicador"
                : "Aguardando fontes"}
            </span>
          </div>
        </div>
        <NeuralMap />
      </section>
      <p className="demo-note">
        {context?.name || defaultName} · {year || "…"} · Todas as emendas individuais armazenadas do
        tenant. Valores coletivos não integram este escopo.
      </p>
      {error && (
        <p role="alert" className="reference-note error-state">
          {error}
        </p>
      )}
      {snapshot?.result.cacheStatus === "miss" && (
        <p role="status" className="reference-note">
          Ainda não há coleta armazenada para este exercício.
        </p>
      )}
      <section className="kpis" aria-label="Indicadores do exercício">
        {metrics.slice(0, 4).map((item, index) => (
          <article
            key={item.key}
            className="card kpi"
            style={tone(["primary", "violet", "success", "warning"][index])}
          >
            <div className="kpi-label">
              <span>{item.label}</span>
              <span title="Percentual não publicado">—</span>
            </div>
            {loading ? (
              <Skeleton className="line kpi-value-skeleton" />
            ) : (
              <p
                title={reportMoney(ready ? item.amount : null)}
                className={`kpi-value${!ready || item.amount === null ? " unavailable" : ""}`}
              >
                {ready ? compactMoney(item.amount) : "Não informado"}
              </p>
            )}
            <div className="kpi-foot">
              {loading ? (
                <Skeleton className="line foot-line" />
              ) : (
                <span>{coverage(item.key)}</span>
              )}
              <span
                className="spark unavailable"
                role="img"
                aria-label="Série histórica indisponível"
                title="Série histórica indisponível"
              />
            </div>
          </article>
        ))}
      </section>
      <section className="dashboard-grid">
        <article className="card panel">
          <header className="panel-head">
            <div>
              <h2>Fluxo de execução financeira</h2>
              <p>Valores confirmados por etapa · coberturas independentes</p>
            </div>
            <span className="coverage">
              {loading ? (
                <Skeleton className="line coverage-line" />
              ) : ready ? (
                `${snapshot.rows.length} emendas`
              ) : (
                "Sem retrato"
              )}
            </span>
          </header>
          <div className="funnel" aria-label="Etapas financeiras, sem somar valores entre etapas">
            {["budget", "indications", "proposals", "committed", "paid"].map((key) => {
              const item = metric(key),
                known = ready && item.amount !== null;
              return (
                <div key={key} className="funnel-stage">
                  <div
                    className={`funnel-bar${!known ? " unavailable" : ""}`}
                    style={
                      {
                        "--height": known
                          ? `${Math.max(5, (item.amount! / maximum) * 100)}%`
                          : "20%",
                      } as CSSProperties
                    }
                    title={known ? reportMoney(item.amount) : "Não informado"}
                  >
                    <strong>
                      {loading ? (
                        <Skeleton className="line funnel-value-line" />
                      ) : known ? (
                        compactMoney(item.amount)
                      ) : (
                        "—"
                      )}
                    </strong>
                  </div>
                  <span>
                    {
                      {
                        budget: "Dotação",
                        indications: "Indicações",
                        proposals: "Propostas",
                        committed: "Empenhado",
                        paid: "Pago",
                      }[key]
                    }
                  </span>
                  <small>
                    {loading ? (
                      <Skeleton className="line funnel-foot-line" />
                    ) : known ? (
                      `${item.covered}/${item.total} confirmadas`
                    ) : (
                      "Não informado"
                    )}
                  </small>
                </div>
              );
            })}
          </div>
        </article>
        <article className="card panel">
          <header className="panel-head">
            <div>
              <h2>Saúde das fontes</h2>
              <p>Cobertura e atualização do retrato</p>
            </div>
          </header>
          <div className="source-list">
            {sourceIds.map((id) => {
              const source = sources.find((item) => item.source === id);
              const activation =
                id === "siop" ? siopActivationLabel(sourceSettings, source?.status) : null;
              return (
                <div
                  className="source-row"
                  key={id}
                  title={
                    source
                      ? `Último retrato: ${source.message} · Posição: ${stamp(source.sourcePublishedAt)} · Último sucesso: ${stamp(source.successAt)}`
                      : "Fonte não informada no retrato"
                  }
                >
                  <span className="source-name">{reportSources[id] || id}</span>
                  {loading ? (
                    <Skeleton className="line source-state-line" />
                  ) : (
                    <span
                      className={`source-state${source?.status !== "ok" || activation ? " partial" : ""}`}
                    >
                      {activation ||
                        (source ? sourceState[source.status] || "Não informado" : "Não informado")}
                    </span>
                  )}
                  <div
                    className={
                      loading ? "loading-skeleton source-track-skeleton" : "track unavailable"
                    }
                    title="Percentual de cobertura da fonte não publicado"
                  />
                </div>
              );
            })}
          </div>
        </article>
      </section>
      <section className="card consultation" aria-labelledby="consultation-title">
        <header className="consultation-head">
          <div>
            <p className="eyebrow">Consulta detalhada</p>
            <h2 id="consultation-title">Emenda por emenda</h2>
            <p>
              Classificação e programa, valores da emenda, leitura contextual e propostas e
              beneficiários publicados nas fontes.
            </p>
          </div>
          <span className="result-count">
            {loading ? (
              <Skeleton className="line result-count-line" />
            ) : listingReady ? (
              `${visible.length} emendas na consulta`
            ) : (
              "Aguardando retrato"
            )}
          </span>
        </header>
        <div className="rp-summary" aria-label="Resumo do exercício completo">
          <div className="rp-title">
            <strong>RP6 · Individuais</strong>
            <small>Exercício {year || "…"} · escopo completo</small>
          </div>
          {["budget", "committed", "paid", "withoutCommitment"].map((key) => (
            <div
              key={key}
              className={`rp-metric${key === "withoutCommitment" ? " attention" : ""}`}
              title={coverage(key)}
            >
              <span>{metric(key).label}</span>
              <strong>
                {loading ? (
                  <Skeleton className="line rp-value-line" />
                ) : ready ? (
                  compactMoney(metric(key).amount)
                ) : (
                  "Não informado"
                )}
              </strong>
            </div>
          ))}
        </div>
        <details
          className="consultation-filters"
          ref={filters}
          open={filtersOpen}
          onToggle={(event) => setFiltersOpen(event.currentTarget.open)}
        >
          <summary>Filtros da consulta</summary>
          <div className="filters">
            <input
              className="filter"
              type="search"
              aria-label="Buscar emendas"
              value={query}
              placeholder="Emenda, programa ou destinação"
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
            <select
              className="filter"
              aria-label="Pagamentos"
              value={onlyPaid ? "paid" : "all"}
              onChange={(event) => {
                setOnlyPaid(event.target.value === "paid");
                setPage(1);
              }}
            >
              <option value="all">Todos os pagamentos</option>
              <option value="paid">Com valor pago confirmado</option>
            </select>
            <button
              type="button"
              className="ghost-button"
              disabled={loading || !year}
              onClick={() => {
                if (year) {
                  clearAmendmentsCache("snapshot", [cacheOwner, tenantId, year]);
                  clearAmendmentsCache("collective", [cacheOwner, tenantId, year]);
                }
                setRevision((value) => value + 1);
              }}
            >
              Atualizar retrato
            </button>
          </div>
        </details>
        <AmendmentsMap rows={visible} loading={loading || collectiveBusy} />
        {(loading || collectiveBusy) && (
          <p className="sr-only" role="status">
            {collectiveBusy
              ? "Consultando vínculos coletivos nas fontes oficiais…"
              : "Carregando todas as páginas do exercício…"}
          </p>
        )}
        {loading && (
          <div className="amendment-skeleton-list" data-loading-skeleton="amendments">
            <AmendmentCardSkeleton />
            <AmendmentCardSkeleton compact />
          </div>
        )}
        {type !== "RP6" && (
          <p className="reference-note">
            Vínculos coletivos sem atribuição pessoal. Valores institucionais e observações por
            fonte ficam na expansão; não integram os indicadores RP6.
            {collective?.partial ? " Consulta coletiva parcial." : ""}
          </p>
        )}
        {collectiveError && type !== "RP6" && (
          <p role="alert" className="reference-note error-state">
            {collectiveError}
          </p>
        )}
        {listingReady &&
          visible
            .slice((current - 1) * 20, current * 20)
            .map((row, index) => (
              <AmendmentResultCard
                key={`${proposalScope}:${row.amendment}`}
                row={row}
                initiallyExpanded={index === 0}
                tenantId={row.essential.rp === "RP6" ? tenantId : undefined}
                proposalCache={proposalCache}
              />
            ))}
        {!loading && collectiveBusy && <AmendmentCardSkeleton compact />}
        {listingReady &&
          !collectiveBusy &&
          (type === "RP6" || !collectiveError) &&
          !visible.length && (
            <p className="reference-note">
              Nenhuma emenda encontrada neste retrato para os filtros selecionados.
            </p>
          )}
        {listingReady && totalPages > 1 && (
          <nav className="pagination" aria-label="Páginas de emendas">
            <button
              className="ghost-button"
              disabled={current <= 1}
              onClick={() => setPage(current - 1)}
            >
              Anterior
            </button>
            <span>
              Página {current} de {totalPages}
            </span>
            <button
              className="ghost-button"
              disabled={current >= totalPages}
              onClick={() => setPage(current + 1)}
            >
              Próxima
            </button>
          </nav>
        )}
        <p className="reference-note">
          Totais independem dos filtros e da página. Cobertura parcial soma somente valores
          confirmados; ausência não é zero. Registros entre fontes e etapas não são somados.
          Pagamento publicado não confirma crédito em conta.
        </p>
      </section>
      <section className="bottom-grid">
        <article className="card panel">
          <header className="panel-head">
            <div>
              <h2>Radar de atenção</h2>
              <p>Situações do retrato, sem presumir irregularidade</p>
            </div>
          </header>
          <div className="attention-list">
            {[
              [
                "warning",
                "!",
                "Dotação confirmada sem empenho",
                "Emendas com saldo confirmado ainda sem compromisso",
                metric("withoutCommitment").covered ? pending : "—",
              ],
              [
                "danger",
                "×",
                "Conflitos entre registros",
                "Emendas com divergências publicadas",
                conflicts,
              ],
              [
                "violet",
                "◌",
                "Cobertura financeira incompleta",
                "Emendas com indicadores sem confirmação completa",
                partial,
              ],
            ].map(([color, icon, title, description, count]) => (
              <div className="attention-item" key={String(title)} style={tone(String(color))}>
                <span className="attention-icon" aria-hidden="true">
                  {icon}
                </span>
                <div>
                  <strong>{title}</strong>
                  <small>{description}</small>
                </div>
                <span className="attention-count">{ready ? count : "—"}</span>
              </div>
            ))}
          </div>
        </article>
        <article className="card panel orbital" aria-label="Emendas no exercício">
          <div className="orbit" aria-hidden="true" />
          <div className="orbit two" aria-hidden="true" />
          <div className="orbital-core">
            <div>
              <strong>{ready ? snapshot.rows.length : "—"}</strong>
              <small>
                EMENDAS
                <br />
                CONECTADAS
              </small>
            </div>
          </div>
        </article>
      </section>
    </div>
  );
}

function NeuralMap() {
  return (
    <svg className="neural-map" viewBox="0 0 650 300" aria-hidden="true">
      <defs>
        <linearGradient id="neural-line" x1="0" x2="1">
          <stop stopColor="#729afa" stopOpacity=".05" />
          <stop offset=".55" stopColor="#a6c5ff" stopOpacity=".55" />
          <stop offset="1" stopColor="#a78bfa" stopOpacity=".12" />
        </linearGradient>
      </defs>
      <path d="M77 247C190 226 190 90 303 92S427 226 585 151" />
      <path d="M75 104C189 118 229 202 345 177S455 54 599 83" />
      {[
        [148, 60, 212, 220],
        [148, 60, 355, 46],
        [212, 220, 430, 240],
        [355, 46, 510, 132],
        [345, 177, 510, 132],
        [510, 132, 585, 151],
      ].map(([x1, y1, x2, y2], i) => (
        <line key={i} {...{ x1, y1, x2, y2 }} />
      ))}
      {[
        [77, 247, 5],
        [75, 104, 4],
        [148, 60, 6],
        [212, 220, 5],
        [345, 177, 8],
        [303, 92, 5],
        [355, 46, 4],
        [430, 240, 5],
        [510, 132, 7],
        [585, 151, 4],
        [599, 83, 5],
      ].map(([cx, cy, r], i) => (
        <circle
          key={i}
          {...{ cx, cy, r }}
          className={i === 4 ? "core" : i % 2 ? "node-a" : "node-b"}
        />
      ))}
    </svg>
  );
}
