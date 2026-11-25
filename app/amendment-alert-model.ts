type AlertRow = {
  amendment?: string; source?: string; status?: string; date?: string; detail?: string;
  proposalNumber?: string; operationKind?: string; objectStage?: string;
  instrumentId?: string; documentCode?: string; payment?: boolean; rp?: string;
};

/** Label the published operation without promoting an internal ID to an official number. */
export function amendmentAlertPresentation(row?: AlertRow) {
  if (!row) return { subject: "Emenda", change: "Atualização publicada", href: "/emendas" };
  const subject = row.operationKind === "fund_transfer"
    ? row.proposalNumber ? `Repasse da programação ${row.proposalNumber}` : "Repasse fundo a fundo"
    : row.operationKind === "fund_programming"
      ? row.proposalNumber ? `Programação ${row.proposalNumber}` : "Programação fundo a fundo"
      : row.proposalNumber && row.operationKind === "action_plan" ? `Plano ${row.proposalNumber}`
      : row.proposalNumber && row.objectStage === "proposal" ? `Proposta ${row.proposalNumber}`
      : row.documentCode ? `Documento ${row.documentCode}`
      : row.objectStage === "indication" ? "Indicação" : "Emenda";
  const change = row.payment ? "Pagamento registrado na fonte" : row.status?.trim() || "Registro atualizado na fonte";
  const code = /^\d{12}$/.test(row.amendment || "") ? row.amendment! : "";
  const type = /^(RP7|RP8|RP9)$/.test(row.rp || "") ? row.rp : "";
  const href = code ? `/emendas?exercicio=${code.slice(0,4)}${type ? `&tipo=${type}` : ""}&emenda=${code}` : "/emendas";
  return { subject, change, href };
}
