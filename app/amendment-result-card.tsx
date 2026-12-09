import { stitchCardTheme } from '../components/stitch/card-theme';
import { metricReason } from "./amendment-financial-summary";
import { readableAmendmentText } from "./amendment-display-text";
import { AmendmentReportTable } from "./amendment-report-table";
import { useEffect, useMemo, useState } from "react";
import {Link} from "react-router-dom";
import type { Unified } from "./amendments-types";
import type { TransferProgram } from "./transfer-programs-view";
import {
  prototypeAmendment,
  withDetailedProposals,
} from "./amendment-prototype-model";
import { reportMoney, reportSources } from "./amendment-report-projection";
import { useAmendmentProposals, type AmendmentProposalCache } from "./use-amendment-proposals";
import { AmendmentVotesPanel } from "./amendment-votes-panel";
import { AmendmentTimelineModal } from "./amendment-timeline-modal";
import {CnpjProfileLink} from "./amendments-beneficiary-profile";
import { amendmentLimitId, focusAmendmentLimit, amendmentLimits } from "./amendments-query-limits";
import { requestAmendments } from "./amendments-client";
import { cachedAmendmentsRead, peekAmendmentsCache } from "./amendments-dashboard-cache";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

function StitchCardIcon({name}:{name:string}) { return <span className="material-symbols-outlined sc-icon" aria-hidden="true">{name}</span>; }
const stitchCardMoney=(amount:number|null)=>amount===null?'Não informado':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:amount===0?2:0,maximumFractionDigits:2}).format(amount);
const emptyPrograms: readonly TransferProgram[] = [];

function indicationCrosscheck(row: Unified) {
  const metric=row.financial?.metrics.indications;
  if(!metric || metric.coverage==='confirmed')return null;
  const records=metric.excluded.filter(item=>item.source==='parcerias' && /sem correspondência segura|Vínculo ambíguo|FNAS corrobora/i.test(item.reason));
  if(!records.length)return null;
  const siop=metric.included.filter(item=>item.source==='siop').reduce((cents,item)=>cents+Math.round((item.value||0)*100),0)/100;
  const sourceRows=new Map(row.rows.map(item=>[`${item.source}:${item.id}`,item]));
  return {siop,corroborated:records.every(item=>/FNAS corrobora/.test(item.reason)),records:records.map(item=>({item,record:sourceRows.get(`${item.source}:${item.sourceRecordId}`)}))};
}

function amendmentArea(row: Unified, ministries: readonly string[]) {
  const units = [...new Set([
    ...(row.essential?.budgetUnits || []),
    ...row.rows
      .filter(record => record.source === "siop" || record.officialClassification)
      .map(record => record.budgetUnit || ""),
  ].map(unit => unit.trim()).filter(Boolean))];
  const sectors = new Set(units.map(unit => unit.startsWith("36") ? "Saúde"
    : unit.startsWith("55") ? "Assistência social"
      : unit.startsWith("26") ? "Educação" : "Execução geral"));
  if (sectors.size === 1 && !sectors.has("Execução geral")) return [...sectors][0];
  const published = [...new Set(ministries.map(ministry => ministry.trim()).filter(Boolean))];
  if (published.length === 1) {
    return published[0].replace(/^Ministério (?:da|do|das|dos)\s+/i, "");
  }
  return sectors.size === 1 ? [...sectors][0] : null;
}

/** The prototype's card and native disclosure; no dossier or modal in this view. */
export function AmendmentResultCard({
  row,
  programs = emptyPrograms,
  initiallyExpanded = false,
  collapsible = false,
  tenantId,
  proposalCache,
  onOpen,
  tracked,
  trackingReady = false,
  trackingBusy = false,
  onToggleTracking,
  trackingLinkAvailable = true,
  onCardOpenChange,
  stitchLayout = false,
}: {
  row: Unified;
  initiallyExpanded?: boolean;
  collapsible?: boolean;
  tenantId?: string;
  proposalCache?: AmendmentProposalCache;
  programs?: readonly TransferProgram[];
  disabled?: boolean;
  onOpen?: () => void;
  tracked?: boolean;
  trackingReady?: boolean;
  trackingBusy?: boolean;
  onToggleTracking?: () => void;
  trackingLinkAvailable?: boolean;
  onCardOpenChange?: (open: boolean) => void;
  stitchLayout?: boolean;
  onRecord?: (source: string, id: string) => void;
  onBeneficiary?: (value: string) => void;
  programsLoading?: boolean;
}) {
  const [activeMetric, setActiveMetric] = useState<string | null>(null);
  const [cardOpen, setCardOpen] = useState(!collapsible || initiallyExpanded);
  const [expanded, setExpanded] = useState(initiallyExpanded);
  useEffect(() => {
    if (initiallyExpanded) { setCardOpen(true); setExpanded(true); }
  }, [initiallyExpanded]);
  const [votesOpen, setVotesOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [timelineVisited, setTimelineVisited] = useState(false);
  const [descriptionsOpen, setDescriptionsOpen] = useState(false);
  const [programDescriptions, setProgramDescriptions] = useState<Record<string, { status: "loading" | "done" | "error"; description: string }>>({});
  const proposals = useAmendmentProposals(row, expanded, tenantId, proposalCache);
  const detailedRow = useMemo(() => withDetailedProposals(row, proposals.details), [row, proposals.details]);
  const view = useMemo(() => prototypeAmendment(detailedRow, programs), [detailedRow, programs]);
  const programName = view.identities.map(program => program.name).filter(Boolean).join(" / ") || "Nome do programa não publicado";
  const deadlineEndDate=view.linked?.endDate||view.identities.find(identity=>identity.endDate)?.endDate;
  const deadlineDate=deadlineEndDate&&/^\d{4}-\d{2}-\d{2}$/.test(deadlineEndDate)?`${deadlineEndDate.slice(8,10)}/${deadlineEndDate.slice(5,7)}`:null;
  const remainingDays=deadlineEndDate?Math.ceil((Date.parse(deadlineEndDate+'T00:00:00Z')-Date.parse(new Date().toISOString().slice(0,10)+'T00:00:00Z'))/86400000):null;
  const deadlineLabel=view.linked?view.deadlineLabel:remainingDays===null?'Prazo não informado':remainingDays<0?'Expirado':remainingDays<=7?'Vence em breve':'Prazo do programa';
  const programDescriptionKeys = view.identities.map(program => `${program.key}:${program.sourceId || ""}`).join("|");
  useEffect(() => {
    setProgramDescriptions({});
    if (!tenantId || !descriptionsOpen) return;
    let active = true;
    for (const program of view.identities) {
      if (program.source !== "transferegov" || !/^\d+$/.test(program.sourceId || "") || !/^\d{8,20}$/.test(program.code)) continue;
      const scope = [proposalCache?.scope[0] || "preview", tenantId, program.sourceId, program.code];
      const cached = peekAmendmentsCache<{ description: string }>("program-description", scope);
      if (cached) {
        setProgramDescriptions(current => ({ ...current, [program.key]: { status: "done", description: cached.description || "" } }));
        continue;
      }
      setProgramDescriptions(current => ({ ...current, [program.key]: { status: "loading", description: "" } }));
      void cachedAmendmentsRead("program-description", scope, async () => (await requestAmendments<{ description: string }>(tenantId, "programDetails", { sourceId: program.sourceId, code: program.code })).data)
        .then(result => { if (active) setProgramDescriptions(current => ({ ...current, [program.key]: { status: "done", description: result.description || "" } })); })
        .catch(() => { if (active) setProgramDescriptions(current => ({ ...current, [program.key]: { status: "error", description: "" } })); });
    }
    return () => { active = false; };
  }, [tenantId, row.amendment, programDescriptionKeys, descriptionsOpen, proposalCache]);
  const indicationReview = useMemo(() => indicationCrosscheck(row), [row]);
  const amendmentsQueryLimitsHref = `#${amendmentLimitId(row.amendment)}`;
  const cardLimits = useMemo(() => amendmentLimits(row), [row]);
  const cardClass = {
    critical: "k-alerta",
    action: "k-acao",
    ok: "k-ok",
    neutral: "k-neutro",
  }[view.cardTone];
  const dropdownLabel = view.proposal.label.replace(/\s*·\s*ver detalhes$/i, "");
  const fallbackTone = /incomplet|sem proposta|não localiz|atrasad|complement/i.test(dropdownLabel) ? "attention"
    : /aguardando pagamento|pagamento parcial/i.test(dropdownLabel) ? "financial"
      : /em análise|formalização|ministério/i.test(dropdownLabel) ? "ministry"
        : /pag[oa]|conclu[ií]d/i.test(dropdownLabel) ? "success"
          : ({critical:"critical",action:"attention",ok:"success",neutral:"neutral"} as const)[view.cardTone];
  const dropdownBadges = view.warningBadges.length
    ? view.warningBadges
    : [{
        tone: fallbackTone,
        label: dropdownLabel,
      }];
  const coverageTone = view.coverage === "Cobertura confirmada" ? "success"
    : view.coverage === "Conferência necessária" ? "critical" : "attention";
  const area = amendmentArea(detailedRow, view.identities.map(identity => identity.ministry || ""));
  const indicated = row.financial?.metrics.indications;
  const stitchMetrics = stitchLayout ? [view.metrics[0], { key: "indications", label: "Indicado", amount: indicated?.amount ?? null, coverage: indicated?.coverage ?? "unavailable", purpose: "Mostra as indicações confirmadas.", formula: indicated?.formula || "Indicação não informada no retrato." }, ...view.metrics.slice(2,5), view.metrics[1], view.metrics[5]] : view.metrics;
  const cardBudget = view.metrics.find(metric => metric.key === "budget");
  const stitchActions = <div className="amendment-context-actions stitch-card-actions" role="group" aria-label={`Ações da emenda ${row.amendment}`}>
    <button type="button" className="amendment-legislative-trigger" aria-haspopup="dialog" onClick={() => { setTimelineVisited(true); setTimelineOpen(true); }}><StitchCardIcon name="timeline"/>Linha do tempo</button>
    {tracked && trackingLinkAvailable ? <Link className="amendment-legislative-trigger sc-tracking" to="/emendas/acompanhamento"><StitchCardIcon name="check"/>Em acompanhamento</Link> : <button type="button" className="amendment-legislative-trigger sc-tracking" disabled={!tenantId||!onToggleTracking||!trackingReady||trackingBusy} title={!tenantId||!onToggleTracking?'Acompanhamento indisponível nesta prévia':undefined} onClick={onToggleTracking}><StitchCardIcon name={tracked?'check':'bookmark_add'}/>{trackingBusy?'Salvando…':tracked?'Em acompanhamento':'Acompanhar emenda'}</button>}
    <button type="button" className="amendment-legislative-trigger" disabled={!tenantId} title={!tenantId?'Votações LOA indisponíveis nesta prévia':undefined} aria-expanded={votesOpen} onClick={() => setVotesOpen(!votesOpen)}><StitchCardIcon name="how_to_vote"/>Votações LOA</button>
  </div>;
  return (
    <details
      id={`amendment-${row.amendment}`}
      className={stitchLayout ? `stitch-amendment-card ${cardClass}` : `amendment-card report-fidelity ${cardClass}`}
      style={stitchLayout ? stitchCardTheme : undefined}
      data-amendment-card
      data-tone={view.cardTone}
      aria-label={`Emenda ${row.amendment}`}
      open={collapsible ? cardOpen : true}
      onToggle={(event) => {
        if (!collapsible) return;
        setCardOpen(event.currentTarget.open);
        onCardOpenChange?.(event.currentTarget.open);
        if (event.currentTarget.open) onOpen?.();
      }}
    >
      {collapsible && <summary className="amendment-card-disclosure-summary">
        <span>
          <strong>Emenda {row.amendment} · Exercício {row.essential.year}{area ? ` · ${area}` : ""}</strong>
          <small className="detail-badges amendment-card-summary-badges">
            {dropdownBadges.map(badge => <span className={`detail-badge ${badge.tone}`} key={`${badge.tone}:${badge.label}`}>{badge.label}</span>)}
            <span className={`detail-badge ${coverageTone}`}>{view.coverage}</span>
            {tracked && <span className="detail-badge ministry">Em acompanhamento</span>}
          </small>
        </span>
        <span className="stitch-card-summary-end">{stitchLayout && <strong className="stitch-card-summary-amount">{stitchCardMoney(cardBudget?.coverage === "conflict" ? null : cardBudget?.amount ?? null)}</strong>}<span className="amendment-card-disclosure-chevron" aria-hidden="true">{stitchLayout?<StitchCardIcon name="expand_more"/>:"⌄"}</span></span>
      </summary>}
      <div className="amendment-main">
        <div className="amendment-top">
          <div className="amendment-identity">
            <div className="amendment-title-row">
              {stitchLayout ? <span className="amendment-title">{row.essential.rp||'Tipo não informado'} · {({RP6:'Individual',RP7:'Bancada',RP8:'Comissão',RP9:'Relator',RP3:'Programação',RP5:'Programação'} as Record<string,string>)[row.essential.rp||'']||'Classificação não informada'} · {[...new Set(row.rows.map(record=>reportSources[record.source]||record.source))].join(' + ')||'Fonte não informada'}</span> : <h3 className="amendment-title">{view.kicker}</h3>}
              {deadlineDate && <div className="amendment-deadline-row">
                <span className={`deadline${deadlineLabel === "Expirado" ? " expired" : deadlineLabel === "Vence em breve" ? " soon" : ""}`}>
                  <strong>{deadlineLabel}</strong>
                  <time dateTime={deadlineEndDate}>{deadlineDate}</time>
                </span>
              </div>}
            </div>
            {stitchLayout ? <><h3 className="sc-action-title"><code>{view.actions.length?`Ação ${view.actions.join(', ')}`:'Ação não informada'}</code> · {view.title}</h3><p className="amendment-meta">{view.identities.length>0&&<>Programa <code>{view.identities.map(item=>item.code).join(' / ')}</code> · </>}Emenda <code>{row.amendment}</code> · {view.units.length?`Unidade: ${view.units.join(' / ')}`:view.identities.map(item=>item.ministry).filter(Boolean).join(' / ')||'Órgão não informado'} · {view.modality}</p></> : <>            <p className="amendment-meta">
              <code>
                {view.actions.length ? `Ação ${view.actions.join(", ")}` : "Ação não informada"}
              </code>
              <strong>{` · ${view.title}`}</strong>
            </p>
            <p className="amendment-meta">
              {view.identities.length > 0 && (
                <>
                  Programa <code>{view.identities.map((p) => p.code).join(" / ")}</code> ·{" "}
                </>
              )}
              Emenda <code>{row.amendment}</code> · Exercício {row.essential.year}
            </p>
            <p className="amendment-meta">
              {view.units.length ? `Unidade: ${view.units.join(" / ")}` : "Órgão não informado"} ·{" "}
              {view.modality}
            </p></>}

          </div>
          {stitchLayout && stitchActions}
          </div>
          <aside className="amendment-program-description" aria-label="Descrição do programa">
            <span>Programa</span>
            <strong title={programName}>{programName}</strong>
            {stitchLayout && <button type="button" className="amendment-legislative-trigger stitch-program-info" aria-haspopup="dialog" onClick={() => setDescriptionsOpen(true)}><StitchCardIcon name="info"/>Info sobre programa e objetos</button>}
          </aside>
          <div className="amendment-values" aria-label="Valores da emenda">
            {stitchMetrics.map((metric) => (
              <div
                key={metric.key}
                className={`amendment-value value-${metric.key}${stitchLayout && ["proposals","withoutIndication"].includes(metric.key)?" sc-secondary-metric":""}${metric.key === "withoutCommitment" ? " highlight" : ""}`}
                title={metric.formula}
              >
                <button type="button" className="metric-trigger" aria-expanded={activeMetric === metric.key} aria-controls={`metric-help-${row.amendment}`} onClick={() => setActiveMetric(activeMetric === metric.key ? null : metric.key)}><span>{stitchLayout&&metric.key==='budget'?'Dotação':metric.label}{stitchLayout&&<StitchCardIcon name="info"/>}</span>
                <strong>
                  {(stitchLayout?stitchCardMoney:reportMoney)(metric.coverage === "conflict" ? null : metric.amount)}
                </strong></button>
                <small data-coverage={metric.coverage}>{({confirmed:"Confirmado",partial:"Parcial",unavailable:"Indisponível",conflict:"Conflito"})[metric.coverage]}</small>
                {metric.coverage === "partial" && (
                  <small>
                    <a className="query-limit-link" href={amendmentsQueryLimitsHref}>
                      Valor parcial
                    </a>
                  </small>
                )}
                {metric.coverage === "unavailable" && metric.amount !== null && (
                  <small>
                    <a className="query-limit-link" href={amendmentsQueryLimitsHref}>
                      Cobertura não informada
                    </a>
                  </small>
                )}
                {metric.coverage === "conflict" && (
                  <small>
                    <a className="query-limit-link" href={amendmentsQueryLimitsHref}>
                      Em conferência
                    </a>
                  </small>
                )}
              </div>
            ))}
          </div>
        {activeMetric && <div className="card-metric-help" id={`metric-help-${row.amendment}`} role="region" aria-label="Explicação do indicador">
          <button className="ghost-button" type="button" onClick={() => setActiveMetric(null)} aria-label="Fechar explicação">×</button>
          <strong>{stitchMetrics.find(metric => metric.key === activeMetric)?.label}</strong>
          <p><b>Para que serve:</b> {stitchMetrics.find(metric => metric.key === activeMetric)?.purpose}</p>
          <p><b>Fórmula:</b> {stitchMetrics.find(metric => metric.key === activeMetric)?.formula}</p>
          <p><b>Valor calculado:</b> {reportMoney(stitchMetrics.find(metric => metric.key === activeMetric)?.amount ?? null)} · <b>Cobertura:</b> {stitchMetrics.find(metric => metric.key === activeMetric)?.coverage}</p>
          <p>{row.financial ? metricReason(row.financial, activeMetric as keyof typeof row.financial.metrics) : "O retrato não contém cobertura suficiente para confirmar este indicador."}</p>
          {activeMetric === 'withoutIndication' && indicationReview && <details className="card-indication-records"><summary>{indicationReview.records.length} {indicationReview.records.length===1?'vínculo de Parcerias':'vínculos de Parcerias'} para conferir</summary><ul>{indicationReview.records.map(({item,record})=><li key={item.sourceRecordId}><strong>{record?.beneficiaryDocument ? <CnpjProfileLink cnpj={record.beneficiaryDocument} year={Number(row.amendment.slice(0,4))}/> : record?.beneficiary || 'Beneficiário não identificado'}</strong> · {reportMoney(item.value)}{record?.transferProgramId ? ` · programa ${record.transferProgramId}` : ''}<small>{item.reason}</small></li>)}</ul></details>}
          {row.financial && row.financial.metrics[activeMetric as keyof typeof row.financial.metrics] && <><p><b>Fontes consideradas:</b> {[...new Set(row.financial.metrics[activeMetric as keyof typeof row.financial.metrics].included.map(item => reportSources[item.source] || item.source))].join(", ") || "Nenhuma parcela confirmada"}</p><details><summary>Registros incluídos e excluídos</summary><ul>{(["included", "excluded"] as const).flatMap(kind => row.financial!.metrics[activeMetric as keyof typeof row.financial.metrics][kind].map((item, index) => <li key={`${kind}:${index}`}>{kind === "included" ? "Incluído" : "Excluído"} · {item.source} · {item.sourceRecordId} · {reportMoney(item.value)} · {item.reason}</li>))}</ul></details></>}
        </div>}
        {stitchLayout&&<div className="sc-paid-breakdown">{([['indicatedNotCommitted','Indicado não empenhado'],['paidInYear','Pago no exercício'],['remainsPaid','Restos pagos']] as const).map(([key,label])=>{const metric=row.financial?.metrics[key];return <span key={key}>{label}: <strong>{reportMoney(metric?.coverage==='conflict'?null:metric?.amount??null)}</strong></span>;})}</div>}
        <div className="card-additional-metrics">{([['excessIndication','Excesso indicado'],['indicatedNotCommitted','Indicado ainda não empenhado']] as const).map(([key,label]) => (key!=='indicatedNotCommitted'||!stitchLayout) && row.financial?.metrics[key]?.coverage === 'confirmed' && <span key={key}>{label}: <b>{reportMoney(row.financial.metrics[key].amount)}</b></span>)}</div>
        {indicationReview && <div className="card-indication-reconciliation"><strong>Indicação no SIOP: {reportMoney(indicationReview.siop)}</strong><span>{indicationReview.corroborated?'Programações FNAS coincidem por CNPJ e valor; Parcerias publica valores diferentes.':`${indicationReview.records.length} ${indicationReview.records.length===1?'vínculo de Parcerias sem correspondência':'vínculos de Parcerias sem correspondência segura'}.`} <a className="query-limit-link" href={amendmentsQueryLimitsHref} onClick={() => focusAmendmentLimit(row.amendment)}>Limites da consulta</a></span></div>}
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
          <span className="details-call">{stitchLayout&&<span className="sc-details-chevron"><StitchCardIcon name="expand_more"/></span>}{stitchLayout?`Propostas, empenhos e ordens bancárias · ${dropdownLabel}`:view.proposal.label}</span>
          {stitchLayout&&<small className="sc-table-sources">{[...new Set(row.rows.map(record=>reportSources[record.source]||record.source))].join(' + ')}</small>}
          <span className="detail-badges">
            {view.warningBadges.map((badge) => (
              <span className={`detail-badge ${badge.tone}`} key={`${badge.tone}:${badge.label}`}>
                {badge.label}
              </span>
            ))}
            {cardLimits.length > 0 && (
              <a
                className="detail-badge partial query-limit-link"
                href={amendmentsQueryLimitsHref}
                onClick={(event) => { event.stopPropagation(); focusAmendmentLimit(row.amendment); }}
              >
                {view.coverage === "Cobertura confirmada" ? "Cobertura parcial" : view.coverage}
              </a>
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
        <AmendmentReportTable view={view} amendment={row.amendment} tenantId={tenantId}/>
        {!view.table.length && <p className="reference-note">Destinações e operações não individualizadas neste retrato.</p>}
      </details>
      <div className="amendment-footer">
        {!stitchLayout && <div className="amendment-context-actions" role="group" aria-label={`Ações da emenda ${row.amendment}`}>
          <button type="button" className="amendment-legislative-trigger" aria-haspopup="dialog" onClick={() => setDescriptionsOpen(true)}>Info sobre programa e objetos</button>
          <button type="button" className="amendment-legislative-trigger" aria-haspopup="dialog" onClick={() => { setTimelineVisited(true); setTimelineOpen(true); }}>Linha do tempo</button>
          {tenantId && <button type="button" className="amendment-legislative-trigger" aria-expanded={votesOpen} onClick={() => setVotesOpen(!votesOpen)}>Votações</button>}
          {tenantId && onToggleTracking && <button type="button" className="amendment-legislative-trigger" disabled={!trackingReady||trackingBusy} onClick={onToggleTracking}>{trackingBusy?'Salvando…':!trackingReady?'Carregando acompanhamento…':tracked?'Deixar de acompanhar':'Acompanhar emenda'}</button>}
          {tracked && trackingLinkAvailable && <Link className="amendment-legislative-trigger amendment-tracking-link" to="/emendas/acompanhamento">Ver acompanhamento ↗</Link>}
        </div>}
        {tenantId && votesOpen && <section className="amendment-legislative-consultation" aria-label={`Vínculo legislativo da emenda ${row.amendment}`}>
          <AmendmentVotesPanel tenantId={tenantId} amendment={row.amendment} year={row.essential.year} onClose={() => setVotesOpen(false)} />
        </section>}
      </div>
      <Dialog open={descriptionsOpen} onOpenChange={setDescriptionsOpen}>
        <DialogContent showCloseButton={!stitchLayout} style={stitchLayout ? stitchCardTheme : undefined} className={`amendment-descriptions-modal${stitchLayout?" stitch-reference-modal":""}`}>
          {stitchLayout ? <header className="stitch-descriptions-header">
            <DialogHeader>
              <DialogTitle>Descrições · emenda {row.amendment}</DialogTitle>
              <DialogDescription>Textos publicados pelas fontes vinculadas a esta emenda.</DialogDescription>
            </DialogHeader>
            <DialogClose type="button" aria-label="Fechar descrições" className="stitch-timeline-icon-close"><span className="material-symbols-outlined" aria-hidden="true">close</span></DialogClose>
          </header> : <DialogHeader>
            <DialogTitle>Descrições · emenda {row.amendment}</DialogTitle>
            <DialogDescription>Textos publicados pelas fontes vinculadas a esta emenda.</DialogDescription>
          </DialogHeader>}
          <div className="amendment-descriptions-scroll">
            <section><h3>Programas publicados</h3>
              {view.identities.length?view.identities.map(program=><article key={program.key}><strong>{program.name||`Programa ${program.code}`}</strong><small>Programa {program.code}</small><p>{programDescriptions[program.key]?.status==="loading"?"Consultando descrição oficial…":programDescriptions[program.key]?.description?readableAmendmentText(programDescriptions[program.key].description):"Descrição detalhada não publicada ou indisponível nesta consulta."}</p></article>):<p>Programa não identificado neste retrato.</p>}
            </section>
            <section><h3>Objetos das propostas</h3>
              {view.proposalRegister.some(proposal=>proposal.object)?view.proposalRegister.filter(proposal=>proposal.object).map(proposal=><article key={proposal.key}><strong>{proposal.number==="Número oficial não publicado"?proposal.number:`Proposta ${proposal.number}`}</strong><small>{proposal.source}</small><p>{proposal.object}</p></article>):<p>Objeto de proposta não publicado neste retrato.</p>}
            </section>
          </div>
          {stitchLayout && <DialogFooter className="stitch-timeline-footer"><DialogClose type="button" className="stitch-timeline-footer-close">Fechar</DialogClose></DialogFooter>}
        </DialogContent>
      </Dialog>
      {timelineVisited && <AmendmentTimelineModal stitchLayout={stitchLayout} row={detailedRow} open={timelineOpen} onOpenChange={setTimelineOpen} />}
    </details>
  );
}
