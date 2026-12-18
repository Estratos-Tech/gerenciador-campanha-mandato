# Integração do Next.js com o backend Firebase

Este mapa relaciona as 11 famílias de API e os 28 caminhos da exportação Stitch aos contratos do backend. Use [a matriz de permissões](mandato-prime-permission-matrix.md) e o retorno de `mandatoTeam.getNavigationContext` v2 para decidir quais destinos e ações apresentar. Os exemplos de rota são referência de integração e compatibilidade. A publicação do Next.js está configurada somente para HML no [ADR 064](../adr/ADR-064-nextjs-hosting-cloud-run-hml.md); a publicação de produção permanece pendente.

## Transporte e sessão

Uma conta com e-mail pendente de confirmação pode entrar em `/entrar` com sua senha e acessar um gabinete já autorizado. Na página de convite, **Continuar com a conta conectada** abre a entrada institucional. Para uma conta já autenticada com confirmação pendente, **Definir nova senha** atualiza a identidade Auth existente pela sessão atual. Uma sessão antiga pode exigir nova autenticação para essa alteração. Aceitar o convite e exercer a administração global via IAM exigem confirmação do endereço. [Cadastro pelo convidado](../adr/ADR-026-cadastro-auth-pelo-convidado.md) · [Administração IAM](../adr/ADR-041-superadmin-iam.md)

- Após iniciar ou restaurar a sessão Firebase Auth, consulte `getMandatoAccess`. No gabinete com política C02 v2, use `mandatoTeam` com `version:2` e `action:'getNavigationContext'`. Sessão e permissões pertencem ao usuário e ao gabinete ativos. Revalide ao trocar de gabinete ou após negação, e descarte dados privados do contexto anterior. [Acesso](mandato-prime-access-contract.md) · [Governança](mandato-prime-governance-contract.md)
- Envie as operações privadas pelo SDK de Firebase Functions em `southamerica-east1`, sem App Check, conforme o [ADR 048](../adr/ADR-048-desativacao-app-check.md). Use o envelope de cada família. As ações de Emendas usam `tenantId` conferido no servidor. Revisão, `operationId` e recibo seguem o contrato de cada escrita.
- Em conflito, releia o recurso antes de uma nova alteração. Em timeout com resultado incerto, consulte o recibo previsto pela família antes de repetir a operação. Preserve a distinção entre lista vazia, dados parciais, falta de autorização e falha externa.

## Rotas e ações

| API e telas da exportação | Rota ou ponto de entrada no projeto | Operações para ligar |
| --- | --- | --- |
| **Eventos e Campo** · `/api/eventos` (`GET`) · `/agenda-eventos`, `/detalhe-evento` | `/eventos` e `/eventos/detalhe?event=<eventId>` | `mandatoEvents.listEvents` e `getEvent`. A Agenda Oficial `/agenda` pertence a outro contrato. |
| `/api/eventos` (`POST`, `PATCH`) · `/cadastro-evento`, `/anotacoes-evento` | Modal **Novo evento** em `/eventos`. Edição e campos administrativos no fluxo do detalhe. | `mandatoEvents.saveEvent` recebe `eventId` UUID e `expectedRevision:0` na criação. Na edição, envie a revisão carregada. Anotações livres, compromissos e histórico de notas precisam de contrato próprio. |
| `/api/eventos` e `/api/portaria/checkin` (`GET`, `POST`) · `/modo-recepcao`, `/portaria` | `/eventos/portaria`, com evento selecionado. A recepção de lideranças fica em `/recepcao`. | `mandatoEvents.listRegistrations` e `checkIn`. Se a tela mostra contagens, carregue `getEvent`. A recepção C07 usa `mandatoPolitical.listReception` e `createAttendance`. |
| `/api/portaria/checkin` (`GET`, `POST`) · `/inscricao-publica` | `/eventos/inscricao?convite=<token>`. A gestão posterior usa `?gestao=<token>`. | `mandatoEvents.getPublicEvent` e `registerPublic`, com `registrationId` e consentimentos versionados. O registro de presença é uma ação interna da Portaria. |
| **Lideranças e Comunicação** · `/api/liderancas` (`GET`, `POST`, `PATCH`) · `/liderancas`, `/liderancas/[id]`, `/cadastro-lideranca` | `/liderancas`, `/liderancas/:id` e `/liderancas/nova` | `mandatoPolitical.listLeaders`, `getLeader`, `createLeader` e `saveLeader`. Contatos têm ação e autorização próprias em `getLeaderContacts`. |
| `/api/comunicacao/campanhas` (`GET`, `POST`) · `/comunicacao-segmentada` | `/eventos/comunicacao` e `/eventos/pesquisas`. | Equivalência parcial. Use `mandatoEvents` para eventos/inscritos, `mandatoEventNotices` para preparar, consultar e cancelar avisos, e `mandatoFeedback` para formulários. Campanhas segmentadas, histórico de envios e disparo dependem de contrato e transporte. O retorno de aviso preparado traz `transport:'not_configured'`. |
| **Emendas e Programas** · `/api/emendas` (`GET`) · `/emendas`, `/emendas/[id]`, `/emendas-rp` | `/emendas`, `/emendas/consulta` e dossiê contextual na Consulta. O RP é um filtro da Consulta. | `manageAmendments.unifiedSearch` e `unifiedDetails` para o fluxo individual, `collectiveSnapshot` para ler retratos dos demais RPs suportados e `collectiveDocuments` para seus documentos. O dossiê usa exercício e código oficial. A URL `/emendas/:id` exigiria montagem própria para abrir o mesmo dossiê. |
| `/api/emendas` (`GET`, `POST`, `PATCH`) · `/kanban`, `/registros-manuais` | `/emendas/acompanhamento`. Registros internos ficam no item acompanhado. | `manageAmendments.trackedPage`, `trackedSummary`, `dossierTracking`, `trackAmendment`, `updateTrackedAmendment`, `moveTrackedAmendment` e ações `*TrackedNote`. Ações de escrita alteram acompanhamento e notas internas. Um catálogo transversal de Registros Manuais precisa de contrato de consulta. |
| `/api/programas` (`GET`) · `/programas`, `/alertas-programas`, `/beneficiarios` | `/emendas/programas`, `/emendas/alertas-programas` e `/emendas/beneficiarios` | `manageAmendments.programs`, `programAlerts`, `programDetails` e `beneficiaryProfile`. Beneficiário é consultado por CNPJ e exercício. Marcar um alerta como lido usa a ação explícita `markNotificationRead`. |
| **Legislativo e Território** · `/api/legislativo` (`GET`, `POST`) · `/producao-legislativa`, `/cadastro-proposicao`, `/monitoramento-legislativo` | `/legislativo/producao`, `/legislativo/minutas` e `/legislativo/monitores` | `mandatoLegislative.getProduction`; `listDrafts`, `getDraft` e `saveDraft` para proposição interna; `listMonitors`, `getMonitor`, `listMonitorEvents`, `saveMonitor` e `runMonitor` para monitoramento. Protocolo oficial de proposição depende de integração própria. |
| `/api/legislativo` (`GET`) · `/posicao-camara` | `/emendas/posicao`, em Orçamento. | `manageAmendments.housePosition({year})` calcula o comparativo de execução de emendas. |
| `/api/territorio/mapa` (`GET`) · `/mapa-territorial`, `/resumo-territorial-discurso` | `/mapa-territorial` para mapa e representantes. `/relatorios/territorial` é o destino proposto para o resumo. | No Mapa, `mandatePublicData` com `action:'politicians'`, arquivos históricos TSE e malhas IBGE/DF. No Resumo, `mandatoBriefs.getBrief` com `config.kind:'territorial'`, exercícios e UF explícitos. Cada tela tem seu grant. |
| **Governança, Onboarding e IA** · `/api/onboarding` (`GET`, `POST`) · `/onboarding-mandato` | `/ativar-mandato` | `mandatoDeploymentActivation.inspect`, `accept` e `resume` para o convite C10, ou `mandatoActivation` para o convite anterior. `mandatoOnboarding.get`, `save` e `complete` conduzem a configuração autorizada depois da ativação do acesso. |
| `/api/superadmin` (`GET`, `POST`, `PATCH`) · `/superadmin-console` | `/administracao-plataforma` e subrotas `/planos`, `/faturamento` e `/suporte` | `mandatoPlatform` para gabinetes, convites C02 e suporte. `mandatoPlatformBilling` para implantação C10, planos, faturamento e alterações correspondentes. Use ações específicas, revisão e recibos conforme o [contrato de Plataforma](mandato-prime-platform-billing-contract.md). |
| `/api/ai/coach` (`POST`) · `/ai-coach`, `/resumo-territorial-discurso` | `/coach` é o destino catalogado pela política C02. | `mandatoCoach.generate` e `inspect` para priorizar perguntas de conferência. `mandatoBriefs.getBrief` fornece o material factual territorial. Geração de discurso livre continua pendente de contrato. |

### Fluxos complementares

| Rotas | Serviço e ponto de integração |
| --- | --- |
| `/agenda` | Agenda Oficial e mobilização têm contratos C02 próprios em `mandatoOfficialAgenda` e `mandatoOfficialAgendaMobilization`. Integração depende de auditoria do legado, índices, gates e permissões de agenda. [Agenda](stitch-agenda-oficial-api-v1.md) · [Mobilização](stitch-agenda-mobilizacao-api-v1.md) |
| `/financeiro`, `/pagamentos`, `/reembolsos` | O financeiro C02 tem núcleo local e guarda de autorização. Confirme a disponibilidade de transporte antes de integrar. Pagamentos BB e reembolsos têm operações legadas com controles próprios. [Financeiro C02](stitch-financeiro-api-v1.md) · [Mapa financeiro](stitch-financeiro-transicao-c02.md) |
| `/propostas`, `/resultados-2026`, `/meu-resultado`, `/pesquisa-legislativa`, `/comunicacao`, `/alertas` | Planos eleitorais usam `mandatoElectoralPlans`. Pesquisa usa `mandatoLegislativeResearch`. Notícias e central de alertas têm fontes e permissões próprias. Preserve estados de fonte e cobertura dos resultados. [Contratos e compatibilidade](stitch-resultados-noticias-transicao-c02.md) |
| `/estrategias`, `/estrategias/nova`, `/estrategias/:id` | O frontend usa `namespace:'strategy'` em `bootstrapAdmin`, com autorização por ação e navegação no App Router. [Estratégia](../modules/strategy.md) |
| `/emendas/assistente` | Chat factual C11 usa `mandatoAiChat`, com autorização independente do Coach C09. [Chat C11](mandato-ai-chat-contract.md) · [Briefing e Coach C09](mandato-prime-briefs-contract.md) |

### Endereços públicos e integrações a preservar

| Caminho | Compatibilidade |
| --- | --- |
| `/ativar-mandato` | Preserve o parâmetro de convite, o fragmento e a família de ativação usada pelo link. O fragmento pode levar o destinatário e precisa ser lido no navegador. [Ativação](mandato-prime-access-contract.md) · [Fragmento do convite](../adr/ADR-028-email-no-fragmento-do-convite.md) |
| `/eventos/inscricao?convite=…` e `?gestao=…` | Convite público e capacidade de gestão têm finalidades distintas. Preservar também formulários públicos em `/eventos/avaliacao` e `/eventos/pesquisa`, com seus tokens e operações de retirada. [Eventos e formulários](mandato-prime-events-contract.md) |
| `/captacao/:token` | A captação C07 usa capacidade própria emitida pelo assessor. [Lideranças e captação](mandato-prime-political-contract.md) |
| `/a/:slug`, `/grupo/:personId/:token`, `/completar` e `/completar/:personId/:token` | Preserve links de convite, acesso a grupos e conclusão de cadastro da campanha. `/completar` também aceita o recorte `tenant` usado pelos links já emitidos. [Campanha](../modules/campaign.md) |
| `/politica-de-privacidade`, `/exclusao-de-dados`, `/assessor-privacidade.html` e `/assessor-exclusao-dados.html` | Preserve as URLs públicas e use os textos arquivados como referência na migração. |
| `/integrations/contracts-finance` | O Firebase Hosting publicado encaminha o caminho a `syncCompletedContractToFinance` em `southamerica-east1`. Preserve a URL e a validação da origem ao trocar a hospedagem. [Linhagem de contratos](../data-lineage.md) |

### Acesso direto e dados públicos

O frontend retirado lia documentos de `tenants` e `financeSettings`, membros de `users`, e coleções de `sources`, `people`, `groups`, `engagements`, `events`, `communityNotes`, `campaignExpenses`, `fuelEntries`, `campaignVehicles`, `financeContractors` e `financeDuplicateReviews`. Alguns fluxos também escreviam direto em coleções permitidas. Verifique operações e consultas em [Firestore Rules](../../firestore.rules) antes de reintroduzi-las. Reuse as Callables onde existe contrato. A parametrização por tenant do cliente não concede autorização.

O acervo eleitoral e geográfico foi guardado no backup local da retirada, junto dos geradores. A integração local de `/mapa-territorial` serve os snapshots públicos TSE sob demanda pelo Next.js e reutiliza as malhas do backup e do IBGE. A [linhagem](../data-lineage.md#4-arquivos-e-catálogos-materializados) registra a proveniência conhecida e a pendência de fonte, versão e licença das malhas locais antes de publicação. Documentos e mídias controlados continuam sujeitos às [regras de Storage](../../storage.rules).

## Aceite da integração

Valide sessão, negação e revogação por tenant, links públicos já emitidos, recarga em URL direta, permissões por ação e estados de falha. Nas operações de escrita, confira conflito de revisão e repetição idempotente. Para o acervo e os fatos financeiros, confira data, origem e cobertura. Campanhas com disparo, notas livres de evento, consulta transversal de Registros Manuais e geração de discurso ainda dependem de contrato.

[Arquitetura](../architecture.md) · [Navegação e permissões](../frontend-navigation.md) · [Operação](../operations.md)


### Central de Alertas e atalhos

A Central `/alertas` usa a união das origens autorizadas, com navegação superior e contagens individuais. Não tem atalho no menu lateral, móvel ou catálogo: a entrada é o sininho e seu botão “Ver todos”. `/alertas-execucao` e `/alertas-programas` continuam válidas sem atalhos nesses menus. A Central aceita contas somente de Notícias e superadmins sem gabinete para Entregas. Autorizações e contratos: [Central e saúde de entregas](delivery-health-contract.md).
