import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { resolveMandatoAccess } from './mandato-access';
import { bootstrapIamOwner, requireIamPlatformAdmin, type IamActor, type IamAdminDependencies } from './mandato-platform-iam-admin';

/** New global entry: bootstrap an eligible owner or use an explicitly activated grant. */
export async function resolveIamOrCabinetAccess(db: Firestore, actor: IamActor | undefined, input: unknown, dependencies: IamAdminDependencies) {
  if (input != null && (typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => key !== 'tenantId') ||
      ('tenantId' in input && (typeof input.tenantId !== 'string' || !/^[\w-]{1,100}$/.test(input.tenantId)))))
    throw new HttpsError('invalid-argument','Parâmetros inválidos.');
  const data = (input || {}) as {tenantId?: string};
  if (actor?.email) {
    const profile = await db.doc(`users/${actor.uid}`).get();
    if (profile.get('tenantId')) {
      const principals = await dependencies.principals();
      if (principals.some(principal => principal.email === actor.email?.trim().toLowerCase()))
        throw new HttpsError('permission-denied', 'Identidade de plataforma não pode acessar gabinete como membro.');
    }
  }
  if (actor && !data.tenantId) {
    let authorized = false;
    try { await requireIamPlatformAdmin(db, actor, dependencies); authorized = true; }
    catch (error) {
      if (!(error instanceof HttpsError) || !['permission-denied', 'unavailable'].includes(error.code)) throw error;
      // IAM outages never grant platform access; cabinet authorization remains independently available.
      if (error.code === 'permission-denied') try { await bootstrapIamOwner(db, actor, dependencies); authorized = true; }
      catch (bootstrapError) {
        if (!(bootstrapError instanceof HttpsError) || !['permission-denied','failed-precondition'].includes(bootstrapError.code)) throw bootstrapError;
      }
    }
    if (authorized) {
      const profile = (await db.doc(`users/${actor.uid}`).get()).data();
      return {version:1 as const,uid:actor.uid,linkedTenantId:typeof profile?.tenantId==='string'?profile.tenantId:null,
        platformAdmin:true,legacy:{role:'admin' as const,accessScope:'full' as const},capabilities:['platform.enter' as const],workspace:null};
    }
  }
  return db.runTransaction(tx => resolveMandatoAccess(actor?.uid, data, {
    user: async uid => { const profile=(await tx.get(db.collection('users').doc(uid))).data();
      return profile ? {...profile,platformRole:null} : profile; },
    tenant: async tenantId => (await tx.get(db.collection('tenants').doc(tenantId))).data(),
    governance: async tenantId => (await tx.get(db.collection('mandatoGovernance').doc(tenantId))).data(),
  }), {readOnly:true});
}
