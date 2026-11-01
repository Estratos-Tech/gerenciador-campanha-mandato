# Spec: Matriz de Conformidade por CNPJ

**Status:** Em revisão
**Versão:** 0.9
**Relacionado a:** ADR 006 — Evidência de fontes oficiais

## 1. Contexto

A funcionalidade consulta CNPJ, classifica o tipo da entidade e apresenta verificações independentes de Receita Federal, MDS/SUAS, CNES, CAUC, Transferegov e listas de transparência.

## 2. Objetivo

Apresentar uma matriz rastreável por área sem produzir uma conclusão universal de habilitação ou irregularidade.

## 3. Escopo

**Incluso:**
- validação de CNPJ;
- classificação de entidade, matriz/filial e aplicabilidade de saúde;
- status, fonte, data, pendência e observação por área;
- distinção entre não configurado, indisponível, não encontrado e irregular.

**Fora de escopo:**
- parecer jurídico ou certificação oficial;
- “habilitado geral”;
- tratar fundo municipal como prefeitura;
- inferir irregularidade por falha técnica.

## 4. Requisitos Funcionais

| ID | Requisito |
|----|-----------|
| RF01 | CNPJ deve passar pela validação de dígitos verificadores. |
| RF02 | Cada área deve retornar status independente e proveniência. |
| RF03 | `not_configured` e `unavailable` não devem significar irregularidade. |
| RF04 | CNES deve ser não aplicável quando a entidade não é estabelecimento de saúde. |
| RF05 | Fundo, conselho, plano, cadastro e repasse do SUAS devem permanecer conceitos distintos. |
| RF06 | Consulta deve ser restrita a administrador autenticado. |

## 5. Critérios de Aceite (Gherkin)

```gherkin
Cenário: Fonte CAUC não está configurada
  Dado que o CNPJ é válido
  Quando a matriz é calculada sem URL CAUC
  Então a área CAUC recebe status not_configured
  E o resultado não declara irregularidade

Cenário: Entidade não é estabelecimento de saúde
  Dado que a classificação não indica atividade de saúde
  Quando a matriz é calculada
  Então CNES recebe status not_applicable
```

## 6. Contrato de API

```yaml
callable createPerson
  body: { action: compliance, cnpj }
  response: { cnpj, entity, universalEligibility: false, checks[] }
  errors: [unauthenticated, permission-denied]
```

## 7. Regras de Negócio / Guardrails

- adaptadores usam fontes oficiais e timeout;
- resposta por fonte deve diferenciar 404, vazio, erro HTTP e timeout;
- credenciais e URLs privadas ficam no backend;
- observações não substituem consulta oficial no instante da decisão;
- classificadores precisam de testes com município, fundo, ONG, unidade executora e saúde.

## 8. Fora de alçance / Riscos conhecidos

- Apenas a Receita possui consulta implementada; as demais fontes hoje só informam configuração.
- O contrato não inclui ainda data de atualização por todas as fontes.
- Não há persistência/auditoria das consultas no código analisado; validar requisito de retenção e LGPD.
