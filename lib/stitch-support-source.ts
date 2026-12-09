import { createTestSupportSource, type SupportRequest } from '../app/stitch-test/support-source';
import type { PlatformScenario } from '../app/stitch-test/platform-source';
export function createStitchSupportSource(environment: string, scenario: PlatformScenario) {
  if (environment === 'TEST') return createTestSupportSource(scenario);
  return { async request(input: SupportRequest): Promise<unknown> {
    const [{ httpsCallable }, { functions }, { ensureAppCheck }] = await Promise.all([import('firebase/functions'), import('./firebase'), import('./firebase-app-check')]);
    if (input.version === 2) ensureAppCheck();
    return (await httpsCallable(functions, input.version === 2 ? 'mandatoTeam' : 'mandatoPlatform')(input)).data;
  } };
}
