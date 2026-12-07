import { createTestNavigationSource } from '../app/stitch-test/navigation-source';
import type { AccessScenario } from '../app/stitch-test/access-session';
import type { TeamSourceV2 } from './mandato-navigation-v2';

export function createStitchNavigationSource(environment: string, scenario: AccessScenario): TeamSourceV2 {
  if (environment === 'TEST') return createTestNavigationSource(scenario);
  return { async request(input) {
    const [{ httpsCallable }, { functions }] = await Promise.all([import('firebase/functions'), import('./firebase')]);
    return (await httpsCallable(functions, 'mandatoTeam')(input)).data;
  } };
}
