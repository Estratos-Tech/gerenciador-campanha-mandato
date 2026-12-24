# API financeira Mandato — contrato local v1

**Versão:** 1.0 · **Estado:** tipos, validação, listas de despesas, leitura de parâmetros e comandos internos transacionais de despesas, abastecimentos, veículos, limites e categorias implementados localmente; ações read/write/settings.manage catalogadas sem concessão a perfis/planos existentes; transporte e integração ainda não implementados.

Este contrato cobre o núcleo de FI01–FI07 e os dados de FI09 segundo o [mapa de autorização](stitch-financeiro-transicao-c02.md#2-destinos-e-ações-propostas). O estado das ações catalogadas está na seção de autorização abaixo. FI08 tem dependências próprias descritas ao final.

Os tipos de requisição/resposta e o parser são canônicos em [mandato-finance-contract.ts](../../functions/src/mandato-finance-contract.ts). Os [testes locais](../../functions/test/mandato-finance-contract.test.cjs) verificam validação, não autorização real ou persistência. Não há Callable exportada para esta API.

A [projeção local de despesas](../../functions/src/mandato-finance-read.ts) separa os campos permitidos do documento legado, recusa total incompatível e calcula revisão vinculada ao instante de atualização real do Firestore. Seu filtro conserva a definição legada de previsão por fases ainda não quitadas, inclusive quando o estado persistido não é `planned`. Os [testes de projeção](../../functions/test/mandato-finance-read.test.cjs) não verificam consulta, autorização ou paginação real.

O [handler interno de lista](../../functions/src/mandato-finance-list.ts) liga a projeção à consulta `campaignExpenses` restrita ao tenant, ordenada por ID e limitada a 1.000 registros examinados por chamada. O cursor HMAC vincula UID, tenant, revisões de membro/política e do acordo de plano, permissões efetivas, recurso, propósito e filtro. A autoridade C02 é relida antes e depois da consulta. O gate é fechado por padrão; `orcamento.financeiro.read` consta do catálogo somente para testar o adapter interno, sem destino ou Callable disponível ao navegador. Os [testes locais de lista](../../functions/test/mandato-finance-list.test.cjs) verificam paginação/cursor com Firestore simulado; o [teste emulado](../../functions/test/mandato-finance-list.integration.cjs) verifica a query e o isolamento por tenant com Admin SDK. Nenhum deles comprova operação remota.

A [leitura interna de parâmetros](../../functions/src/mandato-finance-settings.ts) exige `orcamento.financeiro.read`, projeta documento ausente com limites zero e categorias padrão, aceita o documento legado contendo apenas categorias e deriva a revisão do `updateTime` real. Número inválido ou tenant divergente falha como dado incompatível. A autorização C02 é revalidada após ler o documento. O gate permanece fechado e não há Callable.

O [comando interno financeiro](../../functions/src/mandato-finance-write.ts) já valida a requisição e relê a autoridade C02 dentro da transação que cria/atualiza despesa ou cria abastecimento/veículo, com recibo privado e auditoria atômicos. Em criação, o ID deriva de tenant, UID e UUID; na edição de despesa, compara a revisão baseada no `updateTime` real e preserva campos de proveniência/evidência fora do payload editável. Veículo nasce ativo por decisão do servidor. `inspectOperation` só devolve recibo próprio com os grants atuais. O gate fica fechado por padrão. Com perfil sintético autorizado no emulador, os testes cobrem repetição, conteúdo conflitante no mesmo UUID, edição concorrente e revogação por perfil e plano antes de nova operação. A disputa testada de FI02 confirmou o commit antes da revogação serializada; a ordem inversa na janela de commit ainda não foi simulada.

## 1. Entrada e autorização

Nome de transporte reservado: `mandatoFinance`. Todas as requisições exigem `version:1`, `tenantId` e `action`; não há action padrão. O tenant é conferido contra membership, guard e plano C02 persistidos, não escolhido livremente pelo navegador. O futuro adapter exigirá Auth e gate de servidor `MANDATO_FINANCE_ENABLED`, desligado por padrão; a existência deste nome no documento não representa configuração implantada.

Campos desconhecidos são recusados em todos os níveis validados. O parser é puro e **não autoriza**: não resolve usuário, grant, existência de registro ou autenticidade de cursor/revisão. O adapter deve executá-lo e resolver a autoridade antes de qualquer consulta privada ou gravação. Não aceitar ator, `createdBy`, `createdByName`, timestamps ou tenant interno no payload.

| Action | Entrada adicional | Resposta tipada | Ações propostas exigidas no servidor |
| --- | --- | --- | --- |
| `list` | `resource`, `purpose?`, `pageSize?`, `cursor?`, `filter?` | `FinancePage<resource>` | financeiro.read; acrescentar financeiro.import para duplicates, financeiro.export para accountantExport. |
| `summary` | Nenhuma | `FinanceSummaryDTO` | financeiro.read |
| `getSettings` | Nenhuma | `FinanceSettingsDTO` | financeiro.read |
| `saveExpense` | `id`, `operationId`, `expectedRevision`, `values` | `FinanceReceipt` | financeiro.read + financeiro.write |
| `createFuel`, `createVehicle` | `operationId`, `expectedRevision:null`, `values` | `FinanceReceipt` | financeiro.read + financeiro.write |
| `saveSettings` | `operationId`, `expectedRevision`, `values` | `FinanceReceipt` | financeiro.read + financeiro.settings.manage |
| `addCategory` | `operationId`, `expectedRevision`, `name` | `FinanceReceipt` | financeiro.read + financeiro.settings.manage |
| `inspectOperation` | `operationId` | `FinanceOperationResult` | Mesmo conjunto atual exigido pela action do recibo, além de autoria/tenant próprios. |

Os nomes abreviados acima correspondem a `orcamento.financeiro.*`. Read/write/settings.manage estão catalogados, sem concessão a perfis/planos existentes. O adapter só deve anunciar o destino quando todas as ações necessárias àquela superfície estiverem implementadas e verificadas.

Contratados são leitura nesta versão: a tela antiga não apresenta um CRUD genérico de prestador. Registros chegam pelos importadores/contratos históricos. Não inventar um `saveContractor` como tradução de um formulário inexistente. Combustível/veículos têm criação, conforme a interface legada inspecionada; edição/exclusão genérica não é incluída por conveniência.

## 2. Consultas, paginação e cobertura

### Listas

`resource` é `expenses`, `fuel`, `vehicles`, `contractors` ou `duplicates`. `purpose` é `display` por padrão ou `accountantExport`, permitido somente em despesas/combustível. `pageSize` é inteiro de 1 a 100, padrão 50. `cursor` é opaco, com formato do [cursor canônico](../../functions/src/mandato-page-cursor.ts).

`filter` contém `search` (até 200 caracteres, padrão vazio), `status` e `period`; o parser materializa os padrões. `status` é `all`, `planned`, `outside_campaign`, `committed`, `paid` ou `canceled`. `period` é `null` ou `{dateBasis:'dueDate'|'paymentDate',start:'YYYY-MM-DD',end:'YYYY-MM-DD'}`, inclusivo e ordenado. Apenas despesas aceitam status/período; listas das demais famílias rejeitam esses filtros em vez de ignorá-los.

O futuro serviço aplica:

- Despesas: busca sem distinção de maiúsculas sobre descrição/fornecedor/categoria; `planned` preserva fases pendentes dentro da campanha, `outside_campaign` preserva fases pendentes fora dela, mesmo em despesa `committed` ou `paid`, conforme as funções atuais de FinanceView. Demais estados comparam o estado persistido.
- Contratados: busca por nome/documento/função; a lista devolve registros também inativos para manter o acervo, e a apresentação padrão oculta inativos/cancelados como no legado. Não eliminar esses registros do domínio.
- Combustível/veículos: busca nos campos textuais apresentados na tela. Duplicidades: busca nos nomes de entrada/possível correspondência, sem devolver o objeto bruto `incomingContract`.
- Ordenação de transporte por ID de documento ascendente e desempate desnecessário porque ID é único. A apresentação aplica a ordenação legada aos registros carregados, identificando quando ainda há páginas; não apresenta a ordenação parcial como ranking global.
- Cursor autenticado vinculado a UID, tenant, revisões de membro/política/plano, recurso, propósito e filtro normalizado. Revalidar autorização em cada página. A verificação de formato do parser não substitui assinatura/contexto do cursor.
- Escaneamento máximo de 1.000 registros de origem por chamada de lista; filtro local ao servidor pode retornar menos itens que pageSize, inclusive zero com nextCursor. O cursor avança pelo último ID escaneado, não só pelos correspondentes. Não retornar fim quando ainda houver registros a examinar.

Resposta: `{version,tenantId,observedAt,consistency:'live',warnings,resource,purpose,filter,items,nextCursor}`. `nextCursor:null` representa fim daquela consulta. Não há total global inferido de `items.length`. Chamadas são leituras atuais; não prometem snapshot imutável entre páginas. Inserções anteriores ao cursor e alterações concorrentes exigem recarregar desde a primeira página; a UI deduplica por ID/revisão e informa esse limite. Links, recorte e contagem de carregados devem refletir o mesmo propósito.

DTOs serializam timestamps como ISO UTC ou `null`, nunca objetos Firebase. Projeções só incluem campos explicitamente tipados. Campos opcionais legados ausentes continuam ausentes em `values`; não converter ausência em zero ou dado oficial. Número inválido obrigatório ao cálculo produz erro de dados incompatíveis; não produzir resumo certificado com totais silenciosamente incompletos. Campos pessoais permanecem no recurso autorizado e não entram em logs.

### Resumo e configuração

O legado calcula o resumo sobre os dados globais do tenant, não sobre o período da lista de despesas. `summary` não aceita filtro e responde `scope:'tenant-global'`. Esse rótulo deve ficar visível na futura tela. A mudança visual não deve fingir que o filtro altera os totais.

`FinanceSummaryDTO` retorna contagens escaneadas, `totals` (`total`, `phase1`, `phase2`, `paid`, `people`, `vehicleRental`, `fuel`), `forecasts` (`total`, `campaign`, `outsideCampaign`), valores por categoria, próximos seis compromissos e parâmetros. Preservar as fórmulas atuais de FinanceView: excluir canceladas; incluir combustível nas fases e no total quitado interno; `paid` não inclui fase de previsão; contar prestadores ativos nas funções existentes, com fallback da contagem cadastrada na despesa; manter previsão por fase não quitada. Nenhum desses cálculos certifica liquidação bancária.

Ler despesas/combustível/veículos/contratados/parâmetros no mesmo snapshot transacional para cada resumo. Não é o mesmo snapshot das listas paginadas; `observedAt` registra a leitura. Limite inicial: 5.000 registros por coleção consultada; ultrapassar o limite retorna `resource-exhausted`/`SCAN_LIMIT`, sem resumo parcial apresentado como completo. `scannedCounts.duplicates` é zero no resumo: ele não lê nem conta revisões privadas de importação sem essa finalidade.

`getSettings` responde `{version,tenantId,observedAt,consistency,warnings,stored,revision,values,categories}`. Ausência confirmada usa `stored:false`, `revision:null`, valores zero e categorias padrão existentes, com aviso de configuração ainda não cadastrada. Falha de leitura é erro. Não usar os budgets fixos de Campanha como padrão do Mandato. Configuração existente preserva campos, revisão e categorias não alteradas pelo comando.

### Exportação contábil

O exportador atual recebe todas as despesas e combustível, independentemente dos filtros da lista. Nesta versão a exportação mantém o escopo **global explicitamente identificado**, com `purpose:'accountantExport'`, sem search/status/período. Essa distinção deve constar no botão/prévia; não alegar exportação do recorte visível. Uma futura exportação filtrada exige ampliação versionada.

O consumidor autorizado carrega as páginas de despesas e combustível para a exportação, conserva o intervalo dos `observedAt` e usa accountant-workbook.ts sem criar uma segunda fórmula contábil. O ano do workbook continua sendo o exercício corrente usado pelo consumidor. O conjunto carregado fica imutável durante a geração local; se a leitura de alguma página falhar, não baixar workbook parcial como completo. A leitura paginada é live e o relatório não deve alegar posição histórica atômica. Previsões, envelopes e canceladas continuam excluídos pelo exportador existente; linhas de pagamento não duplicam gasto.

## 3. Gravações, valores e revisão

O schema executável define todos os campos aceitos. `FinanceExpenseValues`, `FinanceFuelValues`, `FinanceVehicleValues` e `FinanceSettingsValues` são objetos completos de comando: campos textuais opcionais usam `''`, números não informados aceitos usam zero; não enviar undefined/null para campos que o tipo não permite.

| Comando | Preservação e validação no servidor |
| --- | --- |
| `saveExpense` | `id:null` e revisão nula criam; ID existente exige revisão opaca não nula. Campos editáveis correspondem ao formulário legado; total é calculado como soma das fases e unitValue zero é derivado de total/quantidade, como no legado. `source`, referências de contrato/contador, total recebido e evidências bancárias não são campos editáveis. Criar usa origem manual; editar preserva proveniência e campos não editáveis. |
| `createFuel` | Data/veículo/nota e total positivo; valor declarado prevalece, sem inventar litros quando não informados. Aceita os campos atuais do formulário; tenant/autoria/instante são do servidor. |
| `createVehicle` | Placa/modelo/proprietário e vínculo; datas opcionais válidas e ordenadas quando ambas existem. Servidor define ativo e autoria/instante; cliente não injeta active. |
| `saveSettings` | Atualiza somente budgets, limites e percentuais, com revisão; preserva categorias e demais metadados. |
| `addCategory` | Até 80 caracteres; espaços normalizados; unicidade sem distinguir maiúsculas/acentos em relação ao conjunto padrão + persistido + categorias usadas. Revisão do mesmo registro de settings. |

Limites v1 de entrada: dinheiro não negativo, finito e até R$ 1 bilhão por campo/total; fases, total de combustível, locação e budgets com até duas casas; quantidade/preço unitário/preço por litro/litros com até quatro casas; quantidades de pessoas inteiras até um milhão; quantidade de itens positiva até um milhão; percentual de locação entre zero e cem. São validações de **novos comandos**, não autorização para arredondar ou reescrever registros antigos em lote.

Descrição até 500 caracteres, categoria 80, nomes 160–200 conforme schema, observações 2.000; URLs de comprovante vazias ou HTTPS sem credenciais, sem fetch automático. Datas de 1900 a 9999 com dia real. Documentos/Pix são dados declarados no formulário, não prova de titularidade; a validação bancária continua no domínio BB. Excesso de tamanho, campo desconhecido, NaN/Infinity, estado/enums incorretos e revisão malformada são recusados antes da persistência.

Manter tolerância de R$ 0,01 entre quantidade × preço unitário e soma de fases quando preço unitário for informado. A parte de locação não supera o total. Previsão (`planned`) não aceita flags de quitação/data/método; a UI deve limpar esses campos como já faz no envio legado. Estado `paid` exige data e ao menos uma fase declarada quitada. Não alterar ou sobrescrever evidências BB por declarar pagamento interno.

### Revisão e recibos

Revisão é token opaco base64url de 16–256 caracteres, derivado no servidor de caminho/tenant e versão Firestore do recurso. Não criar revisão fictícia zero para um documento existente sem campo revision; usar sua versão real. A verificação semântica compara o documento relido na transação. Nenhuma alteração concorrente por writer legado pode passar despercebida porque não atualizou uma coluna de versão nova.

`updateTime` real só é conhecido após o commit Firestore. Por isso o recibo confirmado tem `revision:null`: o cliente relê o recurso antes de editar novamente e obtém uma revisão baseada no `updateTime` efetivo. O recibo atômico continua recuperável após timeout e a transação da próxima edição compara a versão Firestore real, inclusive após mudança por writer legado. A UI não deve tratar `null` como revisão inicial de um recurso já criado.

`operationId` é UUID normalizado. Recibos privados ficam em `mandatoFinance/{tenant}/operators/{uid}/operations/{operationId}`; auditoria em `mandatoFinance/{tenant}/audit/{operationId}`. Esses caminhos são reservados, ainda não criados. O futuro backend deve negar SDK direto e não incluir payloads privados na auditoria. O banco continua com seus próprios claims/recibos, sem reutilizar os recibos financeiros locais como prova de pagamento.

Transação relê autoridade, recurso e recibo; vincula hash canônico da requisição normalizada (incluindo action, IDs, valores e revisão) ao UID/tenant. Mesmo UUID/conteúdo recupera o recibo; UUID com outro conteúdo retorna `already-exists`/`OPERATION_CONFLICT`. Sem recibo e revisão divergente retorna `aborted`/`REVISION_CONFLICT`. Escrita, recibo e auditoria são atômicos. IDs de novas despesas/combustível/veículos são derivados no servidor de UID + UUID dentro do tenant; retry nunca cria outro registro.

`FinanceReceipt` contém `{version,tenantId,operationId,action,status:'confirmed',resource,id,revision:null,confirmedAt}`, sem cópia dos valores sensíveis. A confirmação exige releitura do recurso antes de outra edição. `inspectOperation` só lê recibo próprio e autorizado atualmente pela action original; na ausência retorna `{version,tenantId,operationId,status:'unknown'}` após exigir financeiro.read. Revogado não recupera recibo por conhecer UUID. Após timeout, consultar recibo; `unknown` não significa falha definitiva. Repetir a mesma requisição/UUID é seguro somente com o protocolo implementado; não aplicar esse comportamento aos endpoints legados sem recibo.

## 4. Erros, persistência e itens ainda pendentes

| Código / reason | Comportamento |
| --- | --- |
| `invalid-argument` / `INVALID_REQUEST` | Mensagem sanitizada, sem ecoar valores; corrigir formulário. O parser local lança FinanceContractError; adapter traduz para Callable. |
| `unauthenticated`, `permission-denied`, `failed-precondition` | Autoridade/tenant/política conforme C02; fechar dados privados e revalidar. |
| `aborted` / `REVISION_CONFLICT` | Preservar rascunho, reler registro e revisar antes de salvar com novo UUID. |
| `already-exists` / `OPERATION_CONFLICT` ou `CATEGORY_EXISTS` | Não sobrescrever comando/categoria existente. |
| `not-found` / `RESOURCE_UNAVAILABLE` | ID ausente ou fora do tenant não revela dados de outro gabinete. |
| `failed-precondition` / `INVALID_CURSOR` ou `DATA_INCOMPATIBLE` | Reiniciar paginação ou mostrar incompatibilidade; não fabricar lista/resumo vazio. |
| `resource-exhausted` / `SCAN_LIMIT` | Escopo excedeu limite explícito; não entregar subtotal como total. |
| `unavailable` / `DEPENDENCY_UNAVAILABLE` | Preservar estado anterior identificado e permitir reconsulta sem alegar atualização. |

Dados de negócio continuam nas coleções financeiras existentes. O novo serviço usa o Admin SDK sob C02 e não abre leitura/escrita direta para contornar o guard. O contrato detalha uma implementação modular dentro dos ADRs Firebase/Callable vigentes; não muda de plataforma nem ativa o ADR 020.

**FI08 permanece pendente:** a conciliação atual usa arquivo e regras fixos de Campanha; o botão existe sem filtro de tenant na apresentação, mas isso não torna aquela base fonte de dados de um gabinete Mandato. Antes de criar ações de importação/aplicação, definir a origem autorizada por tenant, DTO de prévia, checkpoints, referências e recuperação de falha parcial. Preservar a função na Campanha; não copiar registros ou regras nominais para o Mandato. A leitura de duplicidades já tem DTO sanitizado, mas a decisão e os writers derivados exigem esse contrato complementar.

Pendências de implementação desta v1: transporte Callable, integração dos demais grants e tetos C02/C10, resumo e demais projeções/queries, e regras dos caminhos novos. FI02, FI04, FI06 e FI07 passaram no emulador com perfis sintéticos; o teto de plano foi exercitado em FI02 e FI04. Um teste emulado disputa a revogação de perfil com o commit: o lançamento confirmado precede a revogação serializada; o comando e a inspeção seguintes são negados. Esse teste não demonstra cancelamento de uma transação cuja revogação vença a disputa. O índice e o comportamento no ambiente autorizado ainda não foram verificados. Nenhuma integração ou gate foi habilitado pelas implementações locais.

O teste emulado de 8/12/2026 também confirmou negação do handler de lista para membro C02 sem grant, gabinete alheio e membro desativado, e ausência de lançamento/recibo/auditoria após comando negado. As três ações financeiras locais estão no catálogo executável, mas não foram concedidas a perfis/planos existentes; isso não comprova acesso remoto nem revogação durante uma leitura autorizada.

## 5. Verificação mínima

- Unidade do parser: campos de autoridade/proveniência/evidência negados; tenant/IDs/UUID/revisões; paginação e filtros; datas/valores/enumerações; previsão e quitação; veículos/combustível; parâmetros/categorias.
- Integração futura: tenant cruzado, plano/grant ausente, guard divergente, revogação durante mutação, recibo concorrente/repetido, UUID com payload distinto, registro legado alterado sem revision explícita e paginação trocada entre usuários/propósitos.
- Paridade futura: resumo global equivalente; lista com filtros e páginas; simulação local sem escrita; exportação global declarada e sem workbook parcial; nenhuma consulta ou mutação financeira habilitada só por permissão de emendas.
