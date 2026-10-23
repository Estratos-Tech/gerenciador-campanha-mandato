import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { compatiblePfx } from './bb-certificate';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { object, type BbSandboxConfig } from './bb-pix-core';

export type BankEnvironment = 'sandbox' | 'production';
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
  const decipher = createDecipheriv('aes-256-gcm', key(master), Buffer.from(String(value.iv), 'base64'));
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(Buffer.from(String(value.tag), 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(String(value.ciphertext), 'base64')), decipher.final()]).toString('utf8'));
}
function ref(tenant: string, env: BankEnvironment) { return getFirestore().collection('bbBankConfigurations').doc(`${tenant}--${env}`); }
export async function bankConfig(tenant: string, env: BankEnvironment, master: string, legacy: Config, version?: string) {
  const root = ref(tenant, env);
  const revision = version || String((await root.get()).data()?.version || 'legacy');
  if (revision === 'legacy') return { version: revision, config: env === 'sandbox' ? legacy : {} as Config };
  if (!/^[a-f0-9-]{36}$/.test(revision)) throw new Error('Invalid configuration version');
  const doc = await root.collection('versions').doc(revision).get();
  if (!doc.exists) throw new Error('Missing configuration version');
  return { version: revision, config: unseal(doc.data()!, master, `${root.id}/${revision}`) };
}
export function settingsSummary(config: Config, version: string, env: BankEnvironment) {
  return { version, environment: env, certificateFileName: config.pfxBase64 ? config.certificateFileName || 'Certificado A1' : '', stored: Object.fromEntries(secretFields.map(field => [field, Boolean(config[field])])), account: config.account || {}, paymentsEnabled: env === 'sandbox' };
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
export async function saveBankConfig(tenant: string, env: BankEnvironment, master: string, legacy: Config, data: Record<string, unknown>, uid: string) {
  const previous = await bankConfig(tenant, env, master, legacy);
  if (data.version !== previous.version) throw new HttpsError('aborted', 'A configuração mudou. Recarregue antes de salvar.');
  const config = updateCertificateConfig(previous.config, data);
  config.account = { ...previous.config.account };
  for (const field of accountFields) {
    const value = object(data.account)[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > 50 || !/^[\w ./-]*$/.test(value)) throw new HttpsError('invalid-argument', 'Dados da conta inválidos.');
    config.account[field] = value.trim();
  }
  const root = ref(tenant, env), version = randomUUID();
  const encrypted = seal(config, master, `${root.id}/${version}`);
  await getFirestore().runTransaction(async tx => {
    const current = await tx.get(root);
    if ((current.data()?.version || 'legacy') !== previous.version) throw new HttpsError('aborted', 'Outro administrador alterou os dados. Recarregue.');
    tx.create(root.collection('versions').doc(version), { ...encrypted, createdAt: FieldValue.serverTimestamp() });
    tx.set(root, { tenantId: tenant, environment: env, version, updatedAt: FieldValue.serverTimestamp(), updatedBy: uid });
    tx.create(getFirestore().collection('auditLogs').doc(), { tenantId: tenant, actorId: uid, action: 'bb.settings.updated', environment: env, version, createdAt: FieldValue.serverTimestamp() });
  });
  return settingsSummary(config, version, env);
}
