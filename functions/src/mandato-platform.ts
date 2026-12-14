import { assertIamPlatformGrant, type IamPlatformProof } from './mandato-platform-iam-admin';
import { createHash } from 'node:crypto';
import { FieldPath, FieldValue, type DocumentData, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { decodeScopedCursor, encodeScopedCursor, isCursorDocumentId, isCursorToken } from './mandato-page-cursor';

const tenantStatuses = ['active', 'onboarding', 'paused', 'cancelled'] as const;
type TenantStatus = typeof tenantStatuses[number];
type Data = Record<string, unknown>;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

/** Changes a tenant's operational status with a revision check and immutable operation receipt. */
export async function setMandatoPlatformTenantStatus(
  db: Firestore, uid: string | undefined, input: unknown, iamProof?: IamPlatformProof,
) {
  if (!uid || !isCursorDocumentId(uid))
    throw new HttpsError('unauthenticated', 'Faça login para continuar.', { reason: 'AUTH_REQUIRED' });
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalidRequest();
  const data = input as Data;
  if (Object.keys(data).some(key => !['version', 'action', 'operationId', 'tenantId', 'status', 'expectedRevision'].includes(key)) ||
      data.version !== 1 || data.action !== 'setTenantStatus' ||
      typeof data.operationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.operationId) ||
      !isCursorDocumentId(data.tenantId) || !['active', 'paused', 'cancelled'].includes(String(data.status)) ||
      !(data.expectedRevision === null || (typeof data.expectedRevision === 'number' && Number.isSafeInteger(data.expectedRevision) && data.expectedRevision >= 0))) invalidRequest();
  const tenantId = data.tenantId as string;
  const nextStatus = data.status as 'active' | 'paused' | 'cancelled';
  const operationId = (data.operationId as string).toLowerCase();
  const operationRef = db.collection('mandatoActivation/v1/operations').doc(digest(JSON.stringify([uid, operationId])));
  const tenantRef = db.collection('tenants').doc(tenantId);
  const requestHash = digest(JSON.stringify([tenantId, nextStatus, data.expectedRevision]));
  try {
    return await db.runTransaction(async tx => {
      if (iamProof) await assertIamPlatformGrant(db, tx, uid, iamProof);
      else {
        const profile = (await tx.get(db.collection('users').doc(uid))).data();
        if (profile?.active !== true || profile.role !== 'admin' || profile.platformRole !== 'platform_admin' ||
            (profile.accessScope !== undefined && profile.accessScope !== 'full'))
          throw new HttpsError('permission-denied', 'A ação exige acesso de plataforma.', { reason: 'ACTION_FORBIDDEN' });
      }
      const [previous, tenantSnapshot] = await Promise.all([tx.get(operationRef), tx.get(tenantRef)]);
      if (previous.exists) {
        const saved = previous.data()!;
        if (saved.action !== 'setTenantStatus' || saved.requestHash !== requestHash)
          throw new HttpsError('aborted', 'Referência de operação reutilizada.', { reason: 'IDEMPOTENCY_CONFLICT' });
        return saved.result;
      }
      if (!tenantSnapshot.exists) throw new HttpsError('failed-precondition', 'Gabinete indisponível.', { reason: 'TENANT_UNAVAILABLE' });
      const tenant = tenantSnapshot.data()!;
      const currentStatus = tenant.status;
      const currentRevision = typeof tenant.revision === 'number' && Number.isSafeInteger(tenant.revision) && tenant.revision >= 0
        ? tenant.revision : null;
      if (!validStatus(currentStatus) || currentRevision !== data.expectedRevision)
        throw new HttpsError('aborted', 'A situação do gabinete mudou.', { reason: 'TENANT_STATUS_CONFLICT' });
      const validTransition = nextStatus === 'cancelled'
        ? ['onboarding', 'active', 'paused'].includes(currentStatus)
        : (currentStatus === 'active' && nextStatus === 'paused') || (currentStatus === 'paused' && nextStatus === 'active');
      if (!validTransition) throw new HttpsError('failed-precondition', 'Transição de estado indisponível.', { reason: 'TENANT_CANNOT_BE_CANCELLED' });
      if (currentRevision === Number.MAX_SAFE_INTEGER)
        throw new HttpsError('failed-precondition', 'Revisão indisponível.', { reason: 'POLICY_UNAVAILABLE' });
      const nextRevision = (currentRevision ?? 0) + 1;
      const at = FieldValue.serverTimestamp();
      let invitationRef: DocumentReference | undefined;
      let invitation: DocumentData | undefined;
      if (nextStatus === 'cancelled' && currentStatus === 'onboarding') {
        const pointerRef = db.collection('mandatoActivation/v1/tenantInvitations').doc(tenantId);
        const pointer = (await tx.get(pointerRef)).data();
        if (pointer && isCursorDocumentId(pointer.invitationId)) {
          invitationRef = db.collection('mandatoActivation/v1/invitations').doc(pointer.invitationId);
          invitation = (await tx.get(invitationRef)).data();
          if (!invitation || invitation.tenantId !== tenantId)
            throw new HttpsError('failed-precondition', 'Convite inconsistente.', { reason: 'POLICY_UNAVAILABLE' });
        }
      }
      const result = { version: 1, operationId, status: 'completed', resourceId: tenantId, revision: nextRevision };
      tx.update(tenantRef, { status: nextStatus, revision: nextRevision, updatedAt: at,
        ...(nextStatus === 'cancelled' ? { cancelledAt: at, cancelledByUid: uid } : {}) });
      if (invitationRef && invitation?.state === 'pending') {
        const inviteRevision = Number.isSafeInteger(invitation.revision) && invitation.revision >= 0 ? invitation.revision : 0;
        tx.update(invitationRef, { state: 'revoked', revision: inviteRevision + 1, revokedAt: at });
      }
      tx.create(operationRef, { action: 'setTenantStatus', requestHash, result, createdAt: at });
      tx.create(db.collection('mandatoPlatform/v1/audit').doc(operationRef.id), {
        action: 'setTenantStatus', tenantId, previousStatus: currentStatus, status: nextStatus,
        previousRevision: currentRevision, revision: nextRevision, actorHash: digest(uid), at,
      });
      return result;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('unavailable', 'Não foi possível alterar a situação do gabinete.', { reason: 'DEPENDENCY_UNAVAILABLE' });
  }
}

export interface MandatoPlatformTenantPage {
  items: Array<{ id: string; displayName: string; status: TenantStatus; revision: number | null }>;
  nextCursor: string | null;
}

interface LocalPlatformOptions {
  enabled?: boolean;
  cursorKey?: Uint8Array;
  iamProof?: IamPlatformProof;
}

export interface MandatoPlatformIdentityOption {
  source: 'camara' | 'senado';
  id: string;
  name: string;
  uf: string;
  party: string;
}

/** Returns a minimal official-identity catalog for the authorized platform console. */
export async function listMandatoPlatformIdentityCatalog(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  resolveCatalog: (source: 'camara' | 'senado') => Promise<{ rows: Array<Record<string, unknown>> }>,
  iamProof?: IamPlatformProof,
) {
  if (!uid || uid.includes('/'))
    throw new HttpsError('unauthenticated', 'Faça login para continuar.', { reason: 'AUTH_REQUIRED' });
  if (typeof input !== 'object' || input === null || Array.isArray(input)) invalidRequest();
  const data = input as Data;
  if (Object.keys(data).some(key => !['version', 'action', 'source'].includes(key)) ||
      data.version !== 1 || data.action !== 'listIdentityCatalog' ||
      (data.source !== 'camara' && data.source !== 'senado')) invalidRequest();
  if (iamProof) await db.runTransaction(tx => assertIamPlatformGrant(db, tx, uid, iamProof), {readOnly:true});
  else {
    const user = (await db.collection('users').doc(uid).get()).data();
    if (user?.active !== true || user.role !== 'admin' || user.platformRole !== 'platform_admin' ||
        (user.accessScope !== undefined && user.accessScope !== 'full'))
      throw new HttpsError('permission-denied', 'A consulta exige acesso de plataforma.', { reason: 'ACTION_FORBIDDEN' });
  }
  try {
    const result = await resolveCatalog(data.source);
    if (!result || !Array.isArray(result.rows)) throw new Error('Invalid official catalog.');
    const items: MandatoPlatformIdentityOption[] = result.rows.map(row => ({
      source: data.source as 'camara' | 'senado',
      id: typeof row.id === 'string' || typeof row.id === 'number' ? String(row.id) : '',
      name: typeof row.name === 'string' ? row.name.trim().slice(0, 160) : '',
      uf: typeof row.uf === 'string' ? row.uf.toLowerCase().slice(0, 2) : '',
      party: typeof row.party === 'string' ? row.party.trim().slice(0, 30) : '',
    }));
    if (items.some(item => !item.id || !item.name || !/^[a-z]{2}$/.test(item.uf)))
      throw new Error('Invalid official identity.');
    return { version: 1, source: data.source, items };
  } catch {
    throw new HttpsError('unavailable', 'Catálogo oficial indisponível.', { reason: 'OFFICIAL_IDENTITY_UNAVAILABLE' });
  }
}

function invalidRequest(): never {
  throw new HttpsError('invalid-argument', 'Parâmetros de listagem inválidos.', { reason: 'INVALID_REQUEST' });
}

function validStatus(value: unknown): value is TenantStatus {
  return tenantStatuses.some(status => status === value);
}

function parseRequest(value: unknown) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalidRequest();
  const data = value as Data;
  if (Object.keys(data).some(key => !['version', 'action', 'status', 'pageSize', 'cursor'].includes(key)) ||
      data.version !== 1 || data.action !== 'listTenants') invalidRequest();
  const { status, pageSize = 20, cursor } = data;
  if (status !== undefined && !validStatus(status)) invalidRequest();
  if (typeof pageSize !== 'number' || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) invalidRequest();
  if (cursor !== undefined && !isCursorToken(cursor)) invalidRequest();
  return { status, pageSize, cursor };
}

function displayName(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 160) : '';
}

/** Administrative projection used only by the authenticated platform Callable. */
export async function listMandatoPlatformTenants(
  db: Firestore, uid: string | undefined, input: unknown, options: LocalPlatformOptions = {},
): Promise<MandatoPlatformTenantPage> {
  const key = options.cursorKey;
  if (options.enabled !== true || !key || key.byteLength < 32)
    throw new HttpsError('failed-precondition', 'A listagem de plataforma está indisponível.',
      { reason: 'POLICY_UNAVAILABLE' });
  if (!uid || uid.includes('/'))
    throw new HttpsError('unauthenticated', 'Faça login para continuar.', { reason: 'AUTH_REQUIRED' });
  const { status, pageSize, cursor } = parseRequest(input);
  try {
    return await db.runTransaction(async tx => {
      if (options.iamProof) await assertIamPlatformGrant(db, tx, uid, options.iamProof);
      else {
        const profile = (await tx.get(db.collection('users').doc(uid))).data();
        if (profile?.active !== true || profile.role !== 'admin' || profile.platformRole !== 'platform_admin' ||
            (profile.accessScope !== undefined && profile.accessScope !== 'full'))
          throw new HttpsError('permission-denied', 'A listagem exige acesso de plataforma.', { reason: 'ACTION_FORBIDDEN' });
      }

      const tenants = db.collection('tenants');
      const cursorScope = ['mandatoPlatform.listTenants.v1', uid, status ?? null];
      let query = (status ? tenants.where('status', '==', status) : tenants.where('status', 'in', [...tenantStatuses]))
        .orderBy(FieldPath.documentId()).select('status', 'branding.displayName', 'clientName', 'revision');
      if (cursor) {
        const anchorId = decodeScopedCursor(cursor, key, cursorScope);
        if (!anchorId) invalidRequest();
        const anchorStatus: unknown = (await tx.get(tenants.doc(anchorId))).get('status');
        if (!validStatus(anchorStatus) || (status && anchorStatus !== status)) invalidRequest();
        query = query.startAfter(anchorId);
      }
      const snapshot = await tx.get(query.limit(pageSize + 1));
      const items = snapshot.docs.slice(0, pageSize).map(doc => {
        const { status: itemStatus, branding, clientName, revision } = doc.data();
        if (!isCursorDocumentId(doc.id) || !validStatus(itemStatus)) throw Error('Unexpected tenant record');
        return { id: doc.id, status: itemStatus,
          displayName: displayName(branding?.displayName) || displayName(clientName) || doc.id,
          revision: typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 0 ? revision : null };
      });
      const nextCursor = snapshot.size > pageSize ? encodeScopedCursor(items[items.length - 1].id, key, cursorScope) : null;
      return { items, nextCursor };
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('unavailable', 'Não foi possível listar os gabinetes neste momento.',
      { reason: 'DEPENDENCY_UNAVAILABLE' });
  }
}
