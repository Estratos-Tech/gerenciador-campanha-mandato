# Mandato Prime — acompanhamento C04, primeira superfície

## Escopo

Esta entrega de design refatora a apresentação de `/emendas/acompanhamento`, com foco em RF-13 e RF-17. Reutiliza a regra de negócio e os contratos do [Módulo Emendas](../modules/amendments.md#navegação-e-alertas), os serviços de [amendment-tracking.ts](../../functions/src/amendment-tracking.ts) e a autorização já existente da Callable de Emendas. Não conclui as demais telas de C04, não substitui o painel operacional e não ativa integrações remotas.

O código da tela fica em [tracking-page.tsx](../../app/tracking/tracking-page.tsx); os DTOs de apresentação e o transporte injetável ficam em [mandato-tracking-design.ts](../../lib/mandato-tracking-design.ts). A prévia usa exclusivamente dados sintéticos.

## Contexto e navegação

O contêiner recebe UID, gabinete, chave da identidade/autoria, exercícios autorizados e disponibilidade de leitura/gestão. Esses valores não são enviados como prova de autorização: o backend continua resolvendo o gabinete e a autoria de cada operação. Mudanças nesse contexto desmontam a tela e invalidam leituras e resultados pendentes. Não converter papéis de apresentação em grants C02.

A tela pertence ao módulo Emendas e aparece como Acompanhamento. O catálogo de [navegação por módulos](../frontend-navigation.md) publica somente destinos disponíveis no contexto. O usuário escolhe apenas entre os exercícios recebidos do contexto autorizado.

## Contrato de anotações C04-N2

A extensão C04-N2, solicitada para o CRUD desta tela, mantém a leitura e criação existentes e adiciona `updateTrackedNote` e `deleteTrackedNote` na mesma Callable. As duas recebem `amendment`, `noteId`, `expectedRevision` da nota e UUID `operationId`; edição também recebe `text` entre 1 e 2000 caracteres. A resposta é `{id,revision,deleted}`. A revisão da nota é independente da revisão do planejamento; notas antigas sem revisão começam em zero.

A autorização continua sendo a administrativa já exigida pela Callable, com revalidação transacional de tenant, perfil, autoria e acompanhamento ativo. A equipe autorizada pode alterar notas do gabinete, inclusive de outro integrante. Não há acesso direto às coleções pelo navegador. `REVISION_CONFLICT` exige releitura explícita; `NOTE_UNAVAILABLE` indica nota ausente/excluída. Recibos por nota e hash de autor, identidade e payload permitem confirmar a mesma operação após resultado incerto, sem aplicar duas alterações.

Excluir exige confirmação na interface e faz exclusão lógica: o texto sai da leitura corrente, permanecendo um marcador com autor e horário. A ordenação e o cursor de criação são preservados, inclusive para notas excluídas. A contagem considera notas ativas; a prévia é recalculada a partir da última nota ativa. A auditoria de antes/depois fica na subcoleção privada `notes/{id}/revisions`, e os recibos em `notes/{id}/operations`, sem misturar notas com evidência oficial ou incrementar a revisão de planejamento. O hash do texto original mantém a idempotência da criação mesmo após edição/exclusão.

A extensão está implementada localmente; não equivale a backend implantado. A prévia continua sintética.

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

## Apresentação e interação

- Kanban é a visualização inicial, com alternativa em lista. Apenas essa preferência visual é persistida, por UID/gabinete. Registros, notas, recibos e critérios permanecem na memória da tela.
- O quadro organiza cards compactos dentro de containers por etapa, inspirado na estrutura do Trello e na prévia anterior, com tokens Maré agora descontinuados; a consolidação usa o Stitch. Os cards usam vidro translúcido, borda clara discreta, desfoque moderado e sombra em camadas definidos em tokens semânticos compartilhados. Hover com mouse eleva 4 px e inclina discretamente o card; arraste e redução de movimento preservam seu próprio comportamento. O card mostra somente código, prioridade, responsável (ou “Sem responsável”) e contagem de anotações quando existente. Programa, situação financeira e texto de anotações aparecem somente no modal. Não há cards de totais: `trackedSummary` continua validando a leitura e informa o total do exercício na paginação; cada coluna identifica somente os itens da página atual. O filtro permanece local à página.
- A situação financeira publicada fica separada da etapa da equipe. O modal reúne planejamento, escolha de etapa, anotações e histórico; datas de publicação e campos ausentes conservam sua semântica.
- Arrastar o card pelo puxador permite escolher outra coluna. O retorno visual usa mola amortecida com a velocidade do gesto; soltar abre a confirmação da etapa escolhida. A gravação só ocorre depois de confirmar. Teclado e botão Abrir acompanhamento oferecem a mesma escolha, sem exigir arraste. Movimento reduzido remove a animação de assentamento e a animação do modal.
- Encerrar exige confirmação e remove somente o acompanhamento ativo. A tela não oferece exclusão de evidência oficial. A retomada continua pertencendo à entrada existente do dashboard.
- A área de Anotações no modal usa uma superfície de leitura e composição inspirada na descrição do Trello, sem criar campo de descrição separado. Histórico usa linha do tempo com autor, horário, revisão e campos legíveis de antes/depois. Anotações exibem texto completo, autor e horário, com criação, edição, exclusão confirmada e metadados de atualização conforme C04-N2. Notas e histórico têm paginação independente.
- O título principal fica em um banner; a topbar possui superfície própria que ocupa toda a largura da área principal. Atualizar acompanhamento fica imediatamente ao lado do exercício; em telas estreitas, o botão usa ícone com nome acessível completo. O aviso que distingue etapas da equipe de execução financeira tem conteúdo centralizado nos dois eixos e altura compacta.
- Modais permanecem centralizados, com origem no disparador e conteúdo/altura estáveis até terminar a saída, conforme [DESIGN.md](../../DESIGN.md).

## Concorrência, falhas e limites

Toda alteração de planejamento, etapa ou encerramento usa revisão esperada e UUID. Uma falha de resultado desconhecido mantém o UUID original, impede outra alteração e oferece consulta do recibo; não reenvia a gravação automaticamente. Um recibo confirma a operação original e é seguido de nova leitura do estado atual. Conflito de revisão ou autoria exige atualização antes de nova edição. Cursor inválido oferece reinício da listagem.

Uma anotação de resultado incerto mantém o mesmo ID e texto para uma confirmação idempotente explícita. Não cria outra identidade a cada clique. Falhas de leitura, erro de revisão, bloqueio de acesso, estado vazio e ausência de retrato oficial têm apresentações distintas. Uma falha de autorização fecha os dados privados. Paginação e mutações não executam coleta externa.

As respostas de página, resumo, notas e histórico são validadas antes de apresentação. A consulta do resumo e a consulta da página são ações independentes; alterações concorrentes podem exigir atualização. A interface não presume um snapshot transacional único entre ambas.

## Verificação

- `node --test tests/stage-drag.test.mjs`: protege a soltura sobre botões/cards, supressão do clique após arraste, cancelamento e soltura fora do quadro.

- `node --test tests/mandato-tracking.test.mjs`: valida projeções, ausência de retrato, páginas/totais, revisão, recibos e notas idempotentes da fixture.
- `node tests/mandato-ui.browser.mjs --group=tracking`: verifica matriz de temas/tamanhos, planejamento, etapas, encerramento, notas, histórico, paginação, conflitos, recibos incertos, mudança de escopo, fechamento e arraste/teclado.
- `node tests/mandato-tracking-preview.mjs`: serve a prévia sintética de gabinete (com navegação para Integrações) em `http://127.0.0.1:5198/emendas/acompanhamento`; `--build-only` recompila sem servidor.
- O shell consolidado do Stitch também expõe `/budget/kanban`, reaproveitando os fluxos C04 de `TrackingPageDesign` com fixture sintética e apresentação Stitch no quadro e no diálogo, nos dois temas. A disponibilidade de leitura e edição acompanha as permissões simuladas; a fixture é reiniciada quando muda usuário ou gabinete. O quadro usa quatro colunas em telas largas, duas em larguras intermediárias e uma em telas estreitas; os contadores de etapa são pills numéricos. A tela mostra um aviso explícito de que integração/backend real está desabilitado. Essa rota é apenas um preview de interface e não altera grants nem destinos de produção. No cabeçalho, exercício e atualização acompanham a barra contextual do Stitch; o PDF aparece indisponível por falta de contrato de exportação do Kanban. Na prévia Stitch, arrastar o cartão para outra coluna solicita a mudança imediatamente e move o card e atualiza os contadores na página atual após confirmação da fixture, sem retornar à origem nem reiniciar a paginação. A identificação da coluna ignora todo o card arrastado, inclusive botões internos, e o gesto impede o arraste nativo de texto do navegador; um clique abre os detalhes e a alça oferece escolha por teclado com confirmação. Falhas e resultados incertos seguem o tratamento C04. Os cards nessa prévia mostram programa, situação publicada, prévia da anotação e próxima revisão quando disponíveis; filtros de prioridade atuam somente na página carregada. Valores e beneficiários não são inferidos.

Os cenários sintéticos não comprovam segurança ou integração remota. Autorização e evidências reais dependem das verificações do backend no ambiente integrado, conforme [Testes](../testing.md).
