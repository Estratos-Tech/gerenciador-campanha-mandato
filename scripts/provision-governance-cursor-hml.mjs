import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const requireRoot = createRequire(new URL('../package.json', import.meta.url));
const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
export const PROJECT = 'campanha-ulissis-lima-hml';
export const NAME = 'MANDATO_GOVERNANCE_CURSOR_KEY';
const path = `integrationCredentials/${NAME}`;
export function cursorDocument(master, value = randomBytes(32).toString('base64url'), version = randomUUID()) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value) || Buffer.from(value, 'base64url').length !== 32)
    throw Error('Formato da chave de paginação inválido.');
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(version)) throw Error('Revisão inválida.');
  const { sealProtectedConfiguration } = requireFunctions('./lib/integration-credentials');
  return { projectId: PROJECT, scope: 'platform', enabled: true, version,
    encrypted: sealProtectedConfiguration({ value }, master, `integration-credentials:${PROJECT}:${NAME}:${version}`) };
}
export async function main(args = process.argv.slice(2)) {
  if (args.length !== 1 || !['--preview', '--apply'].includes(args[0])) throw Error('Use --preview ou --apply. Não há rotação automática.');
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST || [process.env.GCLOUD_PROJECT, process.env.GOOGLE_CLOUD_PROJECT].some(p => p && p !== PROJECT)) throw Error('Somente HML remoto.');
  const cli = requireRoot('firebase-tools/lib/auth');
  const account = cli.getProjectDefaultAccount(process.cwd()) || cli.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token) throw Error('Identidade administrativa indisponível.');
  cli.setRefreshToken(account.tokens.refresh_token);
  async function api(url, method = 'GET', body) {
    const token = await requireRoot('firebase-tools/lib/apiv2').getAccessToken();
    const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60000) });
    if (method === 'GET' && r.status === 404) return null;
    if (!r.ok) throw Error('API HML HTTP ' + r.status); return r.json();
  }
  const endpoint = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${path}`;
  const existing = await api(endpoint + '?mask.fieldPaths=version');
  if (existing) throw Error('Chave já cadastrada; não substituir ou rotacionar por este comando.');
  const f = await api(`https://cloudfunctions.googleapis.com/v2/projects/${PROJECT}/locations/southamerica-east1/functions/mandatoTeam`);
  const bound = f?.serviceConfig?.secretEnvironmentVariables?.find(s => s.key === 'BB_BANK_CONFIG_KEY');
  if (!bound || ![PROJECT, '110983028593'].includes(bound.projectId) || bound.secret !== 'BB_BANK_CONFIG_KEY' || !/^(latest|\d+)$/.test(bound.version)) throw Error('Proteção implantada requer revisão.');
  if (args[0] === '--preview') { console.log(JSON.stringify({ project: PROJECT, path, exists: false, protectionBound: true, action: 'create-only', grantsChanged: false })); return; }
  const folder = new URL('../.local/stitch-governance-cursor/', import.meta.url), receiptFile = new URL('./result.json', folder);
  if (existsSync(receiptFile)) throw Error('Recibo já existe; inspecionar antes de repetir a escrita.');
  let master;
  try { master = execFileSync('gcloud', ['secrets', 'versions', 'access', bound.version, '--secret=BB_BANK_CONFIG_KEY', '--project=' + PROJECT], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }).trim(); }
  catch { throw Error('Proteção existente de HML indisponível.'); }
  const value = randomBytes(32).toString('base64url'), document = cursorDocument(master, value);
  const encode = x => typeof x === 'string' ? { stringValue: x } : typeof x === 'boolean' ? { booleanValue: x } : { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k,v]) => [k, encode(v)])) } };
  const decode = x => 'stringValue' in x ? x.stringValue : 'booleanValue' in x ? x.booleanValue : Object.fromEntries(Object.entries(x.mapValue.fields).map(([k,v]) => [k,decode(v)]));
  const receipt = { project: PROJECT, path, version: document.version, state: 'submitting', protectionVersion: bound.version, submittedAt: new Date().toISOString() };
  mkdirSync(folder, { recursive: true, mode: 0o700 }); const save = () => writeFileSync(receiptFile, JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 }); save();
  await api(endpoint + '?currentDocument.exists=false', 'PATCH', { fields: Object.fromEntries(Object.entries(document).map(([k,v]) => [k,encode(v)])) });
  const remote = await api(endpoint); const fields = Object.fromEntries(Object.entries(remote.fields).map(([k,v]) => [k,decode(v)]));
  const { readFirestoreIntegrationCredential } = requireFunctions('./lib/integration-credentials');
  const opened = await readFirestoreIntegrationCredential(NAME, { projectId: PROJECT, readDocument: async () => fields, encryptionKey: () => master });
  if (opened.value !== value || fields.version !== document.version) throw Error('Verificação do cadastro divergiu.');
  receipt.state = 'created_and_decryption_verified'; receipt.verifiedAt = new Date().toISOString(); save();
  console.log(JSON.stringify({ project: PROJECT, path, state: receipt.state, grantsChanged: false, protectionKeyChanged: false }));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exitCode = 1; });
