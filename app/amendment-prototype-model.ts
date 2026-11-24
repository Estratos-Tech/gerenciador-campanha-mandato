import type { AmendmentDetails, Row, Unified } from "./amendments-types";
import type { TransferProgram } from "./transfer-programs-view";
import { identifyAmendmentPrograms } from "@/lib/amendment-program";
import {
  projectReportHierarchy,
  reportCnpj,
  reportMoney,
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
  roles: string[];
  entries: AmendmentTableEntry[];
  proposalCount: number;
  indicationAmount: number | null;
  summary: string;
  conflict: boolean;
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

function formatPublishedDate(value: string) {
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
  const match = record.detail.match(
    /(?:ultimo|último)\s+parecer(?:\s+(?:em|de)|\s*:)?\s*(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})/i,
  );
  return match?.[1] || "";
}

/** Keeps the role published by each connector instead of treating every party as a beneficiary. */
export function amendmentPartyPresentation(record: ReportObservation): AmendmentPartyPresentation {
  const rawName = record.beneficiary?.trim() || "";
  const document = reportCnpj(record.beneficiaryDocument || "") || reportCnpj(rawName) || null;
  const namePublished = Boolean(rawName && !reportCnpj(rawName));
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
  if (record.beneficiaryRole === "execution") role = "Beneficiário da execução";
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
  const primary = record.status?.trim() || "Situação não informada";
  const status = normalize(primary);
  const detail = normalize(record.detail || "");
  const opinionDate = explicitOpinionDate(record);
  const publishedDate = opinionDate || record.date || "";
  const days = publishedDate ? elapsedDays(publishedDate, now) : null;
  const statusDate = record.source === "investsus-fns";
  const ageReliable = Boolean(opinionDate) || statusDate || detail.includes("historico");
  const opinionTimeline = opinionDate
    ? `Último parecer: ${formatPublishedDate(opinionDate)}${days === null ? "" : ` · há ${days} dias`}`
    : record.date
      ? `${statusDate ? "Situação desde" : "Data publicada"}: ${formatPublishedDate(record.date)}${statusDate && days !== null ? ` · há ${days} dias` : ""}`
      : "Data da situação não informada";
  const waitingProponent =
    status.includes("complementacao") &&
    !status.includes("complementado") &&
    !status.includes("enviado para analise");
  const withMinistry =
    status.includes("enviado para analise") ||
    status.includes("analise tecnica") ||
    status.includes("reanalise") ||
    status.includes("analise de merito");
  const awaitingFormalization = status.includes("aguardando formalizacao");
  const rowCommitted = typeof record.committed === "number" && record.committed > 0;
  const rowPaid = typeof record.paid === "number" && record.paid > 0;
  const awaitingPayment =
    status.includes("aguardando pagamento") ||
    (rowCommitted && !rowPaid && !waitingProponent && !awaitingFormalization);
  const paid = /\b(?:paga|pago|quitada|quitado)\b/.test(status) || rowPaid;
  const impeded = status.includes("impedimento") || detail.includes("impedimento publicado");

  if (waitingProponent) {
    return {
      tone: "critical",
      icon: "⚠",
      primary,
      owner: "Aguardando resposta do proponente",
      timeline: opinionDate
        ? `Último parecer: ${formatPublishedDate(opinionDate)}${days === null ? "" : ` · parada há ${days} dias`}`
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
      tone: ageReliable && days !== null && days > 30 ? "critical" : "ministry",
      icon: ageReliable && days !== null && days > 30 ? "⚠" : "",
      primary,
      owner: "Com o órgão responsável",
      timeline: opinionTimeline,
      emphasized: ageReliable && days !== null && days > 30,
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
  if (paid) {
    return {
      tone: "success",
      icon: "✓",
      primary,
      owner: "Pagamento registrado na fonte",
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
    timeline: record.date ? `Data publicada: ${formatPublishedDate(record.date)}` : "",
    emphasized: false,
  };
}

function operationKey(record: ReportObservation) {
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

function buildBeneficiarySections(table: AmendmentTableEntry[]): AmendmentBeneficiarySection[] {
  const documentsByOperation = new Map<string, Set<string>>();
  for (const entry of table) {
    if (!entry.party.document) continue;
    const key = operationKey(entry.record);
    const documents = documentsByOperation.get(key) || new Set<string>();
    documents.add(entry.party.document);
    documentsByOperation.set(key, documents);
  }
  const sections = new Map<string, AmendmentBeneficiarySection>();
  for (const entry of table) {
    const operation = operationKey(entry.record);
    const relatedDocuments = documentsByOperation.get(operation);
    const relatedDocument = relatedDocuments?.size === 1 ? [...relatedDocuments][0] : null;
    const document = entry.party.document || relatedDocument;
    const key = entry.conflict
      ? `conflict:${operation}`
      : document
        ? `cnpj:${document}`
        : `unresolved:${operation}`;
    const current = sections.get(key) || {
      key,
      name: entry.conflict ? "Identidade em conflito" : entry.party.name,
      document: entry.conflict ? null : document,
      roles: [],
      entries: [],
      proposalCount: 0,
      indicationAmount: null,
      summary: "",
      conflict: entry.conflict,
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
    section.indicationAmount = indicationValues.length === 1 ? indicationValues[0] : null;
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
    if (hasIndication && !section.proposalCount) parts.push("valor sem proposta associada");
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

function proposalSummary(records: readonly ReportObservation[], financial: Unified["financial"]) {
  const proposalRows = records.filter((record) => record.objectStage === "proposal");
  const proposalKeys = new Set(proposalRows.map(operationKey));
  const proposalIdentities = new Set(
    proposalRows.map(beneficiaryIdentity).filter((value): value is string => Boolean(value)),
  );
  const indicationIdentities = new Set(
    records
      .filter(
        (record) => record.objectStage === "indication" || record.beneficiaryRole === "indication",
      )
      .map(beneficiaryIdentity)
      .filter((value): value is string => Boolean(value)),
  );
  let withoutProposalCount = [...indicationIdentities].filter(
    (identity) => !proposalIdentities.has(identity),
  ).length;
  const indications = financial?.metrics.indications;
  const proposals = financial?.metrics.proposals;
  const confirmedGap =
    indications?.coverage === "confirmed" &&
    proposals?.coverage === "confirmed" &&
    indications.amount !== null &&
    proposals.amount !== null &&
    indications.amount > proposals.amount;
  if (confirmedGap && withoutProposalCount === 0) withoutProposalCount = 1;

  const parts: string[] = [];
  if (proposalKeys.size) {
    parts.push(`${proposalKeys.size} ${proposalKeys.size === 1 ? "proposta" : "propostas"}`);
  }
  if (withoutProposalCount) {
    parts.push(
      `${withoutProposalCount} ${withoutProposalCount === 1 ? "valor sem proposta" : "valores sem proposta"}`,
    );
  }
  return {
    proposalCount: proposalKeys.size,
    withoutProposalCount,
    label: `${parts.length ? parts.join(" e ") : "Registros publicados"} · ver detalhes`,
  };
}

function statusBadges(records: readonly ReportObservation[], now: Date) {
  const byOperation = new Map<string, AmendmentStatusPresentation>();
  for (const record of records.filter((item) => item.objectStage === "proposal")) {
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
  const financial = count("financial");
  const ministry = count("ministry");
  const complementation = statuses.filter(
    (item) => item.owner === "Aguardando resposta do proponente",
  ).length;
  return {
    statuses,
    badges: [
      ...(complementation
        ? [
            {
              tone: "attention" as const,
              label: `${complementation} em complementação`,
            },
          ]
        : []),
      ...(critical
        ? [
            {
              tone: "critical" as const,
              label: `⚠ ${critical} ${critical === 1 ? "situação crítica" : "situações críticas"}`,
            },
          ]
        : []),
      ...(financial
        ? [{ tone: "financial" as const, label: `⏳ ${financial} aguardando pagamento` }]
        : []),
      ...(ministry
        ? [
            {
              tone: "ministry" as const,
              label: `${ministry} ${ministry === 1 ? "com o ministério" : "com os ministérios"}`,
            },
          ]
        : []),
    ],
  };
}

/** Data adapter only; presentation follows the supplied amendment report. */
export function prototypeAmendment(
  row: Unified,
  programs: readonly TransferProgram[] = [],
  now = new Date(),
) {
  const year = row.essential?.year ?? Number(row.amendment.slice(0, 4));
  const records = (row.rows || []).filter(
    (record) =>
      record.amendment === row.amendment && (record.year === undefined || record.year === year),
  );
  const live = identifyAmendmentPrograms({ ...row, rows: records }, programs);
  const saved = row.programIdentities;
  const identities = saved?.some((program) => program.source === "transferegov")
    ? saved
    : live.some((program) => program.source === "transferegov")
      ? live
      : (saved ?? live);
  const linked =
    identities.length === 1 && identities[0].source === "transferegov" ? identities[0] : null;
  const classification = records.filter(
    (record) => record.source === "siop" || record.officialClassification,
  );
  const actions = linked
    ? linked.actionCode
      ? [linked.actionCode]
      : []
    : [...new Set(classification.map((record) => record.actionCode).filter(Boolean))];
  const actionNames = linked
    ? linked.actionName
      ? [linked.actionName]
      : []
    : [...new Set(classification.map((record) => record.actionName).filter(Boolean))];
  const units = linked
    ? linked.budgetUnitLabels || []
    : [
        ...new Set(
          classification
            .map((record) => [record.budgetUnit, record.budgetUnitName].filter(Boolean).join(" · "))
            .filter(Boolean),
        ),
      ];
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
      formula: metric?.formula || "Valor legado publicado no retrato; cobertura não informada.",
    };
  });
  const model = projectReportHierarchy(row.amendment, year, records);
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
        party: amendmentPartyPresentation(record),
      })),
    ),
  );
  const sentences: string[] = [];
  const remaining = financial?.metrics.withoutCommitment;
  const paid = financial?.metrics.paid;
  if (remaining?.coverage === "confirmed" && remaining.amount !== null) {
    sentences.push(
      remaining.amount > 0
        ? `${reportMoney(remaining.amount)} da dotação permanecem sem empenho.`
        : "A dotação confirmada não apresenta saldo sem empenho.",
    );
  }
  if (paid?.coverage === "confirmed" && paid.amount !== null) {
    sentences.push(
      paid.amount > 0
        ? `Há ${reportMoney(paid.amount)} em pagamentos registrados${financial?.paidIncludesRemains ? ", incluindo restos a pagar pagos" : ""}.`
        : "O total pago publicado neste retrato é zero.",
    );
  }
  if (!sentences.length) {
    sentences.push("Confira as destinações e operações publicadas nas fontes desta consulta.");
  }
  if (metrics.some((metric) => metric.coverage !== "confirmed")) {
    sentences.push(
      "Há indicadores sem cobertura completa; valores ausentes permanecem não informados.",
    );
  }

  const proposal = proposalSummary(records, financial);
  const beneficiarySections = buildBeneficiarySections(table);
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
    hasConflict || warningSummary.statuses.some((status) => status.tone === "critical")
      ? "critical"
      : hasExcess || hasRemaining || hasOperationalAttention
        ? "action"
        : fullyConfirmed
          ? "ok"
          : "neutral";

  return {
    year,
    linked,
    identities,
    actions,
    actionNames,
    units,
    metrics,
    model,
    table,
    beneficiarySections,
    proposal,
    warningBadges: warningSummary.badges,
    cardTone,
    summary: sentences.join(" "),
    kicker: linked?.ministry || units[0] || `Emendas ${row.essential?.rp || "· RP não informado"}`,
    title:
      linked?.actionName ||
      identities
        .map((program) => program.name || program.code)
        .filter(Boolean)
        .join(" / ") ||
      "Programa não informado nesta consulta",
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
  const financial = details.financial
    ? row.financial
      ? {
          ...row.financial,
          metrics: {
            ...row.financial.metrics,
            proposals: details.financial.metrics.proposals,
          },
        }
      : details.financial
    : row.financial;
  return { ...row, rows, financial };
}
