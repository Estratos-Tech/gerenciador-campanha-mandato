"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { SourceHealthData } from "./OfficialSourceHealth";

type PageRefresh = {
  refresh: () => Promise<void>;
  busy: boolean;
  disabled: boolean;
  detail: string;
  completed: number | null;
  total: number | null;
  error?: string;
  sourceHealth?: SourceHealthData | null;
};
const PageRefreshContext = createContext<{
  action: PageRefresh | null;
  setAction: React.Dispatch<React.SetStateAction<PageRefresh | null>>;
} | null>(null);

export function PageRefreshProvider({ children }: { children: ReactNode }) {
  const [action, setAction] = useState<PageRefresh | null>(null);
  return (
    <PageRefreshContext.Provider value={{ action, setAction }}>
      {children}
    </PageRefreshContext.Provider>
  );
}

export const usePageRefresh = () =>
  useContext(PageRefreshContext)?.action ?? null;

/** Keeps the shell action tied to the mounted page and its current filters. */
export function useRegisterPageRefresh(action: PageRefresh) {
  const context = useContext(PageRefreshContext);
  const setAction = context?.setAction;
  const callback = useRef(action.refresh);
  callback.current = action.refresh;
  const { busy, disabled, detail, completed, total, error, sourceHealth } =
    action;
  useEffect(() => {
    setAction?.({
      refresh: () => callback.current(),
      busy,
      disabled,
      detail,
      completed,
      total,
      error,
      sourceHealth,
    });
    return () => setAction?.(null);
  }, [
    setAction,
    busy,
    disabled,
    detail,
    completed,
    total,
    error,
    sourceHealth,
  ]);
}
