export type LegacyPage = 'my-results' | 'election-results' | 'strategies' | 'research' | 'legislative-monitoring' | 'official-news' | 'alerts' | 'expenses' | 'forecasts' | 'contractors' | 'fuel' | 'vehicles' | 'payments' | 'reimbursements' | 'official-agenda';
export type PreviewModule = 'office' | 'legislative' | 'budget' | 'political';
export const legacyPages: {id: LegacyPage; label: string; module: PreviewModule; route: string}[] = [
{id:'my-results',label:'Meu resultado',module:'political',route:'/meu-resultado'},
{id:'election-results',label:'Resultados eleitorais',module:'political',route:'/resultados-2026'},
{id:'strategies',label:'Estratégias',module:'political',route:'/estrategias'},
{id:'research',label:'Pesquisa legislativa',module:'legislative',route:'/pesquisa-legislativa'},
{id:'legislative-monitoring',label:'Monitoramento por tema',module:'legislative',route:'/monitoramento-legislativo'},
{id:'official-news',label:'Comunicação e notícias',module:'legislative',route:'/comunicacao'},
{id:'alerts',label:'Central de alertas',module:'office',route:'/alertas'},
{id:'expenses',label:'Controle de gastos',module:'budget',route:'/financeiro'},
{id:'forecasts',label:'Previsão de custos',module:'budget',route:'/financeiro'},
{id:'contractors',label:'Contratados',module:'budget',route:'/financeiro'},
{id:'fuel',label:'Abastecimentos',module:'budget',route:'/financeiro'},
{id:'vehicles',label:'Veículos',module:'budget',route:'/financeiro'},
{id:'payments',label:'Pagamentos',module:'budget',route:'/pagamentos'},
{id:'reimbursements',label:'Notas e reembolsos',module:'budget',route:'/reembolsos'},
{id:'official-agenda',label:'Agenda oficial',module:'political',route:'/agenda'},
];
