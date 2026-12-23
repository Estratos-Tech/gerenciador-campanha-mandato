"use client";
import { SpatialButton } from "@/design-system";

import { AmendmentCoveragePanel } from "./AmendmentCoveragePanel";
import { LoadingIndicator } from "@/components/ui/LoadingIndicator";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, Info, History, Check, LoaderCircle } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { amendmentsCall, savedDetailQuery } from "@/lib/backend/amendments";
import { prototypeAmendment } from "@/lib/legacy-amendments/amendment-prototype-model";
import { legacyAmendment } from "@/lib/legacy-amendments/adapter";
import {
  reportMoney,
  reportSources,
} from "@/lib/legacy-amendments/amendment-report-projection";
import { metricReason } from "@/lib/legacy-amendments/amendment-financial-summary";
import type { Row } from "@/lib/legacy-amendments/amendments-types";
import {
  consultAmendment,
  type Observation,
} from "@/lib/amendment-consultation";
import {
  ConsultationDialog,
  DescriptionDialog,
  TimelineDialog,
} from "./AmendmentConsultationDialogs";
import { LegacyAmendmentTable } from "./LegacyAmendmentTable";
import type { ListedAmendment } from "./AmendmentConsultationResults";
import "./AmendmentLegacyCard.css";
import "./AmendmentStitchCard.css";

type Props = {
  row: ListedAmendment;
  expanded: boolean;
  onExpandedChange: (open: boolean) => void;
  tracked: boolean;
  canTrack: boolean;
  trackingDisabled: boolean;
  trackingSaving?: boolean;
  trackingUnavailable?: boolean;
  trackingError?: string;
  onTrack: () => void;
};
export function LegacyAmendmentCard({
  row,
  expanded,
  onExpandedChange,
  tracked,
  canTrack,
  trackingDisabled,
  trackingSaving = false,
  trackingUnavailable = false,
  trackingError,
  onTrack,
}: Props) {
  const { accessContext, hasPermission, sessionRevoked } = useMandato();
  const tenant = accessContext?.workspace?.tenantId || "";
  const authorized =
    !!tenant && !sessionRevoked && hasPermission("orcamento.emendas.read");
  const [disclosed, setDisclosed] = useState(false),
    [metricKey, setMetricKey] = useState(""),
    [modal, setModal] = useState<"info" | "timeline" | null>(null),
    [votes, setVotes] = useState(false),
    [coverageOpen, setCoverageOpen] = useState(false);
  const client = useQueryClient();
  const options = savedDetailQuery(tenant, row.year, row.code, row.revision);
  const detail = useQuery({
    ...options,
    enabled:
      authorized &&
      !row.collective &&
      expanded &&
      (disclosed || !!modal || !!metricKey),
  });
  const prefetch = () => {
    if (authorized && !row.collective) void client.prefetchQuery(options);
  };
  const base = useMemo(
    () =>
      legacyAmendment(
        detail.data?.row ||
          row.raw || {
            amendment: row.code,
            rows: row.collectiveRecords || [],
            essential: {
              year: row.year,
              rp: row.rp,
              beneficiaries: [],
              totalPaid: null,
            },
            paid: null,
            committed: null,
            paymentStatus: row.status,
            conflicts: [],
          },
      ),
    [row, detail.data],
  );
  const detailed = base;
  const tableView = useMemo(
    () => (row.card && !detail.data ? null : prototypeAmendment(detailed)),
    [row.card, detailed, detail.data],
  );
  const view = row.card || tableView!;
  const grouped = useMemo(
    () => consultAmendment(detailed.rows as Observation[], row.partial),
    [detailed, row.partial],
  );
  const metric = view.metrics.find((m) => m.key === metricKey);
  const label = view.proposal.label.replace(/\s*·\s*ver detalhes$/i, "");
  const badges = view.warningBadges.length
    ? view.warningBadges
    : [{ tone: "attention", label }];
  const coverageTone =
    view.coverageCode === "confirmed"
      ? "success"
      : view.coverageCode === "conflict"
        ? "critical"
        : "attention";
  const hasCoverageIssues = authorized && ((row.coverageIssueCount ?? 0) > 0 || row.coverageIssueCount == null);
  const coveragePanelId = `amendment-coverage-${row.year}-${row.code}-${row.collective ? "collective" : "individual"}`;
  const area = [
    ...new Set(
      detailed.rows.map((r) => r.budgetUnit?.slice(0, 2)).filter(Boolean),
    ),
  ];
  const sector =
    area.length === 1
      ? { "36": "Saúde", "55": "Assistência social", "26": "Educação" }[
          area[0]
        ] || "Execução geral"
      : "Execução geral";
  const detailStatus =
    !row.collective && !detail.data ? (
      detail.isError ? (
        <p role="alert">
          {detail.error.message}{" "}
          <SpatialButton variant="outline" onClick={() => void detail.refetch()}>
            Tentar novamente
          </SpatialButton>
        </p>
      ) : (
        <LoadingIndicator>Carregando detalhes do retrato…</LoadingIndicator>
      )
    ) : null;
  if (
    !authorized ||
    (detail.isError &&
      ["permission-denied", "unauthenticated"].includes(
        (detail.error as { code?: string }).code ?? "",
      ))
  )
    return <p role="alert">Acesso indisponível.</p>;
  return (
    <div className="legacy-emendaments">
      <details
        className={
          "amendment-card report-fidelity stitch-card bg-light-surface/75 card-surface shadow-soft-premium atomic-border " +
          {
            critical: "k-alerta",
            action: "k-acao",
            ok: "k-ok",
            neutral: "k-neutro",
          }[view.cardTone]
        }
        data-amendment-card
        aria-label={"Emenda " + row.code}
        open={expanded}
        onToggle={(e) => {
          if (e.currentTarget.open !== expanded)
            onExpandedChange(e.currentTarget.open);
        }}
      >
        <summary className="amendment-card-disclosure-summary">
          <span>
            <strong>
              Emenda {row.code} · Exercício {row.year} ·{" "}
              {row.card?.sector ?? sector}
            </strong>
            <small className="detail-badges amendment-card-summary-badges">
              {badges.map((b) => (
                <span key={b.label} className={"detail-badge " + b.tone}>
                  {b.label}
                </span>
              ))}
              <span className={"detail-badge " + coverageTone}>
                {view.coverage}
              </span>
              {tracked && (
                <span className="detail-badge ministry">Em acompanhamento</span>
              )}
            </small>
          </span>
          <span className="stitch-card-header-value">
            <span>
              {reportMoney(
                view.metrics.find(
                  (m) => m.key === "budget" && m.coverage === "confirmed",
                )?.amount ?? null,
              )}
            </span>
            <ChevronDown
              className="amendment-card-disclosure-chevron"
              size={20}
              aria-hidden="true"
            />
          </span>
        </summary>
        <div className="amendment-main">
          <div className="amendment-top">
            <div className="amendment-identity">
              <div className="amendment-title-row">
                <span className="stitch-card-classification">
                  {row.rp} · {view.kicker}
                </span>
                {view.linked?.endDate && (
                  <span className="deadline">
                    {view.deadlineLabel} · {view.linked.endDate}
                  </span>
                )}
              </div>
              <h3 className="amendment-title">
                <code>
                  {view.actions.length
                    ? "Ação " + view.actions.join(", ")
                    : "Ação não informada"}
                </code>
                <span> · {view.title}</span>
              </h3>
              <p className="amendment-meta">
                {view.identities.length > 0 && (
                  <>
                    Programa{" "}
                    <code>
                      {view.identities.map((p) => p.code).join(" / ")}
                    </code>{" "}
                    ·{" "}
                  </>
                )}
                Emenda <code>{row.code}</code> · Exercício {row.year}
              </p>
              <p className="amendment-meta">
                {view.units.length
                  ? "Unidade: " + view.units.join(" / ")
                  : "Órgão não informado"}{" "}
                · {view.modality}
              </p>
            </div>
            <div
              className="amendment-context-actions"
              role="group"
              aria-label={"Ações da emenda " + row.code}
            >
              <SpatialButton variant="outline"
                className="amendment-legislative-trigger"
                onClick={() => setModal("timeline")}
              >
                <History size={16} aria-hidden="true" /> Linha do tempo
              </SpatialButton>
              {authorized && !row.collective && (
                <SpatialButton variant="outline"
                  className="amendment-legislative-trigger"
                  aria-expanded={votes}
                  aria-haspopup="dialog"
                  onClick={() => setVotes(!votes)}
                >
                  Votações
                </SpatialButton>
              )}
              {canTrack && !row.collective && (
                <SpatialButton variant="outline"
                  className={
                    "amendment-legislative-trigger" +
                    (tracked ? " stitch-tracked" : "")
                  }
                  disabled={trackingDisabled || trackingSaving}
                  aria-busy={trackingSaving}
                  aria-pressed={tracked}
                  onClick={onTrack}
                >
                  {trackingSaving ? <LoaderCircle size={14} aria-hidden="true" className="motion-safe:animate-spin" /> : tracked && <Check size={14} aria-hidden="true" />}
                  {trackingSaving
                    ? "Salvando acompanhamento…"
                    : trackingUnavailable
                    ? "Acompanhamento indisponível"
                    : trackingDisabled
                    ? "Carregando acompanhamento…"
                    : tracked
                      ? "Remover acompanhamento"
                      : "Acompanhar emenda"}
                </SpatialButton>
              )}
              <Link
                className="amendment-legislative-trigger"
                href={
                  "/detalhe-emenda?codigo=" +
                  row.code +
                  (row.collective ? "&rp=" + row.rp : "")
                }
              >
                Abrir dossiê
              </Link>
              {hasCoverageIssues && (
                <SpatialButton variant="outline"
                  type="button"
                  className="amendment-legislative-trigger"
                  aria-expanded={coverageOpen}
                  aria-controls={coveragePanelId}
                  onClick={() => setCoverageOpen((value) => !value)}
                >
                  Ver pendências
                </SpatialButton>
              )}
            </div>
            {trackingError && <p role="alert" className="reference-note error-state">{trackingError}</p>}
          </div>
          {hasCoverageIssues && <AmendmentCoveragePanel year={row.year} revision={typeof row.revision === "string" ? row.revision : undefined} amendment={row.code} type={row.collective ? "collective" : "individual"} compact expanded={coverageOpen} panelId={coveragePanelId}/>}
          <aside
            className="amendment-program-description"
            aria-label="Descrição do programa"
          >
            <span>Programa</span>
            <strong title={row.program}>
              {view.identities
                .map((p) => p.name)
                .filter(Boolean)
                .join(" / ") || row.program}
            </strong>
            <SpatialButton variant="outline"
              type="button"
              className="amendment-legislative-trigger stitch-program-trigger"
              onClick={() => setModal("info")}
            >
              <Info size={16} aria-hidden="true" /> Info sobre programa e
              objetos
            </SpatialButton>
          </aside>
          <div className="amendment-values" aria-label="Valores da emenda">
            {view.metrics.map((m) => (
              <div className={"amendment-value value-" + m.key} key={m.key}>
                <SpatialButton variant="outline"
                  className="metric-trigger"
                  aria-expanded={metricKey === m.key}
                  onClick={() => setMetricKey(metricKey === m.key ? "" : m.key)}
                >
                  <span>
                    {m.label} <Info size={12} aria-hidden="true" />
                  </span>
                  <strong>
                    {reportMoney(m.coverage === "conflict" ? null : m.amount)}
                  </strong>
                </SpatialButton>
                <small data-coverage={m.coverage}>
                  {m.coverage === "confirmed"
                    ? "Confirmado"
                    : m.coverage === "partial"
                      ? "Parcial"
                      : "Não informado"}
                </small>
              </div>
            ))}
          </div>
          {metric && (
            <div
              className="card-metric-help"
              role="region"
              aria-label="Explicação do indicador"
            >
              <SpatialButton variant="outline"
                onClick={() => setMetricKey("")}
                aria-label="Fechar explicação"
              >
                ×
              </SpatialButton>
              <strong>{metric.label}</strong>
              <p>{metric.purpose}</p>
              <p>{metric.formula}</p>
              {base.financial && (
                <p>{metricReason(base.financial, metric.key)}</p>
              )}
              {base.financial && (
                <details>
                  <summary>Registros incluídos e excluídos</summary>
                  <ul>
                    {(["included", "excluded"] as const).flatMap((kind) =>
                      base.financial!.metrics[metric.key][kind].map((r, i) => (
                        <li key={kind + i}>
                          {kind === "included" ? "Incluído" : "Excluído"} ·{" "}
                          {reportSources[r.source] || r.source} ·{" "}
                          {r.sourceRecordId} · {reportMoney(r.value)} ·{" "}
                          {r.reason}
                        </li>
                      )),
                    )}
                  </ul>
                </details>
              )}
            </div>
          )}
          <p className="amendment-narrative">
            {row.collective ? "Vínculo coletivo publicado pelas fontes. " : ""}
            {view.summary}
            {row.card?.reconciliationAlert ||
              base.financial?.reconciliationAlert ||
              ""}
          </p>
        </div>
        <details
          className="amendment-details"
          onToggle={(e) => setDisclosed(e.currentTarget.open)}
        >
          <summary onFocus={prefetch} onMouseEnter={prefetch}>
            <span className="details-call">
              <span className="details-call-title">Propostas, empenhos e ordens bancárias</span>
              <span className="details-call-summary">{view.proposal.label}</span>
            </span>
            <span className="detail-badges">
              {view.warningBadges.map((b) => (
                <span key={b.label} className={"detail-badge " + b.tone}>
                  {b.label}
                </span>
              ))}
              {row.partial && (
                <span className="detail-badge partial">Cobertura parcial</span>
              )}
            </span>
          </summary>
          {expanded && disclosed && (
            <>
              {detail.isFetching && (
<LoadingIndicator compact>
                  {tableView?.table.length
                    ? "Atualizando propostas e instrumentos…"
                    : "Carregando propostas e instrumentos do retrato…"}
                </LoadingIndicator>
              )}
              {detail.isError && (
                <p className="reference-note" role="alert">
                  Não foi possível consultar as propostas. O retrato anterior
                  foi preservado.{" "}
                  <SpatialButton variant="outline"
                    className="ghost-button"
                    onClick={() => void detail.refetch()}
                  >
                    Tentar novamente
                  </SpatialButton>
                </p>
              )}
              {tableView && (
                <LegacyAmendmentTable
                  key={row.code + ":" + row.revision}
                  view={tableView}
                  amendment={row.code}
                />
              )}
              {!tableView?.table.length &&
                !detail.isFetching &&
                !detail.isError && (
                  <p className="reference-note">
                    Destinações e operações não individualizadas neste retrato.
                  </p>
                )}
            </>
          )}
        </details>
      </details>
      {metricKey && detail.isPending && !row.collective && (
        <LoadingIndicator>Carregando detalhes do retrato…</LoadingIndicator>
      )}
      {metricKey && detail.isError && (
        <p role="alert">
          {detail.error.message}{" "}
          <SpatialButton variant="outline" onClick={() => void detail.refetch()}>
            Tentar novamente
          </SpatialButton>
        </p>
      )}
      {votes && authorized && (
        <LegacyVotes
          tenant={tenant}
          code={row.code}
          year={row.year}
          close={() => setVotes(false)}
        />
      )}
      {modal === "info" && (
        <DescriptionDialog
          code={row.code}
          year={row.year}
          programs={
            detail.data?.row.programIdentities ??
            row.raw?.programIdentities ??
            row.card?.identities
          }
          detailStatus={detailStatus}
          parties={grouped.parties}
          close={() => setModal(null)}
        />
      )}
      {modal === "timeline" && (
        <TimelineDialog
          detailStatus={detailStatus}
          code={row.code}
          records={detailed.rows as Observation[]}
          close={() => setModal(null)}
        />
      )}
    </div>
  );
}

type Votes = {
  status: string;
  message: string;
  legislative?: {
    status: string;
    message: string;
    url?: string;
    items?: { code: string; title: string; value: string }[];
  };
  votings: {
    id: string;
    date: string;
    description: string;
    organ: string;
    url: string;
    evidenceUrl: string;
    evidenceQuote: string;
    reviewedAt: string;
    votes: {
      id: number;
      name: string;
      party: string;
      uf: string;
      vote: string;
    }[];
  }[];
};
const officialUrl = (value: string) => {
  try {
    const u = new URL(value);
    return u.protocol === "https:" &&
      (u.hostname === "camara.leg.br" || u.hostname.endsWith(".camara.leg.br"))
      ? u.href
      : undefined;
  } catch {
    return undefined;
  }
};
function LegacyVotes({
  tenant,
  code,
  year,
  close,
}: {
  tenant: string;
  code: string;
  year: number;
  close: () => void;
}) {
  const query = useQuery({
    queryKey: ["amendments", "votes", tenant, year, code],
    queryFn: () =>
      amendmentsCall<Votes>(tenant, "votes", { amendment: code, year }),
    staleTime: 300000,
  });
  return (
    <ConsultationDialog
      title={`Votações · emenda ${code}`}
      subtitle="Registro legislativo e votações com vínculo documental publicado nas fontes oficiais."
      close={close}
    >
      {query.isPending && <LoadingIndicator>Conferindo vínculos documentais…</LoadingIndicator>}
      {query.isError && (
        <p role="alert">
          Não foi possível verificar as evidências oficiais.{" "}
          <SpatialButton variant="outline" onClick={() => void query.refetch()}>Tentar novamente</SpatialButton>
        </p>
      )}
      {query.isSuccess && (
        <>
          <p>
            {query.data.status === "confirmed"
              ? "Votação individual com vínculo confirmado"
              : "Sem votação individual documentalmente vinculada"}
          </p>
          <p>{query.data.message}</p>
          {query.data.legislative && (
            <>
              <p>{query.data.legislative.message}</p>
              {officialUrl(query.data.legislative.url) && (
                <a
                  href={officialUrl(query.data.legislative.url)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Conferir documento oficial da Câmara
                </a>
              )}
              {query.data.legislative.items?.map((item, i) => (
                <p key={i}>
                  {item.title} · {item.value}
                </p>
              ))}
            </>
          )}
          {query.data.votings?.map((v) => (
            <article
              key={v.id}
              className="space-y-3 rounded-md atomic-border translucent-surface bg-light-surface-variant/40 p-3"
            >
              <h3 className="font-headline text-body-md text-light-on-surface dark:text-dark-on-surface">
                {v.organ} · {v.date}
              </h3>
              <p>{v.description}</p>
              {officialUrl(v.url) && (
                <a href={officialUrl(v.url)} target="_blank" rel="noreferrer">
                  Registro oficial da votação
                </a>
              )}
              {officialUrl(v.evidenceUrl) && (
                <a
                  href={officialUrl(v.evidenceUrl)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Documento que comprova o vínculo
                </a>
              )}
              <blockquote>{v.evidenceQuote}</blockquote>
              <p>Conferência documental · {v.reviewedAt}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-body-sm [&_th]:px-3 [&_th]:py-2 [&_td]:px-3 [&_td]:py-2 [&_tr]:border-b [&_tr]:border-light-outline-variant dark:[&_tr]:border-dark-outline-variant">
                  <thead>
                    <tr>
                      <th>Parlamentar</th>
                      <th>Partido / UF</th>
                      <th>Voto registrado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.votes.map((p) => (
                      <tr key={p.id}>
                        <td>{p.name}</td>
                        <td>
                          {p.party} / {p.uf}
                        </td>
                        <td>{p.vote}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
        </>
      )}
    </ConsultationDialog>
  );
}
