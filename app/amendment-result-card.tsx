import { useState } from "react";
import type { Unified } from "./amendments-types";
import type { TransferProgram } from "./transfer-programs-view";
import {
  prototypeAmendment,
  withDetailedProposals,
  type AmendmentBeneficiarySection,
} from "./amendment-prototype-model";
import { reportMoney, reportSources } from "./amendment-report-projection";
import { useAmendmentProposals, type AmendmentProposalCache } from "./use-amendment-proposals";
import { formatCnpj } from "@/lib/format-cnpj";

type AmendmentView = ReturnType<typeof prototypeAmendment>;
type AmendmentTableEntry = AmendmentView["table"][number];

function BeneficiaryHeading({ section }: { section: AmendmentBeneficiarySection }) {
  return (
    <div className="beneficiary-heading">
      <span className="beneficiary-heading-main">
        <strong>{section.name}</strong>
        <small>{section.roles.join(" · ")}</small>
      </span>
      <span className="beneficiary-heading-meta">
        <code>{section.document ? formatCnpj(section.document) : "CNPJ não publicado"}</code>
        <small>{section.summary}</small>
      </span>
    </div>
  );
}

function AmendmentDetailTable({
  entries,
  section,
  amendment,
}: {
  entries: AmendmentTableEntry[];
  section?: AmendmentBeneficiarySection;
  amendment: string;
}) {
  return (
    <div
      className="detail-table-wrap"
      role="region"
      aria-label={`Operações da emenda ${amendment}${section ? ` para ${section.name}` : ""}`}
      tabIndex={0}
    >
      <table className="detail-table">
        <caption className="sr-only">
          Observações publicadas por fonte, sem somar etapas ou registros entre fontes
        </caption>
        <thead>
          <tr>
            {[
              "Proposta",
              "Parte publicada",
              "CNPJ",
              "Situação",
              "Valor indicado",
              "Valor cadastrado",
              "Empenhado",
              "Pagamento",
            ].map((label) => (
              <th scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, index) => {
            const record = entry.record;
            const inheritedDocument = !entry.party.document ? section?.document || null : null;
            const inheritedName =
              !entry.party.namePublished &&
              section?.name &&
              !section.name.startsWith("Nome não publicado") &&
              !section.name.startsWith("Parte não publicada")
                ? section.name
                : null;
            return (
              <tr
                className={`status-row status-row-${entry.status.tone}`}
                key={`${record.source}:${record.id}:${index}`}
              >
                <td>
                  <code>{record.proposalId || record.id}</code>
                  {record.proposalId && <small>Registro {record.id}</small>}
                  {record.objectStage === "proposal" &&
                    typeof record.amendmentAttributedAmount === "number" && (
                      <small>
                        Parcela desta emenda: {reportMoney(record.amendmentAttributedAmount)}
                      </small>
                    )}
                  {record.objectStage === "proposal" &&
                    record.amendmentAttributedAmount === null &&
                    record.amount !== null && (
                      <small>
                        Valor global: {reportMoney(record.amount)} · sem parcela atribuída
                      </small>
                    )}
                  <small>
                    {entry.label} · {reportSources[record.source] || record.source}
                  </small>
                  {entry.observation && <small>{entry.observation}</small>}
                </td>
                <td>
                  <strong className="party-name">{inheritedName || entry.party.name}</strong>
                  <small className="party-role">{entry.party.role}</small>
                  {inheritedName && (
                    <small>Identidade associada pela mesma proposta ou plano</small>
                  )}
                </td>
                <td>
                  {entry.conflict
                    ? "Em conflito"
                    : entry.party.document || inheritedDocument
                      ? formatCnpj(entry.party.document || inheritedDocument || "")
                      : "—"}
                  {inheritedDocument && <small>Associado pela mesma proposta ou plano</small>}
                </td>
                <td>
                  <div className={`proposal-status status-${entry.status.tone}`}>
                    <div className={`status-main${entry.status.emphasized ? " emphasized" : ""}`}>
                      {entry.status.icon && (
                        <span className="status-icon" aria-hidden="true">
                          {entry.status.icon}
                        </span>
                      )}
                      <span>{entry.status.primary}</span>
                    </div>
                    {entry.status.owner && <div className="status-owner">{entry.status.owner}</div>}
                    {entry.status.timeline && (
                      <div className="status-timeline">{entry.status.timeline}</div>
                    )}
                  </div>
                </td>
                <td>{reportMoney(record.beneficiaryAmount)}</td>
                <td>{reportMoney(record.amount)}</td>
                <td>
                  {typeof record.committed === "number" && record.committed > 0 ? (
                    <>
                      <span className="table-state">Empenhado</span>
                      <small>{reportMoney(record.committed)}</small>
                    </>
                  ) : (
                    reportMoney(record.committed)
                  )}
                </td>
                <td>
                  {record.source === "investsus-fns"
                    ? "Não individualizado"
                    : reportMoney(record.paid)}
                </td>
              </tr>
            );
          })}
          {!entries.length && (
            <tr>
              <td colSpan={8}>Destinações e operações não individualizadas neste retrato.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** The prototype's card and native disclosure; no dossier or modal in this view. */
export function AmendmentResultCard({
  row,
  programs = [],
  initiallyExpanded = false,
  tenantId,
  proposalCache,
}: {
  row: Unified;
  initiallyExpanded?: boolean;
  tenantId?: string;
  proposalCache?: AmendmentProposalCache;
  programs?: readonly TransferProgram[];
  disabled?: boolean;
  onOpen?: () => void;
  onRecord?: (source: string, id: string) => void;
  onBeneficiary?: (value: string) => void;
  programsLoading?: boolean;
}) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const proposals = useAmendmentProposals(row, expanded, tenantId, proposalCache);
  const view = prototypeAmendment(withDetailedProposals(row, proposals.details), programs);
  const cardClass = {
    critical: "k-alerta",
    action: "k-acao",
    ok: "k-ok",
    neutral: "k-neutro",
  }[view.cardTone];
  return (
    <article
      className={`amendment-card report-fidelity ${cardClass}`}
      data-amendment-card
      data-tone={view.cardTone}
      aria-label={`Emenda ${row.amendment}`}
    >
      <div className="amendment-main">
        <div className="amendment-top">
          <div className="amendment-identity">
            <h3 className="amendment-title">{view.kicker}</h3>
            <p className="amendment-meta">
              <code>
                {view.actions.length ? `Ação ${view.actions.join(", ")}` : "Ação não informada"}
              </code>
              {` · ${view.title}`}
              {view.linked?.endDate && (
                <span className={`deadline${view.linked.status === "expired" ? " expired" : ""}`}>
                  {view.linked.status === "expired" ? "Prazo expirado" : "Prazo publicado"} ·{" "}
                  {view.linked.endDate.split("-").reverse().join("/")}
                </span>
              )}
            </p>
            <p className="amendment-meta">
              {view.identities.length > 0 && (
                <>
                  Programa <code>{view.identities.map((p) => p.code).join(" / ")}</code> ·{" "}
                </>
              )}
              Emenda <code>{row.amendment}</code>
            </p>
            <p className="amendment-meta">
              {view.units.length ? `Unidade: ${view.units.join(" / ")}` : "Órgão não informado"} ·{" "}
              {row.essential?.rp || "RP não informado"} · {view.year}
            </p>
          </div>
          <div className="amendment-values" aria-label="Valores da emenda">
            {view.metrics.map((metric) => (
              <div
                key={metric.key}
                className={`amendment-value value-${metric.key}${metric.key === "withoutCommitment" ? " highlight" : ""}`}
                title={metric.formula}
              >
                <span>{metric.label}</span>
                <strong>
                  {reportMoney(metric.coverage === "conflict" ? null : metric.amount)}
                </strong>
                {metric.coverage === "partial" && <small>Valor parcial</small>}
                {metric.key === "proposals" &&
                  tenantId &&
                  !proposals.details &&
                  metric.amount === null && (
                    <small>
                      {proposals.loading ? (
                        <span
                          className="loading-skeleton line proposal-metric-line"
                          aria-hidden="true"
                        />
                      ) : (
                        "Consulte na expansão"
                      )}
                    </small>
                  )}
                {metric.coverage === "unavailable" && metric.amount !== null && (
                  <small>Cobertura não informada</small>
                )}
                {metric.coverage === "conflict" && <small>Em conferência</small>}
              </div>
            ))}
          </div>
        </div>
        <p className="amendment-narrative">
          {row.essential?.rp && row.essential.rp !== "RP6"
            ? "Vínculo coletivo publicado pelas fontes. Valores institucionais não são atribuídos pessoalmente ao parlamentar. "
            : ""}
          {view.summary}
          {row.financial?.reconciliationAlert && ` ${row.financial.reconciliationAlert}`}
        </p>
      </div>
      <details
        className="amendment-details"
        open={expanded}
        onToggle={(event) => setExpanded(event.currentTarget.open)}
      >
        <summary>
          <span className="details-call">{view.proposal.label}</span>
          <span className="detail-badges">
            {view.warningBadges.map((badge) => (
              <span className={`detail-badge ${badge.tone}`} key={`${badge.tone}:${badge.label}`}>
                {badge.label}
              </span>
            ))}
            {view.coverage !== "Cobertura confirmada" && (
              <span className="detail-badge partial">{view.coverage}</span>
            )}
          </span>
        </summary>
        {proposals.loading && view.table.length === 0 && (
          <div className="proposal-loading" data-loading-skeleton="proposals">
            <p className="sr-only" role="status">
              Consultando propostas e instrumentos nas fontes oficiais…
            </p>
            <span className="loading-skeleton line proposal-heading-line" aria-hidden="true" />
            <div className="proposal-table-skeleton" aria-hidden="true">
              {Array.from({ length: 3 }, (_, index) => (
                <span className="loading-skeleton line proposal-row-line" key={index} />
              ))}
            </div>
          </div>
        )}
        {proposals.loading && view.table.length > 0 && (
          <p className="sr-only" role="status">
            Atualizando propostas e instrumentos; os dados publicados no retrato permanecem
            visíveis.
          </p>
        )}
        {proposals.error && (
          <p className="reference-note error-state" role="alert">
            {proposals.error}{" "}
            <button type="button" className="ghost-button" onClick={proposals.retry}>
              Tentar novamente
            </button>
          </p>
        )}
        {proposals.details && (
          <p className="reference-note">
            Propostas da consulta individual; indicadores do panorama permanecem no snapshot
            completo do exercício.
          </p>
        )}
        {view.beneficiarySections.length > 1 ? (
          <div className="beneficiary-groups">
            <p className="beneficiary-groups-count">
              {view.beneficiarySections.filter((section) => section.document).length}{" "}
              {view.beneficiarySections.filter((section) => section.document).length === 1
                ? "beneficiário com CNPJ confirmado"
                : "beneficiários com CNPJ confirmado"}
              {view.beneficiarySections.some((section) => !section.document) &&
                ` · ${view.beneficiarySections.filter((section) => !section.document).length} ${view.beneficiarySections.filter((section) => !section.document).length === 1 ? "grupo sem identidade confirmada" : "grupos sem identidade confirmada"}`}
            </p>
            {view.beneficiarySections.map((section) => (
              <details className="beneficiary-disclosure" key={section.key}>
                <summary>
                  <BeneficiaryHeading section={section} />
                </summary>
                <AmendmentDetailTable
                  amendment={row.amendment}
                  entries={section.entries}
                  section={section}
                />
              </details>
            ))}
          </div>
        ) : view.beneficiarySections.length === 1 ? (
          <section className="beneficiary-single" aria-label="Beneficiário ou parte publicada">
            <BeneficiaryHeading section={view.beneficiarySections[0]} />
            <AmendmentDetailTable
              amendment={row.amendment}
              entries={view.beneficiarySections[0].entries}
              section={view.beneficiarySections[0]}
            />
          </section>
        ) : (
          <AmendmentDetailTable amendment={row.amendment} entries={[]} />
        )}
      </details>
    </article>
  );
}
