"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  TrendingUp,
  Wallet,
  Search,
  Filter,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Building2,
  FileCheck2,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  RefreshCw,
  Info,
  History,
  FileEdit,
  X,
  ExternalLink,
} from "lucide-react";
import { EMENDAS_DATA, EmendaItem, PROGRAMAS_DATA, formatBRL } from "@/lib/mockData";
import {
  bandColors,
  bandLabels,
  budgetLabels,
  coverageText,
  getBudgetSnapshot,
  money,
  percent,
  shortCode,
  type BandKey,
  type BudgetMetric,
} from "@/lib/budgetDashboardData";
import { useMandato } from "@/components/MandatoProvider";
import { Badge, CursorCard, GlassPanel, Modal, PageHeader } from "@/components/ui/SpatialPrimitives";

export function DashboardExecutivoView() {
  const {
    fiscalYear,
    selectedOrganKey,
    setSelectedOrganKey,
    snapshotTimestamp,
  } = useMandato();

  const yearNum = Number(fiscalYear) || 2026;
  const { response: data, position } = React.useMemo(
    () => getBudgetSnapshot(yearNum, snapshotTimestamp),
    [yearNum, snapshotTimestamp]
  );

  const summary = data.executiveSummary;
  const metrics = summary.metrics;
  const extensions = summary.extensions;
  const metricByKey = (key: BudgetMetric["key"]) =>
    metrics.find((item) => item.key === key);

  const selectedOrg = React.useMemo(
    () => summary.ministries.organs.find((item) => item.key === selectedOrganKey),
    [summary, selectedOrganKey]
  );

  const budgetAmount = metricByKey("budget")?.amount ?? 1;
  const committedAmount = metricByKey("committed")?.amount ?? 0;
  const paidAmount = metricByKey("paid")?.amount ?? 0;
  const retentionPct = Math.max(
    0,
    (((committedAmount - paidAmount) / Math.max(1, budgetAmount)) * 100)
  );

  const stages = [
    { key: "budget" as const, label: "Autorizado (LOA)", bar: "bg-light-outline dark:bg-dark-outline" },
    { key: "indications" as const, label: "Indicações Formalizadas", bar: "bg-light-tertiary dark:bg-dark-tertiary" },
    { key: "committed" as const, label: "Empenhado", bar: "prime-gradient" },
    { key: "paid" as const, label: "Pago / Liquidado", bar: "bg-light-secondary dark:bg-dark-secondary" },
  ];

  // Distribuição por órgão (SIOP): filtra ao selecionar um órgão específico ou exibe os top 4
  const visibleOrgans = selectedOrg
    ? [selectedOrg]
    : summary.ministries.organs.slice(0, 4);
  const totalOrgansPaid = Math.max(
    1,
    summary.ministries.organs.reduce(
      (acc, org) => acc + (org.metrics.find((m) => m.key === "paid")?.amount ?? 0),
      0
    )
  );
  const organStrokeDots = [
    { stroke: "text-light-secondary dark:text-dark-secondary", dot: "bg-light-secondary dark:bg-dark-secondary" },
    { stroke: "text-light-primary dark:text-dark-primary", dot: "prime-gradient" },
    { stroke: "text-light-tertiary dark:text-dark-tertiary", dot: "bg-light-tertiary dark:bg-dark-tertiary" },
    { stroke: "text-light-outline dark:text-dark-outline", dot: "bg-light-outline dark:bg-dark-outline" },
  ];

  // Escala única: Dotação, Empenhado e Pago (5 principais emendas no recorte ou no exercício)
  const comparisonKeys: ("budget" | "committed" | "paid")[] = ["budget", "committed", "paid"];
  const visibleAssignments = React.useMemo(() => {
    const base =
      selectedOrganKey === "all"
        ? summary.bands.assignments
        : summary.bands.assignments.filter((a) => a.organKey === selectedOrganKey);
    return base.slice(0, 5);
  }, [summary.bands.assignments, selectedOrganKey]);

  const comparisonScale = Math.max(
    1,
    ...comparisonKeys.flatMap(
      (key) =>
        metricByKey(key)
          ?.contributions.filter((c) =>
            visibleAssignments.some((a) => a.amendment === c.amendment)
          )
          .map((item) =>
            item.coverage === "confirmed" || item.coverage === "partial"
              ? Math.max(0, item.amount ?? 0)
              : 0
          ) ?? []
    )
  );

  // Curva temporal dinâmica a partir das séries C05
  const temporalPoints = extensions.temporalExecution.series;
  const toSvgPoints = (getter: (p: (typeof temporalPoints)[number]) => number | null) =>
    temporalPoints
      .map((p, idx) => {
        const val = getter(p) ?? 0;
        const x = Math.round((idx / Math.max(1, temporalPoints.length - 1)) * 420);
        const y = Math.round(120 - (Math.min(100, Math.max(0, val)) / 100) * 95);
        return `${x},${y}`;
      })
      .join(" ");

  const formattedPortraitTime = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(data.generatedAt);

  return (
    <div className="flex flex-col gap-gutter-lg min-w-0">
      {/* BANNER DE COBERTURA PARCIAL / DESATUALIZADA */}
      {(data.partial || data.stale || !summary.scopeComplete) && (
        <div
          role="status"
          className="rounded-lg bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-xl atomic-border px-gutter-md py-3 flex items-center gap-2.5 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant shadow-soft-btn"
        >
          <Info className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" />
          <span>
            A cobertura do retrato é parcial ou desatualizada. Ausência de informação não equivale a zero.
          </span>
        </div>
      )}

      {/* SEÇÃO 1: POSIÇÃO NA CÂMARA & CENÁRIO PREDITIVO */}
      <section
        className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch"
        aria-label="Posição parlamentar e cenário"
      >
        <CursorCard className="lg:col-span-7 p-gutter-lg flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">
                Benchmark Parlamentar ({fiscalYear})
              </span>
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface mt-0.5">
                Posição na Câmara dos Deputados
              </h2>
            </div>
            <Badge tone={position.status === "available" ? "tertiary" : "neutral"}>
              {position.status === "available" ? "Posição publicada" : "Posição indisponível"}
            </Badge>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex flex-col gap-0.5">
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Classificação
              </span>
              <span className="font-display text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {position.status === "available" ? (
                  <>
                    {position.rank}º{" "}
                    <span className="text-body-sm font-normal text-light-outline dark:text-dark-outline">
                      de {position.totalDeputies}
                    </span>
                  </>
                ) : (
                  "Indisponível"
                )}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Cota Paga
              </span>
              <span className="font-display text-headline-md text-light-secondary dark:text-dark-secondary tabular-nums">
                {position.status === "available" ? percent(position.paidPercentage) : "Indisponível"}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Média da Casa
              </span>
              <span className="font-display text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {percent(position.houseAveragePercentage)}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Média da Bancada
              </span>
              <span className="font-display text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {percent(position.stateAveragePercentage)}
              </span>
            </div>
          </div>
        </CursorCard>

        <CursorCard className="lg:col-span-5 p-gutter-lg flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-label-sm uppercase text-light-secondary dark:text-dark-secondary">
                Cenário Preditivo
              </span>
              <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface mt-0.5">
                {position.status === "available" && position.scenario
                  ? `Projeção simulada: ${position.scenario.rank}º lugar`
                  : "Projeção indisponível"}
              </h2>
            </div>
            <Badge tone={position.scenario ? "secondary" : "neutral"}>
              <TrendingUp className="w-3.5 h-3.5" />
              {position.scenario ? `Simulação • +${position.scenario.gain} pos.` : "Sem dados confirmados"}
            </Badge>
          </div>
          {position.status === "available" && position.scenario ? (
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
              Se os{" "}
              <strong className="text-light-primary dark:text-dark-primary tabular-nums">
                {money(position.committedAwaitingPayment)}
              </strong>{" "}
              empenhados e ainda não pagos fossem pagos, a posição simulada iria de{" "}
              {position.rank}º para {position.scenario.rank}º lugar. O cenário não prevê pagamento nem altera a posição publicada.
            </p>
          ) : (
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              A simulação só é exibida quando posição, empenho pendente e universo comparável estão confirmados.
            </p>
          )}
        </CursorCard>
      </section>

      {/* SEÇÃO 2: QUATRO CARDS MESTRES DE ORÇAMENTO */}
      <section
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch"
        aria-label="Indicadores orçamentários"
      >
        {[
          {
            key: "budget" as const,
            label: "Dotação Atual (LOA)",
            sub: `${summary.amendments} emendas • ${coverageText(metricByKey("budget")?.coverage)}`,
            tone: "neutral" as const,
            badgeText: "100%",
            amountClass: "text-light-on-surface dark:text-dark-on-surface",
            labelClass: "text-light-on-surface-variant dark:text-dark-on-surface-variant",
            showWallet: true,
          },
          {
            key: "indications" as const,
            label: "Indicações",
            sub: `${coverageText(metricByKey("indications")?.coverage)} • Formalizadas no SIOP`,
            tone: "tertiary" as const,
            badgeText: percent(
              extensions.budgetStageProgress.stages.find((s) => s.key === "indications")
                ?.ratePercent
            ),
            amountClass: "text-light-on-surface dark:text-dark-on-surface",
            labelClass: "text-light-on-surface-variant dark:text-dark-on-surface-variant",
            showWallet: false,
          },
          {
            key: "committed" as const,
            label: "Empenhado",
            sub: `${coverageText(metricByKey("committed")?.coverage)} • SIAFI / SIOP`,
            tone: "primary" as const,
            badgeText: percent(
              extensions.budgetStageProgress.stages.find((s) => s.key === "committed")
                ?.ratePercent
            ),
            amountClass: "text-light-primary dark:text-dark-primary",
            labelClass: "text-light-primary dark:text-dark-primary",
            showWallet: false,
          },
          {
            key: "paid" as const,
            label: "Pago / Liquidado",
            sub: `${coverageText(metricByKey("paid")?.coverage)} • Pagamento publicado`,
            tone: "secondary" as const,
            badgeText: percent(
              extensions.budgetStageProgress.stages.find((s) => s.key === "paid")
                ?.ratePercent
            ),
            amountClass: "text-light-secondary dark:text-dark-secondary",
            labelClass: "text-light-secondary dark:text-dark-secondary",
            showWallet: false,
          },
        ].map((card) => {
          const itemMetric = metricByKey(card.key);
          return (
            <CursorCard
              key={card.key}
              className="p-gutter-md flex flex-col justify-between gap-2 hover:-translate-y-0.5 transition-transform duration-state-change"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-label-sm uppercase ${card.labelClass}`}>
                  {card.label}
                </span>
                {card.showWallet ? (
                  <Wallet className="w-4 h-4 text-light-outline dark:text-dark-outline" />
                ) : (
                  <Badge tone={card.tone}>{card.badgeText}</Badge>
                )}
              </div>
              <div className={`font-display text-headline-md tabular-nums ${card.amountClass}`}>
                {money(itemMetric?.amount ?? null)}
              </div>
              <div className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {card.sub}
              </div>
            </CursorCard>
          );
        })}
      </section>

      {/* BARRA DE FILTRO DE ÓRGÃO ORÇAMENTÁRIO (SIOP) + TIMESTAMP DO RETRATO */}
      <div
        className="flex flex-wrap items-center justify-between gap-3"
        aria-label="Filtro de órgão orçamentário"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline mr-1">
            Órgão Orçamentário:
          </span>
          <button
            type="button"
            onClick={() => setSelectedOrganKey("all")}
            className={
              selectedOrganKey === "all"
                ? "px-3 py-1 rounded-full text-label-sm prime-gradient text-light-on-primary shadow-soft-btn cursor-pointer"
                : "px-3 py-1 rounded-full text-label-sm bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant cursor-pointer"
            }
          >
            Todos
          </button>
          {extensions.ministerialAxes.options.map((option) => {
            const active = selectedOrganKey === option.key;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => setSelectedOrganKey(option.key)}
                className={
                  active
                    ? "px-3 py-1 rounded-full text-label-sm prime-gradient text-light-on-primary shadow-soft-btn cursor-pointer"
                    : "px-3 py-1 rounded-full text-label-sm bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant cursor-pointer"
                }
              >
                {option.shortName}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-outline tabular-nums">
            Retrato {formattedPortraitTime}
          </span>
          <Link
            href="/consulta-emendas"
            className="text-label-sm text-light-primary dark:text-dark-primary hover:underline inline-flex items-center gap-1"
          >
            <span>Abrir consulta completa ({summary.amendments} emendas)</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* SEÇÃO 3: 4 GRÁFICOS ANALÍTICOS */}
      <section
        className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch"
        aria-label="Análises orçamentárias"
      >
        {/* CARD 1: FUNIL ORÇAMENTÁRIO */}
        <GlassPanel className="p-gutter-lg flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-title-md font-headline">Funil Orçamentário</h3>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Conversão escalonada da LOA até o pagamento
              </p>
            </div>
            <Badge tone="error">Retenção: {percent(retentionPct)}</Badge>
          </div>
          <div className="flex flex-col gap-3">
            {stages.map((stage) => {
              const value = metricByKey(stage.key);
              const progress = extensions.budgetStageProgress.stages.find(
                (item) => item.key === stage.key
              );
              const pctWidth =
                progress?.ratePercent === null || progress?.ratePercent === undefined
                  ? "0%"
                  : `${Math.min(100, Math.max(0, progress.ratePercent))}%`;
              return (
                <div key={stage.key} className="flex flex-col gap-1">
                  <div className="flex justify-between gap-2 text-body-sm">
                    <span>{stage.label}</span>
                    <strong className="font-semibold tabular-nums">
                      {money(value?.amount ?? null)}
                      {progress?.ratePercent !== null && progress?.ratePercent !== undefined
                        ? ` (${percent(progress.ratePercent)})`
                        : ""}
                    </strong>
                  </div>
                  <div className="h-3 w-full rounded-full bg-light-surface-variant dark:bg-dark-surface-variant overflow-hidden">
                    <div
                      className={`h-full rounded-full ${stage.bar}`}
                      style={{ width: pctWidth }}
                    />
                  </div>
                  <span className="text-label-sm text-light-outline dark:text-dark-outline">
                    {progress?.reason === "CALCULATED"
                      ? `Percentual sobre a dotação • ${coverageText(progress.coverage)}`
                      : coverageText(progress?.coverage)}
                  </span>
                </div>
              );
            })}
          </div>
        </GlassPanel>

        {/* CARD 2: EXECUÇÃO TEMPORAL */}
        <GlassPanel className="p-gutter-lg flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-title-md font-headline">Execução Temporal ({fiscalYear})</h3>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Curva acumulada comparativa (%) · Pago ÷ Dotação
              </p>
            </div>
            <div className="flex items-center gap-3 text-label-sm shrink-0">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full prime-gradient" />
                Mandato
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-light-secondary dark:bg-dark-secondary" />
                Bancada
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-light-outline" />
                Câmara
              </span>
            </div>
          </div>

          <svg
            viewBox="0 0 420 150"
            className="w-full h-36 overflow-visible"
            role="img"
            aria-label={`Curva de execução temporal ${fiscalYear}`}
          >
            <line
              x1="0"
              y1="30"
              x2="420"
              y2="30"
              stroke="currentColor"
              className="text-light-outline-variant dark:text-dark-outline-variant"
              strokeDasharray="3 3"
            />
            <line
              x1="0"
              y1="75"
              x2="420"
              y2="75"
              stroke="currentColor"
              className="text-light-outline-variant dark:text-dark-outline-variant"
              strokeDasharray="3 3"
            />
            <line
              x1="0"
              y1="120"
              x2="420"
              y2="120"
              stroke="currentColor"
              className="text-light-outline-variant dark:text-dark-outline-variant"
            />
            <polyline
              fill="none"
              stroke="currentColor"
              className="text-light-outline dark:text-dark-outline"
              strokeWidth="2"
              strokeDasharray="4 4"
              points={toSvgPoints((p) => p.camara)}
            />
            <polyline
              fill="none"
              stroke="currentColor"
              className="text-light-secondary dark:text-dark-secondary"
              strokeWidth="2"
              points={toSvgPoints((p) => p.bancada)}
            />
            <polyline
              fill="none"
              stroke="currentColor"
              className="text-light-primary dark:text-dark-primary"
              strokeWidth="3"
              points={toSvgPoints((p) => p.mandato)}
            />
            <text x="0" y="140" className="fill-current text-light-outline dark:text-dark-outline text-[10px]">
              Jan
            </text>
            <text x="135" y="140" className="fill-current text-light-outline dark:text-dark-outline text-[10px]">
              Mai
            </text>
            <text x="275" y="140" className="fill-current text-light-outline dark:text-dark-outline text-[10px]">
              Set
            </text>
            <text x="398" y="140" className="fill-current text-light-outline dark:text-dark-outline text-[10px]">
              Dez
            </text>
          </svg>

          <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Curva calculada com retratos mensais materializados do SIOP; ausências pontuais não são interpoladas.
          </p>
        </GlassPanel>

        {/* CARD 3: DISTRIBUIÇÃO POR ÓRGÃO (CLASSIFICAÇÃO SIOP) */}
        <GlassPanel className="p-gutter-lg flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-title-md font-headline">Distribuição por Órgão</h3>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Participação financeira por classificação oficial SIOP
              </p>
            </div>
            {selectedOrg && (
              <Badge tone="primary">{selectedOrg.amendmentCount} emendas no órgão</Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-around gap-6">
            <svg
              viewBox="0 0 120 120"
              className="w-32 h-32 shrink-0"
              role="img"
              aria-label="Distribuição financeira por órgão"
            >
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke="currentColor"
                className="text-light-surface-variant dark:text-dark-surface-variant"
                strokeWidth="14"
              />
              {(() => {
                const circumference = 276.46;
                let offset = 0;
                return visibleOrgans.map((group, idx) => {
                  const paid = group.metrics.find((v) => v.key === "paid")?.amount ?? 0;
                  const share = selectedOrg ? 1 : paid / totalOrgansPaid;
                  const dash = Math.max(0, share * circumference);
                  const currentOffset = offset;
                  offset += dash;
                  const tone = organStrokeDots[idx % organStrokeDots.length];
                  return (
                    <circle
                      key={group.key}
                      cx="60"
                      cy="60"
                      r="44"
                      fill="none"
                      stroke="currentColor"
                      className={tone.stroke}
                      strokeWidth="14"
                      strokeDasharray={`${dash.toFixed(1)} ${circumference}`}
                      strokeDashoffset={-currentOffset}
                      transform="rotate(-90 60 60)"
                    />
                  );
                });
              })()}
              <text
                x="60"
                y="64"
                textAnchor="middle"
                className="fill-current text-light-on-surface dark:text-dark-on-surface font-bold text-[14px]"
              >
                {selectedOrg ? selectedOrg.amendmentCount : summary.amendments}
              </text>
            </svg>

            <div className="flex flex-col gap-2.5 flex-1 min-w-[210px]">
              {visibleOrgans.map((group, idx) => {
                const paid = group.metrics.find((v) => v.key === "paid");
                const sharePct = ((paid?.amount ?? 0) / totalOrgansPaid) * 100;
                const tone = organStrokeDots[idx % organStrokeDots.length];
                return (
                  <div
                    key={group.key}
                    className="flex items-center justify-between gap-3 text-body-sm"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${tone.dot}`} />
                      <span className="truncate">{group.name}</span>
                    </span>
                    <span className="font-semibold tabular-nums shrink-0">
                      {money(paid?.amount ?? null)}{" "}
                      <span className="text-label-sm font-normal text-light-outline dark:text-dark-outline">
                        ({percent(sharePct)})
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {selectedOrganKey !== "all"
              ? `Órgão selecionado: ${selectedOrg?.name ?? "sem contribuição no recorte"}. Totais executivos permanecem no exercício completo.`
              : "Participação calculada sobre pagamentos publicados por classificação SIOP; parcelas sem cobertura não entram no rateio."}
          </p>
        </GlassPanel>

        {/* CARD 4: EXECUÇÃO TERRITORIAL */}
        <GlassPanel className="p-gutter-lg flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-title-md font-headline">Execução Territorial</h3>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Principais municípios contemplados
              </p>
            </div>
            <Link
              href="/mapa-territorial"
              className="text-label-sm text-light-primary dark:text-dark-primary hover:underline"
            >
              Ver mapa
            </Link>
          </div>
          <div className="flex flex-col gap-3">
            {summary.municipalTerritory.municipalities.slice(0, 3).map((group) => {
              const paid = group.metrics.find((value) => value.key === "paid");
              return (
                <div key={`${group.uf}-${group.municipality}`} className="flex flex-col gap-1">
                  <div className="flex justify-between text-body-sm">
                    <span>
                      {group.municipality} — {group.uf}
                    </span>
                    <strong className="font-semibold tabular-nums">
                      {money(paid?.amount ?? paid?.knownAmount ?? null)}
                    </strong>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-light-surface-variant dark:bg-dark-surface-variant flex overflow-hidden">
                    <div
                      className="h-full bg-light-secondary dark:bg-dark-secondary"
                      style={{ width: `${group.paidPct}%` }}
                    />
                    <div
                      className="h-full prime-gradient"
                      style={{ width: `${group.committedPct}%` }}
                    />
                    <div
                      className="h-full bg-light-tertiary dark:bg-dark-tertiary"
                      style={{ width: `${group.analysisPct}%` }}
                    />
                  </div>
                  <span className="text-label-sm text-light-outline dark:text-dark-outline">
                    {coverageText(paid?.coverage)} · parcelas conhecidas; não representam o total do município
                  </span>
                </div>
              );
            })}
          </div>
        </GlassPanel>
      </section>

      {/* SEÇÃO 4: ETAPA FINANCEIRA (5 FAIXAS) & INDICAÇÕES EM ALERTA */}
      <section
        className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch"
        aria-label="Etapas financeiras e alertas"
      >
        {/* CARD 5: ETAPA FINANCEIRA (5 FAIXAS COMPLETAS) */}
        <GlassPanel className="p-gutter-lg flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Retrato das Emendas
              </span>
              <h3 className="text-title-md font-headline mt-0.5">Etapa Financeira (5 Faixas)</h3>
            </div>
            <Badge tone="primary">{summary.amendments} emendas</Badge>
          </div>

          <div className="h-3.5 w-full rounded-full bg-light-surface-variant dark:bg-dark-surface-variant flex overflow-hidden">
            {(Object.keys(bandLabels) as BandKey[]).map((key) => {
              const count = summary.bands.counts[key];
              const pct = summary.amendments > 0 ? (count / summary.amendments) * 100 : 0;
              return (
                <div
                  key={key}
                  className={bandColors[key]}
                  style={{ width: `${pct}%` }}
                  title={`${bandLabels[key]}: ${count}`}
                />
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-body-sm">
            {(Object.keys(bandLabels) as BandKey[]).map((key) => (
              <div
                key={key}
                className="flex items-center justify-between p-2 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${bandColors[key]}`} />
                  <span className="truncate">{bandLabels[key]}</span>
                </span>
                <strong className="tabular-nums ml-2">{summary.bands.counts[key]}</strong>
              </div>
            ))}
          </div>

          <div className="p-3 rounded bg-light-primary-container/40 dark:bg-dark-primary-container/40 border border-light-primary/20 dark:border-dark-primary/20 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-body-sm">
                Empenhado aguardando pagamento (incl. restos)
              </span>
              <span className="text-label-sm text-light-outline dark:text-dark-outline">
                {coverageText(summary.bands.committedAwaitingPayment.coverage)} • saldo entre empenho e pagamento
              </span>
            </div>
            <strong className="font-display text-title-md text-light-primary dark:text-dark-primary tabular-nums shrink-0">
              {money(summary.bands.committedAwaitingPayment.amount)}
            </strong>
          </div>
        </GlassPanel>

        {/* CARD 6: INDICAÇÕES QUE PEDEM ATENÇÃO (COM VALORES EXATOS POR BADGE) */}
        <GlassPanel className="p-gutter-lg flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Leitura por Emenda
              </span>
              <h3 className="text-title-md font-headline mt-0.5">Indicações que Pedem Atenção</h3>
            </div>
            <Badge tone="error">{extensions.attentionIndications.eligible} em alerta</Badge>
          </div>

          <div className="flex flex-col gap-2.5">
            {extensions.attentionIndications.items.map((item) => (
              <article
                key={item.amendment}
                className="p-3 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 atomic-border flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary font-semibold">
                      {shortCode(item.amendment)}
                    </span>
                    <span className="text-label-sm text-light-outline dark:text-dark-outline">
                      • {item.organName}
                    </span>
                  </div>
                  <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Saldos confirmados individualmente
                  </span>
                </div>

                <p className="text-body-sm font-medium text-light-on-surface dark:text-dark-on-surface truncate">
                  {item.title}
                </p>

                <div className="flex flex-wrap gap-2">
                  {item.excessIndication.amount !== null && (
                    <Badge tone="error">
                      Acima da dotação: {money(item.excessIndication.amount)}
                    </Badge>
                  )}
                  {item.indicatedNotCommitted.amount !== null && (
                    <Badge tone="tertiary">
                      Não empenhado: {money(item.indicatedNotCommitted.amount)}
                    </Badge>
                  )}
                </div>
              </article>
            ))}
            {extensions.attentionIndications.items.length === 0 && (
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Nenhuma indicação com saldo confirmado positivo nesta consulta.
              </p>
            )}
          </div>
        </GlassPanel>
      </section>

      {/* SEÇÃO 5: DOTAÇÃO, EMPENHADO E PAGO (ESCALA ÚNICA — SEM MATRIZ DE COBERTURA) */}
      <section aria-label="Comparação financeira em escala única">
        <GlassPanel className="p-gutter-lg flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Escala Única
              </span>
              <h3 className="text-title-md font-headline mt-0.5">Dotação, Empenhado e Pago</h3>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-label-sm">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-light-outline dark:bg-dark-outline" />
                Dot.
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full prime-gradient" />
                Emp.
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-light-secondary dark:bg-dark-secondary" />
                Pago
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleAssignments.map((item) => (
              <div
                key={item.amendment}
                className="p-3 rounded-md bg-light-surface-variant/35 dark:bg-dark-surface-variant/35 atomic-border flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary font-semibold shrink-0">
                      {shortCode(item.amendment)}
                    </span>
                    <span className="text-body-sm text-light-on-surface dark:text-dark-on-surface truncate">
                      {item.title}
                    </span>
                  </div>
                  <span className="tabular-nums text-right text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {comparisonKeys
                      .map((key) => {
                        const val = metricByKey(key)?.contributions.find(
                          (c) => c.amendment === item.amendment
                        )?.amount;
                        return val === null || val === undefined ? "—" : money(val);
                      })
                      .join(" / ")}
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  {comparisonKeys.map((key) => {
                    const itemValue = metricByKey(key)?.contributions.find(
                      (c) => c.amendment === item.amendment
                    );
                    const widthPct =
                      itemValue?.amount == null || itemValue.amount <= 0
                        ? "0%"
                        : `${Math.min(100, (itemValue.amount / comparisonScale) * 100)}%`;
                    return (
                      <div
                        key={key}
                        className="h-2 w-full rounded-full bg-light-surface-variant dark:bg-dark-surface-variant overflow-hidden"
                        title={`${budgetLabels[key]} · ${coverageText(
                          itemValue?.coverage ?? "unavailable"
                        )}`}
                      >
                        <div
                          className={`h-full rounded-full ${
                            key === "budget"
                              ? "bg-light-outline dark:bg-dark-outline"
                              : key === "committed"
                              ? "prime-gradient"
                              : "bg-light-secondary dark:bg-dark-secondary"
                          }`}
                          style={{ width: widthPct }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <p className="text-label-sm text-light-outline dark:text-dark-outline">
            Valores confirmados por emenda; — indica indisponibilidade, não valor zero.
          </p>
        </GlassPanel>
      </section>

      {/* SEÇÃO 6: LIMITES DA CONSULTA & REGRAS DE INTERPRETAÇÃO */}
      <section aria-label="Limites da consulta e interpretação">
        <details className="rounded-lg bg-light-surface/75 dark:bg-dark-surface/75 p-gutter-md shadow-soft-premium atomic-border backdrop-blur-xl">
          <summary className="cursor-pointer flex items-center justify-between gap-3 text-title-md font-headline select-none">
            <span>Limites da Consulta &amp; Regras de Interpretação</span>
            <span className="text-label-sm text-light-primary dark:text-dark-primary">
              Expandir notas técnicas
            </span>
          </summary>
          <div className="mt-3 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant grid grid-cols-1 md:grid-cols-2 gap-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <p>
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                Etapas distintas:
              </strong>{" "}
              Dotação, indicação, empenho, liquidação e pagamento pertencem a momentos diferentes e não devem ser somados entre si.
            </p>
            <p>
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                Cobertura parcial:
              </strong>{" "}
              Ausência de confirmação não equivale a zero; parcelas municipais não representam o total do município.
            </p>
            <p>
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                Execução temporal:
              </strong>{" "}
              A curva só usa posições mensais confirmadas. Totais anuais não são distribuídos entre meses.
            </p>
            <p>
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                Órgãos:
              </strong>{" "}
              A seleção usa classificações oficiais SIOP; não transforma órgãos em eixos temáticos sem taxonomia.
            </p>
          </div>
        </details>
      </section>

      <p className="text-label-sm text-light-outline dark:text-dark-outline">
        Prévia com dados ilustrativos. Nenhuma consulta de produção foi executada.
      </p>
    </div>
  );
}

export function PosicaoCamaraView() {
  const [liquidarSimulado, setLiquidarSimulado] = useState(45);
  const posAtual = 480;
  const posProjetada = Math.max(42, Math.round(posAtual - liquidarSimulado * 5.2));
  const cotaProjetada = (34.6 + liquidarSimulado * 0.42).toFixed(1);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Benchmark Legislativo & Orçamentário"
        title="Posição na Câmara dos Deputados"
        description="Comparativo de execução paga das emendas individuais do Gabinete 412 frente à bancada estadual (SP) e à média geral dos 511 parlamentares."
        actions={
          <Link
            href="/acompanhamento-kanban"
            className="px-3.5 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
          >
            Abrir Kanban de Destravamento
          </Link>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-gutter-md">
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-outline">Posição Atual</span>
          <div className="font-display text-display-lg text-light-on-surface dark:text-dark-on-surface tabular-nums mt-1">
            480º
          </div>
          <p className="text-body-sm text-light-on-surface-variant">de 511 gabinetes ativos</p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-secondary dark:text-dark-secondary">
            Posição Simulada
          </span>
          <div className="font-display text-display-lg text-light-secondary dark:text-dark-secondary tabular-nums mt-1">
            {posProjetada}º
          </div>
          <p className="text-body-sm text-light-on-surface-variant tabular-nums">
            Ganho de +{posAtual - posProjetada} posições
          </p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">
            Cota Paga Simulada
          </span>
          <div className="font-display text-display-lg text-light-primary dark:text-dark-primary tabular-nums mt-1">
            {cotaProjetada}%
          </div>
          <p className="text-body-sm text-light-on-surface-variant">Média da Casa: 68,5%</p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-outline">Bancada Paulista</span>
          <div className="font-display text-display-lg tabular-nums mt-1">53,7%</div>
          <p className="text-body-sm text-light-on-surface-variant">70 deputados federais (SP)</p>
        </CursorCard>
      </div>

      <GlassPanel className="p-gutter-lg flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-md">Simulador de Liquidação de Empenhos</h2>
            <p className="text-body-sm text-light-on-surface-variant">
              Arraste para simular o impacto da conversão dos R$ 20,91M já empenhados no ranking nacional.
            </p>
          </div>
          <Badge tone="primary">{liquidarSimulado}% dos empenhos liquidados</Badge>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={liquidarSimulado}
          onChange={(e) => setLiquidarSimulado(Number(e.target.value))}
          className="w-full accent-light-primary"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-body-sm">
            <thead>
              <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm uppercase text-light-outline">
                <th className="py-2.5 pr-4">Escopo Comparativo</th>
                <th className="py-2.5 px-4 text-right">Dotação Média</th>
                <th className="py-2.5 px-4 text-right">% Empenhado</th>
                <th className="py-2.5 px-4 text-right">% Pago</th>
                <th className="py-2.5 pl-4 text-right">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
              <tr className="bg-light-primary-container/25 dark:bg-dark-primary-container/25 font-medium">
                <td className="py-3 pr-4">Dep. Elena Vance (Gabinete 412)</td>
                <td className="py-3 px-4 text-right tabular-nums">R$ 37.840.000,00</td>
                <td className="py-3 px-4 text-right tabular-nums">77,8%</td>
                <td className="py-3 px-4 text-right tabular-nums">34,6% (Sim.: {cotaProjetada}%)</td>
                <td className="py-3 pl-4 text-right"><Badge tone="tertiary">Em aceleração</Badge></td>
              </tr>
              <tr>
                <td className="py-3 pr-4">Média Bancada SP (PL + Aliados)</td>
                <td className="py-3 px-4 text-right tabular-nums">R$ 37.840.000,00</td>
                <td className="py-3 px-4 text-right tabular-nums">84,1%</td>
                <td className="py-3 px-4 text-right tabular-nums">53,7%</td>
                <td className="py-3 pl-4 text-right"><Badge tone="primary">Referência Regional</Badge></td>
              </tr>
              <tr>
                <td className="py-3 pr-4">Média Câmara dos Deputados</td>
                <td className="py-3 px-4 text-right tabular-nums">R$ 37.840.000,00</td>
                <td className="py-3 px-4 text-right tabular-nums">89,4%</td>
                <td className="py-3 px-4 text-right tabular-nums">68,5%</td>
                <td className="py-3 pl-4 text-right"><Badge tone="secondary">Meta Q4</Badge></td>
              </tr>
            </tbody>
          </table>
        </div>
      </GlassPanel>
    </div>
  );
}

interface ConsultaTimelineEvent {
  date: string;
  isoDate: string;
  title: string;
  track: "SIOP" | "FNS" | "Execução";
  description?: string;
  source: string;
  registro: string;
  highlight?: "paid" | "committed" | "neutral";
}

interface ConsultaEmendaRecord {
  id: string;
  codigo: string;
  proposta: string;
  exercicio: string;
  eixo: string;
  rp: "RP6" | "RP7" | "RP8" | "RP9";
  rpDesc: string;
  fonte: string;
  fonteBadgeTone: "secondary" | "primary" | "tertiary" | "error";
  status: "Pago" | "Empenhado" | "Formalizada" | "Retida";
  statusLabel: string;
  statusSub: string;
  coberturaLabel: string;
  coberturaTone: "secondary" | "tertiary" | "error" | "neutral";
  emAcompanhamento: boolean;
  venceEmBreve?: string;
  acao: string;
  titulo: string;
  programaCodigo: string;
  programaNome: string;
  programaDescricao: string;
  unidade: string;
  modalidade: string;
  proponente: string;
  beneficiarioLocal: string;
  uf: string;
  municipio: string;
  cnpj: string;
  cnpjRazaoSocial: string;
  cnpjNomeFantasia: string;
  cnpjAtividade: string;
  tipoProposta: string;
  instrumentoMeta: string;
  situacaoPropostaBadge: string;
  valorTotal: number;
  dotacao: number;
  indicado: number;
  cadastrado: number;
  empenhado: number;
  pago: number;
  semEmpenho: number;
  neCodigo?: string;
  obCodigo?: string;
  sincLabel: string;
  resumoTexto: string;
  registroManual: string;
  borderAccent: string;
  hasConflito?: boolean;
  timeline: ConsultaTimelineEvent[];
}

const CONSULTA_EMENDAS_LIST: ConsultaEmendaRecord[] = [
  {
    id: "em-1",
    codigo: "202641200018",
    proposta: "2026-41200018",
    exercicio: "2026",
    eixo: "Saúde",
    rp: "RP6",
    rpDesc: "RP6 • Individual · FNS",
    fonte: "FNS • Saúde",
    fonteBadgeTone: "secondary",
    status: "Pago",
    statusLabel: "Pago · Concluído",
    statusSub: "Concluído • 18/05",
    coberturaLabel: "Cobertura confirmada",
    coberturaTone: "secondary",
    emAcompanhamento: true,
    venceEmBreve: "Vence em breve · 28/05",
    acao: "Ação 8581",
    titulo: "Custeio Santa Casa de Campinas (UBS Jd. América)",
    programaCodigo: "3600020260001",
    programaNome: "Atenção Especializada à Saúde — Manutenção de leitos SUS e pronto-socorro",
    programaDescricao:
      "Custeio de ações e serviços públicos de saúde de média e alta complexidade (MAC), voltado à manutenção de leitos SUS, pronto-socorro e equipe assistencial hospitalar.",
    unidade: "Fundo Nacional de Saúde",
    modalidade: "Transferência Fundo a Fundo",
    proponente: "Pref. Mun. de Campinas",
    beneficiarioLocal: "UBS Jd. América",
    uf: "SP",
    municipio: "Campinas",
    cnpj: "51.885.242/0001-40",
    cnpjRazaoSocial: "Município de Campinas / Fundo Municipal de Saúde",
    cnpjNomeFantasia: "Prefeitura Municipal de Campinas",
    cnpjAtividade: "Administração pública em geral · Gestão do Fundo Municipal de Saúde",
    tipoProposta: "Custeio MAC",
    instrumentoMeta: "Portaria 1.420 · 18/05/2026 · 2026NE004812",
    situacaoPropostaBadge: "Concluído",
    valorTotal: 2500000,
    dotacao: 2500000,
    indicado: 2500000,
    cadastrado: 2500000,
    empenhado: 2500000,
    pago: 2500000,
    semEmpenho: 0,
    neCodigo: "2026NE004812",
    obCodigo: "2026OB800412",
    sincLabel: "Sinc: hoje 09:42",
    resumoTexto:
      "100% da dotação de R$ 2.500.000 foi indicada, empenhada (2026NE004812) e paga (2026OB800412) ao Fundo Municipal de Saúde de Campinas. Nenhuma divergência ou pendência de conciliação entre SIOP e FNS.",
    registroManual:
      "Recurso liberado na conta do Fundo Municipal. Visita técnica agendada com a Secretaria de Saúde para 18/05.",
    borderAccent: "border-l-paid",
    timeline: [
      {
        date: "18/05/2026",
        isoDate: "2026-05-18",
        title: "Ordem bancária emitida e paga",
        track: "Execução",
        description: "Pagamento integral de R$ 2.500.000,00 creditado no Fundo Municipal de Saúde de Campinas.",
        source: "Portal da Transparência",
        registro: "2026OB800412",
        highlight: "paid",
      },
      {
        date: "12/04/2026",
        isoDate: "2026-04-12",
        title: "Nota de Empenho publicada",
        track: "Execução",
        description: "Empenho de R$ 2.500.000,00 vinculado à Portaria 1.420.",
        source: "Portal da Transparência",
        registro: "2026NE004812",
        highlight: "committed",
      },
      {
        date: "20/03/2026",
        isoDate: "2026-03-20",
        title: "Proposta habilitada no FNS",
        track: "FNS",
        description: "Instrumento 954120 aprovado para custeio MAC em Campinas.",
        source: "FNS — portal público",
        registro: "PROP-2026-41200018",
        highlight: "neutral",
      },
      {
        date: "05/02/2026",
        isoDate: "2026-02-05",
        title: "Indicação orçamentária publicada no SIOP",
        track: "SIOP",
        source: "SIOP",
        registro: "202641200018",
        highlight: "neutral",
      },
    ],
  },
  {
    id: "em-2",
    codigo: "202641200024",
    proposta: "2026-41200024",
    exercicio: "2026",
    eixo: "Infraestrutura",
    rp: "RP6",
    rpDesc: "RP6 • Individual · Transferegov",
    fonte: "Transferegov",
    fonteBadgeTone: "primary",
    status: "Empenhado",
    statusLabel: "Empenhado · Com o ministério",
    statusSub: "Com o ministério",
    coberturaLabel: "Cobertura confirmada",
    coberturaTone: "secondary",
    emAcompanhamento: true,
    acao: "Ação 1D73",
    titulo: "Pavimentação Urbana e Recapeamento — Ribeirão Preto",
    programaCodigo: "5600020260012",
    programaNome: "Desenvolvimento Regional e Infraestrutura Urbana",
    programaDescricao:
      "Apoio a projetos de pavimentação asfáltica, recapeamento de vias arteriais e acessibilidade urbana em municípios paulistas.",
    unidade: "Ministério das Cidades",
    modalidade: "Convênio / Contrato de Repasse (Caixa)",
    proponente: "Pref. de Ribeirão Preto",
    beneficiarioLocal: "Pavimentação",
    uf: "SP",
    municipio: "Ribeirão Preto",
    cnpj: "56.024.581/0001-56",
    cnpjRazaoSocial: "Município de Ribeirão Preto",
    cnpjNomeFantasia: "Prefeitura Municipal de Ribeirão Preto",
    cnpjAtividade: "Administração pública em geral · Infraestrutura e Obras",
    tipoProposta: "Contrato de Repasse",
    instrumentoMeta: "Proposta 048219/2026 · NE 005119",
    situacaoPropostaBadge: "Empenhado",
    valorTotal: 3200000,
    dotacao: 3200000,
    indicado: 3200000,
    cadastrado: 3200000,
    empenhado: 3200000,
    pago: 0,
    semEmpenho: 0,
    neCodigo: "NE 005119",
    sincLabel: "Sinc: hoje 09:38",
    resumoTexto:
      "Empenho emitido em 14/04/2026 no valor integral de R$ 3.200.000,00. Aguardando aprovação de projeto básico pela Caixa Econômica Federal para liberação da 1ª parcela.",
    registroManual: "Cobrar engenharia da prefeitura até sexta-feira para entrega da ART complementar.",
    borderAccent: "border-l-light-primary",
    timeline: [
      {
        date: "14/04/2026",
        isoDate: "2026-04-14",
        title: "Empenho emitido no SIAFI",
        track: "Execução",
        description: "Empenho de R$ 3.200.000,00 aguardando análise técnica da Caixa.",
        source: "Transferegov",
        registro: "NE 005119",
        highlight: "committed",
      },
      {
        date: "10/02/2026",
        isoDate: "2026-02-10",
        title: "Proposta cadastrada no Transferegov",
        track: "SIOP",
        source: "SIOP / Transferegov",
        registro: "048219/2026",
        highlight: "neutral",
      },
    ],
  },
  {
    id: "em-3",
    codigo: "202641200031",
    proposta: "2026-41200031",
    exercicio: "2026",
    eixo: "Saúde",
    rp: "RP6",
    rpDesc: "RP6 • Individual · FNS",
    fonte: "FNS • Saúde",
    fonteBadgeTone: "secondary",
    status: "Pago",
    statusLabel: "Pago · Concluído",
    statusSub: "Concluído",
    coberturaLabel: "Cobertura confirmada",
    coberturaTone: "secondary",
    emAcompanhamento: false,
    acao: "Ação 8581",
    titulo: "Custeio MAC — Irmandade da Santa Casa de Sorocaba",
    programaCodigo: "3600020260001",
    programaNome: "Atenção Especializada à Saúde — Custeio MAC",
    programaDescricao:
      "Fortalecimento da rede filantrópica de saúde de média e alta complexidade para atendimento regional SUS.",
    unidade: "Fundo Nacional de Saúde",
    modalidade: "Transferência Fundo a Fundo",
    proponente: "Santa Casa de Sorocaba",
    beneficiarioLocal: "Custeio MAC",
    uf: "SP",
    municipio: "Sorocaba",
    cnpj: "71.484.312/0001-19",
    cnpjRazaoSocial: "Irmandade da Santa Casa de Misericórdia de Sorocaba",
    cnpjNomeFantasia: "Santa Casa de Sorocaba",
    cnpjAtividade: "Atividades de atendimento hospitalar",
    tipoProposta: "Custeio MAC",
    instrumentoMeta: "FNS • OB 800509",
    situacaoPropostaBadge: "Concluído",
    valorTotal: 1850000,
    dotacao: 1850000,
    indicado: 1850000,
    cadastrado: 1850000,
    empenhado: 1850000,
    pago: 1850000,
    semEmpenho: 0,
    neCodigo: "NE 004210",
    obCodigo: "OB 800509",
    sincLabel: "Sinc: hoje 09:30",
    resumoTexto:
      "Recurso integral de R$ 1.850.000,00 empenhado e pago via Ordem Bancária 800509.",
    registroManual: "Prestação de contas preliminar recebida pela assessoria de Saúde.",
    borderAccent: "border-l-paid",
    timeline: [
      {
        date: "04/05/2026",
        isoDate: "2026-05-04",
        title: "Ordem bancária compensada",
        track: "Execução",
        description: "Repasse de R$ 1.850.000,00 efetuado via FNS.",
        source: "FNS — portal público",
        registro: "OB 800509",
        highlight: "paid",
      },
    ],
  },
  {
    id: "em-4",
    codigo: "202641200045",
    proposta: "2026-41200045",
    exercicio: "2026",
    eixo: "Educação",
    rp: "RP8",
    rpDesc: "RP8 • Comissão · FNDE",
    fonte: "SIOP • Educação",
    fonteBadgeTone: "primary",
    status: "Empenhado",
    statusLabel: "Em liquidação",
    statusSub: "⏳ Em liquidação",
    coberturaLabel: "Valor parcial",
    coberturaTone: "tertiary",
    emAcompanhamento: false,
    acao: "Ação 20RL",
    titulo: "Laboratório de Tecnologia e Inovação — IFSP Campus São Carlos",
    programaCodigo: "2600020260044",
    programaNome: "Expansão e Modernização da Rede Federal de Educação Profissional",
    programaDescricao:
      "Aquisição de estações de trabalho, servidores e equipamentos de robótica para ensino técnico e superior.",
    unidade: "FNDE / MEC",
    modalidade: "Descentralização Orçamentária (TED)",
    proponente: "IFSP Campus São Carlos",
    beneficiarioLocal: "Lab. TI FNDE",
    uf: "SP",
    municipio: "São Carlos",
    cnpj: "10.882.594/0009-12",
    cnpjRazaoSocial: "Instituto Federal de Educação, Ciência e Tecnologia de São Paulo",
    cnpjNomeFantasia: "IFSP Campus São Carlos",
    cnpjAtividade: "Educação superior e tecnológica federal",
    tipoProposta: "Equipamentos FNDE",
    instrumentoMeta: "RP8 • NE 006021",
    situacaoPropostaBadge: "Em liquidação",
    valorTotal: 2180000,
    dotacao: 2180000,
    indicado: 2180000,
    cadastrado: 2180000,
    empenhado: 2180000,
    pago: 0,
    semEmpenho: 0,
    neCodigo: "NE 006021",
    sincLabel: "Sinc: hoje 09:20",
    resumoTexto:
      "Nota de empenho NE 006021 emitida no valor de R$ 2.180.000,00. Pregão eletrônico em fase de adjudicação pelo campus.",
    registroManual: "Acompanhamento junto à reitoria do IFSP para liquidação até 30/06.",
    borderAccent: "border-l-light-primary",
    timeline: [
      {
        date: "22/04/2026",
        isoDate: "2026-04-22",
        title: "Nota de empenho emitida (TED)",
        track: "Execução",
        source: "SIOP",
        registro: "NE 006021",
        highlight: "committed",
      },
    ],
  },
  {
    id: "em-5",
    codigo: "202641200052",
    proposta: "2026-41200052",
    exercicio: "2026",
    eixo: "Agricultura",
    rp: "RP6",
    rpDesc: "RP6 • Individual · MAPA",
    fonte: "Transferegov",
    fonteBadgeTone: "tertiary",
    status: "Formalizada",
    statusLabel: "Aguarda proponente",
    statusSub: "⚠ Aguarda proponente",
    coberturaLabel: "Cobertura não informada",
    coberturaTone: "neutral",
    emAcompanhamento: false,
    acao: "Ação 20ZV",
    titulo: "Patrulha Mecanizada Agrícola — Prefeitura Municipal de Bauru",
    programaCodigo: "2200020260009",
    programaNome: "Fomento ao Setor Agropecuário e Estradas Vicinais",
    programaDescricao:
      "Aquisição de retroescavadeiras e tratores agrícolas para atendimento a pequenos produtores rurais.",
    unidade: "Ministério da Agricultura e Pecuária",
    modalidade: "Convênio Transferegov",
    proponente: "Pref. Mun. de Bauru",
    beneficiarioLocal: "Maquinário MAPA",
    uf: "SP",
    municipio: "Bauru",
    cnpj: "46.137.410/0001-80",
    cnpjRazaoSocial: "Município de Bauru",
    cnpjNomeFantasia: "Prefeitura Municipal de Bauru",
    cnpjAtividade: "Administração pública em geral",
    tipoProposta: "Equipamentos Agrícolas",
    instrumentoMeta: "Transferegov • Em análise",
    situacaoPropostaBadge: "Formalizada",
    valorTotal: 1450000,
    dotacao: 1450000,
    indicado: 1450000,
    cadastrado: 1450000,
    empenhado: 0,
    pago: 0,
    semEmpenho: 1450000,
    sincLabel: "Sinc: hoje 09:15",
    resumoTexto:
      "Proposta cadastrada no Transferegov aguardando envio de orçamento estimativo atualizado pelo município proponente.",
    registroManual: "Contato realizado com Secretaria de Agricultura de Bauru em 04/12.",
    borderAccent: "border-l-formalized",
    hasConflito: true,
    timeline: [
      {
        date: "02/03/2026",
        isoDate: "2026-03-02",
        title: "Proposta formalizada no Transferegov",
        track: "SIOP",
        source: "Transferegov",
        registro: "2026-41200052",
        highlight: "neutral",
      },
    ],
  },
  {
    id: "em-6",
    codigo: "202641200067",
    proposta: "2026-41200067",
    exercicio: "2026",
    eixo: "Desenvolvimento Regional",
    rp: "RP6",
    rpDesc: "RP6 • Individual · SIOP",
    fonte: "SIOP • Retida",
    fonteBadgeTone: "error",
    status: "Retida",
    statusLabel: "Retida · Pendência CAUC",
    statusSub: "⚠ Atrasada • CAUC",
    coberturaLabel: "Conferência necessária",
    coberturaTone: "error",
    emAcompanhamento: true,
    acao: "Ação 10P2",
    titulo: "Obras de Macrodrenagem Urbana — Prefeitura Municipal de Marília",
    programaCodigo: "5600020260081",
    programaNome: "Prevenção a Desastres e Drenagem Urbana",
    programaDescricao:
      "Implantação de galerias pluviais e contenção de encostas em áreas de risco hidrológico.",
    unidade: "Ministério da Integração e do Desenvolvimento Regional",
    modalidade: "Transferência Especial / Convênio",
    proponente: "Pref. Mun. de Marília",
    beneficiarioLocal: "Drenagem Urbana",
    uf: "SP",
    municipio: "Marília",
    cnpj: "44.477.909/0001-00",
    cnpjRazaoSocial: "Município de Marília",
    cnpjNomeFantasia: "Prefeitura Municipal de Marília",
    cnpjAtividade: "Administração pública em geral",
    tipoProposta: "Obras de Drenagem",
    instrumentoMeta: "SIOP • Impedimento Técnico",
    situacaoPropostaBadge: "Retida CAUC",
    valorTotal: 2300000,
    dotacao: 2300000,
    indicado: 2300000,
    cadastrado: 1920000,
    empenhado: 0,
    pago: 0,
    semEmpenho: 2300000,
    sincLabel: "Sinc: hoje 09:10",
    resumoTexto:
      "Impedimento técnico registrado por pendência no item 3.1 do CAUC (Certidão FGTS). Necessária regularização fiscal para emissão de empenho.",
    registroManual: "Ofício enviado ao Prefeito e Procuradoria de Marília para baixa da pendência no CAUC.",
    borderAccent: "border-l-light-error",
    hasConflito: true,
    timeline: [
      {
        date: "15/05/2026",
        isoDate: "2026-05-15",
        title: "Pendência CAUC apontada na triagem SIOP",
        track: "SIOP",
        description: "Divergência de valor cadastrado (R$ 1.920.000) e certidão CAUC vencida.",
        source: "SIOP",
        registro: "IMP-2026-067",
        highlight: "neutral",
      },
    ],
  },
];

export function ConsultaEmendasView() {
  const { showToast } = useMandato();

  // Search and top filters
  const [query, setQuery] = useState("");
  const [rpFilter, setRpFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [drawerOpen, setDrawerOpen] = useState(true);

  // Advanced multi-selection dimension filters
  const [selectedYears, setSelectedYears] = useState<string[]>(["2026"]);
  const [selectedStates, setSelectedStates] = useState<string[]>(["SP"]);
  const [onlyCampinas, setOnlyCampinas] = useState(false);
  const [onlyRastreadas, setOnlyRastreadas] = useState(false);
  const [onlyConflito, setOnlyConflito] = useState(false);

  // Card expansion state (Card 1 open by default as in reference)
  const [openCards, setOpenCards] = useState<Record<string, boolean>>({
    "em-1": true,
  });
  const [openSubTable, setOpenSubTable] = useState<Record<string, boolean>>({
    "em-1": true,
  });
  // Table detail expansion state (Row 1 open by default)
  const [openTableDetails, setOpenTableDetails] = useState<Record<string, boolean>>({
    "em-1": true,
  });
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [refreshingList, setRefreshingList] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  // Modals
  const [programModalEmenda, setProgramModalEmenda] = useState<ConsultaEmendaRecord | null>(null);
  const [timelineModalEmenda, setTimelineModalEmenda] = useState<ConsultaEmendaRecord | null>(null);
  const [timelineTrack, setTimelineTrack] = useState<"Todas" | "SIOP" | "FNS" | "Execução">("Todas");
  const [cnpjModalEmenda, setCnpjModalEmenda] = useState<ConsultaEmendaRecord | null>(null);

  const toggleChip = (list: string[], setList: (v: string[]) => void, value: string) => {
    if (list.includes(value)) {
      if (list.length > 1) {
        setList(list.filter((v) => v !== value));
      } else {
        setList([]);
      }
    } else {
      setList([...list, value]);
    }
  };

  const activeDimensionsCount =
    (selectedYears.length > 0 ? 1 : 0) +
    (selectedStates.length > 0 ? 1 : 0) +
    (onlyCampinas ? 1 : 0) +
    (onlyRastreadas || onlyConflito ? 1 : 0);

  const filtered = CONSULTA_EMENDAS_LIST.filter((item) => {
    const q = query.trim().toLowerCase();
    const matchesQ =
      !q ||
      item.codigo.toLowerCase().includes(q) ||
      item.proposta.toLowerCase().includes(q) ||
      item.titulo.toLowerCase().includes(q) ||
      item.programaNome.toLowerCase().includes(q) ||
      item.proponente.toLowerCase().includes(q) ||
      item.beneficiarioLocal.toLowerCase().includes(q) ||
      item.municipio.toLowerCase().includes(q) ||
      item.cnpj.toLowerCase().includes(q) ||
      item.eixo.toLowerCase().includes(q);

    const matchesRp = rpFilter === "all" || item.rp === rpFilter;
    const matchesStatus = statusFilter === "all" || item.status === statusFilter;
    const matchesYear = selectedYears.length === 0 || selectedYears.includes(item.exercicio);
    const matchesUf = selectedStates.length === 0 || selectedStates.includes(item.uf);
    const matchesCampinas = !onlyCampinas || item.municipio === "Campinas";
    const matchesRastreada = !onlyRastreadas || item.emAcompanhamento;
    const matchesConflito = !onlyConflito || Boolean(item.hasConflito);

    return (
      matchesQ &&
      matchesRp &&
      matchesStatus &&
      matchesYear &&
      matchesUf &&
      matchesCampinas &&
      matchesRastreada &&
      matchesConflito
    );
  });

  const totalVolume = filtered.reduce((acc, item) => acc + item.valorTotal, 0);

  function clearAllFilters() {
    setQuery("");
    setRpFilter("all");
    setStatusFilter("all");
    setSelectedYears([]);
    setSelectedStates([]);
    setOnlyCampinas(false);
    setOnlyRastreadas(false);
    setOnlyConflito(false);
    showToast("Filtros da consulta limpos.", "info");
  }

  function toggleAllCards(expand: boolean) {
    const detailsElements = document.querySelectorAll("details.amendment-card-item");
    detailsElements.forEach((el) => {
      (el as HTMLDetailsElement).open = expand;
    });
  }

  function handleRefreshRetrato() {
    setRefreshingList(true);
    setTimeout(() => {
      setRefreshingList(false);
      showToast("Retrato das emendas atualizado via FNS, SIOP e Transferegov.", "success");
    }, 450);
  }

  const territorialSummary = onlyCampinas
    ? "SP · Campinas"
    : selectedStates.length > 0
      ? selectedStates.join(", ")
      : "Todo o território";

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* CABEÇALHO DA PÁGINA + RESUMO NUMÉRICO */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Consulta &amp; Filtros de Emendas
          </h1>
          <p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
            Rastreamento analítico de propostas, empenhos e ordens bancárias nas fontes oficiais.
          </p>
        </div>

        <div className="flex items-center gap-gutter-md bg-light-surface dark:bg-dark-surface rounded-md px-gutter-md py-2.5 shadow-soft-btn atomic-border shrink-0">
          <div className="flex flex-col">
            <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
              Total Filtrado
            </span>
            <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {filtered.length} de 28 emendas
            </span>
          </div>
          <div className="w-px h-8 bg-light-outline-variant dark:bg-dark-outline-variant" />
          <div className="flex flex-col">
            <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
              Volume Selecionado
            </span>
            <span className="font-headline text-title-md text-light-primary dark:text-dark-primary tabular-nums">
              {formatBRL(totalVolume)}
            </span>
          </div>
        </div>
      </div>

      {/* BARRA DE BUSCA TEXTUAL E FILTROS AVANÇADOS MULTI-SELEÇÃO */}
      <section className="bg-light-surface/75 dark:bg-dark-surface/75 rounded-lg shadow-soft-premium atomic-border p-gutter-md flex flex-col gap-gutter-md backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-outline dark:text-dark-outline pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Emenda, programa, proponente, CNPJ ou destinação..."
              className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-variant/60 dark:bg-dark-surface-variant text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline dark:placeholder:text-dark-outline border border-light-outline-variant dark:border-dark-outline-variant focus:border-light-primary dark:focus:border-dark-primary focus:outline-none transition-colors duration-state-change"
            />
          </div>

          <select
            value={rpFilter}
            onChange={(e) => setRpFilter(e.target.value)}
            aria-label="Filtrar por Tipo"
            className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant text-body-sm text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant focus:border-light-primary focus:outline-none"
          >
            <option value="all">RP: Todos</option>
            <option value="RP6">RP6 (Individual)</option>
            <option value="RP7">RP7 (Bancada)</option>
            <option value="RP8">RP8 (Comissão)</option>
            <option value="RP9">RP9 (Relator / Legado)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filtrar por Situação"
            className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant text-body-sm text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant focus:border-light-primary focus:outline-none"
          >
            <option value="all">Situação: Todas</option>
            <option value="Pago">Pago / Liquidado</option>
            <option value="Empenhado">Empenhado</option>
            <option value="Formalizada">Formalizada</option>
            <option value="Retida">Retida / Impedimento</option>
          </select>

          <div
            className="inline-flex p-1 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant shrink-0"
            role="group"
            aria-label="Modo de exibição"
          >
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={
                viewMode === "cards"
                  ? "px-2.5 py-1 rounded-sm text-label-sm bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary shadow-soft-btn cursor-pointer"
                  : "px-2.5 py-1 rounded-sm text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface cursor-pointer"
              }
            >
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={
                viewMode === "table"
                  ? "px-2.5 py-1 rounded-sm text-label-sm bg-light-surface dark:bg-dark-surface text-light-primary dark:text-dark-primary shadow-soft-btn cursor-pointer"
                  : "px-2.5 py-1 rounded-sm text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface cursor-pointer"
              }
            >
              Tabela (9 col.)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Avançado ({activeDimensionsCount || 0})</span>
            {drawerOpen ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={clearAllFilters}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded text-label-sm text-light-outline dark:text-dark-outline hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors duration-state-change shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Limpar</span>
          </button>
        </div>

        {/* Gaveta Retrátil: Multiseleção por Dimensão */}
        {drawerOpen && (
          <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Anos / Exercícios */}
              <div className="p-2.5 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1.5">
                <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Anos / Exercícios
                </span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => toggleChip(selectedYears, setSelectedYears, "2026")}
                    className={
                      selectedYears.includes("2026")
                        ? "px-2 py-0.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm cursor-pointer"
                        : "px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface-variant cursor-pointer"
                    }
                  >
                    2026 (28) {selectedYears.includes("2026") ? "×" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleChip(selectedYears, setSelectedYears, "2025")}
                    className={
                      selectedYears.includes("2025")
                        ? "px-2 py-0.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm cursor-pointer"
                        : "px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface-variant cursor-pointer"
                    }
                  >
                    {selectedYears.includes("2025") ? "2025 ×" : "+ 2025"}
                  </button>
                </div>
              </div>

              {/* Estados Inteiros */}
              <div className="p-2.5 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1.5">
                <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Estados Inteiros
                </span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => toggleChip(selectedStates, setSelectedStates, "SP")}
                    className={
                      selectedStates.includes("SP")
                        ? "px-2 py-0.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm cursor-pointer"
                        : "px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface-variant cursor-pointer"
                    }
                  >
                    SP (22) {selectedStates.includes("SP") ? "×" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleChip(selectedStates, setSelectedStates, "DF")}
                    className={
                      selectedStates.includes("DF")
                        ? "px-2 py-0.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm cursor-pointer"
                        : "px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface-variant cursor-pointer"
                    }
                  >
                    {selectedStates.includes("DF") ? "DF (6) ×" : "+ DF (6)"}
                  </button>
                </div>
              </div>

              {/* Municípios / UF */}
              <div className="p-2.5 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1.5">
                <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Municípios / UF
                </span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setOnlyCampinas((v) => !v)}
                    className={
                      onlyCampinas
                        ? "px-2 py-0.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm cursor-pointer"
                        : "px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface-variant cursor-pointer"
                    }
                  >
                    Campinas · SP {onlyCampinas ? "×" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyCampinas(false)}
                    className="px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface-variant cursor-pointer"
                  >
                    + Todos municípios
                  </button>
                </div>
              </div>

              {/* Badges & Situações */}
              <div className="p-2.5 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1.5">
                <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Badges &amp; Situações
                </span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setOnlyRastreadas((v) => !v)}
                    className={
                      onlyRastreadas
                        ? "px-2 py-0.5 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm ring-1 ring-light-secondary cursor-pointer"
                        : "px-2 py-0.5 rounded bg-light-secondary-container/60 dark:bg-dark-secondary-container/60 text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm cursor-pointer"
                    }
                  >
                    Rastreadas (14) {onlyRastreadas ? "×" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyConflito((v) => !v)}
                    className={
                      onlyConflito
                        ? "px-2 py-0.5 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-label-sm ring-1 ring-light-error cursor-pointer"
                        : "px-2 py-0.5 rounded bg-light-error-container/70 dark:bg-dark-error-container/70 text-light-on-error-container dark:text-dark-on-error-container text-label-sm cursor-pointer"
                    }
                  >
                    Com conflito (2) {onlyConflito ? "×" : ""}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Combine múltiplas opções por dimensão · {activeDimensionsCount} dimensões selecionadas
              </span>
              <button
                type="button"
                onClick={() =>
                  showToast(`${filtered.length} emendas correspondem aos filtros aplicados.`, "info")
                }
                className="px-3 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn cursor-pointer"
              >
                Aplicar filtros
              </button>
            </div>
          </div>
        )}
      </section>

      {/* VISÃO ORIGINAL: LISTA DE EMENDAS EM CARDS COLAPSÁVEIS */}
      {viewMode === "cards" && (
        <section aria-label="Listagem de emendas na consulta" className="flex flex-col gap-3">
          {/* Cabeçalho da Lista */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
                {filtered.length} {filtered.length === 1 ? "emenda na consulta" : "emendas na consulta"}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm">
                Filtro territorial: {territorialSummary}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => toggleAllCards(true)}
                className="px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
              >
                Expandir todas
              </button>
              <button
                type="button"
                onClick={() => toggleAllCards(false)}
                className="px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
              >
                Recolher todas
              </button>
              <button
                type="button"
                onClick={handleRefreshRetrato}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-primary dark:text-dark-primary cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshingList ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Atualizar retrato</span>
              </button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <GlassPanel className="p-gutter-xl text-center flex flex-col items-center gap-2">
              <p className="font-headline text-title-md">Nenhuma emenda encontrada com os filtros atuais</p>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Tente limpar os filtros ou ampliar os estados e anos selecionados.
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-2 px-3.5 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm cursor-pointer"
              >
                Restaurar consulta
              </button>
            </GlassPanel>
          ) : (
            filtered.map((item) => {
              const isOpen = Boolean(openCards[item.id]);
              const isSubOpen = Boolean(openSubTable[item.id]);
              const isCompleteCard = item.id === "em-1";

              return (
                <details
                  key={item.id}
                  ref={(el) => {
                    if (el && item.id === "em-1") el.open = true;
                  }}
                  className={`amendment-card-item group bg-light-surface/75 dark:bg-dark-surface/75 rounded-lg shadow-soft-premium atomic-border overflow-hidden border-l-4 ${item.borderAccent} backdrop-blur-xl`}
                >
                  <summary
                    className="list-none cursor-pointer px-gutter-md py-3 flex flex-wrap items-center justify-between gap-3 bg-light-surface-variant/35 dark:bg-dark-surface-variant/35 hover:bg-light-surface-variant/60 dark:hover:bg-dark-surface-variant/60 transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <strong className="font-headline text-body-md text-light-on-surface dark:text-dark-on-surface">
                        Emenda {item.codigo} · Exercício {item.exercicio} · {item.eixo}
                      </strong>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-label-sm ${
                            item.status === "Pago"
                              ? "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"
                              : item.status === "Empenhado"
                                ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container"
                                : item.status === "Formalizada"
                                  ? "bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container"
                                  : "bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container"
                          }`}
                        >
                          {item.statusLabel}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-label-sm ${
                            item.coberturaTone === "secondary"
                              ? "bg-light-secondary-container/60 dark:bg-dark-secondary-container/60 text-light-on-secondary-container dark:text-dark-on-secondary-container"
                              : item.coberturaTone === "tertiary"
                                ? "bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container"
                                : item.coberturaTone === "error"
                                  ? "bg-light-error-container/70 dark:bg-dark-error-container/70 text-light-on-error-container dark:text-dark-on-error-container"
                                  : "bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          }`}
                        >
                          {item.coberturaLabel}
                        </span>
                        {item.emAcompanhamento && (
                          <span className="px-2 py-0.5 rounded-full bg-light-primary-container/80 dark:bg-dark-primary-container/80 text-light-on-primary-container dark:text-dark-on-primary-container text-label-sm">
                            Em acompanhamento
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-mono-sm font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                        {formatBRL(item.valorTotal).replace(",00", "")}
                      </span>
                      <ChevronDown
                        className="w-4 h-4 text-light-outline dark:text-dark-outline group-open:rotate-180 transition-transform"
                        aria-hidden="true"
                      />
                    </div>
                  </summary>

                  {isCompleteCard ? (
                    <div className="p-gutter-md flex flex-col gap-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary font-semibold">
                              {item.rpDesc}
                            </span>
                            {item.venceEmBreve && (
                              <span className="px-2 py-0.5 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container text-label-sm">
                                {item.venceEmBreve}
                              </span>
                            )}
                          </div>
                          <h3 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
                            <code className="font-mono text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {item.acao}
                            </code>{" "}
                            · {item.titulo}
                          </h3>
                          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Programa <code className="font-mono">{item.programaCodigo}</code> ·
                            Emenda <code className="font-mono">{item.codigo}</code> · Unidade:{" "}
                            {item.unidade} · {item.modalidade}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setTimelineTrack("Todas");
                              setTimelineModalEmenda(item);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary transition-colors cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Linha do tempo</span>
                          </button>
                          <Link
                            href="/acompanhamento-kanban"
                            className="px-3 py-1.5 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm"
                          >
                            Em acompanhamento ✓
                          </Link>
                          <Link
                            href={`/detalhe-emenda?codigo=${item.codigo}`}
                            className="px-3 py-1.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface"
                          >
                            Votações LOA
                          </Link>
                        </div>
                      </div>

                      {/* Programa + modal */}
                      <div className="px-3 py-2 rounded bg-light-surface-variant/45 dark:bg-dark-surface-variant/45 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-wrap items-center justify-between gap-2 text-body-sm">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                            Programa
                          </span>
                          <strong className="text-light-on-surface dark:text-dark-on-surface">
                            {item.programaNome}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => setProgramModalEmenda(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-primary dark:text-dark-primary hover:bg-light-primary-container/30 transition-colors shrink-0 cursor-pointer"
                        >
                          <Info className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Info sobre programa e objetos</span>
                        </button>
                      </div>

                      {/* 5 Métricas Auditáveis */}
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-body-sm">
                        <div className="p-2.5 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                          <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                            Dotação ⓘ
                          </span>
                          <strong className="tabular-nums block">
                            {formatBRL(item.dotacao).replace(",00", "")}
                          </strong>
                          <small className="text-label-sm text-light-secondary dark:text-dark-secondary">
                            Confirmado
                          </small>
                        </div>
                        <div className="p-2.5 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                          <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                            Indicado ⓘ
                          </span>
                          <strong className="tabular-nums block">
                            {formatBRL(item.indicado).replace(",00", "")}
                          </strong>
                          <small className="text-label-sm text-light-secondary dark:text-dark-secondary">
                            Confirmado
                          </small>
                        </div>
                        <div className="p-2.5 rounded bg-light-primary-container/30 dark:bg-dark-primary-container/30 border border-light-primary/20">
                          <span className="text-label-sm text-light-primary dark:text-dark-primary block">
                            Empenhado ⓘ
                          </span>
                          <strong className="tabular-nums block">
                            {formatBRL(item.empenhado).replace(",00", "")}
                          </strong>
                          <small className="text-label-sm text-light-primary dark:text-dark-primary">
                            Confirmado
                          </small>
                        </div>
                        <div className="p-2.5 rounded bg-light-secondary-container/35 dark:bg-dark-secondary-container/35 border border-light-secondary/20">
                          <span className="text-label-sm text-light-secondary dark:text-dark-secondary block">
                            Pago ⓘ
                          </span>
                          <strong className="tabular-nums block">
                            {formatBRL(item.pago).replace(",00", "")}
                          </strong>
                          <small className="text-label-sm text-light-secondary dark:text-dark-secondary">
                            Confirmado
                          </small>
                        </div>
                        <div className="p-2.5 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                          <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                            Sem empenho ⓘ
                          </span>
                          <strong className="tabular-nums block">{formatBRL(item.semEmpenho)}</strong>
                          <small className="text-label-sm text-light-outline dark:text-dark-outline">
                            Quitado
                          </small>
                        </div>
                      </div>

                      {/* Resumo da emenda */}
                      <div className="flex flex-col gap-1 text-body-sm pt-1">
                        <div className="flex flex-wrap items-center gap-3 text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <span>
                            Indicado não empenhado:{" "}
                            <strong className="tabular-nums text-light-on-surface dark:text-dark-on-surface">
                              {formatBRL(item.indicado - item.empenhado)}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>
                            Pago no exercício:{" "}
                            <strong className="tabular-nums text-light-secondary dark:text-dark-secondary">
                              {formatBRL(item.pago)}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>
                            Restos pagos:{" "}
                            <strong className="tabular-nums text-light-on-surface dark:text-dark-on-surface">
                              R$ 0,00
                            </strong>
                          </span>
                        </div>
                        <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
                          {item.resumoTexto}
                        </p>
                      </div>

                      {/* Sub-disclosure: Tabela de 9 colunas */}
                      <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenSubTable((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className="w-full cursor-pointer px-3 py-2 bg-light-surface-variant/35 dark:bg-dark-surface-variant/35 text-label-sm text-light-primary dark:text-dark-primary flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>Propostas, empenhos e ordens bancárias · 1 instrumento sincronizado</span>
                          <span className="text-light-outline dark:text-dark-outline">
                            FNS + SIOP + Registro Manual
                          </span>
                        </button>

                        {isSubOpen && (
                          <div className="overflow-x-auto border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/50 dark:bg-dark-surface-variant/50">
                                  <th className="py-2 pl-2.5 pr-1 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                                    Proposta
                                  </th>
                                  <th className="py-2 px-1 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                                    Tipo da proposta
                                  </th>
                                  <th className="py-2 px-1 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                                    Proponente / beneficiário
                                  </th>
                                  <th className="py-2 px-1 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                                    CNPJ
                                  </th>
                                  <th className="py-2 px-1 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                                    Situação
                                  </th>
                                  <th className="py-2 px-1 text-label-sm uppercase text-light-outline dark:text-dark-outline text-right">
                                    Valor indicado
                                  </th>
                                  <th className="py-2 px-1 text-label-sm uppercase text-light-outline dark:text-dark-outline text-right">
                                    Valor cadastrado
                                  </th>
                                  <th className="py-2 px-1 text-label-sm uppercase text-light-outline dark:text-dark-outline text-right">
                                    Empenhado
                                  </th>
                                  <th className="py-2 pl-1 pr-2.5 text-label-sm uppercase text-light-outline dark:text-dark-outline text-right">
                                    Ordem bancária
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-body-sm">
                                <tr>
                                  <td className="py-2.5 pl-2.5 pr-1 align-top">
                                    <span className="font-mono text-mono-sm block text-light-primary dark:text-dark-primary tabular-nums">
                                      {item.proposta}
                                    </span>
                                    <span className="block text-label-sm text-light-outline dark:text-dark-outline">
                                      Instr. 954120 · Pago
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-1 align-top">
                                    <span className="text-body-sm text-light-on-surface dark:text-dark-on-surface">
                                      {item.tipoProposta}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-1 align-top max-w-[180px]">
                                    <span className="block text-light-on-surface dark:text-dark-on-surface">
                                      {item.proponente} · {item.municipio}
                                    </span>
                                    <span className="block text-label-sm text-light-outline dark:text-dark-outline">
                                      {item.instrumentoMeta}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-1 align-top">
                                    <button
                                      type="button"
                                      onClick={() => setCnpjModalEmenda(item)}
                                      className="font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums hover:underline text-left whitespace-nowrap cursor-pointer"
                                    >
                                      {item.cnpj}
                                    </button>
                                  </td>
                                  <td className="py-2.5 px-1 align-top">
                                    <span className="block text-body-sm text-light-on-surface dark:text-dark-on-surface">
                                      Recurso pago
                                    </span>
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm mt-0.5">
                                      {item.situacaoPropostaBadge}
                                    </span>
                                    <span className="block text-label-sm text-light-outline dark:text-dark-outline mt-0.5">
                                      OB {item.obCodigo}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-1 align-top text-right font-mono text-mono-sm tabular-nums">
                                    {formatBRL(item.indicado).replace(",00", "")}
                                  </td>
                                  <td className="py-2.5 px-1 align-top text-right font-mono text-mono-sm tabular-nums">
                                    {formatBRL(item.cadastrado).replace(",00", "")}
                                  </td>
                                  <td className="py-2.5 px-1 align-top text-right">
                                    <strong className="block text-label-sm text-light-secondary dark:text-dark-secondary">
                                      Empenhado
                                    </strong>
                                    <span className="block font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                                      {formatBRL(item.empenhado).replace(",00", "")}
                                    </span>
                                  </td>
                                  <td className="py-2.5 pl-1 pr-2.5 align-top text-right">
                                    <strong className="block text-label-sm text-light-secondary dark:text-dark-secondary">
                                      Pago na proposta
                                    </strong>
                                    <span className="block font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                                      {formatBRL(item.pago).replace(",00", "")}
                                    </span>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-3 text-body-sm">
                      <div>
                        <p className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                          {item.proponente} • {item.beneficiarioLocal} ({item.instrumentoMeta})
                        </p>
                        <p
                          className={
                            item.status === "Retida"
                              ? "text-light-error dark:text-dark-error"
                              : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          }
                        >
                          {item.status === "Retida"
                            ? `Indicado: ${formatBRL(item.indicado).replace(",00", "")} · Cadastrado: ${formatBRL(item.cadastrado).replace(",00", "")} · Impedimento CAUC`
                            : item.status === "Formalizada"
                              ? `Indicado: ${formatBRL(item.indicado).replace(",00", "")} · Cadastrado: ${formatBRL(item.cadastrado).replace(",00", "")} · Empenhado: ${formatBRL(item.empenhado)}`
                              : `Indicado: ${formatBRL(item.indicado).replace(",00", "")} · Empenhado: ${formatBRL(item.empenhado).replace(",00", "")} · Pago: ${item.pago > 0 ? formatBRL(item.pago).replace(",00", "") : "R$ 0,00"}`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCnpjModalEmenda(item)}
                          className="px-2.5 py-1.5 rounded bg-light-surface-variant/70 dark:bg-dark-surface-variant/70 border border-light-outline-variant dark:border-dark-outline-variant font-mono text-label-sm text-light-primary dark:text-dark-primary cursor-pointer"
                        >
                          CNPJ {item.cnpj}
                        </button>
                        <button
                          type="button"
                          onClick={() => setProgramModalEmenda(item)}
                          className="px-2.5 py-1.5 rounded bg-light-surface-variant/70 dark:bg-dark-surface-variant/70 border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer"
                        >
                          Programa
                        </button>
                        {item.status === "Retida" ? (
                          <Link
                            href="/alertas-execucao"
                            className="px-3 py-1.5 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error text-label-sm"
                          >
                            Resolver impedimento
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setTimelineTrack("Todas");
                              setTimelineModalEmenda(item);
                            }}
                            className="px-3 py-1.5 rounded bg-light-surface-variant dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-label-sm cursor-pointer"
                          >
                            Linha do tempo
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </details>
              );
            })
          )}

          {/* RODAPÉ DE PAGINAÇÃO */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              Exibindo 1–{filtered.length} de 28 emendas sincronizadas
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-outline dark:text-dark-outline cursor-pointer"
              >
                Anterior
              </button>
              {[1, 2, 3].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCurrentPage(p)}
                  className={
                    currentPage === p
                      ? "px-2.5 py-1 rounded prime-gradient text-light-on-primary text-label-sm tabular-nums cursor-pointer"
                      : "px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface tabular-nums cursor-pointer"
                  }
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(3, p + 1))}
                className="px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer"
              >
                Próxima
              </button>
            </div>
          </div>

          {/* LIMITES DA CONSULTA */}
          <div className="bg-light-surface dark:bg-dark-surface rounded-lg atomic-border px-gutter-md py-3">
            <button
              type="button"
              onClick={() => setLimitsOpen((v) => !v)}
              aria-expanded={limitsOpen}
              className="w-full cursor-pointer flex items-center justify-between gap-3 text-left"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                  Cobertura e interpretação
                </span>
                <strong className="font-headline text-body-md text-light-on-surface dark:text-dark-on-surface">
                  Limites da consulta
                </strong>
                <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Cobertura parcial e regras de leitura dos valores oficiais
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-light-outline transition-transform ${
                  limitsOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>
            {limitsOpen && (
              <p className="mt-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Valores coletivos (RP8) exibem dotações institucionais sem atribuição pessoal.
                Exercícios ou fontes sem retorno público não equivalem a zero.
              </p>
            )}
          </div>
        </section>
      )}

      {/* TABELA ESTRUTURADA DE 9 COLUNAS (ALTERNÂNCIA OPCIONAL) */}
      {viewMode === "table" && (
        <section className="bg-light-surface/75 dark:bg-dark-surface/75 rounded-lg shadow-soft-premium atomic-border overflow-hidden flex flex-col backdrop-blur-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/60 dark:bg-dark-surface-variant/60">
                  <th className="py-3 pl-gutter-sm pr-1.5 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                    Proposta
                  </th>
                  <th className="py-3 px-1.5 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                    Tipo
                  </th>
                  <th className="py-3 px-1.5 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                    Proponente / Beneficiário
                  </th>
                  <th className="py-3 px-1.5 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                    CNPJ
                  </th>
                  <th className="py-3 px-1.5 text-label-sm uppercase text-light-outline dark:text-dark-outline">
                    Situação
                  </th>
                  <th className="py-3 px-1.5 text-label-sm uppercase text-light-outline dark:text-dark-outline text-right">
                    Indicado
                  </th>
                  <th className="py-3 px-1.5 text-label-sm uppercase text-light-outline dark:text-dark-outline text-right">
                    Cadastrado
                  </th>
                  <th className="py-3 px-1.5 text-label-sm uppercase text-light-outline dark:text-dark-outline text-right">
                    Empenhado
                  </th>
                  <th className="py-3 pl-1.5 pr-gutter-sm text-label-sm uppercase text-light-outline dark:text-dark-outline text-right">
                    Ordem bancária
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filtered.map((item) => {
                  const rowExpanded = Boolean(openTableDetails[item.id]);
                  return (
                    <React.Fragment key={item.id}>
                      <tr
                        onClick={() =>
                          setOpenTableDetails((prev) => ({
                            ...prev,
                            [item.id]: !prev[item.id],
                          }))
                        }
                        className={`transition-colors duration-state-change cursor-pointer ${
                          rowExpanded
                            ? "bg-light-primary-container/20 dark:bg-dark-primary-container/15"
                            : "hover:bg-light-surface-variant/40 dark:hover:bg-dark-surface-variant/40"
                        }`}
                      >
                        <td className="py-3 pl-gutter-sm pr-1.5 align-top">
                          <div className="flex items-center gap-1">
                            {rowExpanded ? (
                              <ChevronDown
                                className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <ChevronRight
                                className="w-4 h-4 text-light-outline dark:text-dark-outline shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <div className="flex flex-col">
                              <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                                {item.proposta}
                              </span>
                              <span
                                className={`text-label-sm whitespace-nowrap ${
                                  item.fonteBadgeTone === "secondary"
                                    ? "text-light-secondary dark:text-dark-secondary"
                                    : item.fonteBadgeTone === "primary"
                                      ? "text-light-primary dark:text-dark-primary"
                                      : item.fonteBadgeTone === "tertiary"
                                        ? "text-light-on-tertiary-container dark:text-dark-tertiary"
                                        : "text-light-error dark:text-dark-error"
                                }`}
                              >
                                {item.fonte}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-1.5 align-top">
                          <span className="inline-flex px-2 py-0.5 rounded-sm bg-light-surface-variant dark:bg-dark-surface-variant text-label-sm text-light-on-surface dark:text-dark-on-surface">
                            {item.rp}
                          </span>
                        </td>
                        <td className="py-3 px-1.5 align-top">
                          <div className="flex flex-col">
                            <span className="text-body-sm text-light-on-surface dark:text-dark-on-surface">
                              {item.proponente}
                            </span>
                            <span className="text-label-sm text-light-outline dark:text-dark-outline whitespace-nowrap">
                              {item.beneficiarioLocal}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-1.5 align-top">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCnpjModalEmenda(item);
                            }}
                            className="font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums hover:underline whitespace-nowrap cursor-pointer"
                          >
                            {item.cnpj}
                          </button>
                        </td>
                        <td className="py-3 px-1.5 align-top">
                          <div className="flex flex-col gap-0.5">
                            <span
                              className={`inline-flex w-fit items-center gap-1.5 px-2 py-0.5 rounded-full text-label-sm ${
                                item.status === "Pago"
                                  ? "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"
                                  : item.status === "Empenhado"
                                    ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container"
                                    : item.status === "Formalizada"
                                      ? "bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container"
                                      : "bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container"
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  item.status === "Pago"
                                    ? "bg-paid"
                                    : item.status === "Empenhado"
                                      ? "bg-committed"
                                      : item.status === "Formalizada"
                                        ? "bg-formalized"
                                        : "bg-light-error dark:bg-dark-error"
                                }`}
                              />
                              <span>{item.status}</span>
                            </span>
                            <span
                              className={`text-label-sm ${
                                item.status === "Retida"
                                  ? "text-light-error dark:text-dark-error"
                                  : item.status === "Formalizada"
                                    ? "text-light-on-tertiary-container dark:text-dark-on-tertiary-container"
                                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                              }`}
                            >
                              {item.statusSub}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-1.5 align-top text-right">
                          <span className="text-body-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                            {formatBRL(item.indicado).replace(",00", "")}
                          </span>
                        </td>
                        <td className="py-3 px-1.5 align-top text-right">
                          <span className="text-body-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                            {formatBRL(item.cadastrado).replace(",00", "")}
                          </span>
                        </td>
                        <td className="py-3 px-1.5 align-top text-right">
                          {item.status === "Retida" ? (
                            <span className="text-body-sm text-light-error dark:text-dark-error tabular-nums">
                              Pendência CAUC
                            </span>
                          ) : item.empenhado > 0 ? (
                            <div className="flex flex-col items-end">
                              <span className="text-body-sm text-light-primary dark:text-dark-primary tabular-nums">
                                {formatBRL(item.empenhado).replace(",00", "")}
                              </span>
                              {item.neCodigo && item.id !== "em-1" && item.id !== "em-3" && (
                                <span className="font-mono text-mono-sm text-light-outline dark:text-dark-outline">
                                  {item.neCodigo}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-body-sm text-light-outline dark:text-dark-outline tabular-nums">
                              R$ 0,00
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-1.5 pr-gutter-sm align-top text-right">
                          {item.pago > 0 ? (
                            <div className="flex flex-col items-end">
                              <span className="text-body-sm text-light-secondary dark:text-dark-secondary tabular-nums">
                                {formatBRL(item.pago).replace(",00", "")}
                              </span>
                              {item.obCodigo && (
                                <span className="font-mono text-mono-sm text-light-outline dark:text-dark-outline">
                                  OB {item.obCodigo.replace("2026OB", "").replace("OB ", "")}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-body-sm text-light-outline dark:text-dark-outline">—</span>
                          )}
                        </td>
                      </tr>

                      {/* CARD EXPANSÍVEL DA LINHA */}
                      {rowExpanded && (
                        <tr className="bg-light-surface-variant/30 dark:bg-dark-surface-variant/30">
                          <td colSpan={9} className="px-gutter-md py-gutter-md">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
                              <div className="rounded-md bg-light-surface dark:bg-dark-surface p-gutter-md atomic-border flex flex-col gap-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full bg-paid" />
                                    <span className="text-label-sm uppercase text-light-secondary dark:text-dark-secondary">
                                      Dado Oficial Sincronizado ({item.fonte})
                                    </span>
                                  </div>
                                  <span className="font-mono text-mono-sm text-light-outline dark:text-dark-outline">
                                    {item.sincLabel}
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-3 pt-1">
                                  <div className="flex flex-col">
                                    <span className="text-label-sm text-light-outline dark:text-dark-outline">
                                      Nota de Empenho
                                    </span>
                                    <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                                      {item.neCodigo || "Não emitida"}
                                    </span>
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="text-label-sm text-light-outline dark:text-dark-outline">
                                      Ordem Bancária
                                    </span>
                                    <span className="font-mono text-mono-sm text-light-secondary dark:text-dark-secondary">
                                      {item.obCodigo || "Pendente"}
                                    </span>
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="text-label-sm text-light-outline dark:text-dark-outline">
                                      Ação Orçamentária
                                    </span>
                                    <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
                                      {item.acao} • {item.eixo}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="rounded-md bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 p-gutter-md border border-dashed border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <FileEdit
                                      className="w-4 h-4 text-light-on-tertiary-container dark:text-dark-tertiary"
                                      aria-hidden="true"
                                    />
                                    <span className="text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                      Registro Manual do Gabinete
                                    </span>
                                  </div>
                                  <span className="px-2 py-0.5 rounded-sm bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container text-label-sm">
                                    Interno
                                  </span>
                                </div>
                                <p className="text-body-sm text-light-on-surface dark:text-dark-on-surface text-pretty">
                                  {item.registroManual}
                                </p>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* RODAPÉ DE PAGINAÇÃO DA TABELA */}
          <div className="px-gutter-md py-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-3 bg-light-surface-variant/30 dark:bg-dark-surface-variant/30">
            <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              Exibindo 1–{filtered.length} de 28 emendas sincronizadas
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-outline dark:text-dark-outline cursor-pointer"
              >
                Anterior
              </button>
              {[1, 2, 3].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCurrentPage(p)}
                  className={
                    currentPage === p
                      ? "px-2.5 py-1 rounded prime-gradient text-light-on-primary text-label-sm tabular-nums cursor-pointer"
                      : "px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface tabular-nums cursor-pointer"
                  }
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(3, p + 1))}
                className="px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer"
              >
                Próxima
              </button>
            </div>
          </div>
        </section>
      )}

      {/* MODAL 1: DESCRIÇÕES (PROGRAMAS PUBLICADOS + OBJETOS DAS PROPOSTAS) */}
      <Modal
        open={Boolean(programModalEmenda)}
        onClose={() => setProgramModalEmenda(null)}
        title={`Descrições · emenda ${programModalEmenda?.codigo ?? ""}`}
        subtitle="Textos publicados pelas fontes vinculadas a esta emenda."
      >
        {programModalEmenda && (
          <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2">
              <h4 className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                Programas publicados
              </h4>
              <article className="p-3 rounded-md bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="font-headline text-body-md text-light-on-surface dark:text-dark-on-surface">
                    {programModalEmenda.programaNome}
                  </strong>
                  <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                    Programa {programModalEmenda.programaCodigo}
                  </span>
                </div>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {programModalEmenda.programaDescricao}
                </p>
              </article>
            </section>

            <section className="flex flex-col gap-2">
              <h4 className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                Objetos das propostas
              </h4>
              <article className="p-3 rounded-md bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="font-mono text-body-sm text-light-on-surface dark:text-dark-on-surface">
                    Proposta {programModalEmenda.proposta}
                  </strong>
                  <span className="px-2 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm">
                    {programModalEmenda.fonte} — portal público
                  </span>
                </div>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {programModalEmenda.titulo} ({programModalEmenda.instrumentoMeta}).
                </p>
              </article>
            </section>

            <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant flex justify-end">
              <button
                type="button"
                onClick={() => setProgramModalEmenda(null)}
                className="px-4 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL 2: LINHA DO TEMPO */}
      <Modal
        open={Boolean(timelineModalEmenda)}
        onClose={() => setTimelineModalEmenda(null)}
        title={`Linha do tempo · emenda ${timelineModalEmenda?.codigo ?? ""}`}
        subtitle="Eventos datados publicados pelas fontes. Situação e pagamento de uma proposta não são atribuídos automaticamente à emenda inteira."
      >
        {timelineModalEmenda && (
          <div className="flex flex-col gap-4">
            <div
              className="pb-3 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Trilhas da linha do tempo"
            >
              {(["Todas", "SIOP", "FNS", "Execução"] as const).map((tr) => (
                <button
                  key={tr}
                  type="button"
                  onClick={() => setTimelineTrack(tr)}
                  className={
                    timelineTrack === tr
                      ? "px-3 py-1 rounded-full text-label-sm prime-gradient text-light-on-primary shadow-soft-btn cursor-pointer"
                      : "px-3 py-1 rounded-full text-label-sm bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface cursor-pointer"
                  }
                >
                  {tr}
                </button>
              ))}
            </div>

            <ol className="relative border-l-2 border-light-outline-variant dark:border-dark-outline-variant ml-2.5 flex flex-col gap-4">
              {timelineModalEmenda.timeline
                .filter((ev) => timelineTrack === "Todas" || ev.track === timelineTrack)
                .map((ev, idx) => (
                  <li key={`${ev.isoDate}-${idx}`} className="pl-5 relative">
                    <span
                      className={
                        ev.highlight === "paid"
                          ? "w-3 h-3 rounded-full bg-paid ring-4 ring-light-secondary-container dark:ring-dark-secondary-container absolute -left-[7px] top-1"
                          : ev.highlight === "committed"
                            ? "w-2.5 h-2.5 rounded-full prime-gradient absolute -left-[6px] top-1.5"
                            : "w-2.5 h-2.5 rounded-full bg-light-outline dark:bg-dark-outline absolute -left-[6px] top-1.5"
                      }
                      aria-hidden="true"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <time
                        dateTime={ev.isoDate}
                        className={`font-mono text-mono-sm font-semibold ${
                          ev.highlight === "paid"
                            ? "text-light-secondary dark:text-dark-secondary"
                            : ev.highlight === "committed"
                              ? "text-light-primary dark:text-dark-primary"
                              : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        }`}
                      >
                        {ev.date}
                      </time>
                      <strong className="text-body-md text-light-on-surface dark:text-dark-on-surface">
                        {ev.title}
                      </strong>
                      <span
                        className={`px-2 py-0.5 rounded-full text-label-sm ${
                          ev.highlight === "paid"
                            ? "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"
                            : ev.highlight === "committed"
                              ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container"
                              : "bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        }`}
                      >
                        {ev.track}
                      </span>
                    </div>
                    {ev.description && (
                      <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                        {ev.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-label-sm text-light-outline dark:text-dark-outline mt-1">
                      <span>Fonte: {ev.source}</span>
                      <span>Registro: {ev.registro}</span>
                    </div>
                  </li>
                ))}
            </ol>

            <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant flex justify-end">
              <button
                type="button"
                onClick={() => setTimelineModalEmenda(null)}
                className="px-4 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL 3: PERFIL DO CNPJ */}
      <Modal
        open={Boolean(cnpjModalEmenda)}
        onClose={() => setCnpjModalEmenda(null)}
        title={`Perfil do CNPJ ${cnpjModalEmenda?.cnpj ?? ""}`}
        subtitle="Dados básicos do cadastro empresarial."
        maxWidth="max-w-lg"
      >
        {cnpjModalEmenda && (
          <div className="flex flex-col gap-3">
            <h4 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              {cnpjModalEmenda.cnpjRazaoSocial}
            </h4>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-md bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-body-sm">
              <div>
                <dt className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                  Nome fantasia
                </dt>
                <dd className="text-light-on-surface dark:text-dark-on-surface font-medium mt-0.5">
                  {cnpjModalEmenda.cnpjNomeFantasia}
                </dd>
              </div>
              <div>
                <dt className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                  Situação cadastral
                </dt>
                <dd className="text-light-secondary dark:text-dark-secondary font-medium mt-0.5">
                  Ativa
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                  Atividade principal
                </dt>
                <dd className="text-light-on-surface dark:text-dark-on-surface mt-0.5">
                  {cnpjModalEmenda.cnpjAtividade}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-label-sm uppercase text-light-outline dark:text-dark-outline">
                  Localidade
                </dt>
                <dd className="text-light-on-surface dark:text-dark-on-surface mt-0.5">
                  {cnpjModalEmenda.municipio} · {cnpjModalEmenda.uf}
                </dd>
              </div>
            </dl>
            <p className="text-label-sm text-light-outline dark:text-dark-outline">
              Fonte: Receita Federal (BrasilAPI)
            </p>
            <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
              <Link
                href="/beneficiarios-entidades"
                onClick={() => setCnpjModalEmenda(null)}
                className="inline-flex items-center gap-1 text-label-sm text-light-primary dark:text-dark-primary hover:underline"
              >
                <span>Ver dados completos</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={() => setCnpjModalEmenda(null)}
                className="px-4 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function DetalheEmendaView() {
  const { showToast } = useMandato();
  const [selectedCode, setSelectedCode] = useState(EMENDAS_DATA[0].codigo);
  const [note, setNote] = useState(
    "Ofício nº 412/2026 protocolado junto à Secretaria de Atenção Especializada para liberação da 2ª parcela."
  );

  const emenda = EMENDAS_DATA.find((e) => e.codigo === selectedCode) ?? EMENDAS_DATA[0];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow={`Auditoria Completa • ${emenda.rp} • ${emenda.eixo}`}
        title={`${emenda.codigo} — ${emenda.objeto}`}
        description={`Beneficiário: ${emenda.beneficiario} (CNPJ ${emenda.cnpj}) • ${emenda.municipio} — ${emenda.uf}`}
        actions={
          <select
            value={selectedCode}
            onChange={(e) => setSelectedCode(e.target.value)}
            aria-label="Selecionar emenda"
            className="px-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm font-mono"
          >
            {EMENDAS_DATA.map((em) => (
              <option key={em.codigo} value={em.codigo}>
                {em.codigo} — {em.municipio}
              </option>
            ))}
          </select>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-outline">Dotação LOA</span>
          <p className="font-display text-headline-md tabular-nums mt-1">{formatBRL(emenda.dotacao)}</p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-outline">Indicado SIOP</span>
          <p className="font-display text-headline-md tabular-nums mt-1">{formatBRL(emenda.indicado)}</p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">Empenhado</span>
          <p className="font-display text-headline-md text-light-primary dark:text-dark-primary tabular-nums mt-1">
            {formatBRL(emenda.empenhado)}
          </p>
        </CursorCard>
        <CursorCard className="p-gutter-md">
          <span className="text-label-sm uppercase text-light-secondary dark:text-dark-secondary">Pago</span>
          <p className="font-display text-headline-md text-light-secondary dark:text-dark-secondary tabular-nums mt-1">
            {formatBRL(emenda.pago)}
          </p>
        </CursorCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">
        <GlassPanel className="lg:col-span-7 p-gutter-lg flex flex-col gap-4">
          <h2 className="font-headline text-title-md">Linha do Tempo Oficial (SIOP / SIAFI / Transferegov)</h2>
          <div className="flex flex-col gap-3">
            {[
              { step: "1. Indicação no SIOP", date: "14/03/2026", detail: "Beneficiário cadastrado e plano de trabalho aprovado", done: true },
              { step: "2. Análise de Impedimento Técnico", date: "28/04/2026", detail: "Parecer técnico nº 1842/FNS sem restrições", done: true },
              { step: "3. Nota de Empenho (NE)", date: "19/08/2026", detail: `NE 2026NE800412 emitida (${formatBRL(emenda.empenhado)})`, done: emenda.empenhado > 0 },
              { step: "4. Ordem Bancária (OB)", date: emenda.pago > 0 ? "04/11/2026" : "Pendente", detail: emenda.pago > 0 ? `Repasse creditado (${formatBRL(emenda.pago)})` : "Aguardando liquidação e liberação financeira", done: emenda.pago > 0 },
            ].map((ev) => (
              <div key={ev.step} className="flex items-start gap-3 p-3 rounded bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 atomic-border">
                {ev.done ? (
                  <CheckCircle2 className="w-5 h-5 text-light-secondary dark:text-dark-secondary shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-5 h-5 text-light-tertiary dark:text-dark-tertiary shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-body-sm">{ev.step}</span>
                    <span className="font-mono text-mono-sm text-light-outline tabular-nums">{ev.date}</span>
                  </div>
                  <p className="text-body-sm text-light-on-surface-variant mt-0.5">{ev.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </GlassPanel>

        <GlassPanel className="lg:col-span-5 p-gutter-lg flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-md">Registro Interno do Gabinete</h2>
            <Badge tone="neutral">Uso interno</Badge>
          </div>
          <p className="text-body-sm text-light-on-surface-variant">
            Anotações registradas aqui ficam visíveis apenas para a equipe autorizada do Gabinete 412 e não alteram dados oficiais do SIOP.
          </p>
          <textarea
            rows={4}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full p-3 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-sm text-light-outline">Prazo crítico: {emenda.prazo}</span>
            <button
              type="button"
              onClick={() => showToast(`Anotação da emenda ${emenda.codigo} salva com sucesso.`, "success")}
              className="px-4 py-2 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
            >
              Salvar Acompanhamento
            </button>
          </div>
        </GlassPanel>
      </div>
    </div>
  );
}

export function ConsultaProgramasView() {
  const { showToast } = useMandato();
  const [search, setSearch] = useState("");
  const list = PROGRAMAS_DATA.filter(
    (p) =>
      p.titulo.toLowerCase().includes(search.toLowerCase()) ||
      p.orgao.toLowerCase().includes(search.toLowerCase()) ||
      p.codigo.includes(search)
  );

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Janelas de Captação • Transferegov"
        title="Consulta de Programas Ministeriais"
        description="Editais abertos, tetos orçamentários e municípios da base eleitoral aptos a receber indicações."
      />
      <GlassPanel className="p-gutter-md">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-outline" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por código do programa, ministério ou objeto..."
            className="w-full pl-9 pr-3 py-2 rounded bg-light-surface dark:bg-dark-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-body-sm"
          />
        </div>
      </GlassPanel>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        {list.map((prog) => (
          <CursorCard key={prog.codigo} className="p-gutter-lg flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                  {prog.codigo}
                </span>
                <Badge
                  tone={
                    prog.status.includes("crítico")
                      ? "error"
                      : prog.status.includes("Encerrando")
                        ? "tertiary"
                        : "secondary"
                  }
                >
                  {prog.status}
                </Badge>
              </div>
              <span className="text-label-sm text-light-outline">{prog.orgao}</span>
              <h2 className="font-headline text-title-md">{prog.titulo}</h2>
            </div>
            <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2 text-body-sm">
              <div>
                <span className="text-light-outline block text-[11px]">Teto / Encerramento</span>
                <strong className="tabular-nums">
                  {prog.teto} • {prog.prazoFim}
                </strong>
              </div>
              <button
                type="button"
                onClick={() =>
                  showToast(`Programa ${prog.codigo} vinculado à fila de indicações (${prog.elegiveis} municípios elegíveis).`, "success")
                }
                className="px-3 py-1.5 rounded prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
              >
                Indicar ({prog.elegiveis} aptos)
              </button>
            </div>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}

export function RestosAPagarView() {
  const [selectedRp, setSelectedRp] = useState<"Todos" | "RP6" | "RP7" | "RP8">("Todos");
  const rows = [
    { rp: "RP6", nome: "Individuais Impositivas", dotado: 31200000, rapInscrito: 8420000, rapPago: 5110000, riscoPrescricao: "R$ 420.000,00" },
    { rp: "RP7", nome: "Bancada Estadual (SP)", dotado: 4200000, rapInscrito: 2150000, rapPago: 1320000, riscoPrescricao: "R$ 190.000,00" },
    { rp: "RP8", nome: "Transferências Especiais & Comissão", dotado: 2440000, rapInscrito: 650000, rapPago: 650000, riscoPrescricao: "R$ 0,00" },
  ].filter((r) => selectedRp === "Todos" || r.rp === selectedRp);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Classificação Orçamentária • RP6, RP7, RP8 & RAP"
        title="Emendas por Resultado Primário e Restos a Pagar"
        description="Monitoramento de saldos inscritos em Restos a Pagar Não Processados (RPNP) com risco de cancelamento ao final do exercício."
      />
      <div className="flex flex-wrap gap-2">
        {(["Todos", "RP6", "RP7", "RP8"] as const).map((rp) => (
          <button
            key={rp}
            type="button"
            onClick={() => setSelectedRp(rp)}
            className={
              selectedRp === rp
                ? "px-3.5 py-1.5 rounded-full prime-gradient text-light-on-primary text-label-sm shadow-soft-btn"
                : "px-3.5 py-1.5 rounded-full bg-light-surface dark:bg-dark-surface atomic-border text-label-sm"
            }
          >
            {rp}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        {rows.map((r) => (
          <CursorCard key={r.rp} className="p-gutter-lg flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <Badge tone="primary">{r.rp}</Badge>
              <span className="text-label-sm text-light-error dark:text-dark-error tabular-nums">
                Risco: {r.riscoPrescricao}
              </span>
            </div>
            <h2 className="font-headline text-title-md">{r.nome}</h2>
            <div className="flex flex-col gap-1.5 text-body-sm pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">Dotação Exercício</span>
                <strong className="tabular-nums">{formatBRL(r.dotado)}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">RAP Inscrito</span>
                <strong className="tabular-nums text-light-primary dark:text-dark-primary">
                  {formatBRL(r.rapInscrito)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant">RAP Liquidado / Pago</span>
                <strong className="tabular-nums text-light-secondary dark:text-dark-secondary">
                  {formatBRL(r.rapPago)}
                </strong>
              </div>
            </div>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}

export function AcompanhamentoKanbanView() {
  const { showToast } = useMandato();
  const [items, setItems] = useState<EmendaItem[]>(EMENDAS_DATA);
  const [priorityFilter, setPriorityFilter] = useState<"Todas" | "Crítica" | "Alta" | "Média">("Todas");

  const columns: { id: EmendaItem["kanbanCol"]; title: string; tone: "neutral" | "tertiary" | "primary" | "secondary" }[] = [
    { id: "indicacao", title: "Indicação SIOP", tone: "neutral" },
    { id: "analise", title: "Análise Técnica", tone: "tertiary" },
    { id: "empenho", title: "Empenho Emitido", tone: "primary" },
    { id: "liquidacao", title: "Liquidação", tone: "primary" },
    { id: "pago", title: "Pago / Efetivado", tone: "secondary" },
  ];

  function moveStage(id: string, dir: 1 | -1) {
    const order: EmendaItem["kanbanCol"][] = ["indicacao", "analise", "empenho", "liquidacao", "pago"];
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const idx = order.indexOf(it.kanbanCol);
        const nextIdx = Math.min(order.length - 1, Math.max(0, idx + dir));
        const nextCol = order[nextIdx];
        showToast(`${it.codigo} movida para "${columns[nextIdx].title}".`, "success");
        return { ...it, kanbanCol: nextCol };
      })
    );
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Fluxo Operacional • Destravamento"
        title="Acompanhamento de Emendas (Kanban)"
        description="Gerencie gargalos técnicos entre indicação, análise ministerial, empenho e liquidação financeira."
        actions={
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-4 h-4 text-light-outline mr-1" />
            {(["Todas", "Crítica", "Alta", "Média"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriorityFilter(p)}
                className={
                  priorityFilter === p
                    ? "px-3 py-1 rounded-full prime-gradient text-light-on-primary text-label-sm"
                    : "px-3 py-1 rounded-full bg-light-surface dark:bg-dark-surface atomic-border text-label-sm"
                }
              >
                {p}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-gutter-md items-start">
        {columns.map((col) => {
          const cards = items.filter(
            (i) => i.kanbanCol === col.id && (priorityFilter === "Todas" || i.prioridade === priorityFilter)
          );
          return (
            <GlassPanel key={col.id} className="p-3 flex flex-col gap-3 min-h-[380px]">
              <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
                <span className="font-headline text-label-lg">{col.title}</span>
                <Badge tone={col.tone}>{cards.length}</Badge>
              </div>
              <div className="flex flex-col gap-2.5">
                {cards.map((card) => (
                  <div
                    key={card.id}
                    className="p-3 rounded-md bg-light-surface dark:bg-dark-surface-variant atomic-border shadow-soft-btn flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[11px] font-semibold text-light-primary dark:text-dark-primary">
                        {card.codigo}
                      </span>
                      <Badge tone={card.prioridade === "Crítica" ? "error" : card.prioridade === "Alta" ? "tertiary" : "neutral"}>
                        {card.prioridade}
                      </Badge>
                    </div>
                    <p className="text-body-sm font-medium line-clamp-2">{card.objeto}</p>
                    <div className="text-[12px] text-light-on-surface-variant flex justify-between tabular-nums">
                      <span>{card.municipio}</span>
                      <strong>{formatBRL(card.dotacao)}</strong>
                    </div>
                    <div className="flex items-center justify-between pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                      <button
                        type="button"
                        onClick={() => moveStage(card.id, -1)}
                        disabled={col.id === "indicacao"}
                        className="text-[11px] px-2 py-0.5 rounded bg-light-surface-variant dark:bg-dark-surface disabled:opacity-30"
                      >
                        ← Recuar
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStage(card.id, 1)}
                        disabled={col.id === "pago"}
                        className="text-[11px] px-2 py-0.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container disabled:opacity-30"
                      >
                        Avançar →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </GlassPanel>
          );
        })}
      </div>
    </div>
  );
}

export function BeneficiariosEntidadesView() {
  const [search, setSearch] = useState("");
  const entities = [
    { nome: "Irmandade Santa Casa de Campinas", cnpj: "46.040.008/0001-12", tipo: "Entidade Filantrópica", cidade: "Campinas — SP", cauc: "Regular", total: 1800000 },
    { nome: "Prefeitura Municipal de Sorocaba", cnpj: "46.634.044/0001-74", tipo: "Administração Pública", cidade: "Sorocaba — SP", cauc: "Regular", total: 1900000 },
    { nome: "Consórcio Intermunicipal Alto Mogiana", cnpj: "19.845.220/0001-08", tipo: "Consórcio Público", cidade: "Franca — SP", cauc: "Pendência vence em 9d", total: 1650000 },
    { nome: "Fundo Municipal de Saúde de Ribeirão Preto", cnpj: "56.024.581/0001-56", tipo: "Fundo Público", cidade: "Ribeirão Preto — SP", cauc: "Regular", total: 2800000 },
    { nome: "Prefeitura Municipal de Guarulhos", cnpj: "46.319.000/0001-50", tipo: "Administração Pública", cidade: "Guarulhos — SP", cauc: "Regular", total: 2450000 },
  ].filter((e) => e.nome.toLowerCase().includes(search.toLowerCase()) || e.cidade.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        eyebrow="Regularidade Fiscal • CAUC / CNPJ"
        title="Beneficiários e Entidades"
        description="Monitoramento da adimplência fiscal (CAUC/FGTS/Receita Federal) de prefeituras e entidades receptoras."
      />
      <GlassPanel className="p-gutter-md flex items-center gap-3">
        <Search className="w-4 h-4 text-light-outline" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por entidade, CNPJ ou município..."
          className="flex-1 bg-transparent text-body-sm focus:outline-none"
        />
      </GlassPanel>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        {entities.map((ent) => (
          <CursorCard key={ent.cnpj} className="p-gutter-lg flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-headline text-title-md">{ent.nome}</h2>
                  <p className="font-mono text-mono-sm text-light-outline">{ent.cnpj}</p>
                </div>
              </div>
              <Badge tone={ent.cauc === "Regular" ? "secondary" : "tertiary"}>{ent.cauc}</Badge>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-body-sm">
              <span>{ent.cidade} • {ent.tipo}</span>
              <strong className="tabular-nums">{formatBRL(ent.total)}</strong>
            </div>
          </CursorCard>
        ))}
      </div>
    </div>
  );
}
