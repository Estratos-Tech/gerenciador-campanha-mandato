"use client";

import { useEffect, useRef } from "react";

/** Wait briefly for hover or keyboard focus before starting a costly read. */
export function useIntentPrefetch(enabled: boolean) {
  const timer = useRef<number | undefined>(undefined);
  function cancel() {
    window.clearTimeout(timer.current);
  }
  useEffect(() => cancel, [enabled]);

  function prepare(read: () => void) {
    cancel();
    const connection = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    if (!enabled || connection?.saveData || ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "")) return;
    timer.current = window.setTimeout(() => {
      if (!document.hidden) read();
    }, 150);
  }

  return { prepare, cancel };
}
