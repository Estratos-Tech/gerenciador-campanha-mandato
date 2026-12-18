import { HttpsError } from 'firebase-functions/v2/https';
import { collectConfiguredLegislativeSources, legislativeSourceCatalog } from './mandato-legislative-sources';
import { researchTopic } from './legislative-research';
import type { Evidence } from './legislative-research-core';

export type ResearchSelection = { sourceIds: string[]; start: string; end: string };
export function parseResearchSelection(row: Record<string, unknown>): ResearchSelection | undefined {
  if (row.sourceIds === undefined && row.start === undefined && row.end === undefined) return undefined;
  const available = new Set(legislativeSourceCatalog().sources);
  const validDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  if (!Array.isArray(row.sourceIds) || !row.sourceIds.length || row.sourceIds.length > available.size || new Set(row.sourceIds).size !== row.sourceIds.length || row.sourceIds.some(id => !available.has(id)) || !validDay(row.start) || !validDay(row.end) || row.start > row.end || row.end > today)
    throw new HttpsError('invalid-argument', 'Selecione fontes oficiais e um intervalo válido, sem datas futuras.');
  if (!row.author && typeof row.topic === 'string' && row.topic.trim().length > 100) throw new HttpsError('invalid-argument', 'Use um tema de até 100 caracteres.');
  if (row.author && row.sourceIds.some(id => id !== 'camara' && id !== 'senado'))
    throw new HttpsError('invalid-argument', 'O filtro por autor está disponível para Câmara e Senado. Para outras fontes, pesquise pelo tema.');
  return { sourceIds: row.sourceIds, start: row.start, end: row.end };
}

export async function researchSelectedSources(topic?: string, author?: string, selection?: ResearchSelection, collect = collectConfiguredLegislativeSources, federal = researchTopic) {
  if (!selection || author) return federal(topic, author, selection);
  const federalIds = selection.sourceIds.filter(id => id === 'camara' || id === 'senado');
  const otherIds = selection.sourceIds.filter(id => id !== 'camara' && id !== 'senado');
  // Topic searches use the catalog's keyword filter, not the recurring full-text crawl.
  // This keeps unrelated proposals/PDFs out of the interactive evidence budget.
  if (!otherIds.length) return federal(topic, author, selection);
  const federalResult = federalIds.length ? await federal(topic, author, { ...selection, sourceIds: federalIds }) : undefined;
  const result = await collect({ sourceIds: otherIds, terms: [topic!], lookbackDays: Math.round((Date.parse(selection.end) - Date.parse(selection.start)) / 86400000) + 1 }, { range: selection, maxElapsedMs: 90000 });
  const labels = new Map(legislativeSourceCatalog().details.map(item => [item.id, item.label]));
  const collectedRows: Evidence[] = result.rows.map(row => ({
    id: row.id, source: labels.get(row.source) || row.source,
    kind: row.kind === 'proposal' ? 'projeto' : row.kind === 'movement' ? 'movimentacao' : 'publicacao', title: row.title, summary: row.summary,
    status: row.status, url: row.url,
    ...(row.date ? { date: row.date } : {}),
    ...(row.organ ? { organ: row.organ } : {}),
    sourceId: row.source, capturedAt: row.capturedAt,
    ...(row.contentSha256 ? { contentSha256: row.contentSha256 } : {}),
  }));
  const allRows = [...(federalResult?.rows ?? []), ...collectedRows];
  const sources: { source: string; status: string; message: string; url?: string }[] = [...(federalResult?.sources ?? []), ...result.sources.map(source => ({ ...source, source: labels.get(source.source) || source.source }))];
  if (allRows.length > 700) for (const source of sources) { if (source.status === 'ok') source.status = 'partial'; source.message += ' Limite total de 700 registros atingido.'; }
  return { topic: topic!, checkedAt: result.checkedAt, rows: allRows.slice(0,700), sources,
    limits: 'Consulta às fontes selecionadas no período informado. Até 300 proposições por casa federal, 100 registros por outra fonte e 700 registros no total. Confira a cobertura de cada fonte; resultados parciais não confirmam ausência de publicações.' };
}
