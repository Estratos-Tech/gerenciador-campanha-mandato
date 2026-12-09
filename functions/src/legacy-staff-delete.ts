import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { assertLegacyStaffSource, resolveLegacyStaffTenant } from './legacy-staff-access';

/** Firestore only. The caller performs recent-login validation and Auth effects. */
export async function deleteLegacyStaffLeader(
  db: Firestore, actorUid: string, expectedTenantId: string, sourceId: string,
): Promise<{ ownerUserId: string; reassignedPeople: number }> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(sourceId))
    throw new HttpsError('invalid-argument', 'Não foi possível autorizar a operação da equipe.', { reason: 'STAFF_INVALID_REQUEST' });
  const sourceRef = db.collection('sources').doc(sourceId);
  // Stable across SDK transaction retries; failed attempts do not write this audit.
  const auditRef = db.collection('auditLogs').doc();
  return db.runTransaction(async tx => {
    const reader = {
      tenant: async (id: string) => (await tx.get(db.collection('tenants').doc(id))).data(),
      user: async (uid: string) => (await tx.get(db.collection('users').doc(uid))).data(),
    };
    const actor = await reader.user(actorUid);
    const tenantId = await resolveLegacyStaffTenant(actor ?? {}, reader);
    if (tenantId !== expectedTenantId)
      throw new HttpsError('permission-denied', 'Não foi possível autorizar a operação da equipe.', { reason: 'STAFF_SCOPE_FORBIDDEN' });
    const sourceSnapshot = await tx.get(sourceRef);
    const source = sourceSnapshot.data() ?? {};
    await assertLegacyStaffSource(tenantId, sourceId, source, reader);
    if (source.type !== 'leader' || source.active === false)
      throw new HttpsError('not-found', 'Liderança não encontrada.');
    const fallbackRef = db.collection('sources').doc(`${tenantId}--cadastros-auditados`);
    const fallback = await tx.get(fallbackRef);
    if (fallback.exists) await assertLegacyStaffSource(tenantId, fallbackRef.id, fallback.data()!, reader);
    const people = await tx.get(db.collection('people').where('sourceId', '==', sourceId)
      .where('tenantId', '==', tenantId).limit(451));
    if (people.size > 450)
      throw new HttpsError('resource-exhausted', 'Esta liderança possui muitos vínculos para exclusão automática.');
    const at = FieldValue.serverTimestamp();
    // All authorization/resource reads precede writes and participate in conflicts.
    tx.set(fallbackRef, { tenantId, name: 'Cadastros auditados', slug: `${tenantId}-cadastros-auditados`,
      type: 'other', active: true, updatedAt: at }, { merge: true });
    for (const person of people.docs) tx.update(person.ref, {
      sourceId: fallbackRef.id, sourceName: 'Cadastros auditados', sourceType: 'other',
      rootLeaderId: null, parentId: null, referrerPersonId: null, ancestorIds: [], depth: 1,
      updatedAt: at, updatedBy: actorUid,
    });
    tx.update(sourceRef, { active: false, ownerUserId: null, deletedAt: at, deletedBy: actorUid, updatedAt: at });
    const ownerUserId = typeof source.ownerUserId === 'string' ? source.ownerUserId : '';
    if (ownerUserId) tx.update(db.collection('users').doc(ownerUserId), { active: false, deletedAt: at, deletedBy: actorUid });
    tx.create(auditRef, { action: 'leader.deleted_by_admin', tenantId, targetId: sourceId,
      actorId: actorUid, reassignedPeople: people.size, createdAt: at });
    return { ownerUserId, reassignedPeople: people.size };
  });
}
