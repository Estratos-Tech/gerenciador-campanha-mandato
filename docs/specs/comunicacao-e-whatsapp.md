# Spec: Comunicação e Assistente WhatsApp

**Status:** Em revisão
**Versão:** 0.9
**Relacionado a:** ADR 0002 — Isolamento multi-tenant; ADR 007

## 1. Contexto

O sistema envia templates e mensagens, recebe webhooks, processa texto/áudio, consulta módulos autorizados e cria alertas de pagamento/emendas. Há também campanhas de complementação cadastral e comunicação musical.

## 2. Objetivo

Comunicar com contatos autorizados e responder consultas sem permitir que texto livre, IA ou IDs de payload mudem o tenant ou o escopo de dados.

## 3. Escopo

**Incluso:**
- webhook e status do WhatsApp;
- assistente textual e transcrição de áudio;
- consultas controladas a módulos permitidos;
- templates, alertas e campanhas administrativas;
- rastreamento de aceito, entregue, lido e falha quando disponível.

**Fora de escopo:**
- consentimento presumido;
- consulta arbitrária, SQL ou URL escolhida pela IA;
- garantia de entrega após aceite da Meta;
- retenção ilimitada de mensagens e áudios.

## 4. Requisitos Funcionais

| ID | Requisito |
|----|-----------|
| RF01 | Webhook deve validar assinatura antes de persistir ou responder. |
| RF02 | Telefone/contato deve estar ativo, consentido e vinculado ao tenant. |
| RF03 | IA deve selecionar apenas módulos e filtros permitidos pelo backend. |
| RF04 | Reprocessamento não pode duplicar mensagem ou alerta. |
| RF05 | Disparo administrativo deve selecionar somente destinatários do tenant do ator. |
| RF06 | Campanhas e notificações devem persistir `tenantId`. |
| RF07 | Logs e respostas não devem conter tokens, CPF, áudio integral ou payload pessoal completo. |

## 5. Critérios de Aceite (Gherkin)

```gherkin
Cenário: IA tenta escolher outro tenant
  Dado que o contato está autorizado apenas no tenant A
  Quando a saída da IA inclui tenant B
  Então a saída é rejeitada
  E nenhuma consulta ao tenant B é executada

Cenário: Administrador seleciona pessoa de outro tenant para disparo
  Dado que o administrador pertence ao tenant A
  E o ID selecionado pertence ao tenant B
  Quando solicita a campanha
  Então o destinatário é recusado e nenhuma mensagem é enviada
```

## 6. Contrato de API

```yaml
GET|POST /assistantWhatsAppWebhook
  body: desafio de verificação ou webhook Meta assinado
  response: desafio ou confirmação de recebimento
  errors: [400, 401, 413]

callable createPerson
  body: { action: whatsappAssistant, tenantId, assistantAction, ...queryData }
  response: { contact?, result?, notifications?, settings? }
  errors: [unauthenticated, permission-denied, invalid-argument, failed-precondition]

callable createPerson
  body: { action: sendMissingChurchCompletionCampaign|sendManualMusicCommunication, recipientIds?, message?, link? }
  response: { campaignId, total?, recipients?, accepted, failed }
  errors: [unauthenticated, permission-denied, invalid-argument, failed-precondition]
```

## 7. Regras de Negócio / Guardrails

- `accepted` pela Meta não equivale a entregue ou lido;
- toda projeção de dados usa allowlist de campos;
- falhas parciais permanecem por destinatário;
- template, idioma e número remetente são configuração protegida;
- consulta parcial deve declarar seu limite.

## 8. Fora de alçance / Riscos conhecidos

- O código atual consulta destinatários sem filtro de tenant em dois disparos e grava campanhas/notificações sem `tenantId`; esta spec fica em revisão até correção e teste.
- A política de retenção de áudio/mensagem não está documentada nem implementada de forma verificável.
- Configuração de comunicação está espalhada entre handlers e segredos globais.
