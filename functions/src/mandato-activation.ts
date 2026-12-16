import { createHash, createHmac, randomBytes } from 'node:crypto';
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { isCursorDocumentId } from './mandato-page-cursor';
import type { MyResultDefault } from './mandato-my-result-identity';

type Source = 'camara' | 'senado';
type Data = Record<string, unknown>;
export interface ActivationIdentity {
  source: Source;
  id: string;
  name: string;
  uf: string;
  party: string;
  myResultDefault?: MyResultDefault;
}
export interface ActivationOptions {
  enabled?: boolean;
  recipientKey?: Uint8Array;
  resolveIdentity(source: Source, id: string): Promise<ActivationIdentity | null>;
  now?: () => number;
}
interface ActivationActor { uid: string; email?: string; emailVerified?: boolean }
const root = 'mandatoActivation/v1';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const hour = 3_600_000;

function tenantIdBase(name: string, source: Source, id: string) {
  const slug = name.trim().replace(/^(?:dr\.?|dra\.?)\s+/i, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 112).replace(/-+$/g, '');
  return `${slug || `parlamentar-${source}-${id}`}-mandato`;
}

function fail(code: ConstructorParameters<typeof HttpsError>[0], reason: string): never {
  throw new HttpsError(code, 'Não foi possível concluir a operação de ativação.', { reason });
}

function strict(value: unknown, fields: string[]): Data {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !fields.includes(key))) fail('invalid-argument', 'INVALID_REQUEST');
  return value as Data;
}

function requestId(value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value)) fail('invalid-argument', 'INVALID_REQUEST');
  return value.toLowerCase();
}

function canonicalEmail(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;
}

function recipientHash(key: Uint8Array, email: string) {
  return createHmac('sha256', key).update(JSON.stringify(['mandatoActivation.recipient.v1', email])).digest('hex');
}

function tokenHash(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) fail('invalid-argument', 'INVALID_REQUEST');
  return digest(value);
}

function state(invite: Data, now: number) {
  if (invite.state === 'pending' && typeof invite.expiresAt === 'number' && invite.expiresAt > now) return 'pending';
  if (invite.state === 'accepted' || invite.state === 'revoked') return invite.state;
  return 'expired';
}

function authorizePlatform(profile: Data | undefined) {
  if (profile?.active !== true || profile.role !== 'admin' || profile.platformRole !== 'platform_admin' ||
      (profile.accessScope !== undefined && profile.accessScope !== 'full'))
    fail('permission-denied', 'ACTION_FORBIDDEN');
}

function operationResult(operation: Data, operationId: string) {
  const result = operation.result as Data | undefined;
  if (!result || result.version !== 1 || result.operationId !== operationId ||
      result.status !== 'completed' || !isCursorDocumentId(result.resourceId) ||
      typeof result.revision !== 'number' || !Number.isSafeInteger(result.revision) || result.revision < 0)
    fail('failed-precondition', 'POLICY_UNAVAILABLE');
  const base = { version: 1, operationId, status: 'completed', resourceId: result.resourceId, revision: result.revision };
  if (operation.action === 'createActivation' || operation.action === 'reissueActivation') {
    if (!isCursorDocumentId(result.invitationId) || result.invitationId !== operation.invitationId ||
        typeof result.expiresAt !== 'string' || !Number.isFinite(Date.parse(result.expiresAt)))
      fail('failed-precondition', 'POLICY_UNAVAILABLE');
    return { ...base, invitationId: result.invitationId, expiresAt: result.expiresAt };
  }
  return base;
}

export async function handleMandatoActivation(
  db: Firestore, actor: ActivationActor | undefined, input: unknown, options: ActivationOptions,
) {
  const key = options.recipientKey;
  if (!options.enabled || !key || key.byteLength < 32) fail('failed-precondition', 'POLICY_UNAVAILABLE');
  const request = strict(input, ['version', 'action', 'operationId', 'identity', 'recipient', 'expiresInHours', 'invitationId', 'expectedRevision', 'token', 'tenantId']);
  if (request.version !== 1) fail('invalid-argument', 'INVALID_REQUEST');
  const { action } = request;
  const now = options.now ?? Date.now;
  const invitations = db.collection(`${root}/invitations`);
  const tokens = db.collection(`${root}/tokens`);
  const operations = db.collection(`${root}/operations`);
  const audit = db.collection(`${root}/audit`);
  const tenantInvitations = db.collection(`${root}/tenantInvitations`);
  const users = db.collection('users');
  const tenants = db.collection('tenants');

  async function findByToken(tx: Transaction, hash: string) {
    const index = (await tx.get(tokens.doc(hash))).data();
    if (!isCursorDocumentId(index?.invitationId)) fail('failed-precondition', 'INVITATION_UNAVAILABLE');
    const ref = invitations.doc(index.invitationId);
    const invite = (await tx.get(ref)).data();
    if (!invite || invite.tokenHash !== hash) fail('failed-precondition', 'INVITATION_UNAVAILABLE');
    return { ref, invite };
  }

  try {
    if (action === 'inspect') {
      strict(input, ['version', 'action', 'token']);
      const hash = tokenHash(request.token);
      return await db.runTransaction(async tx => {
        try {
          const { invite } = await findByToken(tx, hash);
          return { kind: 'activation', state: state(invite, now()) === 'pending' ? 'available' : 'unavailable' };
        } catch (error) {
          if (!(error instanceof HttpsError) || (error.details as Data)?.reason !== 'INVITATION_UNAVAILABLE') throw error;
          return { kind: 'activation', state: 'unavailable' };
        }
      });
    }
    if (!actor || !isCursorDocumentId(actor.uid)) fail('unauthenticated', 'AUTH_REQUIRED');
    const uid = actor.uid;
    if (action === 'getTenantActivation') {
      strict(input, ['version', 'action', 'tenantId']);
      const tenantId = request.tenantId;
      if (!isCursorDocumentId(tenantId)) fail('invalid-argument', 'INVALID_REQUEST');
      return await db.runTransaction(async tx => {
        authorizePlatform((await tx.get(users.doc(uid))).data());
        const tenant = await tx.get(tenants.doc(tenantId));
        if (!tenant.exists) fail('failed-precondition', 'TENANT_UNAVAILABLE');
        const current = (await tx.get(tenantInvitations.doc(tenantId))).data();
        if (!current) return { tenantId, invitation: null };
        if (!isCursorDocumentId(current.invitationId)) fail('failed-precondition', 'POLICY_UNAVAILABLE');
        const invite = (await tx.get(invitations.doc(current.invitationId))).data();
        if (!invite || invite.tenantId !== tenantId || !Number.isSafeInteger(invite.revision) ||
            !Number.isSafeInteger(invite.expiresAt)) fail('failed-precondition', 'POLICY_UNAVAILABLE');
        return { tenantId, invitation: { id: current.invitationId, state: state(invite, now()),
          expiresAt: new Date(invite.expiresAt).toISOString(), revision: invite.revision } };
      });
    }
    const operationId = requestId(request.operationId);
    const operationRef = operations.doc(digest(JSON.stringify([uid, operationId])));

    if (action === 'accept') {
      strict(input, ['version', 'action', 'operationId', 'token']);
      const email = canonicalEmail(actor.email);
      if (!email || actor.emailVerified !== true) fail('permission-denied', 'INVITATION_IDENTITY_MISMATCH');
      const hash = tokenHash(request.token);
      return await db.runTransaction(async tx => {
        const { ref, invite } = await findByToken(tx, hash);
        if (invite.recipientHash !== recipientHash(key, email)) fail('permission-denied', 'INVITATION_IDENTITY_MISMATCH');
        if (!isCursorDocumentId(invite.tenantId)) fail('failed-precondition', 'INVITATION_UNAVAILABLE');
        const existing = (await tx.get(operationRef)).data();
        if (existing) {
          if (existing.action !== action || existing.invitationId !== ref.id) fail('aborted', 'IDEMPOTENCY_CONFLICT');
          return operationResult(existing, operationId);
        }
        if (state(invite, now()) !== 'pending') fail('failed-precondition', 'INVITATION_UNAVAILABLE');
        const tenant = (await tx.get(tenants.doc(invite.tenantId))).data();
        const user = (await tx.get(users.doc(uid))).data();
        const bindingRef = db.collection(`${root}/bindings`).doc(uid);
        const binding = await tx.get(bindingRef);
        if (tenant?.status !== 'onboarding' || tenant.ownerUserId ||
            !Number.isSafeInteger(tenant.revision) || tenant.revision < 0 || tenant.revision >= Number.MAX_SAFE_INTEGER)
          fail('failed-precondition', 'INVITATION_UNAVAILABLE');
        if (binding.exists || (user && (user.active !== true || user.tenantId !== invite.tenantId)))
          fail('failed-precondition', 'IDENTITY_ALREADY_BOUND');

        const result = { version: 1, operationId, status: 'completed', resourceId: invite.tenantId, revision: tenant.revision + 1 };
        const at = FieldValue.serverTimestamp();
        tx.create(bindingRef, { tenantId: invite.tenantId, invitationId: ref.id, status: 'onboarding', createdAt: at });
        tx.update(tenants.doc(invite.tenantId), { ownerUserId: uid, revision: result.revision, updatedAt: at });
        tx.update(ref, { state: 'accepted', revision: 1, acceptedAt: at });
        tx.create(operationRef, { action, invitationId: ref.id, result, createdAt: at });
        tx.create(audit.doc(operationRef.id), { action, tenantId: invite.tenantId, invitationId: ref.id,
          actorHash: digest(uid), at });
        return result;
      });
    }

    if (action === 'createActivation') {
      strict(input, ['version', 'action', 'operationId', 'identity', 'recipient', 'expiresInHours']);
      const selection = strict(request.identity, ['source', 'id']);
      const { source, id } = selection;
      const email = canonicalEmail(request.recipient);
      const expires = request.expiresInHours ?? 48;
      if ((source !== 'camara' && source !== 'senado') || typeof id !== 'string' ||
          !/^[1-9][0-9]{0,8}$/.test(id) || !email || typeof expires !== 'number' ||
          !Number.isInteger(expires) || expires < 1 || expires > 168) fail('invalid-argument', 'INVALID_REQUEST');
      const recipient = recipientHash(key, email);
      const requestHash = digest(JSON.stringify([source, id, recipient, expires]));
      const previous = await db.runTransaction(async tx => {
        authorizePlatform((await tx.get(users.doc(uid))).data());
        return (await tx.get(operationRef)).data();
      });
      if (previous) {
        if (previous.action !== action || previous.requestHash !== requestHash) fail('aborted', 'IDEMPOTENCY_CONFLICT');
        return operationResult(previous, operationId);
      }
      const identity = await options.resolveIdentity(source, id);
      if (!identity || identity.source !== source || identity.id !== id ||
          typeof identity.name !== 'string' || !identity.name.trim() || identity.name.length > 160 ||
          typeof identity.uf !== 'string' || !/^[a-z]{2}$/i.test(identity.uf) ||
          typeof identity.party !== 'string' || identity.party.length > 30)
        fail('failed-precondition', 'OFFICIAL_IDENTITY_UNAVAILABLE');
      const identityRef = db.collection(`${root}/identities`).doc(digest(JSON.stringify([source, id])));
      const inviteRef = invitations.doc();
      const token = randomBytes(32).toString('base64url');
      const hash = digest(token);
      return await db.runTransaction(async tx => {
        authorizePlatform((await tx.get(users.doc(uid))).data());
        const existing = (await tx.get(operationRef)).data();
        if (existing) {
          if (existing.action !== action || existing.requestHash !== requestHash) fail('aborted', 'IDEMPOTENCY_CONFLICT');
          return operationResult(existing, operationId);
        }
        const claim = await tx.get(identityRef);
        const previousTenantId = claim.data()?.tenantId;
        const previousTenant = isCursorDocumentId(previousTenantId)
          ? (await tx.get(tenants.doc(previousTenantId))).data()
          : undefined;
        const legacy = await tx.get(tenants.where('parliamentarian.source', '==', source)
          .where('parliamentarian.id', 'in', [id, Number(id)]));
        if ((claim.exists && previousTenant?.status !== 'cancelled') ||
            legacy.docs.some(doc => doc.id !== previousTenantId && doc.get('status') !== 'cancelled') ||
            legacy.docs.some(doc => doc.id === previousTenantId && doc.get('status') !== 'cancelled'))
          fail('already-exists', 'OFFICIAL_IDENTITY_ALREADY_BOUND');
        const baseId = tenantIdBase(identity.name, source, id);
        let tenantRef: DocumentReference | undefined;
        for (let suffix = 1; suffix <= 100; suffix++) {
          const candidateId = suffix === 1 ? baseId : `${baseId}-${suffix}`;
          const candidateRef = tenants.doc(candidateId);
          if (!(await tx.get(candidateRef)).exists) {
            tenantRef = candidateRef;
            break;
          }
        }
        if (!tenantRef) fail('resource-exhausted', 'TENANT_ID_UNAVAILABLE');
        const createdAt = now();
        const expiresAt = createdAt + expires * hour;
        const result = { version: 1, operationId, status: 'completed', resourceId: tenantRef.id,
          revision: 0, invitationId: inviteRef.id, expiresAt: new Date(expiresAt).toISOString() };
        const at = FieldValue.serverTimestamp();
        tx.create(tenantRef, { status: 'onboarding', systemMode: 'mandate', revision: 0, clientName: identity.name,
          parliamentarian: { source, id, name: identity.name, uf: identity.uf.toLowerCase(), party: identity.party,
            officeCode: source === 'camara' ? '6' : '5' },
          identityVerifiedAt: at, createdAt: at, updatedAt: at });
        if (claim.exists) tx.update(identityRef, { tenantId: tenantRef.id, previousTenantId, updatedAt: at });
        else tx.create(identityRef, { tenantId: tenantRef.id, createdAt: at });
        tx.create(inviteRef, { tenantId: tenantRef.id, issuerUid: uid, state: 'pending', revision: 0,
          tokenHash: hash, recipientHash: recipient, expiresAt, createdAt: at });
        tx.create(tenantInvitations.doc(tenantRef.id), { invitationId: inviteRef.id });
        tx.create(tokens.doc(hash), { invitationId: inviteRef.id });
        tx.create(operationRef, { action, requestHash, invitationId: inviteRef.id, result, createdAt: at });
        tx.create(audit.doc(operationRef.id), { action, tenantId: tenantRef.id, invitationId: inviteRef.id,
          actorHash: digest(uid), at });
        return { ...result, token };
      });
    }

    if (action === 'revokeInvitation' || action === 'reissueActivation' || action === 'inspectOperation') {
      const reissue = action === 'reissueActivation';
      strict(input, action === 'inspectOperation' ? ['version', 'action', 'operationId']
        : ['version', 'action', 'invitationId', 'operationId', 'expectedRevision', ...(reissue ? ['expiresInHours'] : [])]);
      const replacement = reissue ? invitations.doc() : undefined;
      const token = reissue ? randomBytes(32).toString('base64url') : undefined;
      return await db.runTransaction(async tx => {
        authorizePlatform((await tx.get(users.doc(uid))).data());
        const existing = (await tx.get(operationRef)).data();
        if (action === 'inspectOperation') {
          if (!existing || !['createActivation', 'reissueActivation', 'revokeInvitation', 'setTenantStatus'].includes(existing.action))
            return { version: 1, operationId, status: 'unknown' };
          if (existing.action === 'setTenantStatus') return operationResult(existing, operationId);
          const invite = (await tx.get(invitations.doc(existing.invitationId))).data();
          if (!invite) fail('failed-precondition', 'INVITATION_UNAVAILABLE');
          return { ...operationResult(existing, operationId), invitationState: state(invite, now()) };
        }
        const { invitationId, expectedRevision, expiresInHours = 48 } = request;
        if (!isCursorDocumentId(invitationId) || typeof expectedRevision !== 'number' ||
            !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= Number.MAX_SAFE_INTEGER ||
            (reissue && (typeof expiresInHours !== 'number' || !Number.isInteger(expiresInHours) ||
              expiresInHours < 1 || expiresInHours > 168)))
          fail('invalid-argument', 'INVALID_REQUEST');
        const requestHash = digest(JSON.stringify([invitationId, expectedRevision, ...(reissue ? [expiresInHours] : [])]));
        if (existing) {
          if (existing.action !== action || existing.requestHash !== requestHash) fail('aborted', 'IDEMPOTENCY_CONFLICT');
          return operationResult(existing, operationId);
        }
        const ref = invitations.doc(invitationId);
        const invite = (await tx.get(ref)).data();
        if (!invite || !isCursorDocumentId(invite.tenantId) ||
            (reissue ? invite.state === 'accepted' || Boolean(invite.replacedBy) : state(invite, now()) !== 'pending'))
          fail('failed-precondition', 'INVITATION_UNAVAILABLE');
        if (invite.revision !== expectedRevision) fail('aborted', 'REVISION_CONFLICT');
        const at = FieldValue.serverTimestamp();
        if (replacement && token) {
          const tenant = (await tx.get(tenants.doc(invite.tenantId))).data();
          const pointer = tenantInvitations.doc(invite.tenantId);
          const current = (await tx.get(pointer)).data();
          if (tenant?.status !== 'onboarding' || tenant.ownerUserId || typeof invite.recipientHash !== 'string' ||
              current?.invitationId !== invitationId)
            fail('failed-precondition', 'INVITATION_UNAVAILABLE');
          const expiresAt = now() + Number(expiresInHours) * hour;
          const hash = digest(token);
          const result = { version: 1, operationId, status: 'completed', resourceId: invite.tenantId,
            revision: 0, invitationId: replacement.id, expiresAt: new Date(expiresAt).toISOString() };
          tx.update(ref, { state: 'revoked', revision: expectedRevision + 1, replacedBy: replacement.id, revokedAt: at });
          tx.create(replacement, { tenantId: invite.tenantId, issuerUid: uid, state: 'pending', revision: 0,
            tokenHash: hash, recipientHash: invite.recipientHash, expiresAt, createdAt: at });
          tx.create(tokens.doc(hash), { invitationId: replacement.id });
          tx.update(pointer, { invitationId: replacement.id });
          tx.create(operationRef, { action, requestHash, invitationId: replacement.id, result, createdAt: at });
          tx.create(audit.doc(operationRef.id), { action, tenantId: invite.tenantId, invitationId: replacement.id, actorHash: digest(uid), at });
          return { ...result, token };
        }
        const result = { version: 1, operationId, status: 'completed', resourceId: invitationId, revision: expectedRevision + 1 };
        tx.update(ref, { state: 'revoked', revision: result.revision, revokedAt: at });
        tx.create(operationRef, { action, requestHash, invitationId, result, createdAt: at });
        tx.create(audit.doc(operationRef.id), { action, tenantId: invite.tenantId, invitationId, actorHash: digest(uid), at });
        return result;
      });
    }
    fail('invalid-argument', 'INVALID_REQUEST');
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    fail('unavailable', 'DEPENDENCY_UNAVAILABLE');
  }
}
