import { createCipheriv, randomBytes, randomUUID } from 'node:crypto';
import { compatiblePfx } from './bb-certificate';
import { productionPayer } from './bb-production-core';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { object, missingConfiguration, type BbSandboxConfig } from './bb-pix-core';
import { integrationCredentialMode, assertCredentialFirestoreProject, openProtectedConfiguration } from './integration-credentials';

export type BankEnvironment = 'sandbox' | 'production';
type ProtectionKey = string | (() => string);
function protectionKey(master: ProtectionKey) { return typeof master === 'function' ? master() : master; }
const secretFields = ['clientId', 'clientSecret', 'appKey', 'pfxBase64', 'passphrase'] as const;
const accountFields = ['cnpj', 'agency', 'account', 'accountDigit', 'contract', 'paymentType'] as const;
type Config = Partial<BbSandboxConfig> & { account?: Record<string, string>; certificateFileName?: string };
export function environment(value: unknown): BankEnvironment {
  if (value !== 'sandbox' && value !== 'production') throw new HttpsError('invalid-argument', 'Escolha teste ou produção.');
  return value;
}
function key(value: string) {
  const result = Buffer.from(value, 'base64');
  if (result.length !== 32) throw new Error('Invalid configuration encryption key');
  return result;
}
export function seal(config: Config, master: string, aad: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(master), iv);
  cipher.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(config), 'utf8'), cipher.final()]);
  return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}
export function unseal(value: Record<string, unknown>, master: string, aad: string): Config {
  return openProtectedConfiguration<Config>(value,master,aad);
}

function ref(tenant: string, env: BankEnvironment) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(tenant)) throw new HttpsError('invalid-argument', 'Cliente inválido.');
  environment(env);
  const db = getFirestore();
  assertCredentialFirestoreProject(db);
  return db.collection('bbBankConfigurations').doc(`${tenant}--${env}`);
}
export async function bankConfig(tenant: string, env: BankEnvironment, master: ProtectionKey, legacy: Config | (() => Promise<Config>), version?: string, allowUnconfigured = false) {
  const root = ref(tenant, env);
  let current: FirebaseFirestore.DocumentData | undefined;
  try { current = (await root.get()).data(); }
  catch { throw new HttpsError('unavailable', 'Não foi possível ler a configuração bancária protegida.'); }
  if (current && (current.tenantId !== tenant || current.environment !== env)) throw new HttpsError('failed-precondition', 'Escopo da configuração bancária inválido.');
  const revision = version || String(current?.version || 'legacy');
  if (revision === 'legacy' && integrationCredentialMode() === 'firestore') {
    if (allowUnconfigured && !current && !version) return { version: null, config: {} as Config };
    throw new HttpsError('failed-precondition', 'Configuração bancária não cadastrada no Firestore remoto.');
  }
  if (revision === 'legacy') return { version: revision, config: env === 'sandbox' ? (typeof legacy === 'function' ? await legacy() : legacy) : {} as Config };
  if (!/^[a-f0-9-]{36}$/.test(revision)) throw new HttpsError('failed-precondition', 'Versão da configuração bancária inválida.');
  let doc: FirebaseFirestore.DocumentSnapshot;
  try { doc = await root.collection('versions').doc(revision).get(); }
  catch { throw new HttpsError('unavailable', 'Não foi possível ler a versão bancária protegida.'); }
  if (!doc.exists) throw new HttpsError('failed-precondition', 'Versão da configuração bancária não cadastrada.');
  const config = unseal(doc.data()!, protectionKey(master), `${root.id}/${revision}`);
  return { version: revision, config, provenance: { source: 'firestore' as const, documentPath: doc.ref.path, version: revision } };
}
export function settingsSummary(config: Config, version: string | null, env: BankEnvironment) {
  let ready = version !== null && missingConfiguration(config).length === 0;
  if (ready && env === 'production') { try { productionPayer(config.account); } catch { ready = false; } }
  return { configurationState: version === null ? 'not_configured' as const : 'configured' as const, ready, version, environment: env, certificateFileName: config.pfxBase64 ? config.certificateFileName || 'Certificado A1' : '', stored: Object.fromEntries(secretFields.map(field => [field, Boolean(config[field])])), account: config.account || {}, paymentsEnabled: env === 'sandbox' && ready };
}
export function updateCertificateConfig(previous: Config, data: Record<string, unknown>): Config {
  const config: Config = { ...previous };
  const changes = object(data.values);
  if (data.removeCertificate === true) {
    if (changes.pfxBase64 || changes.passphrase) throw new HttpsError('invalid-argument', 'Exclua ou substitua o certificado em operações separadas.');
    delete config.pfxBase64; delete config.passphrase; delete config.certificateFileName;
  }
  if (changes.pfxBase64) {
    if (typeof changes.passphrase !== 'string' || !changes.passphrase) throw new HttpsError('invalid-argument', 'Informe a senha do novo certificado.');
    const name = changes.certificateFileName;
    if (name !== undefined && (typeof name !== 'string' || name.length > 255)) throw new HttpsError('invalid-argument', 'Nome do certificado inválido.');
    config.certificateFileName = typeof name === 'string' ? name : 'Certificado A1';
  }

  for (const field of secretFields) {
    const value = changes[field];
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || value.length > (field === 'pfxBase64' ? 700000 : 10000)) throw new HttpsError('invalid-argument', 'Campo bancário inválido ou muito grande.');
    config[field] = field === 'passphrase' ? value : value.trim();
  }
  if (config.passphrase && !config.pfxBase64) throw new HttpsError('invalid-argument', 'Anexe o certificado correspondente à senha.');
  if(config.pfxBase64) config.pfxBase64 = compatiblePfx(config.pfxBase64, config.passphrase);
  return config;
}
export async function saveBankConfig(tenant: string, env: BankEnvironment, master: ProtectionKey, legacy: Config | (() => Promise<Config>), data: Record<string, unknown>, uid: string) {
  const previous = await bankConfig(tenant, env, master, legacy, undefined, true);
  if ((previous.version === null ? data.version ?? null : data.version) !== previous.version) throw new HttpsError('aborted', 'A configuração mudou. Recarregue antes de salvar.');
  const config = updateCertificateConfig(previous.config, data);
  config.account = { ...previous.config.account };
  for (const field of accountFields) {
    const value = object(data.account)[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > 50 || !/^[\w ./-]*$/.test(value)) throw new HttpsError('invalid-argument', 'Dados da conta inválidos.');
    config.account[field] = value.trim();
  }
  const root = ref(tenant, env), version = randomUUID();
  const encrypted = seal(config, protectionKey(master), `${root.id}/${version}`);
  try { await getFirestore().runTransaction(async tx => {
    const current = await tx.get(root);
    if (current.exists && (current.data()?.tenantId !== tenant || current.data()?.environment !== env)) throw new HttpsError('failed-precondition', 'Escopo da configuração bancária inválido.');
    const currentVersion = current.exists ? current.data()?.version || 'legacy' : previous.version === null ? null : 'legacy';
    if (currentVersion !== previous.version) throw new HttpsError('aborted', 'Outro administrador alterou os dados. Recarregue.');
    tx.create(root.collection('versions').doc(version), { ...encrypted, createdAt: FieldValue.serverTimestamp() });
    tx.set(root, { tenantId: tenant, environment: env, version, updatedAt: FieldValue.serverTimestamp(), updatedBy: uid });
    tx.create(getFirestore().collection('auditLogs').doc(), { tenantId: tenant, actorId: uid, action: 'bb.settings.updated', environment: env, version, createdAt: FieldValue.serverTimestamp() });
  }); } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('unavailable', 'Não foi possível salvar a configuração bancária protegida.');
  }
  return settingsSummary(config, version, env);
}
