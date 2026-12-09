import type { HTMLAttributes } from "react";
import "./semantic-text.css";
export type SemanticTone = "confirmed" | "attention" | "conflict" | "neutral" | "information" | "simulation";
export const coverageTone = { confirmed: "confirmed", partial: "attention", conflict: "conflict", unavailable: "neutral" } as const;
/** Meaning travels with a visible label; color is never the only state indicator. */
export function SemanticText({ as: Tag = "span", tone, ...props }: HTMLAttributes<HTMLElement> & { as?: "span" | "strong" | "small" | "p"; tone: SemanticTone }) {
  return <Tag {...props} data-mp-tone={tone} />;
}
