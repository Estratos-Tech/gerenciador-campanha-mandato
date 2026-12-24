# Mandato Prime — Legislativo C06

## Fronteira local

A Callable `mandatoLegislative` é aditiva e permanece desativada por `MANDATO_LEGISLATIVE_ENABLED=false`. Não substitui a pesquisa legislativa legada nem ativa os perfis C02. A ativação depende dos pré-requisitos de governança do [contrato C02](mandato-prime-governance-contract.md). A implementação fica em [mandato-legislative.ts](../../functions/src/mandato-legislative.ts) e [mandato-legislative-monitors.ts](../../functions/src/mandato-legislative-monitors.ts).

O backend deriva o tenant do perfil persistido do UID autenticado. Toda operação resolve novamente os grants e exige o guard de governança pronto. Não há `tenantId`, papel, autor ou privilégio delegável no payload. Administrador de plataforma não contorna grants locais. Leitura de minutas, produção e interesses usa `legislativo.proposicoes.read`; gravação de minuta usa `legislativo.minutas.write`; gestão, configuração WhatsApp e execução de monitor usam `legislativo.monitores.manage`. A leitura de monitores e seus eventos admite leitura de produção ou gestão de monitores.

Esta entrega cobre minutas internas e consultas de monitores por tema. Produção oficial por autoria, relatoria, comissão e fase não é inferida de pesquisa temática. A leitura oficial de produção e o agendamento de monitores estão implementados localmente. Relatoria da Câmara sem rota documentada equivalente, ativação remota e homologação das fontes permanecem pendentes. O frontend integra minutas versionadas, produção do gabinete, interesses e monitores. Alertas WhatsApp seguem o transporte e os critérios de consentimento descritos abaixo.

## Minuta interna RF-20

Todos os requests usam `version:1`. `draftId` e `operationId` são UUIDs. O corpo aceita até 50 mil caracteres, título até 200 e status `draft`, `review`, `ready` ou `archived`. `ready` é um estado interno, sem equivalência com proposição protocolada. Textos são dados; o frontend deve renderizá-los como texto.

| Action | Campos específicos | Resultado |
| --- | --- | --- |
| `saveDraft` | `draftId`, `operationId`, `expectedRevision`, `title`, `body`, `status`, `researchId?`, `evidenceIds?` | Recibo com recurso, revisão e `kind:INTERNAL_DRAFT` |
| `getDraft` | `draftId` | Versão atual e ressalva de minuta interna |
| `getDraftVersion` | `draftId`, `revision` | Versão histórica imutável |
| `listDrafts` | `status?`, `limit?`, `afterId?` | Até 20 resumos sem corpo e `nextAfterId` |
| `listDraftVersions` | `draftId`, `limit?`, `beforeRevision?` | Até 20 versões em ordem decrescente e `nextBeforeRevision` |
| `inspectOperation` | `operationId` | Recibo próprio, `processing` ou `unknown` |

Criação usa revisão esperada zero. Cada alteração cria uma versão, atualiza o documento atual e grava auditoria e recibo em uma transação. Repetição pelo mesmo operador com o mesmo conteúdo normalizado recupera o resultado original, inclusive após revisões posteriores. Reutilizar o ID com outro conteúdo ou enviar revisão desatualizada retorna `aborted`. O recibo é privado do operador; `unknown` não autoriza reenviar uma mutação sem conciliar seu resultado.

`researchId` pode referenciar somente pesquisa salva no próprio tenant. Cada um dos até 30 `evidenceIds` precisa existir nela. O cliente não fornece documentos externos para substituir essa verificação. A ligação é uma referência da minuta, sem afirmar que a proposta foi publicada. O DTO sempre identifica `kind:INTERNAL_DRAFT`, `officialProtocol:null` e sua ressalva. Opcionalmente, `saveDraft` recebe `officialReference:{house,id,confirmed:true}` ou `null` para remover. A referência é uma declaração explícita da equipe, com URL derivada no servidor, autor da declaração e instante; não certifica autoria ou protocolo. Versões antigas preservam sua referência original. Consumidores que omitem o campo conservam a referência salva.

Listagens usam âncora existente na coleção do tenant, no mesmo filtro. Âncora inválida é rejeitada. Paginação relê o estado vigente e não representa snapshot imutável de todas as páginas. Versões individuais permanecem imutáveis.

## Monitor temático RF-21

| Action | Campos específicos | Resultado |
| --- | --- | --- |
| `saveMonitor` | `monitorId`, `operationId`, `expectedRevision`, `topic`, `enabled` | Revisão da configuração e recibo |
| `getMonitor` | `monitorId` | Configuração, baseline por fonte e última cobertura |
| `listMonitors` | `limit?`, `afterId?` | Até 20 configurações do tenant |
| `runMonitor` | `monitorId`, `operationId`, `expectedRevision` | Estado, cobertura, quantidade de eventos e `evidenceRunId` |
| `listMonitorEvents` | `monitorId`, `limit?`, `afterId?` | Até 20 eventos, do mais recente para o anterior |

Tema tem entre 3 e 150 caracteres. Uma alteração da configuração incrementa sua revisão e reinicia a linha de base. Eventos anteriores permanecem identificados pelo tema e revisão que os originaram. A coleta reutiliza a pesquisa oficial existente, sem IA, por chamada explícita ou pela fila agendada descrita abaixo.

A reserva transacional valida grants, configuração e recibo antes de obter um lease de dez minutos. Coleta ocorre fora da transação. Há intervalo de um minuto entre operações novas. Repetição de operação concluída recupera o resultado; operação em andamento não inicia outra coleta. Lease expirado permite retomada com o mesmo ID e token novo. Antes de publicar, o backend revalida grants, tenant, configuração, token e prazo. Resposta tardia de proprietário antigo não substitui resultado ou recibo da retomada. Falhas liberam somente seu próprio lease e registram resultado `failed`, recuperável pelo recibo; nova tentativa após falha usa novo ID.

Cada fonte tem baseline independente. O primeiro resultado completo estabelece a linha de base sem alertas retroativos. Consultas parciais ou com erro não atualizam o hash confirmado. Um resultado posterior completo compara com o último estado confirmado, incluindo itens observados apenas em uma consulta parcial. Ausência de uma proposição na pesquisa não gera exclusão ou conclusão de inexistência. Alterações A→B→A geram eventos próprios; repetição do mesmo resultado não duplica eventos.

O limite é de 100 proposições por fonte em cada execução. Atingir um recorte maior conserva cobertura parcial e impede notificações de comparação completa para aquela fonte. Normas referenciadas pela pesquisa não se tornam proposições monitoradas. IDs, URLs oficiais da fonte e limites dos campos são validados antes da publicação. A enumeração de eventos usa sequência da execução e âncora de documento, conservando eventos de mesma sequência.

Cada execução conserva fontes, limites, instante da consulta e evidência bruta capturada antes da normalização: URL, SHA-256, instante e partes em base64 UTF-8. O limite é de 2 MiB por resposta e 3 MiB de evidência bruta por execução; excedê-lo falha a execução sem sobrescrever confirmação anterior. Os registros observados e eventos indicam a execução de evidência correspondente. Os eventos pertencem ao monitor e são consultados no painel. O envio opcional por WhatsApp utiliza os mesmos eventos, conforme a seção de entrega abaixo.

## Agendamento e fila

Salvar um monitor habilitado cria ou atualiza `legislativeSchedules/{monitorId}` sob o tenant. O assessor que salva a configuração é o operador responsável pela coleta agendada. Uma configuração anterior sem documento de agenda continua acessível por chamada explícita e é mostrada como `unconfigured`; salvar a configuração habilitada cria sua agenda. Habilitar um monitor não habilita globalmente a família C06.

O painel considera a gravação confirmada ao receber o recibo `completed`. Uma falha na leitura posterior mantém o identificador e a revisão confirmados e oferece reabertura do tema. Uma gravação sem confirmação conserva o identificador da operação para conciliação. O formulário valida fontes e expressões antes de enviar.

`scheduleLegislativeMonitors` procura a cada 15 minutos até 25 agendas vencidas, ordenadas por prazo. Cada agenda elegível volta a vencer em seis horas. O enfileiramento transacional usa tenant, revisão e instante devido como identidade; chamadas concorrentes não duplicam o job. O índice de collection group de `legislativeSchedules` deve ser publicado antes de ativar o recurso. Agendas cujo operador perdeu o grant ou cuja configuração mudou são adiadas com motivo explícito. Falha de infraestrutura não é convertida em perda de autorização.

`processLegislativeMonitor` processa os jobs privados de `mandatoLegislativeJobs`. O tenant é fixado no job e conferido também dentro da reserva da coleta. Transferir o usuário para outro gabinete não transfere o job, mesmo que exista lá um monitor com o mesmo ID. Mudança de configuração, revogação ou ausência de recurso cancela o processamento antes da consulta externa.

Uma interrupção depois da publicação concilia o mesmo recibo em vez de repetir a coleta. Falhas efetivas de fonte têm até três tentativas, com intervalo crescente a partir de um minuto. Disputa de lease ou cooldown adia a execução sem consumir tentativa efetiva. Uma fonte com erro em um resultado parcial é repetida; o último resultado parcial permanece identificado quando as tentativas acabam. Paginação/cap de fonte com cobertura parcial sem erro não é repetida como se nova tentativa pudesse produzir cobertura completa.

O processamento tem lease de dez minutos, timeout de nove minutos e limites de concorrência. Resposta antiga não substitui o proprietário novo. A configuração global desativada impede enfileirar ou coletar; não há execução automática real nesta entrega local. `getMonitor` projeta estado da agenda, próxima consulta e estado do último job, sob o mesmo grant de leitura, sem expor seu conteúdo bruto.

## Produção oficial RF-19

`getProduction` aceita `{version:1,action:'getProduction',year?,relation?,page?,commission?,phase?}`. Relação é `author` (padrão) ou `rapporteur`, página é de 1 a 100 e exercício vai de 1990 ao ano corrente. IDs parlamentares, tenant, fonte e URLs não são aceitos do cliente. A identidade `source`/`id` é resolvida no cadastro autorizado do gabinete e conferida novamente antes da publicação ou do retorno do último resultado preservado.

O conector utiliza parâmetros documentados nas especificações oficiais da [Câmara](https://dadosabertos.camara.leg.br/api/v2/api-docs) e do [Senado](https://legis.senado.leg.br/dadosabertos/v3/api-docs). Na Câmara, autoria usa `idDeputadoAutor` e exercício; detalhes de cada proposição fornecem fase e órgão. Relatoria da Câmara retorna `supported:false` e cobertura indisponível, sem consultar uma relação diferente para inventar cobertura. No Senado, autoria usa `processo` com `codigoParlamentarAutor`; relatoria usa `processo/relatoria` com `codigoParlamentar`, conferido em cada registro. Vínculos de relatoria podem ser históricos; datas e encerramento publicados são preservados, sem afirmar mandato de relator atual por ausência de campo.

Cada item tem `kind:OFFICIAL_PROPOSITION`, identificador da fonte, vínculo, exercício, título/ementa resumida, URL oficial, fase/órgão disponíveis e posição publicada quando fornecida. A resposta identifica `kind:OFFICIAL_PRODUCTION`; minutas internas não entram nessa listagem. Campo ausente permanece `null`. Exercício divergente, ID duplicado, vínculo incompatível ou formato inesperado invalida o resultado correspondente.

A Câmara carrega uma página oficial de até 20 itens e seus detalhes, em grupos limitados. Comissão (código de órgão) e fase (código de situação) são filtros exatos dessa página, com `filterScope:PROVIDER_PAGE`. Filtro não transforma página vazia em inexistência global. `unverified` informa registros sem campos necessários; detalhe ausente mantém cobertura parcial. O Senado aplica os filtros documentados na fonte e pagina localmente até 500 registros retidos, com `filterScope:SOURCE_QUERY`; cap mantém cobertura parcial. `total` permanece `null`; `loaded`, `matched` e `hasMore` têm escopo declarado e não representam total exaustivo.

O cache privado por tenant/identidade/consulta dura 15 minutos. Leituras do cache revalidam grant e identidade. Há intervalo de dez segundos entre novas consultas externas do tenant e lease de dez minutos para concorrência. Falha de fonte preserva o último resultado autorizado com sua posição original, `stale:true` e cobertura parcial; sem resultado anterior, retorna indisponibilidade, nunca sucesso vazio. Disputa de posse e alteração de identidade não são transformadas em cache hit permissivo. A captura bruta, URL, instante e hash ficam na execução vinculada por `evidenceRunId`, com os mesmos limites de evidência do módulo.

## Persistência e ativação

`mandatoLegislative/{tenant}` contém `interests/{house-id}`, `drafts/{draftId}`, suas `versions`, `monitors/{monitorId}`, seus `records`, `events` e `runs`, `legislativeSchedules`, `productionQueries` e suas capturas, além de `operators/{uid}/operations/{operationId}` e `audit`. Partes brutas pertencem à execução do monitor. Acesso direto à árvore e a `mandatoLegislativeJobs` é negado recursivamente no Firestore, inclusive para administradores. Auditoria de minutas não copia o texto privado.

A Callable desativada rejeita chamadas antes de acesso operacional. Não há migração ou ativação implícita. Campos desconhecidos, inclusive sinais de protocolo externo, são rejeitados. Erros de grant são `permission-denied`, ausência de autenticação é `unauthenticated`, configuração/governança indisponível é `failed-precondition`, disputa de revisão/idempotência é `aborted` e dependências indisponíveis são `unavailable`.

## Verificação

[mandato-legislative.integration.cjs](../../functions/test/mandato-legislative.integration.cjs) usa Firestore emulado, dados sintéticos e fontes simuladas para verificar isolamento, grants, revisões, concorrência, versões imutáveis, recibos privados, referências do tenant, paginação, baseline, cobertura parcial, A→B→A, limite de fonte, revogação, mudança de configuração e retomada de lease. A suíte de pesquisa legada protege busca/análise e erros das fontes. Nenhum desses testes confirma protocolo ou entrega externa.


A adoção visual de RF-19 é descrita na primeira superfície de produção legislativa C06, com prévia sintética e sem ativação do backend.

A versão de autorização pode ser C02 v1 ou v2 sem mudar o envelope funcional deste contrato. Resolução, revalidação e limites de convergência seguem a [fronteira operacional C02](mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2). Os gates continuam independentes e desativados.

## Pesquisa oficial sob demanda no Next.js

Durante a consulta, o indicador compartilhado `LoadingIndicator` aparece no fim da página, com animação contínua quando o usuário permite movimento. A busca mantém os resultados anteriores disponíveis até a resposta. O indicador desaparece ao concluir ou falhar.

A rota `/pesquisa-legislativa` oferece um único formulário de pesquisa do gabinete, com tema, autor, seleção múltipla pesquisável de fontes oficiais, datas inicial e final, histórico e análise com IA. A antiga opção Consulta de fontes oficiais foi incorporada ao formulário. O formulário compacto apresenta tema, período e fontes; Filtros expande autor, datas inicial/final e tipo de registro. A coluna lateral mantém análise com IA e histórico, e os detalhes de cobertura ficam expansíveis abaixo da lista. Produção e tramitação usa `/producao-legislativa` e notícias por tema usa `/monitoramento-legislativo`. A inspeção abre um diálogo na página atual. Links diretos de produção com Casa e ID oficial continuam compatíveis. Usa a identidade Spatial UI e a Callable `mandatoLegislativeResearch`, com `version:1`, `action:legislativeResearch` e `researchAction` igual a `officialSources`, `officialSearch`, `officialPage`, `officialClose`, `propositionSearch`, `propositionDetail` ou `topicNews`.

Após uma análise com ideias válidas, “Levar para a minuta” abre `/cadastro-proposicao?pesquisa=<id>`. O atalho exige o destino Minutas e as permissões de leitura de produção e gravação de minutas. A tela de destino relê a pesquisa pelo contrato autorizado, exigindo também leitura de pesquisa, e prepara um rascunho editável com as ideias, pontos de revisão e referências citadas. A URL transporta apenas o ID; não contém o texto da análise. O conteúdo é gravado apenas ao usar Salvar minuta, pelo contrato C06 existente. A importação não confirma apresentação oficial nem preenche a associação oficial declarada. Textos extensos são abreviados ao limite do editor com aviso para consultar a análise completa.

“Ver tramitação” aparece em proposições e movimentações com identificação oficial verificável e destino de produção autorizado. Aceita links da Câmara e URLs de processo do Senado em caminho ou `idProcesso`, inclusive pesquisas anteriores; normas e publicações sem processo identificado mantêm apenas o acesso à fonte oficial.

O diálogo compartilhado apresenta ações autorizadas, identificação, linha do tempo paginada e fontes com captura e hash. A leitura oficial ocorre ao abrir ou atualizar. Fechar por Escape ou pelo botão devolve o foco ao controle de origem. Os painéis legislativos usam a superfície dos cartões de minuta e preservam destaques semânticos internos.

A composição visual das telas legislativas segue a entrega HTML Stitch de 17/12/2026: superfícies sólidas, sombras em camadas, controles compactos, produção em lista/detalhe (5/7), minutas em lista/editor (4/8), monitoramento em configuração/novidades (5/7) e pesquisa com resultados/análise e histórico (2/1). Os estilos ficam em `frontend/src/components/screens/legislative-research/workspace.module.css`, restritos à área, com adaptação móvel e tema escuro. Dados de demonstração, simulações e atalhos sem contrato integrado do HTML não definem funcionalidades da aplicação.

A rota `/producao-legislativa` usa a seleção Figma `22:327` como referência da composição visual em `ProductionWorkspace.tsx` e `production.module.css`. O formulário consulta `propositionSearch`, a seleção ou o deep link consulta `propositionDetail`, interesses são lidos e gravados pelo contrato C06, e a aba Produção do gabinete usa `getProduction`. A tela conserva paginação local de proposições, movimentações e evidências, além da continuação da fonte quando fornecida. O atalho para minuta transporta somente Casa e ID oficial; o editor exige confirmação explícita da referência antes de salvar. Os dados demonstrativos e a simulação de falha do desenho não são parte da operação.

O catálogo e a leitura de fontes oficiais exigem `legislativo.pesquisa.read`. Busca e detalhe de proposições exigem `legislativo.proposicoes.read`; notícias por tema exigem `legislativo.monitores.manage`, acompanhando as permissões vigentes dos destinos de navegação. Todas as consultas exigem gabinete autenticado C02 v2 e o gate existente `MANDATO_LEGISLATIVE_RESEARCH_ENABLED`. O backend compara o gabinete solicitado com o autorizado e revalida o acesso antes de devolver resultados. O descarte de uma consulta usa o proprietário composto por gabinete e usuário, inclusive após revogação. As ações legadas `officialSearch`/`officialPage` mantêm documentos temporários na sessão; a pesquisa unificada usa `action:search` e salva o recorte autorizado no histórico. A seleção de interesse utiliza o contrato persistente de interesses abaixo. A tela de Monitoramento Legislativo tem rota própria.

A ação `search` aceita opcionalmente o conjunto `sourceIds`, `start` e `end`, sem aceitar tenant/UID no payload. As três propriedades devem vir juntas: fontes conhecidas e únicas, intervalo sem limite de duração, com datas civis válidas em ordem e sem datas futuras. O frontend inicia com Câmara e Senado e últimos sete dias. Tema por expressões aceita até 100 caracteres; o filtro por autor continua disponível para Câmara e Senado, com o intervalo aplicado à apresentação. Nas demais fontes, o leitor busca ocorrências no recorte informado. Fontes sem suporte ao filtro de autor são recusadas quando ele é solicitado. Chamadas antigas sem o conjunto de filtros preservam o comportamento anterior.

Consultas por tema ou autor na Câmara e no Senado usam os filtros de catálogo das fontes, com até 300 proposições por casa; não executam o rastreamento de inteiros teores dos monitores. As demais fontes usam os leitores oficiais existentes, com até 200 registros nesse conjunto, 100 por fonte e orçamento de 90 segundos. A resposta combinada tem limite de 700 registros. A cobertura parcial e as falhas permanecem identificadas por fonte. Limites locais de tempo ou evidência são cobertura parcial, não indisponibilidade da fonte. A pesquisa salva conserva fontes, datas, natureza do registro (projeto, norma referenciada, movimentação ou publicação), captura e hash quando fornecidos, junto das evidências usadas na análise. Ao reabrir, a interface restaura o recorte. Pesquisas antigas continuam legíveis e identificam a ausência de filtro de período. URLs retornadas precisam ser HTTPS em domínios `gov.br` ou `leg.br`, sem credenciais ou porta explícita.

Os leitores importados ficam em `functions/src/legislative-official/`; preservam limites, continuação, cancelamento e cobertura parcial. O contrato anterior de histórico, busca e análise permanece disponível para consumidores existentes. Os leitores oficiais preservam os fluxos da branch de origem; a preparação e os monitores recorrentes usam o contrato C06.

As listas de resultados, notícias, movimentações, evidências documentais e histórico possuem paginação local. A pesquisa do gabinete exibe três resultados e três pesquisas do histórico por página, acompanhando a composição visual de referência. As demais listas locais exibem até dez registros por página. A continuação da fonte permanece independente da paginação dos registros já carregados. Uma nova consulta reinicia a página; o detalhe de outra proposição reinicia a paginação de seus movimentos e evidências.

## Interesses persistentes do gabinete

`getInterest` aceita `house` e `propositionId`; `saveInterest` acrescenta `interested`, `expectedRevision` e UUID `operationId`. Casas válidas são Câmara e Senado; o ID é numérico. `listInterests` usa `limit` até 20 e `afterId`, retornando apenas interesses ativos. A associação é independente da autoria. A remoção preserva uma revisão desativada, sem apagar os recibos. Escrita exige gestão de monitores; leitura exige leitura de produção. IDs de gabinete e autoridade não são aceitos no request.

## Avisos no painel e por WhatsApp

`saveMonitor` aceita opcionalmente `whatsappContactIds`, até vinte IDs únicos. Omissão conserva destinatários anteriores; lista vazia remove a seleção. `listMonitorRecipients` pagina contatos do próprio gabinete e retorna somente nome, ID e telefone mascarado dos contatos elegíveis. Cadastro ativo, consentimento, Comunicação habilitada e autorização atual para produção legislativa são obrigatórios. A seleção integra a revisão da configuração e seu recibo idempotente. Cada monitor pode selecionar fontes do catálogo oficial, incluindo Câmara, Senado, comissões, fontes estaduais, DOU e os recortes disponíveis do Executivo. O catálogo informa conectores disponíveis no código; cobertura efetiva e disponibilidade são registradas em cada execução.

Cada evento novo ou alterado conserva a revisão e os destinatários da configuração, depois da baseline completa por fonte. O trigger `queueLegislativeWhatsAppAlerts` cria jobs na fila existente `whatsappAssistantJobs`, com identidade estável por gabinete, monitor, evento e contato. O enfileiramento ocorre separado da publicação da fonte para limitar as transações. Redelivery não recria jobs. Mudança de configuração, perda de acesso ou consentimento cancelam entregas inelegíveis.

O processador existente de WhatsApp revalida contato, usuário Auth, gabinete, operador, consentimento e configuração do monitor antes do envio. A integração usa o template de Comunicação já configurado. Falta de integração/template é `blocked_configuration`; aceite do provedor é `accepted`, sem presumir entrega. Callbacks preservam `sent`, `delivered` e `read`; resultado incerto é `delivery_unknown` e não provoca reenvio automático. O gate C06 também bloqueia o enfileiramento e a entrega. Nenhuma mensagem real é enviada pelos testes.

`listMonitorEvents` apresenta o estado dos jobs com destinatário mascarado. Os eventos ficam disponíveis na aba Temas acompanhados e alertas de `/monitoramento-legislativo`, junto da configuração, cobertura e execução manual. As notícias RSS continuam como consulta independente na mesma rota. Configurar uma agenda habilitada opta pela coleta recorrente, sujeita ao gate de ambiente e aos pré-requisitos de publicação. A entrega e o agendador exigem publicação explícita das Functions e configuração válida do provedor.

A rota abre em Temas acompanhados e alertas, conforme o quadro Figma `22:1445`. A configuração ocupa a coluna esquerda e a situação da agenda, cobertura e novidades ficam à direita. A lista de monitores acompanhados fica visível, inicia com os ativos e permite consultar todos. O painel de alertas gerados apresenta a paginação e links individuais para a Central de Alertas. No celular, após salvar, a configuração fica recolhida em um cartão resumido; tocar no nome do tema reabre a edição. Detalhes e entregas de cada aviso também são expansíveis. As ações de salvar, coletar e atualizar usam os contratos C06 existentes e exibem somente o estado confirmado pelo backend.

## Verificação da integração de preparação e acompanhamento

`functions/test/mandato-legislative-workspace.integration.cjs` verifica interesses, revisões, referência declarada, isolamento, consentimento, fan-out concorrente e envio simulado do template WhatsApp. `frontend/e2e/legislative-workspace.spec.ts` cobre gravação e reabertura de minutas, interesses após recarga, produção do gabinete e avisos com recibos, nos temas claro e escuro e em largura móvel. Resultado incerto conserva o identificador da operação para conciliação.

## Fontes e expressões do monitor recorrente

As rotas `/pesquisa-legislativa` e `/producao-legislativa` apresentam a pesquisa temática e a produção de proposições em páginas independentes, com suas respectivas permissões de leitura. Links antigos da pesquisa com `house` e `id` válidos redirecionam ao detalhe oficial em Produção Legislativa.

`saveMonitor` aceita também `proposition: {house: 'camara' | 'senado', id: string}` ou `null` para acompanhamento temático. IDs são numéricos oficiais. O retorno identifica `PROPOSITION_MONITOR` ou `TOPIC_MONITOR`. Omitir o campo conserva o alvo salvo em consumidores anteriores. O alvo integra o hash idempotente e a revisão. A coleta de tramitação usa o detalhe oficial e seus movimentos, preserva evidência bruta, ignora alterações apenas na captura/ordenação e só confirma eventos após uma baseline completa. Leituras parciais não geram alertas confirmados. Agendamento, leases, consentimento, autorização por gabinete e recibos usam o mesmo fluxo dos monitores de tema.

`getProduction` aceita `scope: 'self' | 'party' | 'state'`, com padrão `self`. Bancadas admitem autoria; a identidade do gabinete e a composição atual são resolvidas exclusivamente no servidor, na mesma casa legislativa. Partido e UF vêm do catálogo oficial atual, sem inferir composição histórica. Falha ou identidade ausente não retira o filtro. Câmara consulta IDs de autores da bancada em conjunto; Senado percorre os membros com continuação `nextPage`, páginas de vinte registros e limite de quinhentos por membro. O cache privado conserva o recorte por quinze minutos. O frontend oferece autoria do parlamentar, do partido e da UF e segue a continuação retornada pelo servidor.

`listMonitorSources` retorna o catálogo sob gestão de monitores. `saveMonitor` aceita `sourceIds` distintos do catálogo, `terms` com até 50 expressões de até 100 caracteres e `lookbackDays` entre 1 e 32. A correspondência reutiliza a consulta oficial, por uma das expressões, sem diferenciação de caixa/acentos e com palavra inteira conforme o leitor. Tema é o rótulo do acompanhamento; expressões controlam a busca. Monitores antigos sem seleção conservam o coletor anterior até serem configurados explicitamente; omitir os campos em um consumidor anterior conserva a seleção salva.

A coleta reutiliza `official-source-search` e os adaptadores da pesquisa sob demanda, em leituras sequenciais e limitadas. Até 64 lotes, 200 registros no total, 100 por fonte, sete minutos de coleta e 3 MiB de evidência capturada limitam uma execução. Esse orçamento também limita as escritas da transação de publicação. Atingir limite, faltar credencial ou receber erro mantém cobertura parcial/indisponível, sem confirmar ausência. Pedidos de espera da fonte encerram a continuação imediata e ficam explicitados na cobertura.

Cada lote captura o retorno estruturado do leitor, com fragmentos brutos fornecidos pelo adaptador, identificação da fonte, URLs e hashes de seus eventos. A captura do lote tem identificador interno `urn:mandato:legislative-source:{id}`; as URLs de origem permanecem nos eventos. A confirmação compara texto e situação, sem tratar o instante de captura como alteração. Trechos documentais, correspondências apenas em representações anteriores e órgãos não confirmados ficam fora dos eventos notificáveis. Primeira execução completa cria baseline por fonte. A interface apresenta a situação e os limites de cada fonte.

Selecionar uma fonte não certifica cobertura integral nem disponibilidade de autenticação externa. As fontes selecionadas não são substituídas silenciosamente por Câmara/Senado em caso de falha.


## Cadastro de minutas no Figma

A rota `/cadastro-proposicao` segue a tela Figma `22:643`, com cartões de minutas, seleção, paginação de três resumos por chamada e editor responsivo em `LegislativeDraftsView.tsx` e `legislative-research/drafts.module.css`. Reutiliza o shell e os controles do design system. Versão e última gravação vêm de `getDraft`; o recibo confirmado permite reler o timestamp do servidor. Falha nessa releitura não desfaz a confirmação já recebida. Prévia, simulação de falha e dados demonstrativos do desenho não entram na interface operacional.

Ao importar uma análise, a gravação inclui `researchId` e até trinta `evidenceIds` citados, além das referências preservadas no corpo. Ao reabrir e editar, esses vínculos são conservados; o painel de referências relê a pesquisa apenas se o perfil puder consultá-la, sem bloquear o editor. As leituras seguem o cache privado de usuário e gabinete. A confirmação explícita da referência oficial é invalidada quando Casa ou ID são alterados. Uma gravação incerta bloqueia edição e troca de minuta e conserva o comando original para conciliação.

A verificação visual e de paginação fica em `frontend/e2e/drafts-figma-layout.spec.ts`; importação e recibos continuam cobertos por `research-to-draft.spec.ts` e `legislative-workspace.spec.ts`.

## Integração com a Central de Alertas

A origem `legislative` de `mandatoAlertCenter` disponibiliza `summary`, `page`, `item` e `read` para os eventos canônicos dos monitores do gabinete. A leitura exige `legislativo.proposicoes.read` ou `legislativo.monitores.manage`, com o gate C06 ativo. O tenant é derivado da sessão. A página tem até vinte eventos, ordenados por criação, com cursor assinado e vinculado ao usuário e gabinete. A interface apresenta dez por página.

O recibo de leitura é individual e idempotente, em `alertReadTenants/{tenant}/users/{uid}/kinds/legislative/items/{id}`. Abrir um alerta preserva seu estado de leitura. O identificador combina o monitor e o evento e permite abrir o monitor correspondente. Monitores desativados continuam disponíveis em Todos e seus eventos históricos permanecem na Central. A baseline inicial não gera alertas. O fluxo da Central é independente da entrega por WhatsApp.
