"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type BudgetPdfExportAction = { open: () => void; disabled: boolean };
const BudgetPdfExportContext = createContext<{
  action: BudgetPdfExportAction | null;
  setAction: React.Dispatch<React.SetStateAction<BudgetPdfExportAction | null>>;
} | null>(null);

export function BudgetPdfExportProvider({ children }: { children: ReactNode }) {
  const [action, setAction] = useState<BudgetPdfExportAction | null>(null);
  return <BudgetPdfExportContext.Provider value={{ action, setAction }}>{children}</BudgetPdfExportContext.Provider>;
}

export const useBudgetPdfExport = () => useContext(BudgetPdfExportContext)?.action ?? null;

export function useRegisterBudgetPdfExport(action: BudgetPdfExportAction) {
  const context = useContext(BudgetPdfExportContext);
  const setAction = context?.setAction;
  const open = useRef(action.open);
  open.current = action.open;
  useEffect(() => {
    setAction?.({ open: () => open.current(), disabled: action.disabled });
    return () => setAction?.(null);
  }, [setAction, action.disabled]);
}
