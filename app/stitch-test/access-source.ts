import access from './access.json';
import platformAccess from './platform-access.json';
import { getTestInvitedAccess } from './platform-source';
import type { AccessScenario } from './access-session';

export function createTestAccessSource(scenario: AccessScenario) {
  return {
    async request(input: Record<string, unknown>): Promise<unknown> {
      if (Object.keys(input).length !== 0) throw { code: 'functions/invalid-argument', details: { reason: 'INVALID_REQUEST' } };
      if (scenario === 'invited') return getTestInvitedAccess('test-invited');
      if (scenario === 'unbound') throw { code: 'functions/failed-precondition', details: { reason: 'TENANT_UNBOUND' } };
      if (scenario === 'tenant-unavailable') throw { code: 'functions/failed-precondition', details: { reason: 'TENANT_UNAVAILABLE' } };
      if (scenario === 'platform') return structuredClone(platformAccess);
      if (scenario === 'blocked') throw { code: 'functions/permission-denied', details: { reason: 'PROFILE_UNAVAILABLE' } };
      if (scenario === 'unavailable') throw { code: 'functions/unavailable' };
      if (scenario === 'incompatible') return { ...access, version: 2 };
      return structuredClone(access);
    },
  };
}
