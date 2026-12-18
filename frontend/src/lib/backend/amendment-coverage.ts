import { amendmentsCall } from "./amendments";
import type {
  CoverageItem,
  CoverageNotice,
  CoverageFilter,
} from "../../../../functions/src/amendment-card/coverage-types";
export type { CoverageItem, CoverageNotice, CoverageFilter };
export const coverageLabels = {
  deferred: "Coleta adiada",
  query_failed: "Falha de consulta",
  unconfirmed_link: "Vínculo não confirmado",
  document_missing: "Documento não publicado",
  coverage_limit: "Limitação de abrangência",
};
export type CoveragePage = {
  version: 1;
  year: number;
  revision: string;
  generatedAt: string;
  readMode: string;
  compatibility: boolean;
  page: number;
  pageSize: number;
  total: number;
  issueCount: number;
  totalAmendments: number;
  items: CoverageItem[];
  general: CoverageNotice[];
  options: { sources: string[] };
  hasMore: boolean;
};
export async function readCoveragePage(
  tenant: string,
  year: number,
  filter: CoverageFilter,
  page: number,
  revision?: string,
) {
  const result = await amendmentsCall<CoveragePage>(tenant, "coveragePage", {
    year,
    filter,
    page,
    ...(revision ? { revision } : {}),
  });
  if (
    result?.version !== 1 ||
    result.year !== year ||
    !Number.isSafeInteger(result.total) ||
    !Array.isArray(result.items) ||
    !Array.isArray(result.general) ||
    !Array.isArray(result.options?.sources) ||
    typeof result.revision !== "string"
  )
    throw Error("Diagnóstico de cobertura incompatível.");
  return result;
}
export async function exportCoveragePdf(
  tenant: string,
  year: number,
  filter: CoverageFilter,
  revision: string,
) {
  const result = await amendmentsCall<{
    version: 1;
    year: number;
    revision: string;
    mime: string;
    filename: string;
    base64: string;
    pages: number;
  }>(tenant, "coveragePdf", { year, filter, revision });
  if (
    result?.version !== 1 ||
    result.year !== year ||
    result.revision !== revision ||
    result.mime !== "application/pdf" ||
    typeof result.base64 !== "string" ||
    result.base64.length > 28_000_000
  )
    throw Error("PDF de cobertura incompatível.");
  return result;
}

export const coverageSourceLabel = (source: string) =>
  ({
    snapshot: "Retrato anterior",
    coletivas: "Emendas coletivas",
    propostas: "Propostas",
    "impedimentos-publicos": "Impedimentos históricos",
  })[source];
