import type { TeamSourceV2 } from './mandato-navigation-v2';
import type { IntegrationSource } from './mandato-integrations-design';
import { createTestOfficeTeamSource, createTestOfficeIntegrationSource, createTestOfficePersonalSource } from '../app/stitch-test/office-source';

async function callable(name: string, input: unknown) {
  const [{ httpsCallable }, { functions }] = await Promise.all([import('firebase/functions'), import('./firebase')]);
  return (await httpsCallable(functions, name)(input)).data;
}

/** TEST is selected before Firebase is imported or accessed. */
export function createStitchTeamSource(environment: string, tenantId: string, actorUid: string, permissions: readonly string[], scenario: string): TeamSourceV2 {
  if (environment === 'TEST') return createTestOfficeTeamSource(tenantId, actorUid, permissions, scenario);
  return { request: input => callable('mandatoTeam', input) };
}

export function createStitchIntegrationSource(environment: string, tenantId: string, permissions: readonly string[], scenario: string): IntegrationSource {
  if (environment === 'TEST') return createTestOfficeIntegrationSource(tenantId, permissions, scenario);
  return {
    getHealth: input => callable('mandatoIntegrations', input) as ReturnType<IntegrationSource['getHealth']>,
    testConnection: input => callable('mandatoIntegrations', input) as ReturnType<IntegrationSource['testConnection']>,
    saveCredentials: input => callable('mandatoIntegrations', input) as ReturnType<IntegrationSource['saveCredentials']>,
  };
}

export function createStitchPersonalSource(environment: string, tenantId: string, actorUid: string, permissions: readonly string[]) {
  if (environment === 'TEST') return createTestOfficePersonalSource(tenantId, actorUid, permissions);
  return { request(input: { version: 1; action: string; [key: string]: unknown }) {
    return callable(input.action === 'createLink' || input.action === 'revokeLink' || input.action === 'listCaptures' ? 'mandatoIntake' : 'mandatoSelf', input);
  } };
}
