# Mandato Prime — eventos, inscrições e acervo C08

Contrato local executável `version:1` para RF-26/27, núcleo de RF-28 e avisos/pesquisas operacionais de RF-29. Implementação: [eventos](../../functions/src/mandato-events.ts), [acervo](../../functions/src/mandato-event-media.ts) e [avisos](../../functions/src/mandato-event-notices.ts); pesquisas têm seção própria abaixo. A extensão C08 v2 para seleção de participantes em fotos está especificada abaixo, mas ainda não implementada no backend. Não representa ativação, entrega real ou aprovação visual.

## Ativação e autorização

### Propostas orçamentárias vinculadas ao evento

`mandatoEvents.listEventProposalOptions` recebe exercício e cursor de emenda e consulta a mesma fonte autorizada de propostas das emendas usada no perfil da liderança. Exige leitura de emendas e escrita de eventos. `saveEvent.fields.budgetProposals` grava até 20 pares `{ id, amendment }`; o servidor confirma cada par na emenda do gabinete antes de salvar. `getEvent` preserva esses identificadores e devolve detalhes atuais apenas a quem possui leitura de emendas. Referências antigas em `amendmentReferences` continuam representando projetos de lei e não são convertidas em propostas orçamentárias.

`mandatoEvents`, `mandatoEventMedia` e `mandatoEventNotices` são Callables aditivas, desativadas por `MANDATO_EVENTS_ENABLED:false`. Nenhuma exige App Check, conforme o [ADR 048](../adr/ADR-048-desativacao-app-check.md). Testes locais de handlers não comprovam o transporte de um navegador.

Operações internas derivam tenant do perfil persistido, exigem governança C02 pronta, usuário/tenant ativos, grants por ação e papel legado conhecido. Líder continua limitado à própria raiz. Não aceitam tenant, emissor, raiz ou caminho de Storage escolhidos pelo cliente. Administração de plataforma não concede os grants.

Eventos/acervo usam `politica.eventos.read` e `politica.eventos.write`. Avisos usam `politica.segmentos.read` e, para preparar/cancelar/processar, `politica.comunicacao.send`. Não há acesso de recepção implícito ao cadastro completo. Convergência das regras/entradas legadas continua condição de ativação, conforme [C02](mandato-prime-governance-contract.md).

As árvores `mandatoEvents/{tenant}`, `mandatoEventInvites` e `mandatoRegistrationCapabilities` são privadas. Storage nega acesso direto. Não se cria `people`, liderança, apoio político ou vínculo de identidade verificada a partir da inscrição.

## Entradas e respostas de eventos

Todas as ações exigem `{version:1,action}`. IDs de evento, inscrição e operação são UUIDs; campos desconhecidos são recusados. Leituras paginadas aceitam `afterId` e `limit:1..20`, com `nextAfterId:null` no fim. Âncoras de eventos/inscrições precisam existir no escopo.

| Ação | Campos adicionais | Resultado |
| --- | --- | --- |
| `saveEvent` | `eventId,operationId,expectedRevision,fields` | Recibo com revisão; nova versão invalida convites anteriores. |
| `getEvent` | `eventId` | Dados, revisão, contagens e capacidades indisponíveis explicitadas. |
| `listEvents` | paginação opcional | Projeção de eventos no tenant/raiz. |
| `createInvite` | `eventId,operationId,expiresAt` | Token opaco e vencimento no início do evento. Clientes antigos podem informar prazo anterior de até sete dias. |
| `getPublicEvent` | `token` | Título, datas, local e textos versionados de consentimento. |
| `registerPublic` | `token,registrationId,name,phone?,email?,consentVersion,consents` | Estado, token de gestão e titularidade não verificada. |
| `withdrawRegistration` | token de gestão | Cancela inscrição e revoga todas as finalidades. |
| `revokeConsent` | token de gestão, `purposes` | Revoga WhatsApp, e-mail e/ou fotos sem cancelar participação. |
| `listRegistrations` | `eventId` e paginação | Nome/estado/identificação declarada e `checkedAt` ISO ou `null`, sem contatos. |
| `listMinuteBlocks` | `eventId,afterId?,limit?` | Blocos privados da ata, autoria, revisão e timestamps. |
| `saveMinuteBlock` | `eventId,blockId,operationId,expectedRevision,fields` | Recibo privado de criação/edição de bloco com revisão. |
| `checkIn` | `eventId,registrationId,operationId` | Instante do primeiro check-in interno. |
| `inspectOperation` | `operationId` | Recibo privado do operador, após autorização atual. |

`getEvent.waitingCount` desconta do acumulado as presenças e as retiradas anteriores à entrada, com atualização transacional. Para eventos antigos sem contador de retiradas o resultado é `null` e a portaria identifica a contagem parcial da página.

`getEvent` e `listEvents` também retornam `publicRegistrationEnabled`, permitindo preservar a configuração vigente durante a edição. Esse campo administrativo não é incluído em `getPublicEvent`.

`fields` contém somente título até 200 caracteres, `startsAt`, `endsAt` ISO ou `null`, local até 300, `active` e `publicRegistrationEnabled`. Datas inválidas e fim anterior ao início são recusados. Revisão é otimista; não existe transferência de raiz por edição.

O convite é HMAC com chave de 32 bytes em `MANDATO_EVENT_TOKEN_KEY`, codificada em base64url sem padding. Segue a [origem protegida do ambiente](../integrations.md#credenciais-no-firestore-remoto-de-homologação). O backend persiste hash do token, claims e hash da chave; não persiste token em claro no recibo. Repetição reconstrói o mesmo token enquanto a chave for a mesma. Após rotação, exige nova emissão; convites já distribuídos continuam válidos até vencimento ou invalidação por revisão/emissor. Rotação sozinha não é revogação. Nenhuma chave é gerada ou cadastrada automaticamente.

O servidor resolve tenant, evento, revisão, emissor e raiz pelo convite e revalida o emissor em cada consulta/inscrição. Emissor revogado, tenant alterado, evento desativado ou revisão diferente bloqueia uso. Não recebe destino ou origem do formulário público.

## Extensão aditiva de dados do evento e da inscrição

O envelope continua `version:1`. `saveEvent.fields` aceita opcionalmente `requester` (até 300 caracteres), `officeResponsible` (200), `assessors` e `amendmentReferences` (500 cada), como texto administrativo declarado ou `null`. Para identificar as pessoas efetivamente participantes, aceita também `officeResponsiblePersonIds` e `assessorPersonIds`, listas de até 50 IDs de membros ativos do mesmo gabinete. O servidor relê cada membro sob o tenant autorizado e rejeita IDs inexistentes, inativos ou de outro tenant; os IDs não são aceitos como autoridade fornecida apenas pelo navegador. Omitir preserva o valor anterior; `null` limpa os campos textuais e uma lista vazia limpa a seleção de pessoas. Os textos aparecem somente em `getEvent`, após autorização de leitura; os IDs de pessoas também são privados e não integram o evento público ou listagem.

`registerPublic` aceita opcionalmente `municipality` e `topic` (até 150 caracteres) e `organization` (até 200). São dados autodeclarados, privados e não verificam identidade ou vínculo. Campos presentes devem conter texto não vazio; ausência equivale a não informado. Participam da conciliação idempotente. Não mudam finalidades, permissões ou a projeção de inscritos. A entrega de credencial por WhatsApp e o check-in por QR permanecem indisponíveis no contrato atual.

## Consentimentos, repetição e presença

Inscrição exige nome até 200, versão `v1` e quatro escolhas booleanas explícitas: participação obrigatória, WhatsApp, e-mail e fotos opcionais. Opt-in de canal exige o respectivo contato. O servidor registra instante, finalidade/versão, origem e emissor. Contato é autodeclarado: não comprova titularidade, identidade civil ou apoio político. Ausência de opt-in mantém o canal desautorizado.

Mesmo ID/conteúdo de inscrição concilia o resultado; conteúdo diferente retorna conflito. Não se afirma unicidade de pessoa por nome, telefone ou e-mail. O limite local é 5.000 inscrições cumulativas por evento. Retirada não devolve essa cota nem apaga histórico. Esse limite não substitui quotas/observabilidade e homologação do fluxo público.

Tokens de gestão só permitem retirada/revogação, nunca leitura de contatos, alteração positiva de consentimento ou check-in. Essas ações negativas continuam disponíveis com novas inscrições desativadas e não exigem chave de assinatura. Retirada/revogação repetida é segura; repetição do cadastro original não reativa finalidades revogadas.

Inscrição não marca presença. Check-in exige operador autorizado, evento ativo e inscrição participante ativa. Registro único por evento/inscrição e transação impedem duplicação mesmo com operações diferentes. Recibo antigo continua sendo histórico, sem reativar inscrição. `registrationCount` é cumulativo; `checkInCount` conta atos internos únicos, sem confirmar identidade por fonte externa.

## Ata privada AP10

A extensão aditiva mantém `version:1` e exige grants explícitos C02 v2: `politica.eventos.ata.read` para `listMinuteBlocks` e `politica.eventos.ata.write` para `saveMinuteBlock`. Esses grants não são acrescentados automaticamente ao perfil legado de articulação territorial. Ler eventos não concede acesso à ata, e a permissão de escrever ata não autoriza emitir convites, registrar presenças ou editar o cadastro do evento. O catálogo e a atribuição por perfil seguem a [matriz de permissões](mandato-prime-permission-matrix.md).

`blockId` é UUID estável escolhido pelo cliente. `fields` contém exatamente `kind:text|agenda|follow_up`, `text` não vazio com até 10.000 caracteres e `completed:boolean`. Texto corresponde a Texto, Pauta e Encaminhamento na interface. Criação exige `expectedRevision:0`; cada gravação confirmada incrementa a revisão do próprio bloco. Revisão divergente retorna `aborted` com `REVISION_CONFLICT`; mesmo `operationId` e conteúdo retornam o recibo existente, e conteúdo divergente retorna `IDEMPOTENCY_CONFLICT`. A revisão do cadastro do evento permanece independente da revisão dos blocos.

Os blocos ficam sob `mandatoEvents/{tenant}/events/{eventId}/minuteBlocks/{blockId}` e não têm acesso direto do navegador. A leitura ordena por ID, usa `limit:1..20`, retorna `nextAfterId`, exige âncora existente no mesmo evento e revalida tenant/raiz/grant na transação. Cada item inclui `id,kind,text,completed,revision,authorUid,updatedByUid,createdAt,updatedAt`, com instantes ISO. Autoria e instante de criação são definidos pelo servidor e preservados na edição; o autor da atualização vem da identidade autenticada. Não há exclusão nem publicação pública de ata neste contrato.

O recibo fica no espaço privado do operador e registra a permissão necessária para sua inspeção. `inspectOperation` revalida a autorização atual e o escopo do evento antes de devolver um recibo confirmado. Uma operação desconhecida não confirma gravação. Auditoria registra ator, ação, evento e bloco sem copiar o texto. O frontend preserva o comando exato e o rascunho diante de resultado incerto, consulta o recibo e só permite repetir o mesmo pedido até conciliar. Em conflito, oferece releitura mantendo o rascunho para revisão explícita antes de nova gravação.

## Jornada Next.js AP07–AP10

O cliente em [events.ts](../../frontend/src/lib/backend/events.ts) e as [telas conectadas](../../frontend/src/components/screens/EventsAndAgendaViews.tsx) usam a Callable normal `mandatoEvents`, com cache privado no provedor de escopo e invalidação após mutações. A agenda usa o cursor retornado pelo servidor, mantém o recorte na URL ao visitar o detalhe e propaga `event` para ata, portaria e acervo. O cadastro separa salvar de emitir convite. O detalhe distingue inscrições cumulativas e check-ins internos, e só apresenta link público depois do recibo de emissão manual. O vencimento é preenchido automaticamente com a data e hora de início do evento salvo, inclusive se estiver a mais de sete dias. O servidor impede novas emissões com prazo posterior ao início ou já vencido.

A inscrição pública aceita token do caminho ou dos parâmetros `token`/`convite`, carrega somente a projeção pública e mantém as finalidades opcionais desmarcadas. Resultado confirmado mostra o código real da inscrição e oferece retirada e revogação; não apresenta QR visual fictício nem interpreta inscrição como presença ou identidade verificada. Dados e capacidades permanecem na memória da tela e não são gravados no armazenamento do navegador. O resultado fornece um link de gestão por capacidade (`?gestao=…`) para retirada/revogação posterior, inclusive sem novas inscrições habilitadas. Não se promete recuperação de um comprovante perdido.

Após o recibo compatível de `createInvite`, o detalhe gera localmente o QR de **inscrição pública** a partir da URL absoluta de `/inscricao-publica?token=…`, com margem de silêncio e download PNG. Vencimento, evento inativo, inscrição fechada e mudança de revisão retiram as ações do convite da tela. O servidor continua validando cada abertura e inscrição. A geração não usa serviço externo e não altera a credencial nominal de entrada.

### Exportação de relatório pós-evento

`mandatoEventMedia` aceita `{version:1,action:"exportEventReport",eventId}` e retorna `{version:1,eventId,mime:"application/pdf",pages,base64}`. Exige `politica.eventos.read` e `politica.eventos.ata.read` simultaneamente, com tenant e raiz derivados da sessão. A operação é interna e somente leitura, disponível pelo detalhe do evento, inclusive após a desativação do cadastro público. O relatório representa a posição registrada no momento da coleta, com título, local, início/fim, revisão, contagens cumulativas e check-ins internos, aguardando entrada quando calculável, pautas, anotações e encaminhamentos com situação. Não inclui contatos dos inscritos nem afirma identidade verificada.

O anexo incorpora fotos do acervo interno cuja associação e consentimento permanecem vigentes. O servidor lê apenas a geração imutável no bucket privado autorizado, sem emitir links ou publicar objetos. Antes de retornar o PDF, revalida tenant, raiz, permissões, geração e consentimento de cada foto selecionada. Revogação durante a geração impede o retorno. Fotos sem autorização ou indisponíveis ficam fora do anexo, com indicação no relatório. Limites de leitura: 200 blocos de ata, 100 registros de foto (12 selecionadas para incorporação, até 3 MiB de origem), imagens PNG até quatro milhões de pixels, 80 páginas e 5 MiB de PDF. A cobertura parcial do acervo é explícita quando esses limites de fotos são atingidos. Fotos adicionais continuam disponíveis pelo acervo sob autorização. A exportação reutiliza a fonte e o renderizador de PDF C09, com caracteres sem glifo representados explicitamente pelo código Unicode, sem criar relatórios C09, executar IA ou alterar o estado do evento.

As referências visuais são as cinco variantes exportadas no [manifesto AP07–AP10](../references/stitch/ap07-ap10/manifest.json), todas no projeto original. A entrega funcional local não equivale a homologação remota ou aceite visual. [Testes do navegador](../../frontend/e2e/ap07-eventos.spec.ts) exercitam navegação por ID, cursor, validação de datas, conciliação de resultado incerto e revisão de ata com transporte sintético; [testes de backend](../../functions/test/mandato-events.integration.cjs) exercitam os handlers no projeto demo.

## Acervo privado RF-28

`uploadPhoto` aceita `eventId,operationId,base64,mime,registrationIds,subjectsDeclaration`. O adaptador limita a concorrência de upload a quatro por instância, com até quatro instâncias. JPEG/PNG têm assinatura binária conferida e limite de 2 MiB; não se aceitam SVG, URL, bucket, nome de objeto, reconhecimento facial ou caminho arbitrário. Declaração é `listed_participants_only` com 1–20 inscrições distintas, ou `no_identifiable_people` com lista vazia. A declaração do operador não constitui identificação automática das pessoas na imagem.

O bucket padrão precisa ser do próprio projeto (`{project}.appspot.com` ou `{project}.firebasestorage.app`); configuração de outro ambiente é recusada antes de acesso ao objeto. Upload reserva operação privada e escreve objeto imutável por geração em `mandato-events/{tenant}/{event}/{photoId}`. Mesmo conteúdo/ID pode retomar falha entre Storage e Firestore. Publicação relê grants, vínculo e consentimentos de participação/imagem. Objeto escrito antes de revogação pode ficar órfão privado; não ganha metadados publicados nem link. Limpeza desses órfãos/retenção precisa ser operacionalizada antes de produção.

`listPhotos` aceita `eventId,afterId?,limit?` e retorna metadados sem link, incluindo `subjectCount` (quantidade de inscritos marcados), sem expor os identificadores das inscrições. `getPhotoLink` exige `eventId,photoId`, revalida as inscrições declaradas e o acesso antes e depois da assinatura e emite URL V4 de até 60 segundos, vinculada à geração imutável, para download como anexo. Não há Firebase download token persistente. Revogação impede novos links; link já emitido pode funcionar até vencer. Não há remoção de EXIF, validação integral do conteúdo visual ou reconhecimento facial nesta entrega. Busca facial continua `not_supported`, dependente de decisão e fornecedor.

### C08 v2 — seleção privada de participantes em fotos (especificação aprovada; pendente)

A tela de prévia permite vincular várias inscrições à mesma foto usando IDs de inscrição, nunca IDs de `people`/lideranças. O backend v1 continua sem e-mail e retrato em `listRegistrations`; a prévia local não comprova integração C08.

Antes da integração real, a inscrição pública deve coletar dois consentimentos opcionais e independentes dos atuais: `rosterProfile` para exibir nome/e-mail ao operador autorizado na seleção de imagens e `portrait` para guardar e exibir um retrato de identificação no contexto privado do evento. O retrato é opcional, JPEG/PNG, até 2 MiB, armazenado no bucket privado e servido apenas por URL assinada curta; não reutilizar `photos` (consentimento para aparecer em fotos do evento) nem `email` (consentimento de comunicação). Sem `rosterProfile`, a inscrição fica fora da projeção sensível; sem `portrait`, a seleção apresenta avatar sem foto. Revogação ou retirada remove o registro da seleção e impede novos links de retrato.

O novo grant de leitura `politica.eventos.registrants.read_sensitive` deve ser concedido separadamente de `politica.eventos.read`, incluído nos catálogos C02/C10 e verificado pelo backend para a projeção sensível. `listRegistrations` v2 retorna nome, e-mail e link curto do retrato somente quando o grant está vigente e o respectivo consentimento permite cada campo; itens selecionáveis precisam ainda estar `registered` e ter consentimento de imagem vigente. A paginação continua vinculada ao evento/tenant/raiz. A associação da foto persiste uma lista de IDs de inscrições, limitada a 20, e publicação/consulta revalida consentimento atual de imagem e estado de cada inscrição. Contatos e URLs não entram em auditoria/recibos.

A prévia de Atuação Política apresenta fotos do evento em grade, permite marcar inscrições elegíveis por foto e exibe os nomes vinculados como badges que abrem um perfil contextual da inscrição. O perfil contextual não é identidade verificada nem dossiê C07. A descrição reúne as pessoas marcadas e oferece o seletor de foto e inscrição; o Histórico exibido é apenas das alterações da sessão local. Galeria, seleção, retrato e histórico nessa prévia não são leituras/gravações C08 integradas. Em produção, todos esses dados devem vir da projeção autorizada e ser revalidados após revogação/retirada.

O backend permanece C08 v1 até que captura/armazenamento de retrato, consentimentos, grant em todos os catálogos, DTO sensível, revogação e regras de autorização estejam implementados e verificados. A prévia atual mostra apenas os campos de interface previstos; não carrega dados reais nem retratos de inscritos.

## Preparação de avisos RF-29

`prepareNotice` aceita `eventId,operationId,registrationIds` (1–20) e `channel:email|whatsapp`; `getNotice` e `cancelNotice` aceitam evento e `noticeId`. Recibo privado concilia preparação por conteúdo. Projeção retorna elegibilidade e estados agregados, sem contatos. `eligibilityScope:REGISTRATION_ONLY` limita os contadores ao cadastro/consentimento/contato; `eventState:active|changed|inactive` e disponibilidade de transporte são condições separadas para envio. O segmento é o conjunto explícito de inscrições do evento autorizado; não há filtro de partido, perfil político, texto persuasivo ou campanha arbitrária. Mensagem é aviso operacional fixo com título/data/local.

Preparação não envia. Não há trigger de transporte implantável nem provedor/verificação de canal configurados para este fluxo. `transport:not_configured` permanece explícito. O processador interno é testável por transporte injetado; um futuro adaptador precisa registrar prova de titularidade vinculada ao hash do contato em `channelVerification`, além do consentimento atual. A API pública não produz essa prova.

Antes de cada tentativa, o processador relê emissor/grants, tenant, raiz, evento/revisão, cancelamento, inscrição, consentimento por canal/versão e prova do contato atual. Revogação bloqueia item pendente. Lease evita concorrência. Resposta incerta, exceção de transporte ou lease vencido após claim não é reenviada automaticamente. Aceite é `accepted`, não entrega/leitura. Revogação após a fronteira de envio não desfaz mensagem já aceita; cancelamento não interrompe um transporte que já começou.

Comunicação livre, transportes reais, verificação de contato, retenção e migração/ativação permanecem pendentes. O shell Stitch local em `/eventos/comunicacao` usa o DTO C08 de eventos, inscrições e avisos; quem tem `politica.eventos.write` pode criar/editar eventos e emitir convite de inscrição, sem configurar transporte. O formulário público usa `/eventos/inscricao?convite=…`, com gestão por capacidade separada em `?gestao=…`. O percurso foi verificado apenas com fixture TEST na mesma sessão; abertura independente e Callable real ainda não foram verificadas. Pesquisas operacionais fixas têm contrato próprio abaixo e não são substituídas pelos formulários de Feedback montados em `/eventos/pesquisas`. Não reutilizar opt-ins de alertas de assessores como consentimento de participantes.

## Erros e evidências

Entradas inválidas retornam `invalid-argument`; ausência no escopo `not-found`; grant ausente `permission-denied`; política/consentimento/estado indisponível `failed-precondition`; revisão/conteúdo divergente `aborted`; limite `resource-exhausted`; falha de dependência `unavailable`. Recibos/auditoria não copiam contatos, texto de foto ou token em claro.

Testes: [eventos](../../functions/test/mandato-events.integration.cjs), [acervo](../../functions/test/mandato-event-media.integration.cjs), [avisos](../../functions/test/mandato-event-notices.integration.cjs) e [negação de acesso direto](../../functions/test/mandato-private-rules.integration.cjs), em Firestore emulado com Storage/transportes simulados e bloqueio de rede externa. Assinatura IAM, upload real, QR visual, entrega e frontend exigem homologação própria.

## Pesquisas operacionais RF-29

`mandatoEventSurveys` possui [serviço local](../../functions/src/mandato-event-surveys.ts), contrato `version:1`, mesmo gate C08 desativado, chave protegida de eventos e sem App Check no adaptador. Reutiliza a fronteira tenant/raiz C07. Leitura exige `politica.segmentos.read`; gestão/emissão/inspeção também exigem `politica.comunicacao.send`. Plataforma e recepção não recebem acesso implícito. Não consulta nem retorna respostas individuais ao operador.

| Ação | Campos adicionais | Resultado |
| --- | --- | --- |
| `saveSurvey` | `eventId,surveyId,operationId,expectedRevision,state,templateVersion` | Cria/atualiza configuração com revisão, recibo e auditoria. |
| `getSurvey` | `eventId,surveyId` | Template, estado, revisão, contagens e estatística quando disponível. |
| `listSurveys` | `eventId,afterId?,limit?` | Mesma projeção, até 20 por página. |
| `createSurveyInvite` | `eventId,surveyId,registrationId,operationId,expiresAt` | Credencial própria, vinculada à inscrição; preparação não envia. |
| `inspectOperation` | `eventId,operationId` | Recibo próprio, sob autorização e raiz atuais. |
| `getPublicSurvey` | `token` | Título do evento e template, sem identidade privada, contatos ou estatísticas. |
| `respond` | `token,answers,consentVersion,consent` | Uma resposta por inscrição/pesquisa e token próprio de retirada. |
| `withdrawResponse` | token de gestão da resposta | Retira respostas correntes e ajusta os agregados uma única vez. |

IDs são UUIDs minúsculos. Campos desconhecidos são recusados. Paginação por ID exige âncora existente na pesquisa/evento autorizado. Nova emissão exige data ISO UTC com milissegundos, futura em até sete dias. Limites locais são 20 pesquisas/evento, 5.000 respostas cumulativas/pesquisa e 1.000 convites por operador/dia UTC; recibos confirmados conciliam sem consumir cota novamente.

Só existe `templateVersion:event_feedback_v1`: notas inteiras de 1 a 5 para `organization`, `accessibility` e `information`. Textos fixos avaliam organização, condições de acesso e informações práticas do evento. Não há texto livre, pergunta customizada, preferência política, perfil de persuasão ou contato na resposta. `answers` precisa conter exatamente as três chaves. `consentVersion:event_feedback_v1,consent:true` são obrigatórios e independentes dos canais/imagem. Responder não marca presença, não verifica identidade e não autoriza mensagens.

A configuração registra a raiz do evento na criação; reassociação externa bloqueia leitura/edição das respostas antigas até revisão, sem impedir retirada negativa pelo participante. Inscrição precisa manter a mesma raiz do evento. Configuração segue `draft → open → closed`, também admitindo encerramento direto do rascunho. Pesquisa fechada não reabre; aberta não volta a rascunho. Revisão de configuração invalida convites anteriores; alterar o evento também invalida os seus convites. Emissor revogado, tenant/raiz alterado, evento inativo ou participação retirada bloqueiam novas consultas/respostas. Token de gestão de inscrição C08 conserva apenas suas finalidades anteriores: ele não passa a responder pesquisa.

Novos convites e respostas revalidam emissor, grants, evento/revisão, pesquisa/revisão e participação ativa. Claims HMAC têm namespace próprio; hashes ficam nos índices privados `mandatoSurveyInvites` e `mandatoSurveyCapabilities`. Configurações/histogramas/respostas ficam em `mandatoEvents/{tenant}/events/{event}/surveys/{survey}`, recibos/cotas em `surveyOperators/{uid}`. Não se persiste token em claro nem se copiam respostas na auditoria. Regras negam acesso direto.

Transação concilia mesma resposta; conteúdo divergente dá conflito. Vários convites da mesma inscrição não multiplicam respostas. Retirada limpa `answers`, revoga o aceite da pesquisa e decrementa o histograma; `responseCount` continua cumulativo. Retry da resposta original preserva `withdrawn`. Estatísticas expõem histogramas somente com pelo menos cinco respostas vigentes (`statisticsState:insufficient_responses` abaixo disso); não há promessa de anonimização: a origem é uma inscrição com identidade não verificada (`REGISTRATION_CAPABILITY_ONLY`).

Retirada da resposta continua possível após fechar/desativar evento, feature ou emissor, sem carregar chave. Consentimento da pesquisa e participação no evento são distintos: retirada da inscrição bloqueia nova resposta, mas não retira automaticamente a resposta já aceita; usar seu comprovante específico. Não há apagamento físico de backups/recibos ou retenção operacional presumida. Rotação impede reconstrução por recibo; não é revogação de capacidades já emitidas. Distribuição automática e transporte real permanecem `not_configured`.

[Testes emulados](../../functions/test/mandato-event-surveys.integration.cjs) verificam inscrição C08 real no emulador, consentimento específico, concorrência, origem mínima, estatística/retirada, revisão/encerramento, revogação, scopes, quotas e rotação. Não comprovam transporte Callable nem distribuição real.

No shell Stitch original, a Comunicação C08 monta a avaliação operacional do evento separadamente dos formulários de Feedback. O painel permite configurar o modelo fixo, emitir capacidade individual para inscrição ativa e consultar apenas contagens e histogramas liberados a partir de cinco respostas vigentes. A rota pública `/eventos/avaliacao?token=…` recebe as três notas e o consentimento específico; `?retirada=…` usa a capacidade própria de retirada. O fluxo foi exercitado apenas em TEST com fonte sintética da mesma sessão. Link independente e Callable remota seguem sem verificação.

A versão de autorização pode ser C02 v1 ou v2 sem mudar o envelope funcional deste contrato. Resolução, revalidação e limites de convergência seguem a [fronteira operacional C02](mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2). Os gates continuam independentes e desativados.

## Formulários públicos e campanhas RF-29

A Callable aditiva `mandatoFeedback` implementa o ciclo de formulários descrito abaixo, desativado pelo mesmo gate C08 e sem App Check. Não altera a pesquisa operacional v1 acima. Segmentação, campanhas e transporte continuam pendentes; não há integração real homologada. Pesquisas e formulários de feedback podem existir sem evento ou referenciar um evento autorizado do mesmo tenant e raiz. Uma pesquisa contém título, pergunta e resposta obrigatória; ambos exigem feedback, nome, e-mail e telefone. Os contatos e a identidade são autodeclarados, não verificados. Cadastro ou resposta não criam pessoa, apoio, inscrição em evento nem consentimento de comunicação.

Ações implementadas exigem `version:1` e recusam campos desconhecidos; IDs são UUID minúsculos. Administração exige `politica.segmentos.read` e, para escrever, também `politica.comunicacao.send`, com tenant e raiz derivados do perfil C02 atual. Plataforma não recebe acesso implícito.

| Ação | Campos | Resultado |
| --- | --- | --- |
| `saveForm` | `formId,operationId,expectedRevision,kind,title,question,eventId,state` | Revisão e contagens; tipo e evento imutáveis após criação. |
| `getForm` | `formId` | Projeção autorizada com contagens. |
| `listForms` | `afterId?,limit?` | Até 20 por página, âncora existente no escopo. |
| `issueLink` | `formId,operationId,expiresAt` | Token opaco, validade futura de até sete dias. |
| `revokeLink` | `token` | Revoga o link no escopo autorizado. |
| `getPublicForm` | `token` | Tipo, título, pergunta e texto/versão de consentimento. |
| `respond` | `token,responseId,fields` | Confirmação e token próprio de retirada. |
| `withdrawResponse` | token de retirada | Limpa campos da resposta ativa e revoga o aceite, idempotentemente. |

`kind` é `survey` ou `feedback`; `question` é obrigatória somente para pesquisa e `null` no feedback. `eventId` é UUID ou `null`. `state` segue `draft → open → closed`, permitindo fechar rascunho, sem reabrir. A revisão de qualquer configuração invalida links anteriores. Título tem até 200 caracteres, pergunta até 1.000. `fields` contém `name` (200), `email` (254), `phone` (10–15 dígitos, prefixo `+` opcional), `answer` (até 5.000, obrigatória em pesquisa e ausente ou `null` em feedback), `feedback` (obrigatório, até 5.000), `consentVersion:feedback_v1` e `consent:true`. O limite é 5.000 respostas cumulativas por formulário; não há deduplicação de pessoas. `responseCount` é cumulativo e `activeResponses` diminui uma vez por retirada. `sendCount:0` e `messaging:not_configured` indicam indisponibilidade, não comprovam entrega.

Links são assinados com a chave protegida C08 e indexados por hash, sem persistir token em claro. Em cada uso positivo o backend revalida emissor, grants, tenant, raiz, formulário/revisão e evento ativo quando vinculado. Rotação não revoga links já emitidos; revogação explícita ou alteração de revisão os invalida. A retirada usa capacidade separada e continua disponível após fechamento, revogação ou gate desativado enquanto a Callable estiver acessível. Repetição da resposta com mesmo ID e conteúdo reconcilia; alteração dá `aborted`. Repetição após retirada preserva o estado. Rotação da chave impede recuperar o comprovante em repetição, mas o comprovante já entregue continua válido. O contrato não implementa consulta a respostas individuais.

As árvores `mandatoFeedback`, `mandatoFeedbackLinks` e `mandatoFeedbackWithdrawals` são privadas no Firestore. Não existe fornecedor, verificação de contato ou adaptador de envio. Consultar destinatários elegíveis por interesse e/ou evento, selecionar individualmente ou todos, confirmar e preparar campanhas e registrar histórico de envios continuam pendentes; esquema dos filtros e limites ainda devem ser definidos antes de liberar essa integração. O vínculo com evento deve ser revalidado sob tenant e raiz em cada operação; links públicos devem resolver o escopo exclusivamente no servidor. Alterações de revisão, fechamento, revogação do emissor e retirada precisam invalidar o uso positivo pertinente. Retirada deve continuar possível sem reativar consentimentos.

Consentimento para tratar a resposta é específico da finalidade e independente dos opt-ins de e-mail e WhatsApp. Seleção por interesse exige origem e consentimento válidos para essa finalidade; nenhum dado de resposta ou cadastro deve ser convertido automaticamente em interesse, apoio ou autorização de contato. Cada tentativa de envio deve revalidar autorização, segmento, consentimento atual e prova de titularidade do contato. A confirmação da interface não substitui essas verificações. O histórico deve distinguir preparados, aceitos, falhos, incertos e entregues apenas quando evidenciados; contagem de respostas é separada de envios. Não há fornecedor de transporte ou verificação de contato configurado para esta ampliação; não apresentar preparação como envio ou entrega.

A solicitação de guardar nome, e-mail e telefone no navegador sem expiração deve ser tratada como **preferência local de preenchimento**, sem autoridade de autenticação ou consentimento. `localStorage` é legível por scripts da mesma origem e persiste em dispositivo compartilhado; deve haver informação clara e opção de apagar, e dados locais não devem ir em URL, logs ou analytics. Nenhum token contendo dados pessoais deve ser usado como credencial de acesso. Capacidades de link e retirada devem ser opacas, de finalidade distinta, armazenadas no servidor apenas por hash e revogáveis; capacidades de uso positivo devem ter validade limitada. A retirada de dados da resposta não promete exclusão imediata de backups ou recibos sem política operacional.

Gravações e preparações exigem IDs de operação e conciliação transacional por conteúdo; repetição divergente retorna conflito e não duplica contadores. Falha incerta após início de transporte não autoriza reenvio automático. Limites de abuso e proteção de dados pessoais são pré-requisitos para publicação. [Testes emulados](../../functions/test/mandato-feedback.integration.cjs) cobrem isolamento, consentimento, revogação e concorrência; não demonstram entrega ou integração real.

## Adoção no Stitch TEST

A passagem da Atuação Política registra as superfícies, rotas, testes e fronteiras desta adoção local com fixtures fiéis às ações v1. Não amplia o contrato nem ativa gates, transporte ou Storage. Homologação integrada e aceite visual permanecem separados.

No shell Stitch original, a Agenda Interna C08 usa `/eventos`, com detalhe, Portaria, acervo e QR do evento nos filhos `/eventos/detalhe`, `/eventos/portaria`, `/eventos/acervo` e `/eventos/qr-evento`. O modo real seleciona o adaptador protegido de `mandatoEvents` e `mandatoEventMedia` sob a projeção C02. Portaria exige `politica.eventos.read` e `politica.eventos.write`; as demais páginas privadas exigem leitura. A montagem local e o build de homologação com configuração fictícia não comprovam chamadas remotas, Auth ou Storage.
