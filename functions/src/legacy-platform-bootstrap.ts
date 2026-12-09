import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

interface BootstrapIdentity {
  uid: string;
  name: string;
  email: string;
  tenantId: string;
}

/** Called only after the legacy Callable authorizes the bootstrap identity. */
export async function initializeLegacyPlatformAdmin(db: Firestore, identity: BootstrapIdentity) {
  const users = db.collection('users');
  const profileRef = users.doc(identity.uid);
  const bootstrapRef = db.collection('platformBootstrap').doc('initialAdmin');
  return db.runTransaction(async tx => {
    const marker = await tx.get(bootstrapRef);
    const profile = await tx.get(profileRef);
    const data = profile.data();
    const alreadyAuthorized = data?.active === true && data.role === 'admin' &&
      data.platformRole === 'platform_admin' &&
      (data.accessScope === undefined || data.accessScope === 'full');

    if (marker.exists && marker.get('uid') !== identity.uid)
      throw new HttpsError('failed-precondition', 'O administrador inicial já foi definido.',
        { reason: 'BOOTSTRAP_ALREADY_INITIALIZED' });
    if (profile.exists || marker.exists) {
      if (!alreadyAuthorized)
        throw new HttpsError('failed-precondition', 'O acesso inicial requer conferência administrativa.',
          { reason: 'BOOTSTRAP_PROFILE_REQUIRES_REVIEW' });
      if (!marker.exists) {
        tx.create(bootstrapRef, { uid: identity.uid, establishedAt: FieldValue.serverTimestamp(), origin: 'existing' });
      }
      return { ok: true };
    }

    if (!(await tx.get(users.limit(1))).empty)
      throw new HttpsError('failed-precondition', 'O administrador inicial já foi definido.',
        { reason: 'BOOTSTRAP_ALREADY_INITIALIZED' });
    const at = FieldValue.serverTimestamp();
    tx.create(profileRef, {
      name: identity.name,
      email: identity.email,
      tenantId: identity.tenantId,
      role: 'admin',
      platformRole: 'platform_admin',
      active: true,
      createdAt: at,
    });
    tx.create(bootstrapRef, { uid: identity.uid, establishedAt: at, origin: 'created' });
    return { ok: true };
  });
}
