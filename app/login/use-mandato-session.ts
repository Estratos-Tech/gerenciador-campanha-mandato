import { useEffect, useSyncExternalStore } from 'react';
import type { MandatoSession } from '@/lib/mandato-session';

export function useMandatoSession(session: MandatoSession) {
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);
  useEffect(() => { session.start(); return () => session.stop(); }, [session]);
  return state;
}
