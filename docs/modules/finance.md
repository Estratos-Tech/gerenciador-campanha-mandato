# Módulo Financeiro

## Objetivo

Controlar despesas de campanha, combustível, veículos, prestadores, duplicidades, exportações, pagamentos Banco do Brasil e conferência, sem confundir processamento técnico com pagamento concluído.

## Acesso

Somente administrador de tenant ativo com escopo financeiro pode consultar ou alterar dados financeiros. Usuários com `accessScope=territory_agenda` não possuem acesso. Configurações, lotes e segredos bancários são operados pelo backend.

## Dados e componentes

A migração Stitch/C02 tem um [mapa de autorização proposto](../specs/stitch-financeiro-transicao-c02.md) e um [contrato local de API financeira v1](../specs/stitch-financeiro-api-v1.md). Existem tipos, parser, lista de despesas, leitura de parâmetros e comandos internos de despesas, abastecimentos, veículos, limites e categorias com recibo transacional. As ações read/write/settings.manage estão catalogadas e passaram testes positivos no emulador com perfis sintéticos, sem concessão em perfis/planos existentes, Callable ou transporte. O fluxo operacional abaixo permanece legado até a integração verificada.

O Next.js mostra em `/financeiro` uma prévia da composição legada, sem lançamentos, totais ou ações financeiras ativas. A [condição de frontend e os bloqueios C02](../specs/stitch-financeiro-transicao-c02.md#financeiro-direto--contrato-ainda-bloqueador) continuam sendo a referência para ativar dados reais.

- Despesas: `campaignExpenses`.
- Combustível e veículos: `fuelEntries`, `campaignVehicles`.
- Prestadores e parâmetros: `financeContractors`, `financeSettings`.
- Revisões: `financeDuplicateReviews`.
- Banco: `bbBankConfigurations`, lotes, claims, conferências e relatórios de resultado.
- Implementação: `app/finance-view.tsx`, `app/bb-pix-sandbox-view.tsx`, `app/bb-bank-settings.tsx`, `functions/src/bb-*.ts`.

Campos monetários do cadastro, simulação, limites, combustível, veículos e teste avulso mostram R$ e BRL como adornos visuais em ambos os modos. Quantidades, litros e percentuais permanecem numéricos sem indicação de moeda; valores enviados e validações existentes não são convertidos pelo componente visual.

No cadastro de veículo, início e fim do vínculo são datas opcionais escolhidas em campos de calendário. Quando ambas são informadas, o fim deve ser igual ou posterior ao início; o formulário mostra o erro e impede o salvamento de intervalo invertido. Abrir um novo cadastro limpa os valores anteriores.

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

Quando o BB disponibiliza as linhas de um comprovante, o arquivo TXT baixado identifica o ambiente: a simulação declara ausência de validade financeira; a produção identifica o conteúdo como retorno do Banco do Brasil. O download não muda o estado do pagamento.

## Previsões cadastradas

Na aba Previsão de custos, `Cadastrar previsão` abre o cadastro existente com estado `Previsto` e origem de recursos editável. O formulário inicial de uma previsão oculta campos de Pix, pagamento e comprovante; ao alterar o estado, esses campos aparecem. O formulário mostra a quantidade × valor unitário e a soma das fases antes de salvar, sinalizando divergência conforme a validação existente. Simulações continuam separadas dos lançamentos persistidos, e salvar uma previsão não registra pagamento nem envia remessa bancária.

## Regras de lote

- Não reenviar despesa paga ou vinculada a remessa ativa.
- Usar claims/idempotência para impedir concorrência e duplicidade.
- Preservar resultado por item em lote parcialmente aceito.
- Limite operacional atual da interface: 250 itens por lote.
- No sandbox, a seleção por quantidade inicia no limite de 7 testes; em produção, inicia em 250. Mudar de ambiente redefine esse valor inicial, e a validação continua impedindo quantidades fora do limite correspondente.
- Nome retornado em consulta Pix não é prova suficiente de titularidade.
- O sistema prepara e acompanha lotes; a liberação de produção permanece no fluxo autorizado do BB PJ.

## Configuração e segredos

Sandbox e produção possuem configurações independentes por tenant. Certificados, credenciais e chaves ficam cifrados ou no Secret Manager. `BB_BANK_CONFIG_KEY` não pode ser trocada sem migração das configurações já cifradas.

## Reembolsos

Notas e reembolsos possuem estados próprios de revisão, anexos e comprovação. Transições inválidas devem ser recusadas no backend. O módulo não deve inferir pagamento apenas pela existência de documento.

## Testes obrigatórios

Idempotência, autorização entre tenants, elegibilidade de despesa, lote parcial, webhook repetido, cancelamento, conferência, recuperação de configuração histórica e ausência de promoção indevida para pago. Os testes relacionados estão em `functions/test/bb-*.test.cjs`, `reimbursements.test.cjs` e arquivos de unidade da raiz.

A origem das credenciais de integração em HML segue o [contrato do Firestore remoto](../integrations.md#credenciais-no-firestore-remoto-de-homologação). Configurações por cliente mantêm criptografia e autorização existentes; valores não são devolvidos ao navegador.

O primeiro acesso às configurações bancárias mostra um estado explícito ainda não cadastrado e permite salvar com a revisão inicial nula. Teste/ativação ficam bloqueados até completar os requisitos; erros de acesso continuam sendo erros, sem cadastro vazio fabricado. Revisões de configurações existentes e de lotes históricos permanecem obrigatórias. Contrato: [Integrações](../integrations.md#cadastro-inicial-bancário-e-correções-da-revisão).
Falha na leitura inicial da configuração oferece nova tentativa na própria tela; carregamento, erros e confirmações são comunicados separadamente. Até a leitura confirmar o estado, campos e indicação de certificado permanecem ocultos para não sugerir ausência de configuração. A nova tentativa não salva, testa nem ativa o ambiente.
