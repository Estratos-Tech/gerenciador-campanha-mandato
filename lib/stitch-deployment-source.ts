import { createTestDeploymentSource, type ActivationRequest, type TestIdentity, type ActivationEndpoint, type DeploymentScenario } from '../app/stitch-test/deployment-source';

/** Selects the test transport before importing Firebase. Identity is never sent in a callable payload. */
export function createStitchDeploymentSource(environment: string, scenario: DeploymentScenario, invitationToken?: string, invitedRecipient?: string, platformIssued = false) {
  if (environment === 'TEST') return createTestDeploymentSource(scenario, invitationToken, invitedRecipient, platformIssued);
  return {
    token: '',
    markPrepared() { throw new Error('Disponível somente em TEST'); },
    async request(input: ActivationRequest, _identity: TestIdentity = null, endpoint: ActivationEndpoint = 'mandatoDeploymentActivation'): Promise<unknown> {
      const [{ httpsCallable }, { functions }] = await Promise.all([import('firebase/functions'), import('./firebase')]);
      return (await httpsCallable(functions, endpoint)(input)).data;
    },
  };
}
