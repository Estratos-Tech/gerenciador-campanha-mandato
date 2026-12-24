# Plano de engenharia — Estratégias do Mandato

## Estado observado

- `frontend/src/lib/navigation.ts` registra `/estrategias` como a tela
  `estrategias`, destino `political.strategies`.
- `frontend/src/components/ScreenRouter.tsx` renderiza `EstrategiasView`.
- A prévia anterior em `OutreachAndCommsViews.tsx` chamava
  `POST /api/ai/coach` e exibia três cartões fixos; a implementação ativa está
  em `StrategyView.tsx` e usa o contrato Callable.
- O contrato existente em `docs/specs/estrategia-e-instagram.md` define o fluxo
  `strategy` e os grants `politica.estrategias.read/write/analyze`.
- `functions/src/instagram-analytics.ts` já possui `handleCampaignStrategy`
  com bootstrap, persistência de estratégia, conversas, posts e pesquisa.

## Integração proposta

1. Resolver a entrada autenticada e o contexto de autorização antes de expor a
   rota.
2. Carregar `strategy.bootstrap` via `bootstrapAdmin` e mostrar perfil,
   estratégias, histórico da visão geral e inteligência disponível.
3. Substituir o POST genérico `/api/ai/coach` por `strategyOverviewChat`, com
   `message` e, quando aplicável, `start`/`end`.
4. Preservar o histórico somente após resposta bem-sucedida; falha mantém o
   texto digitado e não cria turno incompleto.
5. Para criação/edição, usar `saveCandidateContext` e `saveStrategy`, limitando
   `selectedPosts` a 100 e validando o tenant no servidor.
6. Ocultar ações de escrita e análise sem os grants necessários; o backend deve
   revalidar cada chamada após revogação.

## Contratos, autorização e falhas

| Operação | Entrada | Autorização | Resultado/limite |
| --- | --- | --- | --- |
| `bootstrap` | nenhuma | `politica.estrategias.read` | perfil, estratégias, histórico e inteligência; fontes podem estar indisponíveis separadamente |
| `strategyOverviewChat` | `message`, período opcional | read + write + analyze | resposta e contagem; não inventar métrica nem causalidade |
| `saveCandidateContext` | `candidateContext` | read + write | contexto persistido no tenant |
| `saveStrategy` | título, objetivo, contexto, roteiros e posts | read + write | estratégia com ID estável; até 100 posts |
| `strategyMessages` | `strategyId` | read | histórico e estado dos posts |
| `clearStrategyOverviewMessages` | nenhuma | read + write | limpa apenas conversa geral |

Falhas de fonte, IA ou Instagram devem permanecer distintas de lista vazia e
zero confirmado. Timeout/repetição não deve duplicar turnos nem salvar uma
pergunta sem resposta. Nenhum token OAuth, segredo ou `tenantId` confiado pelo
navegador deve retornar ou ampliar o escopo.

## Testes e verificações

- `functions/test/strategy-v2-permissions.test.cjs`: grants, tenant e revogação.
- `functions/test/strategy-posts-partial.test.cjs`: falha parcial de posts sem
  perder histórico.
- Adicionar teste de integração da tela para carregamento, erro, retry e
  preservação do texto digitado.
- Executar `npm run lint`, `npm run test:unit` e `npm --prefix functions run build`
  conforme o escopo final da implementação.
