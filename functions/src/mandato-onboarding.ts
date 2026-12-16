import {readMandatoV2Context} from './mandato-policy-v2';
import { createHash } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { isCursorDocumentId } from './mandato-page-cursor';
import { MANDATO_POLICY_VERSION, readMandatoPolicyFields } from './mandato-policy';

type Data = Record<string, unknown>;
const root = 'mandatoActivation/v1';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function deny(code: ConstructorParameters<typeof HttpsError>[0], reason: string): never {
  throw new HttpsError(code, 'Não foi possível concluir esta etapa de onboarding.', { reason });
}

function fields(input: unknown, allowed: string[]): Data {
  if (typeof input !== 'object' || !input || Array.isArray(input) ||
      Object.keys(input).some(key => !allowed.includes(key))) deny('invalid-argument', 'INVALID_REQUEST');
  return input as Data;
}

function validRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER;
}

function year(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 2000 && value <= 2100;
}

function integration(value: unknown): value is 'public' | 'authenticated' {
  return value === 'public' || value === 'authenticated';
}

function isInitialManager(owner: Data | undefined, tenantId: string) {
  if (!owner || owner.tenantId !== tenantId || owner.active !== true) return false;
  try { return readMandatoPolicyFields(owner).profileIds.includes('gestor_gabinete'); }
  catch { return false; }
}

/** Restricted configuration service; it never provisions Auth, profiles, or a governance guard. */
export async function handleMandatoOnboarding(db: Firestore, uid: string | undefined, input: unknown, enabled = false, allowLegacyPlatform = true) {
  if (!enabled) deny('failed-precondition', 'POLICY_UNAVAILABLE');
  if (!isCursorDocumentId(uid)) deny('unauthenticated', 'AUTH_REQUIRED');
  const data = fields(input, ['version', 'action', 'tenantId', 'operationId', 'expectedRevision', 'step', 'data']);
  const { action, tenantId: requestedTenant, expectedRevision, step } = data;
  if (data.version !== 1 || (action !== 'get' && action !== 'save' && action !== 'complete') ||
      (requestedTenant !== undefined && !isCursorDocumentId(requestedTenant)))
    deny('invalid-argument', 'INVALID_REQUEST');
  const operationId = action === 'get' ? undefined : data.operationId;
  if (action === 'get') fields(data, ['version', 'action', 'tenantId']);
  else {
    if (typeof operationId !== 'string' || !uuid.test(operationId) || !validRevision(expectedRevision))
      deny('invalid-argument', 'INVALID_REQUEST');
    if (action === 'complete') fields(data, ['version', 'action', 'tenantId', 'operationId', 'expectedRevision']);
  }
  let patch: Data = {};
  if (action === 'save') {
    if (step === 'exercise') {
      const scoped = fields(data.data, ['baseYear']);
      if (!year(scoped.baseYear)) deny('invalid-argument', 'INVALID_REQUEST');
      patch = { baseYear: scoped.baseYear };
    } else if (step === 'integration') {
      const scoped = fields(data.data, ['sourceMode']);
      if (!integration(scoped.sourceMode)) deny('invalid-argument', 'INVALID_REQUEST');
      patch = { sourceMode: scoped.sourceMode };
    } else deny('invalid-argument', 'INVALID_REQUEST');
  }
  const id = typeof operationId === 'string' ? operationId.toLowerCase() : undefined;
  const users = db.collection('users');
  try {
    return await db.runTransaction(async tx => {
      const caller = (await tx.get(users.doc(uid))).data();
      const platform = allowLegacyPlatform && caller?.active === true && caller.role === 'admin' &&
        caller.platformRole === 'platform_admin' && (caller.accessScope === undefined || caller.accessScope === 'full');
      const binding = (await tx.get(db.doc(`${root}/bindings/${uid}`))).data();
      if (requestedTenant && !platform) deny('permission-denied', 'ACTION_FORBIDDEN');
      const tenantId = requestedTenant ?? binding?.tenantId;
      if (!isCursorDocumentId(tenantId)) deny('permission-denied', 'ACTION_FORBIDDEN');
      const ref = db.collection('tenants').doc(tenantId);
      const tenant = (await tx.get(ref)).data();
      if (!tenant || !validRevision(tenant.revision) || !isCursorDocumentId(tenant.ownerUserId))
        deny('failed-precondition', 'ONBOARDING_INCOMPLETE');
      const ownerUid = tenant.ownerUserId;
      if (!platform && (ownerUid !== uid || binding?.status !== 'onboarding' ||
          (caller && (caller.active !== true || caller.tenantId !== tenantId))))
        deny('permission-denied', 'ACTION_FORBIDDEN');
      const ownerBinding = ownerUid === uid ? binding : (await tx.get(db.doc(`${root}/bindings/${ownerUid}`))).data();
      if (ownerBinding?.tenantId !== tenantId || !isCursorDocumentId(ownerBinding.invitationId))
        deny('failed-precondition', 'ONBOARDING_INCOMPLETE');
      const invite = (await tx.get(db.doc(`${root}/invitations/${ownerBinding.invitationId}`))).data();
      if (invite?.tenantId !== tenantId || invite.state !== 'accepted') deny('failed-precondition', 'ONBOARDING_INCOMPLETE');
      const operation = id ? db.doc(`${root}/onboardingOps/${digest(JSON.stringify([uid, id]))}`) : undefined;
      const requestHash = digest(JSON.stringify([action, tenantId, expectedRevision, patch]));
      if (operation) {
        const saved = (await tx.get(operation)).data();
        if (saved) {
          if (saved.requestHash !== requestHash) deny('aborted', 'IDEMPOTENCY_CONFLICT');
          const result = saved.result;
          if (result?.version !== 1 || result.status !== 'completed' || result.operationId !== id ||
              result.resourceId !== tenantId || !validRevision(result.revision))
            deny('failed-precondition', 'POLICY_UNAVAILABLE');
          return { version: 1, operationId: id, status: 'completed', resourceId: tenantId, revision: result.revision };
        }
      }
      if (tenant.status !== 'onboarding' && !(action === 'get' && tenant.status === 'active'))
        deny('failed-precondition', 'TENANT_UNAVAILABLE');
      const draft = (await tx.get(db.doc(`${root}/onboarding/${tenantId}`))).data() ?? {};
      const owner = ownerUid === uid ? caller : (await tx.get(users.doc(ownerUid))).data();
      const guard = (await tx.get(db.doc(`mandatoGovernance/${tenantId}`))).data();
      let managerReady = isInitialManager(owner, tenantId) && guard?.state === 'ready' &&
        guard.policyVersion === MANDATO_POLICY_VERSION && validRevision(guard.revision) &&
        Number.isSafeInteger(guard.managerCount) && guard.managerCount > 0;
      if(guard?.policyVersion===2&&owner?.policyVersion===2){
        const current=await readMandatoV2Context(db,tx,ownerUid);
        managerReady=current.tenantId===tenantId&&current.member.profileIds.includes('gestor_gabinete');
      }
      const official = tenant.parliamentarian;
      const identityReady = Boolean(tenant.identityVerifiedAt && (official?.source === 'camara' || official?.source === 'senado') &&
        typeof official?.id === 'string' && /^[1-9][0-9]{0,8}$/.test(official.id) &&
        typeof official?.name === 'string' && official.name.trim() && typeof official?.uf === 'string' && /^[a-z]{2}$/.test(official.uf));
      const requirements = [
        { code: 'official_identity', status: identityReady ? 'ready' : 'pending' },
        { code: 'exercise', status: year(draft.baseYear) ? 'ready' : 'pending' },
        { code: 'integration_preferences', status: integration(draft.sourceMode) ? 'ready' : 'pending' },
        { code: 'initial_manager', status: managerReady ? 'ready' : 'pending' },
      ];
      if (action === 'get') return {
        tenantId, status: tenant.status, revision: tenant.revision,
        step: requirements.find(item => item.status !== 'ready')?.code ?? 'review',
        data: {
          identity: identityReady ? { source: official.source, id: official.id, name: official.name, uf: official.uf } : null,
          baseYear: year(draft.baseYear) ? draft.baseYear : null,
          sourceMode: integration(draft.sourceMode) ? draft.sourceMode : null,
        }, requirements,
      };
      if (!operation || !id) deny('invalid-argument', 'INVALID_REQUEST');
      if (tenant.revision !== expectedRevision) deny('aborted', 'REVISION_CONFLICT');
      if (tenant.revision >= Number.MAX_SAFE_INTEGER - 1) deny('failed-precondition', 'POLICY_UNAVAILABLE');
      if (action === 'complete' && requirements.some(item => item.status !== 'ready'))
        deny('failed-precondition', 'ONBOARDING_INCOMPLETE');

      const revision = tenant.revision + 1;
      const at = FieldValue.serverTimestamp();
      const result = { version: 1, operationId: id, status: 'completed', resourceId: tenantId, revision };
      if (action === 'save') tx.set(db.doc(`${root}/onboarding/${tenantId}`), { ...patch, updatedAt: at }, { merge: true });
      if(action==='complete'&&owner?.onboardingOnly===true)tx.update(users.doc(ownerUid),{onboardingOnly:FieldValue.delete()});
      tx.update(ref, { revision, updatedAt: at, ...(action === 'complete' ? { status: 'active' } : {}) });
      tx.create(operation, { requestHash, result, createdAt: at });
      tx.create(db.doc(`${root}/onboardingAudit/${operation.id}`),
        { action, tenantId, revision, actorHash: digest(uid), ...(step ? { step } : {}), at });
      return result;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    deny('unavailable', 'DEPENDENCY_UNAVAILABLE');
  }
}
