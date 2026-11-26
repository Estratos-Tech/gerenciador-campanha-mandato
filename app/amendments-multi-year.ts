import type { Coverage, SearchResult, Unified } from './amendments-types';

export type YearSnapshot = { year: number; rows: Unified[]; result: SearchResult };
export type CombinedSnapshot = { rows: Unified[]; result: SearchResult; years: YearSnapshot[]; missingYears: number[] };

/** Every year is read and validated independently before joining the authorized scopes. */
export function combineAmendmentYears(selectedYears: readonly number[], snapshots: readonly YearSnapshot[]): CombinedSnapshot | null {
  const selected = [...new Set(selectedYears)].sort((a, b) => b - a);
  const byYear = new Map(snapshots.filter(item => selected.includes(item.year) && item.result.cacheStatus !== 'miss').map(item => [item.year, item]));
  const years = selected.flatMap(year => byYear.has(year) ? [byYear.get(year)!] : []);
  if (!years.length) return null;
  const missingYears = selected.filter(year => !byYear.has(year));
  const rows = years.flatMap(item => item.rows);
  const sources: Coverage[] = years.flatMap(item => item.result.sources.map(source => ({ ...source, year: item.year })));
  const partial = !!missingYears.length || years.some(item => item.result.partial || item.result.cacheStatus !== 'fresh');
  const stale = years.some(item => item.result.stale);
  const first = years[0].result;
  return {
    rows, years, missingYears,
    result: {
      ...first,
      rows,
      page: 1,
      hasMore: false,
      total: rows.length,
      partial,
      stale,
      sources,
      conflicts: years.flatMap(item => item.result.conflicts),
      conflictCount: years.reduce((sum, item) => sum + item.result.conflictCount, 0),
      cacheStatus: missingYears.length ? 'partial' : stale ? 'stale' : partial ? 'partial' : 'fresh',
      generatedAt: years.length === 1 ? first.generatedAt : null,
      contentHash: years.map(item => `${item.year}:${item.result.contentHash || 'unknown'}`).join('|'),
      message: missingYears.length ? `Exercícios sem retrato nesta consulta: ${missingYears.join(', ')}.` : first.message,
    },
  };
}
