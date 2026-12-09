import { createHash } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { FieldPath, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { decodeScopedCursor, encodeScopedCursor, isCursorDocumentId, isCursorToken } from './mandato-page-cursor';
import {
  MandatoPolicyError, resolveMandatoPolicy, assertMandatoAction, assertMandatoGovernanceReady, readMandatoPolicyFields,
  listAssignableMandatoProfiles, planMandatoProfileAssignment, validateMandatoAssignmentRequest,
  MANDATO_PROFILES, MANDATO_POLICY_VERSION, type MandatoProfileId, type MandatoPermission,
} from './mandato-policy';

type Data = Record<string, unknown>;
interface MemberQuery {
  tenantId: string;
  active?: boolean;
  after?: string;
  limit: number;
}
export interface MandatoTeamTransaction {
  get(path: string): Promise<Data | undefined>;
  findMembers(query: MemberQuery): Promise<Array<{ uid: string; data: Data }>>;
  create(path: string, data: Data): void;
  update(path: string, data: Data): void;
}
export interface MandatoTeamStore {
  transact<T>(run: (tx: MandatoTeamTransaction) => Promise<T>): Promise<T>;
  timestamp(): unknown;
}
export interface MandatoTeamResult {
  version: 1;
  operationId: string;
  status: 'completed';
  resourceId: string;
  revision: number;
}
export interface MandatoInspectionRequest {
  version: 1;
  action: 'inspectOperation';
  operationId: string;
}
export type MandatoInspectionResult = MandatoTeamResult | {
  version: 1;
  operationId: string;
  /** No confirmed receipt at this read; never permission to resend a mutation. */
  status: 'unknown';
};
export interface MandatoAssignableProfilesRequest {
  version: 1;
  action: 'listAssignableProfiles';
}
export interface MandatoAssignableProfilesResult {
  version: 1;
  policyVersion: 1;
  items: Array<{
    id: MandatoProfileId;
    label: string;
    description: string;
    grants: MandatoPermission[];
  }>;
}
export interface MandatoTeamMember {
  uid: string;
  displayName: string;
  active: boolean;
  profileIds: MandatoProfileId[];
  revision: number;
}
export interface MandatoTeamMemberPage {
  items: MandatoTeamMember[];
  nextCursor: string | null;
}
const profilePresentation: Record<MandatoProfileId, { label: string; description: string }> = {
  gestor_gabinete: { label: 'Gestor do gabinete', description: 'Equipe, onboarding e configuração de integrações do gabinete.' },
  assessor_orcamento: { label: 'Assessoria de orçamento', description: 'Consulta de emendas, registros do gabinete e exportação de relatórios de orçamento.' },
  assessor_legislativo: { label: 'Assessoria legislativa', description: 'Consulta de proposições, minutas e monitoramento legislativo.' },
  articulacao_territorial: { label: 'Articulação territorial', description: 'Lideranças e eventos do gabinete.' },
  recepcao: { label: 'Recepção', description: 'Projeção mínima de recepção e criação de atendimentos.' },
  comunicacao: { label: 'Comunicação', description: 'Segmentos e disparos sujeitos à autorização de comunicação.' },
};
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const operationUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function policyUnavailable(): never { throw new MandatoPolicyError('POLICY_UNAVAILABLE'); }
function assertActorUid(uid: string | undefined): asserts uid is string {
  if (!isCursorDocumentId(uid)) throw new MandatoPolicyError('AUTH_REQUIRED');
}

async function readTeamContext(uid: string, action: MandatoPermission, tx: MandatoTeamTransaction) {
  const actorProfile = await tx.get(`users/${uid}`);
  const tenantId = actorProfile?.tenantId;
  if (!isCursorDocumentId(tenantId)) throw new MandatoPolicyError('ACTION_FORBIDDEN');
  const tenant = await tx.get(`tenants/${tenantId}`);
  const actor = resolveMandatoPolicy(uid, actorProfile, tenantId, tenant);
  assertMandatoAction(actor, action, tenantId);
  const root = `mandatoGovernance/${tenantId}`;
  const guard = await tx.get(root);
  // Backend-only migration gate; never create/activate it from this service.
  assertMandatoGovernanceReady(guard);
  return { actor, tenantId, tenant, root, guard };
}

function receipt(existing: Data, uid: string, tenantId: string, operationId: string): MandatoTeamResult {
  const result = existing.result as MandatoTeamResult | undefined;
  if (existing.actorUid !== uid || existing.tenantId !== tenantId || !result || result.version !== 1 ||
      result.operationId !== operationId || result.status !== 'completed' ||
      typeof result.resourceId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(result.resourceId) ||
      !Number.isSafeInteger(result.revision) || result.revision < 1) policyUnavailable();
  // Persisted records can evolve without widening this public DTO.
  return { version: 1, operationId: result.operationId, status: 'completed',
    resourceId: result.resourceId, revision: result.revision };
}

/** Server-only service. No exported deployed Callable or legacy migration in this slice. */
export async function assignMandatoProfiles(
  uid: string | undefined, input: unknown, store: MandatoTeamStore,
): Promise<MandatoTeamResult> {
  assertActorUid(uid);
  const request = validateMandatoAssignmentRequest(input);
  return store.transact(async tx => {
    const { actor, tenantId, tenant, root, guard } = await readTeamContext(uid, 'gabinete.perfis.assign', tx);
    if (request.uid === uid) throw new MandatoPolicyError('SELF_ESCALATION');
    const targetProfile = await tx.get(`users/${request.uid}`);
    const target = resolveMandatoPolicy(request.uid, targetProfile, tenantId, tenant);
    if (request.profileIds.some(p => !listAssignableMandatoProfiles(actor).includes(p))) throw new MandatoPolicyError('ACTION_FORBIDDEN');
    const key = digest(JSON.stringify([uid, request.operationId]));
    const operationPath = `${root}/operations/${key}`;
    const auditPath = `${root}/audit/${key}`;
    const requestHash = digest(JSON.stringify(request));
    const existing = await tx.get(operationPath);
    if (existing) {
      if (existing.requestHash !== requestHash) throw new MandatoPolicyError('IDEMPOTENCY_CONFLICT');
      const result = receipt(existing, uid, tenantId, request.operationId);
      if (result.resourceId !== request.uid) policyUnavailable();
      // Authorization is fresh, but return the original historical receipt, not a new mutation.
      return result;
    }
    const currentManagers = guard.managerCount as number;
    // With distinct authenticated actor/target managers, a count of one is inconsistent.
    const knownManagers = Number(actor.profileIds.includes('gestor_gabinete')) + Number(target.profileIds.includes('gestor_gabinete'));
    if (currentManagers < knownManagers) policyUnavailable();
    const plan = planMandatoProfileAssignment(actor, target, request, currentManagers);
    const delta = Number(plan.patch.profileIds.includes('gestor_gabinete')) - Number(target.profileIds.includes('gestor_gabinete'));
    if (!Number.isSafeInteger(currentManagers + delta) || currentManagers + delta < 1) policyUnavailable();
    const result: MandatoTeamResult = { version: 1, operationId: request.operationId,
      status: 'completed', resourceId: request.uid, revision: plan.patch.revision };
    // All reads precede writes. Firestore retries this entire callback on conflicts.
    const at = store.timestamp();
    tx.update(`users/${request.uid}`, { ...plan.patch, profileIds: [...plan.patch.profileIds] });
    tx.update(root, { managerCount: currentManagers + delta, revision: (guard.revision as number) + 1 });
    tx.create(operationPath, { actorUid: uid, tenantId, requestHash, result, completedAt: at });
    tx.create(auditPath, { action: 'gabinete.perfis.assign', actorHash: digest(uid), targetHash: digest(request.uid),
      operationId: request.operationId, tenantId, previousRevision: target.revision,
      revision: result.revision, timestamp: at });
    return result;
  });
}

/** Read only, scoped to the authenticated actor's own operation namespace. */
export async function inspectMandatoTeamOperation(
  uid: string | undefined, input: unknown, store: MandatoTeamStore,
): Promise<MandatoInspectionResult> {
  assertActorUid(uid);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new MandatoPolicyError('INVALID_REQUEST');
  const data = input as Data;
  if (Object.keys(data).some(k => !['version', 'action', 'operationId'].includes(k)) ||
      data.version !== 1 || data.action !== 'inspectOperation' || typeof data.operationId !== 'string' ||
      !operationUuid.test(data.operationId)) {
    throw new MandatoPolicyError('INVALID_REQUEST');
  }
  const operationId = data.operationId.toLowerCase();
  return store.transact(async tx => {
    const { actor, tenantId, tenant, root } = await readTeamContext(uid, 'gabinete.equipe.read', tx);
    const key = digest(JSON.stringify([uid, operationId]));
    const existing = await tx.get(`${root}/operations/${key}`);
    if (!existing) return { version: 1, operationId, status: 'unknown' };
    const result = receipt(existing, uid, tenantId, operationId);
    if (result.resourceId === uid) policyUnavailable();
    const targetProfile = await tx.get(`users/${result.resourceId}`);
    if (existing.action === 'gabinete.equipe.deactivate') {
      assertMandatoAction(actor, 'gabinete.equipe.deactivate', tenantId);
      if (!projectMember(result.resourceId, targetProfile, tenantId)) throw new MandatoPolicyError('ACTION_FORBIDDEN');
    } else {
      assertMandatoAction(actor, 'gabinete.perfis.assign', tenantId);
      resolveMandatoPolicy(result.resourceId, targetProfile, tenantId, tenant);
    }
    return result;
  });
}

/** Finite catalog projection; action handlers still revalidate every delegation. */
export async function readAssignableMandatoProfiles(
  uid: string | undefined, input: unknown, store: MandatoTeamStore,
): Promise<MandatoAssignableProfilesResult> {
  assertActorUid(uid);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new MandatoPolicyError('INVALID_REQUEST');
  const data = input as Data;
  if (Object.keys(data).some(k => !['version', 'action'].includes(k)) ||
      data.version !== 1 || data.action !== 'listAssignableProfiles') throw new MandatoPolicyError('INVALID_REQUEST');
  return store.transact(async tx => {
    const { actor } = await readTeamContext(uid, 'gabinete.perfis.assign', tx);
    const ids = [...listAssignableMandatoProfiles(actor)].sort();
    return { version: 1, policyVersion: MANDATO_POLICY_VERSION,
      items: ids.map(id => ({ id, ...profilePresentation[id], grants: [...MANDATO_PROFILES[id]] })) };
  });
}

function memberDisplayName(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 160) : '';
}

function projectMember(uid: string, member: Data | undefined, tenantId: string): MandatoTeamMember | undefined {
  if (!isCursorDocumentId(uid) || !member || member.tenantId !== tenantId || typeof member.active !== 'boolean')
    return undefined;
  try {
    const { profileIds, revision } = readMandatoPolicyFields(member);
    return {
      uid, displayName: memberDisplayName(member.displayName) || memberDisplayName(member.name) || uid,
      active: member.active, profileIds: [...profileIds], revision,
    };
  } catch (error) {
    if (!(error instanceof MandatoPolicyError)) throw error;
    return undefined;
  }
}

export async function setMandatoTeamMemberActive(
  uid: string | undefined, input: unknown, store: MandatoTeamStore,
): Promise<MandatoTeamResult> {
  assertActorUid(uid);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new MandatoPolicyError('INVALID_REQUEST');
  const data = input as Data;
  const { uid: targetUid, active, expectedRevision, operationId } = data;
  if (Object.keys(data).some(key => !['version', 'action', 'uid', 'active', 'expectedRevision', 'operationId'].includes(key)) ||
      data.version !== 1 || data.action !== 'setMemberActive' || !isCursorDocumentId(targetUid) ||
      typeof active !== 'boolean' || typeof expectedRevision !== 'number' ||
      !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
      typeof operationId !== 'string' || !operationUuid.test(operationId))
    throw new MandatoPolicyError('INVALID_REQUEST');
  const id = operationId.toLowerCase();
  const requestHash = digest(JSON.stringify(['setMemberActive', targetUid, active, expectedRevision]));
  const action = 'gabinete.equipe.deactivate';

  return store.transact(async tx => {
    const { actor, tenantId, root, guard } = await readTeamContext(uid, action, tx);
    if (targetUid === uid) throw new MandatoPolicyError('SELF_ESCALATION');
    const current = await tx.get(`users/${targetUid}`);
    const member = projectMember(targetUid, current, tenantId);
    if (!member || current?.platformRole === 'platform_admin') throw new MandatoPolicyError('ACTION_FORBIDDEN');
    if (active && member.profileIds.some(profile => !MANDATO_PROFILES[profile].every(grant => actor.permissions.includes(grant))))
      throw new MandatoPolicyError('ACTION_FORBIDDEN');
    const memberIsManager = member.profileIds.includes('gestor_gabinete');
    const count = guard.managerCount as number;
    const knownManagers = Number(actor.profileIds.includes('gestor_gabinete')) + Number(member.active && memberIsManager);
    if (count < knownManagers) policyUnavailable();
    const key = digest(JSON.stringify([uid, id]));
    const operationPath = `${root}/operations/${key}`;
    const previous = await tx.get(operationPath);
    if (previous) {
      if (previous.action !== action || previous.requestHash !== requestHash) throw new MandatoPolicyError('IDEMPOTENCY_CONFLICT');
      const result = receipt(previous, uid, tenantId, id);
      if (result.resourceId !== targetUid) policyUnavailable();
      return result;
    }
    if (member.revision !== expectedRevision) throw new MandatoPolicyError('REVISION_CONFLICT');
    const delta = memberIsManager ? Number(active) - Number(member.active) : 0;
    if (count + delta < 1) throw new MandatoPolicyError('LAST_MANAGER');
    if (!Number.isSafeInteger(count + delta) || member.revision >= Number.MAX_SAFE_INTEGER - 1) policyUnavailable();

    const revision = member.revision + 1;
    const result: MandatoTeamResult = { version: 1, operationId: id, status: 'completed', resourceId: targetUid, revision };
    const at = store.timestamp();
    tx.update(`users/${targetUid}`, { active, revision });
    tx.update(root, { managerCount: count + delta, revision: (guard.revision as number) + 1 });
    tx.create(operationPath, { action, actorUid: uid, tenantId, requestHash, result, completedAt: at });
    tx.create(`${root}/audit/${key}`, { action, actorHash: digest(uid), targetHash: digest(targetUid),
      tenantId, operationId: id, active, previousRevision: member.revision, revision, timestamp: at });
    return result;
  });
}

/** Read-only administrative projection, including inactive members of the same cabinet. */
export async function getMandatoTeamMember(
  uid: string | undefined, input: unknown, store: MandatoTeamStore,
): Promise<MandatoTeamMember> {
  assertActorUid(uid);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new MandatoPolicyError('INVALID_REQUEST');
  const data = input as Data;
  const targetUid = data.uid;
  if (Object.keys(data).some(key => !['version', 'action', 'uid'].includes(key)) ||
      data.version !== 1 || data.action !== 'getMember' || !isCursorDocumentId(targetUid)) {
    throw new MandatoPolicyError('INVALID_REQUEST');
  }

  return store.transact(async tx => {
    const { tenantId } = await readTeamContext(uid, 'gabinete.equipe.read', tx);
    const member = projectMember(targetUid, await tx.get(`users/${targetUid}`), tenantId);
    if (!member) throw new MandatoPolicyError('ACTION_FORBIDDEN');
    return member;
  });
}

export async function listMandatoTeamMembers(
  uid: string | undefined, input: unknown, store: MandatoTeamStore, cursorKey?: Uint8Array,
): Promise<MandatoTeamMemberPage> {
  if (!cursorKey || cursorKey.byteLength < 32) policyUnavailable();
  assertActorUid(uid);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new MandatoPolicyError('INVALID_REQUEST');
  const data = input as Data;
  const { active, cursor, pageSize = 20 } = data;
  if (Object.keys(data).some(key => !['version', 'action', 'active', 'cursor', 'pageSize'].includes(key)) ||
      data.version !== 1 || data.action !== 'listMembers' ||
      (active !== undefined && typeof active !== 'boolean') || (cursor !== undefined && !isCursorToken(cursor)) ||
      typeof pageSize !== 'number' || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50)
    throw new MandatoPolicyError('INVALID_REQUEST');

  return store.transact(async tx => {
    const { tenantId } = await readTeamContext(uid, 'gabinete.equipe.read', tx);
    const scope = ['mandatoTeam.listMembers.v1', uid, tenantId, active ?? null];
    let after: string | undefined;
    if (cursor) {
      after = decodeScopedCursor(cursor, cursorKey, scope);
      if (!after) throw new MandatoPolicyError('INVALID_REQUEST');
      const anchor = projectMember(after, await tx.get(`users/${after}`), tenantId);
      if (!anchor || (active !== undefined && anchor.active !== active))
        throw new MandatoPolicyError('INVALID_REQUEST');
    }
    const records = await tx.findMembers({ tenantId, active, after, limit: pageSize + 1 });
    const items = records.slice(0, pageSize).map(record => {
      const member = projectMember(record.uid, record.data, tenantId);
      if (!member || (active !== undefined && member.active !== active)) policyUnavailable();
      return member;
    });
    const nextCursor = records.length > pageSize
      ? encodeScopedCursor(items[items.length - 1].uid, cursorKey, scope) : null;
    return { items, nextCursor };
  });
}

export function firestoreMandatoTeamStore(db: Firestore): MandatoTeamStore {
  return {
    timestamp: () => FieldValue.serverTimestamp(),
    transact: run => db.runTransaction(tx => run({
      get: async path => (await tx.get(db.doc(path))).data(),
      findMembers: async ({ tenantId, active, after, limit }) => {
        let query = db.collection('users').where('tenantId', '==', tenantId)
          .where('policyVersion', '==', MANDATO_POLICY_VERSION);
        query = active === undefined ? query.where('active', 'in', [true, false]) : query.where('active', '==', active);
        query = query.orderBy(FieldPath.documentId())
          .select('tenantId', 'active', 'policyVersion', 'profileIds', 'revision', 'displayName', 'name');
        if (after) query = query.startAfter(after);
        return (await tx.get(query.limit(limit))).docs.map(doc => ({ uid: doc.id, data: doc.data() }));
      },
      create: (path, data) => { tx.create(db.doc(path), data); },
      update: (path, data) => { tx.update(db.doc(path), data); },
    })),
  };
}
/** Future Callable boundary. Disabled by default, including for platform admins.
 * Do not pass enabled=true until backend-only gate/counter migration and legacy
 * permission bypasses are addressed. Client payload cannot set this option.
 */
export async function handleMandatoTeam(
  uid: string | undefined, input: unknown, store: MandatoTeamStore, enabled = false, cursorKey?: Uint8Array,
): Promise<MandatoInspectionResult | MandatoAssignableProfilesResult | MandatoTeamMember | MandatoTeamMemberPage> {
  if (!enabled) throw new HttpsError('failed-precondition', 'Governança indisponível.', { reason: 'POLICY_UNAVAILABLE' });
  try {
    const action = input && typeof input === 'object' ? (input as Data).action : undefined;
    if (action === 'listAssignableProfiles') return await readAssignableMandatoProfiles(uid, input, store);
    if (action === 'inspectOperation') return await inspectMandatoTeamOperation(uid, input, store);
    if (action === 'getMember') return await getMandatoTeamMember(uid, input, store);
    if (action === 'listMembers') return await listMandatoTeamMembers(uid, input, store, cursorKey);
    if (action === 'setMemberActive') return await setMandatoTeamMemberActive(uid, input, store);
    return await assignMandatoProfiles(uid, input, store);
  }
  catch (error) {
    if (!(error instanceof MandatoPolicyError)) {
      throw new HttpsError('unavailable', 'Operação indisponível. Consulte o resultado antes de tentar novamente.', { reason: 'DEPENDENCY_UNAVAILABLE' });
    }
    const reason = error.reason;
    const code = reason === 'AUTH_REQUIRED' ? 'unauthenticated' :
      ['INVALID_REQUEST', 'UNKNOWN_PROFILE'].includes(reason) ? 'invalid-argument' :
      ['REVISION_CONFLICT', 'IDEMPOTENCY_CONFLICT'].includes(reason) ? 'aborted' :
      ['POLICY_UNAVAILABLE', 'LAST_MANAGER', 'TENANT_UNAVAILABLE', 'PROFILE_UNAVAILABLE'].includes(reason) ? 'failed-precondition' : 'permission-denied';
    throw new HttpsError(code, error.message, { reason });
  }
}
