# Central e saúde de entregas — contrato v1

Decisão: [ADR 063](../adr/ADR-063-central-alertas-saude-entregas.md). Regras de e-mail: [contrato canônico](platform-email-delivery-contract.md). Fontes de alertas: [transição C02](stitch-resultados-noticias-transicao-c02.md).

## Navegação e leitura

`/alertas` fica disponível quando ao menos uma origem é autorizada. Sininho: eventos recentes combinados em páginas de dez, sem marcar leitura ao abrir. `?tipo=amendments|programs|official|news|legislative|deliveries&alerta=ID` seleciona a origem e busca o item individual mesmo fora da primeira página. “Ver todos” abre a aba Todos. As URLs `/alertas-execucao` e `/alertas-programas` permanecem; seus atalhos e o da Central saem dos menus e do catálogo.

Emendas/Programas exigem `orcamento.emendas.read`; registrar leitura exige também `orcamento.alertas.mark_read`. Falas e Comunicação/Notícias exigem `politica.noticias.read`; marcar exige também `politica.noticias.mark_read`. Entregas segue a autorização administrativa do ADR 063. Cada aba mostra não lidos do escopo inteiro, `—` quando indisponível. Falha isolada não apaga resultados das outras origens.

`mandatoAlertCenter`: acrescenta `action:'summary'` (unread, scopeStatus) e `action:'item',id` (event), por origem, preservando state/page/read. `MANDATO_ALERT_CENTER_ENABLED` tem padrão true, com autorização obrigatória; configuração explícita false continua bloqueando a origem.

`mandatoNews`: acrescenta `alertSummary` com `unread:{official,news}`, `alertPage` com category obrigatória e cursor opcional, e `alertItem` com category e id. Páginas têm vinte eventos. Baseline histórico não vira alerta novo. Cursor assinado vincula usuário, gabinete, identidade e categoria. Publicações, preferências, coleta e recibos antigos mantêm seu contrato. A coleta continua exclusivamente nas ações autorizadas existentes.

## mandatoDeliveryHealth

Envelope `{version:1,action,scope?:'tenant'|'platform',tenantId?}`. Tenant é derivado do vínculo C02. Tenant explícito diferente é recusado. `platform` exige autorização de plataforma atual; gabinete omitido inclui registros sem identificação. Autoridade não pode ser enviada no corpo.

| Ação | Campos adicionais | Resposta |
| --- | --- | --- |
| summary | nenhum | unread número ou null; coverage por fonte |
| page | channel?, source?, status?, test?, from?, to?, cursor? | events até 50; nextCursor; coverage; sources; historicalCount |
| item | id | event autorizado |
| review | id, revision | read true da versão exata; estado alterado retorna aborted |
| options | nenhum | e-mail da própria conta e contatos consentidos elegíveis |
| test | channel, operationId UUID, confirm:true; contactId para WhatsApp | id, operationId, status completed/unknown/pending, deliveryState quando disponível |
| inspect | operationId | recibo privado e estado atual; not_found quando ausente |

Filtros: channel email/whatsapp; test boolean; datas ISO inclusivas; source identifica o caminho emissor. Todos os filtros integram o cursor assinado. A contagem da aba cobre o escopo autorizado, independentemente da página e dos filtros de apresentação. Operações de leitura revalidam autorização e não chamam provedores.

Eventos: id, channel, tenantId ou null, source, title, status, version, errorCode sanitizado ou null, providerId ou null, test, recipient mascarado, createdAt/updatedAt ISO ou null, historical e read. Nunca retornam mensagem, token ou credencial. `historical:true` significa anterior à instrumentação, sem afirmar revisão pelo administrador. Cobertura: platformEmailDeliveries, whatsappAssistantJobs, deliveryHealthEntries, assistant_notifications e legacyDeliveryTests; cada uma available/unavailable. Falha parcial mantém páginas válidas e devolve unread null.

Estados: queued, processing, sending, accepted, sent, delivered, read, failed, blocked_configuration, cancelled, delivery_unknown. Somente delivered/read confirmam recebimento/leitura pelo WhatsApp. E-mail SMTP permanece accepted até evidência específica; não se inventa confirmação.

## Persistência, revisão e envio

Metadados de e-mail permanecem em `platformEmailDeliveries`, com destinatário cifrado na coleção canônica e somente máscara na projeção. Novos testes de e-mail usam o mesmo histórico e template existentes. Jobs usam `whatsappAssistantJobs`. Caminhos WhatsApp sem histórico usam `deliveryHealthEntries`, com chave determinística por envio. Registro duplicado com o mesmo ID do provedor/canal é mostrado uma vez. Testes legados e notificações anteriores são adaptados sem criar backlog de revisão.

`healthVersion:1` identifica registros instrumentados. A versão de revisão é o hash de estado, ID do provedor e código de falha sanitizado. Revisão é individual por UID/versão; o backend relê o registro e a autorização na transação. Alteração posterior fica não revisada. Callback duplicado não altera a versão; confirmação não regride por callback atrasado.

`deliveryHealthOperations` vincula UUID ao administrador e ao hash de canal/destinatário/gabinete; repetição não envia novamente e entrada diferente conflita. `deliveryHealthLimits` limita 32 testes/hora por UID. O destinatário é relido no servidor: e-mail Auth da conta ativa; WhatsApp consentido, habilitado e autorizado, no gabinete selecionado. Confirmação false/ausente é inválida. `deliveryHealthTestTargets` bloqueia novo UUID para o mesmo destinatário/canal/gabinete enquanto um teste anterior estiver pendente ou incerto, inclusive após recarregar a página. Depois de incerto/pending, usar inspect e conciliar com o provedor antes de outro envio. Abrir options, item, página, aba ou sininho nunca envia.

As coleções deliveryHealth são privadas e negadas nas regras cliente. Não há importação histórica que simule estados nem exposição de registros sem gabinete na visão de um gabinete.

## Verificação local

Backend: `functions/test/delivery-health.integration.cjs`, `mandato-alert-center.integration.cjs` e `mandato-news.integration.cjs`, com emulador demo e rede externa bloqueada. Interface: `frontend/e2e/alert-center.spec.ts` e consulta de emendas. Testes de provedores usam funções simuladas, sem mensagens reais.


Validação em 2026-12-16: build das Functions e build de produção do frontend concluídos; 53 testes de integração (Firestore demo, rede externa bloqueada), 35 testes de interface no build de produção local, 25 testes unitários pertinentes e 7 verificações de configuração de deploy passaram. Documentação e tipos validados. Desktop/celular e temas claro/escuro conferidos. Nenhuma mensagem real foi enviada e nenhuma publicação remota foi executada.

A suíte ampliada antiga `whatsapp-assistant-handler.test.cjs` conserva nove falhas: a mesma execução com o arquivo anterior de `whatsapp-assistant.ts` reproduziu as nove, incluindo expectativas de integração de plataforma em uma entrada legada que atualmente retorna `platform:false`. As validações novas de callbacks, teste administrativo, consentimento e deduplicação acima são independentes dessa configuração legada; essa suíte antiga não foi declarada aprovada.


## Prévia compacta do sininho

O dropdown abre abaixo do ícone, centralizado no acionador e limitado às bordas da janela. Tem largura de 416 px e altura de 360 px, reduzidas apenas para caber na área disponível. Cabeçalho e rodapé ficam fixos; a lista possui rolagem vertical. “Ver todos” permanece visível no rodapé e abre Todos em `/alertas`. Anterior/Próxima navegam por dez eventos combinados. Reabrir começa na primeira página e revalida; abrir eventos não registra leitura.

Na primeira abertura, o foco ou a permanência do ponteiro por 150 ms sobre o sininho pode antecipar somente a primeira página das origens autorizadas que ainda não estão no cache. A consulta é omitida em aba oculta, economia de dados ou rede 3G ou inferior. Respostas preparadas são consumidas uma vez, dentro de dez segundos, se não tiverem sido invalidadas. Reabrir continua revalidando as páginas, e a abertura atualiza as contagens. As contagens já consultadas nos últimos 60 segundos podem ser compartilhadas entre observadores no sininho e na Central. As respostas permanecem em memória, isoladas pelo escopo de acesso.

Em 19/12/2026, cinco pares de medições no Chromium sobre a build de produção local, com 400 ms de atraso sintético por página e 800 ms de permanência sobre o sininho, apresentaram mediana de 845 ms sem antecipação e 70 ms com antecipação até o primeiro alerta visível. Cada uma das duas origens autorizadas foi consultada uma vez no cenário de abertura. O controle ativou economia de dados. Para repetir, execute [alert-center.spec.ts](../../frontend/e2e/alert-center.spec.ts) com `BENCH_ALERT_BELL=1`, `PRIME_E2E_BASE_URL` apontando para a build local e `--grep "benchmark da abertura" --workers=1 --repeat-each=5`. A medição usa respostas simuladas.

As Callables e os cursores por origem permanecem. A mesclagem ordena pelo instante usado no cursor da origem, ID decrescente e origem no desempate final. Antes de liberar uma página, usa um item de antecipação e continua somente as origens cuja fronteira carregada ainda pode alterar esse recorte. Retornar às páginas carregadas reutiliza o cache. Falha isolada é indicada como prévia parcial e não vira zero; negação de acesso retira a origem e seus registros. Elegibilidade de emendas segue o [contrato orçamentário](mandato-prime-budget-contract.md#elegibilidade-dos-alertas-de-emendas); programas completos seguem o [contrato de Programas](mandato-prime-programs-contract.md#programa-completo-e-normalização-de-apresentação).

Validação dos ajustes de programas/alertas em 2026-12-16: 33 testes unitários pertinentes, 25 testes de integração em Firestore demo (incluindo paginação após registros descartados e baseline) e 37 testes de interface no build de produção local passaram. Cobertura inclui programa completo/CSV, descrição longa, preservação do payload, consulta individual, cache compartilhado, revogação, fronteiras de paginação e rodapé fixo. Builds, tipos e documentação validados; sem mensagens reais ou publicação remota.


## Paginação da Central

As listas da Central, incluindo Todos, cada origem e a tela de Execução, usam páginas de dez alertas com Anterior/Próxima. A lista substitui os cartões da página em vez de acumulá-los por “Carregar mais”. A ordenação combinada e a busca sob demanda reutilizam os cursores e o algoritmo da prévia do sininho. Páginas visitadas e leituras individuais permanecem no cache autorizado; marcar leitura não devolve à primeira página. Trocar aba, filtros ou escopo inicia na primeira página. Não é exibido total de páginas calculado a partir dos não lidos, pois esse contador não representa o tamanho da lista.

Um alerta aberto por link individual e situado fora da página corrente é destacado em seção separada, identificada como “Alerta selecionado · fora desta página”, sem aumentar os dez itens da página nem exigir carregar todo o histórico. Falhas isoladas mantêm os registros disponíveis com indicação de lista parcial. As telas específicas de Programas preservam seus filtros e a paginação existente do recorte carregado.

Validação da paginação em 2026-12-16: 25 testes de interface passaram no build de produção local, incluindo desktop/celular, temas, retorno com cache, revalidação concorrente, leitura individual, troca de filtros, link fora da página e preservação das telas de Programas. Build, tipos e documentação verificados.

A origem legislativa usa os eventos persistidos pelos monitores C06 e os mesmos controles de leitura individual da Central. A autorização exige leitura de proposições ou gestão de monitores no gabinete atual. Os cursores são vinculados ao usuário e gabinete. O contrato e a origem dos eventos estão no [contrato legislativo](mandato-prime-legislative-contract.md#integração-com-a-central-de-alertas).
