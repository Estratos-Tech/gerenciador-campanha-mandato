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

O monitor do gabinete consulta fontes oficiais de hora em hora para identificar novas proposições, movimentações e atos. A v1 compara literalmente qualquer uma das expressões cadastradas, sem distinção entre maiúsculas, minúsculas ou acentos, na ementa, no inteiro teor disponível e no corpo dos atos. A grafia original permanece na evidência. Uma ocorrência que corresponde a várias expressões aparece uma vez. Movimentos distintos da mesma proposição preservam suas identidades. Busca semântica pertence à v2.

Por decisão do solicitante em 26/11/2026, o termo `SUS` exige palavra inteira: não corresponde a “suscitado”, “sustentar” ou a uma sequência alfanumérica maior. Caixa e acentos continuam normalizados. Os demais termos preservam a correspondência literal existente.

O escopo de aceite inclui Câmara, Senado, comissões, as assembleias das 26 unidades estaduais e a Câmara Legislativa do Distrito Federal. O gabinete seleciona uma, algumas ou todas as UFs. O DOU regular e extra é obrigatório desde a v1. O recorte federal inclui decretos regulamentares e medidas provisórias da Presidência, portarias normativas do SUS do Ministério da Saúde e portarias de programação ou alteração orçamentária do MPO/SOF. DF e São Paulo são o próximo piloto do Executivo. A expansão às quatro esferas, por prioridade, depende da aprovação do piloto.

O solicitante aprovou em 26/11/2026 o piloto com **todos os órgãos e atos do Governo do Distrito Federal e do governo estadual de São Paulo**, priorizando Saúde, Orçamento e decretos sem excluir os demais. As fontes devem distinguir atos do Executivo de outros Poderes e esferas; não basta atribuir todo o conteúdo de um diário ao Executivo. A expansão para outros estados e municípios depende do aceite humano do piloto. A coleta experimental não equivale a esse aceite nem autoriza publicação remota.

A configuração pertence ao gabinete ativo e só pode ser consultada ou alterada pelo parlamentar e pelos assessores com permissão administrativa plena no próprio gabinete. A primeira coleta estabelece a linha de base sem gerar alertas históricos. As ocorrências preservam identidade oficial, proposição ou ato, URL, data de publicação ou movimento e de observação, além da proveniência e da evidência bruta quando disponíveis. Cada coleta informa cobertura parcial ou indisponível quando faltam fontes, páginas ou texto necessário. Quando uma edição extra posterior do mesmo dia aparece no índice sem que sua novidade possa ser comprovada, o ato é preservado e aguarda confirmação oficial do horário para entrar no boletim. A entrega segue o [contrato dos boletins](../modules/communications.md#boletim-de-fontes-oficiais).

Em 26/11/2026, o solicitante aprovou identidade composta **derivada** para atos do PDF certificado do DOU, com validação e deduplicação entre HTML e PDF. O contrato dos campos e da evidência está em [Integrações](../integrations.md#fontes-federais-e-demais-casas-legislativas). Isso permite aproveitar segmentos individuais confirmados com aviso de cobertura parcial; não transforma uma página em ato, não certifica continuações não lidas e não dispensa a confirmação oficial de hora para a extra posterior do dia da linha de base. Ausência observada anteriormente, hora de coleta e assinatura do arquivo não substituem essa confirmação.

## 8. Fora de alçance / Riscos conhecidos

- O frontend ainda chama parte das emendas por `createPerson`, embora exista `manageAmendments` dedicado.
- `reviewedLinks` está vazio e precisa de validação sobre uso futuro ou remoção.
- Cobertura depende de disponibilidade, autenticação e estabilidade de APIs públicas.
