import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { projectMandatoBudgetSummary } from "./mandato-budget-summary";
import type { Unified } from "./amendments-unified";
import type { FinancialSourceCoverage } from "./amendment-financial-projection";
import { projectAmendmentFinancials } from "./amendment-financial-projection";
import { coverageForAmendment } from "./amendment-source-coverage";
import { withReconstructedDocuments } from "./amendment-document-reconstruction";
import {
  projectStateFinancials,
  stateFinancialSummaries,
} from "./amendment-state-financials";
import {
  projectMunicipalityFinancials,
  municipalFinancialSummaries,
} from "./amendment-municipality-financials";
import {
  projectMunicipalityIndications,
  municipalIndicationSummaries,
} from "./amendment-municipality-indications";
import { municipalBudgetParcels } from "./mandato-budget-municipalities";
import type { AmendmentRow } from "./amendments-core";

/** Shared with the compatibility reader: never introduce a second financial calculation. */
export function dashboardProjection(
  rows: readonly Unified[],
  sources: FinancialSourceCoverage[],
  reconstructed: AmendmentRow[],
  fns?: {
    failedTargets?: { code?: string; message?: string }[];
    deferredTargets?: { code?: string; message?: string }[];
  },
) {
  const fnas = rows.flatMap((row) =>
    row.rows.filter((record) => record.source === "fnas"),
  );
  return rows.map((row) => {
    const coverage = coverageForAmendment(sources, row.amendment, fns);
    const records = withReconstructedDocuments(
      [
        ...row.rows,
        ...fnas.filter((record) => record.amendment !== row.amendment),
      ],
      reconstructed,
    );
    const states = projectStateFinancials(row.amendment, records, coverage);
    return {
      ...row,
      financial: projectAmendmentFinancials(row.amendment, row.rows, coverage),
      stateFinancials: stateFinancialSummaries(states),
      municipalBudgetParcels: municipalBudgetParcels(states),
      municipalFinancials: municipalFinancialSummaries(
        projectMunicipalityFinancials(row.amendment, records, coverage),
      ),
      municipalIndications: municipalIndicationSummaries(
        projectMunicipalityIndications(row.amendment, row.rows, coverage),
      ),
    };
  });
}

export function compactDashboard(
  summary: ReturnType<typeof projectMandatoBudgetSummary>,
) {
  const {
    version,
    year,
    amendments,
    scopeComplete,
    bands,
    ministries,
    municipalTerritory,
    extensions,
  } = summary;
  return {
    version,
    year,
    amendments,
    scopeComplete,
    bands,
    ministries,
    municipalTerritory,
    extensions,
    metrics: summary.metrics.filter((metric) =>
      ["budget", "indications", "committed", "paid"].includes(metric.key),
    ),
  };
}
export type SavedDashboardSummary = ReturnType<typeof compactDashboard>;

/** Bounded parts avoid Firestore's document size limit for larger authorized portfolios. */
export function encodeDashboard(summary: SavedDashboardSummary) {
  const raw = Buffer.from(JSON.stringify(summary));
  if (raw.length > 32_000_000)
    throw Error("Resumo executivo acima do limite de armazenamento.");
  const payload = gzipSync(raw).toString("base64");
  const parts = payload.match(/.{1,350000}/g) ?? [];
  if (parts.length > 40)
    throw Error("Resumo executivo acima do limite de armazenamento.");
  return { parts, hash: createHash("sha256").update(payload).digest("hex") };
}
export function decodeDashboard(
  parts: string[],
  hash: string,
): SavedDashboardSummary {
  if (
    !parts.length ||
    parts.length > 40 ||
    parts.some((part) => typeof part !== "string" || part.length > 350000)
  )
    throw Error("Resumo executivo inconsistente.");
  const payload = parts.join("");
  if (createHash("sha256").update(payload).digest("hex") !== hash)
    throw Error("Resumo executivo inconsistente.");
  return JSON.parse(
    gunzipSync(Buffer.from(payload, "base64"), {
      maxOutputLength: 32_000_000,
    }).toString("utf8"),
  );
}
