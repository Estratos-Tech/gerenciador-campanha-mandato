#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import registry from '../functions/src/firebase-environments.json' with { type: 'json' };

const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = requireFunctions('firebase-admin/app');
const { getAuth } = requireFunctions('firebase-admin/auth');
const { FieldValue, getFirestore } = requireFunctions('firebase-admin/firestore');
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const markerPath = 'platformBootstrap/initialAdmin';

function isMissingAdc(error) {
  const message = [error?.message, error?.cause?.message].filter(Boolean).join(' ');
  return /Could not load the default credentials|failed to fetch a valid Google OAuth2 access token|Could not refresh access token/i.test(message);
}

function loginWithGcloud() {
  console.warn('\nCredenciais ADC ausentes ou expiradas. Vou iniciar o login do Google Cloud.');
  const runLogin = args => spawnSync('gcloud', args, { stdio: 'inherit' });
  let result = runLogin(['auth', 'application-default', 'login']);
  if (result.error?.code === 'ENOENT') throw new Error('gcloud não encontrado. Instale o Google Cloud CLI e execute novamente.');
  if (result.error) throw new Error(`Não foi possível iniciar o login ADC: ${result.error.message}`);
  if (result.status !== 0) {
    console.warn('\nO login padrão não concluiu. Tentando novamente sem abrir o navegador automaticamente.');
    result = runLogin(['auth', 'application-default', 'login', '--no-launch-browser']);
    if (result.error) throw new Error(`Não foi possível iniciar o login ADC sem navegador: ${result.error.message}`);
    if (result.status !== 0) throw new Error('Login ADC não concluído; bootstrap cancelado. Abra o link impresso pelo gcloud, entre na conta correta, aceite cloud-platform e os demais escopos solicitados, e informe o código retornado.');
  }
}

function targetFor(environment) {
  if (!Object.hasOwn(registry, environment)) throw new Error('Use homologacao ou producao.');
  const projectId = registry[environment].projectId;
  return {
    environment,
    projectId,
    confirmation: `${environment === 'producao' ? 'PRODUCAO' : 'HOMOLOGACAO'} ${projectId}`,
  };
}

function assertEnvironment(target) {
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw new Error('Remova as variáveis de emulador: este comando aceita somente Firebase remoto.');
  for (const name of ['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT']) {
    if (process.env[name] && process.env[name] !== target.projectId)
      throw new Error(`${name} aponta para outro projeto; comando cancelado.`);
  }
  if (process.env.FIREBASE_CONFIG) {
    let config;
    try { config = JSON.parse(process.env.FIREBASE_CONFIG); } catch { throw new Error('FIREBASE_CONFIG inválido.'); }
    if (config.projectId && config.projectId !== target.projectId)
      throw new Error('FIREBASE_CONFIG aponta para outro projeto; comando cancelado.');
  }
}

async function readHidden(prompt) {
  const input = process.stdin;
  if (!input.isTTY || !process.stdout.isTTY || typeof input.setRawMode !== 'function')
    throw new Error('Execute em um terminal interativo para digitar a senha sem exibi-la.');
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error) => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const onData = (chunk) => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003') return finish(new Error('Operação cancelada.'));
        if (char === '\r' || char === '\n') return finish();
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else if (char >= ' ') value += char;
      }
    };
    process.stdout.write(prompt);
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}

function isPlatformAdmin(data, email) {
  return data?.active === true && data.role === 'admin' && data.platformRole === 'platform_admin' &&
    data.accessScope === 'full' && String(data.email || '').toLowerCase() === email;
}

async function readAccount(auth, uid, email) {
  try {
    const user = await auth.getUser(uid);
    if (user.email?.toLowerCase() !== email) throw new Error('A reserva aponta para uma conta Auth diferente; conciliação manual necessária.');
    return user;
  } catch (error) {
    if (error?.code === 'auth/user-not-found') return null;
    throw error;
  }
}

async function findAuthByEmail(auth, email) {
  try { return await auth.getUserByEmail(email); }
  catch (error) {
    if (error?.code === 'auth/user-not-found') return null;
    throw error;
  }
}

async function reserveBootstrap(db, { uid, email, emailHash }) {
  const marker = db.doc(markerPath);
  const profile = db.collection('users').doc(uid);
  return db.runTransaction(async tx => {
    const markerSnapshot = await tx.get(marker);
    const profileSnapshot = await tx.get(profile);
    const adminsSnapshot = await tx.get(db.collection('users').where('platformRole', '==', 'platform_admin').limit(1));
    const profilesByEmail = await tx.get(db.collection('users').where('email', '==', email).limit(1));
    if (markerSnapshot.exists) {
      const saved = markerSnapshot.data();
      if (saved.state === 'provisioning' && saved.uid === uid && saved.emailHash === emailHash) return 'resume';
      if (saved.state === 'active' && saved.uid === uid && saved.emailHash === emailHash &&
          isPlatformAdmin(profileSnapshot.data(), email)) return 'already-active';
      throw new Error('O bootstrap inicial já está reservado para outra conta; nenhuma alteração foi feita.');
    }
    if (!adminsSnapshot.empty) throw new Error('Já existe um perfil platform_admin. O bootstrap inicial não cria outro.');
    if (profileSnapshot.exists || !profilesByEmail.empty)
      throw new Error('Já existe um perfil Firestore para esta conta; revisão administrativa necessária.');
    tx.create(marker, {
      uid,
      emailHash,
      state: 'provisioning',
      origin: 'cli',
      requestedAt: FieldValue.serverTimestamp(),
    });
    return 'reserved';
  });
}

async function createOrResumeProfile(db, { uid, email, name, emailHash }) {
  const marker = db.doc(markerPath);
  const profile = db.collection('users').doc(uid);
  return db.runTransaction(async tx => {
    const markerSnapshot = await tx.get(marker);
    const profileSnapshot = await tx.get(profile);
    const adminsSnapshot = await tx.get(db.collection('users').where('platformRole', '==', 'platform_admin').limit(2));
    const saved = markerSnapshot.data();
    if (!markerSnapshot.exists || saved.uid !== uid || saved.emailHash !== emailHash || saved.state !== 'provisioning')
      throw new Error('A reserva mudou; confira o projeto e peça conciliação antes de tentar novamente.');
    const otherAdmins = adminsSnapshot.docs.filter(item => item.id !== uid);
    if (otherAdmins.length) throw new Error('Outro superadmin foi criado durante a operação; conciliação manual necessária.');
    const existing = profileSnapshot.data();
    if (profileSnapshot.exists && !isPlatformAdmin(existing, email))
      throw new Error('O perfil Firestore existente não corresponde ao bootstrap; conciliação manual necessária.');
    if (!profileSnapshot.exists) tx.create(profile, {
      name,
      email,
      role: 'admin',
      platformRole: 'platform_admin',
      accessScope: 'full',
      active: true,
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(marker, {
      state: 'active',
      establishedAt: FieldValue.serverTimestamp(),
    });
    return { created: !profileSnapshot.exists };
  });
}

export async function bootstrapAdmin(environment) {
  const target = targetFor(environment);
  assertEnvironment(target);
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error('Este bootstrap exige terminal interativo; não passe credenciais por argumentos ou variáveis.');

  console.log(`Bootstrap do superadmin inicial — ${target.environment}: ${target.projectId}`);
  if (environment === 'producao') console.warn('ATENÇÃO: isso cria autoridade global no projeto de PRODUÇÃO.');
  const prompts = createInterface({ input: process.stdin, output: process.stdout });
  let email;
  let name;
  let confirmation;
  try {
    email = (await prompts.question('E-mail do superadmin: ')).trim().toLowerCase();
    name = (await prompts.question('Nome de exibição: ')).trim();
    confirmation = (await prompts.question(`Digite exatamente "${target.confirmation}" para continuar: `)).trim();
  } finally { prompts.close(); }
  if (!emailPattern.test(email) || email.length > 254) throw new Error('Informe um e-mail válido.');
  if (!name || name.length > 160) throw new Error('Informe um nome de até 160 caracteres.');
  if (confirmation !== target.confirmation) throw new Error('Confirmação do projeto não corresponde; nenhuma alteração foi feita.');

  let app = initializeApp({ credential: applicationDefault(), projectId: target.projectId }, `bootstrap-admin-${randomUUID()}`);
  let auth = getAuth(app);
  let db = getFirestore(app);
  const emailHash = createHash('sha256').update(email).digest('hex');
  try {
    let preflight;
    try {
      preflight = await Promise.all([db.doc(markerPath).get(), findAuthByEmail(auth, email)]);
    } catch (error) {
      if (!isMissingAdc(error)) throw error;
      await deleteApp(app);
      app = null;
      loginWithGcloud();
      app = initializeApp({ credential: applicationDefault(), projectId: target.projectId }, `bootstrap-admin-${randomUUID()}`);
      auth = getAuth(app);
      db = getFirestore(app);
      preflight = await Promise.all([db.doc(markerPath).get(), findAuthByEmail(auth, email)]);
    }
    const [markerSnapshot, existingAuth] = preflight;
    let uid;
    let reservedState;
    if (markerSnapshot.exists) {
      const marker = markerSnapshot.data();
      if (marker.state === 'active' && marker.emailHash === emailHash && marker.uid) {
        const profile = (await db.collection('users').doc(marker.uid).get()).data();
        if (existingAuth?.uid === marker.uid && isPlatformAdmin(profile, email)) {
          console.log('Este superadmin já está inicializado. Nenhuma senha ou perfil foi alterado.');
          return;
        }
        throw new Error('O marcador ativo não corresponde a uma conta Auth e perfil íntegros; revisão administrativa necessária.');
      }
      if (marker.state !== 'provisioning' || marker.emailHash !== emailHash || !marker.uid)
        throw new Error('O bootstrap inicial já está reservado para outra conta; nenhuma alteração foi feita.');
      uid = marker.uid;
      reservedState = 'resume';
    } else {
      if (existingAuth && existingAuth.disabled) throw new Error('A conta Auth existente está desativada; revisão administrativa necessária.');
      uid = existingAuth?.uid || randomUUID();
      reservedState = await reserveBootstrap(db, { uid, email, emailHash });
      if (reservedState === 'already-active') {
        console.log('Este superadmin já está inicializado. Nenhuma senha ou perfil foi alterado.');
        return;
      }
      if (existingAuth) console.log('A conta Auth já existe; a senha dela não será alterada.');
    }

    let authUser = await readAccount(auth, uid, email);
    if (!authUser) {
      if (existingAuth && existingAuth.uid !== uid)
        throw new Error('O e-mail pertence a outro UID; nenhuma conta será reatribuída.');
      const password = await readHidden('Senha inicial (mínimo 12 caracteres): ');
      const repeated = await readHidden('Repita a senha: ');
      if (password.length < 12 || password.length > 1024) throw new Error('A senha deve ter entre 12 e 1024 caracteres.');
      if (password !== repeated) throw new Error('As senhas não coincidem.');
      try {
        authUser = await auth.createUser({ uid, email, password, displayName: name, emailVerified: false, disabled: false });
      } catch (error) {
        // A resposta do Auth pode ser incerta; recover only the UID already reserved above.
        authUser = await readAccount(auth, uid, email);
        if (!authUser) throw new Error(`Não foi possível criar a conta Auth (${error?.code || 'erro'}). A reserva permanece para retomada segura.`);
      }
    }
    if (authUser.disabled) throw new Error('A conta Auth está desativada; nenhuma alteração foi feita.');
    const result = await createOrResumeProfile(db, { uid, email, name: authUser.displayName || name, emailHash });
    console.log(`${result.created ? 'Superadmin criado' : 'Bootstrap concluído'} em ${target.projectId}.`);
    console.log(`E-mail: ${email}`);
    console.log(`UID: ${uid}`);
    console.log('A senha não foi exibida nem gravada no Firestore. Salve-a em um gerenciador seguro.');
  } finally {
    if (app) await deleteApp(app);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  bootstrapAdmin(process.argv[2]).catch(error => {
    console.error(`Bootstrap não concluído: ${error?.message || 'erro inesperado'}`);
    process.exitCode = 1;
  });
}
