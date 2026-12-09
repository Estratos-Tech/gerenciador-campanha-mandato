export const sectionRoutes: Record<string, string> = {
  'Visão geral': '/',
  Apoiadores: '/apoiadores',
  'Rede e jornada': '/rede-e-jornada',
  'Mapa territorial': '/mapa-territorial',
  'Líderes / campanha': '/lideres-campanha',
  Agenda: '/agenda',
  Grupos: '/grupos',
  Financeiro: '/financeiro',
  Pagamentos: '/pagamentos',
  Emendas: '/emendas',
  'Pesquisa legislativa': '/pesquisa-legislativa',
  Propostas: '/propostas',
  Comunicação: '/comunicacao',
  Alertas: '/alertas',
  'Notas e reembolsos': '/reembolsos',
  'Resultado Eleições 2026': '/resultados-2026',
  'Meu Resultado': '/meu-resultado',
  Estratégias: '/estrategias',
  Conformidade: '/conformidade',
  'Administração da plataforma': '/administracao-plataforma',
  Configurações: '/configuracoes',
};

export function sectionFromPath(pathname: string) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  if (['/administracao-plataforma/gabinetes', '/administracao-plataforma/planos', '/administracao-plataforma/faturamento', '/administracao-plataforma/suporte'].includes(normalized)) return 'Administração da plataforma';
  if (normalized.startsWith('/estrategias/')) return 'Estratégias';
  if (amendmentNavigation.some(item => item.path === normalized)||['/emendas/consulta','/emendas/alertas-emendas','/emendas/alertas-programas'].includes(normalized)) return 'Emendas';
  return Object.entries(sectionRoutes).find(([, path]) => path === normalized)?.[0] || null;
}

// Publish only working destinations during the incremental migration.
export const amendmentNavigation = [
  {path: '/emendas', label: 'Dashboard de emendas'},
  {path: '/emendas/acompanhamento', label: 'Acompanhamento'},
  {path: '/emendas/beneficiarios', label: 'Consulta de beneficiários'},
  {path: '/emendas/programas', label: 'Consulta de programas'},
] as const;

export function isPublicAppPath(pathname: string) {
  return pathname === '/politica-de-privacidade' ||
    pathname === '/politica-de-privacidade/' ||
    pathname === '/exclusao-de-dados' ||
    pathname === '/exclusao-de-dados/' ||
    pathname.startsWith('/a/') ||
    pathname.startsWith('/grupo/') ||
    pathname === '/completar' ||
    pathname === '/completar/' ||
    pathname.startsWith('/completar/');
}

export function dataScopesForSection(section: string) {
  const includes = (sections: string[]) => sections.includes(section);
  return {
    sources: includes(['Visão geral', 'Apoiadores', 'Rede e jornada', 'Mapa territorial', 'Líderes / campanha', 'Grupos']),
    people: includes(['Visão geral', 'Apoiadores', 'Rede e jornada', 'Mapa territorial', 'Líderes / campanha', 'Grupos']),
    groups: includes(['Visão geral', 'Grupos']),
    engagements: section === 'Grupos',
    events: section === 'Agenda',
    communityNotes: section === 'Mapa territorial',
    staffUsers: includes(['Rede e jornada', 'Mapa territorial', 'Líderes / campanha', 'Configurações']),
    expenses: includes(['Financeiro', 'Pagamentos', 'Meu Resultado']),
    financeDetails: section === 'Financeiro',
  };
}
