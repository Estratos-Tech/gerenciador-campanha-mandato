"use client";
import { SpatialButton } from "@/design-system";

import { LoadingIndicator } from "@/components/ui/LoadingIndicator";
import { useQuery } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import type {CardSummary} from "../../../../functions/src/amendment-card/summary";
import {savedDetailQuery, type AmendmentRow} from "@/lib/backend/amendments";
import type { Observation } from "@/lib/amendment-consultation";
import { prototypeAmendment } from "@/lib/legacy-amendments/amendment-prototype-model";
import { legacyAmendment } from "@/lib/legacy-amendments/adapter";
import { LegacyAmendmentTable } from "./LegacyAmendmentTable";
import "./AmendmentLegacyCard.css";

export type ListedAmendment = {
  code: string;
  year: number;
  rp: string;
  status: string;
  beneficiary: string;
  municipality: string;
  uf: string;
  budget: number | null;
  indicated: number | null;
  committed: number | null;
  paid: number | null;
  program: string;
  conflict: boolean;
  collective: boolean;
  source: string;
  revision?: number | string;
  partial?: boolean;
  coverageIssueCount?: number | null;
  collectiveRecords?: Observation[];
  raw?: AmendmentRow;
  card?: CardSummary;
};
export { LegacyAmendmentCard as AmendmentConsultationCard } from "./LegacyAmendmentCard";

export function AmendmentConsultationTable({ rows }: { rows: ListedAmendment[] }) {
  return (
    <div className="legacy-emendaments">
      {rows.map(row=><TableSection key={row.code} row={row}/>)}
    </div>
  );
}
function TableSection({row}:{row:ListedAmendment}){
  const {accessContext,hasPermission,sessionRevoked}=useMandato();
  const tenant=accessContext?.workspace?.tenantId || "";
  const detail=useQuery({...savedDetailQuery(tenant,row.year,row.code,row.revision),enabled:!!tenant&&!sessionRevoked&&!row.collective&&hasPermission("orcamento.emendas.read")});
  if(!row.collective && detail.isPending)return <LoadingIndicator>Carregando propostas da emenda {row.code}…</LoadingIndicator>;
  if(detail.isError)return <p role="alert">{detail.error.message} <SpatialButton variant="outline" onClick={()=>void detail.refetch()}>Tentar novamente</SpatialButton></p>;
        const raw = detail.data?.row || row.raw || {
          amendment: row.code,
          rows: row.collectiveRecords || [],
          essential: { year: row.year, rp: row.rp, beneficiaries: [], totalPaid: null },
          paid: null,
          committed: null,
          paymentStatus: row.status,
          conflicts: [],
        };
        const view = prototypeAmendment(legacyAmendment(raw));
        return (
          <section className="amendment-card report-fidelity" key={row.code}>
            <h3 className="reference-note">
              Emenda {row.code} · {row.rp}
            </h3>
            <LegacyAmendmentTable view={view} amendment={row.code} />
            {!view.table.length && <p className="reference-note">Registros não individualizados neste retrato.</p>}
          </section>
        );
}
