import { createCipheriv, randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT = 'campanha-ulissis-lima-hml';
export const NAME = 'MANDATE_ALERT_SMTP_PASSWORD';
export const PATH = `integrationCredentials/${NAME}`;
const requireRoot = createRequire(new URL('../package.json', import.meta.url));
const RESOURCE = `projects/${PROJECT}/databases/(default)/documents/${PATH}`;
const ENDPOINT = `https://firestore.googleapis.com/v1/${RESOURCE}`;

export function validKey(value) {
  return /^[A-Za-z0-9+/]{43}=$/.test(value) && Buffer.from(value, 'base64').length === 32;
}

export function credentialDocument(password, master, version = randomUUID(), iv = randomBytes(12)) {
  if (typeof password !== 'string' || !password.trim() || password.length > 4096)
    throw new Error('Informe uma senha SMTP não vazia de até 4096 caracteres.');
  if (!validKey(master)) throw new Error('A chave de proteção de HML está ausente ou inválida.');
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(version) || iv.length !== 12)
    throw new Error('Revisão ou IV inválido.');
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(master, 'base64'), iv);
  cipher.setAAD(Buffer.from(`integration-credentials:${PROJECT}:${NAME}:${version}`));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ value: password })), cipher.final()]);
  return {
    projectId: PROJECT, scope: 'platform', enabled: true, version,
    encrypted: { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') },
  };
}

function secretFromFirebase() {
  const firebase = fileURLToPath(new URL('../node_modules/.bin/firebase', import.meta.url));
  const result = spawnSync(firebase, ['functions:secrets:access', 'BB_BANK_CONFIG_KEY', '--project', PROJECT], {
    encoding: 'utf8', maxBuffer: 1024 * 1024, env: { ...process.env, FIREBASE_CLI_DISABLE_UPDATE_CHECK: '1' },
  });
  if (result.error || result.status !== 0) throw new Error('Não foi possível acessar BB_BANK_CONFIG_KEY de HML pelo Firebase CLI. Confira login e permissão de leitura.');
  const key = result.stdout.trim();
  if (!validKey(key)) throw new Error('BB_BANK_CONFIG_KEY de HML não tem o formato esperado.');
  return key;
}

function firebaseCliAccessToken() {
  const auth = requireRoot('firebase-tools/lib/auth');
  const api = requireRoot('firebase-tools/lib/apiv2');
  const account = auth.getProjectDefaultAccount(process.cwd()) || auth.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token)
    throw new Error('Firebase CLI não autenticada. Execute npm run firebase:login e tente novamente.');
  auth.setRefreshToken(account.tokens.refresh_token);
  return () => api.getAccessToken();
}

export function firestoreBody(document) {
  const fields = Object.fromEntries(Object.entries(document).map(([name, value]) => [name,
    typeof value === 'string' ? { stringValue: value } : typeof value === 'boolean' ? { booleanValue: value } :
      { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, { stringValue: item }])) } },
  ]));
  return { name: RESOURCE, fields };
}

async function firestoreRequest(getToken, method, url, body) {
  const response = await fetch(url, {
    method, headers: { Authorization: `Bearer ${await getToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'error', signal: AbortSignal.timeout(20000),
  });
  if (method === 'GET' && response.status === 404) return null;
  if (!response.ok) throw new Error(`Firestore HML recusou ${method} (${response.status}). Confira permissão e projeto; nenhuma credencial foi impressa.`);
  return response.json();
}

export function writeUrl(previousUpdateTime) {
  const url = new URL(ENDPOINT);
  if (previousUpdateTime) url.searchParams.set('currentDocument.updateTime', previousUpdateTime);
  else url.searchParams.set('currentDocument.exists', 'false');
  return url.toString();
}

function readHidden(prompt) {
  if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stdin.setRawMode)
    throw new Error('Execute em um terminal interativo para digitar a senha sem eco.');
  return new Promise((resolve, reject) => {
    let value = '';
    process.stdout.write(prompt);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    const finish = (error) => {
      process.stdin.off('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const onData = (chunk) => {
      for (const char of String(chunk)) {
        if (char === '\r' || char === '\n') { finish(); return; }
        if (char === '\u0003') { finish(new Error('Operação cancelada.')); return; }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else if (char >= ' ' && char !== '\u007f') value += char;
      }
    };
    process.stdin.on('data', onData);
  });
}

export async function main(args = process.argv.slice(2)) {
  if (args.length > 1 || args.some(arg => arg !== '--rotate'))
    throw new Error('Uso: npm run smtp:provision:hml [-- --rotate]');
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error('Execute em um terminal interativo para digitar a senha sem eco.');
  if (process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Remova FIRESTORE_EMULATOR_HOST: esta operação exige o Firestore remoto de HML.');
  for (const project of [process.env.GCLOUD_PROJECT, process.env.GOOGLE_CLOUD_PROJECT])
    if (project && project !== PROJECT) throw new Error('O ambiente seleciona outro projeto. Use credenciais de homologação.');

  const getToken = firebaseCliAccessToken();
  const readUrl = new URL(ENDPOINT);
  for (const field of ['projectId', 'scope', 'tenantId']) readUrl.searchParams.append('mask.fieldPaths', field);
  const previous = await firestoreRequest(getToken, 'GET', readUrl.toString());
  if (previous && !args.includes('--rotate'))
    throw new Error('A credencial já existe. Para substituí-la, execute com --rotate.');
  if (!previous && args.includes('--rotate'))
    throw new Error('A credencial não existe; execute sem --rotate para criá-la.');
  if (previous && (previous.fields?.projectId?.stringValue !== PROJECT || previous.fields?.scope?.stringValue !== 'platform' || previous.fields?.tenantId))
    throw new Error('O registro existente tem escopo inesperado; nenhuma alteração foi feita.');
  if (previous && !previous.updateTime) throw new Error('O Firestore não informou a revisão atual; nenhuma alteração foi feita.');

  const master = secretFromFirebase();
  const password = await readHidden('Senha SMTP da caixa Hostinger (entrada oculta): ');
  const document = credentialDocument(password, master);
  await firestoreRequest(getToken, 'PATCH', writeUrl(previous?.updateTime), firestoreBody(document));
  process.stdout.write(`Credencial cifrada gravada em ${PROJECT}/${PATH}; revisão ${document.version}.\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
