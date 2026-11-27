import { createHash } from 'node:crypto';

export type MandateAlertSource = 'camara' | 'senado' | 'stf' | 'news';
export const MANDATE_ALERT_SOURCES: readonly MandateAlertSource[] = ['camara', 'senado', 'stf', 'news'];
export const alertHash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function canManageMandateAlerts(profile: Record<string, unknown> | undefined, tenantId: unknown) {
  return typeof tenantId === 'string' && /^[\w-]{1,100}$/.test(tenantId) &&
    profile?.active === true && profile.role === 'admin' && profile.accessScope !== 'territory_agenda' &&
    (profile.tenantId === tenantId || profile.platformRole === 'platform_admin');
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
