import { createMandatoSession } from '../../lib/mandato-session';
import { testInvitedEmailMatches } from './platform-source';
import { createStitchAccessSource } from '../../lib/stitch-access-source';

export type AccessScenario = 'available' | 'invited' | 'platform' | 'unbound' | 'tenant-unavailable' | 'credentials' | 'blocked' | 'unavailable' | 'incompatible' | 'navigation-unavailable' | 'navigation-denied' | 'navigation-invalid' | 'navigation-empty' | 'navigation-readonly' | 'navigation-agenda-readonly' | 'navigation-news' | 'navigation-research' | 'navigation-c08' | 'navigation-c08-no-events';

/** Synthetic identity and C01 responses stay in memory and never reach Firebase. */
export function createTestAccessSession(scenario: AccessScenario) {
  const source = createStitchAccessSource('TEST', scenario);
  let observer: ((user: { uid: string } | null) => void) | undefined;
  return createMandatoSession({
    observe(listener) { observer = listener; queueMicrotask(() => { if (observer === listener) listener(null); }); return () => { if (observer === listener) observer = undefined; }; },
    async authenticate(email) {
      if (scenario === 'invited' && !testInvitedEmailMatches('test-invited', email)) throw { code: 'auth/invalid-credential' };
      if (scenario === 'credentials') throw { code: 'auth/invalid-credential' };
      observer?.({ uid: scenario === 'platform' ? 'test-platform-admin' : scenario === 'invited' ? 'test-invited' : 'test-assessor' });
    },
    resolve: () => source.request({}),
    async signOut() { observer?.(null); },
  });
}
