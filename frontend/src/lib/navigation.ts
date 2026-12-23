export type MacroAreaId =
  | "gestao"
  | "legislativo"
  | "orcamento"
  | "politica"
  | "sistema";

export interface ScreenEntry {
  id: string;
  number: string;
  title: string;
  route: string;
  macro: MacroAreaId;
  macroLabel: string;
  description: string;
  shellType: "app" | "auth" | "public" | "reception" | "superadmin";
  destinationId?: string;
  badge?: string;
  menuHidden?: boolean;
  disabled?: boolean;
}

export interface ResolvedRoute {
  viewKey: string;
  params: Record<string, string>;
  canonicalRoute: string;
  screen: ScreenEntry;
}

export const MACRO_AREAS: {
  id: MacroAreaId;
  label: string;
  defaultRoute: string;
}[] = [
  { id: "gestao", label: "Gestão do Gabinete", defaultRoute: "/gestao-acessos" },
  { id: "legislativo", label: "Legislativo", defaultRoute: "/pesquisa-legislativa" },
  { id: "orcamento", label: "Orçamento", defaultRoute: "/dashboard" },
  { id: "politica", label: "Atuação Política", defaultRoute: "/diretorio-liderancas" },
];

export const ALL_SCREENS: ScreenEntry[] = [
  // Orçamento & Financeiro
  {
    id: "dashboard-executivo",
    number: "3.24",
    title: "Dashboard Executivo",
    route: "/dashboard",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Visão consolidada de emendas, posição na Câmara, funil e execução territorial.",
    shellType: "app",
    destinationId: "budget.dashboard",
  },
  {
    id: "posicao-camara",
    number: "3.41",
    title: "Posição na Câmara",
    route: "/posicao-camara",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Benchmark comparativo com bancada estadual e Câmara dos Deputados.",
    shellType: "app",
    destinationId: "budget.housePosition",
    menuHidden: true,
  },
  {
    id: "consulta-emendas",
    number: "3.17",
    title: "Consulta de Emendas",
    route: "/consulta-emendas",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Pesquisa facetada de emendas LOA com filtros ministeriais e detalhamento.",
    shellType: "app",
    destinationId: "budget.amendments",
  },
  {
    id: "detalhe-emenda",
    number: "3.19",
    title: "Detalhe da Emenda",
    route: "/detalhe-emenda",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Trilha completa de empenho, liquidação, notas técnicas e prazos.",
    shellType: "app",
    destinationId: "budget.amendments",
    menuHidden: true,
  },
  {
    id: "consulta-programas",
    number: "3.18",
    title: "Consulta de Programas",
    route: "/consulta-programas",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Monitoramento de programas Transferegov e janelas de propostas.",
    shellType: "app",
    destinationId: "budget.programs",
  },
  {
    id: "restos-a-pagar",
    number: "3.46",
    title: "Restos a Pagar & RP",
    route: "/restos-a-pagar",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Análise de emendas por identificador de resultado primário (RP6/RP7/RP8) e RAP.",
    shellType: "app",
    destinationId: "budget.amendments",
    menuHidden: true,
  },
  {
    id: "acompanhamento-kanban",
    number: "3.2",
    title: "Acompanhamento Kanban",
    route: "/acompanhamento-kanban",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Quadro operacional de destravamento por prioridade e estágio SIOP.",
    shellType: "app",
    destinationId: "budget.tracking",
  },
  {
    id: "beneficiarios-entidades",
    number: "3.10",
    title: "Beneficiários & Entidades",
    route: "/beneficiarios-entidades",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Prefeituras, santas casas, consórcios e situação cadastral/CNPJ.",
    shellType: "app",
    destinationId: "budget.beneficiaries",
  },
  {
    id: "empenhos-ordens",
    number: "3.22",
    title: "Empenhos & Ordens",
    route: "/empenhos-ordens",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Notas de empenho (NE) e ordens bancárias (OB) emitidas no SIAFI.",
    shellType: "app",
    destinationId: "budget.amendments",
    menuHidden: true,
  },
  {
    id: "alertas-execucao",
    number: "3.6",
    title: "Alertas de Execução",
    route: "/alertas-execucao",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Notificações e acompanhamento de alertas da execução orçamentária.",
    shellType: "app",
    destinationId: "budget.executionAlerts",
    menuHidden: true,
  },
  {
    id: "alertas-programas",
    number: "3.7",
    title: "Alertas de Programas",
    route: "/alertas-programas",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Notificações de abertura e encerramento de editais ministeriais.",
    shellType: "app",
    destinationId: "budget.programs",
    menuHidden: true,
  },
  {
    id: "emendas-assistente",
    number: "3.51",
    title: "Assistente Factual de Emendas",
    route: "/emendas/assistente",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Consultas factuais auditáveis sobre emendas e orçamento.",
    shellType: "app",
    destinationId: "budget.assistant",
  },
  {
    id: "financeiro",
    number: "3.25",
    title: "Financeiro do Gabinete",
    route: "/financeiro",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Módulo financeiro interno do gabinete.",
    shellType: "app",
  },
  {
    id: "pagamentos",
    number: "3.38",
    title: "Pagamentos & Remessas",
    route: "/pagamentos",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Lotes bancários BB Pix e remessas.",
    shellType: "app",
  },
  {
    id: "reembolsos",
    number: "3.44",
    title: "Reembolsos & Notas",
    route: "/reembolsos",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Solicitações de ressarcimento e notas fiscais.",
    shellType: "app",
  },
  {
    id: "certificado-apis",
    number: "3.15",
    title: "Certificado A1 & APIs",
    route: "/certificado-apis",
    macro: "gestao",
    macroLabel: "Gestão do Gabinete",
    description: "Conectores oficiais e credenciais SIOP GraphQL.",
    shellType: "app",
    destinationId: "office.integrations",
  },
  {
    id: "registros-manuais",
    number: "3.45",
    title: "Registros Manuais",
    route: "/registros-manuais",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Anotações internas do gabinete segregadas dos dados oficiais sincronizados.",
    shellType: "app",
    disabled: true,
  },

  // Legislativo
  {
    id: "cadastro-proposicao",
    number: "3.13",
    title: "Minutas de Proposição",
    route: "/cadastro-proposicao",
    macro: "legislativo",
    macroLabel: "Legislativo",
    description: "Minutas internas com histórico de versões (INTERNAL_DRAFT).",
    shellType: "app",
    destinationId: "legislative.drafts",
  },
  {
    id: "monitoramento-legislativo",
    number: "3.36",
    title: "Monitoramento Legislativo",
    route: "/monitoramento-legislativo",
    macro: "legislativo",
    macroLabel: "Legislativo",
    description: "Notícias por tema em consulta sob demanda.",
    shellType: "app",
    destinationId: "legislative.monitors",
  },
  {
    id: "propostas",
    number: "3.43",
    title: "Comparar Propostas",
    route: "/propostas",
    macro: "legislativo",
    macroLabel: "Legislativo",
    description: "Propostas eleitorais por município, candidatura e cargo (mandatoElectoralPlans).",
    shellType: "app",
    destinationId: "legislative.electoralPlans",
  },
  {
    id: "pesquisa-legislativa",
    number: "3.52",
    title: "Pesquisa Legislativa",
    route: "/pesquisa-legislativa",
    macro: "legislativo",
    macroLabel: "Legislativo",
    description: "Pesquisa semântica e análises temáticas na Câmara e Senado.",
    shellType: "app",
    destinationId: "legislative.research",
  },

  // Atuação Política, Agenda, Acervo & Comunicação
  {
    id: "meu-resultado",
    number: "3.31",
    title: "Meu Resultado",
    route: "/meu-resultado",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Resultado eleitoral da candidatura vinculada, despesas registradas e métricas digitais.",
    shellType: "app",
    destinationId: "political.myResult",
  },
  {
    id: "meu-resultado-dark",
    number: "3.32",
    title: "Meu Resultado (Noturno)",
    route: "/meu-resultado-dark",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Visualização analítica de resultado eleitoral em alto contraste escuro.",
    shellType: "app",
    menuHidden: true,
    destinationId: "political.myResult",
  },
  {
    id: "meu-resultado-mobile",
    number: "3.34",
    title: "Meu Resultado (Mobile)",
    route: "/meu-resultado-mobile",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Pré-visualização responsiva mobile 390px do painel eleitoral.",
    shellType: "app",
    menuHidden: true,
    destinationId: "political.myResult",
  },
  {
    id: "meu-resultado-estados",
    number: "3.33",
    title: "Meu Resultado (Estados)",
    route: "/meu-resultado-estados",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Estados de carregamento, vazio e indisponibilidade de métricas TSE.",
    shellType: "app",
    menuHidden: true,
    destinationId: "political.myResult",
  },
  {
    id: "resultados-2026",
    number: "3.47",
    title: "Resultados 2026 (TSE)",
    route: "/resultados-2026",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Explorador de votação eleitoral.",
    shellType: "app",
    destinationId: "political.territory",
  },
  {
    id: "mapa-territorial",
    number: "3.29",
    title: "Mapa Territorial",
    route: "/mapa-territorial",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Mapa territorial e distribuição de atuação.",
    shellType: "app",
    destinationId: "political.territory",
  },
  {
    id: "agenda-oficial",
    number: "3.4",
    title: "Agenda Oficial",
    route: "/agenda-oficial",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Calendário parlamentar com janela máxima de 31 dias e agenda pública.",
    shellType: "app",
    destinationId: "political.officialAgenda",
  },
  {
    id: "agenda-eventos",
    number: "3.3",
    title: "Agenda de Eventos",
    route: "/agenda-eventos",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Encontros regionais, audiências públicas e capacidade de público.",
    shellType: "app",
    destinationId: "political.events",
  },
  {
    id: "cadastro-evento",
    number: "3.11",
    title: "Cadastro de Evento",
    route: "/cadastro-evento",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Criação e edição de evento territorial com revisão otimista.",
    shellType: "app",
    destinationId: "political.events",
  },
  {
    id: "detalhe-evento",
    number: "3.20",
    title: "Detalhe do Evento",
    route: "/detalhe-evento",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Painel do evento, convites, avisos, acervo e portaria.",
    shellType: "app",
    destinationId: "political.events",
  },
  {
    id: "anotacoes-evento",
    number: "3.8",
    title: "Anotações do Evento",
    route: "/anotacoes-evento",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Ata do evento e histórico versionado no servidor.",
    shellType: "app",
    destinationId: "political.events",
  },
  {
    id: "eventos-avaliacao",
    number: "3.53",
    title: "Avaliação do Evento",
    route: "/eventos/avaliacao",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Formulário público/capacidade de feedback pós-evento (mandatoFeedback).",
    shellType: "public",
  },
  {
    id: "eventos-pesquisa",
    number: "3.54",
    title: "Pesquisa de Opinião",
    route: "/eventos/pesquisa",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Questionários segmentados do evento (mandatoEventSurveys).",
    shellType: "public",
  },
  {
    id: "diretorio-liderancas",
    number: "3.21",
    title: "Recepção e Carômetro",
    route: "/diretorio-liderancas",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Base estratégica de lideranças territoriais.",
    shellType: "app",
    destinationId: "political.leaders",
  },
  {
    id: "cadastro-lideranca",
    number: "3.12",
    title: "Cadastro de Liderança",
    route: "/cadastro-lideranca",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Inclusão de liderança territorial com histórico de revisões.",
    shellType: "app",
    destinationId: "political.leaders",
  },
  {
    id: "perfil-lideranca",
    number: "3.39",
    title: "Perfil da Liderança",
    route: "/perfil-lideranca",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Notas, visitas, demandas e vínculos com eventos e emendas.",
    shellType: "app",
    destinationId: "political.leaders",
  },
  {
    id: "acervo-fotos",
    number: "3.1",
    title: "Acervo de Fotos",
    route: "/acervo-fotos",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Galeria institucional de eventos com links curtos.",
    shellType: "app",
    destinationId: "political.events",
  },
  {
    id: "comunicacao-segmentada",
    number: "3.16",
    title: "Comunicação de Eventos",
    route: "/comunicacao-segmentada",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Preparo e envio controlado de avisos de evento (mandatoEventNotices).",
    shellType: "app",
    destinationId: "political.communications",
  },
  {
    id: "comunicacao-noticias",
    number: "3.55",
    title: "Notícias e Falas",
    route: "/comunicacao",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Clipping oficial, notícias web, preferências e histórico de entregas (mandatoNews).",
    shellType: "app",
    destinationId: "political.officialNews",
  },
  {
    id: "central-alertas",
    number: "3.56",
    title: "Central de Alertas",
    route: "/alertas",
    macro: "orcamento",
    macroLabel: "Orçamento",
    description: "Alertas agregados de emendas, programas, publicações oficiais e monitoramento legislativo.",
    shellType: "app",
    menuHidden: true,
  },
  {
    id: "resumo-territorial-discurso",
    number: "3.48",
    title: "Discurso Territorial",
    route: "/resumo-territorial-discurso",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Briefing territorial estruturado por UF e município.",
    shellType: "app",
    destinationId: "political.reports",
  },
  {
    id: "retrospectiva-relatorios",
    number: "3.49",
    title: "Retrospectiva & Relatórios",
    route: "/retrospectiva-relatorios",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Relatórios do mandato e exportação assíncrona (TXT/JSON/PDF).",
    shellType: "app",
    destinationId: "political.reports",
  },
  {
    id: "estrategias",
    number: "3.23",
    title: "Estratégias do Mandato",
    route: "/estrategias",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Planos estratégicos e diagnóstico territorial (bootstrapAdmin).",
    shellType: "app",
    destinationId: "political.strategies",
  },
  {
    id: "portaria-checkin",
    number: "3.40",
    title: "Portaria & Check-in",
    route: "/portaria-checkin",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Recepção com validação idempotente de check-in.",
    shellType: "reception",
    destinationId: "political.eventCheckIn",
  },
  {
    id: "modo-recepcao",
    number: "3.35",
    title: "Recepção e Carômetro",
    route: "/modo-recepcao",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Fila de atendimento, registro de presenças e visitas.",
    shellType: "reception",
    destinationId: "political.reception",
  },
  {
    id: "inscricao-publica",
    number: "3.27",
    title: "Inscrição Pública",
    route: "/inscricao-publica",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Credenciamento público em eventos com consentimentos granulares.",
    shellType: "public",
  },
  {
    id: "cartao-qr-assessor",
    number: "3.14",
    title: "Captação & Cartão QR",
    route: "/cartao-qr-assessor",
    macro: "politica",
    macroLabel: "Atuação Política",
    description: "Links de captação por QR Code, cadastros recebidos e autoatendimento.",
    shellType: "app",
    destinationId: "political.leaders",
  },

  // Rede Legada (Jornada 9)
  {
    id: "rede-convite",
    number: "3.57",
    title: "Convite Rede de Campanha",
    route: "/a/convite",
    macro: "sistema",
    macroLabel: "Rede Legada",
    description: "Cadastro público na rede de campanha legada.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "rede-grupo",
    number: "3.58",
    title: "Grupo de Mobilização",
    route: "/grupo",
    macro: "sistema",
    macroLabel: "Rede Legada",
    description: "Acesso ao grupo WhatsApp da rede legada (trackGroupClick).",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "rede-completar",
    number: "3.59",
    title: "Completar Cadastro",
    route: "/completar",
    macro: "sistema",
    macroLabel: "Rede Legada",
    description: "Atualização cadastral da equipe musical e rede legada.",
    shellType: "public",
    menuHidden: true,
  },

  // Gestão do Gabinete & Sistema
  { id: "guarda-chuva", number: "C12", title: "Guarda-Chuva Parlamentar", route: "/guarda-chuva", macro: "gestao", macroLabel: "Gestão do Gabinete", description: "Gabinetes parlamentares vinculados, convites e cobranças.", shellType: "app", destinationId: "office.umbrella" },
  { id: "ativar-guarda-chuva", number: "C12", title: "Convite Guarda-Chuva", route: "/ativar-guarda-chuva", macro: "sistema", macroLabel: "Sistema", description: "Aceite de vínculo parlamentar", shellType: "public", menuHidden: true },
  {
    id: "gestao-acessos",
    number: "3.26",
    title: "Gestão de Acessos",
    route: "/gestao-acessos",
    macro: "gestao",
    macroLabel: "Gestão do Gabinete",
    description: "Equipe, perfis de acesso, convites e ativação de membros.",
    shellType: "app",
    destinationId: "office.team",
  },
  {
    id: "biblioteca-componentes",
    number: "DS",
    title: "Biblioteca de Componentes",
    route: "/biblioteca-componentes",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Catálogo visual das primitivas e moléculas Spatial UI do Mandato Prime.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-atomos",
    number: "DS-01",
    title: "Biblioteca · Átomos & Moléculas",
    route: "/biblioteca-componentes/atomos",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Tipografia, ações, badges, campos, skeletons, KPIs, cards e telemetria.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-botoes",
    number: "DS-02",
    title: "Biblioteca · Botões & Interações",
    route: "/biblioteca-componentes/botoes",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Ações, seletores segmentados, chips, menus, switches, checkboxes e rádio.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-formularios",
    number: "DS-03",
    title: "Biblioteca · Formulários & Inputs",
    route: "/biblioteca-componentes/formularios",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Campos de texto, valores monetários, validação, busca, datas, notas, slider e upload.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-modais",
    number: "DS-04",
    title: "Biblioteca · Modais",
    route: "/biblioteca-componentes/modais",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Shell visual para consulta, detalhe, confirmação e formulário em sobreposição.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-cards",
    number: "DS-05",
    title: "Biblioteca · Cards & Containers",
    route: "/biblioteca-componentes/cards",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Cards de KPI, preditivos, Kanban, detalhes expansíveis, histórico e assistência.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-atomos-1",
    number: "DS-01A",
    title: "Biblioteca · Átomos & Moléculas · PNG 1",
    route: "/biblioteca-componentes/atomos-1",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Referência visual de átomos e moléculas, primeira captura.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-atomos-2",
    number: "DS-01B",
    title: "Biblioteca · Átomos & Moléculas · PNG 2",
    route: "/biblioteca-componentes/atomos-2",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Referência visual de átomos e moléculas, segunda captura equivalente.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-botoes-1",
    number: "DS-02A",
    title: "Biblioteca · Botões & Interações · PNG 3",
    route: "/biblioteca-componentes/botoes-1",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Referência visual de controles interativos, primeira captura.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-botoes-2",
    number: "DS-02B",
    title: "Biblioteca · Botões & Interações · PNG 4",
    route: "/biblioteca-componentes/botoes-2",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Referência visual de controles interativos, segunda captura equivalente.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "biblioteca-formularios-1",
    number: "DS-03A",
    title: "Biblioteca · Formulários & Inputs · PNG 5",
    route: "/biblioteca-componentes/formularios-1",
    macro: "sistema",
    macroLabel: "Design System",
    description: "Referência visual de formulários e entradas.",
    shellType: "public",
    menuHidden: true,
  },
  {
    id: "meu-perfil",
    number: "3.30",
    title: "Meu Perfil",
    route: "/meu-perfil",
    macro: "gestao",
    macroLabel: "Gestão do Gabinete",
    description: "Preferências pessoais e nome de exibição.",
    shellType: "app",
    destinationId: "office.self",
  },
  {
    id: "ai-mandato-coach",
    number: "3.5",
    title: "AI Mandato Coach",
    route: "/ai-mandato-coach",
    macro: "gestao",
    macroLabel: "Gestão do Gabinete",
    description: "Briefing executivo guiado com citações de fontes oficiais.",
    shellType: "app",
    destinationId: "budget.coach",
  },
  {
    id: "app-shell",
    number: "3.9",
    title: "App Shell & Permissões",
    route: "/app-shell",
    macro: "gestao",
    macroLabel: "Gestão do Gabinete",
    description: "Contexto real de navegação e simulador de estados de acesso.",
    shellType: "app",
  },
  {
    id: "login-mandato",
    number: "3.28",
    title: "Login do Mandato (/entrar)",
    route: "/entrar",
    macro: "sistema",
    macroLabel: "Acesso",
    description: "Autenticação institucional e resolução de vínculo.",
    shellType: "auth",
  },
  {
    id: "onboarding-mandato",
    number: "3.37",
    title: "Ativar Mandato (Onboarding)",
    route: "/ativar-mandato",
    macro: "sistema",
    macroLabel: "Acesso",
    description: "Aceite de convite de implantação e ativação do gabinete.",
    shellType: "auth",
  },
  {
    id: "superadmin-console",
    number: "3.50",
    title: "Console Superadmin",
    route: "/superadmin-console",
    macro: "sistema",
    macroLabel: "Superadmin",
    description: "Implantações, planos, faturas, governança e sessões temporárias de suporte.",
    shellType: "superadmin",
  },
];

export const VALID_SLUGS = new Set(
  ALL_SCREENS.map((s) => s.route.replace(/^\//, "")),
);

const SINGLE_SEGMENT_ALIASES: Record<string, string> = {
  "dashboard-executivo": "dashboard",
  "login-mandato": "entrar",
  "onboarding-mandato": "ativar-mandato",
  "administracao-plataforma": "superadmin-console",
  planos: "superadmin-console",
  faturamento: "superadmin-console",
  suporte: "superadmin-console",
  liderancas: "diretorio-liderancas",
  recepcao: "modo-recepcao",
  agenda: "agenda-oficial",
  eventos: "agenda-eventos",
  coach: "ai-mandato-coach",
  relatorios: "retrospectiva-relatorios",
  programas: "consulta-programas",
  "producao-legislativa": "pesquisa-legislativa",
};

export function resolveCatchAllRoute(segments: string[]): ResolvedRoute | null {
  const clean = segments;
  if (clean.length === 0) {
    const screen = ALL_SCREENS.find((s) => s.id === "dashboard-executivo")!;
    return { viewKey: "dashboard", params: {}, canonicalRoute: "/dashboard", screen };
  }

  // Exact single segment match or alias
  if (clean.length === 1) {
    const first = clean[0];
    const mapped = SINGLE_SEGMENT_ALIASES[first] ?? first;
    const screen =
      ALL_SCREENS.find((s) => s.route === `/${mapped}`) ??
      ALL_SCREENS.find((s) => s.id === mapped);
    if (screen) {
      const subtab = ["planos", "faturamento", "suporte", "emails"].includes(first) ? first : "";
      return {
        viewKey: screen.id,
        params: subtab ? { tab: subtab } : {},
        canonicalRoute: screen.route,
        screen,
      };
    }
    return null;
  }

  const joined = `/${clean.join("/")}`;

  // Exact multi-segment screens
  const exactMulti = ALL_SCREENS.find((s) => s.route === joined);
  if (exactMulti) {
    return {
      viewKey: exactMulti.id,
      params: {},
      canonicalRoute: exactMulti.route,
      screen: exactMulti,
    };
  }

  // Multi-segment aliases and parameterized routes across Journeys 1-13
  const [head, second, third] = clean;

  if (head === "administracao-plataforma") {
    if (third || !["planos", "faturamento", "suporte", "emails"].includes(second)) return null;
    const screen = ALL_SCREENS.find((s) => s.id === "superadmin-console")!;
    return {
      viewKey: "superadmin-console",
      params: { tab: second || "implantacoes" },
      canonicalRoute: "/superadmin-console",
      screen,
    };
  }

  if (head === "gabinete" && second === "equipe") {
    const screen = ALL_SCREENS.find((s) => s.id === "gestao-acessos")!;
    return { viewKey: "gestao-acessos", params: {}, canonicalRoute: screen.route, screen };
  }

  if (head === "configuracoes" && second === "banco") {
    const screen = ALL_SCREENS.find((s) => s.id === "pagamentos")!;
    return { viewKey: "pagamentos", params: { mode: "bank-settings" }, canonicalRoute: screen.route, screen };
  }

  if (head === "liderancas") {
    if (third) return null;
    if (!second) {
      const screen = ALL_SCREENS.find((s) => s.id === "diretorio-liderancas")!;
      return { viewKey: "diretorio-liderancas", params: {}, canonicalRoute: screen.route, screen };
    }
    if (second === "nova") {
      const screen = ALL_SCREENS.find((s) => s.id === "cadastro-lideranca")!;
      return { viewKey: "cadastro-lideranca", params: {}, canonicalRoute: screen.route, screen };
    }
    const screen = ALL_SCREENS.find((s) => s.id === "perfil-lideranca")!;
    return { viewKey: "perfil-lideranca", params: { leaderId: second }, canonicalRoute: screen.route, screen };
  }

  if (head === "captacao") {
    const screen = ALL_SCREENS.find((s) => s.id === "cartao-qr-assessor")!;
    return { viewKey: "cartao-qr-assessor", params: { token: second }, canonicalRoute: screen.route, screen };
  }

  if (head === "eventos") {
    const subMap: Record<string, string> = {
      detalhe: "detalhe-evento",
      novo: "cadastro-evento",
      anotacoes: "anotacoes-evento",
      portaria: "portaria-checkin",
      acervo: "acervo-fotos",
      comunicacao: "comunicacao-segmentada",
      inscricao: "inscricao-publica",
      avaliacao: "eventos-avaliacao",
      pesquisa: "eventos-pesquisa",
      pesquisas: "eventos-pesquisa",
    };
    const targetId = subMap[second];
    if (targetId) {
      const screen = ALL_SCREENS.find((s) => s.id === targetId)!;
      return {
        viewKey: targetId,
        params: third ? { token: third } : {},
        canonicalRoute: screen.route,
        screen,
      };
    }
  }

  if (head === "emendas") {
    const subMap: Record<string, string> = {
      assistente: "emendas-assistente",
      consulta: "consulta-emendas",
      programas: "consulta-programas",
      "alertas-programas": "alertas-programas",
      acompanhamento: "acompanhamento-kanban",
      beneficiarios: "beneficiarios-entidades",
      alertas: "alertas-execucao",
    };
    const targetId = subMap[second];
    if (targetId) {
      const screen = ALL_SCREENS.find((s) => s.id === targetId)!;
      return { viewKey: targetId, params: {}, canonicalRoute: screen.route, screen };
    }
    const screen = ALL_SCREENS.find((s) => s.id === "detalhe-emenda")!;
    return { viewKey: "detalhe-emenda", params: { amendmentId: second }, canonicalRoute: screen.route, screen };
  }

  if (head === "legislativo") {
    const subMap: Record<string, string> = {
      producao: "pesquisa-legislativa",
      minutas: "cadastro-proposicao",
      monitores: "monitoramento-legislativo",
      planos: "propostas",
      pesquisa: "pesquisa-legislativa",
    };
    const targetId = subMap[second];
    if (targetId) {
      const screen = ALL_SCREENS.find((s) => s.id === targetId)!;
      return { viewKey: targetId, params: {}, canonicalRoute: screen.route, screen };
    }
  }

  if (head === "relatorios" && second === "territorial") {
    const screen = ALL_SCREENS.find((s) => s.id === "resumo-territorial-discurso")!;
    return { viewKey: "resumo-territorial-discurso", params: {}, canonicalRoute: screen.route, screen };
  }

  if (head === "estrategias") {
    const screen = ALL_SCREENS.find((s) => s.id === "estrategias")!;
    return {
      viewKey: "estrategias",
      params: second === "nova" ? { mode: "new" } : { strategyId: second },
      canonicalRoute: screen.route,
      screen,
    };
  }

  if (head === "a" && second) {
    const screen = ALL_SCREENS.find((s) => s.id === "rede-convite")!;
    return { viewKey: "rede-convite", params: { slug: second }, canonicalRoute: screen.route, screen };
  }

  if (head === "grupo" && second && third) {
    const screen = ALL_SCREENS.find((s) => s.id === "rede-grupo")!;
    return {
      viewKey: "rede-grupo",
      params: { personId: second, token: third },
      canonicalRoute: screen.route,
      screen,
    };
  }

  if (head === "completar" && second && third) {
    const screen = ALL_SCREENS.find((s) => s.id === "rede-completar")!;
    return {
      viewKey: "rede-completar",
      params: { personId: second, token: third },
      canonicalRoute: screen.route,
      screen,
    };
  }

  return null;
}

export function getScreenByRoute(pathname: string): ScreenEntry {
  const segments = (pathname || "/dashboard").split("/").filter(Boolean);
  const resolved = resolveCatchAllRoute(segments);
  return (
    resolved?.screen ??
    ALL_SCREENS.find((s) => s.route === "/dashboard")!
  );
}
