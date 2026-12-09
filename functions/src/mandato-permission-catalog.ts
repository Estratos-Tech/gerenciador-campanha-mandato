// Pure C02 catalogue shared by backend authorization and local UI fixtures.
import { MANDATO_PROFILES } from "./mandato-policy";
export const V2_ADMIN_ACTIONS = [
  "gabinete.perfis.read",
  "gabinete.perfis.create",
  "gabinete.perfis.update",
  "gabinete.perfis.archive",
] as const;
const legacyActions = [...new Set(Object.values(MANDATO_PROFILES).flatMap((p) => [...p]))];
const area = (id: string) =>
  id.startsWith("gabinete.")
    ? "office"
    : id.startsWith("legislativo.")
      ? "legislative"
      : id.startsWith("orcamento.")
        ? "budget"
        : "political";
const labels: Record<string, string> = {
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
  "legislativo.minutas.write": "Gerenciar minutas",
  "legislativo.monitores.manage": "Gerenciar monitores",
  "orcamento.emendas.read": "Consultar emendas",
  "orcamento.registros.write": "Gerenciar registros internos",
  "orcamento.relatorios.export": "Exportar relatórios",
  "politica.liderancas.read": "Consultar lideranças",
  "politica.liderancas.write": "Gerenciar lideranças",
  "politica.eventos.read": "Consultar eventos",
  "politica.eventos.write": "Gerenciar eventos",
  "politica.recepcao.read": "Consultar recepção",
  "politica.atendimentos.create": "Registrar atendimento",
  "politica.segmentos.read": "Consultar segmentos",
  "politica.comunicacao.send": "Preparar comunicação autorizada",
};
export const V2_PERMISSIONS = Object.freeze(
  [...legacyActions, ...V2_ADMIN_ACTIONS].sort().map((id) =>
    Object.freeze({
      id,
      areaId: area(id),
      resource: id.split(".").slice(0, -1).join("."),
      label: labels[id],
    }),
  ),
);
