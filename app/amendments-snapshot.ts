import type { SearchResult, Unified } from "./amendments-types";

/** Never publish a total assembled from different versions or incomplete pages. */
export async function readAmendmentsSnapshot(
  year: number,
  read: (page: number) => Promise<SearchResult>,
) {
  const rows: Unified[] = [],
    seen = new Set<string>();
  let first: SearchResult | null = null;
  for (let page = 1; page <= 10000; page++) {
    const data = await read(page);
    first ??= data;
    if (
      data.page !== page ||
      !Number.isInteger(data.total) ||
      data.total < 0 ||
      data.total !== first.total ||
      data.contentHash !== first.contentHash ||
      data.generatedAt !== first.generatedAt ||
      data.cacheStatus !== first.cacheStatus
    )
      throw new Error("O retrato mudou durante a leitura. Atualize o panorama.");
    for (const row of data.rows) {
      if (
        seen.has(row.amendment) ||
        row.essential?.year !== year ||
        !row.amendment.startsWith(String(year))
      )
        throw new Error("O retrato contém registros repetidos ou de outro exercício.");
      seen.add(row.amendment);
      rows.push(row);
    }
    if (!data.hasMore) {
      if (rows.length !== first.total) throw new Error("A leitura do exercício está incompleta.");
      return { rows, result: first };
    }
    if (!data.rows.length || rows.length >= first.total)
      throw new Error("A paginação do exercício está incompleta.");
  }
  throw new Error("O exercício excede o limite de leitura.");
}
export const overviewFields = [
  ["budget", "Dotação confirmada"],
  ["indications", "Indicações publicadas"],
  ["committed", "Valor empenhado"],
  ["paid", "Total pago"],
] as const;
export function summarizeAmendments(rows: readonly Unified[]) {
  const unique = [...new Map(rows.map((row) => [row.amendment, row])).values()];
  return [...overviewFields, ["proposals", "Propostas"], ["withoutCommitment", "Sem empenho"]].map(
    ([key, label]) => {
      const confirmed = unique
        .map(
          (row) =>
            row.financial?.metrics[key as keyof NonNullable<Unified["financial"]>["metrics"]],
        )
        .filter(
          (metric) =>
            metric?.coverage === "confirmed" &&
            metric.amount !== null &&
            Number.isFinite(metric.amount),
        );
      return {
        key,
        label,
        covered: confirmed.length,
        total: unique.length,
        amount: confirmed.length
          ? confirmed.reduce((sum, metric) => sum + metric!.amount!, 0)
          : null,
      };
    },
  );
}
