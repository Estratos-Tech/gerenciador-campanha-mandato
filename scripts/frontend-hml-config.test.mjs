import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';

const config = JSON.parse(readFileSync(new URL('../firebase.frontend.hml.json', import.meta.url), 'utf8'));
const backend = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'));
const compose = readFileSync(new URL('../compose.frontend.hml.yaml', import.meta.url), 'utf8');

test('HML frontend Hosting targets only the registered HML sites', () => {
  assert.deepEqual(config.hosting.map(({ site }) => site).sort(),
    [...firebaseEnvironments.homologacao.hostingSites].sort());
  assert.ok(config.hosting.every(({ site }) => !firebaseEnvironments.producao.hostingSites.includes(site)));
  assert.equal(backend.hosting, undefined);
});

test('HML image build fixes the Firebase project independently of local environment variables', () => {
  assert.match(compose, /NEXT_PUBLIC_FIREBASE_PROJECT_ID: campanha-ulissis-lima-hml/);
  assert.match(compose, /NEXT_PUBLIC_ENABLE_IAM_ADMIN: "false"/);
  assert.doesNotMatch(compose, /campanha-ulissis-lima(?=\s|$)/);
});

test('HML Hosting preserves the finance webhook before routing Next.js to Cloud Run', () => {
  for (const site of config.hosting) {
    assert.equal(site.public, 'frontend/hosting-hml');
    assert.deepEqual(site.rewrites, [
      {
        source: '/integrations/contracts-finance',
        function: { functionId: 'syncCompletedContractToFinance', region: 'southamerica-east1' },
      },
      {
        source: '**',
        run: { serviceId: 'mandato-prime-frontend-hml', region: 'southamerica-east1' },
      },
    ]);
  }
});
