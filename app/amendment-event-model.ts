import type { Unified, Row } from "./amendments-types";

export type AmendmentEvent = {
  id: string;
  date: string;
  title: string;
  detail: string;
  source: string;
  sourceId: string;
  track: string;
  kind: "indication" | "proposal" | "commitment" | "payment" | "status";
  current: boolean;
};

function eventDate(value: string) {
  const iso = /^\d{2}\/\d{2}\/\d{4}$/.test(value)
    ? `${value.slice(6)}-${value.slice(3, 5)}-${value.slice(0, 2)}`
    : value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !value.startsWith(iso) && !/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return null;
  const parsed = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== iso ? null : iso;
}

function trackFor(row: Row) {
  if (row.operationKind === "fund_transfer" || row.operationKind === "fund_programming")
    return row.proposalNumber ? `Programação ${row.proposalNumber}` : "Repasses sem programação publicada";
  if (row.proposalNumber && row.operationKind === "action_plan")
    return `Plano ${row.proposalNumber}`;
  if (row.proposalNumber && row.objectStage === "proposal")
    return `Proposta ${row.proposalNumber}`;
  return "Emenda · sem atribuição individual";
}

function kindFor(row: Row): AmendmentEvent["kind"] {
  if (row.documentCode?.includes("OB") || row.payment && row.dateKind === "bank_order") return "payment";
  if (row.documentCode?.includes("NE")) return "commitment";
  if (row.objectStage === "proposal" || row.operationKind === "action_plan") return "proposal";
  if (row.objectStage === "indication") return "indication";
  return "status";
}

function titleFor(row: Row) {
  if (row.dateKind === "submission") return row.operationKind === "action_plan" ? "Plano apresentado" : "Proposta cadastrada";
  if (row.dateKind === "signature") return "Instrumento assinado";
  if (row.dateKind === "bank_order") return "Ordem bancária publicada";
  if (row.dateKind === "opinion") return `Parecer: ${row.status || "situação não publicada"}`;
  if (row.dateKind === "status_transition") return row.status || "Mudança de situação publicada";
  if (row.documentCode?.includes("NE")) return "Empenho publicado";
  return row.dateKind === "published_update" ? "Atualização publicada" : "Registro datado publicado";
}

/** Only dated observations enter the timeline; source IDs retain the evidence. */
export function amendmentEvents(amendment: Unified): AmendmentEvent[] {
  const events: AmendmentEvent[] = [];
  const seen = new Set<string>();
  for (const row of amendment.rows) {
    if (row.amendment !== amendment.amendment || row.year != null && row.year !== amendment.essential.year) continue;
    // A historical position is not an event occurring on its snapshot date.
    if (row.source === "impedimentos-publicos") continue;
    const date = eventDate(row.date || "");
    if (!date) continue;
    const track = trackFor(row), kind = kindFor(row);
    const identity = row.documentCode
      ? `${row.documentCode}:${date}:${row.status}`
      : `${row.source}:${row.id}:${date}`;
    if (seen.has(identity)) continue;
    seen.add(identity);
    events.push({ id: identity, date, title: titleFor(row), detail: row.detail || "", source: row.source,
      sourceId: row.id, track, kind, current: row.dateKind === "status_transition" });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
