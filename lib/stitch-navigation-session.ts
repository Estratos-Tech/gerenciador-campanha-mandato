import { validNavigationContext, type NavigationContextV2, type TeamSourceV2 } from './mandato-navigation-v2';

type State = { phase: 'loading' | 'ready' | 'error'; context: NavigationContextV2 | null };
/** Projection is scoped to one session and tenant; stale or failed requests close access. */
export function createStitchNavigationSession(source: TeamSourceV2, tenantId: string) {
  let state: State = { phase: 'loading', context: null }, generation = 0, disposed = false;
  const listeners = new Set<() => void>();
  const publish = (next: State) => { state = next; listeners.forEach(fn => fn()); };
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async refresh() {
      if (disposed) return;
      const current = ++generation;
      publish({ phase: 'loading', context: null });
      try {
        const response = await source.request({ version: 2, action: 'getNavigationContext' });
        if (disposed || current !== generation) return;
        if (!validNavigationContext(response, tenantId)) throw new Error('Resposta incompatível');
        publish({ phase: 'ready', context: response });
      } catch {
        if (!disposed && current === generation) publish({ phase: 'error', context: null });
      }
    },
    dispose() { disposed = true; ++generation; listeners.clear(); },
  };
}
