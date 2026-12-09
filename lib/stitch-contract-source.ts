import type { ContractSource } from './mandato-workbench';

const callables = {
  political: 'mandatoPolitical',
  relations: 'mandatoPoliticalRelations',
  legislative: 'mandatoLegislative',
  events: 'mandatoEvents',
  media: 'mandatoEventMedia',
  notices: 'mandatoEventNotices',
  briefs: 'mandatoBriefs',
  exports: 'mandatoBriefExports',
  coach: 'mandatoCoach',
} as const;

export const firebaseContractSource: ContractSource = {
  async request(service, input) {
    const [{ httpsCallable }, { functions }] = await Promise.all([
      import('firebase/functions'),
      import('./firebase'),
    ]);
    return (await httpsCallable(functions, callables[service])(input)).data;
  },
};

/**
 * Selects the transport once at the application boundary.
 * Both paths expose the same contract to the pages.
 */
export function createStitchContractSource(
  environment: string,
  sources: { test: ContractSource; live: ContractSource },
): ContractSource {
  return {
    request(service, input) {
      return (environment === 'TEST' ? sources.test : sources.live).request(service, input);
    },
  };
}
