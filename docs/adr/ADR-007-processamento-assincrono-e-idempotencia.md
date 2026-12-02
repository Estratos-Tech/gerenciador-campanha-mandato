# ADR 007 — Processamento assíncrono com deduplicação e idempotência

**Status:** Aceito

Substituído parcialmente pelo [ADR 012](ADR-012-consultas-tematicas-efemeras.md) no monitor temático e seus boletins. As demais operações assíncronas conservam esta decisão.

## Contexto

O produto recebe webhooks do Banco do Brasil e WhatsApp, executa monitores agendados e processa auditorias em tarefas. Provedores podem repetir eventos, responder após timeout ou entregar resultados parciais. Em pagamentos, mensagens e alertas, repetição pode gerar efeitos externos indesejados.

**[INFERIDO]** A motivação não foi registrada em ADR anterior; ela é evidenciada pelos hashes, claims, locks, chaves de notificação e testes de redelivery existentes.

## Decisão

Tratar webhooks, filas, monitores e lotes como processamento repetível. Usar identificadores estáveis, hashes, claims, locks ou transações para deduplicar; preservar estados intermediários; e fazer a primeira coleta de monitores estabelecer uma linha de base sem alertas retroativos.

## Consequências

### Positivas

- redelivery e retry não devem duplicar pagamento, alerta ou mensagem;
- timeouts podem ser conciliados antes de novo envio;
- resultados parciais permanecem rastreáveis por item;
- tarefas longas podem ser desacopladas da interação do usuário.

### Negativas e dívidas

- locks e claims exigem expiração e recuperação explícitas;
- a estratégia varia por módulo e não há biblioteca comum de idempotência;
- `retryCount: 0` em alguns agendamentos transfere recuperação para a próxima execução;
- faltam métricas operacionais e política uniforme de dead-letter/reprocessamento.
