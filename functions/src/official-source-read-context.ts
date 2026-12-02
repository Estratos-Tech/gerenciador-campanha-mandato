import { AsyncLocalStorage } from 'node:async_hooks';

type ReadContext = { scope: AsyncLocalStorage<AbortSignal> };
const key = Symbol.for('mandato.official-source-read-context');
const registry = globalThis as typeof globalThis & { [key: symbol]: ReadContext | undefined };
let context = registry[key];
if (!context) {
  context = { scope: new AsyncLocalStorage<AbortSignal>() };
  registry[key] = context;
  const original = globalThis.fetch;
  const shared = context;
  globalThis.fetch = (input, init) => {
    const signal = shared.scope.getStore();
    if (!signal) return original(input, init);
    const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url);
    // Shared provider login has its own timeout; cancelling one tenant cannot abort another's login.
    if (url.origin === 'https://inlabs.in.gov.br' && url.pathname === '/logar.php') return original(input, init);
    const supplied = init?.signal || (input instanceof Request ? input.signal : undefined);
    return original(input, { ...init, signal: supplied ? AbortSignal.any([signal, supplied]) : signal });
  };
}

export function withOfficialSourceRead<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  return context!.scope.run(signal, work);
}
