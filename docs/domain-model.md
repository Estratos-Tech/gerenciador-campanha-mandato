# Modelo de domínio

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
| `integrationCredentials/GEMINI_API_KEY` | configuração global cifrada do Gemini, somente no projeto HML explícito | leitura exclusiva do backend do Assistente; sem escrita neste fluxo e sem acesso direto do navegador; [contrato](chat-leitura-contrato-local.md#configuração-gemini-por-ambiente) |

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

O tenant contém a identidade parlamentar ou eleitoral que limita consultas. Resultados históricos públicos ficam em arquivos estáticos sob `public/data/mandate-history/` e são carregados por ano e território. Emendas usam coleções privadas como `amendmentMonitors`. A pesquisa temática atual usa sessões em RAM; `legislativeResearchClients` é uma estrutura histórica, sem novas gravações pelas consultas da área do candidato/mandato (ADR 012). O monitor de emendas mantém também snapshots de programas do Transferegov e alertas deduplicados em `programNotifications`, sempre limitados à UF resolvida no cadastro do tenant. A baseline de programas é criada e renovada automaticamente ao acessar o painel, sem exigir configuração de credenciais, e contém todos os registros com prazo aberto ou próximo do encerramento; registros futuros e encerrados não fazem parte da baseline corrente. Snapshots de fontes setoriais registram os códigos que já estabeleceram baseline, cobertura parcial e motivos normalizados de falha por emenda; o último resultado conhecido é preservado quando apenas parte da fonte pode ser atualizada.

Consultas de beneficiários por CNPJ são persistidas em `complianceCnpjQueries` como histórico imutável e em `complianceCnpjLatest` como último retrato por tenant/CNPJ. Ambos preservam resultado normalizado, payload da fonte, autor e proveniência; credenciais nunca são persistidas.

A visão de busca em `amendmentMonitors/{tenantId}/scopes/{scopeHash}` contém subcoleções `amendments` (uma emenda por documento, com versões por hash) e `sources` (cobertura e linhas normalizadas). O hash usa versão do esquema, ano e código oficial do autor; o tenant está no caminho. O navegador acessa a visão somente pela callable autorizada, conforme o [ADR 010](adr/ADR-010-visao-materializada-emendas.md).

### Cache de notícias na web

> Estrutura legada, sem leitura ou escrita pelas consultas atuais. O [ADR 012](adr/ADR-012-consultas-tematicas-efemeras.md) substitui a reutilização persistente deste fluxo. Os detalhes abaixo são histórico técnico.

`mandateWebNewsCache/{tenantId}/queries/{queryHash}` é privado do backend, acessível somente pela callable autorizada. O SHA-256 usa versão do esquema, tenant, nome normalizado (NFC, espaços consolidados e minúsculas), identificador oficial `id`, `source`, datas inclusivas e consulta normalizada. Datas e identidade são validadas antes de calcular a chave ou acessar documentos. Campos:

- `version`, `tenantId`, `identity`, `period`, `query`: escopo persistido;
- `owner` e `leaseUntil` (`Timestamp`): propriedade temporária do processamento; token não integra a resposta pública;
- `result`: até 100 metadados normalizados, contagem, fonte, URL do feed, consulta, período, limites de cobertura e instante ISO; nunca RSS bruto, descrições ou artigos;
- `checkedAt` e `nextRefreshAt` (`Timestamp`): instantes do último sucesso e fim de sua janela. São serializados como ISO na callable, com `fromCache` e `stale=false` na resposta.

Não existe TTL de exclusão nem limpeza agendada nesta etapa. Expiração de frescor não apaga o último sucesso: ele pode permanecer para nova tentativa, mas não é servido como atual. Novas pesquisas/identidades geram documentos distintos, sem migração ou reaproveitamento cruzado. O resultado tem orçamento máximo de 800.000 bytes UTF-8 serializados, reservando margem para estrutura Firestore; exceder gera erro sem truncar nem renovar sucesso anterior. Política de reutilização, leases e falhas: [Módulo Mandato](modules/mandate.md#notícias-na-web--cache-e-cooldown-passos-1-a-4).

### Monitor legislativo e boletins

> Histórico de estruturas legadas: substituídas no fluxo temático pelo [ADR 012](adr/ADR-012-consultas-tematicas-efemeras.md). As consultas atuais não escrevem nessas coleções nem executam monitor ou boletins. Os dados históricos existentes não foram removidos.

| Caminho | Conteúdo |
| --- | --- |
| `legislativeMonitors/{tenantId}/config/current` | termos, UFs, ativação e revisão de interesses |
| `legislativeMonitors/{tenantId}/sources/{sourceId}` | linha de base, cursor, cobertura e último resultado |
| `legislativeMonitors/{tenantId}/sources/{sourceId}/documentEvidence/{documentId}` | metadados e caminho privado de catálogo, página ou anexo oficial; documento-fonte não é ocorrência |
| `legislativeMonitors/{tenantId}/observations/{eventId}` | observações oficiais com proveniência e termos correspondentes |
| `legislativeMonitors/{tenantId}/occurrences/{eventId}` | novidades elegíveis após a linha de base |
| `legislativeMonitors/{tenantId}/deliveries/{deliveryId}` | fila por destinatário e ocorrência |
| `legislativeMonitors/{tenantId}/runs/{runId}` | cobertura e revisão da execução |
| `mandateBulletinRuns/{tenantId}/windows/{windowKey}/recipients/{recipientHash}` | execução do boletim por horário e destinatário |
| `mandateBulletinDeliveries/{tenantId}/occurrences/{occurrenceHash}/recipients/{recipientHash}` | estado de envio e aceite do provedor |
| `mandateBulletinDeliveries/{tenantId}/occurrences/{occurrenceHash}/recipients/{recipientHash}/reconciliations/{auditId}` | comprovantes de conciliação com decisão, administrador e data, preservados entre tentativas |
| `legislative-monitors/{tenantId}/{sourceId}/{eventId}/` no Storage | evidências brutas e corpos maiores |

O identificador da ocorrência inclui fonte, matéria e evento. A entrega inclui também o destinatário. A linha de base pertence à revisão dos interesses. Regras de comportamento e limites ficam no [monitor temático](specs/emendas-e-pesquisa-legislativa.md#monitor-temático-de-fontes-oficiais), nas [integrações](integrations.md#fontes-do-monitor-legislativo) e no [contrato dos boletins](modules/communications.md#boletim-de-fontes-oficiais).

`sourceCheckpoint` é estado interno de retomada, separado da linha de base e de `lastSuccessAt`. Pode conter janela congelada, página, totais esperados e tarefas de detalhe/documento com progresso próprio. Concluir uma lista não apaga tarefas falhas. O armazenamento aceita a representação textual legada ou `gzip-v1:` com conteúdo gzip em base64url; o store codifica antes de gravar e decodifica antes de entregar ao adaptador. Os limites e a falha sem descarte estão documentados em [Integrações](integrations.md#fontes-do-monitor-legislativo). O navegador não interpreta esse estado.

Documentos-fonte preservam URL, captura, tipo, SHA-256, tamanho e metadados de edição/página. Os bytes ficam no Storage privado, separados das ocorrências. A evidência deve ser gravada antes das observações, alertas e checkpoint que a referenciam; falha de validação ou armazenamento interrompe esse avanço. O ID derivado do ato e o hash do corpo têm funções diferentes, conforme o contrato de identidade em [Integrações](integrations.md#fontes-federais-e-demais-casas-legislativas).

O instante de captura exige data civil válida e fuso explícito, com precisão até milissegundos; formatos ISO equivalentes são normalizados para UTC. Essa normalização não atribui hora de publicação ao ato. Arquivos ligados a uma proposição podem ter metadados próprios de anexação, sem virarem novas ocorrências: seu texto complementa o evento original com referências às respectivas provas.


## Sessões interativas de pesquisa por tema

`official-source-search.ts` mantém apenas consultas ativas por tenant e usuário, com filtros escolhidos pelo político, cursor opaco, resultados deduplicados e expiração. Ao encerrar ou cancelar, descarta os dados do servidor; a tela mantém os lotes recebidos somente em RAM até limpar ou sair, conforme o [ADR 013](adr/ADR-013-ciclo-efemero-e-acesso-tecnico.md). Não cria coleção de pesquisa ou alteração no monitor persistente. Limites e contrato: [Integrações](integrations.md#consulta-interativa-de-fontes-na-área-do-candidato).

`OfficialSourceDocument` representa um trecho com publicação e páginas verificáveis, sem comprovação suficiente para ser ato individual. Circula somente em `documentExcerpts` e em linhas de consulta `document-excerpt`. A identidade é documental e derivada; a data é a da publicação, sem criar uma data do ato. Não é `MonitorEvent`, ocorrência, entrega ou documento de evidência persistível do monitor legado.

## Comunicação e mobilização especializada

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
