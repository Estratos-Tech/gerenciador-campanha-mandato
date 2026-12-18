# ADR 063 — Central de Alertas e saúde administrativa de entregas

- Estado: aceito
- Data: 2026-12-16
- Substitui: nenhuma decisão; complementa ADRs 017, 018 e 045.

## Contexto

Alertas de emendas, programas e publicações têm fontes e recibos próprios. O sininho e a Central precisam compartilhar leitura sem coletar dados ou enviar mensagens ao abrir. A administração necessita distinguir aceite, entrega, leitura e resultado incerto de e-mail/WhatsApp, inclusive testes, respeitando o gabinete e sem expor mensagens ou credenciais.

## Opções consideradas

- Duplicar todos os eventos e recibos numa caixa única: acrescenta sincronização, migração de histórico e risco de divergência.
- Consultar as fontes canônicas e manter apenas os metadados ausentes: preserva contratos e falhas isoladas, com custo proporcional ao histórico para contagens exatas.

## Decisão

Adotar leitura agregada pelas Firebase Callables existentes e `mandatoDeliveryHealth`, conforme o [contrato](../specs/delivery-health-contract.md). Eventos continuam pertencendo ao domínio de origem. Resumos e páginas são operações independentes. Não lidos são calculados no backend sobre todo o escopo autorizado, com recibos individuais. Falha de uma origem não significa zero nem invalida as demais.

A Central usa as permissões de cada origem, sem exigir Emendas para Notícias. Entregas exige `gabinete.entregas.read`; testes exige `gabinete.entregas.test`. As duas ações integram o perfil canônico Gestor do Gabinete e a criação do Administrador do Plano, o catálogo delegável e o teto técnico dos planos. Perfis já persistidos não são reescritos. Compatibilidade administrativa exige simultaneamente os grants explícitos `gabinete.integracoes.manage` e `gabinete.equipe.update`; nomes de perfil e `role:admin` isolado não autorizam. O superadmin usa a autorização persistida C01/C10 ou a prova IAM vigente. O cliente não concede visão global por enviar um tenant.

A projeção lê o histórico canônico de e-mail e jobs de WhatsApp. `deliveryHealthEntries` guarda somente metadados dos caminhos sem histórico e testes. Adaptadores mantêm o histórico anterior de notificações WhatsApp e testes consultável, com cobertura declarada. Registros sem gabinete pertencem exclusivamente à visão global. Metadados retornados têm destinatário mascarado; corpos e segredos não entram na projeção.

Novos registros instrumentados e mudanças significativas de estado recebem versão lógica. Recibos privados em `deliveryHealthReviews/{uid}/items/{id}` reconhecem exatamente essa versão. Atualização posterior volta a ficar não revisada. Repetição de callback ou timestamp não cria outra pendência. Histórico sem marcador de instrumentação continua consultável sem backlog retroativo. Aceite SMTP não confirma recebimento; estados WhatsApp confirmados não regredem com callbacks repetidos ou fora de ordem.

Teste manual exige confirmação, destinatário identificado, UUID idempotente e limite de 32 tentativas por hora por administrador. E-mail usa a própria conta Auth; WhatsApp usa contato consentido e autorizado do gabinete selecionado. A operação é reivindicada antes do provedor; resultado incerto permite consulta, sem reenvio automático. A regra anterior de testes legados restritos ao emulador permanece.

## Consequências

A Central não inicia coleta externa e não depende de GraphQL ou de outro armazenamento de eventos. Leituras permanecem isoladas por usuário/gabinete, com revalidação no servidor. Contagens exatas percorrem metadados e recibos do escopo completo; esse custo cresce com o histórico e poderá justificar agregados incrementais em decisão futura. Nenhum limite de página é usado como contagem total. Falha de uma fonte de entregas torna a contagem indisponível, mantendo suas outras fontes consultáveis. Provedores sem confirmação continuam limitados ao estado efetivamente observado.

Publicação remota e migração massiva de perfis não fazem parte desta implementação.
