import { createHash } from 'node:crypto';
import { isMandatoPlatformAdmin } from './mandato-access';

export type MandateAlertSource = 'camara' | 'senado' | 'stf' | 'news';
export const MANDATE_ALERT_SOURCES: readonly MandateAlertSource[] = ['camara', 'senado', 'stf', 'news'];
export const alertHash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function canManageMandateAlerts(profile: Record<string, unknown> | undefined, tenantId: unknown) {
  return typeof tenantId === 'string' && /^[\w-]{1,100}$/.test(tenantId) &&
    profile?.active === true && profile.role === 'admin' && profile.accessScope !== 'territory_agenda' &&
    (isMandatoPlatformAdmin(profile) || profile.tenantId === tenantId);
}

export function monitorIdentity(identity?: { name?: unknown; id?: unknown; source?: unknown }) {
  const name = String(identity?.name || '').normalize('NFC').trim().replace(/\s+/g, ' ');
  const id = String(identity?.id || '').trim();
  const source = String(identity?.source || '').trim();
  if (!name || name.length > 200 || !/^[\w-]{1,100}$/.test(id) || !['camara', 'senado', 'tse'].includes(source))
    throw new Error('Identidade parlamentar incompleta.');
  return { name, id, source, key: alertHash([name.toLocaleLowerCase('pt-BR'), id, source]) };
}

export function monitorPeriod(day: string, initial: boolean) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10) !== day)
    throw new Error('Data de monitoramento inválida.');
  const start = new Date(`${day}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (initial ? 30 : 7));
  return { start: start.toISOString().slice(0, 10), end: day };
}

export function publicationRange(start: unknown, end: unknown, today: string) {
  const valid = (value: unknown): value is string => typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
  if (!valid(start) || !valid(end) || start > end || end > today)
    throw new Error('Período de publicações inválido.');
  const after = new Date(`${end}T12:00:00Z`);
  after.setUTCDate(after.getUTCDate() + 1);
  return { start, end, endExclusive: after.toISOString().slice(0, 10) };
}

export function publicationCursorMatches(
  event: Record<string, unknown> | undefined,
  identityKey: string,
  range: ReturnType<typeof publicationRange>,
  archive: boolean,
  category?: 'official' | 'news',
) {
  if (!event || event.identityKey !== identityKey ||
      (category && event.category !== category) || typeof event.publishedAt !== 'string') return false;
  return archive ? event.publishedAt < range.start :
    event.publishedAt >= range.start && event.publishedAt < range.endExclusive;
}

export function historyBackfillRange(start: unknown, end: unknown, today: string) {
  const range = publicationRange(start, end, today);
  const days = (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${range.start}T12:00:00Z`)) / 86_400_000;
  if (days > 366) throw new Error('A recuperação histórica automática alcança até um ano; publicações já gravadas continuam acessíveis.');
  return range;
}

export function historyAgainstDailyJob(
  history: { start: string; end: string },
  daily?: { status?: string; period?: { start?: string; end?: string } },
): 'wait' | 'covered' | 'independent' {
  const period = daily?.period;
  if (!period?.start || !period.end || period.end < history.start || period.start > history.end)
    return 'independent';
  if (daily?.status === 'queued' || daily?.status === 'running') return 'wait';
  if (daily?.status === 'complete' && period.start <= history.start && period.end >= history.end)
    return 'covered';
  return 'independent';
}

export function monitorEventId(identityKey: string, source: MandateAlertSource, row: Record<string, unknown>) {
  const published = String(row.publishedAt || row.date || '').slice(0, 10);
  let sourceId = String(row.id || row.url || '');
  if (source === 'news') {
    try { const url = new URL(String(row.url || '')); sourceId = `${url.origin}${url.pathname}`; }
    catch { sourceId = ''; }
  } else if (typeof row.text === 'string' && row.text.trim().length >= 100) {
    const text = row.text.normalize('NFC').replace(/\s+/g, ' ').trim();
    sourceId = alertHash([String(row.author || '').toLocaleLowerCase('pt-BR'), published, text]);
  }
  if (!sourceId || !/^\d{4}-\d{2}-\d{2}$/.test(published)) return null;
  return alertHash([identityKey, source, sourceId, published]);
}

export function alertTitle(source: MandateAlertSource, row: Record<string, unknown>) {
  if (source === 'news') return String(row.title || '').trim().slice(0, 240);
  const own = String(row.relation || '').toLowerCase().includes('fala');
  const kind = String(row.kind || '').trim();
  const author = String(row.author || '').trim();
  return `${own ? 'Fala' : 'Menção'}${kind ? ` · ${kind}` : ''}${author ? ` · ${author}` : ''}`.slice(0, 240);
}
