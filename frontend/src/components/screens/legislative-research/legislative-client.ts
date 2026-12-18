import { callCallable } from "@/lib/backend/callables";
export const legislative = <T>(action: string, fields: Record<string, unknown> = {}) =>
  callCallable<object, T>("mandatoLegislative", { version: 1, action, ...fields });
export const fieldClass = "legislative-field";
export const actionClass = "legislative-button";
export type ServerPage<T> = { items: T[]; nextAfterId: string | null };
export const stages = {
  draft: "Rascunho",
  review: "Em revisão",
  ready: "Pronta",
  archived: "Arquivada",
} as const;
export type Draft = {
  id: string;
  title: string;
  body: string;
  status: keyof typeof stages;
  revision: number;
  updatedAt: string | null;
  researchId?: string | null;
  evidenceIds?: string[];
  officialReference?: { house: "camara" | "senado"; id: string } | null;
};
