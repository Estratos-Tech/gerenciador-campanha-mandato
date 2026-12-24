import type { AmendmentRow } from "./backend/amendments";
export { isDisplayedAmendmentSource } from "../../../functions/src/amendment-card/source-visibility";

export type Observation = AmendmentRow["rows"][number];
export type PublishedOrder = { number: string; date: string; source: string; amount: number | null };
export const sourceName = (source: string) =>
  ({
    transparencia: "Portal da Transparência",
    transferegov: "Transferegov",
    discricionarias: "Transferegov · Discricionárias",
    siop: "SIOP",
    "investsus-fns": "FNS",
    fnas: "FNAS",
    parcerias: "Transferegov · Parcerias",
    "camara-loa": "Câmara · LOA",
  })[source] || source;
export const evidenceId = (r: Observation) => r.source + ":" + r.id;
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/_/g, " ");
export function dateKey(value: string) {
  return value?.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1") || "";
}
export function displayDate(value: string) {
  return dateKey(value).replace(/^(\d{4})-(\d{2})-(\d{2}).*$/, "$3/$2/$1") || "Data não publicada";
}

function cnpj(value?: string) {
  const digits = value?.trim().replace(/[./-]/g, "");
  return digits && /^\d{14}$/.test(digits) ? digits : "";
}
function publishedNumber(r: Observation) {
  // Parcerias publica nu_externo do instrumento, não o número público da proposta.
  return r.source === "parcerias" && /^(proposta|parceria|distribuicao)-/.test(r.id)
    ? ""
    : r.proposalNumber?.trim() || "";
}
function numberKey(r: Observation) {
  const number = publishedNumber(r);
  if (!number) return "";
  // Programações FNAS e planos de ação têm numeração própria.
  const prefix = r.source === "fnas" || r.source === "transferegov" ? r.source : "proposta";
  return prefix + ":" + number;
}

const stages = {
  impediment: ["Com impedimento", "error"],
  complement: ["Em complementação", "tertiary"],
  overdue: ["Atrasada", "error"],
  merit: ["Mérito aprovado · aguarda análise técnico-econômica", "primary"],
  awaitingCommitment: ["Aguardando empenho", "tertiary"],
  formalization: ["Aguardando formalização", "primary"],
  analysis: ["Em análise", "primary"],
  partialPayment: ["Pagamento parcial publicado", "tertiary"],
  awaitingPayment: ["Aguardando pagamento", "tertiary"],
  committed: ["Empenho publicado", "primary"],
  execution: ["Instrumento em execução", "secondary"],
  transfer: ["OB publicada", "secondary"],
  paid: ["Pagamento publicado na proposta", "secondary"],
  approved: ["Aprovação publicada", "primary"],
} as const;
type Stage = keyof typeof stages;
const priority = Object.keys(stages) as Stage[];
export const stageLabel = (stage: Stage) => stages[stage][0];
export const stageTone = (stage: Stage) => stages[stage][1];

// Mesmas situações operacionais usadas no relatório legado; registros históricos
// e documentos financeiros da emenda não definem a situação de uma proposta.
function operationalStage(r: Observation): Stage | undefined {
  if (r.id.startsWith("public-plan-history-")) return;
  const status = fold(r.status || "");
  if (
    /\bimpedid[ao]|rejeitad|bloquead/.test(status) ||
    (status.includes("impedimento") && !/sem impedimento/.test(status)) ||
    fold(r.detail || "").includes("impedimento publicado:")
  )
    return "impediment";
  if (r.workPlanStatus && !/cancelad|anulad/.test(status))
    return operationalStage({ ...r, status: r.workPlanStatus, workPlanStatus: undefined });
  if (status.includes("complementacao") && !/complementado|enviado para analise/.test(status)) return "complement";
  if (/\batrasad[ao]/.test(status) && !/sem atraso|nao atrasad/.test(status)) return "overdue";
  if (/merito aprovado.*aguardando analise tecnico.?economica/.test(status)) return "merit";
  if (/aguardando empenho/.test(status)) return "awaitingCommitment";
  if (/aguardando formalizacao/.test(status)) return "formalization";
  if (
    !status.includes("aguardando envio") &&
    /(?:em |para |de )analise\b|analise tecnica|reanalise|analise de merito/.test(status)
  )
    return "analysis";
  if (r.operationKind === "fund_transfer" && r.instrumentId) return "transfer";
  const committed = r.proposalPublishedCommitted ?? r.committed;
  const paid = r.proposalPublishedPaid ?? r.paid;
  if (status.includes("pagamento parcial") || (paid > 0 && committed > paid)) return "partialPayment";
  if (status.includes("aguardando pagamento") || (committed > 0 && paid === 0)) return "awaitingPayment";
  if (
    (paid > 0 || /\b(paga|pago|quitada|quitado)\b/.test(status)) &&
    !/nao pag|nao quit|cancelad|estornad/.test(status)
  )
    return "paid";
  if (/empenhad/.test(status) || committed > 0) return "committed";
  if (/em execucao/.test(status)) return "execution";
  if (/aprovad|celebrad|assinad/.test(status) && !/nao aprovad/.test(status)) return "approved";
}

export function publishedOrders(r: Observation): PublishedOrder[] {
  const portalOB = r.source === "transparencia" && /^(?:\d{11})?\d{4}OB\d{6}$/i.test(r.documentCode || "") ? r.documentCode : "";
  const number =
    r.bankOrderNumber ||
    portalOB ||
    (r.source === "fnas" && r.operationKind === "fund_transfer" ? r.instrumentId : "");
  const embedded = (r.proposalBankOrders ?? []).map((order) => ({ ...order, source: r.source }));
  if (number)
    embedded.push({
      number,
      date: r.bankOrderDate ?? r.date,
      source: r.source,
      amount: r.source === "fnas" ? r.amount : null,
    });
  return embedded;
}

export type Operation = {
  key: string;
  number: string;
  kind: string;
  records: Observation[];
  orders: PublishedOrder[];
  stage?: Stage;
};
export type Party = {
  key: string;
  name: string;
  document: string;
  locality: string;
  operations: Operation[];
  records: Observation[];
  stages: Stage[];
};
export type Fact = { text: string; evidence: string[] };

function uniqueOrders(orders: PublishedOrder[]) {
  const unique = new Map<string, PublishedOrder>();
  for (const order of orders) {
    const key = order.source + ":" + order.number;
    const prior = unique.get(key);
    if (!prior) unique.set(key, { ...order });
    else {
      if (prior.amount !== order.amount) prior.amount = null;
      if (prior.date !== order.date) prior.date = "";
    }
  }
  return [...unique.values()];
}

export function consultAmendment(rows: Observation[], partial = false) {
  const documents: Observation[] = [];
  const operations = new Map<string, Observation[]>();
  const aliases = new Map<string, Set<string>>();
  // nu_externo in Parcerias identifies a sector proposal only after the
  // sector snapshot independently confirms the number AND the recipient.
  const fns = new Set(
    rows
      .filter((r) => r.source === "investsus-fns" && r.proposalNumber && cnpj(r.beneficiaryDocument))
      .map((r) => r.proposalNumber + ":" + cnpj(r.beneficiaryDocument)),
  );
  const linkedNumber = (r: Observation) => {
    if (r.source === "parcerias" && fns.has(r.proposalNumber + ":" + cnpj(r.beneficiaryDocument)))
      return "proposta:" + r.proposalNumber;
    return numberKey(r);
  };
  for (const r of rows) {
    if (!r.proposalId || !linkedNumber(r)) continue;
    const id = r.source + ":" + r.proposalId;
    if (!aliases.has(id)) aliases.set(id, new Set());
    aliases.get(id)!.add(linkedNumber(r));
  }
  for (const r of rows) {
    if (
      r.documentAttribution === "membership_only" ||
      ((r.documentCode || r.id.startsWith("ob-")) && !r.proposalId && !r.proposalNumber)
    ) {
      documents.push(r);
      continue;
    }
    const id = r.proposalId ? r.source + ":" + r.proposalId : "";
    const numbers = aliases.get(id);
    const key = linkedNumber(r) || (numbers?.size === 1 ? [...numbers][0] : id) || evidenceId(r);
    if (!operations.has(key)) operations.set(key, []);
    operations.get(key)!.push(r);
  }
  const parties = new Map<string, Party>();
  const general: Observation[] = [];
  const portions: { opKey: string; document: string; records: Observation[] }[] = [];
  for (const [opKey, records] of operations) {
    const byDocument = new Map<string, Observation[]>();
    for (const record of records) {
      const document = cnpj(record.beneficiaryDocument) || cnpj(record.beneficiary);
      if (!byDocument.has(document)) byDocument.set(document, []);
      byDocument.get(document)!.push(record);
    }
    const known = [...byDocument.keys()].filter(Boolean);
    if (known.length <= 1) portions.push({ opKey, document: known[0] || "", records });
    else for (const [document, portion] of byDocument) portions.push({ opKey, document, records: portion });
  }
  for (const { opKey, document, records } of portions) {
    const isOperation = records.some(
      (r) =>
        r.applicationMode === "90" ||
        r.proposalId ||
        r.proposalNumber ||
        r.operationKind ||
        r.objectStage === "proposal" ||
        r.objectStage === "instrument",
    );
    if (!document && !isOperation && records.every((r) => !r.beneficiary)) {
      general.push(...records);
      continue;
    }
    const key = document || opKey;
    let party = parties.get(key);
    if (!party) {
      party = { key, document, name: "", locality: "", stages: [], operations: [], records: [] };
      parties.set(key, party);
    }
    const named = records.find(
      (r) =>
        r.beneficiary && !cnpj(r.beneficiary) && !/^(nome nao publicado|nao informado)/.test(fold(r.beneficiary)),
    );
    if (!party.name && named) party.name = named.beneficiary;
    const place = records.find((r) => r.municipality);
    if (!party.locality && place) party.locality = [place.municipality, place.uf].filter(Boolean).join(" · ");
    if (!isOperation) {
      party.records.push(...records);
      continue;
    }
    const number = records.map(publishedNumber).find(Boolean) || "";
    const kind = records.some((r) => r.source === "fnas")
      ? "Programação"
      : records.some((r) => r.operationKind === "action_plan")
        ? "Plano"
        : records.some((r) => r.operationKind === "direct_application" || r.applicationMode === "90")
          ? "Aplicação direta"
          : "Proposta";
    // Prefer the most recent explicit status transition from each source.
    // Submission and signature dates do not date a later change of status.
    const latest = new Map<string, string>();
    for (const r of records) {
      if (r.dateKind !== "status_transition" || !r.date) continue;
      const date = dateKey(r.date);
      if (date > (latest.get(r.source) || "")) latest.set(r.source, date);
    }
    const current = records.filter(
      (r) => r.dateKind !== "status_transition" || !r.date || dateKey(r.date) === latest.get(r.source),
    );
    const statuses = current.map(operationalStage);
    const stage = priority.find((candidate) => statuses.includes(candidate));
    party.operations.push({
      key: opKey,
      number,
      kind,
      stage,
      records,
      orders: uniqueOrders(records.flatMap(publishedOrders)),
    });
  }
  const facts: (Fact & { rank: number })[] = [];
  const impediments = general.filter((r) => operationalStage(r) === "impediment");
  if (
    impediments.length &&
    ![...parties.values()].some((p) => p.operations.some((op) => op.stage === "impediment"))
  ) {
    facts.push({
      text: "A fonte publicou impedimento para esta emenda.",
      rank: 0,
      evidence: impediments.map(evidenceId),
    });
  }
  for (const party of parties.values()) {
    party.name ||= party.document ? "Nome não publicado" : "Beneficiário não identificado";
    party.stages = priority.filter((stage) => party.operations.some((op) => op.stage === stage));
    for (const stage of party.stages) {
      const matches = party.operations.filter((op) => op.stage === stage);
      const kind = matches.every((op) => op.kind === matches[0].kind)
        ? matches[0].kind.toLocaleLowerCase("pt-BR")
        : "operação";
      const plurals: Record<string, string> = {
        operação: "operações",
        programação: "programações",
        "aplicação direta": "aplicações diretas",
      };
      const subject = matches.length === 1 ? kind : plurals[kind] || kind + "s";
      facts.push({
        text: `${party.name} · ${matches.length} ${subject}. ${stageLabel(stage)}.`,
        evidence: matches.flatMap((op) => op.records.filter((r) => operationalStage(r) === stage).map(evidenceId)),
        rank: priority.indexOf(stage),
      });
    }
    if (
      partial &&
      !party.operations.length &&
      party.records.some((r) => r.source === "siop" || r.objectStage === "indication")
    ) {
      facts.push({
        text: `${party.name} · vínculo com proposta pendente de confirmação nas fontes consultadas.`,
        evidence: party.records.map(evidenceId),
        rank: priority.length,
      });
    }
  }
  const orders = uniqueOrders(documents.flatMap(publishedOrders));
  if (orders.length)
    facts.push({
      text: `${orders.length} ${orders.length === 1 ? "ordem bancária vinculada" : "ordens bancárias vinculadas"} à emenda, sem proposta individualizada.`,
      evidence: documents.filter((r) => publishedOrders(r).length).map(evidenceId),
      rank: priority.indexOf("transfer"),
    });
  const sorted = facts.sort((a, b) => a.rank - b.rank || a.text.localeCompare(b.text, "pt-BR"));
  const summary = sorted.slice(0, 6);
  const coverage = sorted.find((fact) => fact.rank === priority.length);
  if (coverage && !summary.includes(coverage)) summary[5] = coverage;
  return { parties: [...parties.values()], documents, general, orders, summary };
}
