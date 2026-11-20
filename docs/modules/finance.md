# Módulo Financeiro

## Objetivo

Controlar despesas de campanha, combustível, veículos, prestadores, duplicidades, exportações, pagamentos Banco do Brasil e conferência, sem confundir processamento técnico com pagamento concluído.

## Acesso

Somente administrador de tenant ativo com escopo financeiro pode consultar ou alterar dados financeiros. Usuários com `accessScope=territory_agenda` não possuem acesso. Configurações, lotes e segredos bancários são operados pelo backend.

## Dados e componentes

- Despesas: `campaignExpenses`.
- Combustível e veículos: `fuelEntries`, `campaignVehicles`.
- Prestadores e parâmetros: `financeContractors`, `financeSettings`.
- Revisões: `financeDuplicateReviews`.
- Banco: `bbBankConfigurations`, lotes, claims, conferências e relatórios de resultado.
- Implementação: `app/finance-view.tsx`, `app/bb-pix-sandbox-view.tsx`, `app/bb-bank-settings.tsx`, `functions/src/bb-*.ts`.

## Fronteira de confirmação

Os seguintes estados não são equivalentes:

1. despesa cadastrada ou marcada como paga internamente;
2. despesa incluída em lote;
3. lote enviado;
4. requisição aceita ou considerada consistente pelo banco;
5. item processado sem rejeição imediata;
6. débito/provisão observado;
7. pagamento concluído com evidência adequada.

A interface e os relatórios devem preservar estados individuais, rejeições, cancelamentos e comprovantes. Nunca promover automaticamente um estado intermediário para “pago”.

## Regras de lote

- Não reenviar despesa paga ou vinculada a remessa ativa.
- Usar claims/idempotência para impedir concorrência e duplicidade.
- Preservar resultado por item em lote parcialmente aceito.
- Limite operacional atual da interface: 250 itens por lote.
- Nome retornado em consulta Pix não é prova suficiente de titularidade.
- O sistema prepara e acompanha lotes; a liberação de produção permanece no fluxo autorizado do BB PJ.

## Configuração e segredos

Sandbox e produção possuem configurações independentes por tenant. Certificados, credenciais e chaves ficam cifrados ou no Secret Manager. `BB_BANK_CONFIG_KEY` não pode ser trocada sem migração das configurações já cifradas.

## Reembolsos

Notas e reembolsos possuem estados próprios de revisão, anexos e comprovação. Transições inválidas devem ser recusadas no backend. O módulo não deve inferir pagamento apenas pela existência de documento.

## Testes obrigatórios

Idempotência, autorização entre tenants, elegibilidade de despesa, lote parcial, webhook repetido, cancelamento, conferência, recuperação de configuração histórica e ausência de promoção indevida para pago. Os testes relacionados estão em `functions/test/bb-*.test.cjs`, `reimbursements.test.cjs` e arquivos de unidade da raiz.

## Sincronização com contratos

A sincronização da equipe com a plataforma de contratos usa endpoint explícito e origem autorizada por ambiente, conforme [Integrações](../integrations.md#plataforma-de-contratos-por-ambiente). Homologação sem endpoint permanece bloqueada, sem acessar a plataforma de produção. O controle administrativo e a semântica financeira permanecem vigentes.
