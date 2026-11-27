# Integrações

O inventário detalhado de endpoints, arquivos materializados, coleções intermediárias e telas consumidoras está no [Mapa de fontes e linhagem de dados](data-lineage.md). Este documento mantém as regras normativas das integrações; o mapa mantém a rastreabilidade ponta a ponta.

## Política comum

Toda integração deve ter proprietário funcional, autenticação protegida, timeout, tratamento de paginação, limite de volume, comportamento de falha e fonte identificável. Uma fonte indisponível gera resultado parcial explícito; não autoriza inventar, completar ou afirmar ausência de dados.

| Integração | Uso | Autenticação/configuração | Comportamento crítico |
| --- | --- | --- | --- |
| Firebase Auth | sessão dos usuários | projeto Firebase | perfil persistido ainda precisa ser validado |
| Firestore | dados operacionais | Auth no cliente; Admin SDK no backend | isolamento por `tenantId` |
| Cloud Storage | propostas/documentos públicos arquivados | backend | acesso direto bloqueado |
| Banco do Brasil | Pix, lotes, conferência e webhook | configuração cifrada por tenant, certificado e segredos | aceite técnico não é pagamento concluído |
| TSE | candidatos, resultados, propostas e fotos | fonte pública | validar eleição, cargo, território e identificador |
| Câmara dos Deputados | agenda, discursos, proposições e notas | fonte pública | paginação e cobertura parcial explícitas |
| Senado Federal | agenda, pronunciamentos e processos | fonte pública | paginação e cobertura parcial explícitas |
| Portal da Transparência | execução/pagamentos de emendas | token protegido | fase/documento não prova crédito em conta |
| SIOP | orçamento, autoria e remanejamentos | CPF/senha cifrados ou token legado | sessão em memória; não registrar resposta de login |
| Transferegov | planos, documentos, programas, chamamentos, prazos e elegibilidade | fonte pública | não somar valores sem semântica compatível; RP inferido deve ser sinalizado |
| FNS — portal público | propostas FAF de saúde com rota setorial confirmada | coleta dos recursos usados pela página pública, sem token institucional | exigir exercício + código oficial completo e CNPJ; cobertura parcial e snapshots preservados |
| FNAS e FNDE | repasses da assistência social e programas educacionais | FNAS 2026: duas exportações públicas conciliadas por programação e OB; FNDE: `not_connected` | o painel EstruturaSUAS publica emenda e programação; a exportação de repasses publica programação e OB |

## Diário Oficial da União

O DOU é obrigatório no recorte federal da v1. O ensaio de homologação consulta por data o [índice público da Imprensa Nacional](https://www.in.gov.br/leiturajornal) para a Seção 1 regular e extra. Usa o JSON que alimenta a listagem para identificar publicações e abre um artigo por edição encontrada. O relatório inclui URL, data de consulta, seção, número da edição, página, ID e hash do HTML da amostra. A data de consulta registra a observação no ensaio.

A verificação cobre o conjunto devolvido pelo índice e a leitura das amostras. A completude da paginação e a ingestão produtiva exigem validação própria. [Comandos e critérios do ensaio](testing.md#ensaio-horário-do-dou).

## FNS: coleta do portal público

A entrada oficial é [Consultas e Repasses do FNS](https://portalfns.saude.gov.br/consultas/), que aponta para [Consulta Detalhada](https://consultafns.saude.gov.br/#/detalhada) e [Propostas FAF](https://consultafns.saude.gov.br/#/proposta). O conector `functions/src/amendments-fns.ts` coleta o JSON que essas páginas usam para renderizar os dados. Não usa a API autenticada InvestSUS, não recebe URL do navegador e não solicita token SCPA, senha Gov.br ou login institucional. Não contorna autenticação, CAPTCHA ou bloqueios; HTTP 403/429, HTML e mudança de contrato geram falha explícita, sem retry automático.

O vínculo entre página e pedidos pode ser inspecionado nos scripts públicos [detalhadaService.js](https://consultafns.saude.gov.br/app/pages/detalhada/services/detalhadaService.js), [detalhadaController.js](https://consultafns.saude.gov.br/app/pages/detalhada/controllers/detalhadaController.js), [propostaService.js](https://consultafns.saude.gov.br/app/pages/proposta/services/propostaService.js) e [propostaController.js](https://consultafns.saude.gov.br/app/pages/proposta/controllers/propostaController.js). São recursos internos da página pública, sujeitos a mudanças e sem pressupor contrato de API estável.

| Pedido relativo a `https://consultafns.saude.gov.br/recursos/` | Filtros e resposta usados |
| --- | --- |
| `consulta-detalhada/entidades` | `ano`, `tipoConsulta=1`, `cpfCnpjUg`, `count`, `page`; `resultado.dados`, `total`, `totalPaginas`, `pagina` (base zero). Confere `cpfCnpj` exato e resolve `uf`, `codigoMunicipioIBGE`, `esferaAdministrativa`. |
| `proposta/consultar` | `ano`, `sgUf`, `coMunicipioIbge`, `coEsfera=MUNICIPAL`, `count`, `page`; grupos `coTipoProposta` e `dsTipoRecurso`. Os grupos de emendas são detalhados com `tpProposta` e `tpRecurso`; a resposta traz `nuProposta`. Paginação: `resultado.itensPagina`, `totalItens`, `totalPaginas`, `numeroPagina` (base zero). |
| `proposta/obter-proposta` | `nuProposta`; `resultado` contém `cnpj`, `nuProposta`, `parlamentares[].coEmendaPolitica` (oito dígitos), `nuAnoExercicio`, `vlIndObjeto`, `coTipoProposta`, `situacao.descricaoSituacaoproposta`, `situacao.dataSituacaoProjeto`. |

A rota exige unidade orçamentária de saúde e beneficiário publicados no SIOP. Somente a combinação **exercício de autoria + oito dígitos da emenda + CNPJ exato da proposta** associa uma linha. O ano da proposta é filtro de descoberta, não prova do exercício da emenda. A cobertura é sempre `partial`: apenas propostas FAF do exercício pesquisado e município identificado; propostas de outros anos, outras modalidades e beneficiários estaduais/federais não têm cobertura automatizada nesta versão. Falta de município/beneficiário ou extrapolação de limite preserva o snapshot anterior, sem confirmar ausência nem valor zero.

O valor normalizado é `parlamentares[].vlIndObjeto` da emenda vinculada, com etapa `proposal` e `payment=false`. `vlEmpenhado` e `vlPago` também são publicados nos campos separados `proposalPublishedCommitted` e `proposalPublishedPaid`; `pagamentos[]` permanece no bruto. Esses valores podem agregar várias emendas e nunca alimentam a execução da emenda. A tabela identifica “Pagamento publicado na proposta”, sem atribuição individual. `nuOb` não publica a identidade financeira integral com UG/gestão; não é completado por inferência. A situação “Proposta Paga” descreve a proposta e não prova pagamento integral da emenda ou crédito bancário. Campo monetário ausente permanece `null`. `coTipoProposta` ausente, nulo ou vazio omite o campo normalizado opcional `object`; a linha vinculada e o bruto são preservados, sem gravar `undefined` no Firestore.

O escopo de beneficiários é a quantidade efetivamente vinculada à emenda nas fontes oficiais, sem teto fixo de dez ou cem CNPJs. Permanecem os limites técnicos de descoberta por beneficiário: vinte grupos e sessenta propostas, até duzentos itens/cinco páginas por listagem. O monitor concede a cada emenda uma fatia de até sessenta pedidos externos, com orçamento global inalterado de 240 pedidos e cinco minutos por execução; cada fatia conserva também o prazo máximo de noventa segundos. A quantidade de beneficiários não rejeita a emenda antecipadamente: esgotar a fatia operacional adia sua continuação com checkpoint. Excesso dos limites técnicos de grupos ou propostas é diagnosticado como `RESPONSE_LIMIT_EXCEEDED`. Cada pedido tem até quinze segundos e 2 MB; o total bruto processado por fatia é limitado a 8 MB. Pedidos FNS são sequenciais, espaçados em pelo menos 250 ms por instância. Não há varredura nacional.

Esgotar uma fatia ou o orçamento global não é falha do FNS: a emenda fica `deferred`, mantém o último snapshot confirmado e volta à fila após o cooldown de cinco minutos. Na execução seguinte, alvos adiados ou falhos são concluídos antes de iniciar outro ciclo dos alvos já confirmados, inclusive numa atualização forçada; quando não há pendência, a atualização forçada volta a consultar todos. Respostas JSON válidas da tentativa ativa são comprimidas, isoladas por tenant/escopo/emenda/ciclo e recebem `expiresAt` de sete dias em checkpoint backend-only; URL e corpo nunca entram nos logs. Na continuação, respostas conferidas por hashes de URL e payload são reutilizadas sem novo HTTP, enquanto respostas inválidas, incompletas ou de ciclo encerrado nunca são promovidas. Cada emenda recebe sua própria fatia antes que outra possa consumir capacidade adicional. Uma coleta só confirma ausência ou total de propostas depois que todas as páginas e todos os detalhes daquele ciclo terminam. Checkpoints de ciclos novos sobrescrevem as mesmas chaves de resposta, limitando crescimento; `expiresAt` permite a política TTL, sem ser requisito para a correção da retomada.

O snapshot normalizado tem no máximo quatrocentas linhas. O snapshot FNS do monitor respeita cooldown de uma hora após coleta sem falhas e cinco minutos após erro ou adiamento. HTTP 429 encerra novos pedidos da coleta e compartilha uma pausa entre coletas na mesma instância, sem compartilhar dados de tenants. `Retry-After` aceita segundos ou data HTTP futura; valor ausente, inválido ou fora do intervalo de timestamps do Firestore usa cinco minutos. O instante `retryAfterAt` é persistido no snapshot e na execução; o próximo monitor respeita o maior intervalo entre cooldown e `Retry-After`, inclusive em outra instância para o mesmo tenant/exercício. O bloqueio exige escopo correspondente e prazo futuro, independentemente de `connectorVersion`: uma falha parcial de persistência durante a migração legada pode gravar o prazo antes da versão. A versão atual continua obrigatória somente para reutilizar o cache/cooldown. Não há espera seguida de retry dentro da coleta bloqueada; sucessos anteriores permanecem parciais e falhas conservam o snapshot. O cache de navegação continua conforme o ADR 010. Não há coordenação global de quota entre instâncias.

Cada falha do monitor FNS conserva uma classificação segura e específica, como HTTP 429, recusa HTTP 401/403, outro status HTTP, timeout, indisponibilidade, JSON inválido, formato inesperado, paginação inconsistente, limite excedido, contrato inválido ou vínculo oficial não publicado. O texto livre recebido do runtime ou da fonte não é persistido nem exibido. Snapshot, `connectorRuns`, etapa da operação observável, evento estruturado `integration.failure` e painel compartilham `failureId`, `connectorRunId` e `operationId`; o painel também mostra a emenda afetada, a explicação sanitizada e a próxima tentativa permitida. Falha ao gravar `connectorRuns` não altera o snapshot financeiro e é registrada separadamente como `CONNECTOR_RUN_PERSISTENCE_FAILED`.

Adiamentos usam `COLLECTION_BUDGET_DEFERRED`, evento `integration.deferred`, estado `partial`, `deferredTargets` e contagem própria; não entram em `failedTargets` nem são apresentados como indisponibilidade do portal. Falha ao ler ou gravar checkpoint gera `CHECKPOINT_READ_FAILED` ou `CHECKPOINT_WRITE_FAILED`; falha no estado do ciclo gera `WORK_STATE_PERSISTENCE_FAILED`. Nenhuma delas interrompe ou substitui o resultado financeiro da tentativa.

A evidência bruta recebe URL, hash SHA-256 e instante da coleta e segue a persistência privada existente por tenant. O ID de fonte `investsus-fns` é preservado por compatibilidade; novas linhas usam `fns-proposta-<hash(CNPJ, proposta, emenda)>`, estável quando valor/situação mudam. Na primeira substituição, o snapshot InvestSUS com IDs `recurso-*` é arquivado em `sources/{sourceId}/legacySnapshots/investsus-token-v1`, preservando seus metadados. Brutos, versões e notificações históricas não são removidos. Linhas públicas não reencontradas permanecem marcadas como snapshot anterior; ausência parcial não as apaga. Na migração parcial, IDs legados de emendas com falha ou consulta incompleta permanecem também no snapshot ativo, com a indicação de evidência anterior e seus valores/datas originais. Apenas emendas que obtiveram novas linhas públicas substituem o legado ativo; uma resposta parcial vazia não apaga o legado. Atualizações são associadas por ID e pelos códigos com sucesso, sem duplicar a linha nova. O arquivo histórico original permanece imutável. A coleta parcial FNS não gera alertas de comparação completa. Credenciais FNS antigas são ignoradas e descartadas ao salvar configuração; fontes autenticadas SIOP/Transparência mantêm seu contrato.

### Validação FNS local, somente leitura

Por autorização explícita do usuário em 20/11/2026, a consulta FNS pode ser validada em desenvolvimento antes de PR/publicação por um serviço Node dedicado em `127.0.0.1:5174`, separado das Firebase Callable. Não é proxy, emulador ou substituto de `createPerson`/`manageAmendments`. A rota exclusiva é `POST /local-fns-validation/v1/proposals`, com saúde pública em `GET /local-fns-validation/v1/health`.

`functions/src/fns-local-validation.ts` verifica o ID token Firebase contra o projeto fixo `campanha-ulissis-lima-hml`; não usa credenciais administrativas. O mesmo token do usuário é usado apenas em dois GETs Firestore, sujeitos às regras remotas: próprio perfil e tenant já autorizado. Exige administrador ativo sem escopo territorial, tenant próprio ativo em mandato, código do autor cadastrado e prefixo da emenda correspondente. Não aceita token/projeto de produção, URL de fonte, outro tenant ou flags de emulador. Apenas origens HTTP loopback na porta 5173 são permitidas. Nenhum token/perfil é cacheado ou registrado.

A referência pública (emenda completa + CNPJ) é informada pelo usuário e validada no portal oficial; não é apresentada como informação obtida no SIOP. O serviço reutiliza o coletor confirmado e seus limites. Não consulta login SIOP, Secret Manager, bancos ou outras integrações, não grava em Firebase e não cria agendamentos. Respostas incluem evidência bruta, URL, hash e timestamp, apenas em memória e no navegador. Há uma coleta ativa por processo; respostas ficam em cache por cinco minutos, até dez chaves isoladas por tenant/emenda/CNPJ. Autorização é refeita antes de qualquer cache hit. Falha não cria resultado vazio nem confirma pagamento.

Em dev loopback, a tela Emendas abre essa validação local; “Outras consultas de emendas” abre explicitamente o fluxo remoto existente. Produção e Hosting de homologação mantêm o fluxo remoto. A inicialização do serviço e os limites da validação estão no [Módulo Emendas](modules/amendments.md#validação-local-do-fns).

### Inspeção pública de 20/11/2026

Foram lidos o índice oficial, scripts do portal e respostas reais públicas de entidades, agrupamento/listagem de propostas e detalhe de uma proposta municipal de 2025. A listagem usa página solicitada base um e retorna índice base zero. O detalhe publicou os campos de autoria, indicação, situação, empenhado, pago agregado e OB listados nesta seção. A fixture `functions/test/fixtures/fns-public-proposal.json` reproduz o esquema observado com identificadores, nomes e valores fictícios. Não é resposta real de teste nem comprovação de pagamento. Uma execução real do coletor completo realizou seis pedidos públicos e encontrou uma proposta vinculada, com `objectStage=proposal`, `coverageStatus=partial` e `payment=false`. A validação não envolve Firebase, login, emuladores ou escrita em sistemas externos.

## Viabilidade das fontes setoriais de emendas — 12/11/2026

| Rota | Evidência oficial | Contrato e conclusão |
| --- | --- | --- |
| Assistência social | [Portal de Dados do FNAS](https://paineis.mds.gov.br/public/extensions/RFF/RFF.html); [painel público EstruturaSUAS](https://paineis.mds.gov.br/public/extensions/Acompanhamento_de_Programacoes_do_Estrutura_SUAS/Acompanhamento_de_Programacoes_do_Estrutura_SUAS.html); [orientação sobre EstruturaSUAS e repasses](https://fnas.mds.gov.br/novo-fluxo-para-execucao-financeira-de-emendas-parlamentares-no-suas/) | O painel EstruturaSUAS exporta emenda, programação, situação, valor e OB. O painel de repasses exporta programação, OB e valor transferido. O vínculo atual de 2026 concilia as duas fontes por campos exatos; programação sem OB não é repasse. |
| Educação | [FNDE — SIMEC](https://www.gov.br/fnde/pt-br/assuntos/sistemas/simec); [dados abertos do FNDE](https://www.gov.br/fnde/pt-br/acesso-a-informacao/dados-abertos) | O nome oficial do fundo é **Fundo Nacional de Desenvolvimento da Educação (FNDE)**. “FDES” não foi confirmado como sigla desse órgão ou API de emendas. Essas páginas não publicam contrato de API com endpoint, autenticação, paginação, limites e código completo da emenda. FNDE fica `not_connected`. |

Os conectores genéricos anteriores aceitavam URLs institucionais configuradas sem contrato oficial versionado. Snapshots `estruturasuas` e `simec-fnde` permanecem como evidência histórica, com os identificadores originais; não atestam consulta ao FNAS ou a uma API de emendas do FNDE.

### Exportação pública FNAS e vínculo por programação — 24/11/2026

O [Painel de Emendas do FNAS](https://paineis.mds.gov.br/public/extensions/RFF/emendas.html) oferece [microdados de repasses](https://paineis.mds.gov.br/public/extensions/RFF/microdados-emendas.html) em XLSX. O arquivo publica município/UF, fundo recebedor, programação, GND, OB, parlamentar e valor de repasse; **não contém número de emenda**. O [painel público de acompanhamento do EstruturaSUAS](https://paineis.mds.gov.br/public/extensions/Acompanhamento_de_Programacoes_do_Estrutura_SUAS/Acompanhamento_de_Programacoes_do_Estrutura_SUAS.html) exporta na mesma linha **EMENDA, PROGRAMAÇÃO, GND, ente, CNPJ, situação, valor programado, empenho, OB e valor pago**. A programação liga a emenda à execução; GND, UF, IBGE, município, autor, OB e valor devem coincidir entre as duas exportações para materializar o repasse. O CNPJ da programação é exibido no registro conciliado com indicação da fonte que o publicou; o nome do fundo continua atribuído à exportação de repasses, sem inferência por semelhança de nome.

`scripts/reconcile-fnas-export.mjs` e a [lista de pendências de 09/03/2026](https://fnas.mds.gov.br/wp-content/uploads/2026/03/ENTES-PENDENTES_09.03.26-1.pdf) permanecem como revisão histórica, não como vínculo primário da coleta. O coletor `functions/src/amendments-fnas.ts` abre sessões públicas Qlik para as duas tabelas, exporta os XLSX via `ExportData`, baixa as URLs temporárias com os cookies das sessões e cruza os campos exatos. O monitor ativa o fluxo para emendas de 2026 roteadas ao FNAS por classificação orçamentária. Ele guarda os dois XLSX brutos, hashes, horário da tentativa, recargas publicadas e linhas operacionais; em falha, preserva o snapshot anterior. Para outros exercícios, FNAS continua `not_connected`. A cobertura permanece `partial` porque as exportações públicas não fornecem certidão de completude nem contrato estável de API; ausência de linha não comprova ausência de programação ou repasse.

Linhas com OB conciliada usam `source=fnas`, `operationKind=fund_transfer`, fundo recebedor, programação, GND, OB e valor do repasse. Programações sem OB usam `operationKind=fund_programming`, ente cadastrado, valor programado e empenho publicado, sem afirmar repasse. A interface contabiliza os dois grupos separadamente de propostas e não soma seus valores ao indicador Pago do Portal da Transparência. A URL Qlik em `/public/tempcontent/` é temporária e jamais reutilizada como endereço estático. O identificador de parceria da tabela EstruturaSUAS é preservado apenas como referência; não transforma repasse em proposta de Parcerias.
| Meta WhatsApp | mensagens, templates, webhook e status | tokens/segredos protegidos | validar assinatura e consentimento/destino |
| Meta Instagram | métricas e snapshots | OAuth/segredos protegidos | vínculo com tenant e validade do token |
| OpenAI/Workers AI | classificação, análise e transcrição | chave protegida | limitar dados enviados e validar saída |

## Regras de implementação

- Nunca confiar em nome livre quando existe identificador oficial.
- Persistir a origem, o identificador externo e o instante de coleta quando necessário à auditoria.
- Separar erro de autenticação, indisponibilidade, limite, resposta vazia e dado ausente.
- Não repetir automaticamente operações com efeito financeiro sem idempotência.
- Aplicar deduplicação em webhooks, notificações e lotes.
- Não registrar tokens, senhas, certificados, payloads pessoais completos ou respostas de login.
- Testes externos devem usar credenciais e destinatários de teste autorizados.

## Google News RSS — Notícias na web

Integração opcional do [Módulo Mandato](modules/mandate.md#notícias-na-web--cache-e-cooldown-passos-1-a-4), separada da comunicação oficial Câmara/Senado/STF. Consulta exclusivamente `https://news.google.com/rss/search`, com `hl=pt-BR`, `gl=BR`, `ceid=BR:pt-419` e `q` formado pela frase entre aspas do nome persistido do parlamentar, `after:YYYY-MM-DD` e `before:YYYY-MM-DD`. Não há filtro de localidade. `before` recebe o dia seguinte ao fim solicitado, pois é exclusivo; os metadados retornados são também filtrados pelo dia UTC da publicação dentro do período inclusivo validado (até 32 dias reais).

- Apenas metadados: título, data, link Google News e veículo. Descrição/conteúdo do artigo não integra a resposta; HTML de título/veículo é convertido em texto com Cheerio, sem execução ou renderização HTML.
- Endpoint não configurável pelo cliente; redirecionamentos do fetch são rejeitados. Nenhum link de item, veículo ou artigo é acessado ou resolvido. Links retornados precisam ser HTTPS de `news.google.com/rss/articles/`, sem credenciais ou porta alternativa.
- Timeout de 18 segundos, limite de 2 MB do corpo e 100 itens por feed; exceder limites gera erro explícito. Não há paginação ou garantia de cobertura histórica/exaustiva.
- Exige MIME XML/RSS, XML bem formado e estrutura RSS 2.0; rejeita DTD/entidades declaradas, campos obrigatórios inválidos e links inesperados. XML é processado por `fast-xml-parser` já existente, sem novas dependências.
- HTTP/rede/redirecionamento/timeout retornam `unavailable`; formato inválido retorna `data-loss`; volume excedido retorna `resource-exhausted`. RSS válido sem itens é sucesso vazio, sem inferir ausência factual de notícias.
- Proveniência persistida no cache inclui fonte, URL do feed, frase/período, identidade resolvida e instante de sucesso. Não há armazenamento de RSS bruto ou artigos. O cache limita o resultado normalizado a 800.000 bytes UTF-8 serializados; os limites de 100 itens e comprimento de campos sozinhos não garantem documento menor que 1 MiB, especialmente com Unicode. Exceder o orçamento retorna `resource-exhausted`, preservando o último sucesso, sem truncamento silencioso.
- Reutilização e concorrência seguem a [política de cache do Mandato](modules/mandate.md#notícias-na-web--cache-e-cooldown-passos-1-a-4); estrutura e retenção estão no [Modelo de domínio](domain-model.md#cache-de-notícias-na-web). Disponibilidade e formato do feed externo podem mudar; a integração não pressupõe SLA nem confirma a identidade de pessoas mencionadas nas notícias.

## Entrega de alertas de Comunicação

A entrega por e-mail usa `POST https://api.resend.com/emails` com `Authorization: Bearer` e `Idempotency-Key` por evento/destinatário. A chave `MANDATE_ALERT_RESEND_API_KEY` segue a origem de credenciais do ambiente: Firestore protegido em HML e Secret Manager nos demais. `MANDATE_ALERT_EMAIL_FROM` deve conter um remetente de domínio verificado, configurado na infraestrutura da Function. Nenhum valor de credencial é enviado à SPA ou salvo em alertas. Respostas HTTP 429/5xx são tentadas novamente até três vezes com a mesma chave; timeout após iniciar envio vira `delivery_unknown` e exige conciliação antes de repetir. A entrega WhatsApp usa a integração Meta existente, com template separado e autorização por contato. A rotina de monitoramento não envia mensagem durante a primeira leitura de uma fonte.

## Fonte normativa por área

- Emendas e pesquisa: [Módulo Emendas](modules/amendments.md).
- Pagamentos BB: [Módulo Financeiro](modules/finance.md).
- TSE e atividade pública: [Módulo Mandato](modules/mandate.md).
- Meta/WhatsApp: [Módulo Comunicação](modules/communications.md).
- Evidências datadas: [Registro de validações](validation-log.md).

## Credenciais no Firestore remoto de homologação

Em `campanha-ulissis-lima-hml`, o backend resolve tokens de integrações no Firestore remoto. Não usa valores de tokens do ambiente, Secret Manager ou outro projeto como fallback. Configuração ausente/desativada/inválida retorna `failed-precondition`; falha de leitura, inclusive negação IAM, retorna `unavailable` com mensagem sanitizada. `FIRESTORE_EMULATOR_HOST` é recusado neste modo. Produção e testes demo preservam a origem anterior; selecionar explicitamente `INTEGRATION_CREDENTIALS_SOURCE=firestore` fora de HML é erro. A implementação é `functions/src/integration-credentials.ts`.

O cadastro existente continua sendo a fonte das configurações por tenant: `amendmentMonitors/{tenantId}.encrypted` para Portal/SIOP/fontes setoriais, `bbBankConfigurations/{tenantId}--{environment}/versions/{version}` para BB e `whatsappAssistantPrivate/integration.encrypted` para o assistente global. Os payloads e seus AAD existentes não mudam. Um conector público como a rota FNS FAF, quando presente na branch, não passa a exigir token por causa deste resolver. O cliente continua sendo autorizado antes da leitura. Em HML, BB recusa configuração ausente e não recorre ao JSON legado `BB_PIX_SANDBOX_CONFIG`; a primeira gravação autorizada cria uma revisão cifrada com controle de concorrência. A revisão histórica de um lote continua sendo respeitada.

Para os tokens globais que antes existiam somente no Secret Manager, o contrato novo é `integrationCredentials/{NAME}`, backend-only inclusive para administradores da plataforma no navegador. Não há endpoint público ou callable de leitura de valores, nem migração automática. O provisionamento é uma operação administrativa separada, autorizada, com credenciais próprias de HML. Nenhum documento remoto foi criado pela implementação.

| Campo | Contrato |
| --- | --- |
| ID `NAME` | Um dos nomes permitidos: `BB_WEBHOOK_EDGE_KEY`, `CAMPAIGN_ANALYTICS_OPENAI_API_KEY`, `CAMPAIGN_INSTAGRAM_APP_ID`, `CAMPAIGN_INSTAGRAM_APP_SECRET`, `FINANCE_SYNC_TOKEN`, `META_ACCESS_TOKEN`, `META_IG_USER_ID`, `META_INSTAGRAM_ACCESS_TOKEN`, `META_PHONE_NUMBER_ID`, `OPENAI_API_KEY` |
| `projectId` | Exatamente `campanha-ulissis-lima-hml` |
| `scope` | Exatamente `platform`; `tenantId` não é permitido neste registro global |
| `enabled` | `true` para uso |
| `version` | UUID de revisão; deve mudar ao atualizar o valor |
| `encrypted` | Envelope AES-256-GCM: `iv` de 12 bytes, `tag` de 16 bytes e `ciphertext`, todos em base64; conteúdo JSON com um campo `value` string não vazia |
| AAD | `integration-credentials:campanha-ulissis-lima-hml:{NAME}:{version}` |

A chave de proteção continua sendo a **mesma** `BB_BANK_CONFIG_KEY`, de 32 bytes em base64, fornecida pela infraestrutura protegida ao processo. Ela não é um token de integração e não é armazenada junto aos envelopes neste contrato. No Functions Emulator, o mecanismo já existente `functions/.secret.local` pode fornecer somente essa raiz de proteção de HML; nunca versionar, copiar de produção ou gerar uma substituta para abrir documentos existentes. As bindings HML de Secret Manager são retiradas para evitar a resolução automática de tokens pelo emulador; a ausência da raiz gera erro explícito ao abrir/gravar uma configuração cifrada. Na nuvem, a entrega dessa raiz deve ser resolvida separadamente antes de ativar este modo; este patch não provisiona infraestrutura de deploy.

A identidade inicial do Admin SDK também permanece externa ao banco: ADC/identidade selecionada pelo launcher existente. Ela precisa autenticar o primeiro acesso ao próprio Firestore. Uma referência `projects/.../secrets/...` não contém o segredo e não é aceita como envelope cifrado. O 403 de Secret Manager não autoriza habilitar API, alterar IAM ou buscar outra identidade automaticamente.

Não há cache de valores entre leituras: atualização, exclusão e negação de acesso afetam a próxima resolução. O leitor retorna internamente proveniência separada do valor (`source`, `projectId`, `documentPath`, `version`, `readAt`), nunca inclui ciphertext ou chave nela e não registra valores em logs. Os consumidores recebem somente o valor no backend. As configurações por tenant mantêm seu versionamento existente; BB também retorna proveniência interna da revisão. Três processos de Functions podem consultar os mesmos registros HML sem copiar credenciais para overlays, frontend ou arquivos de branch; cada processo mantém sua identidade e seu ambiente validados.

A verificação remota limitada de metadados de 20/11/2026 encontrou os cadastros operacionais de emendas/pesquisa inspecionados sem envelopes de credenciais. Esse recorte não demonstra ausência em todo o Firestore. A localização de cadastros existentes depende da indicação do responsável; um caminho compatível deve ser aproveitado sem exigir migração automática. O mecanismo está implementado; o uso real depende do provisionamento autorizado dos valores e da disponibilidade da raiz de proteção. Testes de isolamento, falha, atualização e proveniência: `functions/test/integration-credentials*.test.cjs`. Bloqueio de acesso direto: `functions/test/tenant-rules.test.cjs`.

Branches antigas que só possuem a URL fixa de produção para sincronizar contratos recusam essa operação em HML antes de ler o token ou emitir HTTP. Nas branches com endpoint aprovado por ambiente, esse contrato permanece e somente a leitura do token passa a aceitar resolução assíncrona após a validação do destino.

### Cadastro inicial bancário e correções da revisão

`settingsGet`, após autorização, distingue registro ausente de falha de acesso. Para ausência comprovada no próprio tenant/ambiente, devolve `configurationState=not_configured`, `version=null`, `ready=false`, indicadores `stored=false` e conta vazia. Essa consulta não precisa abrir a chave de criptografia e libera apenas o formulário de cadastro. A interface mostra o estado explicitamente e mantém teste/ativação indisponíveis. Ausência ou erro em operações bancárias continua sendo recusa; `not_configured` é um contrato administrativo, não confirmação de conta, credencial válida ou sucesso de integração.

A primeira gravação aceita a revisão `null` retornada pela tela, ou sua omissão quando o documento ainda não existe. Depois da criação, a revisão corrente é obrigatória. A transação revalida escopo e revisão; duas primeiras gravações simultâneas não podem sobrescrever uma à outra. O resultado possui nova revisão e nenhum valor secreto. `ready` exige credenciais/certificado e, em produção, dados válidos da conta; não substitui o teste de conexão. Um registro parcialmente preenchido pode ser salvo para continuidade do cadastro, mas não libera operações sem os requisitos existentes. O certificado e a senha continuam preservados em edições sem substituição, e lotes históricos continuam usando sua própria revisão.

O backend confere o projeto do app Admin e do cliente Firestore efetivamente conectado antes de get/list/write de credenciais: banco, configurações de emendas, assistente, conexões Instagram e globais. Variáveis HML não autorizam acessar um app/cliente inicializado em produção. Cliente de projeto desconhecido ou divergente é erro tipado antes de qualquer acesso protegido.

Na análise do Instagram, ausência/negação de credencial e falha do fornecedor são erros explícitos; a callable não os converte em análise heurística local. Métricas continuam disponíveis pela ação própria. OAuth, Graph/paginação, análise e estratégia/pesquisa usam erros estáveis da aplicação; não devolvem texto, corpo ou exceção bruta do fornecedor. Resumos `lastError` de atualização Instagram também são estáveis. Esta correção R4 trata os consumidores afetados em `instagram-analytics.ts`, incluindo comportamento preexistente, sem afirmar uma revisão geral de não vazamento do produto. O registro OAuth existente no Firestore mantém seu formato anterior; esta mudança não o migra para o envelope global.

Antes de qualquer provisionamento autorizado, é necessário comprovar a negação de acesso direto dos caminhos privados nas regras publicadas. A leitura somente de configuração da release Firestore HML em 20/11/2026 obteve o ruleset `25e109d5-afb4-4004-a800-4ff162065849`, atualizado em `2026-11-20T02:32:55.017119Z`, com SHA-256 `9f70f502eb408242e948be56a4be9e9dd34018572c07608ea2dd6c426ce51f90`. Uma cópia exata foi testada em emulador isolado: get, list, criação, atualização e exclusão foram negados em oito caminhos privados para anônimo, admin do tenant, admin de plataforma, admin de outro tenant e líder (200 recusas). Isso comprova o comportamento daquele ruleset nesse ensaio; não é uma leitura de segredos, publicação de regras ou smoke de integração autenticada. Nenhuma permissão/API foi alterada e nenhum cadastro remoto foi escrito. Mudanças posteriores da release exigem nova verificação.

### Cadastro do painel, máscara e falha de descriptografia

Os campos vazios de senha/token não são uma consulta de existência. O navegador recebe indicadores, nunca os segredos salvos; depois de salvar, os inputs são limpos. `siopLoginStored`, `siopTokenStored`, `portalKeyStored` e `stored` significam que o backend conseguiu abrir o cadastro correspondente. No SIOP, CPF/senha salvos têm prioridade sobre token manual; o seletor da interface e seus indicadores devem ser considerados ao interpretar um input vazio.

| Painel/consumidor | Caminho de gravação e leitura | Resposta segura |
| --- | --- | --- |
| Emendas — Portal/SIOP | `amendmentMonitors/{tenantId}.encrypted`, AAD `amendments:{tenantId}` | flags `portalKeyStored`, `siopTokenStored`, `siopLoginStored`; sem envelope, `settings=null` |
| Assistente WhatsApp — conexão da plataforma | `whatsappAssistantPrivate/integration.encrypted`, AAD `whatsapp-assistant-v1` | `integration.stored`; tokens, app secret e verify token não voltam ao browser |
| Banco do Brasil | `bbBankConfigurations/{tenantId}--{environment}/versions/{version}` | `configurationState`, `ready`, `stored` e revisão |
| Conexão OAuth Instagram | `instagramConnections/{tenantId}` | estado conectado/metadados; token de acesso usado somente no backend; formato existente preservado |
| Tokens globais de infraestrutura/IA/Meta | `integrationCredentials/{NAME}` no contrato HML | consumo backend; não é automaticamente o cadastro dos painéis anteriores |

Não há migração nem espelhamento implícito entre esses caminhos. Um token Meta do assistente não pode ser presumido equivalente ao de outro canal/conta só por ter nome semelhante. Os painéis existentes de Emendas e Assistente continuam usando seus cadastros originais, não uma cópia em `integrationCredentials`.

A autenticação administrativa inicial e a chave AES são pré-requisitos distintos. Renovar o login CLI permite acessar o banco, mas não entrega `BB_BANK_CONFIG_KEY`. O launcher dos ambientes constrói um ambiente restrito; a disponibilidade da MESMA chave precisa ser comprovada no worker e pelo mecanismo protegido existente. Não gerar outra chave, copiar de produção nem tentar obtê-la do próprio envelope cifrado. Um arquivo `.secret.local` existente, sozinho, não demonstra que essa chave foi declarada ou carregada.

Erros de leitura global e abertura dos envelopes carregam um `details.reason` estável, sem segredo, caminho privado ou causa bruta: `credential-read-unavailable` (`unavailable`), `credential-not-configured`, `credential-protection-key-unavailable` e `credential-decryption-failed` (os três últimos `failed-precondition`). Chave ausente e chave/cadastro incompatível não viram cadastro vazio nem máscara de sucesso. A abertura compartilhada mantém AES-256-GCM, envelope e AAD anteriores; não regrava nem converte schema.

O fluxo de snapshot sanitizado, descrito em [Operação](operations.md), exclui credenciais e pode preservar metadados de monitor sem envelope utilizável. Portanto, dados operacionais importados não comprovam que o acesso a Portal/SIOP foi importado; isso deve ser verificado no tenant correto, sem inferir ausência universal ou consultar produção. Antes de investigar um caso de interface, identifique a tela/URL e o cliente selecionado e delimite projeto/database/caminho. Não peça valores de login, senha ou token.


## Emendas por fontes públicas

O contrato e as limitações estão no [Módulo Emendas](modules/amendments.md#modo-público-cobertura-e-mudanças) e no [ADR 015](adr/ADR-015-emendas-fontes-publicas.md). A coleta principal usa os arquivos oficiais em `dadosabertos-download.cgu.gov.br`, os módulos Especiais/Parcerias em `api-publica.transferegov.gestao.gov.br` e os relatórios XLSX datados publicados em Orçamentos Anuais do Planejamento. Os endereços são definidos no backend; o navegador não escolhe endpoints.

As consultas públicas preservam os campos da fonte e sua posição. Relatório de impedimentos não é um status atual; histórico de plano não é histórico de pedido SIOP. Credenciais do complemento autenticado seguem o resolver remoto aprovado, sem alteração de origem, chave ou envelopes. Se o login SIOP for aceito, mas a API de itens devolver HTTP 401, o conector abre uma única sessão nova e repete a consulta uma vez. Token manual não é renovável. Uma segunda recusa mantém o erro explícito e o último retrato válido; não confirma ausência de registros.


### Materialização operacional de Parcerias

`amendments-parcerias.ts` usa paginação completa e estável de distribuição, proposta e parceria, com validação de identidade em cada vínculo. A coleta principal materializa os três tipos antes de retornar a lista; falha preserva o snapshot anterior. `nu_externo`, quando único nos instrumentos vinculados, relaciona o ID interno ao número público, sem substituir o ID original. Identidade do recebedor vem de `cnpj_ente_recebedor`/`nm_ente_recebedor`, com município e UF explicitamente publicados; não é obtida de favorecidos de pagamentos. A semântica financeira e os limites de reconciliação estão no [Módulo Emendas](modules/amendments.md#cards-operacionais-e-reconciliação).

O coletor de Discricionárias e Legais lê a versão identificada por ETag de `siconv_emenda.zip` no [novo repositório oficial](https://api-publica.transferegov.gestao.gov.br/downloads/). Conserva o hash do CSV e o extrato do recorte. Para emendas individuais, confere o código do autor, o exercício do programa e, quando há proposta, o ano do número oficial, o ID e o CNPJ do proponente no cadastro de propostas. A parcela usa VALOR_REPASSE_PROPOSTA_EMENDA. Os campos bancários e de contato do cadastro ficam fora da evidência. Uma falha do arquivo ou um vínculo incoerente preserva o último retrato da fonte no escopo do tenant.

## Cadastro empresarial complementar para Emendas

O adapter `functions/src/amendment-company-profile.ts` tenta primeiro `https://cnpj.biz/{14 dígitos}` pelo servidor. Se a página falhar, consulta `https://minhareceita.org/{14 dígitos}` como contingência pública. Os dois hosts são fixos, com tempo e tamanho limitados, sem URL fornecida pelo cliente nem redirecionamentos. O HTML exige `taxID` coincidente no JSON-LD; o JSON de contingência também exige CNPJ exato. Não contorna contatos mascarados, bloqueios ou desafios do site. O cadastro de contingência inclui CNAEs secundários e, quando publicados, nomes e qualificações do quadro de sócios e administradores; CPF dos sócios e contatos não são coletados. O retorno identifica qual fonte forneceu o cadastro, URL, data da coleta e estado desatualizado. Essas fontes são auxiliares para identificação cadastral; não comprovam indicação, proposta, empenho ou pagamento. Falha das duas consultas é indisponibilidade, nunca confirmação de inexistência da empresa.
