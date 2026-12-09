import {requireLegacyMandatoTenant} from './mandato-authorization';
import { FieldPath, FieldValue, type DocumentData, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

interface LegacyIsolationOptions {
  actorUid: string;
  tenantId: string;
  tenantSeed: DocumentData;
  collections: readonly string[];
}

function unbound(tenantId: unknown): boolean {
  return tenantId === undefined || tenantId === null || tenantId === '';
}

function protectedProfile(profile: DocumentData): boolean {
  return profile.policyVersion !== undefined || profile.profileIds !== undefined ||
    profile.platformRole === 'platform_admin';
}

/** Historical migration only. The Callable also checks the configured legacy identity. */
export async function migrateLegacyTenantIsolation(db: Firestore, options: LegacyIsolationOptions) {
  const { actorUid, tenantId, tenantSeed, collections } = options;
  const actorRef = db.collection('users').doc(actorUid);
  const tenantRef = db.collection('tenants').doc(tenantId);
  const finance = db.collection('financeSettings');
  const auditRef = db.collection('auditLogs').doc();
  async function assertPlatform(tx: Transaction) {
    const actor = (await tx.get(actorRef)).data();
    if (actor?.active !== true || actor.role !== 'admin' || actor.platformRole !== 'platform_admin' ||
        (actor.accessScope !== undefined && actor.accessScope !== 'full'))
      throw new HttpsError('permission-denied', 'A migração requer um administrador de plataforma ativo.');
  }
  const incomplete = () => new HttpsError('unavailable',
    'A migração pode ter sido aplicada parcialmente. Confira o estado antes de continuar.',
    { reason: 'LEGACY_ISOLATION_INCOMPLETE' });

  let initialized: boolean;
  try {
    initialized = await db.runTransaction(async tx => {
      await requireLegacyMandatoTenant(db,tenantId,tx);
      await assertPlatform(tx);
      const tenant = await tx.get(tenantRef);
      const source = await tx.get(finance.doc('current'));
      const destination = await tx.get(finance.doc(`${tenantId}--current`));
      const at = FieldValue.serverTimestamp();
      if (!tenant.exists) tx.create(tenantRef, { ...tenantSeed, createdAt: at, updatedAt: at });
      const sourceData = source.data();
      const copyFinance = !destination.exists && sourceData !== undefined &&
        (unbound(sourceData.tenantId) || sourceData.tenantId === tenantId);
      if (copyFinance) tx.create(destination.ref, { ...sourceData, tenantId, tenantMigratedAt: at });
      return !tenant.exists || copyFinance;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw incomplete();
  }

  const totals = { updated: 0, alreadyTagged: 0, skipped: 0 };
  try {
    for (const collection of [...collections, 'users']) {
      const base = db.collection(collection).orderBy(FieldPath.documentId()).limit(100);
      let lastId: string | undefined;
      while (true) {
        const query = lastId === undefined ? base : base.startAfter(lastId);
        const page = await db.runTransaction(async tx => {
      await requireLegacyMandatoTenant(db,tenantId,tx);
          await assertPlatform(tx);
          if (!(await tx.get(tenantRef)).exists)
            throw new HttpsError('failed-precondition', 'Gabinete histórico indisponível.');
          const snapshot = await tx.get(query);
          const counts = { updated: 0, alreadyTagged: 0, skipped: 0 };
          for (const record of snapshot.docs) {
            const data = record.data();
            if (typeof data.tenantId === 'string' && data.tenantId.trim() !== '') {
              counts.alreadyTagged++;
            } else if (!unbound(data.tenantId) || (collection === 'users' && protectedProfile(data))) {
              counts.skipped++;
            } else {
              tx.update(record.ref, { tenantId, tenantMigratedAt: FieldValue.serverTimestamp() });
              counts.updated++;
            }
          }
          return { counts, next: snapshot.size === 100 ? snapshot.docs.at(-1)?.id : undefined };
        });
        totals.updated += page.counts.updated;
        totals.alreadyTagged += page.counts.alreadyTagged;
        totals.skipped += page.counts.skipped;
        if (page.next === undefined) break;
        lastId = page.next;
      }
    }
    if (initialized || totals.updated > 0) {
      await db.runTransaction(async tx => {
      await requireLegacyMandatoTenant(db,tenantId,tx);
        await assertPlatform(tx);
        tx.create(auditRef, { action: 'tenant.ulissis_legacy_migrated', tenantId,
          ...totals, actorId: actorUid, createdAt: FieldValue.serverTimestamp() });
      });
    }
  } catch {
    throw incomplete();
  }
  return { ok: true, tenantId, ...totals };
}
