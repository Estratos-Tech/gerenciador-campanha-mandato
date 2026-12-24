# Módulo Estratégia e Analytics

## Objetivo

Reunir contexto do candidato, estratégias de campanha, publicações selecionadas, inteligência eleitoral/financeira, métricas do Instagram e conversas assistidas por IA.

## Acesso

As operações são administrativas e limitadas ao tenant resolvido pelo backend. IDs de estratégia, conta social ou candidato enviados pelo navegador não podem alterar o escopo autorizado.

No C02 v2, o perfil de sistema `assessor_legislativo` recebe leitura, escrita e análise de Estratégias. O teto efetivo dos planos C10 inclui essas ações conforme [ADR 059](../adr/ADR-059-estrategias-assessoria-legislativa.md); o membro ainda precisa ter o perfil atribuído e o backend revalida o tenant e a operação.

## Dados principais

- `campaignAiProfiles`: contexto persistido do candidato e conversas gerais.
- `campaignStrategies`: objetivo, contexto, roteiros, publicações relacionadas e mensagens por estratégia.
- `instagramConnections`: vínculo OAuth da conta profissional com o tenant.
- `instagramFollowerSnapshots`: série histórica de seguidores.
- `instagramStoryMedia`: dados temporais necessários às métricas de stories.

## Fluxos

1. Administrador configura o perfil estratégico do candidato.
2. OAuth conecta uma conta profissional do Instagram ao tenant.
3. O backend consulta e normaliza métricas e publicações.
4. Estratégias vinculam objetivo, contexto, roteiros e até o limite aceito de publicações selecionadas.
5. A IA recebe contexto limitado e produz análise ou sugestões; a decisão continua humana.
6. Snapshot agendado preserva métricas que a API externa não mantém indefinidamente.

## Regras

- Estado OAuth deve ser de uso único, ter validade e estar vinculado ao tenant/usuário que iniciou o fluxo.
- Tokens Meta e chaves de IA ficam em configuração protegida e nunca retornam ao frontend.
- Métricas devem exibir período, limitações e indisponibilidades da API.
- Na visão geral, a falha no carregamento ou a ausência de um indicador mostra “—”; zero aparece somente quando o valor zero foi recebido ou calculado de dados disponíveis. Listas não carregadas mostram falha de consulta, distinta de uma lista vazia confirmada. A legenda de origem não afirma conexão com o Instagram nem carregamento do TSE quando esses dados faltam.
- Na estratégia individual, a lista de posts distingue consulta falha de ausência confirmada de posts e oferece nova tentativa de leitura. A seleção continua limitada a 100 posts e expõe o estado escolhido no controle.
- A consulta ao histórico de uma estratégia preserva as mensagens se o Instagram não fornecer os posts; a resposta indica separadamente que os posts não foram carregados. A consulta isolada de posts propaga a falha para permitir nova tentativa na interface.
- Erros internos genéricos da integração recebem uma orientação da operação na interface; mensagens específicas e úteis devolvidas pelo serviço permanecem visíveis.
- Se a carga inicial falhar, a visão geral oferece nova tentativa e mantém indisponíveis as ações de salvar perfil, criar estratégia ou consultar a IA até os dados serem carregados.
- Para uma estratégia existente, falha ao buscar o histórico da conversa aparece separada de uma conversa vazia, com nova tentativa; análise e envio de mensagens aguardam a leitura do histórico. Uma estratégia recém-criada começa com histórico vazio válido.
- A análise individual salva o contexto editado antes de consultar a IA. Se o salvamento falhar, a consulta não é enviada e a mensagem digitada permanece disponível para nova tentativa.
- A interface adiciona pergunta e resposta ao histórico visível somente após o retorno bem-sucedido da operação de conversa ou pesquisa. Em falha, não mostra pergunta isolada como histórico concluído e preserva o texto digitado para nova tentativa.
- Em Meu Resultado, a conversa sobre o candidato pode ser carregada sem métricas ou conexão ativa do Instagram. Falha na leitura do histórico oferece nova tentativa e bloqueia o envio até a leitura concluir; falha no envio preserva o texto digitado e não cria uma pergunta isolada na interface. O contexto da IA inclui métricas do Instagram somente quando disponíveis.
- Falhas genéricas das operações de Instagram recebem mensagens específicas da ação e estado de erro acessível. Se a consulta de outro período falhar, as últimas métricas carregadas permanecem identificadas pelo período original; a ausência de uma primeira consulta bem-sucedida oferece nova tentativa.
- Dados eleitorais, financeiros e sociais mantêm sua origem; agregação não transforma estimativa em fato.
- A IA não recebe autoridade para alterar dados, publicar conteúdo ou consultar outro tenant.
- Links e IDs citados pela IA devem ser validados contra o contexto permitido quando usados como evidência.

## Implementação e testes

- Interface ativa: `frontend/src/components/screens/StrategyView.tsx`, sob `/estrategias`, `/estrategias/nova` e `/estrategias/:id` no App Router do Next.js. A leitura usa `bootstrapAdmin` com `namespace: 'strategy'`; lista, perfil, detalhe, posts e conversas exibem dados do tenant autorizado. A navegação usa `Link` e o roteador do Next.js. O `ScopedQueryProvider` separa cache por conta, gabinete e revisão de permissões. O [contrato da estratégia](../specs/estrategia-e-instagram.md#6-contrato-de-api) define as ações e grants; o backend revalida cada operação. A conexão OAuth do Instagram permanece restrita à política legada.
- Backend: `functions/src/instagram-analytics.ts` e roteamento administrativo em `functions/src/index.ts`.
- Agendamento: `snapshotInstagramAnalytics`.

A origem das credenciais de integração em HML segue o [contrato do Firestore remoto](../integrations.md#credenciais-no-firestore-remoto-de-homologação). Configurações por cliente mantêm criptografia e autorização existentes; valores não são devolvidos ao navegador.

Análise do Instagram não troca falha de credencial ou de IA por heurística local. OAuth, Graph e estratégia/pesquisa devolvem erros estáveis sanitizados nos consumidores afetados; a ação de métricas mantém seu contrato independente. [Contrato e limites](../integrations.md#cadastro-inicial-bancário-e-correções-da-revisão).
