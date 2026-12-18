import { createHash } from 'node:crypto';
import { readLegislativeProposition } from './legislative-official/legislative-tracking';
export type PropositionTarget = { house: 'camara' | 'senado'; id: string };
export function parsePropositionTarget(value: unknown): PropositionTarget | null {
  if (value === null || value === undefined) return null;
  const row = value as Record<string, unknown>;
  if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some(key => !['house', 'id'].includes(key)) ||
      !['camara', 'senado'].includes(String(row.house)) || typeof row.id !== 'string' || !/^[1-9]\d{0,17}$/.test(row.id)) throw Error('Proposição inválida.');
  return { house: row.house as PropositionTarget['house'], id: row.id };
}
export async function collectPropositionMonitor(target: PropositionTarget, read = readLegislativeProposition) {
  const detail = await read(target);
  if (detail.proposition.id !== target.id || detail.proposition.house !== target.house) throw Error('Proposição divergente.');
  const p = detail.proposition;
  const source = target.house === 'camara' ? 'Câmara' : 'Senado / Congresso';
  // Capture timestamps and order alone must never generate a notification.
  const movements = detail.movements.map(row => ({ ...row })).sort((a, b) => a.id.localeCompare(b.id));
  const fingerprint = createHash('sha256').update(JSON.stringify({ movements, authors: p.authors, organ: p.organ, lastMovement: p.lastMovement })).digest('hex');
  return { topic: p.title, checkedAt: detail.checkedAt, limits: 'Tramitação da proposição identificada; cobertura informada pelo leitor oficial.',
    sources: [{ source, status: detail.status, message: detail.warnings.join(' ') }],
    rows: [{ id: `${target.house}-${target.id}`, source, kind: 'projeto', title: p.title.slice(0, 300),
      summary: p.summary.slice(0, 4000), movementHash:fingerprint, status: (p.status || 'Situação não informada').slice(0, 500), url: p.url }] };
}
