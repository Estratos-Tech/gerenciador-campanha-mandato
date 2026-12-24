import { BackendCallableError, callCallable } from "./callables";

export const leadershipRead = "politica.liderancas.read";
export const offices = {
  mayor: "Prefeito(a)",
  vice_mayor: "Vice-prefeito(a)",
  councillor: "Vereador(a)",
  deputy: "Deputado(a)",
  community: "Liderança comunitária",
  other: "Outra atuação",
} as const;
export const stateCodes = {
  RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17",
  MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27", SE: "28", BA: "29",
  MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41", SC: "42", RS: "43",
  MS: "50", MT: "51", GO: "52", DF: "53",
} as const;

type Office = keyof typeof offices;
type State = keyof typeof stateCodes;
export type DirectoryFilters = {
  active: boolean;
  officeDeclared: "" | Office;
  partyDeclared: string;
  uf: "" | State;
  municipalityCodeDeclared: string;
  municipalityCodes?: string[];
};
export type Leader = {
  id: string;
  name: string;
  active: boolean;
  officeDeclared: Office | null;
  partyDeclared: string | null;
  uf: State | null;
  municipalityCodeDeclared: string | null;
  municipalityNameDeclared: string | null;
};
export type LeaderProfile = Leader & { revision: number; contactsAvailable: boolean; intakeReviewRequired?: boolean };
export type DirectoryPage = { items: Leader[]; nextAfterId: string | null; scanned: number };
export type DirectoryPosition = {
  draft: DirectoryFilters;
  filters: DirectoryFilters;
  cursors: (string | null)[];
  query: string;
  view: "grid" | "list";
};
export type DirectoryReturn = {
  position: DirectoryPosition;
  leaderId: string;
  scrollY: number;
  tableScrollLeft: number;
};

const leaderFields = [
  "id", "name", "active", "officeDeclared", "partyDeclared", "uf", "municipalityCodeDeclared",
  "municipalityNameDeclared", "revision", "provenance", "updatedAt",
];
const basicProfileFields = [...leaderFields, "version", "contactsAvailable", "financialDataAvailable", "intakeReviewRequired"];
const listFields = ["version", "items", "nextAfterId", "scanned", "total", "filterScope"];
const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const optionalText = (value: unknown) => value === null || typeof value === "string";

class InvalidDirectoryResponse extends Error {}

function parseLeader(value: unknown, allowedFields: string[]): Leader {
  const row = asRecord(value);
  if (Object.keys(row).some(key => !allowedFields.includes(key)) ||
      !validId(row.id) || typeof row.name !== "string" || typeof row.active !== "boolean" ||
      row.provenance !== "CABINET_DECLARATION" ||
      !(row.officeDeclared === null || typeof row.officeDeclared === "string" && Object.hasOwn(offices, row.officeDeclared)) ||
      !(row.uf === null || typeof row.uf === "string" && Object.hasOwn(stateCodes, row.uf)) ||
      !optionalText(row.partyDeclared) || !optionalText(row.municipalityCodeDeclared) ||
      !optionalText(row.municipalityNameDeclared)) throw new InvalidDirectoryResponse();
  return {
    id: row.id,
    name: row.name.trim() || "Nome não informado",
    active: row.active,
    officeDeclared: row.officeDeclared as Leader["officeDeclared"],
    uf: row.uf as Leader["uf"],
    partyDeclared: row.partyDeclared as Leader["partyDeclared"],
    municipalityCodeDeclared: row.municipalityCodeDeclared as Leader["municipalityCodeDeclared"],
    municipalityNameDeclared: row.municipalityNameDeclared as Leader["municipalityNameDeclared"],
  };
}

export async function listLeaders(filters: DirectoryFilters, afterId: string | null): Promise<DirectoryPage> {
  const request = {
    version: 1,
    action: "listLeaders",
    limit: 20,
    active: filters.active,
    ...(afterId ? { afterId } : {}),
    ...(filters.officeDeclared ? { officeDeclared: filters.officeDeclared } : {}),
    ...(filters.partyDeclared ? { partyDeclared: filters.partyDeclared } : {}),
    ...(filters.uf ? { uf: filters.uf } : {}),
    ...(filters.municipalityCodes?.length
      ? { municipalityCodes: filters.municipalityCodes }
      : filters.municipalityCodeDeclared
        ? { municipalityCodeDeclared: filters.municipalityCodeDeclared }
        : {}),
  };
  const row = asRecord(await callCallable<typeof request, unknown>("mandatoPolitical", request));
  if (Object.keys(row).some(key => !listFields.includes(key)) ||
      row.version !== 1 || row.filterScope !== "SCAN_WINDOW" || row.total !== null ||
      typeof row.scanned !== "number" || !Number.isInteger(row.scanned) || row.scanned < 0 ||
      row.scanned > 100 || !Array.isArray(row.items) ||
      row.items.length > Math.min(row.scanned, request.limit) ||
      !(row.nextAfterId === null || validId(row.nextAfterId) && row.nextAfterId !== afterId)) {
    throw new InvalidDirectoryResponse();
  }
  const items = row.items.map(item => parseLeader(item, leaderFields));
  if (new Set(items.map(item => item.id)).size !== items.length) throw new InvalidDirectoryResponse();
  return { items, nextAfterId: typeof row.nextAfterId === "string" ? row.nextAfterId : null, scanned: row.scanned };
}

export async function getLeader(leaderId: string): Promise<LeaderProfile> {
  if (!validId(leaderId)) throw new BackendCallableError("invalid-argument", "ID inválido.");
  const request = { version: 1, action: "getLeader", leaderId };
  const row = asRecord(await callCallable<typeof request, unknown>("mandatoPolitical", request));
  if (row.version !== 1 || row.id !== leaderId || typeof row.revision !== "number" ||
      !Number.isSafeInteger(row.revision) || row.revision < 0 ||
      (row.contactsAvailable !== undefined && typeof row.contactsAvailable !== "boolean")) throw new InvalidDirectoryResponse();
  return { ...parseLeader(row, basicProfileFields), revision: row.revision, contactsAvailable: row.contactsAvailable === true, intakeReviewRequired: row.intakeReviewRequired === true };
}

export const initialDirectoryFilters: DirectoryFilters = {
  active: true, officeDeclared: "", partyDeclared: "", uf: "", municipalityCodeDeclared: "",
};

export function leaderDirectoryQuery(snapshotTimestamp: number, filters: DirectoryFilters, cursor: string | null) {
  return {
    queryKey: ["leader-directory", snapshotTimestamp, filters, cursor],
    queryFn: () => listLeaders(filters, cursor),
    staleTime: 30_000,
    gcTime: 60_000,
  };
}

export function leaderProfileQuery(leaderId: string) {
  return {
    queryKey: ["leader-profile", leaderId, "identity"],
    queryFn: () => getLeader(leaderId),
    staleTime: 15_000,
    gcTime: 60_000,
  };
}

export function directoryError(error: unknown, profile = false) {
  if (error instanceof InvalidDirectoryResponse)
    return { message: "Resposta incompatível com os dados de liderança. Tente novamente.", restart: false, retry: true };
  const code = error instanceof BackendCallableError ? error.code : "";
  if (code === "permission-denied" || code === "unauthenticated")
    return { message: "Seu acesso à consulta de lideranças está indisponível.", restart: false, retry: false };
  if (profile && (code === "not-found" || code === "invalid-argument"))
    return { message: "Liderança não encontrada no seu escopo de acesso.", restart: false, retry: false };
  if (!profile && (code === "invalid-argument" || code === "not-found"))
    return { message: "Esta consulta precisa ser retomada da primeira página.", restart: true, retry: false };
  const message = code === "failed-precondition"
    ? "A consulta de lideranças está indisponível neste momento."
    : profile ? "Não foi possível carregar o perfil. Tente novamente."
      : "Não foi possível carregar o diretório. Tente novamente.";
  return { message, restart: false, retry: true };
}
