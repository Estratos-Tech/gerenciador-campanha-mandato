import type { Tenant } from './campaign-types';
export const mandateExcludedSections = new Set(['Apoiadores', 'Rede e jornada', 'Líderes / campanha', 'Grupos']);
export function isMandate(tenant: Pick<Tenant, 'systemMode'> | null) { return tenant?.systemMode === 'mandate'; }
export function sectionAvailableInMode(section: string, tenant: Pick<Tenant, 'systemMode'> | null) {
  if(section === 'Notas e reembolsos') return isMandate(tenant);
  return !isMandate(tenant) || !mandateExcludedSections.has(section);
}
