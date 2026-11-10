# Spec: Estratégia, IA e Analytics do Instagram

**Status:** Aceita
**Versão:** 1.0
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

```yaml
callable reviewFinanceDuplicate
  body: { namespace: instagram|strategy, action, tenantId?, strategyId?, ...actionData }
  response: { connection?, metrics?, strategies?, messages?, analysis? }
  errors: [unauthenticated, permission-denied, invalid-argument, failed-precondition, unavailable]

scheduled snapshotInstagramAnalytics
  body: evento agendado
  response: snapshots por conexão elegível
  errors: falhas registradas por tenant/conexão sem expor tokens
```

## 7. Regras de Negócio / Guardrails

- tenant vem do perfil autenticado, não do prompt;
- métricas informam janela e limitações da API;
- saída estruturada de IA passa por validação;
- prompts não recebem segredos nem base inteira quando agregados bastam;
- ação com efeito externo exige comando humano separado.

## 8. Fora de alçance / Riscos conhecidos

- O nome público da callable (`reviewFinanceDuplicate`) não representa os namespaces estratégia e Instagram.
- Falta contrato tipado compartilhado entre tela e backend.
- Dependência da retenção e permissões da API Meta pode criar lacunas históricas.
