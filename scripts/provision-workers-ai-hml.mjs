#!/usr/bin/env node
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT = 'campanha-ulissis-lima-hml';
export const PATH = 'whatsappAssistantPrivate/integration';
const RESOURCE = `projects/${PROJECT}/databases/(default)/documents/${PATH}`;
const ENDPOINT = `https://firestore.googleapis.com/v1/${RESOURCE}`;
const requireRoot = createRequire(new URL('../package.json', import.meta.url));
const AAD = 'whatsapp-assistant-v1';

function validKey(key) { return /^[A-Za-z0-9+/]{43}=$/.test(key) && Buffer.from(key, 'base64').length === 32; }

export function openConfiguration(encrypted, master) {
  if (!validKey(master)) throw new Error('A chave de proteção de HML está ausente ou inválida.');
  if (!encrypted || !['iv', 'tag', 'ciphertext'].every(name => typeof encrypted[name] === 'string'))
    throw new Error('O cadastro existente não possui um envelope cifrado válido.');
  try {
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(master, 'base64'), Buffer.from(encrypted.iv, 'base64'));
    decipher.setAAD(Buffer.from(AAD));
    decipher.setAuthTag(Buffer.from(encrypted.tag, 'base64'));
    const value = JSON.parse(Buffer.concat([decipher.update(Buffer.from(encrypted.ciphertext, 'base64')), decipher.final()]).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Formato inválido');
    return value;
  } catch { throw new Error('Não foi possível abrir o cadastro existente com a chave de HML. Nenhuma alteração foi feita.'); }
}

export function updatedConfiguration(previous, accountId, aiToken, master, iv = randomBytes(12)) {
  if (!/^[a-f0-9]{32}$/.test(accountId)) throw new Error('Cloudflare Account ID deve conter 32 caracteres hexadecimais minúsculos.');
  if (typeof aiToken !== 'string' || !aiToken.trim() || aiToken.length > 5000) throw new Error('Informe um token Workers AI não vazio de até 5000 caracteres.');
  if (!validKey(master) || iv.length !== 12) throw new Error('Chave de proteção ou IV inválido.');
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(master, 'base64'), iv);
  cipher.setAAD(Buffer.from(AAD));
  const content = { ...previous, accountId, aiToken: aiToken.trim() };
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(content)), cipher.final()]).toString('base64');
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext };
}

export function firestoreBody(encrypted, version, create) {
  const fields = {
    encrypted: { mapValue: { fields: Object.fromEntries(Object.entries(encrypted).map(([key, value]) => [key, { stringValue: value }])) } },
    version: { stringValue: version },
  };
  if (create) fields.enabled = { booleanValue: false };
  return { name: RESOURCE, fields };
}

export function writeUrl(previousUpdateTime) {
  const url = new URL(ENDPOINT);
  for (const field of ['encrypted', 'version', ...(previousUpdateTime ? [] : ['enabled'])]) url.searchParams.append('updateMask.fieldPaths', field);
  if (previousUpdateTime) url.searchParams.set('currentDocument.updateTime', previousUpdateTime);
  else url.searchParams.set('currentDocument.exists', 'false');
  return url.toString();
}

function firebaseCliAccessToken() {
  const auth = requireRoot('firebase-tools/lib/auth');
  const api = requireRoot('firebase-tools/lib/apiv2');
  const account = auth.getProjectDefaultAccount(process.cwd()) || auth.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token) throw new Error('Firebase CLI não autenticada. Execute npm run firebase:login.');
  auth.setRefreshToken(account.tokens.refresh_token);
  return () => api.getAccessToken();
}

function secretFromFirebase() {
  const firebase = fileURLToPath(new URL('../node_modules/.bin/firebase', import.meta.url));
  const result = spawnSync(firebase, ['functions:secrets:access', 'BB_BANK_CONFIG_KEY', '--project', PROJECT], {
    encoding: 'utf8', maxBuffer: 1024 * 1024, env: { ...process.env, FIREBASE_CLI_DISABLE_UPDATE_CHECK: '1' },
  });
  if (result.error || result.status !== 0) throw new Error('Não foi possível acessar BB_BANK_CONFIG_KEY de HML. Confira login e permissão de leitura.');
  const key = result.stdout.trim();
  if (!validKey(key)) throw new Error('BB_BANK_CONFIG_KEY de HML não tem o formato esperado.');
  return key;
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

function promptTTY(label, hidden) {
  if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stdin.setRawMode)
    throw new Error('Execute em um terminal interativo para informar as credenciais.');
  return new Promise((resolve, reject) => {
    let value = '';
    process.stdout.write(label);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    const finish = error => {
      process.stdin.off('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const onData = chunk => {
      for (const char of String(chunk)) {
        if (char === '\r' || char === '\n') { finish(); return; }
        if (char === '\u0003') { finish(new Error('Operação cancelada.')); return; }
        if (char === '\u007f' || char === '\b') { if (value) { value = value.slice(0, -1); if (!hidden) process.stdout.write('\b \b'); } }
        else if (char >= ' ' && char !== '\u007f') { value += char; if (!hidden) process.stdout.write(char); }
      }
    };
    process.stdin.on('data', onData);
  });
}

export async function main(args = process.argv.slice(2)) {
  if (args.length) throw new Error('Uso: npm run workers-ai:provision:hml');
  if (process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Remova FIRESTORE_EMULATOR_HOST: esta operação exige o Firestore remoto de HML.');
  for (const project of [process.env.GCLOUD_PROJECT, process.env.GOOGLE_CLOUD_PROJECT])
    if (project && project !== PROJECT) throw new Error('O ambiente seleciona outro projeto. Use credenciais de homologação.');
  const getToken = firebaseCliAccessToken();
  const previous = await firestoreRequest(getToken, 'GET', ENDPOINT);
  if (previous && !previous.updateTime) throw new Error('O Firestore não informou a revisão atual; nenhuma alteração foi feita.');
  const master = secretFromFirebase();
  const existing = previous ? openConfiguration(Object.fromEntries(Object.entries(previous.fields?.encrypted?.mapValue?.fields || {}).map(([key, value]) => [key, value.stringValue])), master) : {};
  const accountId = await promptTTY('Cloudflare Account ID: ', false);
  const aiToken = await promptTTY('Workers AI token (entrada oculta): ', true);
  const encrypted = updatedConfiguration(existing, accountId.trim(), aiToken, master);
  const version = randomUUID();
  await firestoreRequest(getToken, 'PATCH', writeUrl(previous?.updateTime), firestoreBody(encrypted, version, !previous));
  process.stdout.write(`Workers AI cadastrado de forma cifrada em ${PROJECT}/${PATH}; revisão ${version}.\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
