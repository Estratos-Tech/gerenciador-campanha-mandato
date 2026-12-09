import { createTestOnboardingSource, type OnboardingRequest } from '../app/stitch-test/onboarding-source';
export function createStitchOnboardingSource(environment: string) {
  if (environment === 'TEST') return createTestOnboardingSource();
  return {
    markManagerReady() { throw new Error('Disponível somente em TEST'); },
    async request(input: OnboardingRequest): Promise<unknown> {
      const [{ httpsCallable }, { functions }] = await Promise.all([import('firebase/functions'), import('./firebase')]);
      return (await httpsCallable(functions, 'mandatoOnboarding')(input)).data;
    },
  };
}
