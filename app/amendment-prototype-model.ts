import type { AmendmentDetails, Row, Unified } from "./amendments-types";
import type { TransferProgram } from "./transfer-programs-view";
import { identifyAmendmentPrograms } from "@/lib/amendment-program";
import { readableAmendmentText } from "./amendment-display-text";
import {
  projectReportHierarchy,
  reportCnpj,
  reportMoney,
  reportSources,
  type ReportObservation,
} from "./amendment-report-projection";

export type AmendmentCardTone = "critical" | "action" | "ok" | "neutral";
export type AmendmentStatusTone =
  | "critical"
  | "attention"
  | "ministry"
  | "financial"
  | "success"
  | "neutral";

export type AmendmentStatusPresentation = {
  tone: AmendmentStatusTone;
  icon: string;
  primary: string;
  owner: string;
  timeline: string;
  emphasized: boolean;
};

export type AmendmentPartyPresentation = {
  name: string;
  document: string | null;
  role: string;
  namePublished: boolean;
};

type AmendmentTableEntry = {
  record: ReportObservation;
  group: string;
  conflict: boolean;
  label: string;
  observation: string;
  status: AmendmentStatusPresentation;
  party: AmendmentPartyPresentation;
};

export type AmendmentBeneficiarySection = {
  key: string;
  name: string;
  document: string | null;
  locality: string | null;
  roles: string[];
  entries: AmendmentTableEntry[];
  proposalCount: number;
  indicationAmount: number | null;
  summary: string;
  conflict: boolean;
  badges: { tone: AmendmentStatusTone; label: string }[];
  hiddenBadgeCount: number;
};

export type AmendmentProposalSection = {
  key: string;
  conflict: boolean;
  number: string;
  source: string;
  externalReference: string | null;
  record: ReportObservation;
  current: boolean;
  officialUrl: string | null;
  party: AmendmentPartyPresentation;
  locality: string | null;
  status: AmendmentStatusPresentation;
  attributedAmount: number | null;
  globalAmount: number | null;
  publishedPaid: number | null;
  publishedCommitted: number | null;
  hasPartnership: boolean;
  object: string | null;
  distributions: AmendmentTableEntry[];
  instruments: AmendmentTableEntry[];
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function parsePublishedDate(value: string) {
  const match = value.trim().match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (match) {
    return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3] || 1)));
  }
  const br = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return new Date(Date.UTC(Number(br[3]), Number(br[2]) - 1, Number(br[1])));
  return null;
}

export function formatPublishedDate(value: string) {
  const parsed = parsePublishedDate(value);
  if (!parsed) return value;
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(parsed);
}

function elapsedDays(value: string, now: Date) {
  const parsed = parsePublishedDate(value);
  if (!parsed) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.floor((today - parsed.valueOf()) / 86_400_000);
  return days >= 0 ? days : null;
}

function explicitOpinionDate(record: ReportObservation) {
  if(record.dateKind === "opinion" && record.date)return record.date;
  const match = record.detail.match(
    /(?:ultimo|último)\s+parecer(?:\s+(?:em|de)|\s*:)?\s*(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})/i,
  );
  return match?.[1] || "";
}

/** Keeps the role published by each connector instead of treating every party as a beneficiary. */
export function amendmentPartyPresentation(record: ReportObservation): AmendmentPartyPresentation {
  const rawName = record.beneficiary?.trim() || "";
  const document = reportCnpj(record.beneficiaryDocument || "") || reportCnpj(rawName) || null;
  const namePublished = Boolean(rawName && !reportCnpj(rawName) && !/^(nome nao publicado|parte nao publicada|nao informado)/.test(normalize(rawName)));
  const isIndication =
    record.objectStage === "indication" || record.beneficiaryRole === "indication";
  let role = "Parte publicada pela fonte";
  if (record.source === "siop" || isIndication) role = "Beneficiário indicado";
  if (record.source === "transferegov" && record.objectStage === "proposal") {
    role = "Beneficiário do plano de ação";
  }
  if (record.source === "investsus-fns") role = "Beneficiário consultado no FNS";
  if (record.source === "parcerias" && record.objectStage === "proposal") {
    role = record.id.startsWith("distribuicao-")
      ? "Distribuição vinculada à proposta"
      : "Ente recebedor da proposta";
  }
  if (record.source === "parcerias" && record.objectStage === "instrument") {
    role = "Ente recebedor do instrumento";
  }
  if (record.beneficiaryRole === "proposal_recipient") role = "Ente recebedor da proposta";
  if (record.beneficiaryRole === "instrument_recipient") role = "Ente recebedor do instrumento";
  if (record.beneficiaryRole === "plan_beneficiary") role = "Beneficiário do plano de ação";
  if (record.beneficiaryRole === "execution") role = "Favorecido da execução financeira";
  if (record.beneficiaryRole === "fund_recipient") role = "Fundo recebedor do repasse";
  if (record.beneficiaryRole === "programmed_entity") role = "Ente cadastrado na programação FNAS";
  if (record.source === "discricionarias" && record.objectStage === "proposal") role = "Proponente";
  if (isDirect(record)) role = "Órgão executor de aplicação direta";
  return {
    name: namePublished
      ? rawName
      : document
        ? "Nome não publicado pela fonte"
        : "Parte não publicada neste registro",
    document,
    role,
    namePublished,
  };
}

/** Semantic colors are applied only to states actually published by a source. */
export function amendmentStatusPresentation(
  record: ReportObservation,
  now = new Date(),
): AmendmentStatusPresentation {
  if (record.workPlanStatus && isPlan(record) && !/impedid|cancelad|anulad/.test(normalize(record.status))) {
    return amendmentStatusPresentation({...record, workPlanStatus: undefined,
      status: `Plano de trabalho · ${record.workPlanStatus}`, date: record.workPlanStatusDate || "", dateKind: "status_transition"}, now);
  }
  const primary = record.status?.trim() || "Situação não informada";
  const status = normalize(primary).replace(/_/g, " ");
  const detail = normalize(record.detail || "");
  const opinionDate = explicitOpinionDate(record);
  const publishedDate = opinionDate || record.date || "";
  const days = publishedDate ? elapsedDays(publishedDate, now) : null;
  const statusDate = record.dateKind === "status_transition";
  const opinionTimeline = opinionDate
    ? `Último parecer: ${formatPublishedDate(opinionDate)}${days === null ? "" : ` · há ${days} ${days === 1 ? "dia" : "dias"}`}`
    : record.date
      ? `${statusDate ? "Situação desde" : record.dateKind === "submission" ? "Cadastrada em" : record.dateKind === "signature" ? "Assinatura publicada" : record.dateKind === "bank_order" ? "Data da OB" : "Última atualização publicada"}: ${formatPublishedDate(record.date)}${statusDate && days !== null ? ` · há ${days} ${days === 1 ? "dia" : "dias"}` : ""}`
      : "Data da situação não informada";
  const waitingProponent =
    status.includes("complementacao") &&
    !status.includes("complementado") &&
    !status.includes("enviado para analise");
  const withMinistry = !status.includes("aguardando envio") && (
    status.includes("enviado para analise") ||
    /(?:em |para |de )analise\b/.test(status) ||
    status.includes("analise tecnica") ||
    status.includes("reanalise") ||
    status.includes("analise de merito"));
  const awaitingFormalization = status.includes("aguardando formalizacao");
  const rowCommitted = typeof record.committed === "number" && record.committed > 0;
  const rowPaid = typeof record.paid === "number" && record.paid > 0;
  const awaitingPayment =
    status.includes("aguardando pagamento") ||
    (rowCommitted && record.paid === 0 && !waitingProponent && !awaitingFormalization);
  const paid = /\b(?:paga|pago|quitada|quitado)\b/.test(status) || rowPaid;
  const impeded = /\bimpedid[ao]\b/.test(status) || (!status.includes("sem impedimento") && status.includes("impedimento")) || /rejeitad|bloquead/.test(status) || detail.includes("impedimento publicado:");

  if (/\batrasad[ao]s?\b/.test(status) && !/sem atraso|nao atrasad/.test(status)) {
    return { tone: "attention", icon: "⚠", primary, owner: "Atrasada", timeline: opinionTimeline, emphasized: true };
  }
  if (waitingProponent) {
    return {
      tone: "critical",
      icon: "⚠",
      primary,
      owner: record.source === "fnas" ? "Aguardando complementação do gestor" : "Aguardando resposta do proponente",
      timeline: opinionDate
        ? `Último parecer: ${formatPublishedDate(opinionDate)}${days === null ? "" : ` · parada há ${days} ${days === 1 ? "dia" : "dias"}`}`
        : opinionTimeline,
      emphasized: true,
    };
  }
  if (impeded) {
    return {
      tone: "critical",
      icon: "⚠",
      primary,
      owner: "Exige conferência do impedimento publicado",
      timeline: opinionTimeline,
      emphasized: true,
    };
  }
  if (awaitingFormalization) {
    return {
      tone: "ministry",
      icon: "",
      primary,
      owner: "Com o órgão responsável",
      timeline: opinionTimeline,
      emphasized: false,
    };
  }
  if (withMinistry) {
    return {
      tone: "ministry",
      icon: "",
      primary,
      owner: "Com o ministério",
      timeline: opinionTimeline,
      emphasized: false,
    };
  }
  if (record.source === "fnas" && record.operationKind === "fund_transfer" && record.instrumentId && record.amount != null) {
    return {tone:"success",icon:"✓",primary,owner:"Repasse FNAS confirmado por OB",timeline:opinionTimeline,emphasized:false};
  }
  if (record.source === "fnas" && record.operationKind === "fund_programming" && rowCommitted) {
    return {tone:"financial",icon:"⏳",primary,owner:"Programação empenhada sem OB publicada",timeline:opinionTimeline,emphasized:false};
  }
  if (status.includes("pagamento parcial") || (rowPaid && rowCommitted && record.paid! < record.committed!)) {
    return {tone:"financial", icon:"⏳", primary, owner:"Pagamento parcial publicado", timeline:opinionTimeline, emphasized:false};
  }
  if (paid || (record.objectStage === "instrument" && status.includes("em execucao"))) {
    return {
      tone: "success",
      icon: "✓",
      primary,
      owner: !paid ? "Instrumento em execução" : record.objectStage === "proposal" ? "Pagamento publicado na proposta; não individualizado por emenda" : "Pagamento registrado na fonte",
      timeline: opinionTimeline,
      emphasized: false,
    };
  }
  if (awaitingPayment) {
    return {
      tone: "financial",
      icon: "⏳",
      primary,
      owner: "Aguardando pagamento",
      timeline: opinionTimeline,
      emphasized: false,
    };
  }
  return {
    tone: "neutral",
    icon: "",
    primary,
    owner: "",
    timeline: record.date ? opinionTimeline : "",
    emphasized: false,
  };
}

// The Parcerias adapter stores parceria.nu_externo in proposalNumber on operational rows.
function publicProposalNumber(record: ReportObservation) {
  if (record.source === "parcerias" && /^(?:proposta|distribuicao|parceria)-/.test(record.id)) return null;
  return record.proposalNumber || null;
}
function operationKey(record: ReportObservation) {
  if (record.proposalNumber) return `public-proposal:${record.proposalNumber}`;
  if (record.proposalId) return `${record.source}:proposal:${record.proposalId}`;
  const plan = record.detail.match(/(?:historico do |histórico do )?plano\s+([^;.\s]+)/i)?.[1];
  if (plan) return `${record.source}:plan:${plan}`;
  return `${record.source}:${record.id}`;
}

function beneficiaryIdentity(record: ReportObservation) {
  return (
    reportCnpj(record.beneficiaryDocument || "") || reportCnpj(record.beneficiary || "") || null
  );
}

function beneficiaryStatusBadge(entry: AmendmentTableEntry) {
  const { tone, owner, primary } = entry.status;
  const status = normalize(primary);
  if (owner === "Atrasada") return { tone, label: "atrasada", priority: 5 };
  if (tone === "critical") {
    if (owner === "Aguardando resposta do proponente") {
      return { tone: "attention" as const, label: "em complementação", priority: 5 };
    }
    if (status.includes("impedimento")) {
      return { tone, label: "com impedimento", priority: 5 };
    }
    return { tone, label: "situação crítica", priority: 5 };
  }
  if (tone === "financial") {
    return {
      tone,
      label: status.includes("parcial") ? "pagamento parcial" : "aguardando pagamento",
      priority: 4,
    };
  }
  if (tone === "ministry") {
    return {
      tone,
      label: status.includes("formalizacao") ? "aguardando formalização" : "em análise",
      priority: 3,
    };
  }
  if (tone === "success") {
    return {
      tone,
      label: entry.record.operationKind === "fund_transfer"
        ? "OB publicada"
        : entry.record.objectStage === "proposal"
        ? "proposta paga na fonte"
        : owner === "Instrumento em execução"
          ? "instrumento em execução"
          : "pagamento na fonte",
      priority: 2,
    };
  }
  return null;
}

function buildBeneficiarySections(table: AmendmentTableEntry[], proposalCoverageComplete: boolean, fundTransferOnly: boolean, linkedDocuments: Set<string | null>): AmendmentBeneficiarySection[] {
  const sections = new Map<string, AmendmentBeneficiarySection>();
  for (const entry of table) {
    const operation = operationKey(entry.record);
    const document = entry.party.document;
    const key = entry.conflict
      ? `conflict:${operation}`
      : document
        ? `cnpj:${document}:${entry.party.role}`
        : `unresolved:${operation}`;
    const current = sections.get(key) || {
      key,
      name: entry.conflict ? "Identidade em conflito" : entry.party.name,
      document: entry.conflict ? null : document,
      locality: null,
      roles: [],
      entries: [],
      proposalCount: 0,
      indicationAmount: null,
      summary: "",
      conflict: entry.conflict,
      badges: [],
      hiddenBadgeCount: 0,
    };
    if (!current.entries.length || !current.name || !entry.party.namePublished) {
      current.name = current.name || entry.party.name;
    }
    if (entry.party.namePublished && !current.entries.some((item) => item.party.namePublished)) {
      current.name = entry.party.name;
    }
    current.entries.push(entry);
    if (!current.roles.includes(entry.party.role)) current.roles.push(entry.party.role);
    sections.set(key, current);
  }
  for (const section of sections.values()) {
    const byOperation = new Map<string, NonNullable<ReturnType<typeof beneficiaryStatusBadge>>>();
    for (const entry of section.entries) {
      const badge = beneficiaryStatusBadge(entry);
      if (!badge) continue;
      const operation = operationKey(entry.record);
      const previous = byOperation.get(operation);
      if (!previous || badge.priority > previous.priority) byOperation.set(operation, badge);
    }
    const groupedBadges = new Map<string, { tone: AmendmentStatusTone; label: string; priority: number; count: number }>();
    for (const badge of byOperation.values()) {
      const key = `${badge.tone}:${badge.label}`;
      const previous = groupedBadges.get(key);
      groupedBadges.set(key, { ...badge, count: (previous?.count || 0) + 1 });
    }
    const orderedBadges = [...groupedBadges.values()].sort(
      (left, right) => right.priority - left.priority || left.label.localeCompare(right.label, "pt-BR"),
    );
    section.badges = orderedBadges.slice(0, 2).map(({ tone, label, count }) => ({
      tone,
      label: `${count > 1 ? `${count} ` : ""}${label}`,
    }));
    section.hiddenBadgeCount = Math.max(0, orderedBadges.length - section.badges.length);
    const proposals = new Set(
      section.entries
        .filter((entry) => entry.record.objectStage === "proposal")
        .map((entry) => operationKey(entry.record)),
    );
    section.proposalCount = proposals.size;
    const indicationValues = [
      ...new Set(
        section.entries
          .filter(
            (entry) =>
              entry.record.objectStage === "indication" ||
              entry.record.beneficiaryRole === "indication",
          )
          .map((entry) => entry.record.beneficiaryAmount)
          .filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
      ),
    ];
    section.indicationAmount = indicationValues.length === 1 && section.entries.length === 1 ? indicationValues[0] : null;
    const localities = [
      ...new Set(
        section.entries
          .map((entry) => {
            const municipality = entry.record.municipality?.trim();
            const uf = entry.record.uf?.trim().toUpperCase();
            if (municipality && uf) return `${municipality} · ${uf}`;
            if (municipality) return municipality;
            if (entry.record.municipalityIbge && uf) {
              return `Município IBGE ${entry.record.municipalityIbge} · ${uf}`;
            }
            return null;
          })
          .filter((value): value is string => Boolean(value)),
      ),
    ];
    section.locality = localities.length === 1 ? localities[0] : null;
    const parts: string[] = [];
    if (section.proposalCount) {
      parts.push(
        `${section.proposalCount} ${section.proposalCount === 1 ? "proposta" : "propostas"}`,
      );
    }
    const hasIndication = section.entries.some(
      (entry) =>
        entry.record.objectStage === "indication" || entry.record.beneficiaryRole === "indication",
    );
    if (!fundTransferOnly && hasIndication && !section.proposalCount && !linkedDocuments.has(section.document) && section.entries.some((entry) => entry.record.budgetUnit !== "55901" && !isDirect(entry.record))) {
      parts.push(proposalCoverageComplete
        ? "Sem proposta vinculada nas fontes consultadas"
        : "Proposta não localizada na cobertura disponível");
    }
    if (section.indicationAmount !== null) {
      parts.push(`indicação ${reportMoney(section.indicationAmount)}`);
    }
    section.summary = parts.length
      ? parts.join(" · ")
      : `${section.entries.length} ${section.entries.length === 1 ? "registro" : "registros"}`;
  }
  return [...sections.values()].sort((left, right) => {
    if (left.document && !right.document) return -1;
    if (!left.document && right.document) return 1;
    return left.name.localeCompare(right.name, "pt-BR");
  });
}

function buildProposalRegister(table: AmendmentTableEntry[]) {
  const operations = new Map<string, AmendmentTableEntry[]>();
  for (const entry of table) {
    const record = entry.record;
    if (!["parcerias", "investsus-fns", "discricionarias"].includes(record.source) || !["proposal", "instrument"].includes(record.objectStage || "")) continue;
    if (!record.proposalId && !record.proposalNumber) continue;
    const key = operationKey(record);
    operations.set(key, [...(operations.get(key) || []), entry]);
  }
  const registeredIds = new Set<string>();
  const sections: AmendmentProposalSection[] = [];
  for (const [key, entries] of operations) {
    const proposalEntries = entries.filter((entry) => entry.record.objectStage === "proposal");
    if (!proposalEntries.length) continue;
    const sector = proposalEntries.find((entry) => entry.record.source === "investsus-fns");
    const partnership = proposalEntries.find((entry) => entry.record.id.startsWith("proposta-"));
    const canonical = sector || partnership || proposalEntries[0];
    const record = canonical.record;
    const namedRecipients = proposalEntries.filter(entry => canonical.party.document &&
      entry.party.document === canonical.party.document && entry.party.role === canonical.party.role && entry.party.namePublished);
    const named = new Set(namedRecipients.map(entry => entry.party.name));
    const party = !canonical.party.namePublished && named.size === 1 ? namedRecipients[0].party : canonical.party;
    const distribution = proposalEntries.filter((entry) => entry.record.id.startsWith("distribuicao-"));
    const parties = new Set(proposalEntries.map(entry => entry.party.document).filter(Boolean));
    const amounts = new Set(proposalEntries.filter(entry => !entry.record.id.startsWith("distribuicao-")).map(entry => entry.record.amendmentAttributedAmount).filter(value => value != null));
    const conflict = entries.some((entry) => entry.conflict) || parties.size > 1 || amounts.size > 1;
    const attributedAmount = conflict ? null : typeof record.amendmentAttributedAmount === "number"
      ? record.amendmentAttributedAmount
      : distribution.length === 1 && typeof distribution[0].record.amendmentAttributedAmount === "number"
        ? distribution[0].record.amendmentAttributedAmount
        : null;
    const instruments = entries.filter((entry) => entry.record.objectStage === "instrument");
    for (const entry of entries) registeredIds.add(`${entry.record.source}:${entry.record.id}`);
    sections.push({
      key,
      conflict,
      record,
      current: isCurrent(record),
      number: publicProposalNumber(record) || "Número oficial não publicado",
      officialUrl: record.source === "discricionarias" && /^\d+$/.test(record.proposalId || "")
        ? "https://api-publica.transferegov.gestao.gov.br/discricionarias/propostas?id_proposta=" + record.proposalId : null,
      externalReference: !publicProposalNumber(record) ? record.proposalNumber || null : null,
      source: [...new Set(entries.map(entry => reportSources[entry.record.source] || entry.record.source))].join(" · "),
      party: conflict
        ? { name: "Identidade em conflito", document: null, role: "Parte em conflito", namePublished: false }
        : party,
      locality: record.municipality?.trim()
        ? `${record.municipality.trim()}${record.uf ? ` · ${record.uf.trim().toUpperCase()}` : ""}`
        : null,
      status: conflict
        ? { tone: "critical", icon: "⚠", primary: "Registros em conflito", owner: "Identidade ou valor divergente na mesma operação", timeline: "", emphasized: true }
        : canonical.status,
      attributedAmount,
      globalAmount: conflict ? null : (record.source === "discricionarias" ? record.amount : partnership?.record.amount) ?? null,
      publishedPaid: conflict ? null : sector?.record.proposalPublishedPaid ?? null,
      publishedCommitted: conflict ? null : sector?.record.proposalPublishedCommitted ?? null,
      hasPartnership: entries.some(entry => entry.record.source === "parcerias"),
      object: record.object?.trim() || partnership?.record.object?.trim() || null,
      distributions: distribution,
      instruments,
    });
  }
  sections.sort((left, right) => left.number.localeCompare(right.number, "pt-BR", { numeric: true }));
  return { sections, registeredIds };
}

function inactiveClassification(record: ReportObservation) {
  return record.source === "siop" && record.budgetAmount === 0 &&
    ![record.beneficiaryAmount, record.committed, record.paid].some(value => value != null && value > 0);
}
function isDirect(record: ReportObservation) {
  return !inactiveClassification(record) && (record.operationKind === "direct_application" || (record.source === "siop" && record.applicationMode === "90"));
}
function isPlan(record: ReportObservation) {
  return record.operationKind === "action_plan" || (record.source === "transferegov" && record.id.startsWith("pa-"));
}
function isCurrent(record: ReportObservation) {
  const status=normalize(record.status);
  return !/cancelad|rejeitad|retirad|excluid|arquivad|desist|anulad|nao aprovad|inativ|encerrad/.test(status) && /cadastrad|enviad|analise|aceit|aprova|autoriza|qualificad|complementacao|aguardando|celebrad|execucao|empenhad|paga|distribuicao/.test(status);
}
function countBankOrders(records: readonly ReportObservation[]) {
  return new Set(records.filter(r => r.source === "fnas" && r.operationKind === "fund_transfer" && r.instrumentId && r.amount != null)
    .map(r => JSON.stringify([r.proposalNumber || r.proposalId, r.instrumentId]))).size;
}
export function proposalSummary(
  records: readonly ReportObservation[],
  financial: Unified["financial"],
  budgetUnits: readonly string[] = [],
) {
  const proposals=records.filter(r=>r.objectStage === "proposal" && !isPlan(r) && !isDirect(r) && isCurrent(r));
  const count=(items:readonly ReportObservation[])=>new Set(items.map(operationKey)).size;
  const plans = records.filter(r => isPlan(r) && !r.id.startsWith("public-plan-history-"));
  const impededPlans = plans.filter(r => /\bimpedid[oa]\b/.test(normalize(r.status)));
  const proposalCount=count(proposals),planCount=count(plans) - count(impededPlans);
  const directCount=new Set(records.filter(isDirect).map(r => r.budgetProgrammingCode || r.id)).size;
  const transferCount=countBankOrders(records);
  const transfers = records.filter(r => r.source === "fnas" && r.operationKind === "fund_transfer" && r.instrumentId && r.amount != null);
  const fundCount = transfers.length && transfers.every(r => beneficiaryIdentity(r))
    ? new Set(transfers.map(beneficiaryIdentity)).size : 0;
  const fundPrograms = new Set(records.filter(r => r.source === "fnas" && beneficiaryIdentity(r) && r.proposalNumber)
    .map(r => JSON.stringify([beneficiaryIdentity(r),r.proposalNumber])));
  const separateProposalCount = count(proposals.filter(r => !(r.source === "parcerias" && fundPrograms.has(JSON.stringify([beneficiaryIdentity(r),r.proposalNumber])))));

  const programmingCount=new Set(records.filter(r=>r.operationKind === 'fund_programming' && r.source === 'fnas').map(r=>r.id)).size;
  const units=new Set([...budgetUnits,...records.map(r=>r.budgetUnit||'').filter(Boolean)]);
  const fundTransferOnly=units.size>0 && [...units].every(unit=>unit==='55901');
  const related=new Set([...proposals,...plans].map(beneficiaryIdentity).filter(Boolean));
  const indications=records.filter(r=>!fundTransferOnly&&!isDirect(r)&&r.budgetUnit!=='55901'&&(r.objectStage === 'indication'||r.source === 'siop'||r.beneficiaryRole === 'indication')&&(r.beneficiaryAmount != null||r.source==='discricionarias'&&r.objectStage==='indication'&&r.amount!=null)&&beneficiaryIdentity(r));
  const missing=new Set(indications.filter(r=>!related.has(beneficiaryIdentity(r))).map(r=>[beneficiaryIdentity(r),r.expenseGroup||'',r.budgetClassificationCode||''].join('|'))).size;
  const requiredSources=[
    'parcerias',
    'transferegov',
    ...(records.some(r => r.source === 'siop' && ['30', '40', '50'].includes(r.applicationMode || '') && r.actionCode !== '0EC2' && r.budgetUnit !== '55901') ? ['discricionarias'] : []),
    ...([...units].some(u=>u.startsWith('36'))||records.some(r=>r.source==='investsus-fns')?['investsus-fns']:[]),
    ...([...units].some(u=>u.startsWith('26'))||records.some(r=>r.source==='fnde')?['fnde']:[]),
  ];
  const isProposalSourceRelevant=(source:string)=>requiredSources.includes(source);
  const proposalSources=(financial?.sourceCoverage||[]).filter(s=>isProposalSourceRelevant(s.source));
  const sufficient=financial?.metrics.proposals.coverage === 'confirmed' && requiredSources.every(source=>proposalSources.some(s=>s.source===source && (['parcerias','transferegov'].includes(source)?['ok','not_applicable']:['ok']).includes(s.status))) && proposalSources.some(s=>s.status==='ok');
  const withoutProposalCount=sufficient?missing:0;
  const parts:string[]=[];
  for(const [n,singular,plural] of [[fundCount,'fundo pago','fundos pagos'],[transferCount,fundCount?'ordem bancária':'repasse pago por OB',fundCount?'ordens bancárias':'repasses pagos por OB'],[programmingCount,'programação FNAS sem OB','programações FNAS sem OB'],[separateProposalCount,transferCount?'proposta vinculada':'proposta vigente',transferCount?'propostas vinculadas':'propostas vigentes'],[planCount,'plano de ação','planos de ação'],[count(impededPlans),'plano impedido','planos impedidos'],[directCount,'aplicação direta','aplicações diretas'],[withoutProposalCount,'valor sem proposta','valores sem proposta']] as const)if(n)parts.push(`${n} ${n===1?singular:plural}`);
  if (!parts.length && missing && !sufficient) parts.push("Indicações com cobertura de propostas incompleta");
  const instruments=count(records.filter(r=>r.objectStage==='instrument'));
  if(!parts.length&&instruments)parts.push(`${instruments} ${instruments===1?'instrumento':'instrumentos'}`);
  const badgeKeys=[...(fundCount?['kind:fund-paid']:[]),...(transferCount?['kind:bank-order']:[]),...(programmingCount?['kind:fnas-programming']:[]),...(separateProposalCount?['kind:proposal']:[]),...(planCount?['kind:action-plan']:[]),...(count(impededPlans)?['kind:impeded-plan']:[]),...(directCount?['kind:direct']:[]),...(withoutProposalCount?['kind:without-proposal-confirmed']:[]),...(!sufficient&&missing?['kind:proposal-not-located']:[]),...(!parts.length&&instruments?['kind:instrument']:[])];
  return {badgeKeys,proposalCount,planCount,directCount,transferCount,withoutProposalCount,unresolvedCount:sufficient?0:missing,missingCount:missing,fundTransferOnly,coverageComplete:Boolean(sufficient),limitedSources:requiredSources.filter(source=>!proposalSources.some(s=>s.source===source && (['parcerias','transferegov'].includes(source)?['ok','not_applicable']:['ok']).includes(s.status))).map(source=>({source,status:proposalSources.find(s=>s.source===source)?.status||'sem estado publicado'})),label:`${parts.length?parts.join(' e '):'Registros publicados'} · ver detalhes`};
}

function statusBadges(records: readonly ReportObservation[], now: Date) {
  const byOperation = new Map<string, AmendmentStatusPresentation>();
  for (const record of records.filter((item) => (item.objectStage === "proposal" || isDirect(item)) && !item.id.startsWith("public-plan-history-"))) {
    const presentation = amendmentStatusPresentation(record, now);
    const key = operationKey(record);
    const current = byOperation.get(key);
    const priority: Record<AmendmentStatusTone, number> = {
      critical: 6,
      attention: 5,
      financial: 4,
      ministry: 3,
      success: 2,
      neutral: 1,
    };
    if (!current || priority[presentation.tone] > priority[current.tone]) {
      byOperation.set(key, presentation);
    }
  }
  const statuses = [...byOperation.values()];
  const count = (tone: AmendmentStatusTone) => statuses.filter((item) => item.tone === tone).length;
  const critical = count("critical");
  const financial = statuses.filter(s => s.owner === "Aguardando pagamento" || s.owner === "Pagamento parcial publicado").length;
  const ministry = statuses.filter(s => s.owner === "Com o ministério").length;
  const formalization = statuses.filter(s => s.owner === "Com o órgão responsável").length;
  const complementation = statuses.filter(
    (item) => item.owner === "Aguardando resposta do proponente",
  ).length;
  return {
    statuses,
    badges: [
      ...(complementation
        ? [
            {
              id:"op:complementation",tone: "attention" as const,
              label: `${complementation} em complementação`,
            },
          ]
        : []),
      ...(count("attention") ? [{id:"op:overdue",tone: "attention" as const, label: `${count("attention")} ${count("attention") === 1 ? "atrasada" : "atrasadas"}`}] : []),
      ...(critical > complementation
        ? [
            {
              id:"op:critical",tone: "critical" as const,
              label: `⚠ ${critical - complementation} ${critical - complementation === 1 ? "situação crítica" : "situações críticas"}`,
            },
          ]
        : []),
      ...(financial
        ? [{id:"op:awaiting-payment", tone: "financial" as const, label: `⏳ ${financial} aguardando pagamento` }]
        : []),
      ...(formalization ? [{id:"op:formalization",tone: "ministry" as const, label: `${formalization} aguardando formalização`}] : []),
      ...(ministry
        ? [
            {
              id:"op:analysis",tone: "ministry" as const,
              label: `${ministry} em análise`,
            },
          ]
        : []),
    ],
  };
}

type NarrativeFact = {
  kind: "composition" | "situation" | "unlinked" | "coverage" | "territory" | "conflict";
  text: string;
  evidence: { source: string; id: string }[];
};

type NarrativeStage = {
  key: string;
  priority: number;
  singular: string;
  plural: string;
};

const narrativeEvidence = (entries: readonly AmendmentTableEntry[]) =>
  [...new Map(entries.map(({record}) => [
    `${record.source}:${record.id}`,
    {source: record.source, id: record.id},
  ])).values()];

function narrativeStage(entry: AmendmentTableEntry): NarrativeStage | null {
  const {record, status} = entry;
  const primary = normalize(status.primary).replace(/_/g, " ");
  if (entry.conflict) return {
    key: "conflict", priority: 110,
    singular: "tem identidade ou valor divergente nos registros",
    plural: "têm identidade ou valor divergente nos registros",
  };
  if (status.owner === "Exige conferência do impedimento publicado" || /impedid|impedimento|rejeitad|bloquead/.test(primary)) {
    return {
      key: "impeded", priority: 100,
      singular: "tem impedimento ou rejeição publicados e exige conferência",
      plural: "têm impedimento ou rejeição publicados e exigem conferência",
    };
  }
  if (status.owner === "Aguardando resposta do proponente" || status.owner === "Aguardando complementação do gestor") {
    return {
      key: "complementation", priority: 95,
      singular: status.owner === "Aguardando complementação do gestor"
        ? "aguarda complementação do gestor"
        : "está em complementação e aguarda resposta do proponente",
      plural: status.owner === "Aguardando complementação do gestor"
        ? "aguardam complementação do gestor"
        : "estão em complementação e aguardam resposta do proponente",
    };
  }
  if (/merito aprovado.*aguardando analise tecnico.?economica/.test(primary)) {
    return {
      key: "merit-approved", priority: 88,
      singular: "tem mérito aprovado e aguarda análise técnico-econômica",
      plural: "têm mérito aprovado e aguardam análise técnico-econômica",
    };
  }
  if (/autorizad.*aguardando empenho/.test(primary)) {
    return {
      key: "authorized", priority: 86,
      singular: "aguarda empenho após autorização",
      plural: "aguardam empenho após autorização",
    };
  }
  if (status.owner === "Com o órgão responsável" || /empenhad.*aguardando formalizacao/.test(primary)) {
    return {
      key: "formalization", priority: 84,
      singular: "tem empenho publicado e aguarda formalização",
      plural: "têm empenho publicado e aguardam formalização",
    };
  }
  if (status.owner === "Com o ministério") {
    if (/reanalise.*merito/.test(primary)) return {
      key: "merit-review", priority: 82,
      singular: "está em reanálise técnica de mérito",
      plural: "estão em reanálise técnica de mérito",
    };
    if (/analise tecnico.?economica/.test(primary)) return {
      key: "economic-review", priority: 81,
      singular: "está em análise técnico-econômica",
      plural: "estão em análise técnico-econômica",
    };
    if (/analise tecnica.*merito|analise de merito/.test(primary)) return {
      key: "merit-review", priority: 80,
      singular: "está em análise técnica de mérito",
      plural: "estão em análise técnica de mérito",
    };
    return {
      key: "ministry-review", priority: 78,
      singular: "está em análise no ministério",
      plural: "estão em análise no ministério",
    };
  }
  if (status.owner === "Pagamento parcial publicado") return {
    key: "partial-payment", priority: 74,
    singular: "tem pagamento parcial publicado na fonte",
    plural: "têm pagamento parcial publicado na fonte",
  };
  if (status.owner === "Aguardando pagamento") return {
    key: "awaiting-payment", priority: 72,
    singular: "tem empenho publicado e aguarda pagamento",
    plural: "têm empenho publicado e aguardam pagamento",
  };
  if (record.operationKind === "fund_programming" && status.owner === "Programação empenhada sem OB publicada") return {
    key: "fund-programming", priority: 70,
    singular: "tem empenho publicado, sem ordem bancária publicada",
    plural: "têm empenho publicado, sem ordem bancária publicada",
  };
  if (status.owner === "Instrumento em execução" || /em execucao|em execução/.test(primary)) return {
    key: "execution", priority: 58,
    singular: "tem instrumento em execução",
    plural: "têm instrumentos em execução",
  };
  if (status.tone === "success" || /\b(?:paga|pago|quitada|quitado)\b/.test(primary)) return {
    key: "paid", priority: 50,
    singular: record.operationKind === "fund_transfer"
      ? "tem repasse publicado por ordem bancária"
      : "tem pagamento publicado na fonte",
    plural: record.operationKind === "fund_transfer"
      ? "têm repasses publicados por ordem bancária"
      : "têm pagamentos publicados na fonte",
  };
  if (/aprovad|aceit|celebrad|assinad/.test(primary)) return {
    key: "approved", priority: 42,
    singular: "tem aprovação publicada na fonte",
    plural: "têm aprovação publicada na fonte",
  };
  if (record.objectStage === "proposal" && isCurrent(record)) return {
    key: `published:${primary}`, priority: 35,
    singular: `tem a situação “${status.primary}” publicada`,
    plural: `têm a situação “${status.primary}” publicada`,
  };
  return null;
}

function narrativeOperationAmount(record: ReportObservation) {
  if (typeof record.amendmentAttributedAmount === "number" && Number.isFinite(record.amendmentAttributedAmount)) {
    return record.amendmentAttributedAmount;
  }
  if (["investsus-fns", "transferegov", "fnas"].includes(record.source) &&
      typeof record.amount === "number" && Number.isFinite(record.amount)) {
    return record.amount;
  }
  return null;
}

function narrativeDate(entry: AmendmentTableEntry) {
  const opinion = explicitOpinionDate(entry.record);
  if (opinion) return `último parecer em ${formatPublishedDate(opinion)}`;
  if (entry.record.date && entry.record.dateKind === "status_transition") {
    return `desde ${formatPublishedDate(entry.record.date)}`;
  }
  return null;
}

type NarrativeIdentity = {name: string; municipality?: string};
function narrativePlace(entry: AmendmentTableEntry, namesByDocument: ReadonlyMap<string, string>, namesByProposal: ReadonlyMap<string, NarrativeIdentity>) {
  const municipality = entry.record.municipality?.trim();
  const linked = entry.record.proposalId ? namesByProposal.get(`${entry.record.source}:${entry.record.proposalId}`) : undefined;
  const publishedName = entry.party.document && namesByDocument.get(entry.party.document) ||
    (entry.party.namePublished ? entry.party.name : undefined) || linked?.name;
  if (publishedName) {
    const name = readableAmendmentText(publishedName);
    const place = municipality || linked?.municipality;
    return place && !normalize(name).includes(normalize(place))
      ? `${name} · ${readableAmendmentText(place)}`
      : name;
  }
  if (municipality) return readableAmendmentText(municipality);
  return "beneficiário sem nome publicado";
}

function narrativeSubjectDetail(entry: AmendmentTableEntry, namesByDocument: ReadonlyMap<string, string>, namesByProposal: ReadonlyMap<string, NarrativeIdentity>) {
  const parts = [narrativePlace(entry, namesByDocument, namesByProposal)];
  const amount = narrativeOperationAmount(entry.record);
  if (amount !== null) parts.push(reportMoney(amount));
  const date = narrativeDate(entry);
  if (date) parts.push(date);
  return parts.length === 1 ? parts[0] : `${parts[0]} (${parts.slice(1).join(", ")})`;
}

function joinPortuguese(items: readonly string[]) {
  if (items.length <= 1) return items[0] || "";
  if (items.length === 2) return `${items[0]} e ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
}

function narrativeGroupText(stage: NarrativeStage, entries: readonly AmendmentTableEntry[], namesByDocument: ReadonlyMap<string, string>, namesByProposal: ReadonlyMap<string, NarrativeIdentity>) {
  const kind = entries.every(entry => isPlan(entry.record)) ? "planos" :
    entries.every(entry => entry.record.operationKind === "fund_programming") ? "programações" :
      entries.every(entry => entry.record.objectStage === "indication" || entry.record.source === "siop") ? "itens orçamentários" :
      entries.every(entry => entry.record.objectStage === "instrument") ? "instrumentos" : "propostas";
  if (entries.length === 1) {
    const entry = entries[0];
    const label = isPlan(entry.record) ? "O plano de ação" :
      entry.record.operationKind === "fund_programming" ? "A programação" :
        entry.record.objectStage === "indication" || entry.record.source === "siop" ? "O item orçamentário" :
        entry.record.objectStage === "instrument" ? "O instrumento" : "A proposta";
    return `${label} de ${narrativeSubjectDetail(entry, namesByDocument, namesByProposal)} ${stage.singular}.`;
  }
  if (entries.length <= 4) {
    const subjects = entries.map(entry => narrativePlace(entry, namesByDocument, namesByProposal));
    const uniqueSubjects = [...new Set(subjects)];
    if (uniqueSubjects.length === 1) {
      return `${entries.length} ${kind} de ${uniqueSubjects[0]} ${stage.plural}.`;
    }
    const article = kind === "propostas" || kind === "programações" ? "As" : "Os";
    return `${article} ${kind} de ${joinPortuguese(uniqueSubjects)} ${stage.plural}.`;
  }
  const places = [...new Set(entries.map(entry => narrativePlace(entry, namesByDocument, namesByProposal)))];
  if (places.length === 1 && places[0] === "beneficiário sem nome publicado") {
    return `${entries.length} ${kind} ${stage.plural}; o resumo não dispõe de um nome vinculável a essas operações.`;
  }
  const feminine = kind === "propostas" || kind === "programações";
  const placesText = places.length <= 4
    ? ` de ${joinPortuguese(places)}`
    : `, ${feminine ? "distribuídas" : "distribuídos"} entre ${places.length} beneficiários`;
  return `${entries.length} ${kind}${placesText}${places.length <= 4 ? "" : ","} ${stage.plural}.`;
}

function operationalSummary(
  table: readonly AmendmentTableEntry[],
  proposal: ReturnType<typeof proposalSummary>,
  indicatedByParty: ReadonlyMap<string, number>,
  attributedByParty: ReadonlyMap<string, number>,
  partyAmountsConfirmed: boolean,
): { text: string; facts: NarrativeFact[] } {
  const facts: NarrativeFact[] = [];
  const publishedNames = new Map<string, Set<string>>();
  for (const entry of table) {
    if (!entry.party.document || !entry.party.namePublished) continue;
    const names = publishedNames.get(entry.party.document) || new Set<string>();
    names.add(readableAmendmentText(entry.party.name));
    publishedNames.set(entry.party.document, names);
  }
  const namesByDocument = new Map([...publishedNames].flatMap(([document, names]) => {
    const candidates = [...names].sort((a, b) => b.length - a.length);
    const mostSpecific = candidates[0];
    return candidates.every(name => normalize(mostSpecific).includes(normalize(name)))
      ? [[document, mostSpecific] as const] : [];
  }));
  const proposalIdentities = new Map<string, NarrativeIdentity[]>();
  for (const entry of table) {
    if (!entry.record.proposalId || !entry.party.namePublished || entry.record.objectStage !== "proposal") continue;
    const key = `${entry.record.source}:${entry.record.proposalId}`;
    proposalIdentities.set(key, [...(proposalIdentities.get(key) || []), {
      name: entry.party.name, municipality: entry.record.municipality,
    }]);
  }
  const namesByProposal = new Map([...proposalIdentities].flatMap(([key, identities]) => {
    const names = [...new Set(identities.map(item => normalize(item.name)))];
    if (names.length !== 1) return [];
    return [[key, identities[0]] as const];
  }));
  const transfers = table.filter(({record}) => record.source === "fnas" && record.operationKind === "fund_transfer" && record.instrumentId);
  if (transfers.length && proposal.transferCount) {
    const funds = new Set(transfers.map(entry => entry.party.document).filter(Boolean)).size;
    facts.push({
      kind: "composition",
      text: funds
        ? `${funds} ${funds === 1 ? "fundo tem" : "fundos têm"} repasses publicados em ${proposal.transferCount} ${proposal.transferCount === 1 ? "ordem bancária FNAS" : "ordens bancárias FNAS"}; esses registros não comprovam crédito em conta.`
        : `Há ${proposal.transferCount} ${proposal.transferCount === 1 ? "ordem bancária FNAS publicada" : "ordens bancárias FNAS publicadas"}, sem identificação completa dos fundos; esses registros não comprovam crédito em conta.`,
      evidence: narrativeEvidence(transfers),
    });
  }
  const directApplications = [
    ...new Map(table.filter(entry => isDirect(entry.record)).map(entry => [
      entry.record.budgetProgrammingCode || entry.record.budgetClassificationCode || operationKey(entry.record),
      entry,
    ])).values(),
  ];
  if (directApplications.length) {
    facts.push({
      kind: "composition",
      text: directApplications.length === 1
        ? "A emenda também possui aplicação direta executada pelo próprio órgão; essa parcela permanece separada das propostas de transferência."
        : `A emenda também possui ${directApplications.length} parcelas de aplicação direta executadas pelo próprio órgão; elas permanecem separadas das propostas de transferência.`,
      evidence: narrativeEvidence(directApplications),
    });
  }
  const conflicted = table.filter(entry => entry.conflict);
  if (conflicted.length) facts.push({
    kind: "conflict",
    text: "Há operação com identificação divergente de beneficiário; confira os registros antes de atribuir valores.",
    evidence: narrativeEvidence(conflicted),
  });

  // Only operational rows describe an operational situation. Budget and indication rows
  // remain evidence for coverage and should not duplicate an impeded proposal or plan.
  const operational = table.filter(entry => {
    const record = entry.record;
    if (record.id.startsWith("public-plan-history-")) return false;
    if (proposal.transferCount && record.operationKind === "fund_transfer") return false;
    return record.objectStage === "proposal" || record.objectStage === "instrument" ||
      isPlan(record) || record.operationKind === "fund_programming";
  });
  const byOperation = new Map<string, {entry: AmendmentTableEntry; stage: NarrativeStage}>();
  for (const entry of operational) {
    const stage = narrativeStage(entry);
    if (!stage) continue;
    const key = operationKey(entry.record);
    const previous = byOperation.get(key);
    if (!previous || stage.priority > previous.stage.priority ||
        stage.priority === previous.stage.priority && entry.record.objectStage === "instrument") {
      byOperation.set(key, {entry, stage});
    }
  }
  const byStage = new Map<string, {stage: NarrativeStage; entries: AmendmentTableEntry[]}>();
  for (const {entry, stage} of byOperation.values()) {
    const current = byStage.get(stage.key) || {stage, entries: []};
    current.entries.push(entry);
    byStage.set(stage.key, current);
  }
  if (!byOperation.size) {
    const indicationBlockers = table.filter(entry => {
      if (!(entry.record.objectStage === "indication" || entry.record.source === "siop")) return false;
      return narrativeStage(entry)?.key === "impeded";
    });
    if (indicationBlockers.length) {
      byStage.set("impeded", {
        stage: narrativeStage(indicationBlockers[0])!,
        entries: indicationBlockers,
      });
    }
  }
  for (const {stage, entries} of [...byStage.values()]
    .sort((left, right) => right.stage.priority - left.stage.priority)
    .slice(0, 4)) {
    facts.push({
      kind: "situation",
      text: narrativeGroupText(stage, entries, namesByDocument, namesByProposal),
      evidence: narrativeEvidence(entries),
    });
  }

  const unlinkedEntries = table.filter(entry =>
    entry.observation === "Indicado · sem proposta vinculada nas fontes consultadas" ||
    entry.observation === "Proposta não localizada na cobertura disponível.",
  );
  const unlinkedByParty = new Map<string, AmendmentTableEntry[]>();
  for (const entry of unlinkedEntries) {
    const key = entry.party.document || operationKey(entry.record);
    unlinkedByParty.set(key, [...(unlinkedByParty.get(key) || []), entry]);
  }
  const unlinkedFacts = [...unlinkedByParty.values()].map(entries => {
    const entry = entries[0];
    const document = entry.party.document;
    const indicatedCents = document ? indicatedByParty.get(document) : undefined;
    const recordAmount = entry.record.source === "discricionarias" && entry.record.amount != null
      ? entry.record.amount : entry.record.beneficiaryAmount;
    const amount = indicatedCents !== undefined ? indicatedCents / 100 : recordAmount;
    const value = typeof amount === "number" && Number.isFinite(amount) ? ` de ${reportMoney(amount)}` : "";
    const subject = narrativePlace(entry, namesByDocument, namesByProposal);
    return {
      kind: proposal.coverageComplete ? "unlinked" as const : "coverage" as const,
      text: proposal.coverageComplete
        ? `A indicação${value} para ${subject} permanece sem proposta vinculada nas fontes consultadas.`
        : `Para ${subject}, há indicação publicada${value}, mas a cobertura atual não permite confirmar se existe proposta vinculada.`,
      evidence: narrativeEvidence(entries),
    };
  });
  if (unlinkedFacts.length <= 2) facts.push(...unlinkedFacts);
  else if (unlinkedFacts.length) {
    facts.push({
      kind: proposal.coverageComplete ? "unlinked" : "coverage",
      text: proposal.coverageComplete
        ? `${unlinkedFacts.length} beneficiários têm indicação publicada sem proposta vinculada nas fontes consultadas.`
        : `Para ${unlinkedFacts.length} beneficiários com indicação publicada, a cobertura atual não permite confirmar o vínculo com propostas.`,
      evidence: unlinkedFacts.flatMap(fact => fact.evidence),
    });
  }
  if (partyAmountsConfirmed) {
    const unlinkedDocuments = new Set(unlinkedEntries.map(entry => entry.party.document).filter(Boolean));
    for (const [document, indicatedCents] of indicatedByParty) {
      const attributedCents = attributedByParty.get(document);
      if (attributedCents === undefined || indicatedCents <= attributedCents || unlinkedDocuments.has(document)) continue;
      const partyEntries = table.filter(entry => entry.party.document === document);
      if (!partyEntries.length) continue;
      const difference = (indicatedCents - attributedCents) / 100;
      facts.push({
        kind: "unlinked",
        text: `Para ${narrativePlace(partyEntries[0], namesByDocument, namesByProposal)}, a indicação confirmada supera em ${reportMoney(difference)} o valor atribuído às propostas vinculadas.`,
        evidence: narrativeEvidence(partyEntries),
      });
    }
  }
  if (facts.length) {
    const ordered = [
      ...facts.filter(fact => fact.kind === "conflict"),
      ...facts.filter(fact => fact.kind === "composition"),
      ...facts.filter(fact => fact.kind === "situation"),
      ...facts.filter(fact => fact.kind === "unlinked" || fact.kind === "coverage"),
    ].slice(0, 6);
    return {text: ordered.map(fact => fact.text).join(" "), facts: ordered};
  }
  const places = new Set(
    table
      .map(({ record }) =>
        record.municipality?.trim()
          ? `${record.municipality.trim()}${record.uf ? ` (${record.uf.trim().toUpperCase()})` : ""}`
          : null,
      )
      .filter((place): place is string => Boolean(place)),
  );
  const territory = places.size === 1
    ? `Vínculo territorial publicado: ${[...places][0]}.`
    : places.size > 1
      ? `Vínculos territoriais publicados em ${places.size} municípios nesta consulta.`
      : "Resumo operacional indisponível nos registros deste retrato.";
  const territoryFacts: NarrativeFact[] = [{kind: "territory", text: territory, evidence: narrativeEvidence(table)}];
  return {text: territory, facts: territoryFacts};
}

/** Data adapter only; presentation follows the supplied amendment report. */
/** Published LOA 2026 relationship already used by the amendment heading. No prefix inference. */
export function officialMinistryForBudgetUnit(year:number,unit:string){
 return year===2026&&unit==='36901'?{code:'36000',name:'Ministério da Saúde'}:null;
}

export function prototypeAmendment(
  row: Unified,
  programs: readonly TransferProgram[] = [],
  now = new Date(),
) {
  const year = row.essential?.year ?? Number(row.amendment.slice(0, 4));
  const records = (row.rows || []).map(record => record.source === "transferegov" && record.id.startsWith("pa-") ? {...record, objectStage:"proposal", operationKind:"action_plan"} : record).filter(
    (record) =>
      record.amendment === row.amendment && (record.year === undefined || record.year === year),
  );
  const live = identifyAmendmentPrograms({ ...row, rows: records }, programs);
  const saved = row.programIdentities;
  const selectedIdentities = saved?.some((program) => program.source === "transferegov")
    ? saved
    : live.some((program) => program.source === "transferegov")
      ? live
      : (saved ?? live);
  const identities = selectedIdentities.map(identity => ({
    ...identity,
    name: identity.name ? readableAmendmentText(identity.name) : null,
    ministry: identity.ministry ? readableAmendmentText(identity.ministry) : identity.ministry,
    actionName: identity.actionName ? readableAmendmentText(identity.actionName) : identity.actionName,
  }));
  const linked =
    identities.length === 1 && identities[0].source === "transferegov" ? identities[0] : null;
  const classification = records.filter(
    (record) => record.source === "siop" || record.officialClassification,
  );
  const validAction = (code?: string): code is string => Boolean(code && /^[0-9A-Z]{4}$/i.test(code));
  const funded = classification.filter(r => r.source === "siop" && r.budgetAmount != null && r.budgetAmount > 0 && validAction(r.actionCode));
  const budgetActions = [...new Set((funded.length ? funded : classification).map(record => record.actionCode).filter(validAction))];
  const actions = budgetActions.length ? budgetActions : validAction(linked?.actionCode) ? [linked.actionCode] : [];
  // LOA 2026, volume II, cadastro de ações. Only used for a code present in this amendment.
  const titles2026: Record<string, string> = {
    "20ZG": "Formulação e Gestão da Política Cultural",
    "8581": "Estruturação da Rede de Serviços de Atenção Primária à Saúde",
    "0E53": "Apoio à aquisição de Veículos para o Transporte Escolar da Educação Básica - Caminho da Escola",
    "8282": "Reestruturação e Modernização das Instituições Federais de Ensino Superior",
  };
  const actionNames = actions.flatMap(code => {
    const names = classification.filter(record => record.actionCode === code).map(record => record.actionName?.trim()).filter((name): name is string => Boolean(name));
    if (names.length) return [...new Set(names.map(readableAmendmentText))];
    const title = linked?.actionCode === code ? linked.actionName : undefined;
    return title ? [readableAmendmentText(title)] : year === 2026 && titles2026[code] ? [titles2026[code]] : [];
  });
  const units = linked
    ? linked.budgetUnitLabels || []
    : [
        ...new Set(
          classification
            .map((record) => [record.budgetUnit, record.budgetUnitName].filter(Boolean).join(" · "))
            .filter(Boolean),
        ),
      ];
  const publishedMinistries = [...new Set(identities.map(identity => identity.ministry?.trim()).filter((name): name is string => Boolean(name)))];
  const officialUnits = [...new Set(classification.map(record => record.budgetUnit?.trim()).filter((code): code is string => Boolean(code)))];
  // LOA 2026: a UO 36901 (Fundo Nacional de Saúde) integra o órgão 36000.
  const budgetMinistry = officialUnits.length===1?(()=>{const ministry=officialMinistryForBudgetUnit(year,officialUnits[0]);return ministry?`${ministry.code} ${ministry.name}`:"";})():"";
  const financial = row.financial;
  const fields = [
    { key: "budget", label: "Dotação atual" },
    { key: "proposals", label: "Propostas vigentes" },
    { key: "committed", label: "Empenhado" },
    { key: "paid", label: "Pago" },
    { key: "withoutCommitment", label: "Sem empenho" },
    { key: "withoutIndication", label: "Sem indicação" },
  ] as const;
  const metrics = fields.map((field) => {
    const metric = financial?.metrics[field.key];
    return {
      ...field,
      amount: metric
        ? metric.amount
        : field.key === "committed"
          ? row.committed
          : field.key === "paid" && !financial
            ? row.paid
            : null,
      coverage: metric?.coverage || "unavailable",
      purpose: ({budget:"Mostra o limite orçamentário vigente.",proposals:"Mostra a parcela das propostas vigentes atribuída a esta emenda.",committed:"Mostra os compromissos orçamentários publicados.",paid:"Mostra a execução paga, incluindo restos pagos confirmados.",withoutCommitment:"Mostra a dotação ainda não empenhada.",withoutIndication:"Mostra a dotação sem indicação confirmada."})[field.key],
      formula: metric?.formula || "Valor legado publicado no retrato; cobertura não informada.",
    };
  });
  const model = projectReportHierarchy(row.amendment, year, records);
  const historicalNames = new Map<string, Set<string>>();
  for (const record of records) {
    if (record.source !== "impedimentos-publicos") continue;
    const match = /^(\d{14})\s+-\s+(.+)$/.exec(record.beneficiary.trim());
    if (!match || match[1] !== record.beneficiaryDocument || /^(?:n[aã]o aplic[aá]vel|n[aã]o informado)$/i.test(match[2])) continue;
    const names = historicalNames.get(match[1]) || new Set<string>();
    names.add(match[2].trim());
    historicalNames.set(match[1], names);
  }
  const table: AmendmentTableEntry[] = model.groups.flatMap((group) =>
    [...group.indications, ...group.operations].flatMap((operation) =>
      operation.observations.map((record, index) => ({
        record,
        group: group.label,
        conflict: operation.conflict,
        label: operation.label,
        observation:
          operation.observations.length > 1
            ? `Observação ${index + 1}/${operation.observations.length}`
            : "",
        status: amendmentStatusPresentation(record, now),
        party: (() => {
          const party = amendmentPartyPresentation(record);
          const names = party.document && record.source === "discricionarias" && record.objectStage === "indication" && !party.namePublished
            ? historicalNames.get(party.document) : null;
          return names?.size === 1
            ? { ...party, name: [...names][0], namePublished: true, role: `${party.role} · nome no retrato histórico de impedimentos` }
            : party;
        })(),
      })),
    ),
  );
  const remaining = financial?.metrics.withoutCommitment;
  const proposal = proposalSummary(records, financial, row.essential?.budgetUnits || []);
  const proposalDocuments = new Set(records.filter(r => (r.objectStage === 'proposal' || isPlan(r)) && isCurrent(r)).map(beneficiaryIdentity).filter(Boolean));
  for(const entry of table){
    const record=entry.record,document=beneficiaryIdentity(record);
    const hasIndicationAmount = record.beneficiaryAmount != null || record.source === 'discricionarias' && record.objectStage === 'indication' && record.amount != null;
    if(!proposal.fundTransferOnly && !isDirect(record) && record.budgetUnit !== '55901' && (record.source === 'siop'||record.objectStage==='indication') && hasIndicationAmount && document && !proposalDocuments.has(document)){
      entry.observation = proposal.coverageComplete ? 'Indicado · sem proposta vinculada nas fontes consultadas' : 'Proposta não localizada na cobertura disponível.';
    }
  }
  // A heading can name a party using another observation of the same role and CNPJ.
  // The row itself still displays exactly what its own source published.
  const names = new Map<string, Set<string>>();
  for (const { party } of table) {
    if (!party.document || !party.namePublished) continue;
    const key = [party.role, party.document].join(":");
    const values = names.get(key) || new Set<string>();
    values.add(party.name);
    names.set(key, values);
  }
  const groupsFor = (entries: AmendmentTableEntry[]) => buildBeneficiarySections(entries, proposal.coverageComplete, proposal.fundTransferOnly, proposalDocuments).map(section => {
    const known = names.get([section.roles[0], section.document].join(":"));
    return !section.conflict && !section.entries.some(e => e.party.namePublished) && known?.size === 1
      ? {...section, name: [...known][0]} : section;
  });
  const beneficiarySections = groupsFor(table);
  const proposalRegister = buildProposalRegister(table);
  const operationalTables = new Map<string, AmendmentTableEntry[]>();
  const supporting: AmendmentTableEntry[] = [];
  for (const entry of table) {
    const r = entry.record;
    if (proposalRegister.registeredIds.has(`${r.source}:${r.id}`)) continue;
    const category = r.operationKind === "fund_transfer" ? "Repasses fundo a fundo"
      : r.operationKind === "fund_programming" ? "Programações FNAS sem ordem bancária"
      : isPlan(r) && !r.id.startsWith("public-plan-history-") ? "Planos de ação"
      : isDirect(r) ? "Aplicações diretas" : null;
    if (category) {
      const entries = operationalTables.get(category) || [];
      entries.push(entry);
      operationalTables.set(category, entries);
    } else supporting.push(entry);
  }
  const linkedSections = new Set<AmendmentProposalSection>();
  const fundSections = new Map<string, {key:string; entries:AmendmentTableEntry[]; proposals:AmendmentProposalSection[]; total:number|null}[]>();
  for (const [category, entries] of operationalTables) {
    if (!entries.every(e => e.record.source === "fnas")) continue;
    const byParty = new Map<string, AmendmentTableEntry[]>();
    for (const entry of entries) {
      const key = entry.party.document || entry.record.id;
      const group = byParty.get(key) || [];
      group.push(entry);
      byParty.set(key,group);
    }
    fundSections.set(category, [...byParty].map(([key, group]) => {
      const programs = new Set(group.map(e => e.record.proposalNumber).filter(Boolean));
      const proposals = proposalRegister.sections.filter(p => !p.conflict && p.party.document === key &&
        p.externalReference && programs.has(p.externalReference));
      proposals.forEach(p => linkedSections.add(p));
      const amounts = new Map<string, number>();
      let complete = true;
      for (const {record, conflict} of group) {
        const identity = JSON.stringify([record.proposalNumber || record.proposalId,record.instrumentId || record.id]);
        if (conflict || record.amount == null || (amounts.has(identity) && amounts.get(identity) !== record.amount)) complete = false;
        else amounts.set(identity, record.amount);
      }
      return {key, entries:group, proposals, total:complete ? [...amounts.values()].reduce((sum, v) => sum + Math.round(v * 100), 0) / 100 : null};
    }));
  }
  const budgetTotals = supporting.filter(entry => entry.record.source === "siop" && (entry.record.id.endsWith("-total") || inactiveClassification(entry.record)));
  const planHistory = supporting.filter(entry => entry.record.id.startsWith("public-plan-history-"));
  const secondary = new Set([...budgetTotals, ...planHistory]);
  const supplementarySections = groupsFor(supporting.filter(entry => !secondary.has(entry)));
  // Compare only the parcels already reconciled by the financial projection.
  const memoryByParty = (key: "indications" | "proposals") => {
    const result = new Map<string, number>();
    const metric = financial?.metrics[key];
    if (!metric || metric.coverage === "conflict" || metric.coverage === "unavailable") return result;
    const sourceRows = new Map(records.map(r => [JSON.stringify([r.source, r.id]), r]));
    for (const item of metric.included) {
      const r = sourceRows.get(JSON.stringify([item.source, item.sourceRecordId]));
      const document = r && beneficiaryIdentity(r);
      if (document && item.value != null) result.set(document, (result.get(document) || 0) + Math.round(item.value * 100));
    }
    return result;
  };
  const indicated = memoryByParty("indications");
  const attributed = memoryByParty("proposals");
  for (const section of supplementarySections) {
    if (!section.document || section.conflict || !section.roles.includes("Beneficiário indicado") || section.indicationAmount !== null) continue;
    const cents = indicated.get(section.document);
    if (cents !== undefined) section.summary += ` · indicação ${reportMoney(cents / 100)}`;
  }
  const comparisons = new Map<string, string>();
  for (const [document, cents] of indicated) {
    const linkedCents = attributed.get(document);
    if (linkedCents === undefined || cents <= linkedCents) continue;
    comparisons.set(document, `${reportMoney(cents / 100)} − ${reportMoney(linkedCents / 100)} = ${reportMoney((cents - linkedCents) / 100)}`);
  }
  const warningSummary = statusBadges(records, now);
  const hasConflict =
    row.conflicts.length > 0 || metrics.some((metric) => metric.coverage === "conflict");
  const excess = financial?.metrics.excessIndication;
  const hasExcess = excess?.coverage === "confirmed" && excess.amount !== null && excess.amount > 0;
  const hasRemaining =
    remaining?.coverage === "confirmed" && remaining.amount !== null && remaining.amount > 0;
  const hasOperationalAttention = warningSummary.statuses.some((status) =>
    ["attention", "ministry", "financial"].includes(status.tone),
  );
  const fullyConfirmed = metrics.every((metric) => metric.coverage === "confirmed");
  const cardTone: AmendmentCardTone =
    hasConflict || table.some((entry) => entry.status.tone === "critical")
      ? "critical"
      : hasExcess || hasRemaining || hasOperationalAttention
        ? "action"
        : fullyConfirmed
          ? "ok"
          : "neutral";

  const narrative = operationalSummary(
    table,
    proposal,
    indicated,
    attributed,
    financial?.metrics.indications?.coverage === "confirmed" &&
      financial?.metrics.proposals?.coverage === "confirmed",
  );
  return {
    year,
    modality: [...new Set(classification.map(r=>r.applicationMode === '90' ? 'aplicação direta' : r.applicationMode === '41' ? 'transferência fundo a fundo' : r.applicationMode ? 'transferência' : '').filter(Boolean))].join(' e ') || 'Modalidade não publicada',
    deadlineLabel: linked?.endDate && Date.parse(`${linked.endDate}T23:59:59`) < now.valueOf() ? 'Expirado' : linked?.endDate && Date.parse(`${linked.endDate}T23:59:59`)-now.valueOf() <= 7*86400000 ? 'Vence em breve' : 'Vigente',
    linked,
    identities,
    actions,
    actionNames,
    units,
    metrics,
    model,
    table,
    documents: records.filter(record => record.source === "transparencia" && record.documentCode),
    beneficiarySections,
    proposalRegister: proposalRegister.sections.filter(p => !linkedSections.has(p)),
    fundSections,
    supplementarySections,
    operationalTables,
    comparisons,
    budgetTotals,
    planHistory,
    proposal,
    warningBadges: warningSummary.badges,
    cardTone,
    summary: narrative.text,
    summaryFacts: narrative.facts,
    kicker: (publishedMinistries.length === 1 ? publishedMinistries[0] : "") || budgetMinistry || (units[0] ? `Órgão / unidade ${units[0]}` : "") || `Emendas ${row.essential?.rp || "· RP não informado"}`,
    title: actionNames.join(" / ") || "Nome da ação não publicado",
    coverageCode:fullyConfirmed?'confirmed':metrics.some(metric=>metric.coverage==='conflict')?'conflict':'partial',
    coverage: fullyConfirmed
      ? "Cobertura confirmada"
      : metrics.some((metric) => metric.coverage === "conflict")
        ? "Conferência necessária"
        : "Cobertura parcial",
  };
}

/** The individual proposal query never changes the full-snapshot dashboard totals. */
export function withDetailedProposals(row: Unified, details: AmendmentDetails | null): Unified {
  if (!details) return row;
  const rows = [
    ...details.rows,
    ...row.rows.filter(
      (record) =>
        !details.rows.some(
          (current) => current.source === record.source && current.id === record.id,
        ),
    ),
  ] as Row[];
  const financial = row.financial;
  return { ...row, rows, financial };
}

/** Proposals remain proposals when visually grouped under an FNAS programming. */
export function allAmendmentProposalSections(view:ReturnType<typeof prototypeAmendment>){
  return [...new Map([
    ...view.proposalRegister,
    ...[...view.fundSections.values()].flatMap(groups=>groups.flatMap(group=>group.proposals)),
  ].map(proposal=>[proposal.key,proposal])).values()];
}
