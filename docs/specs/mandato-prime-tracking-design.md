# Contrato de acompanhamento e anotações C04

A rota de referência é `/emendas/acompanhamento`. As operações usam `manageAmendments` e as projeções do backend. Confira o exercício e o contexto autorizado antes de abrir o acompanhamento. [Módulo Emendas](../modules/amendments.md) · [Implementação](../../functions/src/amendment-tracking.ts)

## Contrato de anotações C04-N2

A extensão C04-N2, solicitada para o CRUD desta tela, mantém a leitura e criação existentes e adiciona `updateTrackedNote` e `deleteTrackedNote` na mesma Callable. As duas recebem `amendment`, `noteId`, `expectedRevision` da nota e UUID `operationId`; edição também recebe `text` entre 1 e 2000 caracteres. A resposta é `{id,revision,deleted}`. A revisão da nota é independente da revisão do planejamento; notas antigas sem revisão começam em zero.

A autorização continua sendo a administrativa já exigida pela Callable, com revalidação transacional de tenant, perfil, autoria e acompanhamento ativo. A equipe autorizada pode alterar notas do gabinete, inclusive de outro integrante. Não há acesso direto às coleções pelo navegador. `REVISION_CONFLICT` exige releitura explícita; `NOTE_UNAVAILABLE` indica nota ausente/excluída. Recibos por nota e hash de autor, identidade e payload permitem confirmar a mesma operação após resultado incerto, sem aplicar duas alterações.

Excluir exige confirmação na interface e faz exclusão lógica: o texto sai da leitura corrente, permanecendo um marcador com autor e horário. A ordenação e o cursor de criação são preservados, inclusive para notas excluídas. A contagem considera notas ativas; a prévia é recalculada a partir da última nota ativa. A auditoria de antes/depois fica na subcoleção privada `notes/{id}/revisions`, e os recibos em `notes/{id}/operations`, sem misturar notas com evidência oficial ou incrementar a revisão de planejamento. O hash do texto original mantém a idempotência da criação mesmo após edição/exclusão.

## Consumo do contrato existente

As entradas abaixo são o payload da ação da Callable de Emendas, sem introduzir outro endpoint. O formato integral, autorização e regras de negócio permanecem no módulo canônico e no backend.

| Ação | Entrada usada pela tela | Resposta consumida |
| --- | --- | --- |
| `trackedPage` | `year`, `after?` | `version:1`, `year`, até 20 `items` ordenados por código, `next` |
| `trackedSummary` | `year` | `version:1`, `year`, `total`, contagens por etapa interna |
| `moveTrackedAmendment` | `amendment`, `stage`, `expectedRevision`, `operationId` | Código, etapa e revisão confirmada |
| `updateTrackedAmendment` | Código, `fields`, revisão esperada e UUID da operação | Código, campos e revisão confirmados |
| `trackAmendment` | Código, `active:false`, revisão esperada e UUID da operação | Código, estado e revisão confirmados |
| `trackedOperation` | Código e UUID original | Recibo `completed` ou `unknown`, revisão e horário |
| `trackedNotes` | Código, `after?` | Anotações completas, autor, horário e próximo cursor |
| `addTrackedNote` | Código, texto e `noteId` | ID confirmado da anotação |
| `trackedHistory` | Código, revisão do cursor opcional | Eventos com antes/depois, autor, horário e próximo cursor |

O campo `row` é a projeção oficial materializada fornecida pelo contrato. A interface consome sua identidade, nome de programa e situação publicada; sem retrato utilizável, mantém `null` e informa indisponibilidade. Não preenche valores financeiros ausentes com zero nem calcula totais a partir dos cards da página.

## Concorrência, falhas e limites

Toda alteração de planejamento, etapa ou encerramento usa revisão esperada e UUID. No Kanban, a movimentação é otimista: cartão e contagens mudam imediatamente, com indicação de gravação em andamento. Cada cartão possui sua própria fila; novas intenções de etapa no mesmo cartão são consolidadas e enviadas em sequência, usando apenas a revisão confirmada pelo servidor. Outros cartões continuam disponíveis. A confirmação atualiza o cache da página sem esperar pela releitura; consultas anteriores são canceladas antes dessa atualização para evitar retorno visual à etapa antiga. Planejamento e notas no diálogo aguardam a conciliação das movimentações.

Uma rejeição definitiva desfaz a apresentação otimista do cartão afetado e exige atualização antes de nova tentativa. Um resultado incerto mantém a etapa solicitada identificada como pendente, descarta intenções ainda não enviadas e bloqueia somente novas movimentações desse cartão até consultar o recibo original. A confirmação do recibo relê o estado atual antes de liberar o cartão. As verificações de permissão, revisão e idempotência permanecem no servidor. Uma falha de resultado desconhecido mantém o UUID original, impede outra alteração no registro e oferece consulta do recibo; não reenvia a gravação automaticamente. Um recibo confirma a operação original e é seguido de nova leitura do estado atual. Conflito de revisão ou autoria exige atualização antes de nova edição. Cursor inválido oferece reinício da listagem.

Uma anotação de resultado incerto mantém o mesmo ID e texto para uma confirmação idempotente explícita. Não cria outra identidade a cada clique. Falhas de leitura, erro de revisão, bloqueio de acesso, estado vazio e ausência de retrato oficial têm apresentações distintas. Uma falha de autorização fecha os dados privados. Paginação e mutações não executam coleta externa.

As respostas de página, resumo, notas e histórico são validadas antes de apresentação. A consulta do resumo e a consulta da página são ações independentes; alterações concorrentes podem exigir atualização. A interface não presume um snapshot transacional único entre ambas.

## Integração Next.js do Kanban

`/acompanhamento-kanban` e o alias `/emendas/acompanhamento` usam [AmendmentTrackingView](../../frontend/src/components/screens/AmendmentTrackingView.tsx). A composição foi extraída da página de mesmo nome do pacote `mandato-prime-14-de-dez-de-2026-07-07-46 (2).zip`, recebido em 15/12/2026. O ZIP foi inspecionado em diretório temporário; sua página é equivalente à prévia que estava em `BudgetCoreViews.tsx`, sem base anterior do pacote para atribuir outras diferenças. Somente o acompanhamento foi integrado, sem importar configurações, instruções ou dados fictícios do arquivo.

A interface preserva os painéis de vidro, cartões elevados e filtros de prioridade do pacote. As colunas são as quatro etapas internas do contrato vigente; movimentação não altera execução financeira. Há botões de avanço/retorno para teclado e celular e arraste no desktop. O número completo é um link Next.js para `/detalhe-emenda?codigo=…`; o botão do corpo abre um diálogo nativo com manejo de foco e Escape, planejamento e anotações cronológicas. O diálogo oferece criação, edição e exclusão confirmada de notas.

O exercício vem de `context`. `trackedPage` carrega blocos de 20 e as contagens representam apenas as páginas recebidas, com aviso e botão quando há mais registros. A tela não calcula totais financeiros. Anotações e equipe são consultadas somente ao abrir o cartão. O cache do `ScopedQueryProvider` mantém chaves por gabinete e exercício, com invalidação após gravações. A ausência de retrato oficial aparece explicitamente no cartão.

Responsáveis são selecionados entre membros ativos retornados por `mandatoTeam.listMembers`, com paginação explícita. Essa consulta exige `gabinete.equipe.read` no modo C02 v2; sem esse acesso, a tela preserva o responsável atual e informa o requisito. A seleção grava o nome em `ownerLabel`, conforme o contrato de planejamento existente: é uma identificação textual interna, sem criar vínculo por UID, conceder acesso ou enviar notificação. Nomes iguais permanecem sujeitos à limitação desse contrato. Uma identidade persistente de responsável exigiria extensão do backend.

A leitura exige `orcamento.emendas.read`; alterações exigem também `orcamento.registros.write`. Uma negação de acesso oculta os dados privados. Erros de conflito orientam atualização explícita; operações de planejamento com resultado incerto bloqueiam novas gravações e oferecem consulta do recibo, inclusive no diálogo. Movimentações de etapa com resultado incerto oferecem a consulta no próprio cartão, mantendo os demais cartões disponíveis. Notas conservam os parâmetros originais para confirmação idempotente explícita. Consultas não disparam coleta externa. [Testes de navegador](../../frontend/e2e/amendment-tracking.spec.ts) cobrem integração local com respostas simuladas; não atestam implantação remota.
