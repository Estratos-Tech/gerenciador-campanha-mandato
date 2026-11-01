# ADR 0003 — Fronteira de confirmação financeira

- Estado: aceito
- Data: 2026-10-31

## Contexto

APIs bancárias, lotes e fontes públicas expõem estados intermediários como aceito, consistente, enviado, provisionado ou documento emitido. Tratar qualquer um deles como pagamento concluído pode causar reenvio, conciliação incorreta ou comunicação enganosa.

## Decisão

O sistema preserva estados separados de despesa, lote, item, webhook, conferência e comprovante. Nenhum estado intermediário é promovido automaticamente para pagamento concluído sem a evidência definida pelo fluxo financeiro.

Claims e identificadores idempotentes impedem que despesas pagas ou vinculadas a remessa ativa sejam reenviadas. Produção prepara e acompanha lotes, mas não substitui a aprovação/liberação no canal bancário autorizado.

## Consequências

- Interface e exportações precisam mostrar estado e fonte da evidência.
- Lotes parcialmente rejeitados mantêm resultado por item.
- Webhooks repetidos não podem duplicar transição.
- Consultas de nome Pix não comprovam titularidade.
- Mudanças de transição exigem testes de idempotência e regressão.
