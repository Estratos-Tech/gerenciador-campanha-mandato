import type { SyntheticEvent, KeyboardEvent } from "react";

/** Damped spring on release: small mass, firm tension, restrained overshoot. */
export function releaseControlSpring(event: SyntheticEvent<HTMLElement>) {
  const target = event.target instanceof Element ? event.target.closest("button") : null;
  if (!(target instanceof HTMLButtonElement) || target.disabled ||
    target.closest(".mp-theme-switch") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  target.getAnimations().filter((animation) => animation.id === "mp-control-spring")
    .forEach((animation) => animation.cancel());
  const frames = Array.from({ length: 31 }, (_, index) => {
    const t = index / 30 * .2;
    const displacement = Math.exp(-32 * t) * (Math.cos(42 * t) + 32 / 42 * Math.sin(42 * t));
    return { transform: `scale(${index === 30 ? 1 : 1 - .025 * displacement})`, offset: index / 30 };
  });
  target.animate(frames, { id: "mp-control-spring", duration: 200, easing: "linear" });
}

export function releaseKeyboardSpring(event: KeyboardEvent<HTMLElement>) {
  if (event.key === "Enter" || event.key === " ") releaseControlSpring(event);
}
