import {requireLegacyMandatoTenant} from './mandato-authorization';
import type { Auth, UserRecord } from 'firebase-admin/auth';
import { FieldValue, type DocumentData, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

interface ProvisionRequest {
  actorUid: string;
  legacyBootstrapAccount: boolean;
  tenantId: string;
  name: string;
  email: string;
  password: string;
}

function assertPlatformAccess(actor: DocumentData | undefined, legacyBootstrapAccount: boolean) {
  if (actor?.active !== true || (actor.platformRole !== 'platform_admin' && !legacyBootstrapAccount))
    throw new HttpsError('permission-denied', 'Somente o administrador da plataforma pode criar o acesso do cliente.');
}

function assertUnmanaged(profile: DocumentData | undefined) {
  if (profile && (profile.policyVersion !== undefined || profile.profileIds !== undefined || profile.platformRole === 'platform_admin'))
    throw new HttpsError('failed-precondition', 'O perfil requer administração por um fluxo próprio.',
      { reason: 'PROVISION_PROFILE_PROTECTED' });
}

function assertExistingTarget(profile: DocumentData | undefined, tenantId: string) {
  assertUnmanaged(profile);
  if (!profile || profile.tenantId !== tenantId)
    throw new HttpsError('failed-precondition', 'A conta existente requer conferência de vínculo.',
      { reason: 'PROVISION_TARGET_NOT_BOUND' });
}

function sameVersion(before: DocumentSnapshot, current: DocumentSnapshot): boolean {
  if (!before.exists) return !current.exists;
  return Boolean(before.updateTime && current.updateTime?.isEqual(before.updateTime));
}

function uncertain() {
  return new HttpsError('unavailable', 'O provisionamento requer conciliação antes de nova tentativa.',
    { reason: 'PROVISION_OUTCOME_UNCERTAIN' });
}

/** Legacy platform flow. Auth runs once before Firestore retries. */
export async function provisionLegacyTenantAdmin(
  db: Firestore, auth: Pick<Auth, 'getUserByEmail' | 'createUser' | 'updateUser'>, input: ProvisionRequest,
) {
  const { actorUid, legacyBootstrapAccount, tenantId, name, email, password } = input;
  const actorRef = db.collection('users').doc(actorUid);
  assertPlatformAccess((await actorRef.get()).data(), legacyBootstrapAccount);
  const tenantRef = db.collection('tenants').doc(tenantId);
  const tenantBefore = await tenantRef.get();
  await requireLegacyMandatoTenant(db,tenantId);
  if (!tenantBefore.exists) throw new HttpsError('not-found', 'Campanha não encontrada.');
  const ownerUid = tenantBefore.get('ownerUserId');
  const ownerRef = typeof ownerUid === 'string' && ownerUid && !ownerUid.includes('/')
    ? db.collection('users').doc(ownerUid) : undefined;
  if (ownerUid && !ownerRef)
    throw new HttpsError('failed-precondition', 'O responsável do gabinete requer conferência de vínculo.',
      { reason: 'PROVISION_TARGET_NOT_BOUND' });
  if (ownerRef) assertUnmanaged((await ownerRef.get()).data());

  let user: UserRecord | undefined;
  try { user = await auth.getUserByEmail(email); }
  catch (error) {
    if ((error as { code?: string })?.code !== 'auth/user-not-found')
      throw new HttpsError('unavailable', 'Não foi possível consultar a conta nesse momento.',
        { reason: 'PROVISION_LOOKUP_UNAVAILABLE' });
  }

  const created = !user;
  let targetBefore: DocumentSnapshot | undefined;
  if (user) {
    if (user.uid === actorUid)
      throw new HttpsError('failed-precondition', 'O perfil requer administração por um fluxo próprio.',
        { reason: 'PROVISION_PROFILE_PROTECTED' });
    targetBefore = await db.collection('users').doc(user.uid).get();
    assertExistingTarget(targetBefore.data(), tenantId);
    try { await auth.updateUser(user.uid, { password, displayName: name, disabled: false }); }
    catch { throw uncertain(); }
  } else {
    try { user = await auth.createUser({ email, password, displayName: name }); }
    catch (error) {
      if ((error as { code?: string })?.code === 'auth/email-already-exists')
        throw new HttpsError('already-exists', 'A conta foi registrada. Confira o vínculo antes de tentar novamente.');
      throw uncertain();
    }
  }

  const uid = user.uid;
  const targetRef = db.collection('users').doc(uid);
  const auditRef = db.collection('auditLogs').doc();
  try {
    await db.runTransaction(async tx => {
      await requireLegacyMandatoTenant(db,tenantId,tx);
      const actor = await tx.get(actorRef);
      assertPlatformAccess(actor.data(), legacyBootstrapAccount);
      const tenant = await tx.get(tenantRef);
      const target = await tx.get(targetRef);
      if (uid === actorUid || !sameVersion(tenantBefore, tenant)) throw uncertain();
      if (ownerRef) assertUnmanaged((await tx.get(ownerRef)).data());
      if (created) {
        if (target.exists) throw uncertain();
      } else {
        assertExistingTarget(target.data(), tenantId);
        if (!targetBefore || !sameVersion(targetBefore, target)) throw uncertain();
      }
      const at = FieldValue.serverTimestamp();
      const profile = { tenantId, name, email, role: 'admin', platformRole: 'tenant_admin',
        accessScope: 'full', active: true, updatedAt: at };
      if (created) tx.create(targetRef, { ...profile, createdAt: at, createdBy: actorUid });
      else tx.update(targetRef, profile);
      tx.update(tenantRef, { ownerUserId: uid, email, updatedAt: at });
      tx.create(auditRef, { action: created ? 'tenant.admin_created' : 'tenant.admin_updated',
        tenantId, targetId: uid, actorId: actorUid, createdAt: at });
    });
  } catch {
    // Auth may already have changed. Never restore credentials or delete an identity here.
    throw uncertain();
  }
  return { ok: true, uid, email, created };
}
