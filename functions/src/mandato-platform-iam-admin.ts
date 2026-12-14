import { createHash } from 'node:crypto';
import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { PlatformIamPrincipal } from './mandato-platform-iam';
import { listProjectIamMembers, updateProjectIam, type ProjectIamDependencies } from './mandato-project-iam';

export interface IamActor { uid: string; email?: string; emailVerified?: boolean }
export interface IamAccount { uid: string; email?: string; emailVerified: boolean; disabled: boolean; googleSubject?: string }
export interface IamAdminDependencies {
  principals(): Promise<PlatformIamPrincipal[]>;
  account(uid: string): Promise<IamAccount>;
}
const deny = () => { throw new HttpsError('permission-denied', 'Ação administrativa não autorizada.'); };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const normal = (email: string | undefined) => email?.trim().toLowerCase() || '';
const isUid = (uid: string) => typeof uid === 'string' && uid.length > 0 && uid.length <= 128 && !uid.includes('/');

/** Verify both the fresh Firebase account and the fresh direct IAM grant. */
export async function resolveIamIdentity(actor: IamActor, dependencies: IamAdminDependencies) {
  if (!actor || !isUid(actor.uid) || actor.emailVerified !== true || !normal(actor.email)) return deny();
  const [account, principals] = await Promise.all([dependencies.account(actor.uid), dependencies.principals()]);
  const email = normal(actor.email);
  if (account.uid !== actor.uid || account.disabled || !account.emailVerified || normal(account.email) !== email) return deny();
  const principal = principals.find(p => p.email === email);
  if (!principal) return deny();
  return { uid: actor.uid, email, role: principal.role, googleSubject: account.googleSubject };
}

/** Creates one bootstrap reservation; does not overwrite any existing user or cabinet. */
export async function bootstrapIamOwner(db: Firestore, actor: IamActor, dependencies: IamAdminDependencies) {
  const identity = await resolveIamIdentity(actor, dependencies);
  if (identity.role !== 'owner') return deny();
  const marker = db.doc('mandatoPlatformIam/v1');
  const grant = db.doc(`mandatoPlatformIam/v1/grants/${identity.uid}`);
  return db.runTransaction(async tx => {
    const [existing, prior] = await tx.getAll(marker, grant);
    const [cabinetUser, cabinetBinding] = await tx.getAll(db.doc(`users/${identity.uid}`),
      db.doc(`mandatoActivation/v1/bindings/${identity.uid}`));
    if (cabinetUser.get('tenantId') || cabinetBinding.exists) return deny();
    if (existing.exists) {
      if (existing.get('bootstrapUid') === identity.uid && prior.get('active') === true && prior.get('emailHash') === hash(identity.email))
        return { version: 1, status: 'completed', uid: identity.uid };
      throw new HttpsError('failed-precondition', 'Bootstrap já inicializado.');
    }
    const at = FieldValue.serverTimestamp();
    tx.create(marker, { version: 1, bootstrapUid: identity.uid, createdAt: at });
    tx.create(grant, { uid: identity.uid, emailHash: hash(identity.email), active: true, createdAt: at, createdBy: identity.uid });
    tx.create(db.collection('mandatoPlatformIam/v1/audit').doc(), { action: 'bootstrap', actorHash: hash(identity.uid), targetHash: hash(identity.uid), at });
    return { version: 1, status: 'completed', uid: identity.uid };
  });
}

export interface IamPlatformProof { readonly uid: string; readonly emailHash: string }
const issuedProofs = new WeakSet<object>();
/** The proof can only be created by the server after fresh IAM and Auth verification. */
export async function createIamPlatformProof(db: Firestore, actor: IamActor, dependencies: IamAdminDependencies): Promise<IamPlatformProof> {
  const identity = await requireIamPlatformAdmin(db, actor, dependencies);
  const proof = Object.freeze({ uid: identity.uid, emailHash: hash(identity.email) });
  issuedProofs.add(proof);
  return proof;
}
export async function assertIamPlatformGrant(db: Firestore, tx: Transaction, uid: string, proof: IamPlatformProof) {
  if (!issuedProofs.has(proof) || proof.uid !== uid) return deny();
  const grant = await tx.get(db.doc(`mandatoPlatformIam/v1/grants/${uid}`));
  if (grant.get('active') !== true || grant.get('emailHash') !== proof.emailHash) return deny();
}

/** Grant is independent of `users/{uid}` and is effective only while IAM remains eligible. */
export async function requireIamPlatformAdmin(db: Firestore, actor: IamActor, dependencies: IamAdminDependencies) {
  const identity = await resolveIamIdentity(actor, dependencies);
  const [grant, cabinetUser, cabinetBinding] = await db.getAll(
    db.doc(`mandatoPlatformIam/v1/grants/${identity.uid}`), db.doc(`users/${identity.uid}`),
    db.doc(`mandatoActivation/v1/bindings/${identity.uid}`));
  if (cabinetUser.get('tenantId') || cabinetBinding.exists) return deny();
  if (!grant.exists || grant.get('active') !== true || grant.get('emailHash') !== hash(identity.email)) return deny();
  return identity;
}

export async function activateIamPlatformAdmin(db: Firestore, actor: IamActor, targetUid: string, dependencies: IamAdminDependencies) {
  if (!isUid(targetUid)) throw new HttpsError('invalid-argument', 'Conta inválida.');
  const issuer = await requireIamPlatformAdmin(db, actor, dependencies);
  const target = await dependencies.account(targetUid);
  const targetIdentity = await resolveIamIdentity({ uid: target.uid, email: target.email, emailVerified: target.emailVerified }, dependencies);
  return db.runTransaction(async tx => {
    const issuerGrant = db.doc(`mandatoPlatformIam/v1/grants/${issuer.uid}`);
    const targetGrant = db.doc(`mandatoPlatformIam/v1/grants/${targetIdentity.uid}`);
    const [source, existing, cabinetUser, cabinetBinding] = await tx.getAll(issuerGrant, targetGrant,
      db.doc(`users/${targetIdentity.uid}`), db.doc(`mandatoActivation/v1/bindings/${targetIdentity.uid}`));
    if (source.get('active') !== true || source.get('emailHash') !== hash(issuer.email)) return deny();
    if (cabinetUser.get('tenantId') || cabinetBinding.exists) return deny();
    if (existing.exists && existing.get('active') === true && existing.get('emailHash') === hash(targetIdentity.email))
      return { version: 1, status: 'completed', uid: targetIdentity.uid };
    const at = FieldValue.serverTimestamp();
    tx.set(targetGrant, { uid: targetIdentity.uid, emailHash: hash(targetIdentity.email), active: true, updatedAt: at, updatedBy: issuer.uid }, { merge: true });
    tx.create(db.collection('mandatoPlatformIam/v1/audit').doc(), { action: 'activate', actorHash: hash(issuer.uid), targetHash: hash(targetIdentity.uid), at });
    return { version: 1, status: 'completed', uid: targetIdentity.uid };
  });
}

export interface IamDirectoryDependencies extends IamAdminDependencies {
  accountByEmail(email: string): Promise<IamAccount | null>;
  projectIam?: ProjectIamDependencies;
}

function grantRevision(grant: { updateTime?: FirebaseFirestore.Timestamp }) {
  return grant.updateTime ? `${grant.updateTime.seconds}:${grant.updateTime.nanoseconds}` : null;
}

async function revokePlatformIamAdmin(db: Firestore, actor: IamActor, deps: IamAdminDependencies, input: Record<string, unknown>) {
  if (typeof input.targetUid !== 'string' || !isUid(input.targetUid) ||
      typeof input.revision !== 'string' || !/^\d{1,12}:\d{1,9}$/.test(input.revision)) {
    throw new HttpsError('invalid-argument', 'Conta ou revisão inválida.');
  }
  const issuer = await requireIamPlatformAdmin(db, actor, deps);
  if (issuer.role !== 'owner' || input.targetUid === issuer.uid) return deny();
  const target = db.doc(`mandatoPlatformIam/v1/grants/${input.targetUid}`);
  return db.runTransaction(async tx => {
    const [source, grant] = await tx.getAll(db.doc(`mandatoPlatformIam/v1/grants/${issuer.uid}`), target);
    if (source.get('active') !== true || source.get('emailHash') !== hash(issuer.email)) return deny();
    if (grant.get('active') !== true || grantRevision(grant) !== input.revision) {
      throw new HttpsError('aborted', 'O acesso global mudou. Atualize os candidatos antes de confirmar.');
    }
    const at = FieldValue.serverTimestamp();
    tx.update(target, { active: false, updatedAt: at, updatedBy: issuer.uid });
    tx.create(db.collection('mandatoPlatformIam/v1/audit').doc(), {
      action: 'revoke_admin', actorHash: hash(issuer.uid), targetHash: hash(target.id), at,
    });
    return { version: 1, status: 'completed' };
  });
}

const actionFields = new Map<string, string[]>([
  ['activate', ['targetUid']],
  ['revokeAdmin', ['targetUid', 'revision']],
  ['listProjectMembers', []],
  ['removeProjectMember', ['email', 'revision', 'googleAccessToken']],
  ['replaceProjectRole', ['email', 'revision', 'googleAccessToken', 'fromRole', 'toRole']],
]);

/** Callable domain adapter. The caller must supply a server-bound project and current Auth token. */
export async function handleIamPlatformAdministration(
  db: Firestore,
  actor: IamActor,
  input: unknown,
  dependencies: IamDirectoryDependencies,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new HttpsError('invalid-argument', 'Operação inválida.');
  const q = input as Record<string, unknown>;
  if (q.version !== 1 || typeof q.action !== 'string')
    throw new HttpsError('invalid-argument', 'Operação inválida.');
  const allowed = ['version', 'action', ...(actionFields.get(q.action) ?? [])];
  if (Object.keys(q).some(key => !allowed.includes(key)))
    throw new HttpsError('invalid-argument', 'Operação inválida.');
  if (q.action === 'bootstrap') return bootstrapIamOwner(db, actor, dependencies);
  if (q.action === 'activate') {
    if (typeof q.targetUid !== 'string') throw new HttpsError('invalid-argument', 'Conta inválida.');
    return activateIamPlatformAdmin(db, actor, q.targetUid, dependencies);
  }
  if (q.action === 'revokeAdmin') return revokePlatformIamAdmin(db, actor, dependencies, q);
  if (q.action === 'listProjectMembers' || q.action === 'replaceProjectRole' || q.action === 'removeProjectMember') {
    const owner = await requireIamPlatformAdmin(db, actor, dependencies);
    if (owner.role !== 'owner') return deny();
    const projectIam = dependencies.projectIam;
    if (!projectIam) throw new HttpsError('failed-precondition', 'Gestão do projeto IAM indisponível.');
    if (q.action === 'replaceProjectRole' && ['roles/owner', 'roles/firebase.admin'].includes(String(q.toRole))) {
      const target = await dependencies.accountByEmail(String(q.email));
      if (target) {
        const [cabinetUser, cabinetBinding] = await db.getAll(db.doc(`users/${target.uid}`),
          db.doc(`mandatoActivation/v1/bindings/${target.uid}`));
        if (cabinetUser.get('tenantId') || cabinetBinding.exists) return deny();
      }
    }
    return q.action === 'listProjectMembers'
      ? listProjectIamMembers(projectIam, owner.email)
      : updateProjectIam({
        ...projectIam,
        async write(token, policy) {
          const current = await requireIamPlatformAdmin(db, actor, dependencies);
          if (current.role !== 'owner' || current.email !== owner.email || current.googleSubject !== owner.googleSubject) return deny();
          await projectIam.write(token, policy);
        },
      }, owner, q);
  }
  if (q.action !== 'listCandidates') throw new HttpsError('invalid-argument', 'Operação inválida.');
  const operator = await requireIamPlatformAdmin(db, actor, dependencies);
  const principals = await dependencies.principals();
  if (principals.length > 100) throw new HttpsError('resource-exhausted', 'Limite de candidatos excedido.');
  const items = [];
  for (const principal of principals) {
    const account = await dependencies.accountByEmail(principal.email);
    if (!account) {
      items.push({ email: principal.email, role: principal.role, state: 'auth_missing' });
      continue;
    }
    if (!isUid(account.uid) || normal(account.email) !== principal.email)
      throw new HttpsError('unavailable', 'Diretório de identidades inconsistente.');
    const [grant, cabinetUser, cabinetBinding] = await db.getAll(
      db.doc(`mandatoPlatformIam/v1/grants/${account.uid}`), db.doc(`users/${account.uid}`),
      db.doc(`mandatoActivation/v1/bindings/${account.uid}`));
    const cabinetBound = Boolean(cabinetUser.get('tenantId') || cabinetBinding.exists);
    items.push({ uid: account.uid, email: principal.email, role: principal.role,
      state: cabinetBound ? 'cabinet_bound' : account.disabled ? 'auth_disabled' : !account.emailVerified ? 'email_unverified' :
        grant.get('active') === true && grant.get('emailHash') === hash(principal.email) ? 'active' : 'eligible',
      ...(operator.role === 'owner' && account.uid !== operator.uid && grant.get('active') === true &&
        grant.get('emailHash') === hash(principal.email) ? { revocationRevision: grantRevision(grant) } : {}),
    });
  }
  return { version: 1, canManageProjectIam: operator.role === 'owner', items };
}
