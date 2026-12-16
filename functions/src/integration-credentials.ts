import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { getApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError } from 'firebase-functions/v2/https';

type SecretParam = ReturnType<typeof defineSecret>;

const hmlProject = 'campanha-ulissis-lima-hml';
const encryptionSecret = defineSecret('BB_BANK_CONFIG_KEY');
const names = new Set([
  'BB_WEBHOOK_EDGE_KEY', 'CAMPAIGN_ANALYTICS_OPENAI_API_KEY',
  'CAMPAIGN_INSTAGRAM_APP_ID', 'CAMPAIGN_INSTAGRAM_APP_SECRET', 'FINANCE_SYNC_TOKEN',
  'META_ACCESS_TOKEN', 'META_IG_USER_ID', 'META_INSTAGRAM_ACCESS_TOKEN',
  'META_PHONE_NUMBER_ID', 'OPENAI_API_KEY', 'GEMINI_API_KEY',
  'MANDATE_ALERT_SMTP_PASSWORD', 'MANDATO_EVENT_TOKEN_KEY', 'MANDATO_INTAKE_TOKEN_KEY', 'MANDATO_GOVERNANCE_CURSOR_KEY', 'MANDATO_MEMBERSHIP_KEY', 'MANDATO_PLATFORM_KEY',
]);
const failure = (message: string) => new HttpsError('failed-precondition', message);
type CredentialFailureReason = 'credential-read-unavailable' | 'credential-not-configured' |
  'credential-protection-key-unavailable' | 'credential-decryption-failed';
export function credentialConfigurationFailure(reason: CredentialFailureReason): HttpsError {
  const messages: Record<CredentialFailureReason, string> = {
    'credential-read-unavailable': 'Não foi possível ler a configuração protegida no Firestore remoto.',
    'credential-not-configured': 'Credencial de integração não cadastrada no Firestore remoto.',
    'credential-protection-key-unavailable': 'Chave de proteção das configurações indisponível.',
    'credential-decryption-failed': 'Não foi possível abrir a configuração protegida. Confira a chave deste ambiente e a integridade do cadastro.',
  };
  return new HttpsError(reason === 'credential-read-unavailable' ? 'unavailable' : 'failed-precondition', messages[reason], { reason });
}

function protectionKey(master: string): Buffer {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(master) || Buffer.from(master, 'base64').length !== 32) throw credentialConfigurationFailure('credential-protection-key-unavailable');
  return Buffer.from(master, 'base64');
}

export function sealProtectedConfiguration(value: object, master: string, aad: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', protectionKey(master), iv);
  cipher.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return { iv: iv.toString('base64'), ciphertext: ciphertext.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

/** Existing AES-GCM envelope and AAD; no schema conversion, fallback, logging or key generation. */
export function openProtectedConfiguration<T extends object>(value: unknown, master: string, aad: string): T {
  const key = protectionKey(master);
  try {
    const envelope = value as Record<string, unknown>;
    if (!envelope || !['iv', 'tag', 'ciphertext'].every(field => typeof envelope[field] === 'string')) throw new Error('Invalid envelope');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv as string, 'base64'));
    decipher.setAAD(Buffer.from(aad));
    decipher.setAuthTag(Buffer.from(envelope.tag as string, 'base64'));
    const parsed: unknown = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext as string, 'base64')), decipher.final()]).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid configuration');
    return parsed as T;
  } catch { throw credentialConfigurationFailure('credential-decryption-failed'); }
}

export function amendmentConfigurationAad(tenantId: string): string {
  return `amendments:${tenantId}`;
}

export function integrationCredentialMode(env: NodeJS.ProcessEnv = process.env): 'firestore' | 'secret-manager' {
  let configProject: unknown;
  try { if (env.FIREBASE_CONFIG?.trim().startsWith('{')) configProject = JSON.parse(env.FIREBASE_CONFIG).projectId; }
  catch { throw failure('Projeto de credenciais inválido.'); }
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT, configProject].filter(Boolean);
  if (projects.some(project => project !== projects[0])) throw failure('Projetos de credenciais divergentes.');
  const configured = env.INTEGRATION_CREDENTIALS_SOURCE;
  if (configured && !['firestore', 'secret-manager'].includes(configured)) throw failure('Origem de credenciais inválida.');
  const remote = projects[0] === hmlProject;
  if (configured === 'firestore' && !remote) throw failure('Credenciais remotas exigem o projeto HML explícito.');
  if (remote && configured === 'secret-manager') throw failure('As integrações HML exigem credenciais no Firestore remoto.');
  if (remote && env.FIRESTORE_EMULATOR_HOST) throw failure('Credenciais HML não podem ser lidas de um emulador Firestore.');
  return remote ? 'firestore' : 'secret-manager';
}

/** Validate the actual connected client, before any protected get/list/write. */
export function assertCredentialFirestoreProject(db: Firestore = getFirestore()): void {
  const mode = integrationCredentialMode();
  let appProject: string | undefined;
  try { appProject = getApp().options.projectId; } catch { /* A provided test client may have no default app. */ }
  if (appProject === hmlProject && mode !== 'firestore') throw failure('O backend HML exige projeto explícito para ler credenciais remotas.');
  if (mode !== 'firestore') return;
  if (appProject && appProject !== hmlProject) throw failure('O backend não está conectado ao projeto HML.');
  let connectedProject: unknown;
  // The server SDK exposes this runtime getter even though its public typings omit it.
  try { connectedProject = (db as unknown as { readonly projectId: unknown }).projectId; } catch { throw failure('Projeto do Firestore protegido indisponível.'); }
  if (connectedProject !== hmlProject) throw failure('O Firestore protegido não está conectado ao projeto HML.');
}

/** Encryption infrastructure, never an integration token or a replacement key. */
export function configurationEncryptionKey(secret: Pick<SecretParam, 'value'> = encryptionSecret): string {
  let value: string;
  try { value = secret.value(); } catch { throw credentialConfigurationFailure('credential-protection-key-unavailable'); }
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value) || Buffer.from(value, 'base64').length !== 32) {
    throw credentialConfigurationFailure('credential-protection-key-unavailable');
  }
  return value;
}

export type CredentialProvenance = {
  source: 'firestore'; projectId: string; documentPath: string; version: string; readAt: string;
};
type ReadDependencies = {
  projectId: string;
  readDocument: (path: string) => Promise<Record<string, any> | undefined>;
  encryptionKey: () => string;
};

/** Backend only. No cache: rotation/deletion/denial applies to the next read. */
export async function readFirestoreIntegrationCredential(name: string, dependencies: ReadDependencies) {
  if (!names.has(name) || dependencies.projectId !== hmlProject) throw failure('Escopo de credenciais inválido.');
  const documentPath = `integrationCredentials/${name}`;
  let document: Record<string, any> | undefined;
  try { document = await dependencies.readDocument(documentPath); }
  catch { throw credentialConfigurationFailure('credential-read-unavailable'); }
  if (!document) throw credentialConfigurationFailure('credential-not-configured');
  if (document.projectId !== hmlProject || document.scope !== 'platform' || document.tenantId !== undefined ||
      typeof document.version !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(document.version) ||
      document.enabled !== true) throw failure('Configuração de credenciais inválida ou desativada.');
  // A Secret Manager resource reference is not a recoverable credential value.
  const encrypted = document.encrypted;
  if (!encrypted || !['iv', 'ciphertext', 'tag'].every(field => typeof encrypted[field] === 'string' &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(encrypted[field])) ||
      Buffer.from(encrypted.iv, 'base64').length !== 12 || Buffer.from(encrypted.tag, 'base64').length !== 16 ||
      encrypted.ciphertext.length > 900000) throw failure('Credencial cifrada inválida no Firestore remoto.');
  let master: string;
  try { master = dependencies.encryptionKey(); }
  catch { throw credentialConfigurationFailure('credential-protection-key-unavailable'); }
  const value = openProtectedConfiguration<{ value: unknown }>(encrypted, master, `integration-credentials:${hmlProject}:${name}:${document.version}`).value;
  if (typeof value !== 'string' || !value.trim()) throw failure('Credencial de integração vazia ou inválida.');
  const provenance: CredentialProvenance = { source: 'firestore', projectId: hmlProject, documentPath,
    version: document.version, readAt: new Date().toISOString() };
  return { value, provenance };
}

export async function integrationSecretValue(secret: SecretParam): Promise<string> {
  const mode = integrationCredentialMode();
  let appProject: string | undefined;
  try { appProject = getApp().options.projectId; } catch { /* Legacy unit consumers may not initialize an app. */ }
  if (appProject === hmlProject && mode !== 'firestore') throw failure('O backend HML exige projeto explícito para ler credenciais remotas.');
  if (mode !== 'firestore') return secret.value();
  const db = getFirestore();
  assertCredentialFirestoreProject(db);
  const result = await readFirestoreIntegrationCredential(secret.name, {
    projectId: hmlProject,
    readDocument: async path => (await db.doc(path).get()).data(),
    encryptionKey: configurationEncryptionKey,
  });
  return result.value;
}

/** HML stores integration credentials in Firestore, so do not register a missing
 * Secret Manager parameter during Firebase CLI source discovery. */
export function integrationCredentialParam(name: string): SecretParam {
  if (integrationCredentialMode() === 'firestore')
    return {name, value: () => { throw failure('Credencial HML deve ser lida do Firestore.'); }} as SecretParam;
  return defineSecret(name);
}

/** HML does not ask the emulator to resolve integration secrets through Secret Manager. */
export function integrationSecretBindings(secrets: SecretParam[]): SecretParam[] {
  return integrationCredentialMode() === 'firestore'
    ? secrets.length ? [encryptionSecret] : []
    : secrets;
}

/** Older branches have only a fixed production contract-sync URL. */
export function assertLegacyContractSyncAllowed(): void {
  if (integrationCredentialMode() === 'firestore') {
    throw failure('Configure um endpoint de contratos autorizado para HML antes de sincronizar.');
  }
}
