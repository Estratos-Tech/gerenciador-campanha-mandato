# Mandato Prime — Legislativo C06

## Fronteira local

A Callable `mandatoLegislative` é aditiva e permanece desativada por `MANDATO_LEGISLATIVE_ENABLED=false`. Não substitui a pesquisa legislativa legada nem ativa os perfis C02. A ativação depende dos pré-requisitos de governança do [contrato C02](mandato-prime-governance-contract.md). A implementação fica em [mandato-legislative.ts](../../functions/src/mandato-legislative.ts) e [mandato-legislative-monitors.ts](../../functions/src/mandato-legislative-monitors.ts).

O backend deriva o tenant do perfil persistido do UID autenticado. Toda operação resolve novamente os grants e exige o guard de governança pronto. Não há `tenantId`, papel, autor ou privilégio delegável no payload. Administrador de plataforma não contorna grants locais. Leitura usa `legislativo.proposicoes.read`; gravação de minuta usa `legislativo.minutas.write`; gestão e execução de monitor usam `legislativo.monitores.manage`.

Esta entrega cobre minutas internas e consultas de monitores por tema. Produção oficial por autoria, relatoria, comissão e fase não é inferida de pesquisa temática. A leitura oficial de produção e o agendamento de monitores estão implementados localmente. Relatoria da Câmara sem rota documentada equivalente, frontend, ativação e homologação permanecem pendentes. Não há protocolo oficial, envio de projeto ou disparo de e-mail/WhatsApp neste contrato.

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

`researchId` pode referenciar somente pesquisa salva no próprio tenant. Cada um dos até 30 `evidenceIds` precisa existir nela. O cliente não fornece documentos externos para substituir essa verificação. A ligação é uma referência da minuta, sem afirmar que a proposta foi publicada. O DTO sempre identifica `kind:INTERNAL_DRAFT`, `officialProtocol:null` e sua ressalva.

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

Cada execução conserva fontes, limites, instante da consulta e evidência bruta capturada antes da normalização: URL, SHA-256, instante e partes em base64 UTF-8. O limite é de 2 MiB por resposta e 3 MiB de evidência bruta por execução; excedê-lo falha a execução sem sobrescrever confirmação anterior. Os registros observados e eventos indicam a execução de evidência correspondente. Os eventos são internos, sem estado global de leitura e sem transporte externo; eventual entrega por canal exigirá seu contrato e autorização próprios.

## Agendamento e fila

Salvar um monitor habilitado cria ou atualiza `legislativeSchedules/{monitorId}` sob o tenant. O assessor que salva a configuração é o operador responsável pela coleta agendada. Uma configuração anterior sem documento de agenda continua acessível por chamada explícita e é mostrada como `unconfigured`; salvar a configuração habilitada cria sua agenda. Habilitar um monitor não habilita globalmente a família C06.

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

`mandatoLegislative/{tenant}` contém `drafts/{draftId}`, suas `versions`, `monitors/{monitorId}`, seus `records`, `events` e `runs`, `legislativeSchedules`, `productionQueries` e suas capturas, além de `operators/{uid}/operations/{operationId}` e `audit`. Partes brutas pertencem à execução do monitor. Acesso direto à árvore e a `mandatoLegislativeJobs` é negado recursivamente no Firestore, inclusive para administradores. Auditoria de minutas não copia o texto privado.

A Callable desativada rejeita chamadas antes de acesso operacional. Não há migração ou ativação implícita. Campos desconhecidos, inclusive sinais de protocolo externo, são rejeitados. Erros de grant são `permission-denied`, ausência de autenticação é `unauthenticated`, configuração/governança indisponível é `failed-precondition`, disputa de revisão/idempotência é `aborted` e dependências indisponíveis são `unavailable`.

## Verificação

[mandato-legislative.integration.cjs](../../functions/test/mandato-legislative.integration.cjs) usa Firestore emulado, dados sintéticos e fontes simuladas para verificar isolamento, grants, revisões, concorrência, versões imutáveis, recibos privados, referências do tenant, paginação, baseline, cobertura parcial, A→B→A, limite de fonte, revogação, mudança de configuração e retomada de lease. A suíte de pesquisa legada protege busca/análise e erros das fontes. Nenhum desses testes confirma protocolo ou entrega externa.


A adoção visual de RF-19 é descrita na [primeira superfície de produção legislativa C06](mandato-prime-legislative-design.md), com prévia sintética e sem ativação do backend.

A versão de autorização pode ser C02 v1 ou v2 sem mudar o envelope funcional deste contrato. Resolução, revalidação e limites de convergência seguem a [fronteira operacional C02](mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2). Os gates continuam independentes e desativados.
