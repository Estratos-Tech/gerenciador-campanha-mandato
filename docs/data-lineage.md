# Mapa de Fontes de Dados e Linhagem

No caminho Callable OpenAI preparado pelo [ADR 017](adr/ADR-017-openai-callable-assistente.md), a identidade Firebase recebida pela Callable resolve perfil/tenant/política antes de recuperar a configuração backend. Projeções autorizadas em RAM vão à Responses API e retornam como texto e evidências à SPA. A chave vem do Secret Manager do projeto conferido e não integra as ferramentas ou respostas. Publicação de branch não executa esse fluxo no ambiente remoto nem transporta a chave local.

Com a opção OpenAI do [ADR 015](adr/ADR-015-openai-previa-assistente.md), o mesmo fluxo local envia a pergunta e as projeções fictícias autorizadas à Responses API, em duas etapas sem histórico remoto de aplicação. A chave OpenAI vem de proteção local separada; somente metadados vão ao emulador. Não há importação HML, banco remoto, persistência de respostas no projeto ou fallback para outro provedor. Os controles e limites de retenção do provedor estão no [contrato local](chat-leitura-contrato-local.md#implementação-local--openai-na-prévia-isolada).

Na prévia isolada do [ADR 014](adr/ADR-014-previa-assistente-emuladores.md), o servidor cria somente fixtures conhecidas de Auth, perfil, tenant, política, agenda e metadados IA no projeto demo local. A tela autentica no Auth emulado e envia a pergunta ao mesmo motor do Assistente, que lê dados do Firestore emulado. Gemini real recebe apenas a pergunta e projeções fictícias autorizadas, com `store:false`; a chave vem da proteção local e não integra os registros ou respostas. A conversa fica na memória da tela e é removida ao limpar/trocar de gabinete. Não há importação HML, escrita remota ou exportação de documentos. Ensaios e limites ficam no [registro de validações](validation-log.md).

**Status:** reconstruído do código
**Versão:** 1.0
**Data da análise:** 2026-11-01

Este documento rastreia de onde os dados entram, onde são transformados ou persistidos e quais áreas da aplicação os consomem. Ele cobre fontes externas, Firebase, arquivos materializados, entradas humanas, webhooks e dados derivados.

## 1. Convenções

| Termo | Significado |
| --- | --- |
| Fonte primária | Sistema que produz o fato original, como TSE, Câmara ou Banco do Brasil. |
| Fonte intermediária | Persistência, snapshot ou catálogo derivado usado pela aplicação. |
| Ao vivo | Consultada durante a interação ou execução agendada. |
| Materializada | Copiada/transformada para arquivo ou Firestore antes do consumo. |
| Configurada | URL/credencial existe no código ou ambiente, mas isso não comprova consulta implementada. |
| Informativa | Link exibido ao usuário; não alimenta o estado da aplicação. |
| Derivada | Resultado calculado a partir de uma ou mais fontes. |

O caminho predominante é:

```mermaid
flowchart LR
  E[Fontes externas] --> A[Adaptadores em functions/src]
  H[Formulários, uploads e webhooks] --> A
  B[Scripts de construção] --> J[JSON/GeoJSON versionado]
  J --> UI[Frontend React]
  A --> F[(Firestore / Storage)]
  A --> C[Callables e endpoints]
  F --> C
  F --> UI
  C --> UI
  UI --> D[Visões, mapas, relatórios e exportações]
```

## 2. Fontes externas consultadas

### 2.1 Governo, parlamento e território

| ID | Fonte e dados | Entrada/adaptador | Transformação e persistência | Consumidores | Atualização e limites |
| --- | --- | --- | --- | --- | --- |
| EXT-01 | TSE Resultados (`resultados.tse.jus.br`): municípios, totalização, candidatos, votos, estatísticas e fotos | `lib/tse-results.ts`; `functions/src/mandate-public.ts`; `functions/src/mandate-content.ts`; `functions/src/instagram-analytics.ts` | Normalização em memória; cache de promises no navegador; foto em data URL com cache temporário no backend; parte dos resultados do DF também é materializada | `candidate-territory-dialog`, `election-results-view`, `parliamentarian-select`, `mandate-territory`, estratégia/IA | Ao vivo; URLs dependem de ciclo/código eleitoral hardcoded. Falha não é persistida de forma uniforme. |
| EXT-02 | Dados Abertos TSE/CDN (`cdn.tse.jus.br`, `dadosabertos.tse.jus.br`): candidatos, eleitos, votação por município/zona/seção, locais e propostas | Scripts `build-mandate-history.py`, `build-mandate-elected-catalog.py`, `enrich-mandate-votes.py`, `build-all-ra-results.py`; `tse-proposal-archive.ts` | Gera `public/data/mandate-history/**`, JSONs em `functions/src/data/`, `public/data/tse-df-ra-2026.json`; propostas são extraídas de ZIP/CSV, PDF arquivado no Storage e texto extraído quando possível | Histórico/território do mandato, propostas, retratos, resultados por RA | Materialização manual. O manifesto registra origem e geração; o acervo histórico ocupa cerca de 118 MB. Ano 1992 é lacuna explícita. |
| EXT-03 | DivulgaCandContas TSE (`divulgacandcontas.tse.jus.br`): fotos de candidatos | `mandate-public.ts` | Valida eleição, território e ID; converte imagem para data URL; cache em memória por uma hora | `mandate-portrait` e catálogos do mandato | Ao vivo, limite de 1,5 MB; indisponibilidade e foto ausente são distintas. |
| EXT-04 | Câmara Dados Abertos (`dadosabertos.camara.leg.br`): deputados, eventos, discursos, proposições, votação e despesas CEAP | `parliamentarians.ts`, `mandate-public.ts`, `mandate-content.ts`, `mandate-communication.ts`, `legislative-research.ts`, `amendment-*`, `reimbursements.ts` | Normaliza respostas e paginação; em pesquisa legislativa salva buscas; emendas podem persistir snapshots; reembolso público não é importado automaticamente | Seleção parlamentar, agenda, comunicação, leis/votos, pesquisa legislativa, emendas e reembolsos | Ao vivo. Limites/paginação variam por fluxo; ausência de resultado não comprova inexistência. |
| EXT-05 | Câmara SOAP/Escriba e páginas legislativas (`www.camara.leg.br`, `escriba.camara.leg.br`): transcrições, notas de eventos e LOA | `mandate-communication.ts`, `mandate-content.ts`, `budget-catalog.ts`, `amendment-legislative.ts` | XML/HTML é normalizado; catálogo de anos, estágios e autores da LOA fica em memória durante a instância | Comunicação parlamentar, evidência legislativa e escopo de emendas | Ao vivo; parsing depende de HTML/XML externo. Links Cotas Net são apenas informativos. |
| EXT-06 | Senado Dados Abertos (`legis.senado.leg.br`): senadores, agendas, pronunciamentos, matérias e votações | `parliamentarians.ts`, `mandate-public.ts`, `mandate-content.ts`, `mandate-communication.ts`, `legislative-research.ts` | Normaliza XML/JSON; texto integral é buscado apenas em host/rota permitidos | Seleção parlamentar, agenda, comunicação, leis/votos e pesquisa | Ao vivo; paginação/cobertura parcial exposta ao usuário. `www25.senado.leg.br` é principalmente link de navegação. |
| EXT-07 | STF pauta (`portal.stf.jus.br`): sessões e processos pautados | `mandate-public.ts` | Converte resposta do serviço de calendário em eventos e links oficiais | Agenda pública no modo mandato | Ao vivo; somente pauta presencial implementada. |
| EXT-08 | Portal da Transparência API (`api.portaldatransparencia.gov.br`): emendas, documentos e pagamentos | `amendments-core.ts`, `amendments-unified.ts`, `amendments-collective.ts`, `amendment-documents.ts` | Paginação, normalização monetária e preservação de fase/documento; snapshots e notificações em `amendmentMonitors` | Emendas individuais/coletivas, documentos, monitor e alertas WhatsApp | Ao vivo/agendado; requer chave. Documento/fase não prova crédito em conta. |
| EXT-09 | SIOP (`www.siop.planejamento.gov.br`): login, itens, autoria, beneficiários, impedimentos e remanejamentos | `amendments-core.ts`, `amendment-reallocation.ts`, `amendment-documents.ts` | Credenciais cifradas; sessão em memória; resultados normalizados e cruzados sob regras estritas | Emendas, explicações orçamentárias e monitor | Ao vivo/agendado; autenticação protegida. Resposta de login não deve ser persistida. |
| EXT-10 | Transferegov API (`api-publica.transferegov.gestao.gov.br`): planos especiais, beneficiários, documentos e catálogo de programas Discricionárias e Legais | `amendments-core.ts`, `amendments-unified.ts`, `amendments-collective.ts`, `transfer-programs.ts` | Paginação; consolidação por programa/instrumento/janela; prazos, ação, elegibilidade e RP com evidência preservada; baseline automática dos programas abertos da UF, renovada no acesso sem credencial; snapshots e alertas por tenant | Emendas individuais/coletivas e painel de programas/chamamentos | Ao vivo/agendado; não somar fontes sem equivalência. RP2 inferido e RP6/RP8 ambíguo são sinalizados. |
| EXT-10A | InvestSUS/FNS; FNAS e FNDE sem contrato de API de emendas confirmado | `amendments-sector.ts`, `amendments-unified.ts`, `amendments.ts` | Rota derivada da unidade orçamentária SIOP; FNAS e FNDE recebem cobertura `not_connected`; snapshots históricos EstruturaSUAS e SIMEC/FNDE permanecem com IDs originais | Dossiê canônico e monitor | Só InvestSUS pode ser consultado. Veja a [avaliação dos contratos](integrations.md#viabilidade-das-fontes-setoriais-de-emendas--12112026). Indisponibilidade não equivale a ausência factual ou pagamento. |
| EXT-11 | IBGE Serviço de Dados (`servicodados.ibge.gov.br`): malhas estaduais/municipais e catálogo de municípios | chamadas diretas em `app/mandate-territory.tsx` | GeoJSON e municípios ficam em estado/memória do navegador | Mapa navegável de mandato | Ao vivo no navegador; depende de rede/CORS e não gera trilha no backend. |
| EXT-12 | OpenStreetMap Nominatim (`nominatim.openstreetmap.org`): geocodificação de endereço | `functions/src/index.ts` | Resultado é reduzido a latitude/longitude e cacheado em `location_cache`; negativos também são cacheados | Agenda, sugestões territoriais e mobilização | Ao vivo sob demanda; endereço é enviado ao terceiro. Exige revisão de privacidade/termos. |

A busca individual lê a visão materializada em `amendmentMonitors/{tenantId}/scopes/{scopeHash}/amendments` em vez de consultar as fontes ao vivo. O monitor grava snapshots por fonte, reconcilia pelo código completo, calcula hashes e preserva versões. O estado do escopo registra cobertura e frescor; evidências brutas continuam em `rawPayloads`, fora do TTL da lista. Veja o [ADR 010](adr/ADR-010-visao-materializada-emendas.md).

### 2.2 Financeiro e integrações operacionais

| ID | Fonte e dados | Entrada/adaptador | Transformação e persistência | Consumidores | Atualização e limites |
| --- | --- | --- | --- | --- | --- |
| EXT-13 | Banco do Brasil sandbox/produção (`oauth.bb.com.br`, `oauth.hm.bb.com.br`, `pagamentos-lote.mtls.api.bb.com.br`, `pagamentos-lote.mtls.api.hm.bb.com.br`): OAuth mTLS, Pix em lote, estados, cancelamento e comprovantes | `bb-pix-core.ts`, `bb-pix.ts`, `bb-webhook.ts`, `bb-conference.ts`, `bb-outcome-report.ts` | Configuração cifrada em `bbBankConfigurations`; lotes, claims, consultas, conferências e relatórios no Firestore | `bb-pix-sandbox-view`, `bb-bank-settings`, financeiro/contabilidade | Ao vivo e webhook. IDs longos são strings; estados intermediários não equivalem a pago; produção não libera lote pela API. |
| EXT-14 | Plataforma de contratos do ambiente, definida em `CONTRACT_ROSTER_SYNC_URL` | `requestContractRosterSync` em `functions/src/index.ts`, envio por `functions/src/contract-roster-sync.ts`; entrada inversa por `syncCompletedContractToFinance`/rewrite do Hosting | Contrato é normalizado, conciliado com pessoa/prestador/despesa e pode gerar revisão de duplicidade | Rede de campanha e módulo financeiro | Integração servidor-a-servidor com `FINANCE_SYNC_TOKEN` do próprio ambiente; endpoint obrigatório, origem autorizada por projeto e sem redirecionamentos. Política em [Integrações](integrations.md#plataforma-de-contratos-por-ambiente). |

### 2.3 Comunicação, redes sociais e IA

| ID | Fonte e dados | Entrada/adaptador | Transformação e persistência | Consumidores | Atualização e limites |
| --- | --- | --- | --- | --- | --- |
| EXT-15 | Meta WhatsApp Graph API: mensagens, templates, mídia, status e webhooks | `whatsapp-assistant.ts`, `whatsapp-audio.ts`, `functions/src/index.ts` | Webhook vira job deduplicado; contatos/configuração/limites/status no Firestore; mídia pode virar transcrição ou relatório TXT | Assistente WhatsApp, alertas e campanhas cadastrais/musicais | Ao vivo, webhook e agendamento. `accepted` não significa entregue/lido. |
| EXT-16 | Instagram OAuth/Graph (`api.instagram.com`, `graph.instagram.com`): perfil, seguidores, mídia, insights e stories | `instagram-analytics.ts` | Token/conexão no Firestore; snapshots diários de seguidores e catálogo temporal de stories | Configuração Instagram, analytics, perfil estratégico e IA | Ao vivo + agendamento; consulta limitada a 90 dias na UI; retenção da Meta exige snapshots. |
| EXT-17 | Meta Business Discovery (`graph.facebook.com`): perfis e publicações públicas de comunidades | `music-monitor.ts` | Perfil/legenda/imagens são validados, persistidos em `music_source_posts` e convertidos em candidatos a evento após análise | Monitor musical e telas de eventos | Agendado/tarefas; uma conta por lote para reduzir rate limit. |
| EXT-18 | OpenAI Responses API (`api.openai.com`): extração de eventos, auditoria de missas, análises estratégicas e pesquisa web | `music-monitor.ts`, `instagram-analytics.ts` | Saída estruturada é validada; resultados de eventos vão para Firestore; conversas estratégicas são persistidas; pesquisa web retorna texto ao fluxo estratégico | Música/missas, estratégia e analytics | Ao vivo/agendado; modelos configuráveis por ambiente. A pesquisa web é uma meta-fonte e não há catálogo interno uniforme das URLs consultadas. |
| EXT-19 | Cloudflare Workers AI (`api.cloudflare.com`): classificação/intenção e Whisper | `whatsapp-assistant.ts`, `whatsapp-audio.ts` | Saída JSON é validada contra módulos permitidos; áudio vira texto para consulta | Assistente WhatsApp | Ao vivo; áudio em base64 é enviado ao provedor. Configuração fica em `whatsappAssistantPrivate`. |

Google News RSS (fonte intermediária, não oficial): `news.google.com/rss/search` → `mandate-web-news.ts` (validação XML e normalização de metadados) → `mandate-web-news-cache.ts` → `mandateWebNewsCache/{tenantId}/queries/{queryHash}` → action `webNews` de `mandatePublicData` → `app/mandate-web-news.tsx` (somente título/data/link). A identidade vem de `tenants/{tenantId}.parliamentarian`, após autorização por `users/{uid}`. Persistem fonte, feed URL, consulta, período e timestamps; RSS bruto, descrições e artigos não são armazenados. O frontend recebe também indicadores de cache/frescor e não lê a coleção diretamente. Política de atualização/falha: [Módulo Mandato](modules/mandate.md#notícias-na-web--cache-e-cooldown-passos-1-a-4).

### 2.4 Mobilização religiosa e conformidade

| ID | Fonte e dados | Entrada/adaptador | Transformação e persistência | Consumidores | Atualização e limites |
| --- | --- | --- | --- | --- | --- |
| EXT-20 | Arquidiocese de Brasília (`arqbrasilia.com.br`): diretório de paróquias/capelas e perfis publicados | `importOfficialDirectory`/legado em `music-monitor.ts` | WordPress search + HTML; cruza com catálogo local; grava `music_venues` e erros/runs | Monitor musical, missas e mapas | Importação sob comando. Parsing HTML é frágil; há fluxo legado e atual. |
| EXT-21 | Lírio Católico (`www.liriocatolico.com.br`): horários/endereço/Instagram de comunidades | `discoverAdditionalInstagrams` em `music-monitor.ts` | Extrai JSON embutido, cruza nome/endereço e valida perfil quando possível | Complemento de `music_venues` | Fonte secundária consultada durante importação; não substitui revisão quando ambígua. |
| EXT-22 | Brasília com Crianças (`brasiliacomcriancas.com.br`): calendário de festas | constante `currentCatholicEventsSource` e overrides em `music-monitor.ts` | Usada como URL de evidência/fallback para perfis mapeados; o fluxo atual de auditoria busca posts na Meta, não raspa essa página para criar eventos | Proveniência de alguns locais/perfis | Referência, não alimentação direta comprovada no fluxo atual. |
| EXT-23 | Receita Federal por endpoint configurável | `COMPLIANCE_RECEITA_URL` em `runComplianceCheck` | Resposta é classificada em memória e entregue à matriz; não há persistência | `compliance-view` | Implementada se a URL existir; timeout de 15 s; 404 e indisponibilidade são distintos. |
| EXT-24 | MDS/SUAS, CNES, CAUC, Transferegov e CEIS/CNEP/CEPIM configuráveis | `COMPLIANCE_*_URL` em `runComplianceCheck` | Atualmente somente a presença da configuração altera `not_configured`; não há fetch/adaptador para essas fontes | `compliance-view` | **Configuradas, mas não consultadas pelo código analisado.** |

## 3. Firestore: armazenamento e circulação interna

Firebase Authentication é a fonte de identidade de sessão. O perfil de autorização real é complementado por `users/{uid}`. O navegador lê/escreve somente caminhos liberados por `firestore.rules`; Cloud Functions usa Admin SDK e precisa aplicar autorização explicitamente.

### 3.1 Plataforma, campanha e território

| Caminho | Origem/escrita | Leitura e uso |
| --- | --- | --- |
| `tenants/{tenantId}` | administração de plataforma, provisionamento e formulário de tenant | `production-page`, `platform-admin-view`; todos os handlers usam estado, modo, marca e identidade oficial |
| `users/{uid}` | bootstrap/provisionamento/equipe | autenticação/autorização de frontend e Functions; lista de equipe |
| `sources/{id}` | administração, imports e líderes | rede, agenda, pessoas, dashboard e permissões de líder |
| `people/{id}` | cadastro público/admin, imports e contratos | apoiadores, rede, território, agenda, música, comunicação e financeiro |
| `groups/{id}` | `createGroup`, atribuição e clique público | grupos, capacidade e jornada na `production-page` |
| `engagements/{id}` | interação/enquete/notas do frontend | rede e jornada da campanha |
| `events/{id}` | agenda direta, candidato musical aprovado e mobilização | agenda, calendário e sincronização de apresentações |
| `communityNotes/{tenant--community}` | callable de observação territorial | `territory-map-view` e visão territorial |
| `publicCompletionSessions/{tokenHash}` | início de complementação pública compartilhada | validação temporária do formulário público |
| `publicCompletionAttempts/{key}` | proteção/limite do fluxo público | antifraude/rate limit do cadastro complementar |
| `_tokens/{autoId}` | geração de token não persistido como dado de negócio | entropia/ID para links de grupo |
| `location_cache/{hash}` | resultado do Nominatim | reutilização de geocodificação e cache negativo |
| `auditLogs/{id}` | handlers privilegiados | auditoria de plataforma/tenant; registros sem `tenantId` não satisfazem a leitura prevista pelas regras |

### 3.2 Financeiro e Banco do Brasil

| Caminho | Origem/escrita | Leitura e uso |
| --- | --- | --- |
| `campaignExpenses/{id}` | `finance-view`, sincronização de contratos e conciliação BB | financeiro, pagamentos, analytics estratégico e exportação contábil |
| `fuelEntries/{id}` | `finance-view` e importação contábil | financeiro e planilha do contador |
| `campaignVehicles/{id}` | `finance-view` | controle de combustível/veículos |
| `financeSettings/{tenant--current}` | `finance-view` e bootstrap | fases, parâmetros financeiros e importações |
| `financeContractors/{id}` | carga local, contratos e revisões | prestadores, despesas, duplicidades e pagamentos |
| `financeDuplicateReviews/{id}` | sincronização/conciliação de contrato | revisão humana no financeiro |
| `bbBankConfigurations/{tenant--env}` + `versions/{version}` | `manageBbBankSettings`; configuração cifrada | cliente BB por ambiente; resumo sem segredo para a UI |
| `bbPaymentModes/{tenant}` | ativação sandbox/produção | decide coleção/lógica ativa dos pagamentos |
| `bbPixSandboxBatches/{id}` / `bbPixProductionBatches/{id}` | `manageBbPixSandbox`, webhook e conciliação | histórico, situação e detalhes de lote na tela de pagamentos |
| `bbPixSandboxExpenseClaims/{id}` / `bbPixProductionExpenseClaims/{id}` | transações de preparação/envio | remove despesas da fila e impede reenvio concorrente |
| `bbPixSandboxNumbers/*` / `bbPixProductionNumbers/*` | alocação transacional | sequência de requisição bancária |
| subcoleções `paymentChecks`, `cancellationRequests`, `conferences`, `outcomeReports` | consultas, webhook e relatórios BB | detalhe por pagamento, cancelamento, conferência e resultado final |

### 3.3 Mandato, emendas e pesquisa

| Caminho | Origem/escrita | Leitura e uso |
| --- | --- | --- |
| `tseRaResults2026/{id}` | carga derivada dos ZIPs TSE + malha de RAs | `election-results-view` e inteligência eleitoral da estratégia |
| `mandateWebNewsCache/{tenantId}/queries/{queryHash}` | Google News RSS normalizado e lease transacional pelo backend | `webNews` autorizada → lista de notícias; [esquema, tamanho e retenção](domain-model.md#cache-de-notícias-na-web) |
| `amendmentMonitors/{tenant}` | configuração cifrada do monitor | identidade/credenciais/lock e estado da integração |
| `amendmentMonitors/{tenant}/sources/{source}` | sincronização de Portal/SIOP/Transferegov e fontes setoriais configuradas; para programas, persiste automaticamente todos os prazos abertos da UF e a contagem total consultada | estado, cobertura parcial e snapshots mostrados em emendas e consultados pelo WhatsApp |
| `amendmentMonitors/{tenant}/notifications/{digest}` | diferenças detectadas pelo monitor | botão de notificações e alertas WhatsApp |
| `amendmentMonitors/{tenant}/programNotifications/{digest}` | programas abertos, prazos alterados ou próximos do encerramento após baseline | painel e sino de alertas de emendas/programas |
| `operationRuns/{operationId}` + `steps/*` | instrumentação do backend; inicialmente, chamadas e sincronizações de emendas | resumo de status/duração, APIs consultadas e etapas de transformação/persistência; backend-only, retenção prevista de 90 dias |
| `complianceCnpjQueries/{query}` | histórico integral de cada consulta, isolado por `tenantId` | auditoria e evolução da conformidade do beneficiário |
| `complianceCnpjLatest/{tenantCnpjHash}` | último retrato integral por tenant e CNPJ | consulta rápida do estado mais recente |
| `legislativeResearchClients/{tenant}` | estrutura histórica de rate limit/metadados | sem novas gravações pelas consultas atuais (ADR 012) |
| `legislativeResearchClients/{tenant}/searches/{id}` | pesquisas históricas legadas | consultas atuais da área do candidato/mandato não salvam novos documentos; dados históricos não foram removidos |
| `reimbursementClients/{tenant}/invoices/{hash}` | formulário de reembolso | lista/revisão em `reimbursements-view` |
| subcoleções `attachment/{chunk}` e `audit/{version}` | upload base64 e transições | reconstrução/verificação do anexo e trilha de estado |

#### Monitor legislativo e boletins

> Histórico de estruturas legadas: substituídas no fluxo temático pelo [ADR 012](adr/ADR-012-consultas-tematicas-efemeras.md). As consultas atuais não escrevem nessas coleções nem executam monitor ou boletins. Os dados históricos existentes não foram removidos.

O cadastro em `app/mandate-interests.tsx` chama `manageLegislativeMonitor`. O agendamento `pollLegislativeMonitor` consulta os adaptadores de Câmara, Senado, comissões, DOU e casas selecionadas, aplica a comparação em `legislative-monitor-core.ts` e persiste observações, ocorrências e fila por gabinete. Os caminhos ficam no [modelo de domínio](domain-model.md#monitor-legislativo-e-boletins).

Catálogos, páginas certificadas e anexos podem ser preservados como documentos-fonte independentes: bytes/hash no Storage privado, metadados em `sources/{sourceId}/documentEvidence/{documentId}`. Não passam pelo matching como atos; somente eventos individuais validados podem gerar ocorrências. O store grava esses documentos antes das observações e alertas que os referenciam e antes do checkpoint, conforme [Integrações](integrations.md#fontes-federais-e-demais-casas-legislativas).

O agendamento dos boletins usa `mandate-bulletins.ts` para consumir a fila e `mandate-gmail.ts` para solicitar envio. O aceite fica persistido por destinatário e ocorrência. A evidência da fonte fica em Firestore ou Storage privado, conforme tamanho. A entrega real e a operação autenticada da agenda exigem homologação própria.


### 3.4 Comunicação e WhatsApp

| Caminho | Origem/escrita | Leitura e uso |
| --- | --- | --- |
| `whatsappAssistantPrivate/integration` | configuração cifrada do assistente | webhook, Meta e Cloudflare AI |
| `whatsappAssistantContacts/{id}` | administração do tenant | vínculo telefone → tenant, consentimento e módulos permitidos |
| `whatsappAssistantJobs/{messageHash}` | webhook Meta | processamento assíncrono e deduplicação |
| `whatsappAssistantRates/{contactId}` | webhook/processador | limitação de uso |
| `assistant_notifications/{id}` | campanhas e alertas | status/retorno na `production-page` |
| `communication_campaigns/{id}` | disparos cadastrais/musicais | resumo de campanha e resultados |
| `assistant_message_statuses/{messageId}` | webhook de status | reconciliação de aceito/entregue/lido/falha |

### 3.5 Estratégia e Instagram

| Caminho | Origem/escrita | Leitura e uso |
| --- | --- | --- |
| `instagramOauthStates/{state}` | início OAuth | validação de uso único, tenant e expiração |
| `instagramConnections/{tenant}` | callback OAuth | token/configuração usada por métricas e snapshot agendado |
| `instagramFollowerSnapshots/{tenant--date}` | snapshot de perfil | fallback do ganho de seguidores |
| `instagramStoryMedia/{tenant--media}` | captura de stories ativos | histórico temporal dentro da janela consultada |
| `campaignAiProfiles/{tenant}` | contexto salvo pelo administrador | identidade/contexto da IA estratégica |
| `campaignStrategies/{id}` | CRUD de estratégia | lista, roteiros, posts selecionados e análise |
| `campaignStrategies/{id}/messages/*` | chat por estratégia | memória da conversa |
| `candidateAiChats/{tenant}/messages/*` | chat do candidato | memória geral no analytics |
| `strategyOverviewAiChats/{tenant}/messages/*` | visão geral estratégica | memória transversal das estratégias |

### 3.6 Música e missas

| Caminho | Origem/escrita | Leitura e uso |
| --- | --- | --- |
| `music_venues/{id}` | catálogo local + Arquidiocese + Lírio Católico + revisão | locais/perfis nas telas musical e de missas |
| `music_monitor_profiles/{hash}` | marcador por perfil Instagram | evita reanalisar posts antigos |
| `music_source_posts/{hash}` | Meta Business Discovery + OpenAI | evidência e análise do post |
| `music_event_candidates/{hash}` | eventos extraídos com confiança mínima | fila de decisão em `music-events-view` |
| `music_monitor_runs/{id}` + `batches/*` | importações/auditorias/tarefas | andamento e histórico técnico |
| `music_monitor_errors/{id}` | falhas por fonte/post/etapa | diagnóstico para administrador master |
| `music_monitor_config/main` | reset/configuração do monitor | estado administrativo do monitor |
| `sunday_mass_schedules/{community}` | catálogo/importação/auditoria IA | mapa e agenda dominical |
| `sunday_mobilizations/{community}` | formulário administrativo | equipe/mobilização por comunidade |
| `sunday_mass_runs/{id}` + `batches/*` | tarefas de auditoria | progresso/resultado na tela dominical |
| `weekday_mass_schedules/{community}` | catálogo/importação/auditoria IA | agenda em dias úteis |
| `weekday_mass_runs/{id}` + `batches/*` | tarefas de auditoria | progresso/resultado na tela de dias úteis |
| `sunday_mass_requests/{id}` | previsto nas regras, sem uso encontrado no código analisado | **candidato a caminho obsoleto ou futuro** |

### 3.7 Outros armazenamentos e configuração

| Recurso | Conteúdo/origem | Uso e acesso |
| --- | --- | --- |
| Firebase Authentication | contas, email, senha gerenciada pelo provedor, estado disabled e data de autenticação | sessão do frontend, `request.auth` nas callables e autenticação recente em operações destrutivas |
| Cloud Storage | PDFs de propostas de governo baixados dos ZIPs oficiais TSE | `tse-proposal-archive.ts` grava o PDF e um token de download; regras bloqueiam acesso direto genérico |
| Firebase Hosting | SPA compilada e todos os arquivos sob `public/data/` | entrega snapshots/GeoJSON diretamente ao navegador |
| Secret Manager / `defineSecret` | `BB_BANK_CONFIG_KEY`, `BB_WEBHOOK_EDGE_KEY`, `BB_PIX_SANDBOX_CONFIG`, `FINANCE_SYNC_TOKEN`, tokens Meta, IDs Meta e chaves OpenAI | cifra/configuração BB, autenticação de webhook/integração e chamadas externas; valores não devem chegar ao frontend |
| Variáveis de ambiente | modelos OpenAI e URLs `COMPLIANCE_*` | selecionam modelo e disponibilidade declarada das integrações de conformidade |
| Configuração Firebase pública em `lib/firebase.ts` | projeto, app ID, domínio e bucket | inicializa SDK do navegador; não é credencial administrativa |
| Caches em memória | promises TSE, fotos, catálogos LOA e respostas auxiliares | reduzem chamadas dentro da página/instância; são voláteis e não constituem histórico |

`instagramConnections/{tenant}` merece tratamento separado: o documento é backend-only pelas regras atuais, mas `completeOauthConnection` persiste `accessToken` diretamente. Não foi localizada cifra em nível de aplicação equivalente à usada para BB/SIOP. O token continua protegido contra leitura do navegador pelo deny final das regras, porém um vazamento administrativo/backup teria impacto maior.

## 4. Arquivos e catálogos materializados

| ID | Artefato | Fonte/produtor | Consumo | Observação |
| --- | --- | --- | --- | --- |
| FILE-01 | `public/data/mandate-history/{1990,1994..2024}/{uf}.json`, `manifest.json`, `municipalities.json` | ZIPs oficiais TSE + config de municípios; `build-mandate-history.py` | `lib/mandate-history.ts` → `mandate-territory.tsx` | Snapshot público, carregado sob demanda; sem 1992; atualização manual. |
| FILE-02 | `public/data/tse-df-ra-2026.json` | votos por seção + locais TSE + malha RA; scripts `build-tse-ra-results.mjs`/`build-all-ra-results.py` | `election-results-view`, `candidate-territory-dialog` | Contém proveniência, geração, votos mapeados/não mapeados. |
| FILE-03 | `lib/tse-ra-results-2026-ulissis.json` | recorte TSE por RA | fallback em `election-results-view` | Duplica parcialmente FILE-02/Firestore; risco de divergência. |
| FILE-04 | `functions/src/data/mandate-elected-2022.json`, `mandate-votes-current.json`, `mandate-photo-elections.json` | scripts e catálogos TSE | `mandate-public.ts` | Embutidos no bundle da Function. |
| FILE-05 | `public/data/brazil-states.geojson` | base geográfica materializada; origem não declarada no arquivo/código analisado | `mandate-geography.tsx` | **[VALIDAÇÃO PENDENTE]** registrar licença, versão e fonte. |
| FILE-06 | `lib/df-administrative-regions.json` | malha das RAs; origem não declarada no arquivo/código analisado | mapas territorial e de missas | **[VALIDAÇÃO PENDENTE]** registrar órgão, data e licença. |
| FILE-07 | `lib/catholic-communities-data.ts` e cópia em `functions/src/` | catálogo versionado de paróquias/capelas | formulários, território, missas, backend e monitor | Duas cópias de 2.893 linhas podem divergir. |
| FILE-08 | `lib/catholic-community-coordinates.json` e cópia em `functions/src/` | coordenadas versionadas/cacheadas | agenda, território, missas e backend | Duas cópias; campos de qualidade aparecem no backend. |
| FILE-09 | `lib/finance-roster-data.ts` | lista financeira embutida | importação/conciliação em `finance-view` | Proveniência não está expressa no arquivo; contém dados operacionais sanitizados/estáticos. |
| FILE-10 | `lib/accountant-export-data.ts` | base contábil embutida | importação, conciliação e workbook no financeiro | Proveniência e data de corte não estão formalizadas. |
| FILE-11 | `functions/src/roster-import-data.ts`, `bia-paid-roster-data.ts`, `ulissis-paid-roster-fixes.ts` | pontos de carga histórica | ações de auditoria/importação em `createPerson` | Arrays atuais estão vazios; funcionalidade permanece exposta. |
| FILE-12 | `lib/celina-campaign.ts` | configuração manual de cliente/candidata | atalho de provisionamento em `platform-admin-view` | Dado específico de cliente embutido no frontend. |
| FILE-13 | `functions/src/bb-error-codes.ts` | documentação BB indicada em comentário | mensagens/diagnóstico bancário | Atualização manual; versão da documentação deve ser rastreada. |

## 5. Entradas humanas, uploads e eventos

| ID | Entrada | Validação/transformação | Destino | Uso posterior |
| --- | --- | --- | --- | --- |
| IN-01 | Cadastro público por convite | telefone, CPF quando aplicável, slug/origem, tenant e árvore | `people`, tokens e auditoria | rede, grupos, território, agenda e comunicação |
| IN-02 | Administração de pessoas/líderes/grupos/eventos | perfil/papel, campos e vínculos | `people`, `sources`, `users`, `groups`, `events` | operação de campanha |
| IN-03 | Upload JSON Mobiliza | leitura no navegador; auditoria e normalização no backend | `people`, `sources`, auditoria | importação de rede |
| IN-04 | Despesas, combustíveis, veículos e prestadores | formulário e importações locais | coleções financeiras | pagamentos, relatórios e estratégia |
| IN-05 | Anexo de reembolso | tipo/tamanho/chunks/SHA-256 | subcoleção `attachment` | revisão e download reconstruído |
| IN-06 | Credenciais BB/SIOP/Meta e certificados | validação, cifra/Secret Manager | coleções privadas/segredos | integrações externas |
| IN-07 | Webhook BB | certificado/pin/edge key, tamanho e deduplicação | lote + `paymentChecks` | conciliação e comprovantes |
| IN-08 | Webhook WhatsApp | assinatura, número e contato | jobs/status | assistente, alertas e campanhas |
| IN-09 | Contrato externo | token compartilhado + normalização | prestadores, despesas, pessoas e revisões | sincronização campanha-financeiro |
| IN-10 | Contexto, roteiros, posts selecionados e prompts | limites de tamanho/tenant | perfis, estratégias e chats | IA estratégica |
| IN-11 | Seed local | dados fictícios determinísticos | Auth Emulator + Firestore Emulator | demonstração e testes locais |

## 6. Linhagem ponta a ponta por funcionalidade

| Funcionalidade | Fluxo de dados |
| --- | --- |
| Plataforma | Firebase Auth → `users` + `tenants` → regras/handlers → navegação, marca, modo e permissões. |
| Campanha | Formulários/Mobiliza/contratos → `registerPublic`, `createPerson`, `createStaff` → `sources`/`people`/`groups`/`engagements` → `production-page`, agenda e território. |
| Financeiro | Formulários + catálogos locais + contratos → coleções financeiras → claims/lotes BB → API/webhook BB → conferência/resultado → telas e workbook. |
| Mandato | TSE/Câmara/Senado/STF/IBGE + snapshots locais → `mandatePublicData` ou fetch direto → agenda, mapa, histórico, comunicação, propostas e retratos. |
| Emendas | Identidade do tenant + Portal/SIOP/Transferegov/Câmara + fonte setorial resolvida pelo SIOP → normalização/cruzamento → resposta ao vivo e `amendmentMonitors` → telas, notificações e WhatsApp. |
| Pesquisa legislativa | Tema escolhido → fonte oficial/RSS → leitura em RAM durante a consulta → lotes na memória da tela. O servidor descarta dados ao encerrar/cancelar/expirar; não há cache entre consultas. Ciclo e configuração técnica: [ADR 013](adr/ADR-013-ciclo-efemero-e-acesso-tecnico.md). |
| Comunicação | Contato/configuração → webhook/job → consulta allowlisted no Firestore → Cloudflare AI → Meta WhatsApp → status/notificação. |
| Estratégia | Tenant + despesas + TSE/RA + Instagram + contexto humano → agregados → OpenAI → chats/estratégias → telas de estratégia/analytics. |
| Música/missas | Catálogo local + Arquidiocese/Lírio/Meta → `music_venues`/posts → OpenAI → candidatos → decisão humana → `events`/agendas/mobilizações. |
| Conformidade | CNPJ humano → Receita configurável + classificador local → matriz → `complianceCnpjQueries`/`complianceCnpjLatest` → `compliance-view`; demais áreas ainda não consultam fonte. |

## 7. Dados derivados relevantes

| Derivado | Insumos | Onde é calculado | Consumidor |
| --- | --- | --- | --- |
| Dashboard de campanha/ranking | `people` + `sources` + árvore | `getCampaignDashboardSummary` | visão geral de campanha |
| Cobertura territorial | pessoas + comunidades + coordenadas + malha RA | frontend territorial | mapa e contagens |
| Votos por RA | votos/local TSE + malha RA | scripts de build | resultado eleitoral e estratégia |
| Inteligência compartilhada | despesas + resultado TSE + RA + Instagram | `instagram-analytics.ts` | estratégia e chats IA |
| Elegibilidade de despesa Pix | despesa + fases/status + claims | `payment-expenses.ts`/`bb-pix.ts` | fila de pagamentos |
| Conferência/resultado BB | lote + consulta coletiva + consultas individuais + comprovantes | `bb-conference.ts`/`bb-outcome-report.ts` | financeiro e auditoria |
| Emenda unificada | Portal + SIOP + Transferegov + Câmara | `amendments-unified.ts` e módulos auxiliares | telas e monitor |
| Remanejamento confirmado | histórico SIOP + saldo + autoria/ano | `amendment-reallocation.ts` | explicação de emenda |
| Evento musical candidato | post Meta + catálogo de local + OpenAI | `music-monitor.ts` | fila de decisão |
| Matriz de conformidade | Receita + classificação local + flags de configuração | `compliance-core.ts`/`index.ts` | conformidade |

## Consulta interativa por tema

A consulta de proposições/tramitação usa caminho paralelo de leitura: filtros do usuário → catálogos públicos Câmara/Senado → detalhe/histórico → normalização com identidade, URL, hash e captura → memória da tela. Não materializa registros nem usa o cache de emendas. A seleção de interesse é apenas estado React; datas/órgãos ausentes não são inferidos. Endpoints, limites e distinção dos filtros temáticos estão em [Integrações](integrations.md#consulta-de-proposições-e-tramitação).

As consultas interativas por tema na área do candidato/mandato leem o catálogo fechado dos coletores oficiais ou RSS de notícias e entregam resultados na sessão volátil do usuário. O assunto vem da escolha do político; autenticação e tenant vêm do perfil persistido. Não há materialização de consultas, cache, ocorrências ou entregas nesse fluxo. A data final delimita a janela de consulta sem substituir o instante real de captura. Proveniência, limites e diferenças entre notícia e publicação oficial estão em [Integrações](integrations.md#consulta-interativa-de-fontes-na-área-do-candidato).

## 8. Links presentes que não alimentam dados

Os seguintes domínios aparecem também como destino de navegação, evidência ou contato, e não devem ser contados automaticamente como ingestão: `portaldatransparencia.gov.br`, `www25.senado.leg.br`, páginas públicas da Câmara/Cotas Net, `www.instagram.com`, `chat.whatsapp.com`, `wa.me`, `www.openstreetmap.org` e URLs de exemplo do seed.

## 9. Lacunas e riscos de linhagem

1. **Proveniência ausente:** malhas `brazil-states.geojson` e `df-administrative-regions.json`, bases financeiras embutidas e parte das coordenadas não declaram fonte/licença/data de corte.
2. **Duplicação física:** comunidades e coordenadas existem em `lib/` e `functions/src/`; resultados por RA existem em arquivo público, recorte local e Firestore.
3. **Atualização manual:** snapshots TSE e catálogos embutidos dependem de scripts sem comando npm/pipeline de atualização e validação de freshness.
4. **Consultas diretas do navegador:** TSE e IBGE não passam por envelope comum de proveniência, observabilidade ou cache do backend.
5. **Conformidade incompleta:** cinco integrações são apenas sinalizadas por variável de ambiente; não há ingestão.
6. **Meta-fonte sem catálogo:** OpenAI web search pode consultar fontes externas, mas o resultado não usa um modelo interno uniforme de citações/proveniência.
7. **Firestore sem classificação formal:** coleções canônicas, caches, filas, snapshots e derivados não possuem metadado padronizado de retenção/freshness.
8. **Dados específicos de cliente no código:** configuração Celina, URLs, service account, catálogos financeiros e overrides musicais dificultam portabilidade.
9. **Registros sem tenant:** a auditoria anterior encontrou writers de campanhas, notificações e logs sem `tenantId`, quebrando a linhagem e a leitura esperada.
10. **Fonte musical semanticamente ambígua:** valores como `google_verified_name_location` registram método de confirmação, mas não há integração Google correspondente no código analisado.
11. **Token Instagram sem cifra de aplicação:** `instagramConnections` armazena o token diretamente; adotar cifra com chave gerenciada, rotação e migração dos documentos existentes.

## 10. Guardrail para novas fontes

A prévia real do Gemini segue [o contrato local do site](chat-leitura-contrato-local.md#implementação-local--gemini-somente-no-site): ID token → validação Auth → autorização/leitura REST HML → projeção mínima em RAM → Gemini → evidências na tela. A credencial técnica local é cifrada fora do Git e vai somente ao header do provedor; conversas/documentos não são escritos em banco/arquivo. Métricas opcionais limitam-se a contagens/duração; não são auditoria de faturamento. O diagnóstico inicial usa pergunta sintética, sem dados de gabinete.

Para o Gemini do Assistente, o [contrato por ambiente](chat-leitura-contrato-local.md#configuração-gemini-por-ambiente) rastreia configuração protegida → validação de projeto/escopo/versão → autenticação do envelope → header da API. O valor não é dado de ferramenta, não compõe o prompt e não é enviado ao navegador/logs. Em HML, a futura execução real somente lê o registro global existente; esta rodada usa fixtures e não criou/alterou credenciais remotas.

O [chat de leitura](chat-leitura-contrato-local.md) é consumidor de projeções autorizadas dos módulos, retratos de emendas já existentes e serviços de consulta oficial efêmera. Não materializa fontes nem salva pesquisas; respostas mantêm fontes, posição e limitações. A futura execução real envia pergunta/projeções necessárias ao Gemini com `store:false`, cujo limite é explicado no contrato. A fila técnica WhatsApp conserva seu ciclo operacional separado. Os ensaios desta entrega usam somente fixtures.

Toda nova fonte deve registrar na spec e no código:

- proprietário e finalidade;
- endpoint/domínio e versão;
- autenticação e segredo usado;
- dados pessoais enviados/recebidos;
- identificador externo e proveniência preservados;
- timeout, paginação, rate limit e retry;
- distinção entre vazio, ausente, indisponível e parcial;
- persistência, cache, TTL/retenção e rotina de atualização;
- transformações/derivações e consumidor final;
- testes de contrato e falha;
- responsável por validar licença/termos quando a fonte for materializada.
