import { HttpsError } from 'firebase-functions/v2/https';

type Data = Record<string, unknown>;
export interface LegacyStaffAccessReader {
  tenant(id: string): Promise<Data | undefined>;
  user(uid: string): Promise<Data | undefined>;
}
const safeId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
function deny(reason: string, code: 'permission-denied' | 'failed-precondition' = 'permission-denied'): never {
  throw new HttpsError(code, 'Não foi possível autorizar a operação da equipe.', { reason });
}
function unmanaged(profile: Data) {
  // Legacy writers must not mutate a policy-managed account outside its counter/revision.
  if (profile.policyVersion !== undefined || profile.profileIds !== undefined) deny('STAFF_PROFILE_MANAGED', 'failed-precondition');
}

export async function resolveLegacyStaffTenant(profile: Data, reader: LegacyStaffAccessReader): Promise<string> {
  if (profile.active !== true || profile.role !== 'admin') deny('STAFF_SCOPE_FORBIDDEN');
  if (profile.accessScope !== undefined && profile.accessScope !== 'full' && profile.accessScope !== 'territory_agenda') deny('STAFF_SCOPE_FORBIDDEN');
  unmanaged(profile);
  if (!safeId(profile.tenantId)) deny('STAFF_TENANT_UNBOUND', 'failed-precondition');
  if ((await reader.tenant(profile.tenantId))?.status !== 'active') deny('STAFF_TENANT_UNAVAILABLE', 'failed-precondition');
  return profile.tenantId;
}

/** Validate the source AND its owner before any Auth or Firestore effect. */
export async function assertLegacyStaffSource(tenantId: string, sourceId: string, source: Data, reader: LegacyStaffAccessReader): Promise<void> {
  if (source.tenantId !== tenantId) deny('STAFF_SCOPE_FORBIDDEN');
  if (source.ownerUserId !== undefined && source.ownerUserId !== null && source.ownerUserId !== '') {
    if (!safeId(source.ownerUserId)) deny('STAFF_SCOPE_FORBIDDEN');
    const owner = await reader.user(source.ownerUserId);
    if (!owner || owner.tenantId !== tenantId) deny('STAFF_SCOPE_FORBIDDEN');
    unmanaged(owner);
    if (owner.role !== 'leader' || owner.sourceId !== sourceId || owner.leaderId !== sourceId) deny('STAFF_SCOPE_FORBIDDEN');
  }
}

export function assertLegacyStaffInviteTarget(tenantId: string, sourceId: string, target: Data | undefined): void {
  // An existing account cannot be rebound, reactivated or demoted by a legacy invitation.
  if (!target || target.tenantId !== tenantId || target.active !== true || target.role !== 'leader' ||
      target.sourceId !== sourceId || target.leaderId !== sourceId) deny('STAFF_SCOPE_FORBIDDEN');
  unmanaged(target);
}
