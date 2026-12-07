/** C02 domain foundation. Not registered as a Callable or enabled in legacy handlers.
 * Inputs must be freshly read by the server. Plans must be revalidated and applied
 * in one transaction with audit/idempotency; this module never writes documents.
 */
const self = ['gabinete.perfil.self.read', 'gabinete.perfil.self.update'] as const;
export const MANDATO_POLICY_VERSION = 1 as const;
export const MANDATO_PROFILES = Object.freeze({
  gestor_gabinete: Object.freeze([
    'gabinete.equipe.read', 'gabinete.equipe.invite', 'gabinete.equipe.update',
    'gabinete.equipe.deactivate', 'gabinete.perfis.assign',
    'gabinete.onboarding.read', 'gabinete.onboarding.update', 'gabinete.onboarding.complete',
    'gabinete.integracoes.read', 'gabinete.integracoes.manage', ...self,
  ] as const),
  assessor_orcamento: Object.freeze([
    'orcamento.emendas.read', 'orcamento.registros.write', 'orcamento.relatorios.export', ...self,
  ] as const),
  assessor_legislativo: Object.freeze([
    'legislativo.proposicoes.read', 'legislativo.minutas.write', 'legislativo.monitores.manage', ...self,
  ] as const),
  articulacao_territorial: Object.freeze([
    'politica.liderancas.read', 'politica.liderancas.write', 'politica.eventos.read',
    'politica.eventos.write', ...self,
  ] as const),
  recepcao: Object.freeze(['politica.recepcao.read', 'politica.atendimentos.create', ...self] as const),
  comunicacao: Object.freeze(['politica.segmentos.read', 'politica.comunicacao.send', ...self] as const),
});
export type MandatoProfileId = keyof typeof MANDATO_PROFILES;
export type MandatoPermission = (typeof MANDATO_PROFILES)[MandatoProfileId][number];
export type MandatoPolicyReason = 'INVALID_REQUEST' | 'UNKNOWN_PROFILE' | 'POLICY_UNAVAILABLE' |
  'AUTH_REQUIRED' | 'PROFILE_UNAVAILABLE' | 'TENANT_UNAVAILABLE' | 'ACTION_FORBIDDEN' |
  'SELF_ESCALATION' | 'LAST_MANAGER' | 'REVISION_CONFLICT' | 'IDEMPOTENCY_CONFLICT';
export class MandatoPolicyError extends Error {
  constructor(public readonly reason: MandatoPolicyReason) {
    super('Não foi possível autorizar esta operação.');
    this.name = 'MandatoPolicyError';
  }
}
function deny(reason: MandatoPolicyReason): never { throw new MandatoPolicyError(reason); }
type Data = Record<string, unknown>;
function record(value: unknown): value is Data {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function id(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}
function revision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER;
}
export function assertMandatoGovernanceReady(guard: Data | undefined): asserts guard is Data {
  if (guard?.policyVersion !== MANDATO_POLICY_VERSION || guard.state !== 'ready' ||
    typeof guard.managerCount !== 'number' || !Number.isSafeInteger(guard.managerCount) || guard.managerCount < 1 ||
    !revision(guard.revision)) deny('POLICY_UNAVAILABLE');
}
function profileIds(value: unknown): readonly MandatoProfileId[] {
  if (!Array.isArray(value) || !value.length || value.length > Object.keys(MANDATO_PROFILES).length) deny('INVALID_REQUEST');
  if (value.some(x => typeof x !== 'string' || !Object.hasOwn(MANDATO_PROFILES, x))) deny('UNKNOWN_PROFILE');
  if (new Set(value).size !== value.length) deny('INVALID_REQUEST');
  return Object.freeze([...value].sort()) as readonly MandatoProfileId[];
}

/** Validates persisted policy metadata without granting access to an inactive member. */
export function readMandatoPolicyFields(profile: Data) {
  if (profile.policyVersion !== MANDATO_POLICY_VERSION || !revision(profile.revision)) deny('POLICY_UNAVAILABLE');
  return { profileIds: profileIds(profile.profileIds), revision: profile.revision };
}

export interface MandatoPolicyContext {
  readonly uid: string;
  readonly tenantId: string;
  readonly policyVersion: 1;
  readonly revision: number;
  readonly profileIds: readonly MandatoProfileId[];
  readonly permissions: readonly MandatoPermission[];
}
// Contexts are server-local, not reusable DTOs supplied by a browser.
const resolvedContexts = new WeakSet<object>();
export function resolveMandatoPolicy(
  uid: string | undefined,
  persistedProfile: unknown,
  tenantId: string,
  persistedTenant: unknown,
): MandatoPolicyContext {
  if (!uid || !id(uid)) deny('AUTH_REQUIRED');
  if (!record(persistedProfile) || persistedProfile.active !== true) deny('PROFILE_UNAVAILABLE');
  if (!id(tenantId) || persistedProfile.tenantId !== tenantId) deny('ACTION_FORBIDDEN');
  if (!record(persistedTenant) || persistedTenant.status !== 'active') deny('TENANT_UNAVAILABLE');
  const { profileIds: profiles, revision: profileRevision } = readMandatoPolicyFields(persistedProfile);
  const permissions = Object.freeze([...new Set(profiles.flatMap(p => [...MANDATO_PROFILES[p]]))].sort());
  const context = Object.freeze({ uid, tenantId, policyVersion: MANDATO_POLICY_VERSION,
    revision: profileRevision, profileIds: profiles, permissions });
  resolvedContexts.add(context);
  return context;
}
export function assertMandatoAction(context: MandatoPolicyContext, action: string, resourceTenantId: string): void {
  if (!context || !resolvedContexts.has(context) || resourceTenantId !== context.tenantId ||
      !context.permissions.some(p => p === action)) deny('ACTION_FORBIDDEN');
}
export function listAssignableMandatoProfiles(context: MandatoPolicyContext): readonly MandatoProfileId[] {
  assertMandatoAction(context, 'gabinete.perfis.assign', context.tenantId);
  // Conservative first slice: actor must possess every operational grant delegated.
  return Object.freeze((Object.keys(MANDATO_PROFILES) as MandatoProfileId[])
    .filter(p => MANDATO_PROFILES[p].every(grant => context.permissions.includes(grant))));
}
export interface MandatoAssignmentRequest {
  readonly version: 1;
  readonly action: 'assignProfiles';
  readonly uid: string;
  readonly operationId: string;
  readonly expectedRevision: number;
  readonly profileIds: readonly MandatoProfileId[];
}
export function validateMandatoAssignmentRequest(request: unknown): MandatoAssignmentRequest {
  if (!record(request) || Object.keys(request).some(k => !['version', 'action', 'uid', 'profileIds', 'operationId', 'expectedRevision'].includes(k)) ||
      request.version !== 1 || request.action !== 'assignProfiles' || !id(request.uid) ||
      !revision(request.expectedRevision) || typeof request.operationId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.operationId)) deny('INVALID_REQUEST');
  return Object.freeze({ version: 1, action: 'assignProfiles', uid: request.uid as string,
    operationId: (request.operationId as string).toLowerCase(), expectedRevision: request.expectedRevision as number,
    profileIds: profileIds(request.profileIds) });
}

export interface MandatoAssignmentPlan {
  readonly operationId: string;
  readonly uid: string;
  readonly tenantId: string;
  readonly expectedRevision: number;
  readonly patch: {
    readonly policyVersion: 1;
    readonly profileIds: readonly MandatoProfileId[];
    readonly revision: number;
  };
}
export function planMandatoProfileAssignment(
  actor: MandatoPolicyContext,
  target: MandatoPolicyContext,
  request: unknown,
  activeManagerCount: number,
): MandatoAssignmentPlan {
  assertMandatoAction(actor, 'gabinete.perfis.assign', actor.tenantId);
  if (!target || !resolvedContexts.has(target) || target.tenantId !== actor.tenantId) deny('ACTION_FORBIDDEN');
  if (actor.uid === target.uid) deny('SELF_ESCALATION');
  const parsed = validateMandatoAssignmentRequest(request);
  if (parsed.uid !== target.uid) deny('INVALID_REQUEST');
  if (parsed.expectedRevision !== target.revision) deny('REVISION_CONFLICT');
  const nextProfiles = parsed.profileIds;
  if (nextProfiles.some(p => !listAssignableMandatoProfiles(actor).includes(p))) deny('ACTION_FORBIDDEN');
  if (!Number.isSafeInteger(activeManagerCount) || activeManagerCount < 0) deny('INVALID_REQUEST');
  if (target.profileIds.includes('gestor_gabinete') && !nextProfiles.includes('gestor_gabinete') && activeManagerCount <= 1) deny('LAST_MANAGER');
  return Object.freeze({ operationId: parsed.operationId, uid: target.uid, tenantId: actor.tenantId,
    expectedRevision: target.revision, patch: Object.freeze({ policyVersion: MANDATO_POLICY_VERSION,
      profileIds: nextProfiles, revision: target.revision + 1 }) });
}
