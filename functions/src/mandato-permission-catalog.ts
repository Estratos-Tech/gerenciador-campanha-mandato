// Pure C02 catalogue shared by backend authorization and local UI fixtures.
import { MANDATO_PROFILES } from "./mandato-policy";
export const V2_ADMIN_ACTIONS = [
  "gabinete.perfis.read",
  "gabinete.perfis.create",
  "gabinete.perfis.update",
  "gabinete.perfis.archive",
] as const;
export const V2_STRATEGY_ACTIONS = [
  "politica.estrategias.read",
  "politica.estrategias.write",
  "politica.estrategias.analyze",
] as const;
export const V2_TERRITORY_ACTIONS = ["politica.territorio.read"] as const;
export const V2_ELECTORAL_PLAN_ACTIONS = ["legislativo.planos-eleitorais.read"] as const;
export const V2_LEGISLATIVE_RESEARCH_ACTIONS = ["legislativo.pesquisa.read", "legislativo.pesquisa.analyze"] as const;
export const V2_NEWS_ACTIONS = ["politica.noticias.read", "politica.noticias.mark_read", "politica.noticias.collect", "politica.noticias.preferences.write", "politica.noticias.web.read", "politica.noticias.diagnostics.read"] as const;
// Reserved for the separate C02 Official Agenda adapter; no existing profile or plan receives these.
export const V2_OFFICIAL_AGENDA_ACTIONS = ["politica.agenda.read", "politica.agenda.write"] as const;
// Reserved for mobilization; no profile or plan receives these automatically.
export const V2_AGENDA_MOBILIZATION_ACTIONS = ["politica.agenda.mobilizacao.read", "politica.agenda.contatos.read", "politica.agenda.mobilizacao.write"] as const;
export const V2_DELIVERY_ACTIONS = ["gabinete.entregas.read", "gabinete.entregas.test"] as const;
export const V2_ALERT_CENTER_ACTIONS = ["orcamento.alertas.mark_read"] as const;
// Internal finance adapters only; no Callable, route, profile or plan receives these automatically.
export const V2_FINANCE_ACTIONS = ["orcamento.financeiro.read", "orcamento.financeiro.write", "orcamento.financeiro.settings.manage"] as const;
export const V2_MY_RESULT_ACTIONS = ["politica.resultados.meu.read", "politica.resultados.meu.manage", "politica.resultados.custos.read", "politica.instagram.read"] as const;
export const V2_RECEPTION_AND_MINUTES_ACTIONS = [
  "politica.recepcao.manage",
  "politica.recepcao.history.read",
  "politica.eventos.ata.read",
  "politica.eventos.ata.write",
] as const;
const legacyActions = [...new Set(Object.values(MANDATO_PROFILES).flatMap((p) => [...p]))];
const area = (id: string) =>
  (V2_STRATEGY_ACTIONS as readonly string[]).includes(id)
    ? "legislative"
    : id.startsWith("gabinete.")
    ? "office"
    : id.startsWith("legislativo.")
      ? "legislative"
      : id.startsWith("orcamento.")
        ? "budget"
        : "political";
const labels: Record<string, string> = {
  "gabinete.entregas.read": "Consultar saúde de entregas",
  "gabinete.entregas.test": "Executar testes de entrega",
  "politica.resultados.meu.read": "Consultar Meu Resultado",
  "politica.resultados.meu.manage": "Vincular candidatura ao gabinete",
  "politica.resultados.custos.read": "Consultar custo agregado da campanha",
  "politica.instagram.read": "Consultar métricas do Instagram",
  "gabinete.perfis.read": "Consultar perfis",
  "gabinete.perfis.create": "Criar perfis",
  "gabinete.perfis.update": "Editar perfis",
  "gabinete.perfis.archive": "Arquivar perfis",
  "gabinete.perfis.assign": "Atribuir perfis",
  "gabinete.equipe.read": "Consultar equipe",
  "gabinete.equipe.invite": "Convidar equipe",
  "gabinete.equipe.update": "Atualizar equipe",
  "gabinete.equipe.deactivate": "Gerenciar atividade de membros",
  "gabinete.integracoes.read": "Consultar integrações",
  "gabinete.integracoes.manage": "Configurar integrações",
  "gabinete.perfil.self.read": "Consultar o próprio perfil",
  "gabinete.perfil.self.update": "Atualizar o próprio perfil",
  "gabinete.onboarding.read": "Consultar onboarding",
  "gabinete.onboarding.update": "Atualizar onboarding",
  "gabinete.onboarding.complete": "Concluir onboarding",
  "legislativo.proposicoes.read": "Consultar produção legislativa",
  "legislativo.planos-eleitorais.read": "Consultar planos eleitorais do TSE",
  "legislativo.pesquisa.read": "Consultar histórico e evidências de pesquisas legislativas",
  "legislativo.pesquisa.analyze": "Analisar evidências da pesquisa legislativa com IA",
  "politica.noticias.read": "Consultar notícias e alertas do mandato",
  "politica.noticias.mark_read": "Marcar notícias e alertas como lidos",
  "politica.noticias.collect": "Solicitar coleta de notícias e alertas do mandato",
  "politica.noticias.preferences.write": "Alterar as próprias preferências de e-mail de notícias",
  "politica.noticias.web.read": "Consultar metadados de notícias na web",
  "politica.noticias.diagnostics.read": "Consultar resumo operacional das buscas de notícias",
  "politica.agenda.read": "Consultar compromissos e fontes da Agenda Oficial",
  "politica.agenda.write": "Gerenciar compromissos da Agenda Oficial",
  "politica.agenda.mobilizacao.read": "Consultar elenco e atribuições da Agenda Oficial",
  "politica.agenda.contatos.read": "Consultar telefones na mobilização da Agenda Oficial",
  "politica.agenda.mobilizacao.write": "Gerenciar atribuições da Agenda Oficial",
  "orcamento.alertas.mark_read": "Marcar alertas de emendas e programas como lidos",
  "orcamento.financeiro.read": "Consultar despesas financeiras",
  "orcamento.financeiro.write": "Criar e editar despesas financeiras",
  "orcamento.financeiro.settings.manage": "Gerenciar limites e categorias financeiros",
  "legislativo.minutas.write": "Gerenciar minutas",
  "legislativo.monitores.manage": "Gerenciar monitores",
  "orcamento.emendas.read": "Consultar emendas",
  "orcamento.registros.write": "Gerenciar registros internos",
  "orcamento.relatorios.export": "Exportar relatórios",
  "politica.liderancas.read": "Consultar lideranças",
  "politica.liderancas.write": "Gerenciar lideranças",
  "politica.territorio.read": "Consultar mapa territorial e eleitos",
  "politica.eventos.read": "Consultar eventos",
  "politica.eventos.write": "Gerenciar eventos",
  "politica.recepcao.manage": "Chamar, concluir, retirar e recolocar atendimentos",
  "politica.recepcao.history.read": "Consultar histórico e justificativas da recepção",
  "politica.eventos.ata.read": "Consultar atas privadas de eventos",
  "politica.eventos.ata.write": "Editar atas privadas de eventos",
  "politica.recepcao.read": "Consultar recepção",
  "politica.atendimentos.create": "Registrar atendimento",
  "politica.segmentos.read": "Consultar segmentos",
  "politica.comunicacao.send": "Preparar comunicação autorizada",
  "politica.estrategias.read": "Consultar estratégias e métricas sociais",
  "politica.estrategias.write": "Gerenciar estratégias e conversas",
  "politica.estrategias.analyze": "Consultar IA de estratégias",
};
export const V2_PERMISSIONS = Object.freeze(
  [...legacyActions, ...V2_RECEPTION_AND_MINUTES_ACTIONS, ...V2_ADMIN_ACTIONS, ...V2_STRATEGY_ACTIONS, ...V2_TERRITORY_ACTIONS, ...V2_ELECTORAL_PLAN_ACTIONS, ...V2_LEGISLATIVE_RESEARCH_ACTIONS, ...V2_NEWS_ACTIONS, ...V2_OFFICIAL_AGENDA_ACTIONS, ...V2_AGENDA_MOBILIZATION_ACTIONS, ...V2_ALERT_CENTER_ACTIONS, ...V2_DELIVERY_ACTIONS, ...V2_FINANCE_ACTIONS, ...V2_MY_RESULT_ACTIONS].sort().map((id) =>
    Object.freeze({
      id,
      areaId: area(id),
      resource: id.split(".").slice(0, -1).join("."),
      label: labels[id],
    }),
  ),
);
