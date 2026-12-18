"use client";
import { repairProgramText } from "../../../../functions/src/amendment-card/program-source-text";
import { amendmentsCall } from "./amendments";

export type ProgramStatus =
  "open" | "closing" | "upcoming" | "expired" | "unknown";
export type ProgramMatch = {
  kind: "explicit" | "candidate";
  amendment: string;
  rp?: string;
  requester?: string;
  proponentName?: string;
  proponentCnpj?: string;
  amount?: number | null;
};
export type TransferProgram = {
  id: string;
  sourceId: string;
  code: string;
  name: string;
  year: number;
  publicationDate: string;
  ministryCode: string;
  ministry: string;
  executor: string;
  budgetAction: string;
  actionCode: string;
  instrument: string;
  eligibilities: string[];
  states: string[];
  qualification: string;
  callForProjects: boolean;
  rps: string[];
  rpEvidence: string;
  matchedAmendments: string[];
  matches: ProgramMatch[];
  windowKind: "voluntary" | "amendment" | "specific" | "unspecified";
  windowLabel: string;
  startDate: string;
  endDate: string;
  status: ProgramStatus;
  daysToDeadline: number | null;
  sourceUrl: string;
};

export type TransferProgramDetails = {
  sourceId: string;
  code: string;
  year: number;
  name: string;
  description: string;
  observation: string;
  selectionCriteria: string;
  ministryCode: string;
  ministry: string;
  executor: string;
  budgetAction: string;
  actionCode: string;
  situation: string;
  availabilityDate: string;
  availabilityYear: number | null;
  publicationDate: string;
  instruments: string[];
  eligibilities: string[];
  states: string[];
  qualification: string;
  callForProjects: boolean;
  amendmentProgram: boolean;
  subtypeId: string;
  subtypeModality: string;
  subtypeName: string;
  subtypeDescription: string;
  temporaryCalamityProject: boolean;
  proposalCount: number;
  windows: Array<{
    kind: TransferProgram["windowKind"];
    label: string;
    startDate: string;
    endDate: string;
    status: ProgramStatus;
    daysToDeadline: number | null;
    sourceExpiration: string;
  }>;
  sourceUrl: string;
  apiDocumentationUrl: string;
};

export type ProgramCatalog = {
  rows: TransferProgram[];
  page: number;
  total: number;
  hasMore: boolean;
  checkedAt: string;
  coverage: string;
  sourceUrl: string;
  scopeLabel: string;
  facets: Record<
    "states" | "ministries" | "instruments" | "eligibilities" | "rps",
    string[]
  >;
};
export type ProgramNotification = {
  id: string;
  title: string;
  note: string;
  createdAt: string;
  read: boolean;
  program: TransferProgram;
};
export type ProgramAlerts = {
  programsUf: string;
  programs: TransferProgram[];
  programNotifications: ProgramNotification[];
};
export const programStatuses: Record<ProgramStatus, string> = {
  open: "Aberto",
  closing: "Prazo próximo",
  upcoming: "Abertura futura",
  expired: "Encerrado",
  unknown: "Não informada",
};
export function officialProgramUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "transferegov.gestao.gov.br" ||
        url.hostname.endsWith(".transferegov.gestao.gov.br"))
      ? url.href
      : null;
  } catch {
    return null;
  }
}
export async function programDetails(
  tenantId: string,
  program: Pick<TransferProgram, "code" | "sourceId" | "year">,
  notificationId?: string,
) {
  const result = await amendmentsCall<TransferProgramDetails>(
    tenantId,
    "programDetails",
    {
      sourceId: program.sourceId,
      code: program.code,
      ...(notificationId ? { programNotificationId: notificationId } : {}),
    },
  );
  if (
    result.sourceId !== program.sourceId ||
    result.code !== program.code ||
    result.year !== program.year
  )
    throw Error("A fonte devolveu detalhes de outro programa ou exercício.");
  return repairProgramPayload(result);
}
export function programCsv(rows: TransferProgram[]) {
  const cell = (value: unknown) =>
    '"' +
    repairProgramText(value)
      .replace(/^[\s]*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const header = [
    "Código",
    "Programa",
    "Exercício",
    "Órgão",
    "Instrumento",
    "Elegibilidade",
    "RP",
    "Evidência RP",
    "Janela",
    "Início",
    "Fim",
    "Situação",
    "Prazo (dias)",
    "Fonte",
  ];
  return (
    "\uFEFF" +
    [
      header,
      ...rows.map((p) => [
        p.code,
        p.name,
        p.year,
        p.ministry,
        p.instrument,
        p.eligibilities.join("; "),
        p.rps.join("; "),
        p.rpEvidence,
        p.windowLabel,
        p.startDate,
        p.endDate,
        programStatuses[p.status],
        p.daysToDeadline,
        officialProgramUrl(p.sourceUrl) || "",
      ]),
    ]
      .map((row) => row.map(cell).join(";"))
      .join("\r\n")
  );
}

/** Old cached snapshots receive the same presentation repair as freshly collected programs. */
export function repairProgramPayload<T>(value: T): T {
  if (typeof value === "string") return repairProgramText(value) as T;
  if (Array.isArray(value)) return value.map(repairProgramPayload) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        repairProgramPayload(item),
      ]),
    ) as T;
  return value;
}
