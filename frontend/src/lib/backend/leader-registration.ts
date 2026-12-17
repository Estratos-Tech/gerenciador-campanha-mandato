import { BackendCallableError, callCallable } from "./callables";
import { offices, stateCodes, type DirectoryFilters } from "./political-directory";

export const leadershipWrite = "politica.liderancas.write";

export type LeaderDraft = DirectoryFilters & {
  name: string;
  municipalityNameDeclared: string;
  phone: string;
  email: string;
};

type LeaderFields = {
  name: string;
  active: boolean;
  officeDeclared: keyof typeof offices | null;
  partyDeclared: string | null;
  uf: keyof typeof stateCodes | null;
  municipalityCodeDeclared: string | null;
  municipalityNameDeclared: string | null;
  phone?: string;
  email?: string;
};

export type LeaderCreation = {
  version: 1;
  action: "createLeader";
  operationId: string;
  fields: LeaderFields;
};

export type LeaderReceipt = {
  operationId: string;
  resourceId: string;
  revision: number;
};

export type LeaderRegistrationSession = {
  pending: LeaderCreation | null;
  receipt: LeaderReceipt | null;
};

export const emptyLeaderDraft: LeaderDraft = {
  name: "", active: true, officeDeclared: "", partyDeclared: "", uf: "",
  municipalityCodeDeclared: "", municipalityNameDeclared: "", phone: "", email: "",
};

export function leaderDraftFromFields(fields: LeaderFields): LeaderDraft {
  return {
    ...emptyLeaderDraft, ...fields,
    officeDeclared: fields.officeDeclared ?? "", partyDeclared: fields.partyDeclared ?? "",
    uf: fields.uf ?? "", municipalityCodeDeclared: fields.municipalityCodeDeclared ?? "",
    municipalityNameDeclared: fields.municipalityNameDeclared ?? "", phone: fields.phone ?? "", email: fields.email ?? "",
  };
}

export function validateLeaderDraft(draft: LeaderDraft):
  { fields: LeaderFields } | { field: keyof LeaderDraft; error: string } {
  const name = draft.name.trim();
  const partyDeclared = draft.partyDeclared.trim().toUpperCase();
  const municipalityCodeDeclared = draft.municipalityCodeDeclared.trim();
  const municipalityNameDeclared = draft.municipalityNameDeclared.trim();
  const phone = draft.phone.trim().replace(/[\s().-]/g, "");
  const email = draft.email.trim();
  if (!name || name.length > 200) return { field: "name", error: "Informe o nome completo, com até 200 caracteres." };
  if (partyDeclared && !/^[A-Z0-9.-]{1,20}$/.test(partyDeclared))
    return { field: "partyDeclared", error: "Informe uma sigla de partido com até 20 letras sem acento, números, pontos ou hifens." };
  if (municipalityCodeDeclared && (!draft.uf || !/^\d{7}$/.test(municipalityCodeDeclared) ||
      !municipalityCodeDeclared.startsWith(stateCodes[draft.uf])))
    return { field: "municipalityCodeDeclared", error: "Informe um código IBGE de 7 dígitos compatível com a UF selecionada." };
  if (municipalityNameDeclared.length > 120)
    return { field: "municipalityNameDeclared", error: "Use até 120 caracteres para o município declarado." };
  if (draft.phone.trim() && !/^\+?\d{10,15}$/.test(phone))
    return { field: "phone", error: "Informe um telefone com 10 a 15 dígitos ou deixe o campo vazio." };
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
    return { field: "email", error: "Informe um e-mail válido ou deixe o campo vazio." };

  return { fields: {
    name, active: draft.active, officeDeclared: draft.officeDeclared || null,
    partyDeclared: partyDeclared || null, uf: draft.uf || null,
    municipalityCodeDeclared: municipalityCodeDeclared || null, municipalityNameDeclared: municipalityNameDeclared || null,
    ...(phone ? { phone } : {}), ...(email ? { email } : {}),
  } };
}

function parseReceipt(value: unknown, operationId: string, inspect: boolean): LeaderReceipt | null {
  const row = value as Record<string, unknown> | null;
  if (row && row.version === 1 && row.operationId === operationId) {
    if (inspect && row.status === "unknown") return null;
    if (row.status === "completed" && typeof row.resourceId === "string" &&
        /^[A-Za-z0-9_-]{1,128}$/.test(row.resourceId) && row.recordId === row.resourceId && row.revision === 1) {
      return { operationId, resourceId: row.resourceId, revision: 1 };
    }
  }
  throw new BackendCallableError("internal", "Recibo incompatível.", null, true);
}

export async function createLeader(operation: LeaderCreation): Promise<LeaderReceipt> {
  const receipt = parseReceipt(await callCallable("mandatoPolitical", operation), operation.operationId, false);
  if (!receipt) throw new BackendCallableError("internal", "Recibo ausente.", null, true);
  return receipt;
}

export async function inspectLeaderCreation(operationId: string): Promise<LeaderReceipt | null> {
  const result = await callCallable("mandatoPolitical", { version: 1, action: "inspectOperation", operationId });
  return parseReceipt(result, operationId, true);
}
