import { useRef, type PointerEvent } from "react";
import type { TrackingStage } from "@/lib/mandato-tracking-design";

/** Gesture preview only: settling never writes domain state. */
export function useStageDrag(onDrop: (stage: TrackingStage | null, element: HTMLElement) => void, disabled: boolean) {
  const drag = useRef<{ node: HTMLElement; handle: HTMLElement; id: number; startX: number; startY: number; x: number; y: number; time: number; vx: number; vy: number } | null>(null);
  const settling = useRef(false);
  function down(event: PointerEvent<HTMLButtonElement>) {
    if (disabled || settling.current || event.button !== 0) return;
    const node = event.currentTarget.closest<HTMLElement>(".mp-tracking-card");
    if (!node) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { node, handle: event.currentTarget, id: event.pointerId, startX: event.clientX, startY: event.clientY, x: 0, y: 0, time: event.timeStamp, vx: 0, vy: 0 };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const x = event.clientX - current.startX, y = event.clientY - current.startY;
    const elapsed = Math.max(1, event.timeStamp - current.time) / 1000;
    current.vx = (x - current.x) / elapsed; current.vy = (y - current.y) / elapsed;
    current.x = x; current.y = y; current.time = event.timeStamp;
    if (Math.hypot(x, y) < 6) return;
    current.node.style.transform = `translate(${x}px, ${y}px)`;
    current.node.style.position = "relative"; current.node.style.zIndex = "5";
    current.node.dataset.dragging = "true";
  }
  function finish(event: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null; settling.current = true;
    if (current.handle.hasPointerCapture(event.pointerId)) current.handle.releasePointerCapture(event.pointerId);
    current.node.style.pointerEvents = "none";
    const destination = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-tracking-stage]")?.dataset.trackingStage as TrackingStage | undefined;
    current.node.style.pointerEvents = "";
    const moved = Math.hypot(current.x, current.y) >= 6;
    const complete = () => {
      current.node.style.transform = ""; current.node.style.position = ""; current.node.style.zIndex = "";
      delete current.node.dataset.dragging; settling.current = false;
      if (!cancelled && current.node.isConnected && (!moved || destination)) onDrop(moved ? destination! : null, current.handle);
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !moved) { complete(); return; }
    const duration = Math.min(400, 240 + Math.sqrt(Math.hypot(current.x, current.y)) * 5);
    const seconds = duration / 1000;
    // Damped physical samples preserve gesture velocity; interpolation is not constant-speed motion.
    const frames = Array.from({ length: 41 }, (_, index) => {
      const t = index / 40 * seconds;
      const position = (start: number, velocity: number) => Math.exp(-25 * t) * (start * Math.cos(32 * t) + (Math.max(-1600, Math.min(1600, velocity)) + 25 * start) / 32 * Math.sin(32 * t));
      return { transform: index === 40 ? "translate(0px, 0px)" : `translate(${position(current.x, current.vx)}px, ${position(current.y, current.vy)}px)`, offset: index / 40 };
    });
    current.node.animate(frames, { duration, easing: "linear" }).finished.then(complete, complete);
  }
  return { onPointerDown: down, onPointerMove: move, onPointerUp: (event: PointerEvent<HTMLButtonElement>) => finish(event), onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => finish(event, true) };
}
