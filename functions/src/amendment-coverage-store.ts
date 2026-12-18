import type { Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Scope } from "./amendment-saved-read";
import type { AmendmentRow } from "./amendments-core";
import { projectAmendmentFinancials } from "./amendment-financial-projection";
import {
  decodeCoverage,
  projectAmendmentCoverage,
  type CoverageSource,
} from "./amendment-coverage";

/** Reads only the authorized published revision; compatibility never contacts providers or writes. */
export async function readSavedCoverage(tx: Transaction, scope: Scope) {
  const header = (await tx.get(scope.generation.collection("coverage").doc("summary"))).data();
  if (header) {
    if (
      header.version !== 1 ||
      header.year !== scope.year ||
      !Number.isInteger(header.parts) ||
      header.parts < 1 ||
      header.parts > 32
    )
      throw new HttpsError("failed-precondition", "Diagnóstico de cobertura incompatível.");
    const docs = await tx.getAll(
      ...Array.from({ length: header.parts }, (_, i) =>
        scope.generation.collection("coverageParts").doc(String(i)),
      ),
    );
    const report = decodeCoverage(
      docs.map((doc) => doc.get("payload")),
      header.hash,
    );
    if (report.year !== scope.year)
      throw new HttpsError("failed-precondition", "Diagnóstico fora do exercício autorizado.");
    return { report, readMode: "materialized" as const };
  }
  const documents = await tx.get(
    (scope.legacy
      ? scope.ref.collection("amendments")
      : scope.generation.collection("details")
    ).limit(501),
  );
  if (documents.size > 500)
    throw new HttpsError(
      "resource-exhausted",
      "Este retrato anterior exige atualização para materializar o diagnóstico de cobertura.",
    );
  const own = new RegExp(`^${scope.year}${scope.code}\\d{4}$`);
  const rows = documents.docs
    .filter((doc) => doc.get("active") !== false)
    .map((doc) => doc.get("row"))
    .filter((row) => row && own.test(row.amendment) && Array.isArray(row.rows));
  const sourceMap = new Map<string, CoverageSource>(
    (scope.meta.sources as CoverageSource[]).map((source) => [source.source, source]),
  );
  const records: AmendmentRow[] = rows.flatMap((row) => row.rows);
  if (scope.legacy) {
    const snapshots = await tx.get(scope.ref.collection("sources").limit(33));
    if (snapshots.size > 32)
      throw new HttpsError(
        "resource-exhausted",
        "Atualize o retrato para materializar o diagnóstico de cobertura.",
      );
    for (const doc of snapshots.docs) {
      const data = doc.data(),
        coverage = data.coverage ?? {};
      const date = (value: any) =>
        typeof value === "string" ? value : (value?.toDate?.().toISOString() ?? null);
      // A newer source attempt must not be mixed into an older published scope.
      if (data.checkedAt?.toMillis?.() > scope.meta.generatedAt!) continue;
      const previous = sourceMap.get(doc.id) ?? { source: doc.id, status: "unavailable" };
      sourceMap.set(doc.id, {
        ...previous,
        checkedAt: date(data.checkedAt),
        successAt: date(data.successAt),
        sourcePublishedAt: date(data.sourcePublishedAt),
        ...coverage,
      });
      if (Array.isArray(data.normalizedRows)) records.push(...data.normalizedRows);
    }
  }
  const sources = [...sourceMap.values()];
  return {
    report: projectAmendmentCoverage({
      year: scope.year,
      authorCode: scope.code,
      generatedAt: new Date(scope.meta.generatedAt!),
      sources,
      records,
      rows: rows.map((row) => ({
        amendment: row.amendment,
        financial: projectAmendmentFinancials(row.amendment, row.rows, sources),
      })),
      compatibility: true,
    }),
    readMode: "compatibility" as const,
  };
}
