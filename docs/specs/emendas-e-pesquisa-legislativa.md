# Spec: Emendas e Pesquisa Legislativa

**Status:** Aceita
**Versão:** 1.0
**Relacionado a:** ADR 006 — Evidência de fontes oficiais; Spec Mandato e Fontes Públicas

## 1. Contexto

O módulo consolida execução e documentos de emendas, autoria, beneficiários, remanejamentos, impedimentos, votação e referências legislativas a partir de fontes oficiais.

## 2. Objetivo

Permitir consulta, monitoramento e pesquisa com escopo limitado ao parlamentar do tenant e sem fabricar conclusões jurídicas ou financeiras.

## 3. Escopo

**Incluso:**
- configuração cifrada de credenciais por tenant;
- busca unificada e coletiva, detalhes e documentos;
- catálogo de programas e chamamentos do Transferegov, com prazos, instrumentos, elegibilidade, ação e RP;
- votação e evidência legislativa;
- monitor horário, baseline, alertas e deduplicação;
- pesquisa por tema e análise limitada aos documentos encontrados.

**Fora de escopo:**
- parecer de constitucionalidade ou viabilidade jurídica;
- comprovação de crédito em conta;
- soma de valores semanticamente incompatíveis;
- pesquisa exaustiva de normas estaduais e municipais.

## 4. Requisitos Funcionais

| ID | Requisito |
|----|-----------|
| RF01 | Autor e código orçamentário devem ser resolvidos pelo tenant e ano. |
| RF02 | Falhas por fonte devem manter resultados parciais e status explícito. |
| RF03 | Primeira sincronização deve formar baseline sem alertas históricos. |
| RF04 | Notificação deve ser deduplicada por escopo, fonte e evento. |
| RF05 | Remanejamento só pode ser rotulado quando todas as condições verificáveis forem satisfeitas. |
| RF06 | IA só pode citar IDs presentes na pesquisa validada. |
| RF07 | Credenciais e respostas de login não podem aparecer em logs ou respostas. |
| RF08 | Programas devem ser limitados à UF do tenant e preservar separadamente as janelas voluntária, de emenda e de beneficiário específico. |
| RF09 | RP inferido deve ser identificado como inferência; emenda sem distinção oficial não pode ser reduzida silenciosamente a RP6 ou RP8. |
| RF10 | A primeira coleta de programas forma baseline; alertas posteriores devem ser deduplicados por programa, instrumento, janela, situação e prazo. |
| RF11 | O cruzamento com emendas indicadas exige ação orçamentária compatível e evidência SIOP do próprio tenant. |

## 5. Critérios de Aceite (Gherkin)

```gherkin
Cenário: Uma fonte de emendas está indisponível
  Dado que outra fonte retorna registros válidos
  Quando a consulta unificada é executada
  Então os registros válidos são preservados
  E a fonte indisponível recebe status de erro

Cenário: IA cita documento fora da pesquisa
  Dado que a pesquisa validada contém apenas o documento A
  Quando a análise retorna evidência B
  Então a análise é rejeitada

Cenário: Programa de emenda sem RP explícito
  Dado que o Transferegov identifica apenas uma proposta de emenda parlamentar
  Quando o programa é normalizado
  Então o painel apresenta RP6 e RP8 como possibilidades
  E informa que a fonte não distinguiu a classificação

Cenário: Prazo entra na janela de alerta
  Dado que a coleta anterior estabeleceu a linha de base
  Quando um programa aberto passa a ter até 30 dias para encerrar
  Então um alerta deduplicado é criado no painel
```

## 6. Contrato de API

```yaml
callable manageAmendments
  body: { tenantId, action, filter?, amendment?, document?, values?, version?, id? }
  response: { rows?, state?, notifications?, sources?, details? }
  errors: [unauthenticated, permission-denied, invalid-argument, failed-precondition, unavailable, aborted]

callable createPerson
  body: { action: legislativeResearch, tenantId, researchAction, topic?, searchId? }
  response: { id?, rows?, sources?, limits?, history?, ideas? }
  errors: [unauthenticated, permission-denied, invalid-argument, resource-exhausted, not-found]
```

## 7. Regras de Negócio / Guardrails

- campo ausente não vira zero;
- classificação inferida deve informar sua evidência e limite;
- valor negativo de ajuste deve ser preservado;
- documentos paginados só são completos se todas as páginas forem validadas;
- credencial nova inválida não faz fallback silencioso para credencial antiga;
- análise jurídica final permanece humana.

## Monitor temático de fontes oficiais

Fluxo substituído pelo [ADR 012](../adr/ADR-012-consultas-tematicas-efemeras.md). Coleta horária, boletins, interesses persistidos e histórico não são mais funcionalidades ativas desta pesquisa. As limitações das fontes permanecem em [Integrações](../integrations.md).

## Consulta ativa na área do candidato e do mandato — decisão de 01/12/2026

O solicitante determinou que os temas sejam de livre escolha do político e que a ferramenta fique na área autenticada do candidato, preparada para integração à `main`, sem publicação nesta etapa. Em **Pesquisa legislativa**, a aba **Temas e fontes oficiais** aceita expressões informadas pelo usuário, fonte, filtro de opções por UF e período. Não impõe os termos dos ensaios como opções obrigatórias. Cada solicitação executa o coletor da fonte escolhida; paginação e continuação são operações distintas e cobertura parcial não vira ausência confirmada. A aba **Notícias por tema** consulta RSS jornalístico por expressão escolhida e mantém essa origem separada das publicações oficiais.

As novas consultas exigem administrador ativo do próprio cliente, de campanha ou mandato; líderes, escopo territorial e outro tenant não recebem acesso. São consultas de leitura, sem salvar histórico, configurar interesses ou disparar boletins. Sessões interativas são temporárias e vinculadas ao usuário/tenant; mantêm checkpoints somente em RAM, sem monitor horário. Contrato, limites, expiração e proveniência estão em [Integrações](../integrations.md#consulta-interativa-de-fontes-na-área-do-candidato). O fluxo anterior de pesquisa e ideias com histórico é recusado pelo backend.

O usuário autorizou testes locais e emuladores isolados, consultas públicas e correções locais. Não autorizou novo commit/push/PR, merge, deploy ou escrita remota. Preparar para `main` não significa alterar a branch `main` ou reconfigurar a aplicação para usar backend simulado.

## 8. Fora de alçance / Riscos conhecidos

Cobertura e impedimentos correntes devem ser consultados em [Integrações](../integrations.md), no [plano de ação](../plano-de-acao.md) e no [registro de validações](../validation-log.md). Uma prévia de leitura e testes isolados não comprovam a implantação ou o funcionamento integral em homologação/produção.

- O frontend ainda chama parte das emendas por `createPerson`, embora exista `manageAmendments` dedicado.
- `reviewedLinks` está vazio e precisa de validação sobre uso futuro ou remoção.
- Cobertura depende de disponibilidade, autenticação e estabilidade de APIs públicas.
