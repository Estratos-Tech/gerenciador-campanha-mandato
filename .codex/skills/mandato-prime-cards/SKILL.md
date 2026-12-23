---
name: mandato-prime-cards
description: Criar, revisar e migrar cards e containers do Mandato Prime para a linguagem Spatial UI, preservando semântica, hierarquia de informação, estados e tema claro/escuro.
---

# Cards do Mandato Prime

Use esta skill ao criar ou revisar cards, painéis, containers de vidro, KPIs, detalhes expansíveis, registros operacionais, histórico ou assistência contextual no Mandato Prime.

## Referência visual

Consulte /biblioteca-componentes/cards antes de compor uma nova tela. A referência usa superfícies translúcidas, borda atômica, sombra em três camadas, blur moderado e hierarquia densa sem sacrificar contraste. Preserve os tokens de frontend/src/design-system/tokens.css e os componentes exportados por @/design-system.

## Escolha semântica

- SpatialMetricCard é um article de uma métrica independente: rótulo curto, valor tabular, contexto/fonte e badge ou ícone opcional. Não use para uma ação isolada.
- SpatialPredictionCard comunica cenário, projeção ou recomendação; o título deve explicar a decisão e as ações devem ser explícitas (Simular, Ver pendentes).
- SpatialKanbanCard representa um registro operacional identificável; preserve referência em fonte monoespaçada, título, estado, valor, prioridade e nota contextual.
- SpatialDisclosure serve para dados secundários que o usuário pode expandir sem trocar de página; o resumo precisa explicar o conteúdo e o painel deve permanecer associado ao registro.
- Um container de histórico usa lista ordenada ou lista de eventos, data/horário em fonte monoespaçada e texto que distingue fato oficial, atualização parcial e anotação manual.
- Um container de assistente deve separar recomendação, prioridade e entrada de pergunta; nunca apresente sugestão como confirmação de operação financeira.
- SpatialPanel é o container estrutural neutro. Use elevation=overlay apenas quando o conteúdo estiver sobre a página; não transforme todo painel em card acionável.

## Regras de acessibilidade e estado

- Use article, section, details/summary, dl, listas e cabeçalhos conforme a função do conteúdo; não use div clicável para substituir um controle.
- O card deve continuar compreensível sem cor, cursor glow ou hover. Prioridade, fonte e cobertura devem ter texto explícito.
- Valores financeiros, percentuais, contagens e horários usam numerais tabulares; identificadores e códigos usam fonte monoespaciada.
- Estados de carregamento usam SpatialSkeleton; ausência de dados usa SpatialEmptyState; falha ou cobertura parcial usa SpatialAlert ou badge textual.
- Cards que têm ação usam SpatialButton ou SpatialLinkButton com verbo e nome acessível. O card inteiro não deve ser clicável quando houver ações concorrentes.
- Verifique claro/escuro, largura móvel, foco visível e redução de movimento antes de concluir a implementação.

## Limites

Cards não devem conter contratos de negócio, autorizações ou confirmações inventadas. A skill define a composição visual e a semântica; dados, permissões e evidências continuam vindo dos contratos do projeto.
