import type { NavigationModule } from "./prime-navigation";
export const mandateAreas = [
  { id: "office", label: "Gestão do Gabinete" },
  { id: "legislative", label: "Legislativo" },
  { id: "budget", label: "Orçamento" },
  { id: "political", label: "Atuação Política" },
] as const;
export type MandateArea = (typeof mandateAreas)[number]["id"];
export interface NavigationContextV2 {
  version: 2;
  tenantId: string;
  policyRevision: number;
  memberRevision: number;
  destinationIds: string[];
  effectivePermissionIds: string[];
}
export interface TeamSourceV2 {
  request(input: { version: 2; action: string; [key: string]: unknown }): Promise<unknown>;
}
export const mandateDestinations = [
  ["office.team", "office", "Equipe e permissões", "/gabinete/equipe"],
  ["office.integrations", "office", "Integrações", "/integracoes"],
  ["office.self", "office", "Meu perfil", "/meu-perfil"],
  ["office.settings", "office", "Configurações", "/configuracoes"],
  ["office.compliance", "office", "Conformidade", "/conformidade"],
  ["legislative.production", "legislative", "Produção e tramitação", "/propostas"],
  ["legislative.monitors", "legislative", "Monitoramento por tema", "/propostas/monitores"],
  ["legislative.drafts", "legislative", "Proposições internas", "/propostas/minutas"],
  ["legislative.research", "legislative", "Pesquisa legislativa", "/pesquisa-legislativa"],
  ["budget.dashboard", "budget", "Dashboard executivo", "/emendas"],
  ["budget.housePosition", "budget", "Posição na Câmara", "/emendas/posicao"],
  ["budget.amendments", "budget", "Consulta de emendas", "/emendas/consulta"],
  ["budget.tracking", "budget", "Acompanhamento", "/emendas/acompanhamento"],
  ["budget.beneficiaries", "budget", "Beneficiários", "/emendas/beneficiarios"],
  ["budget.programs", "budget", "Programas", "/emendas/programas"],
  ["budget.executionAlerts", "budget", "Alertas de execução", "/emendas/alertas-emendas"],
  ["budget.coach", "budget", "Mandato Coach", "/coach"],
  ["political.leaders", "political", "Lideranças", "/liderancas"],
  ["political.reception", "political", "Recepção", "/recepcao"],
  ["political.territory", "political", "Território", "/mapa-territorial"],
  ["political.events", "political", "Agenda e eventos", "/eventos"],
  ["political.eventCheckIn", "political", "Portaria", "/eventos/portaria"],
  ["political.communications", "political", "Comunicação e pesquisas", "/eventos/comunicacao"],
  ["political.reports", "political", "Retrospectiva e relatórios", "/relatorios"],
] as const;
const destinationsByPath = [...mandateDestinations].sort((a, b) => b[3].length - a[3].length);

export function mandateDestinationForPath(pathname: string) {
  const path = pathname.replace(/\/+$/, '') || '/';
  return destinationsByPath.find(([, , , base]) => path === base || path.startsWith(`${base}/`));
}

/** Keep the operational agenda bookmark after the C02 module rename. */
export function mandateCanonicalPath(pathname: string) {
  return pathname.replace(/\/+$/, '') === '/agenda' ? '/eventos' : pathname;
}

/** Resolve a child destination before checking visibility. Its parent grant cannot open it. */
export function activeMandatoNavigation(pathname: string, modules: readonly NavigationModule[]) {
  const destination = mandateDestinationForPath(pathname);
  if (!destination) return null;
  const module = modules.find((item) => item.id === destination[1]);
  const page = module?.pages.find((item) => item.path === destination[3]);
  return module && page ? { module, page } : null;
}

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const revision = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
const strings = (v: unknown) =>
  Array.isArray(v) &&
  v.length <= 500 &&
  v.every((x) => typeof x === "string" && x.length > 0 && x.length <= 160) &&
  new Set(v).size === v.length;
export function validNavigationContext(v: unknown, tenantId: string): v is NavigationContextV2 {
  return (
    record(v) &&
    v.version === 2 &&
    v.tenantId === tenantId &&
    revision(v.policyRevision) &&
    revision(v.memberRevision) &&
    strings(v.destinationIds) &&
    strings(v.effectivePermissionIds)
  );
}
export function mandateNavigation(
  context: NavigationContextV2,
  implementedPaths: readonly string[],
): NavigationModule[] {
  const implemented = new Set(implementedPaths);
  return mandateAreas
    .map((area) => ({
      ...area,
      pages: mandateDestinations
        .filter(
          ([id, areaId, , path]) =>
            areaId === area.id && implemented.has(path) && context.destinationIds.includes(id),
        )
        .map(([, , label, path]) => ({ section: label, label, path })),
    }))
    .filter((a) => a.pages.length > 0);
}
