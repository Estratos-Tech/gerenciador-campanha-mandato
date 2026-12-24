import { legacyAmendment } from "../../src/lib/legacy-amendments/adapter";
import { summarizeAmendment } from "../../../functions/src/amendment-card/summary";

export function summaryFixture(
  records: any[],
  request: any,
  revision = "test-revision",
) {
  const rows = records.map((row) => {
    const card = summarizeAmendment(
      legacyAmendment(row),
      new Date("2026-12-15"),
    );
    const { beneficiary = "", municipality = "", uf = "" } = row.rows[0] ?? {};
    return {
      code: row.amendment,
      year: row.essential.year,
      rp: row.essential.rp,
      status: row.paymentStatus,
      beneficiary,
      municipality,
      uf,
      card,
      paid: null,
      indicated: null,
      budget: row.financial?.metrics.budget?.amount ?? null,
      committed: null,
      program: card.identities.map((p) => p.name || p.code).join(" / "),
      revision,
      source: "Retrato individual",
      conflict: false,
      collective: false,
      partial: true,
    };
  });
  const f = request.filter || {},
    filtered = rows.filter(
      (r) =>
        (!f.ufs?.length || f.ufs.includes(r.uf)) &&
        (!f.query ||
          [r.code, r.beneficiary, r.program]
            .join(" ")
            .toLowerCase()
            .includes(f.query.toLowerCase())),
    );
  const page = request.page ?? 1;
  return {
    result: {
      rows: filtered.slice((page - 1) * 20, page * 20),
      page,
      total: rows.length,
      matched: filtered.length,
      budget: filtered.every((r) => r.budget != null)
        ? filtered.reduce((s, r) => s + r.budget!, 0)
        : null,
      organs: [],
      ufs: [...new Set(rows.map((r) => r.uf))],
      municipalities: [],
      snapshots: [
        {
          year: 2026,
          cacheStatus: "partial",
          partial: true,
          generatedAt: 1,
          sources: [],
        },
      ],
    },
  };
}

const year = 2026;
export const samplePortfolio = Array.from({ length: 25 }, (_, i) => {
  const amendment = "20264360" + String(i + 1).padStart(4, "0");
  return {
    amendment,
    essential: { year, rp: "RP6", beneficiaries: [] },
    paymentStatus: "Empenhada",
    conflicts: [],
    paid: null,
    committed: null,
    rows: Array.from({ length: 24 }, (_, j) => ({
      id: "proposal-" + j,
      source: "discricionarias",
      amendment,
      year,
      objectStage: "proposal",
      operationKind: "proposal",
      proposalNumber: j + 1 + "/2026",
      beneficiary: "Entidade " + i,
      municipality: "Município " + i,
      uf: "RO",
      detail: "Objeto publicado para a proposta " + j,
      date: "2026-12-01",
      status: "Aprovada",
      amount: null,
    })),
  };
});
