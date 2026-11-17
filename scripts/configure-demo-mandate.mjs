#!/usr/bin/env node

import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEMO_PROJECT = 'demo-campanha-local';
export const DEMO_TENANT = 'demo-campanha-2026';
const SEED_VERSION = 'dev-mock-v1';
const FIRESTORE_HOST = '127.0.0.1:8080';
const AUTH_HOST = '127.0.0.1:9099';

export function parseOptions(args) {
  const options = {};
  for (const arg of args) {
    const match = /^(--source|--name)=(.+)$/.exec(arg);
    if (!match || Object.hasOwn(options, match[1].slice(2))) {
      throw new Error('Use --source=camara|senado e --name="Nome completo oficial", sem opções adicionais.');
    }
    options[match[1].slice(2)] = match[2].trim();
  }
  if (!['camara', 'senado'].includes(options.source) || !options.name || options.name.length < 5 || options.name.length > 150) {
    throw new Error('Informe --source=camara|senado e --name="Nome completo oficial".');
  }
  return options;
}

function normalizedName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(?:dr|dra|doutor|doutora|deputado|deputada|senador|senadora)\s+/, '');
}

export function selectParliamentarian(rows, { source, name }) {
  if (!Array.isArray(rows)) throw new Error('Catálogo oficial em formato inválido.');
  const matches = rows.filter(row => row?.source === source && normalizedName(row.name) === normalizedName(name));
  if (matches.length !== 1) {
    throw new Error(matches.length ? 'Nome ambíguo no catálogo oficial; nenhum vínculo foi alterado.' : 'Parlamentar não encontrado nesta Casa. Confira o nome oficial; nenhum vínculo foi alterado.');
  }
  const person = matches[0];
  if (!/^\d+$/.test(String(person.id)) || !/^[a-z]{2}$/.test(person.uf || '') ||
      person.officeCode !== (source === 'camara' ? '6' : '5')) {
    throw new Error('Identidade federal incompleta no catálogo oficial; nenhum vínculo foi alterado.');
  }
  return { ...person, id: String(person.id) };
}

function assertDemoTenant(snapshot) {
  const tenant = snapshot.data();
  if (!snapshot.exists || tenant?.seedVersion !== SEED_VERSION || tenant.status !== 'active') {
    throw new Error('Cliente fictício ativo não encontrado. Execute primeiro npm run seed:dev nos emuladores locais.');
  }
}

export async function configureDemoMandate({ db, catalog, timestamp }, options) {
  const ref = db.collection('tenants').doc(DEMO_TENANT);
  assertDemoTenant(await ref.get());
  const { rows } = await catalog(options.source);
  const parliamentarian = selectParliamentarian(rows, options);
  await db.runTransaction(async transaction => {
    // Recheck after the public HTTP lookup; never overwrite a replaced/non-demo tenant.
    assertDemoTenant(await transaction.get(ref));
    transaction.update(ref, { systemMode: 'mandate', parliamentarian, updatedAt: timestamp() });
  });
  return parliamentarian;
}

export async function main(args = process.argv.slice(2)) {
  const options = parseOptions(args);
  // Never read .firebaserc, production snapshots, or destination overrides from the host.
  process.env.GCLOUD_PROJECT = DEMO_PROJECT;
  process.env.GOOGLE_CLOUD_PROJECT = DEMO_PROJECT;
  process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: DEMO_PROJECT });
  process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_HOST;
  process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
  try {
    await Promise.all([FIRESTORE_HOST, AUTH_HOST].map(async host => {
      const response = await fetch(`http://${host}/`, { signal: AbortSignal.timeout(1500) });
      await response.body?.cancel();
    }));
  } catch {
    throw new Error('Auth e Firestore locais precisam estar disponíveis. Inicie o Docker ou npm run dev:backend.');
  }
  const require = createRequire(new URL('../functions/package.json', import.meta.url));
  const { initializeApp } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  const app = initializeApp({ projectId: DEMO_PROJECT });
  try {
    // Reuse the same official catalog as the platform's parliamentarian selector.
    const { parliamentarianCatalog } = require('./lib/parliamentarians');
    const parliamentarian = await configureDemoMandate({
      db: getFirestore(app), catalog: parliamentarianCatalog, timestamp: () => FieldValue.serverTimestamp(),
    }, options);
    console.log(`Demonstração local em Mandato: ${parliamentarian.name} (${parliamentarian.source}:${parliamentarian.id}).`);
    console.log('Dados operacionais continuam fictícios. Nenhuma comunicação, pagamento ou sincronização foi disparada.');
    console.log('Recarregue http://127.0.0.1:5173/comunicacao ou http://127.0.0.1:5173/notas-taquigraficas.');
  } finally {
    await app.delete();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
