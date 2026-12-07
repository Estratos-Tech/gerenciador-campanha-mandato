import { useCallback, useRef } from "react";

export function useDialogOrigin() {
  const trigger = useRef<HTMLElement | null>(null);
  const popupRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const rect = trigger.current?.isConnected ? trigger.current.getBoundingClientRect() : null;
    const x = rect ? rect.left + rect.width / 2 - innerWidth / 2 : 0;
    const y = rect ? rect.top + rect.height / 2 - innerHeight / 2 : 0;
    for (const [axis, value] of [["x", x], ["y", y]] as const)
      node.style.setProperty(`--mp-origin-${axis}`, `calc(50% ${value < 0 ? "-" : "+"} ${Math.abs(value)}px)`);
    node.style.setProperty("--mp-panel-duration", `${Math.round(Math.min(360, 240 + Math.sqrt(Math.hypot(x, y)) * 4))}ms`);
  }, []);
  return { trigger, popupRef };
}
