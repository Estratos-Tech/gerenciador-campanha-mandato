# Modelo de domínio

O estado de Emendas inclui `unreadCounts` (`amendments`, `programs`, `total`) para os registros com leitura explícita `read=false` nos escopos ativos autorizados. Esses totais não dependem do tamanho dos arrays recentes retornados. A leitura paginada mantém o grão de uma notificação por ID; contrato e limites no [Módulo Emendas](modules/amendments.md).

## Vocabulário central

| Termo | Definição |
| --- | --- |
| Tenant / cliente | unidade de isolamento de dados e configuração; identificada por `tenantId` |
| Usuário | conta autenticada com perfil em `users/{uid}` |
| Administrador de plataforma | operador autorizado a administrar múltiplos tenants |
| Administrador do cliente | administrador limitado ao próprio tenant |
| Líder | usuário de campanha limitado à própria árvore de origem |
| Origem | canal, líder ou ação que originou um cadastro |
| Pessoa / apoiador | cadastro vinculado a origem, tenant e jornada de campanha |
| Mandato | modo do tenant voltado a dados parlamentares, território e fontes públicas |
| Evidência oficial | registro obtido de uma fonte governamental identificada; pode ser parcial |

Os tipos compartilhados de frontend ficam em `lib/campaign-types.ts`. Tipos locais de backend podem ser mais restritos e devem validar entrada em tempo de execução.

## Núcleo de plataforma

| Coleção | Identidade e uso | Acesso principal |
| --- | --- | --- |
| `tenants` | cliente, status, modo, marca e identidade eleitoral/parlamentar | leitura do próprio tenant; escrita de plataforma |
| `users` | perfil, papel, escopo, vínculo com tenant e líder | leitura controlada; escrita pelo backend |
| `auditLogs` | eventos administrativos e operacionais | plataforma ou administrador do tenant |

Estados de tenant: `active`, `paused` e `onboarding`. Tenant pausado não deve continuar oferecendo acesso operacional normal.

## Campanha e mobilização

| Coleção | Conteúdo |
| --- | --- |
| `sources` | origens, líderes, administradores e canais de aquisição |
| `people` | apoiadores/eleitores e vínculo com a árvore de origem |
| `groups` | grupos de mobilização e capacidade |
| `engagements` | jornada de mensagens, enquete e anotações |
| `events` | agenda privada e mobilizações |
| `communityNotes` | anotações territoriais/comunitárias |

Uma pessoa pertence a um tenant, possui uma origem e pode carregar `rootLeaderId`, `parentId` e `ancestorIds`. Esses campos sustentam a visibilidade por árvore; não são apenas metadados de interface.

## Financeiro

| Coleção | Conteúdo |
| --- | --- |
| `campaignExpenses` | despesas, fornecedor, valores, fases e situação |
| `fuelEntries` | lançamentos de combustível |
| `campaignVehicles` | veículos vinculados à operação |
| `financeSettings` | parâmetros financeiros do tenant |
| `financeContractors` | prestadores e contratos usados pelo financeiro |
| `financeDuplicateReviews` | revisão de possíveis duplicidades |
| `bbBankConfigurations` | configuração bancária cifrada; backend apenas |
| `bbPixProductionBatches` | lotes de produção; backend apenas |
| `bbPixProductionExpenseClaims` | trava/vínculo de despesas em lote |

Os estados financeiros têm significados distintos. Situação da despesa, situação do lote, resposta bancária e comprovação de crédito não devem ser condensadas em um único booleano.

## Mandato e fontes públicas

O tenant contém a identidade parlamentar ou eleitoral que limita consultas. Resultados históricos públicos ficam em arquivos estáticos sob `public/data/mandate-history/` e são carregados por ano e território. Emendas e pesquisa legislativa usam coleções privadas, entre elas `amendmentMonitors` e `legislativeResearchClients` com subcoleções próprias. O monitor de emendas mantém também snapshots de programas do Transferegov e alertas deduplicados em `programNotifications`, sempre limitados à UF resolvida no cadastro do tenant. A baseline de programas é criada e renovada automaticamente ao acessar o painel, sem exigir configuração de credenciais, e contém todos os registros com prazo aberto ou próximo do encerramento; registros futuros e encerrados não fazem parte da baseline corrente. Snapshots de fontes setoriais registram os códigos que já estabeleceram baseline, cobertura parcial e motivos normalizados de falha por emenda; o último resultado conhecido é preservado quando apenas parte da fonte pode ser atualizada.

O snapshot de fonte `investsus-fns` conserva o identificador legado e inclui `connectorVersion=fns-public-proposals-v1`. O campo opcional `retryAfterAt` (`Timestamp` ou `null`) guarda a pausa de HTTP 429 para as próximas atualizações do mesmo escopo. A substituição inicial arquiva o snapshot autenticado anterior em `amendmentMonitors/{tenantId}/sources/{sourceId}/legacySnapshots/investsus-token-v1`, sem alterar os IDs das linhas históricas; durante falha parcial, as linhas legadas dos códigos não atualizados continuam ativas e marcadas como evidência anterior. Novas linhas têm ID estável por CNPJ/proposta/emenda, etapa de proposta, valor indicado e cobertura parcial; campos e semântica estão em [Integrações — FNS](integrations.md#fns-coleta-do-portal-público). Evidências públicas brutas usam a estrutura privada já existente de `rawPayloads` e `parts`, com URL, hash e `capturedAt`; não são credenciais.

Consultas de beneficiários por CNPJ são persistidas em `complianceCnpjQueries` como histórico imutável e em `complianceCnpjLatest` como último retrato por tenant/CNPJ. Ambos preservam resultado normalizado, payload da fonte, autor e proveniência; credenciais nunca são persistidas.

A visão de busca em `amendmentMonitors/{tenantId}/scopes/{scopeHash}` contém subcoleções `amendments` (uma emenda por documento, com versões por hash) e `sources` (cobertura e linhas normalizadas). O hash usa versão do esquema, ano e código oficial do autor; o tenant está no caminho. O navegador acessa a visão somente pela callable autorizada, conforme o [ADR 010](adr/ADR-010-visao-materializada-emendas.md).

`amendmentMonitors/{tenantId}/trackedAmendments/{amendmentCode}` guarda apenas o planejamento interno da equipe: ativação, exercício, código do autor, etapa de revisão (`queue`, `reviewing`, `waiting` ou `reviewed`), prioridade, responsável informado, próxima revisão, contagem e prévia da última anotação. O campo `revision` permite detectar edições concorrentes; registros anteriores sem etapa ou revisão são lidos como `queue` e revisão zero. `history/{revision}` preserva mudanças de acompanhamento, etapa e planejamento com autoria. `operations/{operationId}` guarda recibos de idempotência. `notes/{noteId}` guarda texto, autor, horário, revisão e exclusão lógica; `revisions/{revision}` registra edições e exclusões, e `operations/{operationId}` seus recibos. Esses documentos não copiam valores financeiros nem alteram a visão materializada; a lista resolve o contexto oficial atual por exercício, autor e código da emenda. Acesso somente pela Callable autorizada, conforme o [Módulo Emendas](modules/amendments.md).

O documento `amendmentMonitors/{tenantId}` também mantém `refreshProgress` para exibir a etapa da atualização sem expor evidências brutas. `connectionTests/siop` guarda somente o próximo horário permitido para a sondagem SIOP, sem credenciais ou respostas do provedor.

### Cache de notícias na web

`mandateWebNewsCache/{tenantId}/queries/{queryHash}` é privado do backend, acessível somente pela callable autorizada. O SHA-256 usa versão do esquema, tenant, nome normalizado (NFC, espaços consolidados e minúsculas), identificador oficial `id`, `source`, datas inclusivas e consulta normalizada. Datas e identidade são validadas antes de calcular a chave ou acessar documentos. Campos:

- `version`, `tenantId`, `identity`, `period`, `query`: escopo persistido;
- `owner` e `leaseUntil` (`Timestamp`): propriedade temporária do processamento; token não integra a resposta pública;
- `result`: até 100 metadados normalizados, contagem, fonte, URL do feed, consulta, período, limites de cobertura e instante ISO; nunca RSS bruto, descrições ou artigos;
- `checkedAt` e `nextRefreshAt` (`Timestamp`): instantes do último sucesso e fim de sua janela. São serializados como ISO na callable, com `fromCache` e `stale=false` na resposta.

Não existe TTL de exclusão nem limpeza agendada nesta etapa. Expiração de frescor não apaga o último sucesso: ele pode permanecer para nova tentativa, mas não é servido como atual. Novas pesquisas/identidades geram documentos distintos, sem migração ou reaproveitamento cruzado. O resultado tem orçamento máximo de 800.000 bytes UTF-8 serializados, reservando margem para estrutura Firestore; exceder gera erro sem truncar nem renovar sucesso anterior. Política de reutilização, leases e falhas: [Módulo Mandato](modules/mandate.md#notícias-na-web--cache-e-cooldown-passos-1-a-4).

## Comunicação e mobilização especializada

`mandateAlertTenants/{tenantId}` contém `sources/{camara|senado|stf|news}` com identidade, baseline, cobertura e último sucesso; `events/{eventHash}` com fonte, data de publicação, URL, evidência e o campo legado de leitura; e `preferences/{uid}` com opções legadas de e-mail. `mandateAlertJobs` guarda a posição de leitura e o lease de cada tenant/fonte/dia. `alertDeliveryOutbox/{hash}` registra a intenção de entrega por tenant, tipo e evento; `alertDeliveryTenants/{tenantId}/recipients/{email_uid|whatsapp_contactId}` registra opções e início da inscrição. `mandateAlertOutbox` permanece apenas para drenar intenções anteriores. `mandateAlertEmailJobs` e `whatsappAssistantJobs` continuam com IDs determinísticos e estado por canal. Todas são coleções privadas do backend, bloqueadas nas regras; o navegador acessa apenas as Callables autorizadas. O cache `mandateWebNewsCache` continua separado da lista de eventos. Veja o [ADR 018](adr/ADR-018-preferencias-e-entregas-de-alertas.md).

Em desenvolvimento local, `alertDeliveryTenants/{tenantId}/testUsers/{uid}/events/{testId}` registra notificações de teste marcadas como tal, com estado separado para e-mail e WhatsApp e leitura individual. Esses registros não são eventos oficiais nem alimentam os indicadores dos monitores.

Os recibos em `alertReadTenants/{tenantId}/users/{uid}/kinds/{kind}/items/{eventId}` registram a leitura individual dos eventos de Emendas (`amendments`), Programas (`programs`) e Comunicação/Notícias (`mandate`). `scope` guarda o escopo autorizado no momento da leitura e `readAt` a data da ação. Os eventos de origem permanecem compartilhados; `read=true` legado continua como estado lido, sem autoria recuperável. Veja o [ADR 017](adr/ADR-017-leitura-individual-de-alertas.md).

Coleções como `assistant_notifications`, `communication_campaigns`, `whatsappAssistantJobs`, `music_event_candidates`, `music_venues`, `music_monitor_runs`, `sunday_mass_schedules` e `weekday_mass_schedules` armazenam filas, resultados e configurações. Configurações privadas do assistente e de integrações não devem ter leitura direta pelo navegador.

## Estratégia e analytics

`campaignAiProfiles` armazena contexto estratégico do candidato, `campaignStrategies` mantém planos e conversas vinculados ao tenant, e as coleções `instagramConnections`, `instagramFollowerSnapshots` e `instagramStoryMedia` sustentam conexão e métricas do Instagram. Tokens e segredos OAuth não fazem parte do modelo público.

## Regras de modelagem

- Todo documento operacional de cliente deve conter `tenantId`, salvo quando o caminho do documento já é a fronteira exclusiva e o backend a valida explicitamente.
- Criação e atualização devem impedir troca de tenant.
- IDs ou nomes fornecidos pelo navegador não substituem a identidade do perfil autenticado.
- Campos derivados usados em autorização, como `rootLeaderId`, exigem validação no backend.
- Segredos e credenciais devem ser cifrados ou mantidos no Secret Manager, nunca em tipos públicos ou logs.
- Snapshots públicos devem conter somente os campos necessários à funcionalidade.

Consulte [Modelo de segurança](security-model.md) para a matriz de acesso e [Módulo Financeiro](modules/finance.md) para estados de pagamento.

## Credenciais de integrações

`integrationCredentials/{NAME}` armazena somente envelopes cifrados de tokens globais HML, com escopo, projeto, revisão e ativação explícitos. É uma coleção privada, sem acesso direto pelo navegador. Cadastros cifrados por tenant permanecem nos caminhos existentes. Esquema, AAD, lista de nomes e proveniência têm fonte normativa em [Integrações](integrations.md#credenciais-no-firestore-remoto-de-homologação).


## Proveniência da coleta pública de emendas

Sob a fronteira `amendmentMonitors/{tenantId}`, fontes mantêm versão do conector, versões oficiais dos arquivos, posição publicada, tentativa, sucesso e revisão de conteúdo. Linhas mantêm primeira observação e distinguem CNPJ de indicação de favorecido de execução. Essas propriedades não autorizam consulta de outro tenant ou parlamentar. A semântica e a atualização estão no [ADR 015](adr/ADR-015-emendas-fontes-publicas.md).


Linhas operacionais de emendas distinguem `proposalId` (ID interno), `proposalNumber` (número público vinculado), `instrumentId`, `operationKind` e `dateKind`. `amendmentAttributedAmount` guarda somente a parcela oficial atribuída à emenda; `amount` pode ser global, conforme a fonte e a etapa. `proposalPublishedPaid` e `proposalPublishedCommitted` são agregados da proposta FNS e nunca alimentam Pago/Empenhado da emenda. Papéis de recebedor da proposta, recebedor do instrumento e beneficiário do plano são distintos de indicação e execução. Regras de apresentação e deduplicação: [Cards operacionais](modules/amendments.md#cards-operacionais-e-reconciliação).

## Perfil empresarial complementar em Emendas

`amendmentMonitors/{tenantId}/companyProfiles/{cnpj}` guarda o cadastro obtido do CNPJ.biz ou da contingência Minha Receita, sua fonte, status da última tentativa, versão do adapter e horário de consulta. Perfil válido fica fresco por sete dias; falha recente por uma hora, com retrato válido anterior marcado como desatualizado por até 30 dias. A identidade da empresa é o CNPJ exato; vínculos com emendas não são gravados nesse documento, pois vêm da visão materializada do exercício e autor autorizados. O nome empresarial complementar não substitui `beneficiary` publicado nas linhas de evidência.
