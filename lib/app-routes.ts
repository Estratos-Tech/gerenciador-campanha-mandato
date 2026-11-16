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
  'Notas taquigráficas': '/notas-taquigraficas',
  Propostas: '/propostas',
  Comunicação: '/comunicacao',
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
  if (normalized.startsWith('/estrategias/')) return 'Estratégias';
  return Object.entries(sectionRoutes).find(([, path]) => path === normalized)?.[0] || null;
}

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
