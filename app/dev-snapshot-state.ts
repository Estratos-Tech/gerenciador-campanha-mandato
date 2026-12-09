import { useSyncExternalStore } from 'react';

let forceDialogs = false;
const listeners = new Set<() => void>();

export function setDevSnapshotDialogsForced(value: boolean) {
  if (!import.meta.env.DEV || forceDialogs === value) return;
  forceDialogs = value;
  listeners.forEach(listener => listener());
}

export function useDevSnapshotDialogsForced() {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => import.meta.env.DEV && forceDialogs,
    () => false,
  );
}
