import type { AmendmentRow } from "./amendments-core";

const fields = {
  committed: "Valor empenhado",
  settled: "Valor liquidado",
  paid: "Valor pago",
  remainsPaid: "Restos a pagar pagos",
  budgetAmount: "Dotação",
  beneficiaryAmount: "Valor indicado",
  documentCommitted: "Valor empenhado do documento",
  documentPaid: "Valor pago do documento",
  amount: "Valor do registro",
  status: "Situação",
  date: "Data do fato",
  beneficiary: "Beneficiário",
  beneficiaryDocument: "Documento do beneficiário",
  municipality: "Município",
  uf: "UF",
  workPlanStatus: "Situação do plano de trabalho",
  proposalPublishedCommitted: "Valor empenhado da proposta",
  proposalPublishedPaid: "Valor pago da proposta",
  amendmentAttributedAmount: "Parcela da emenda",
  proposalNumber: "Proposta",
  instrumentId: "Instrumento",
  documentCode: "Documento",
} as const;
export type AmendmentAlertField = keyof typeof fields;
export type AmendmentAlertChange = {
  field: AmendmentAlertField;
  label: string;
  previous: string | null;
  current: string | null;
};
export type AmendmentAlertReason = {
  type: string;
  title: string;
  changes: AmendmentAlertChange[];
};

function value(field: AmendmentAlertField, raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "number")
    return Number.isFinite(raw)
      ? raw.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
      : null;
  return typeof raw === "string" ? raw.slice(0, 160) : null;
}

export function amendmentAlertReason(
  previous: AmendmentRow | undefined,
  row: AmendmentRow,
): AmendmentAlertReason {
  if (!previous)
    return {
      type:
        row.payment &&
        row.source === "transparencia" &&
        row.id.startsWith("doc-")
          ? "payment_document"
          : "new_record",
      title:
        row.payment &&
        row.source === "transparencia" &&
        row.id.startsWith("doc-")
          ? "Documento de pagamento publicado"
          : "Novo registro da emenda",
      changes: [],
    };
  const changes = (Object.keys(fields) as AmendmentAlertField[])
    .filter((field) => previous[field] !== row[field])
    .map((field) => ({
      field,
      label: fields[field],
      previous: value(field, previous[field]),
      current: value(field, row[field]),
    }));
  const relevant = eligibleAmendmentChanges({ changes }, row);
  const primary = relevant[0];
  const payment = changes.some(
    (change) =>
      change.field === "status" &&
      row.payment &&
      row.source === "transparencia" &&
      row.id.startsWith("doc-"),
  );
  if (payment)
    return {
      type: "payment_document",
      title: "Documento em fase de pagamento",
      changes: relevant,
    };
  if (primary)
    return {
      type: `${primary.field}_changed`,
      title: `${primary.label} ${primary.previous === null ? "informad" : "alterad"}${/^(Situação|Dotação)/.test(primary.label) ? "a" : "o"}`,
      changes: relevant,
    };
  return {
    type: "other_update",
    title: "Outra atualização da fonte",
    changes: [],
  };
}

const financialFields = new Set([
  "status",
  "committed",
  "settled",
  "paid",
  "remainsPaid",
  "budgetAmount",
  "beneficiaryAmount",
  "documentCommitted",
  "documentPaid",
  "workPlanStatus",
  "proposalPublishedCommitted",
  "proposalPublishedPaid",
  "amendmentAttributedAmount",
]);
function amountHasFinancialMeaning(row: Partial<AmendmentRow>) {
  return (
    row.payment === true ||
    (row.documentGrain === "document" &&
      /empenh|liquida|pagamento/i.test(String(row.status || "")))
  );
}
export function eligibleAmendmentChanges(
  reason: Partial<AmendmentAlertReason> | undefined,
  row: Partial<AmendmentRow> = {},
) {
  return (Array.isArray(reason?.changes) ? reason.changes : []).filter(
    (change) =>
      (financialFields.has(change.field) ||
        (change.field === "amount" && amountHasFinancialMeaning(row))) &&
      change.current !== null &&
      change.current !== undefined &&
      change.previous !== change.current,
  );
}
/** One eligibility rule for generation, saved alerts, counts and delivery workers. */
export function isAmendmentChangeAlert(event: {
  reason?: Partial<AmendmentAlertReason>;
  row?: Partial<AmendmentRow>;
}): boolean {
  const { reason, row } = event;
  if (!reason || reason.type === "new_record") return false;
  if (
    reason.type === "payment_document" &&
    row?.source === "transparencia" &&
    row.id?.startsWith("doc-") &&
    row.payment === true
  )
    return true;
  return eligibleAmendmentChanges(reason, row).length > 0;
}
