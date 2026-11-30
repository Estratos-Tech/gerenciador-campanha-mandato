import type { Unified, Row } from "./amendments-types";
export type CollectiveObservation = {
  normalizedRecord?:Row;
  id: string;
  amendment: string;
  type: string;
  author: string;
  beneficiary: string;
  beneficiaryDocument?: string;
  municipality: string;
  uf: string;
  reference: string;
  budgetUnit: string;
  relationship: string;
  indicated: number | null;
  committed: number | null;
  paid: number | null;
  source: string;
  date: string;
};
export type CollectiveSnapshot = {
  rows: CollectiveObservation[];
  snapshotVersion?:number;
  cacheStatus?:string;
  contentHash?:string|null;
  partial: boolean;
  checkedAt?: string;
  sources: { source: string; status: string; message: string }[];
};
/** Collective observations remain separate. No personal attribution or sum across sources. */
export function collectiveCards(data: CollectiveSnapshot, year: number): Unified[] {
  const groups = new Map<string, CollectiveObservation[]>();
  for (const row of data.rows) {
    if (!row.amendment.startsWith(String(year))) continue;
    const group = groups.get(row.amendment) || [];
    group.push(row);
    groups.set(row.amendment, group);
  }
  return [...groups].map(([amendment, links]) => ({
    id: amendment,
    amendment,
    paid: null,
    committed: null,
    settled: null,
    paymentStatus: "Não individualizado",
    conflicts: [],
    essential: {
      rp: links[0].type,
      year,
      amendment,
      budgetUnits: [],
      beneficiaries: [],
      commitments: [],
      liquidations: [],
      payments: [],
      totalPaid: null,
      clientAttributedPaid: null,
      clientAttributionStatus: "Vínculo coletivo; sem atribuição pessoal",
    },
    rows: links.map(
      (link): Row => link.normalizedRecord?({...link.normalizedRecord,amount:null,payment:false}):({
        id: link.id,
        amendment,
        year,
        source: link.source,
        beneficiary: link.beneficiary,
        beneficiaryDocument: link.beneficiaryDocument,
        municipality: link.municipality,
        uf: link.uf,
        status: link.relationship,
        date: link.date,
        amount: null,
        detail: link.author,
        payment: false,
        beneficiaryAmount: link.indicated,
        committed: link.committed,
        paid: link.relationship === "Indicação de beneficiário" ? null : link.paid,
        budgetUnit: link.budgetUnit,
      }),
    ),
  }));
}
