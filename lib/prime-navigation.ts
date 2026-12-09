import { sectionRoutes, amendmentNavigation } from "./app-routes";

/** Presentation catalog. Callers supply destinations already allowed in their context. */
export const primeModules = [
  { id: "overview", label: "Visão geral", sections: ["Visão geral"] },
  { id: "relationships", label: "Relacionamento", sections: ["Apoiadores", "Rede e jornada", "Líderes / campanha", "Grupos"] },
  { id: "territory", label: "Atuação Política", sections: ["Mapa territorial", "Agenda"] },
  { id: "budget", label: "Emendas", sections: ["Emendas"] },
  { id: "legislative", label: "Legislativo", sections: ["Pesquisa legislativa", "Propostas"] },
  { id: "communications", label: "Comunicação e alertas", sections: ["Comunicação", "Alertas"] },
  { id: "finance", label: "Financeiro", sections: ["Financeiro", "Pagamentos", "Notas e reembolsos"] },
  { id: "strategy", label: "Estratégia e resultados", sections: ["Resultado Eleições 2026", "Meu Resultado", "Estratégias"] },
  { id: "settings", label: "Configurações do gabinete", sections: ["Configurações", "Conformidade", "Integrações"] },
  { id: "platform", label: "Administração da plataforma", sections: ["Administração da plataforma"] },
] as const;
export type PrimeModuleId = typeof primeModules[number]["id"];
export interface NavigationPage { section: string; label: string; path: string }
export interface NavigationModule { id: PrimeModuleId | "office" | "political"; label: string; pages: NavigationPage[] }
export function normalizeNavigationPath(path: string): string {
  return path.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
}
const pageForSection = (section: string): NavigationPage => ({ section,
  label: section === "Administração da plataforma" ? "Gabinetes" : section,
  path: section === "Integrações" ? "/integracoes" : sectionRoutes[section],
});
export function availablePrimeModules(allowedPaths: readonly string[]): NavigationModule[] {
  const allowed = new Set(allowedPaths.map(normalizeNavigationPath));
  return primeModules.map((module) => ({ id: module.id, label: module.label,
    pages: [...module.sections.map(pageForSection), ...(module.id === "platform" ? [{section:"Planos",label:"Planos",path:"/administracao-plataforma/planos"},{section:"Faturamento",label:"Faturamento",path:"/administracao-plataforma/faturamento"},{section:"Suporte",label:"Suporte",path:"/administracao-plataforma/suporte"}] : []), ...(module.id === "legislative" ? [{section:"Minutas internas",label:"Minutas internas",path:"/propostas/minutas"},{section:"Monitores",label:"Monitores",path:"/propostas/monitores"}] : []), ...(module.id === "relationships" ? [{section:"Lideranças",label:"Lideranças",path:"/liderancas"},{section:"Recepção",label:"Recepção",path:"/recepcao"}] : []), ...(module.id === "territory" ? [{section:"Eventos",label:"Eventos",path:"/eventos"}] : []), ...(module.id === "strategy" ? [{section:"Relatórios",label:"Relatórios",path:"/relatorios"},{section:"Coach",label:"Coach",path:"/coach"}] : []), ...(module.id === "budget" ? amendmentNavigation.filter((page) => page.path !== "/emendas").map((page) => ({ section: page.label, label: page.label, path: page.path })) : [])].filter((page) => allowed.has(page.path)),
  })).filter((module) => module.pages.length > 0);
}
export function activePrimeNavigation(pathname: string, modules: readonly NavigationModule[]) {
  const path = normalizeNavigationPath(pathname);
  const matches = modules.flatMap((module) => module.pages.map((page) => ({ module, page })))
    .filter(({ page }) => path === page.path || page.path !== "/" && path.startsWith(`${page.path}/`))
    .sort((a, b) => b.page.path.length - a.page.path.length);
  return matches[0] ?? null;
}
