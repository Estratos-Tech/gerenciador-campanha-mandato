"use client";
import { SpatialButton } from "@/design-system";

import { Fragment, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import { amendmentsCall } from "@/lib/backend/amendments";
import { type BeneficiaryProfile, validBeneficiaryProfile, maskBeneficiaryCnpj } from "@/lib/beneficiaries";
import {
  buildAmendmentReportLines,
  amendmentReportHeadings,
  type ReportTableView,
} from "@/lib/legacy-amendments/amendment-report-table-model";
import { CompanyDialog, beneficiaryUrl } from "./AmendmentConsultationDialogs";
import { ConsultationDialog } from "../ui/ConsultationDialog";
import { SpatialPagination } from "../ui/SpatialPagination";

function PartyName({ name, document, year }: { name: string; document: string; year: number }) {
  const { accessContext, hasDestination, hasPermission, sessionRevoked } = useMandato();
  const tenant = accessContext?.workspace?.tenantId || "";
  const allowed =
    !sessionRevoked && hasPermission("orcamento.emendas.read") && hasDestination("budget.beneficiaries");
  const missing = /^Nome não publicado pela fonte$/i.test(name);
  const profile = useQuery({
    queryKey: ["beneficiaries", "quick", tenant, document, year],
    enabled: allowed && !!document && missing,
    staleTime: 300000,
    queryFn: async () => {
      const result = await amendmentsCall<BeneficiaryProfile>(tenant, "beneficiaryProfile", {
        cnpj: document,
        year,
      });
      if (!validBeneficiaryProfile(result, document, year)) throw Error("Perfil de outro escopo.");
      return result;
    },
  });
  const label = allowed && missing ? profile.data?.company?.legalName || name : name;
  return (
    <>
      {allowed && document ? (
        <Link className="underline" href={beneficiaryUrl(document, year)}>
          {label}
        </Link>
      ) : (
        label
      )}
      {missing && profile.data?.company && (
        <small>Nome segundo {profile.data.company.sourceName}, pelo mesmo CNPJ · cadastro empresarial.</small>
      )}
    </>
  );
}
export function LegacyAmendmentTable({ view, amendment }: { view: ReportTableView; amendment: string }) {
  const { accessContext, hasDestination, hasPermission, sessionRevoked } = useMandato();
  const tenant = accessContext?.workspace?.tenantId;
  const canOpen =
    !sessionRevoked && hasPermission("orcamento.emendas.read") && hasDestination("budget.beneficiaries");
  const [requested, setRequested] = useState(1),
    [cnpj, setCnpj] = useState(""),
    [proposalObject, setProposalObject] = useState<{ number: string; object: string } | null>(null);
  const content = buildAmendmentReportLines(view, amendment, tenant, {
    document: (document, year) =>
      canOpen ? (
        <SpatialButton variant="outline" className="prototype-record-link" onClick={() => setCnpj(document)}>
          {maskBeneficiaryCnpj(document)}
        </SpatialButton>
      ) : (
        maskBeneficiaryCnpj(document)
      ),
    proposal: (number, object) => (
      <SpatialButton variant="outline"
        type="button"
        className="prototype-details-button rt-proposal-object"
        onClick={() => setProposalObject({ number, object })}
      >
        Ver objeto
      </SpatialButton>
    ),
    party: (name, municipality, document, _, year) => (
      <>
        <PartyName name={name} document={document || ""} year={year} />
        {municipality && !name.toLocaleLowerCase("pt-BR").includes(municipality.toLocaleLowerCase("pt-BR"))
          ? " · " + municipality
          : ""}
      </>
    ),
  });
  const count = Math.max(1, Math.ceil(content.length / 12)),
    page = Math.min(count, requested),
    visible = content.slice((page - 1) * 12, page * 12);
  return (
    <div className="rt-listing">
      {content.length > 0 && (
        <div
          className="rt-scroll"
          role="region"
          aria-label={"Tabela de operações da emenda " + amendment}
          tabIndex={0}
        >
          <table className="rt-table">
            <thead>
              <tr>
                {amendmentReportHeadings.map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((entry, index) => (
                <Fragment key={page + ":" + index}>
                  {entry.groupCaption &&
                    (index === 0 || visible[index - 1].groupKey !== entry.groupKey) &&
                    entry.groupCaption}
                  {entry.node}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {count > 1 && <SpatialPagination
        label={"Paginação dos registros da emenda " + amendment}
        page={page}
        pages={count}
        onPageChange={setRequested}
        summary={`${(page - 1) * 12 + 1}–${Math.min(page * 12, content.length)} de ${content.length} registros · Página ${page} de ${count}`}
        className="rt-pagination"
      />}
      {cnpj && canOpen && (
        <CompanyDialog document={cnpj} year={Number(amendment.slice(0, 4))} close={() => setCnpj("")} />
      )}
      {proposalObject && (
        <ConsultationDialog
          title={`Objeto da proposta ${proposalObject.number}`}
          subtitle="Descrição publicada na proposta selecionada."
          close={() => setProposalObject(null)}
        >
          <p className="whitespace-pre-wrap break-words">{proposalObject.object}</p>
        </ConsultationDialog>
      )}
    </div>
  );
}
