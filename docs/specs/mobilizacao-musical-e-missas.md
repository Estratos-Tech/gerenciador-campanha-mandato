# Spec: Mobilização Musical e Agendas de Missas

**Status:** Em revisão
**Versão:** 0.9
**Relacionado a:** ADR 007 — Processamento assíncrono; Spec Comunicação e Assistente WhatsApp

## 1. Contexto

O sistema monitora fontes de eventos católicos, mantém locais, candidatos a evento, agendas dominicais e de dias úteis, mobilizações e comunicações de confirmação cadastral.

## 2. Objetivo

Apoiar a identificação e organização de eventos e equipes, mantendo revisão humana para geocodificação/classificação ambígua e isolamento por tenant.

## 3. Escopo

**Incluso:**
- coleta/auditoria de publicações e diretórios;
- classificação de candidatos a evento;
- agendas de missas e mobilizações;
- processamento em tarefas e execução agendada;
- comunicação com integrantes selecionados.

**Fora de escopo:**
- considerar classificação de IA como confirmação factual;
- envio para pessoa fora do tenant;
- generalizar acesso por nome de usuário;
- garantia de completude das fontes sociais.

## 4. Requisitos Funcionais

| ID | Requisito |
|----|-----------|
| RF01 | Execução deve registrar fonte, estado, instante e erros. |
| RF02 | Eventos repetidos devem ser deduplicados antes de criar mobilização. |
| RF03 | Tarefa/agendamento deve processar somente registros do tenant correspondente. |
| RF04 | Ambiguidade de local, data ou classificação deve permanecer revisável. |
| RF05 | Acesso deve usar permissão explícita, não nome pessoal. |
| RF06 | Comunicação deve obedecer à spec de WhatsApp e ao vínculo do destinatário. |

## 5. Critérios de Aceite (Gherkin)

```gherkin
Cenário: Publicação não contém data inequívoca
  Dado que o monitor coletou uma publicação de evento
  Quando data ou horário não podem ser determinados com segurança
  Então nenhum evento confirmado é criado
  E o item pode permanecer para revisão

Cenário: Tarefa recebe referência de outro tenant
  Dado que a tarefa foi criada para o tenant A
  Quando tenta processar local do tenant B
  Então o processamento é recusado e registrado sem alteração no tenant B
```

## 6. Contrato de API

```yaml
callable manageMusicEvents
  body: { action, tenantId?, candidateId?, venueId?, scheduleId?, values? }
  response: { rows?, run?, candidate?, venue?, ok? }
  errors: [unauthenticated, permission-denied, invalid-argument, failed-precondition]

task processMusicAuditBatch|processMusicAuditBatchV2|processSundayMassAuditBatch|processWeekdayMassAuditBatch
  body: { tenantId, batchId, cursor?, scope? }
  response: { processed, errors?, next? }
  errors: tarefa inválida ou estado incompatível registrado para reprocessamento
```

## 7. Regras de Negócio / Guardrails

- geocodificação é cacheada, mas qualidade/ambiguidade permanece explícita;
- prompts de extração não autorizam criar fatos sem data/local suficientes;
- operações em lote possuem limites e checkpoints;
- contato de comunidade e integrante é dado pessoal;
- acesso musical deve migrar para claim/permissão estável.

## 8. Fora de alçance / Riscos conhecidos

- Regras atuais concedem acesso especial pelo nome `Leandro de Oliveira Araújo`.
- Existem caminhos legados de importação e duas versões da tarefa de auditoria; validar qual pode ser descontinuada.
- Disparos compartilhados com campanha têm lacunas P0 de tenant descritas no plano de ação.
