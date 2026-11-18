import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  configureDemoMandate, DEMO_PROJECT, DEMO_TENANT, parseOptions, selectParliamentarian,
} from '../scripts/configure-demo-mandate.mjs';

const options = { source: 'camara', name: 'Dr. Parlamentar Fictício' };
const deputy = { source: 'camara', id: '12345', name: 'Parlamentar Fictício', uf: 'df', officeCode: '6', officialUrl: 'https://dadosabertos.camara.leg.br/api/v2/deputados/12345' };
const activeDemo = { seedVersion: 'dev-mock-v1', status: 'active', systemMode: 'campaign', branding: { displayName: 'Demo' }, ownerUserId: 'demo-owner' };

function harness(initial = activeDemo, rows = [deputy], changed) {
  let saved = initial ? structuredClone(initial) : undefined;
  const writes = [], paths = [], calls = [];
  const snapshot = value => ({ exists: !!value, data: () => value });
  const ref = { get: async () => snapshot(saved) };
  const db = {
    collection: collection => ({ doc: id => { paths.push(`${collection}/${id}`); return ref; } }),
    runTransaction: async work => work({
      get: async actual => { assert.equal(actual, ref); return snapshot(changed || saved); },
      update: (actual, patch) => { assert.equal(actual, ref); writes.push(patch); saved = { ...saved, ...patch }; },
    }),
  };
  return {
    dependencies: { db, catalog: async source => { calls.push(source); return { rows }; }, timestamp: () => 'server-time' },
    writes, paths, calls, saved: () => saved,
  };
}

test('configuração de Mandato exige Casa e nome explícitos, sem destino ou flags extras', () => {
  assert.deepEqual(parseOptions(['--source=camara', '--name= Dr. Parlamentar Fictício ']), options);
  assert.deepEqual(parseOptions(['--source=senado', '--name=Senadora Fictícia']), { source: 'senado', name: 'Senadora Fictícia' });
  for (const args of [[], ['--source=tse', '--name=Pessoa Fictícia'], ['--source=camara'], ['--name=Pessoa Fictícia'], ['--source=camara', '--name=AB'], ['--source=camara', '--name=Pessoa Fictícia', '--project=production'], ['--source=camara', '--name=Pessoa Fictícia', '--source=senado']]) {
    assert.throws(() => parseOptions(args));
  }
});

test('nome exige correspondência completa, tolerando títulos, acentos e caixa', () => {
  assert.deepEqual(selectParliamentarian([deputy], options), deputy);
  assert.equal(selectParliamentarian([deputy], { ...options, name: 'DEPUTADO PARLAMENTAR FICTICIO' }).id, deputy.id);
  assert.throws(() => selectParliamentarian([deputy], { ...options, name: 'Parlamentar' }), /não encontrado/);
  assert.throws(() => selectParliamentarian([deputy], { ...options, source: 'senado' }), /não encontrado/);
  assert.throws(() => selectParliamentarian([deputy, { ...deputy, id: '99999' }], options), /ambíguo/);
});

test('identidade federal inválida ou catálogo malformado não é aceito', () => {
  assert.throws(() => selectParliamentarian(null, options), /formato inválido/);
  for (const patch of [{ id: 'tse-123' }, { uf: '' }, { officeCode: '8' }]) {
    assert.throws(() => selectParliamentarian([{ ...deputy, ...patch }], options), /incompleta/);
  }
  const senator = { ...deputy, source: 'senado', officeCode: '5', id: 123 };
  assert.equal(selectParliamentarian([senator], { ...options, source: 'senado' }).id, '123');
});

test('vínculo habilita Mandato no tenant fixo sem apagar branding, proprietário ou outros dados', async () => {
  const h = harness();
  assert.deepEqual(await configureDemoMandate(h.dependencies, options), deputy);
  assert.deepEqual(h.paths, [`tenants/${DEMO_TENANT}`]);
  assert.deepEqual(h.calls, ['camara']);
  assert.deepEqual(h.writes, [{ systemMode: 'mandate', parliamentarian: deputy, updatedAt: 'server-time' }]);
  assert.deepEqual(h.saved().branding, activeDemo.branding);
  assert.equal(h.saved().ownerUserId, activeDemo.ownerUserId);
});

test('repetir configuração não duplica nem troca o cliente', async () => {
  const h = harness();
  await configureDemoMandate(h.dependencies, options);
  await configureDemoMandate(h.dependencies, options);
  assert.equal(h.writes.length, 2);
  assert.deepEqual(h.writes[0], h.writes[1]);
  assert.deepEqual(h.paths, [`tenants/${DEMO_TENANT}`, `tenants/${DEMO_TENANT}`]);
});

test('tenant ausente, não fictício ou inativo bloqueia antes de consultar a fonte', async () => {
  for (const tenant of [undefined, { ...activeDemo, seedVersion: 'production' }, { ...activeDemo, status: 'paused' }]) {
    const h = harness(tenant === undefined ? null : tenant);
    await assert.rejects(configureDemoMandate(h.dependencies, options), /Cliente fictício ativo não encontrado/);
    assert.deepEqual(h.calls, []);
    assert.deepEqual(h.writes, []);
  }
});

test('mudança do tenant durante a consulta externa bloqueia a gravação', async () => {
  const h = harness(activeDemo, [deputy], { ...activeDemo, seedVersion: 'other-data' });
  await assert.rejects(configureDemoMandate(h.dependencies, options), /Cliente fictício ativo não encontrado/);
  assert.deepEqual(h.writes, []);
});

test('fonte indisponível, vazia ou ambígua preserva a configuração anterior', async () => {
  for (const rows of [[], [deputy, { ...deputy, id: '99999' }]]) {
    const h = harness(activeDemo, rows);
    await assert.rejects(configureDemoMandate(h.dependencies, options));
    assert.deepEqual(h.writes, []);
    assert.deepEqual(h.saved(), activeDemo);
  }
  const h = harness();
  h.dependencies.catalog = async () => { throw new Error('Fonte indisponível'); };
  await assert.rejects(configureDemoMandate(h.dependencies, options), /Fonte indisponível/);
  assert.deepEqual(h.writes, []);
});

test('entrada executável fixa projeto e emuladores antes de carregar Firebase e reutiliza catálogo oficial', () => {
  const source = readFileSync(new URL('../scripts/configure-demo-mandate.mjs', import.meta.url), 'utf8');
  assert.equal(DEMO_PROJECT, 'demo-campanha-local');
  assert.match(source, /process\.env\.GCLOUD_PROJECT = DEMO_PROJECT/);
  assert.match(source, /process\.env\.FIRESTORE_EMULATOR_HOST = FIRESTORE_HOST/);
  assert.match(source, /const FIRESTORE_HOST = '127\.0\.0\.1:8080'/);
  assert.match(source, /const AUTH_HOST = '127\.0\.0\.1:9099'/);
  assert.ok(source.indexOf('process.env.FIRESTORE_EMULATOR_HOST =') < source.indexOf("require('firebase-admin/app')"));
  assert.match(source, /require\('\.\/lib\/parliamentarians'\)/);
  assert.equal(JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts['seed:mandate'], 'node scripts/configure-demo-mandate.mjs');
  assert.match(readFileSync(new URL('../.dockerignore', import.meta.url), 'utf8'), /^!scripts\/configure-demo-mandate\.mjs$/m);
});
