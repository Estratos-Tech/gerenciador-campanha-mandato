# Spec: Estratégia, IA e Analytics do Instagram

**Status:** Aceita
**Versão:** 1.2
**Relacionado a:** ADR 005 — Monólito modular e API Callable; ADR 006

## 1. Contexto

O módulo mantém perfil estratégico, estratégias, roteiros, posts selecionados, conversas assistidas e métricas do Instagram. Tokens OAuth e chaves de IA são protegidos no backend.

## 2. Objetivo

Oferecer contexto e análises por tenant sem conceder à IA autoridade para publicar, alterar dados ou citar evidência fora do conjunto permitido.

## 3. Escopo

**Incluso:**
- perfil geral do candidato e estratégias;
- conversas gerais e por estratégia;
- OAuth e analytics de conta profissional do Instagram;
- snapshots agendados de métricas;
- seleção limitada de posts como contexto.

**Fora de escopo:**
- publicação automática em rede social;
- decisão estratégica autônoma;
- garantia de disponibilidade histórica pela Meta;
- cruzamento de outro tenant.

## 4. Requisitos Funcionais

| ID | Requisito |
|----|-----------|
| RF01 | Perfil, estratégia e conta social devem permanecer vinculados ao tenant autorizado. |
| RF02 | Estado OAuth deve ser temporário, de uso único e vinculado ao usuário/tenant iniciador. |
| RF03 | Tokens e chaves não podem retornar ao frontend. |
| RF04 | Snapshot deve preservar período, origem e indisponibilidade. |
| RF05 | Contexto enviado à IA deve ser minimizado e limitado. |
| RF06 | Exclusão de conversa não deve apagar a estratégia ou roteiros sem ação explícita distinta. |

## 5. Critérios de Aceite (Gherkin)

```gherkin
Cenário: Callback OAuth usa estado expirado
  Dado que o estado foi emitido para um usuário e tenant
  Quando o callback ocorre após a validade ou em outro tenant
  Então a conexão é recusada e nenhum token é persistido

Cenário: Limpeza da conversa de uma estratégia
  Dado que a estratégia possui roteiro e mensagens
  Quando o administrador limpa apenas o histórico de IA
  Então as mensagens são removidas
  E o roteiro e a estratégia são preservados
```

## 6. Contrato de API

O consumidor operacional usa a Callable `bootstrapAdmin` com `{namespace:'strategy'|'instagram',action,...}`. `reviewFinanceDuplicate` ainda roteia os mesmos namespaces por compatibilidade; seu nome não define a finalidade da operação. O backend deriva o tenant do perfil autenticado; para política legada exige administrador ativo e para C02 v2 revalida os grants explícitos e o tenant em cada operação. `tenantId` enviado pelo navegador não concede acesso. As respostas abaixo são o objeto `data` retornado pela Callable.

| Namespace | Ação | Entrada específica | Saída principal |
| --- | --- | --- | --- |
| `strategy` | `bootstrap` | nenhuma | `{profile,strategies,overviewMessages,intelligence}`; cada fonte da inteligência pode estar indisponível separadamente |
| `strategy` | `saveCandidateContext` | `candidateContext` | `{saved,candidateContext}` |
| `strategy` | `saveStrategy` | `strategyId?`, `title`, `objective`, `context`, `scripts`, `selectedPosts` (até 100) | `{strategy}`; ID existente precisa pertencer ao tenant |
| `strategy` | `strategyMessages` | `strategyId` | `{messages,posts,postsAvailable}`; falha dos posts não apaga o histórico |
| `strategy` | `strategyPosts` | nenhuma | `{posts}` ou erro para nova tentativa |
| `strategy` | `strategyOverviewChat`, `strategyChat`, `researchStrategyContent` | `message` ou `strategyId` conforme a ação | `{answer,...}`; a interface só acrescenta o turno após sucesso |
| `strategy` | `clearStrategyOverviewMessages`, `clearStrategyMessages` | `strategyId` na conversa individual | `{cleared,removed}`; preserva estratégia e roteiros |
| `instagram` | `status`, `beginOauth`, `completeOauth`, `disconnect`, `metrics`, `analyze` | `code/state` para callback; `start/end` para métricas e análise | status sem token, URL de autorização, confirmação, métricas com `period`, ou `{analysis,metrics}` conforme a ação |

Erros possíveis incluem `unauthenticated`, `permission-denied`, `invalid-argument`, `not-found`, `failed-precondition` e `unavailable`. `snapshotInstagramAnalytics` continua agendada; falhas são tratadas por conexão sem expor tokens.

Em C02 v2, `political.strategies` abre `/estrategias` somente com `politica.estrategias.read`, destino publicado e política pronta. `bootstrap`, leituras de mensagens e posts, e `instagram.status/metrics` exigem leitura. Salvar perfil/estratégia e limpar conversas exigem leitura e `politica.estrategias.write`. Conversas e pesquisa por IA exigem também `politica.estrategias.analyze`; `instagram.analyze` exige leitura e análise. O perfil de sistema `assessor_legislativo` inclui as três ações, e o teto efetivo C10 as inclui mesmo em planos existentes, conforme [ADR 059](../adr/ADR-059-estrategias-assessoria-legislativa.md). Outros perfis precisam recebê-las explicitamente. A tela oculta as ações sem grant, e o backend revalida no uso e após revogação.

O OAuth (`beginOauth`, `completeOauth`, `disconnect`) permanece restrito ao fluxo legado. Para política v2, mesmo os grants de integrações não liberam essas ações: retornam `failed-precondition` antes de criar estado ou alterar conexão. O callback e os snapshots agendados ainda dependem do gate legado; o agendamento ignora conexões de gabinetes migrados. A migração dessa parte exige contrato e implantação próprios. A prévia Stitch TEST usa fixture local, sem Firebase ou Meta.

## 7. Regras de Negócio / Guardrails

- tenant vem do perfil autenticado, não do prompt;
- métricas informam janela e limitações da API;
- saída estruturada de IA passa por validação;
- prompts não recebem segredos nem base inteira quando agregados bastam;
- ação com efeito externo exige comando humano separado.

## 8. Fora de alçance / Riscos conhecidos

- Os nomes públicos das Callables multiplexadas (`bootstrapAdmin` e `reviewFinanceDuplicate`) não representam os namespaces estratégia e Instagram.
- Falta contrato tipado compartilhado entre tela e backend.
- Dependência da retenção e permissões da API Meta pode criar lacunas históricas.
