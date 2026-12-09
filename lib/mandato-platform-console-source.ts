import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase';
import type { OfficialIdentityOption, PlatformConsoleSource } from '@/lib/mandato-platform-design';

async function call<T>(request: Record<string, unknown>): Promise<T> {
  const result = await httpsCallable<Record<string, unknown>, T>(functions, 'mandatoPlatform')(request);
  return result.data;
}

/** Live transport for the authorized C02 platform console. */
export const mandatoPlatformConsoleSource: PlatformConsoleSource = {
  listTenants: request => call(request),
  getTenantActivation: request => call(request),
  async loadIdentityCatalog(source): Promise<OfficialIdentityOption[]> {
    const result = await call<{ version: 1; source: 'camara' | 'senado'; items: OfficialIdentityOption[] }>({
      version: 1,
      action: 'listIdentityCatalog',
      source,
    });
    if (result.version !== 1 || result.source !== source || !Array.isArray(result.items))
      throw new Error('Resposta inválida do catálogo oficial.');
    return result.items;
  },
  mutate: request => call(request),
  inspectOperation: request => call(request),
};
