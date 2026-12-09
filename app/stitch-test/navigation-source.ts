import fixture from './navigation.json';
import { getTestInvitedNavigation } from './platform-source';
import type { AccessScenario } from './access-session';

export function createTestNavigationSource(scenario: AccessScenario, tenantId?: string) {
  return {
    async request(input: { version: 2; action: string }): Promise<unknown> {
      if (input.version !== 2 || input.action !== 'getNavigationContext' || Object.keys(input).length !== 2) throw { code: 'functions/invalid-argument' };
      if (scenario === 'invited') return getTestInvitedNavigation(tenantId ?? '');
      if (scenario === 'navigation-unavailable') throw { code: 'functions/unavailable' };
      if (scenario === 'navigation-denied') throw { code: 'functions/permission-denied' };
      if (scenario === 'navigation-invalid') return { ...fixture, tenantId: 'other-office' };
      if (scenario === 'navigation-empty') return { ...fixture, destinationIds: [], effectivePermissionIds: [] };
      if (scenario === 'navigation-readonly') return { ...fixture, effectivePermissionIds: ['politica.liderancas.read'] };
      return structuredClone(fixture);
    },
  };
}
