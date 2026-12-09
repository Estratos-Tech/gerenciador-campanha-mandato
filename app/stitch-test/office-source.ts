import fixture from './office.json';
import { V2_PERMISSIONS } from '../../functions/src/mandato-permission-catalog';
import type { TeamSourceV2 } from '../../lib/mandato-navigation-v2';
import type { PermissionV2, ProfileV2, TeamMemberV2 } from '../../lib/mandato-profiles-v2';
import type { IntegrationSource, IntegrationHealth, SourceHealth } from '../../lib/mandato-integrations-design';

type OfficeState = {
  profiles: ProfileV2[]; members: TeamMemberV2[]; policyRevision: number;
  self: { version: number; revision: number; displayName: string; preferences: { theme: string; density: string; reduceMotion: boolean }; updatedAt: string | null; provenance: string; uid?: string };
  integrations: { graphqlRevision: string | null; sources: SourceHealth[] };
  operations: Map<string, { fingerprint: string; result: unknown }>;
  links: Map<string, { token: string; expiresAt: string; state: 'active' | 'revoked' }>;
  captures: Map<string, { id: string; name: string; createdAt: string }>;
  lastTestAt: number;
};
const stores = new Map<string, OfficeState>();
const copy = <T>(value: T): T => structuredClone(value);
const deny = (reason = 'ACTION_FORBIDDEN'): never => { throw { code: 'functions/permission-denied', details: { reason } }; };
const invalid = (): never => { throw { code: 'functions/invalid-argument', details: { reason: 'INVALID_REQUEST' } }; };
const conflict = (): never => { throw { code: 'functions/aborted', details: { reason: 'REVISION_CONFLICT' } }; };
const unavailable = (): never => { throw { code: 'functions/unavailable', details: { reason: 'DEPENDENCY_UNAVAILABLE' } }; };
const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const stateFor = (tenantId: string): OfficeState => {
  let state = stores.get(tenantId);
  if (!state) {
    state = { profiles: copy(fixture.profiles) as ProfileV2[], members: copy(fixture.members) as TeamMemberV2[], policyRevision: 1,
      self: copy(fixture.self), integrations: { graphqlRevision: fixture.integrations.graphqlRevision, sources: copy(fixture.integrations.sources) as SourceHealth[] },
      operations: new Map(), links: new Map(), captures: new Map(), lastTestAt: 0 };
    stores.set(tenantId, state);
  }
  return state;
};
const matching = (keys: string[], input: Record<string, unknown>) => Object.keys(input).every(key => keys.includes(key));
const receipt = (state: OfficeState, input: Record<string, unknown>, apply: () => unknown) => {
  if (!isUuid(input.operationId)) invalid();
  const key = String(input.operationId).toLowerCase();
  const fingerprint = JSON.stringify({ ...input, operationId: key });
  const previous = state.operations.get(key);
  if (previous) {
    if (previous.fingerprint !== fingerprint) throw { code: 'functions/aborted', details: { reason: 'IDEMPOTENCY_CONFLICT' } };
    return copy(previous.result);
  }
  const result = apply();
  state.operations.set(key, { fingerprint, result });
  return copy(result);
};

/** Synthetic C02 v2 request boundary. State belongs to one tenant and is lost on reload. */
export function createTestOfficeTeamSource(tenantId: string, actorUid: string, permissions: readonly string[], scenario = 'normal'): TeamSourceV2 {
  const state = stateFor(tenantId);
  if (!state.members.some(row => row.uid === actorUid)) state.members.push({ uid: actorUid, displayName: 'Administrador convidado', active: true, profileIds: ['admin_mandato'], revision: 1 });
  const has = (grant: string) => permissions.includes(grant);
  const catalog: PermissionV2[] = V2_PERMISSIONS.map(item => ({ ...item, areaId: item.areaId as PermissionV2['areaId'], delegable: permissions.includes(item.id) }));
  const list = (rows: unknown[], input: Record<string, unknown>) => {
    const pageSize = input.pageSize === undefined ? 20 : Number(input.pageSize);
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) invalid();
    const offset = input.cursor === undefined ? 0 : Number(String(input.cursor).split(':')[1]);
    if (input.cursor !== undefined && (!String(input.cursor).startsWith(`${state.policyRevision}:`) || !Number.isInteger(offset) || offset < 0)) conflict();
    return { version: 2, policyRevision: state.policyRevision, items: copy(rows.slice(offset, offset + pageSize)), nextCursor: offset + pageSize < rows.length ? `${state.policyRevision}:${offset + pageSize}` : null };
  };
  return { async request(raw) {
    const q = raw as Record<string, unknown>;
    if (q.version !== 2 || typeof q.action !== 'string') invalid();
    if (scenario === 'denied') deny();
    if (scenario === 'unavailable') unavailable();
    if (scenario === 'malformed') return { version: 1, items: [] };
    const action = q.action;
    if (action === 'listPermissionCatalog') { if (!has('gabinete.perfis.read')) deny(); return list(catalog, q); }
    if (action === 'listProfiles') { if (!has('gabinete.perfis.read')) deny(); return list(state.profiles.filter(row => q.status === undefined || row.status === q.status).sort((a,b) => a.id.localeCompare(b.id)), q); }
    if (action === 'getProfile') { if (!has('gabinete.perfis.read')) deny(); const profile = state.profiles.find(row => row.id === q.profileId); if (!profile) deny(); return { version: 2, policyRevision: state.policyRevision, profile: copy(profile) }; }
    if (action === 'listAssignableProfiles') { if (!has('gabinete.perfis.assign')) deny(); return list(state.profiles.filter(row => row.status === 'active' && row.permissionIds.every(id => catalog.find(item => item.id === id)?.delegable)).sort((a,b) => a.id.localeCompare(b.id)).map(({ permissionIds: _permissionIds, ...summary }) => summary), q); }
    if (action === 'listMembers') { if (!has('gabinete.equipe.read')) deny(); return list(state.members.filter(row => q.active === undefined || row.active === q.active).sort((a,b) => a.uid.localeCompare(b.uid)), q); }
    if (action === 'getMember') { if (!has('gabinete.equipe.read')) deny(); const member = state.members.find(row => row.uid === q.uid); if (!member) deny(); return { version: 2, policyRevision: state.policyRevision, member: copy(member) }; }
    if (action === 'inspectOperation') { const operationId = q.operationId; if (!isUuid(operationId)) return invalid(); const found = state.operations.get(operationId.toLowerCase()); return found ? copy(found.result) : { version: 2, operationId, status: 'unknown' }; }
    if (!isUuid(q.operationId)) invalid();
    if (action === 'createProfile' || action === 'updateProfile') {
      if (!has(action === 'createProfile' ? 'gabinete.perfis.create' : 'gabinete.perfis.update')) deny();
      const name = typeof q.name === 'string' ? q.name.trim().normalize('NFC') : '';
      const ids = q.permissionIds;
      if (!name || name.length > 80 || !Array.isArray(ids) || new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string' || !catalog.find(item => item.id === id)?.delegable)) invalid();
      const grantIds = ids as string[];
      if (state.profiles.some(row => row.status === 'active' && row.id !== q.profileId && row.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) throw { code: 'functions/already-exists', details: { reason: 'PROFILE_NAME_CONFLICT' } };
      return receipt(state, q, () => {
        if (q.expectedPolicyRevision !== state.policyRevision) conflict();
        let profile: ProfileV2;
        if (action === 'updateProfile') { const found = state.profiles.find(row => row.id === q.profileId); if (!found || found.kind !== 'custom' || found.revision !== q.expectedRevision) return conflict(); profile = found; if (state.members.find(row => row.uid === actorUid)?.profileIds.includes(profile.id)) deny('SELF_ESCALATION'); profile.name = name; profile.permissionIds = [...grantIds].sort(); profile.revision++; }
        else { profile = { id: crypto.randomUUID(), name, kind: 'custom', status: 'active', revision: 1, permissionIds: [...grantIds].sort() }; state.profiles.push(profile); }
        state.policyRevision++;
        return { version: 2, operationId: q.operationId, status: 'completed', resourceId: profile.id, revision: profile.revision, policyRevision: state.policyRevision };
      });
    }
    if (action === 'archiveProfile') {
      if (!has('gabinete.perfis.archive')) deny();
      return receipt(state, q, () => { if (q.expectedPolicyRevision !== state.policyRevision) conflict(); const profile = state.profiles.find(row => row.id === q.profileId); if (!profile || profile.kind !== 'custom') throw { code: 'functions/failed-precondition', details: { reason: 'PROFILE_PROTECTED' } }; if (profile.revision !== q.expectedRevision) conflict(); if (state.members.some(row => row.active && row.profileIds.includes(profile.id))) throw { code: 'functions/failed-precondition', details: { reason: 'PROFILE_IN_USE' } }; profile.status = 'archived'; profile.revision++; state.policyRevision++; return { version: 2, operationId: q.operationId, status: 'completed', resourceId: profile.id, revision: profile.revision, policyRevision: state.policyRevision }; });
    }
    if (action === 'assignProfiles') {
      if (!has('gabinete.perfis.assign')) deny();
      return receipt(state, q, () => {
        if (q.expectedPolicyRevision !== state.policyRevision) conflict();
        const found = state.members.find(row => row.uid === q.uid);
        if (!found || !found.active) return deny();
        const member = found;
        if (member.uid === actorUid) deny('SELF_ESCALATION');
        if (member.revision !== q.expectedRevision) conflict();
        if (!Array.isArray(q.profileIds) || new Set(q.profileIds).size !== q.profileIds.length || q.profileIds.some(id => typeof id !== 'string' || !state.profiles.some(row => row.id === id && row.status === 'active'))) invalid();
        const ids = q.profileIds as string[];
        const changed = new Set([...member.profileIds.filter(id => !ids.includes(id)), ...ids.filter(id => !member.profileIds.includes(id))]);
        if ([...changed].some(id => !state.profiles.find(row => row.id === id)?.permissionIds.every(grant => catalog.find(item => item.id === grant)?.delegable))) deny();
        member.profileIds = [...ids].sort(); member.revision++; state.policyRevision++;
        return { version: 2, operationId: q.operationId, status: 'completed', resourceId: member.uid, revision: member.revision, policyRevision: state.policyRevision };
      });
    }
    invalid();
  } };
}

export function createTestOfficeIntegrationSource(tenantId: string, permissions: readonly string[], scenario = 'normal'): IntegrationSource {
  const state = stateFor(tenantId);
  return {
    async getHealth(input) { if (!permissions.includes('gabinete.integracoes.read') || scenario === 'denied') deny(); if (scenario === 'unavailable') unavailable(); const value: IntegrationHealth = { version: 1, year: input.year, graphqlRevision: permissions.includes('gabinete.integracoes.manage') ? state.integrations.graphqlRevision : null, sources: copy(state.integrations.sources) }; return scenario === 'malformed' ? { ...value, sources: value.sources.slice(1) } : value; },
    async testConnection(input) { if (!permissions.includes('gabinete.integracoes.manage')) deny(); if (input.revision !== state.integrations.graphqlRevision) conflict(); if (Date.now() - state.lastTestAt < 60000) throw { details: { reason: 'RATE_LIMITED' } }; state.lastTestAt = Date.now(); return { version: 1, source: 'siop_graphql', year: input.year, revision: input.revision, status: scenario === 'provider-error' ? 'provider_error' : 'ok', checkedAt: new Date().toISOString() }; },
    async saveCredentials(input) { if (!permissions.includes('gabinete.integracoes.manage')) deny(); if (input.revision !== state.integrations.graphqlRevision) conflict(); if (input.credential.method !== 'clear' && !input.activateEnriched || input.credential.method === 'clear' && input.activateEnriched) invalid(); state.integrations.graphqlRevision = `test-graphql-${crypto.randomUUID()}`; const credential = input.credential.method === 'clear' ? 'not_configured' : 'configured'; state.integrations.sources = state.integrations.sources.map(row => row.source === 'siop_graphql' ? { ...row, credential } : row); return { version: 1, source: 'siop_graphql', revision: state.integrations.graphqlRevision, credential }; },
  };
}

export function createTestOfficePersonalSource(tenantId: string, actorUid: string, permissions: readonly string[]) {
  const state = stateFor(`${tenantId}::${actorUid}`);
  state.self.displayName = state.self.revision === 0 ? stateFor(tenantId).members.find(row => row.uid === actorUid)?.displayName ?? state.self.displayName : state.self.displayName;
  return { async request(input: { version: 1; action: string; [key: string]: unknown }): Promise<unknown> {
    if (input.version !== 1) invalid();
    if (input.action === 'get') { if (!permissions.includes('gabinete.perfil.self.read')) deny(); return { ...copy(state.self), uid: actorUid }; }
    if (input.action === 'inspectOperation') { const operationId = input.operationId; if (!isUuid(operationId)) return invalid(); return copy(state.operations.get(operationId.toLowerCase())?.result ?? { version: 1, operationId, status: 'unknown' }); }
    if (input.action === 'update') { if (!permissions.includes('gabinete.perfil.self.update')) deny(); if (!matching(['version','action','operationId','expectedRevision','displayName','preferences'], input)) invalid(); return receipt(state, input, () => { if (input.expectedRevision !== state.self.revision) conflict(); const name = String(input.displayName ?? '').trim(); const pref = input.preferences as typeof state.self.preferences; if (!name || name.length > 200 || !pref || !['light','dark','system'].includes(pref.theme) || !['comfortable','compact'].includes(pref.density) || typeof pref.reduceMotion !== 'boolean') invalid(); state.self = { version: 1, revision: state.self.revision + 1, displayName: name, preferences: copy(pref), updatedAt: new Date().toISOString(), provenance: 'SELF_DECLARED_DISPLAY', uid: actorUid }; return { version: 1, operationId: input.operationId, status: 'completed', resourceId: actorUid, revision: state.self.revision }; }); }
    if (input.action === 'createLink' || input.action === 'revokeLink') { if (!permissions.includes('politica.liderancas.write')) deny(); return receipt(state, input, () => { if (input.action === 'createLink') { const expiresAt = String(input.expiresAt ?? ''); if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now() || Date.parse(expiresAt) > Date.now() + 7 * 86400000) invalid(); const linkId = crypto.randomUUID().replaceAll('-', '').padEnd(64, '0'); const token = `test-${crypto.randomUUID()}`; state.links.set(linkId, { token, expiresAt, state: 'active' }); return { version: 1, status: 'completed', operationId: input.operationId, linkId, state: 'active', expiresAt, token }; } const found = state.links.get(String(input.linkId)); if (!found) return deny(); const link = found; link.state = 'revoked'; return { version: 1, status: 'completed', operationId: input.operationId, linkId: input.linkId, state: 'revoked', expiresAt: link.expiresAt }; }); }
    if (input.action === 'listCaptures') { if (!permissions.includes('politica.liderancas.read')) deny(); return { version: 1, items: [...state.captures.values()].map(({ id, name, createdAt }) => ({ id, name, createdAt, state: 'active', provenance: 'SELF_DECLARED', identityStatus: 'unverified', source: 'ADVISOR_CAPABILITY' })), nextAfterId: null }; }
    invalid();
  } };
}

/** Public synthetic C07 form; never resolves an actor or tenant from request fields. */
export function createTestPublicIntakeSource() {
  const find = (token: string) => {
    for (const state of stores.values()) for (const link of state.links.values()) if (link.token === token && link.state === 'active' && Date.parse(link.expiresAt) > Date.now()) return { state, link };
    return deny();
  };
  return {
    async getPublicForm(token: string) { find(token); return { version: 1, title: 'Pedido de atendimento do gabinete', consentPolicy: { version: 'intake_v1', service: 'Usar nome e contato declarados para receber e organizar este pedido de atendimento do gabinete.', whatsapp: 'Receber informações operacionais de atendimento por WhatsApp. Escolha opcional.', email: 'Receber informações operacionais de atendimento por e-mail. Escolha opcional.' }, identityStatus: 'unverified', messaging: 'not_configured' }; },
    async submit(input: { token: string; submissionId: string; name: string; phone?: string; email?: string; consents: { service: boolean; whatsapp: boolean; email: boolean }; consentVersion: 'intake_v1' }) {
      const { state } = find(input.token);
      if (!isUuid(input.submissionId) || !input.name.trim() || input.name.length > 200 || !(input.phone || input.email) || input.phone && !/^\+?\d{10,15}$/.test(input.phone) || input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) || !input.consents.service || input.consents.whatsapp && !input.phone || input.consents.email && !input.email) invalid();
      if (!state.captures.has(input.submissionId)) state.captures.set(input.submissionId, { id: input.submissionId, name: input.name.trim(), createdAt: new Date().toISOString() });
      return { version: 1, status: 'completed', submissionId: input.submissionId, identityStatus: 'unverified', messaging: 'not_configured' };
    },
  };
}
