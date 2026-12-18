export type ReportObservation = {
  id: string;
  source: string;
  amendment: string;
  year?: number;
  beneficiary: string;
  beneficiaryDocument?: string;
  beneficiaryRole?: string;
  municipality?: string;
  municipalityIbge?: string;
  uf?: string;
  status: string;
  date: string;
  amount: number | null;
  detail: string;
  documentCode?: string;
  bankOrderNumber?: string;
  bankOrderDate?: string;
  proposalBankOrders?: {number:string;date:string;amount:number|null}[];
  publishedCommitmentNumber?: string;
  officialClassification?: boolean;
  objectStage?: string;
  proposalId?: string;
  proposalNumber?: string;
  instrumentId?: string;
  paymentPublishedMonth?: string;
  object?: string;
  transferProgramId?: string;
  dateKind?: string;
  ordinanceNumber?: string;
  workPlanStatus?: string;
  workPlanStatusDate?: string;
  operationKind?: string;
  proposalPublishedPaid?: number | null;
  proposalPublishedCommitted?: number | null;
  applicationMode?: string;
  expenseGroup?: string;
  budgetProgrammingCode?: string;
  budgetClassificationCode?: string;
  amendmentAttributedAmount?: number | null;
  beneficiaryAmount?: number | null;
  budgetAmount?: number | null;
  committed?: number | null;
  paid?: number | null;
  coverageMessage?: string;
  budgetUnit?: string;
  budgetUnitName?: string;
  actionCode?: string;
  actionName?: string;
};
export const reportCnpj = (value: string) =>
  /^(?:\d{14}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/.test(value.trim())
    ? value.replace(/\D/g, "")
    : null;
export const reportMoney = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value)
    ? "Não informado"
    : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const reportSources: Record<string, string> = {
  siop: "SIOP",
  transparencia: "Portal da Transparência",
  discricionarias: "Transferegov — Discricionárias e Legais",
  parcerias: "Transferegov — Parcerias",
  transferegov: "Transferegov — Especiais",
  "investsus-fns": "FNS público",
  fnas: "FNAS — fundo a fundo",
  fnde: "FNDE",
  "impedimentos-publicos": "Planejamento — retrato histórico",
  obrasgov: "Obrasgov",
};
export function reportOperationLabel(record: ReportObservation) {
  if (record.source === "fnas" && record.operationKind === "fund_transfer") return "Repasse fundo a fundo FNAS";
  if (record.source === "fnas" && record.operationKind === "fund_programming") return "Programação FNAS sem OB";
  if (record.operationKind === "direct_application" || (record.source === "siop" && record.applicationMode === "90")) return "Aplicação direta";
  if (record.operationKind === "action_plan" || (record.source === "transferegov" && record.id.startsWith("pa-"))) return "Plano de ação";
  if (record.id.startsWith("distribuicao-")) return "Distribuição de recurso";
  if (record.source === "siop") return "Item orçamentário / indicação";
  if (record.objectStage === "indication" || record.beneficiaryRole === "indication")
    return "Indicação publicada";
  if (record.objectStage === "proposal" || record.id.startsWith("proposta-")) return "Proposta";
  if (record.objectStage === "instrument" || record.id.startsWith("parceria-"))
    return "Instrumento";
  return "Registro publicado";
}
export type ReportOperation = {
  key: string;
  label: string;
  observations: ReportObservation[];
  conflict: boolean;
};
export type ReportBeneficiary = {
  key: string;
  cnpj: string | null;
  label: string;
  conflict: boolean;
  indications: ReportOperation[];
  operations: ReportOperation[];
};
export function projectReportHierarchy(
  amendment: string,
  year: number,
  rows: readonly ReportObservation[],
) {
  const unique = [
    ...new Map(
      rows
        .filter(
          (record) =>
            record.amendment === amendment && (record.year === undefined || record.year === year),
        )
        .map((record) => [JSON.stringify(record), record]),
    ).values(),
  ];
  const groups = new Map<string, ReportBeneficiary>(),
    operations = new Map<string, ReportOperation>();
  const documents: ReportObservation[] = [],
    other: ReportObservation[] = [];
  for (const record of unique) {
    if (record.documentCode) {
      documents.push(record);
      continue;
    }
    if (record.source === "transparencia" || record.source === "impedimentos-publicos") {
      other.push(record);
      continue;
    }
    const key = JSON.stringify([record.source, record.id]),
      existing = operations.get(key);
    if (existing) existing.observations.push(record);
    else
      operations.set(key, {
        key,
        label: reportOperationLabel(record),
        observations: [record],
        conflict: false,
      });
  }
  for (const operation of operations.values()) {
    const identities = operation.observations.map(
      (record) =>
        reportCnpj(record.beneficiaryDocument || "") ||
        reportCnpj(record.beneficiary) ||
        record.beneficiary.trim(),
    );
    operation.conflict = new Set(identities.filter(Boolean)).size > 1;
    const documents = operation.observations.map(
      (record) => reportCnpj(record.beneficiaryDocument || "") || reportCnpj(record.beneficiary),
    );
    const cnpj = documents.every(Boolean) && new Set(documents).size === 1 ? documents[0] : null;
    const key = operation.conflict
      ? `conflict:${operation.key}`
      : cnpj
        ? `cnpj:${cnpj}`
        : `unresolved:${operation.key}`;
    const group = groups.get(key) || {
      key,
      cnpj: operation.conflict ? null : cnpj,
      label: operation.conflict
        ? "Beneficiário em conflito"
        : cnpj || operation.observations[0].beneficiary || "Destinação não identificada",
      conflict: operation.conflict,
      indications: [],
      operations: [],
    };
    if (group.cnpj) {
      const names = operation.observations
        .map((record) => record.beneficiary.trim())
        .filter((name) => name && !reportCnpj(name));
      for (const name of new Set(names))
        if (!group.label.includes(name)) group.label += ` · ${name}`;
    }
    const indication = operation.observations.every(
      (record) =>
        record.source === "siop" ||
        record.objectStage === "indication" ||
        record.beneficiaryRole === "indication",
    );
    (indication ? group.indications : group.operations).push(operation);
    groups.set(key, group);
  }
  return {
    groups: [...groups.values()],
    documents,
    other,
    operationCount: [...groups.values()].reduce(
      (count, group) => count + group.operations.length,
      0,
    ),
    limits: [
      ...new Set(
        unique
          .map((record) => record.coverageMessage)
          .filter((message): message is string => !!message),
      ),
    ],
  };
}
