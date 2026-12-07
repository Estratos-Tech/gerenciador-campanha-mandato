import { firebaseEnvironments } from '../../lib/firebase-environments.mjs';

// Public, synthetic compile marker. Never used for attestation, dev or deployment.
export const fixtureAppCheckSiteKey = 'compile-only-app-check-site-key-fixture';

// Test/build configuration only. Never exported to development or deployment.
export function fixtureWebConfig(environment = 'homologacao') {
  const { projectId, projectNumber } = firebaseEnvironments[environment];
  return {
    apiKey: 'compile-only-fixture',
    projectId,
    authDomain: `${projectId}.firebaseapp.com`,
    storageBucket: `${projectId}.firebasestorage.app`,
    messagingSenderId: projectNumber,
    appId: `1:${projectNumber}:web:fixture`,
  };
}
