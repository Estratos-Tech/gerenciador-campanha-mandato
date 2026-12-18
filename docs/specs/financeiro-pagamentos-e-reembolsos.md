# Spec: Financeiro, Pagamentos e Reembolsos

**Status:** Aceita
**Versão:** 1.0
**Relacionado a:** ADR 0003 — Fronteira de confirmação financeira; ADR 007

## 1. Contexto

O módulo controla despesas, prestadores, combustível, veículos, duplicidades, remessas Pix do Banco do Brasil, conferência e notas de reembolso. Estados internos e bancários representam evidências diferentes.

## 2. Objetivo

Preparar, acompanhar e conciliar obrigações financeiras sem duplicar remessas nem afirmar pagamento sem evidência adequada.

## 3. Escopo

**Incluso:**
- cadastro e consulta de despesas e prestadores;
- configuração bancária cifrada por tenant e ambiente;
- preparação, envio autorizado, consulta, cancelamento, conferência e comprovante BB;
- fluxo de rascunho, revisão e arquivo de reembolsos;
- exportações para conferência contábil.

**Fora de escopo:**
- liberação automática de pagamento no canal bancário;
- comprovação de titularidade Pix apenas por nome retornado;
- envio ao Cotas Net, ainda não habilitado no código.

## 4. Requisitos Funcionais

| ID | Requisito |
|----|-----------|
| RF01 | Somente administrador financeiro de tenant ativo pode operar o módulo. |
| RF02 | Despesa paga ou vinculada a remessa ativa não pode ser reenviada. |
| RF03 | Preparação e envio concorrentes devem ser idempotentes. |
| RF04 | Lote deve preservar resultado e motivo por item. |
| RF05 | Estados `CONSISTENTE`, enviado ou provisionado não equivalem a pago. |
| RF06 | Configurações bancárias devem permanecer cifradas e nunca retornar segredos. |
| RF07 | Reembolso deve respeitar transições, versão otimista e integridade do anexo. |
| RF08 | A interface deve limitar lotes a 250 itens. |

## 5. Critérios de Aceite (Gherkin)

```gherkin
Cenário: Duas chamadas tentam enviar a mesma despesa
  Dado que a despesa está elegível
  Quando duas preparações concorrentes incluem a mesma despesa
  Então apenas uma remessa mantém o claim ativo
  E não ocorre segundo envio ao banco

Cenário: Banco retorna estado consistente
  Dado que o lote foi consultado
  Quando o banco retorna CONSISTENTE sem comprovante final
  Então o sistema mantém o item pendente
  E não marca a despesa como paga
```

## 6. Contrato de API

Este é o contrato operacional legado. A transição de autorização para gabinetes C02 está especificada no [mapa financeiro v1](stitch-financeiro-transicao-c02.md), ainda sem implementação/ativação. O mapa distingue consulta salva de atualização bancária, revisão de nota de download de anexo e configuração SIOP de configuração BB. Sua existência não libera acesso C02 às operações abaixo nem altera o fluxo de Campanha.

O núcleo que substitui acesso direto ao Firestore no C02 tem [contrato de API v1 e validação local](stitch-financeiro-api-v1.md). Ainda não possui transporte ou persistência de operações. Ele explicita duas diferenças de escopo do legado: resumo global versus lista filtrada e exportação contábil global. A base fixa de conciliação de Campanha não deve ser aplicada a um gabinete Mandato como fallback.

```yaml
callable manageBbPixSandbox
  body: { tenantId, environment, action, batchId?, expenses?, confirmation? }
  response: { batch?, rows?, summary?, receipt?, status? }
  errors: [unauthenticated, permission-denied, invalid-argument, failed-precondition, unavailable, aborted]

callable manageBbBankSettings
  body: { tenantId, environment, action: settingsGet|settingsSave, values? }
  response: { environment, version, stored, certificateFileName? }
  errors: [unauthenticated, permission-denied, invalid-argument, aborted]

callable createPerson
  body: { action: reimbursements, tenantId, reimbursementAction, id?, version?, values?, attachment? }
  response: { id?, version?, rows?, ok?, limited? }
  errors: [unauthenticated, permission-denied, invalid-argument, failed-precondition]

POST /receiveBbPaymentsWebhook
  body: evento bancário autenticado
  response: confirmação sem segredos
  errors: [401, 400, 413]
```

## 7. Regras de Negócio / Guardrails

- IDs bancários de 17 dígitos permanecem strings;
- retry de operação com efeito financeiro exige chave idempotente e conciliação prévia;
- sandbox e produção não compartilham configuração implícita;
- troca de `BB_BANK_CONFIG_KEY` requer migração explícita;
- anexos devem ser verificados por tamanho, tipo, chunks e SHA-256;
- logs e respostas nunca contêm certificado, senha ou token.

## 8. Fora de alçance / Riscos conhecidos

- A sincronização com a plataforma de contratos usa URL e digest acoplados ao cliente histórico.
- Não há deploy transacional entre Functions, regras e índices.
- O roteamento de estratégia/Instagram e revisão de duplicidade compartilha `reviewFinanceDuplicate`, contrato pouco coeso.
