import {readMandatoAuthorization,assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { createHash, randomUUID } from 'node:crypto';
import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { verifiedAmendmentAuthorScope } from './amendment-cache';
import { amendmentConfigurationAad, assertCredentialFirestoreProject, configurationEncryptionKey, openProtectedConfiguration, sealProtectedConfiguration } from './integration-credentials';
import { json, portalAuthorName, siopCredentials, testSiopItemsConnection, type MonitorConfig } from './amendments-core';
import { hasSiopAccess } from './amendment-public-policy';
import {
  projectMandatoSourceHealth, type ActiveSource, type GraphqlCredential, type HealthRecord, type MandatoSourceHealth,
} from './mandato-integration-health';
import { isCursorDocumentId } from './mandato-page-cursor';
import { MandatoPolicyError, type MandatoPermission } from './mandato-policy';
import { siopUserCredentialAad, siopUserCredentialRef, type SiopUserCredentials } from './siop-user-credentials';

const cacheSources = {
  transparencia: 'transparencia',
  transferegov: 'transferegov',
  parcerias: 'parcerias',
  siop: 'siop_graphql',
} as const satisfies Record<string, ActiveSource>;
const providers = Object.entries(cacheSources);
const testIntervalMs = 60_000;
type TestStatus = 'ok' | 'provider_error' | 'not_configured' | 'credential_unavailable';
type PortalTestStatus = TestStatus | 'provider_rejected' | 'rate_limited' | 'provider_unavailable';

function portalTestFailure(error: unknown): PortalTestStatus {
  const httpStatus = (error as { httpStatus?: unknown } | null)?.httpStatus;
  if (httpStatus === 401 || httpStatus === 403) return 'provider_rejected';
  if (httpStatus === 429 || error instanceof Error && /chave bloqueada por limite de consultas/i.test(error.message)) return 'rate_limited';
  if (typeof httpStatus === 'number' && httpStatus >= 500 || error instanceof Error && /TimeoutError|AbortError|fetch failed/i.test(error.message)) return 'provider_unavailable';
  return 'provider_error';
}

function validYear(year: unknown): year is number {
  return typeof year === 'number' && Number.isInteger(year) && year >= 2009 && year <= new Date().getUTCFullYear();
}

function validRevision(version: unknown): version is string {
  return typeof version === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(version);
}

function readYear(input: unknown): number {
  const v = input as Record<string, unknown> | null;
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== 3 ||
    !['version', 'action', 'year'].every(key => Object.hasOwn(v, key)) ||
    v.version !== 1 || v.action !== 'getHealth' || !validYear(v.year)) {
    throw new MandatoPolicyError('INVALID_REQUEST');
  }
  return v.year;
}

function wireTime(value: unknown): unknown {
  return value instanceof Timestamp ? value.toDate().toISOString() : value;
}

function graphqlCredential(mode: unknown, version: unknown, revision: unknown, state: unknown): GraphqlCredential {
  if (mode === 'public') return 'not_configured';
  if (mode !== 'enriched' || typeof version !== 'string' || !version || version !== revision) return 'unknown';
  return state === 'configured' || state === 'not_configured' ? state : 'unknown';
}

async function authorizedMonitor(db: Firestore, tx: Transaction, uid: string, action: MandatoPermission) {
  const {actor,tenantId,tenant}=await readMandatoAuthorization(db,tx,uid);
  assertMandatoAction(actor,action,tenantId);
  const monitor = db.doc(`amendmentMonitors/${tenantId}`);
  const [monitorSnapshot] = await tx.getAll(monitor, { fieldMask: [
    'identityFingerprint', 'activeScopes', 'sourceMode', 'version',
    'siopGraphqlCredential.revision', 'siopGraphqlCredential.state',
    'portalApiCredential.revision', 'portalApiCredential.state', 'encrypted',
  ] });
  return { actor, tenantId, owner: tenant.parliamentarian, monitor, monitorSnapshot };
}

function integrationError(error: unknown): never {
  if (error instanceof HttpsError) throw error;
  const reason = error instanceof MandatoPolicyError ? error.reason : 'DEPENDENCY_UNAVAILABLE';
  if (reason === 'AUTH_REQUIRED') throw new HttpsError('unauthenticated', 'Entre no sistema.', { reason });
  if (reason === 'INVALID_REQUEST') throw new HttpsError('invalid-argument', 'Consulta inválida.', { reason });
  if (reason === 'POLICY_UNAVAILABLE') throw new HttpsError('failed-precondition', 'Governança indisponível.', { reason });
  if (reason === 'DEPENDENCY_UNAVAILABLE') throw new HttpsError('unavailable', 'Integração indisponível.', { reason });
  throw new HttpsError('permission-denied', 'Consulta sem autorização.', { reason: 'ACTION_FORBIDDEN' });
}

/** Local server boundary. Off unless called with the feature explicitly enabled. */
export async function handleMandatoIntegrationHealth(
  db: Firestore, uid: string | undefined, input: unknown, enabled = false,
): Promise<MandatoSourceHealth & { graphqlRevision: string | null; portalApi: { credential: GraphqlCredential; revision: string | null } }> {
  try {
    if (!enabled) throw new MandatoPolicyError('POLICY_UNAVAILABLE');
    if (!isCursorDocumentId(uid)) throw new MandatoPolicyError('AUTH_REQUIRED');
    const year = readYear(input);
    assertCredentialFirestoreProject(db);
    return await db.runTransaction(async tx => {
      const { actor, tenantId, owner, monitor, monitorSnapshot } = await authorizedMonitor(db, tx, uid, 'gabinete.integracoes.read');
      const personal = await tx.get(siopUserCredentialRef(db, tenantId, uid));
      const personalRevision = personal.get('revision');
      const credential = personal.exists
        ? graphqlCredential('enriched', personalRevision, personalRevision, personal.get('state'))
        : 'not_configured';
      const graphqlRevision = validRevision(personalRevision) &&
        actor.permissions.includes('gabinete.integracoes.manage') ? personalRevision : null;
      const portalRevision = monitorSnapshot.get('portalApiCredential.revision');
      const portalState = monitorSnapshot.get('portalApiCredential.state');
      const portalApi = { credential: (portalState === 'configured' || portalState === 'not_configured'
        ? portalState : monitorSnapshot.get('encrypted') === undefined ? 'not_configured' : 'unknown') as GraphqlCredential,
        revision: validRevision(portalRevision) && actor.permissions.includes('gabinete.integracoes.manage') ? portalRevision : null };
      const scope = verifiedAmendmentAuthorScope(owner, monitorSnapshot.data(), year);
      if (!scope) return { ...projectMandatoSourceHealth({ tenantId, year, authorCode: '' }, [], credential), graphqlRevision: null, portalApi };
      const authorized = { tenantId, year, authorCode: scope.authorCode };
      const rows = await tx.getAll(...providers.map(([provider]) => monitor.collection('sources').doc(`${year}-${provider}`)),
        { fieldMask: ['source', 'year', 'scope', 'mandatoHealth'] });
      const records = providers.flatMap<HealthRecord>(([provider, source], index) => {
        const record = rows[index]?.data();
        const health = record?.mandatoHealth;
        if (record?.source !== provider || record.year !== year || record.scope !== scope.sourceScope ||
            health?.identityFingerprint !== scope.identityFingerprint) return [];
        return [{ ...authorized, source,
          attempt: { status: health.lastAttempt?.status, checkedAt: wireTime(health.lastAttempt?.checkedAt) },
          lastGood: { successAt: wireTime(health.lastGoodSnapshot?.successAt),
            sourcePublishedAt: wireTime(health.lastGoodSnapshot?.sourcePublishedAt) } }];
      });
      return { ...projectMandatoSourceHealth(authorized, records, credential), graphqlRevision, portalApi };
    }, { readOnly: true });
  } catch (error) {
    integrationError(error);
  }
}

function readConnectionRequest(input: unknown) {
  const v = input as Record<string, unknown> | null;
  const keys = ['version', 'action', 'source', 'year', 'revision'];
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== keys.length ||
      !keys.every(key => Object.hasOwn(v, key)) || v.version !== 1 || v.action !== 'testConnection' ||
      v.source !== 'siop_graphql' || !validYear(v.year) || !validRevision(v.revision)) {
    throw new MandatoPolicyError('INVALID_REQUEST');
  }
  return { year: v.year, revision: v.revision };
}

interface MandatoIntegrationOptions {
  enabled?: boolean;
  key?: () => string;
  probe?: typeof testSiopItemsConnection;
  portalProbe?: (key: string, year: number, author: string) => Promise<boolean>;
}

function portalCredentialRequest(input: unknown, action: 'savePortalKey' | 'testPortalConnection') {
  const v = input as Record<string, unknown> | null;
  const keys = action === 'savePortalKey'
    ? ['version', 'action', 'source', 'year', 'revision', 'credential']
    : ['version', 'action', 'source', 'year', 'revision'];
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== keys.length ||
      !keys.every(key => Object.hasOwn(v, key)) || v.version !== 1 || v.action !== action ||
      v.source !== 'transparencia_api' || !validYear(v.year) ||
      (v.revision !== null && !validRevision(v.revision))) throw new MandatoPolicyError('INVALID_REQUEST');
  if (action === 'savePortalKey') {
    const credential = v.credential as Record<string, unknown> | null;
    if (!credential || typeof credential !== 'object' || Array.isArray(credential) ||
        (credential.method !== 'token' && credential.method !== 'clear') ||
        Object.keys(credential).length !== (credential.method === 'token' ? 2 : 1) ||
        (credential.method === 'token' && (typeof credential.token !== 'string' ||
          credential.token.trim().length < 20 || credential.token.length > 12000)))
      throw new MandatoPolicyError('INVALID_REQUEST');
    return { year: v.year as number, revision: v.revision as string | null,
      token: credential.method === 'token' ? (credential.token as string).trim() : '' };
  }
  return { year: v.year as number, revision: v.revision as string | null };
}

export async function handleMandatoPortalSave(
  db: Firestore, uid: string | undefined, input: unknown, options: MandatoIntegrationOptions = {},
) {
  try {
    if (!options.enabled) throw new MandatoPolicyError('POLICY_UNAVAILABLE');
    if (!isCursorDocumentId(uid)) throw new MandatoPolicyError('AUTH_REQUIRED');
    const { year, revision, token } = portalCredentialRequest(input, 'savePortalKey');
    assertCredentialFirestoreProject(db);
    return await db.runTransaction(async tx => {
      const { tenantId, owner, monitor, monitorSnapshot } = await authorizedMonitor(db, tx, uid, 'gabinete.integracoes.manage');
      const scope = verifiedAmendmentAuthorScope(owner, monitorSnapshot.data(), year);
      if (!scope) throw new HttpsError('failed-precondition', 'Autoria indisponível para o exercício.', { reason: 'SCOPE_UNAVAILABLE' });
      const [stored] = await tx.getAll(monitor, { fieldMask: ['encrypted', 'lockUntil', 'portalApiCredential', 'version'] });
      const currentRevision = stored.get('portalApiCredential.revision') ?? null;
      if (currentRevision !== revision) throw new HttpsError('aborted', 'A chave do Portal mudou.', { reason: 'REVISION_CONFLICT' });
      const lockUntil = stored.get('lockUntil');
      if (lockUntil instanceof Timestamp && lockUntil.toMillis() > Date.now())
        throw new HttpsError('aborted', 'Aguarde a coleta em andamento.', { reason: 'COLLECTION_IN_PROGRESS' });
      const key = (options.key ?? configurationEncryptionKey)();
      const aad = amendmentConfigurationAad(tenantId);
      const previous = stored.get('encrypted');
      const shared: MonitorConfig = previous === undefined
        ? { name: scope.ownerName, year, authorCode: scope.authorCode, enabled: true, monitorAllYears: true }
        : openProtectedConfiguration<MonitorConfig>(previous, key, aad);
      const nextRevision = randomUUID(), state = token ? 'configured' : 'not_configured', now = Timestamp.now();
      tx.update(monitor, {
        encrypted: sealProtectedConfiguration({ ...shared, portalKey: token }, key, aad),
        portalApiCredential: { revision: nextRevision, state }, version: nextRevision,
        updatedAt: now, updatedBy: uid,
      });
      tx.create(db.doc(`mandatoGovernance/${tenantId}/audit/${nextRevision}`), {
        action: 'gabinete.integracoes.manage', source: 'transparencia_api',
        actorHash: createHash('sha256').update(uid).digest('hex'),
        previousRevision: revision, revision: nextRevision, credentialState: state, at: now,
      });
      return { version: 1 as const, source: 'transparencia_api' as const, revision: nextRevision, credential: state };
    });
  } catch (error) { integrationError(error); }
}

export async function handleMandatoPortalTest(
  db: Firestore, uid: string | undefined, input: unknown, options: MandatoIntegrationOptions = {},
) {
  try {
    if (!options.enabled) throw new MandatoPolicyError('POLICY_UNAVAILABLE');
    if (!isCursorDocumentId(uid)) throw new MandatoPolicyError('AUTH_REQUIRED');
    const { year, revision } = portalCredentialRequest(input, 'testPortalConnection');
    if (!validRevision(revision)) throw new MandatoPolicyError('INVALID_REQUEST');
    assertCredentialFirestoreProject(db);
    const reserved = await db.runTransaction(async tx => {
      const current = await authorizedMonitor(db, tx, uid, 'gabinete.integracoes.manage');
      const scope = verifiedAmendmentAuthorScope(current.owner, current.monitorSnapshot.data(), year);
      if (!scope) throw new HttpsError('failed-precondition', 'Autoria indisponível para o exercício.', { reason: 'SCOPE_UNAVAILABLE' });
      const [stored] = await tx.getAll(current.monitor, { fieldMask: ['encrypted', 'portalApiCredential'] });
      if (stored.get('portalApiCredential.revision') !== revision || stored.get('portalApiCredential.state') !== 'configured')
        throw new HttpsError('aborted', 'A chave do Portal mudou.', { reason: 'REVISION_CONFLICT' });
      const lease = db.doc(`mandatoGovernance/${current.tenantId}/integrations/portal-api-test`);
      const nextAllowedAt = (await tx.get(lease)).get('nextAllowedAt');
      if (nextAllowedAt instanceof Timestamp && nextAllowedAt.toMillis() > Date.now())
        throw new HttpsError('resource-exhausted', 'Aguarde antes de testar novamente.', { reason: 'RATE_LIMITED' });
      tx.set(lease, { nextAllowedAt: Timestamp.fromMillis(Date.now() + testIntervalMs) });
      return { tenantId: current.tenantId, actorRevision: current.actor.revision,
        scope, encrypted: stored.get('encrypted') };
    });
    let status: PortalTestStatus = 'credential_unavailable';
    let token = '';
    try {
      const config = openProtectedConfiguration<MonitorConfig>(reserved.encrypted,
        (options.key ?? configurationEncryptionKey)(), amendmentConfigurationAad(reserved.tenantId));
      token = config.portalKey || '';
    } catch { /* No protected value can be returned to the browser. */ }
    if (token) {
      try {
        const probe = options.portalProbe ?? (async (key: string, requestedYear: number, author: string) => {
          const url = `https://api.portaldatransparencia.gov.br/api-de-dados/emendas?${new URLSearchParams({ ano: String(requestedYear), nomeAutor: author, pagina: '1' })}`;
          return Array.isArray(await json(url, { headers: { 'chave-api-dados': key } }));
        });
        status = await probe(token, year, portalAuthorName({ name: reserved.scope.ownerName, authorCode: reserved.scope.authorCode } as MonitorConfig)) ? 'ok' : 'provider_error';
      } catch (error) { status = portalTestFailure(error); }
    }
    await db.runTransaction(async tx => {
      const current = await authorizedMonitor(db, tx, uid, 'gabinete.integracoes.manage');
      const scope = verifiedAmendmentAuthorScope(current.owner, current.monitorSnapshot.data(), year);
      const [stored] = await tx.getAll(current.monitor, { fieldMask: ['portalApiCredential'] });
      if (current.tenantId !== reserved.tenantId || current.actor.revision !== reserved.actorRevision ||
          !scope || scope.sourceScope !== reserved.scope.sourceScope || stored.get('portalApiCredential.revision') !== revision)
        throw new HttpsError('aborted', 'A configuração mudou.', { reason: 'REVISION_CONFLICT' });
    }, { readOnly: true });
    return { version: 1 as const, source: 'transparencia_api' as const, year, revision, status, checkedAt: new Date().toISOString() };
  } catch (error) { integrationError(error); }
}

/** Uses the active protected configuration and never updates collection evidence. */
export async function handleMandatoIntegrationTest(
  db: Firestore, uid: string | undefined, input: unknown, options: MandatoIntegrationOptions = {},
) {
  try {
    if (!options.enabled) throw new MandatoPolicyError('POLICY_UNAVAILABLE');
    if (!isCursorDocumentId(uid)) throw new MandatoPolicyError('AUTH_REQUIRED');
    const { year, revision } = readConnectionRequest(input);
    assertCredentialFirestoreProject(db);
    const context = async (tx: Transaction) => {
      const result = await authorizedMonitor(db, tx, uid, 'gabinete.integracoes.manage');
      const personal = await tx.get(siopUserCredentialRef(db, result.tenantId, uid));
      if (personal.get('revision') !== revision || personal.get('state') !== 'configured') {
        throw new HttpsError('aborted', 'A configuração ativa mudou.', { reason: 'REVISION_CONFLICT' });
      }
      const scope = verifiedAmendmentAuthorScope(result.owner, result.monitorSnapshot.data(), year);
      if (!scope) throw new HttpsError('failed-precondition', 'Autoria indisponível para o exercício.', { reason: 'SCOPE_UNAVAILABLE' });
      return { ...result, scope, personal };
    };

    const reserved = await db.runTransaction(async tx => {
      const current = await context(tx);
      const lease = db.doc(`mandatoGovernance/${current.tenantId}/integrations/siop-graphql-test-${createHash('sha256').update(uid).digest('hex')}`);
      const nextAllowedAt = (await tx.get(lease)).get('nextAllowedAt');
      const now = Date.now();
      if (nextAllowedAt instanceof Timestamp && nextAllowedAt.toMillis() > now) {
        throw new HttpsError('resource-exhausted', 'Aguarde antes de testar novamente.', { reason: 'RATE_LIMITED' });
      }
      tx.set(lease, { nextAllowedAt: Timestamp.fromMillis(now + testIntervalMs) });
      return { tenantId: current.tenantId, actorRevision: current.actor.revision,
        scope: current.scope, encrypted: current.personal.get('encrypted') };
    });

    let status: TestStatus = 'not_configured';
    let config: SiopUserCredentials | undefined;
    if (reserved.encrypted !== undefined) {
      try {
        config = openProtectedConfiguration<SiopUserCredentials>(reserved.encrypted,
          (options.key ?? configurationEncryptionKey)(), siopUserCredentialAad(reserved.tenantId, uid));
      } catch {
        status = 'credential_unavailable';
      }
    }
    if (config && hasSiopAccess(config)) {
      try {
        const { siopToken, siopCpf, siopPassword } = config;
        const passed = await (options.probe ?? testSiopItemsConnection)({
          year, authorCode: reserved.scope.authorCode, siopToken, siopCpf, siopPassword,
        });
        status = passed ? 'ok' : 'provider_error';
      } catch {
        status = 'provider_error';
      }
    }

    return await db.runTransaction(async tx => {
      const current = await context(tx);
      if (current.tenantId !== reserved.tenantId || current.actor.revision !== reserved.actorRevision) {
        throw new MandatoPolicyError('ACTION_FORBIDDEN');
      }
      if (current.scope.identityFingerprint !== reserved.scope.identityFingerprint ||
          current.scope.sourceScope !== reserved.scope.sourceScope || current.scope.authorCode !== reserved.scope.authorCode) {
        throw new HttpsError('aborted', 'A autoria do exercício mudou.', { reason: 'SCOPE_UNAVAILABLE' });
      }
      return { version: 1 as const, source: 'siop_graphql' as const, year, revision, status, checkedAt: new Date().toISOString() };
    }, { readOnly: true });
  } catch (error) {
    integrationError(error);
  }
}

function readCredentialChange(input: unknown) {
  const v = input as Record<string, unknown> | null;
  const keys = ['version', 'action', 'source', 'year', 'revision', 'activateEnriched', 'credential'];
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== keys.length ||
      !keys.every(key => Object.hasOwn(v, key)) || v.version !== 1 || v.action !== 'saveCredentials' ||
      v.source !== 'siop_graphql' || !validYear(v.year) || (v.revision !== null && !validRevision(v.revision)) ||
      typeof v.activateEnriched !== 'boolean') throw new MandatoPolicyError('INVALID_REQUEST');

  const credential = v.credential as Record<string, unknown> | null;
  if (!credential || typeof credential !== 'object' || Array.isArray(credential) || !Object.hasOwn(credential, 'method'))
    throw new MandatoPolicyError('INVALID_REQUEST');
  const fields = Object.keys(credential);
  const change = { siopCpf: '', siopPassword: '', siopToken: '' };
  if (credential.method === 'login' && fields.length === 3 && Object.hasOwn(credential, 'cpf') &&
      Object.hasOwn(credential, 'password') && typeof credential.cpf === 'string' &&
      typeof credential.password === 'string' && credential.password.trim()) {
    try {
      const login = siopCredentials({ siopCpf: credential.cpf, siopPassword: credential.password }, {});
      Object.assign(change, login);
    } catch { throw new MandatoPolicyError('INVALID_REQUEST'); }
  } else if (credential.method === 'token' && fields.length === 2 && Object.hasOwn(credential, 'token') &&
      typeof credential.token === 'string' && credential.token.length <= 12000 &&
      /^[A-Za-z0-9._~+/=-]{20,12000}$/.test(credential.token.trim())) {
    change.siopToken = credential.token.trim();
  } else if (credential.method !== 'clear' || fields.length !== 1 || v.activateEnriched) {
    throw new MandatoPolicyError('INVALID_REQUEST');
  }
  return { year: v.year, revision: v.revision, activateEnriched: v.activateEnriched, change,
    clearing: credential.method === 'clear' };
}

export async function handleMandatoIntegrationSave(
  db: Firestore, uid: string | undefined, input: unknown, options: MandatoIntegrationOptions = {},
) {
  try {
    if (!options.enabled) throw new MandatoPolicyError('POLICY_UNAVAILABLE');
    if (!isCursorDocumentId(uid)) throw new MandatoPolicyError('AUTH_REQUIRED');
    const { year, revision, activateEnriched, change, clearing } = readCredentialChange(input);
    assertCredentialFirestoreProject(db);
    return await db.runTransaction(async tx => {
      const { tenantId, owner, monitor, monitorSnapshot } = await authorizedMonitor(db, tx, uid, 'gabinete.integracoes.manage');
      const personalRef = siopUserCredentialRef(db, tenantId, uid);
      const personal = await tx.get(personalRef);
      const currentRevision: unknown = personal.get('revision') ?? null;
      if (currentRevision !== revision) {
        throw new HttpsError('aborted', 'A configuração ativa mudou.', { reason: 'REVISION_CONFLICT' });
      }
      if (clearing && !personal.exists || !clearing && !activateEnriched) {
        throw new HttpsError('failed-precondition', 'Selecione o complemento autenticado para alterar o acesso.', { reason: 'SOURCE_MODE_REQUIRED' });
      }
      const scope = verifiedAmendmentAuthorScope(owner, monitorSnapshot.data(), year);
      if (!scope) throw new HttpsError('failed-precondition', 'Autoria indisponível para o exercício.', { reason: 'SCOPE_UNAVAILABLE' });
      const [stored] = await tx.getAll(monitor, { fieldMask: ['encrypted', 'lockUntil'] });
      const lockUntil = stored.get('lockUntil');
      if (lockUntil instanceof Timestamp && lockUntil.toMillis() > Date.now()) {
        throw new HttpsError('aborted', 'Aguarde a coleta em andamento.', { reason: 'COLLECTION_IN_PROGRESS' });
      }
      const previous = stored.get('encrypted');
      const key = (options.key ?? configurationEncryptionKey)();
      const aad = amendmentConfigurationAad(tenantId);
      const shared: MonitorConfig = previous === undefined
        ? { name: scope.ownerName, year, authorCode: scope.authorCode, enabled: true, monitorAllYears: true }
        : openProtectedConfiguration<MonitorConfig>(previous, key, aad);
      // A previous cabinet credential is never copied into a personal account.
      const { siopCpf: _cpf, siopPassword: _password, siopToken: _token, ...sharedWithoutSiop } = shared;
      const config: SiopUserCredentials = { ...change };
      const nextRevision = randomUUID();
      const credentialState = hasSiopAccess(config) ? 'configured' : 'not_configured';
      const now = Timestamp.now();
      tx.update(monitor, {
        sourceMode: 'enriched', publicMonitoring: true, enabled: true,
        siopCredentialScope: 'user',
        encrypted: sealProtectedConfiguration(sharedWithoutSiop, key, aad), version: nextRevision,
        siopGraphqlCredential: { revision: nextRevision, state: 'not_configured' },
        updatedAt: now, updatedBy: uid,
      });
      tx.set(personalRef, {
        revision: nextRevision, state: credentialState,
        encrypted: sealProtectedConfiguration(config, key, siopUserCredentialAad(tenantId, uid)),
        updatedAt: now,
      });
      tx.create(db.doc(`mandatoGovernance/${tenantId}/audit/${nextRevision}`), {
        action: 'gabinete.integracoes.manage', source: 'siop_graphql',
        actorHash: createHash('sha256').update(uid).digest('hex'),
        previousRevision: revision, revision: nextRevision, credentialState, at: now,
      });
      return { version: 1 as const, source: 'siop_graphql' as const, revision: nextRevision, credential: credentialState };
    });
  } catch (error) {
    integrationError(error);
  }
}

export async function handleMandatoIntegrations(
  db: Firestore, uid: string | undefined, input: unknown, options: MandatoIntegrationOptions = {},
) {
  const action = (input as { action?: unknown } | null)?.action;
  if (action === 'savePortalKey') return handleMandatoPortalSave(db, uid, input, options);
  if (action === 'testPortalConnection') return handleMandatoPortalTest(db, uid, input, options);
  if (action === 'saveCredentials') return handleMandatoIntegrationSave(db, uid, input, options);
  if (action === 'testConnection') return handleMandatoIntegrationTest(db, uid, input, options);
  return handleMandatoIntegrationHealth(db, uid, input, options.enabled);
}
