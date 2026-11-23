# Plano de evolução da área Emendas

## Escopo e critérios

Migrar a apresentação para o tema do protótipo `prototypes/amendments-neural-dashboard.html`, dentro da SPA React/Vite. Preservar os contratos financeiros, autorização e evidências definidos no [Módulo Emendas](modules/amendments.md). O relatório HTML fornecido é referência de hierarquia, não fonte dinâmica de números ou conclusões.

## Etapas

1. **Concluída — fundação de navegação.** Rotas de consulta e alertas sob Emendas, com carregamento independente das páginas de alertas e badges por categoria. `/emendas` e `/emendas/consulta` mantêm a tela existente durante a transição. Os contadores representam apenas o retrato disponível: o backend retorna até 100 registros recentes por categoria antes de filtrar o escopo.
2. **Pendente — estado compartilhado.** Unificar consulta de notificações do menu, sino e páginas; proteger leituras contra respostas antigas após marcação; acrescentar contadores globais autorizados no backend e paginação dos alertas. Preservar leitura explícita individual. Não introduzir marcação em massa sem contrato próprio.
3. **Pendente — nova consulta.** Extrair tipos, cliente e controle de busca da tela atual. Converter o tema neural para componentes React com tokens isolados e suporte aos temas existentes. Preservar filtros, individuais/coletivas, paginação e retorno de foco. Remover os painéis de alertas da consulta antiga ao finalizar a troca.
4. **Pendente — cards, dropdown e detalhes.** Card com identificação e consolidação financeira; dropdown com destinações e operações já carregadas; botão Ver detalhes com documentos, datas, linha do tempo, execução física, conflitos, memória completa e evidências. Definir matriz de campos para impedir perda de informação ou repetição desnecessária. Preservar cache por tenant/exercício/configuração e cancelamento lógico.
5. **Pendente — beneficiários do tenant.** Criar contrato de pesquisa sobre registros armazenados e autorizados, com nome, CNPJ e exercício. CNPJ completo une identidades; nomes iguais sem documento não unem fontes. Distinguir indicação de favorecido de execução e expor cobertura histórica. Avaliar necessidade de índice persistente e ADR antes de criá-lo.
6. **Pendente — agregados e dashboard.** Criar leitura agregada da visão materializada, independente da paginação. Cada métrica deve carregar cobertura, escopo e exclusões. Não repartir valores por território ou programa quando o vínculo financeiro não estiver publicado; emendas multiclassificadas não podem duplicar totais.
7. **Pendente — resumos auditáveis.** Gerar texto por regras a partir dos mesmos fatos financeiros e operacionais. Resumo geral no dashboard e contextual no card, com referências. Ausência de registro não vira zero; prazo vencido não comprova perda. Ranking, verificações cruzadas e projeções do relatório exigem contratos e evidências próprios. IA é opcional e não requisito desta etapa.
8. **Pendente — validação e retirada do legado.** Testar troca de tenant, autorização, respostas atrasadas, alertas, navegação direta/voltar, teclado, celular, fontes parciais e reconciliação. Retirar a composição antiga somente com equivalência de informação comprovada. Deploy, commit e push dependem de solicitação explícita.

## Entrega inicial e limites

As páginas de alertas reutilizam `state`, `programAlerts`, `read` e `readProgram`, mantendo a autorização do backend. O menu atualiza contagens a cada minuto e após leitura nas novas páginas. O sino e a tela antiga ainda possuem seus ciclos próprios; sua unificação é a etapa 2. Dashboard e beneficiários ainda não são destinos publicados no menu. Não há alteração de banco, regras ou integração externa nesta entrega.
