import type { Tenant } from './campaign-types';
export const mandateExcludedSections = new Set(['Visão geral', 'Apoiadores', 'Rede e jornada', 'Líderes / campanha', 'Grupos']);
export function isMandate(tenant: Pick<Tenant, 'systemMode'> | null) { return tenant?.systemMode === 'mandate'; }
export function sectionAvailableInMode(section: string, tenant: Pick<Tenant, 'systemMode'> | null) {
  if(['Notas e reembolsos','Notas taquigráficas','Propostas','Comunicação'].includes(section)) return isMandate(tenant);
  return !isMandate(tenant) || !mandateExcludedSections.has(section);
}
