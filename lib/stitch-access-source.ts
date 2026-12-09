import { createTestAccessSource } from '../app/stitch-test/access-source';
import type { AccessScenario } from '../app/stitch-test/access-session';

/** The C01 request boundary selects the fixture before importing the Firebase transport. */
export function createStitchAccessSource(environment: string, scenario: AccessScenario) {
  if (environment === 'TEST') return createTestAccessSource(scenario);
  return { async request(input: Record<string, unknown>): Promise<unknown> {
    const [{ httpsCallable }, { functions }] = await Promise.all([import('firebase/functions'), import('./firebase')]);
    return (await httpsCallable(functions, 'getMandatoAccess')(input)).data;
  } };
}
