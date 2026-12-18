# Modelo de segurança

Meu Resultado resolve parlamentar e candidatura pelo gabinete autorizado, com vínculos separados por exercício. O cruzamento oficial usa nome civil e nascimento somente em memória; esses campos não são persistidos nem retornados. O navegador não escolhe outro parlamentar ou altera o vínculo automático. A escrita de enriquecimento revalida o membro, a identidade e a revisão em transação. Contrato e limites no [ADR 052](adr/ADR-052-candidatura-do-parlamentar-por-exercicio.md).

## Princípios

1. Negar por padrão.
2. Autorizar com base na identidade autenticada e no perfil persistido.
3. Aplicar isolamento por tenant em leitura, escrita, relatórios, integrações e filas.
4. Revalidar autorização no backend; a interface não é uma fronteira de segurança.
5. Não expor segredos, credenciais ou conteúdo privado em logs e respostas.

## Papéis e escopos

| Perfil | Alcance esperado |
| --- | --- |
| `platform_admin` | administração da plataforma e de múltiplos tenants |
| administrador do tenant | operação administrativa do próprio tenant ativo |
| administrador com `territory_agenda` | escopo territorial/agenda, sem acesso financeiro |
| líder | dados da própria árvore, conforme `rootLeaderId`/`leaderId` |
| usuário público | somente fluxos públicos explicitamente permitidos e validados |

O papel de aplicação (`admin` ou `leader`), `platformRole`, `accessScope`, `active`, `tenantId` e o status do tenant participam da autorização. Um rótulo de menu oculto não concede nem revoga acesso.

## Controles por camada

### Firestore

`firestore.rules` permite somente as coleções e operações declaradas. O último matcher nega qualquer caminho não previsto. Em atualizações, regras de tenant devem verificar tanto `resource.data` quanto `request.resource.data` para impedir transferência de documento entre clientes.

Coleções bancárias, filas privadas, configurações cifradas e outras estruturas internas usam `allow read, write: if false` no cliente e são operadas pelo Admin SDK.

### Cloud Functions

A configuração de invocação das Functions de produção segue o [ADR 038](adr/ADR-038-invocacao-sem-checagem-iam-producao.md): a checagem IAM do transporte foi autorizada a ser desabilitada em todas as Functions inventariadas. Isso mantém as validações existentes no handler e as permissões das identidades de execução; não acrescenta autenticação a fluxos que dependiam somente de IAM. Procedimento e verificação em [Operação](operations.md#invocação-das-functions-de-produção).

Handlers devem:

- exigir `request.auth` quando o fluxo não for explicitamente público;
- carregar `users/{uid}` e validar `active`, papel, escopo e tenant;
- carregar o tenant e respeitar `status`;
- validar forma, tamanho e enumerações de toda entrada;
- conferir que identidades eleitorais/parlamentares pertencem ao tenant;
- em leitura da visão materializada de emendas, usar somente o código do parlamentar persistido no tenant e conferir ano e autor no documento de escopo antes de retornar linhas; se o código faltar, validar a autoria na fonte oficial;
- evitar retornar respostas brutas que possam conter segredos de terceiros.

### Agenda Oficial C02

`mandatoOfficialAgenda` usa Auth e gate desligado por padrão. O servidor deriva tenant e vínculo C02 v2 e exige `politica.agenda.read`; escrita exige também `politica.agenda.write`. Lista, detalhe, fonte e recibo revalidam o grant. A escrita relê autorização e revisão do documento dentro da transação, com recibo privado idempotente. As regras negam acesso direto a `mandatoOfficialAgendaOperations` e `mandatoOfficialAgendaAudit`. O grant de Eventos C08 não autoriza a Agenda Oficial. Limites e cobertura estão no [contrato](specs/stitch-agenda-oficial-api-v1.md).

`mandatoOfficialAgendaMobilization` usa gate próprio desligado e exige `politica.agenda.read` mais `politica.agenda.mobilizacao.read` para elenco/atribuições ou `politica.agenda.mobilizacao.write` para escrita/recibo. `politica.agenda.contatos.read` apenas acrescenta telefone à projeção autorizada. Recibos e auditoria têm acesso direto negado. Os três grants estão no catálogo sem atribuição automática. A sugestão C02 permanece indisponível; limites e pendências estão no [contrato de mobilização](specs/stitch-agenda-mobilizacao-api-v1.md).

### Notícias na web (Mandato)

O adapter C02 `mandatoNews` é uma Callable distinta da action legada `webNews`. Seu gate inicia desligado; exige vínculo Mandato v2 ativo e `politica.noticias.read` efetivo para estado/página, mais `politica.noticias.mark_read` para recibo individual e `politica.noticias.collect` para enfileirar coleta, `politica.noticias.preferences.write` para mudar a própria inscrição de e-mail, `politica.noticias.web.read` para RSS e `politica.noticias.diagnostics.read` para logs resumidos. `preferences`, `deliveries`, `webNews` e `searchLogs` derivam UID/tenant do servidor e revalidam a autorização; a mutação exige revisão e operação idempotente. Jobs WhatsApp antigos sem UID não entram na projeção C02. Tenant, UID e identidade vêm do servidor; o cursor assinado vincula ator, tenant, identidade e recorte, e a âncora é revalidada. Nenhum grant foi atribuído automaticamente a perfis ou planos. O contrato e os limites locais estão no [mapa de transição](specs/stitch-resultados-noticias-transicao-c02.md#leitura-local-da-origem-mandato).

`mandatoLegislativeResearch` prepara histórico, detalhe, busca e análise sob gate desligado. Exige vínculo C02 v2 e `legislativo.pesquisa.read`; análise exige também `legislativo.pesquisa.analyze`. O servidor deriva o tenant e revalida grants antes da escrita ou resposta. A projeção elimina a identificação interna do operador, o modelo e campos internos. Fontes e datas da pesquisa unificada são filtros validados contra o catálogo e o limite de período, sem autoridade sobre tenant ou permissões. Nenhum grant é atribuído automaticamente. [Contrato local](specs/stitch-resultados-noticias-transicao-c02.md#pesquisa-legislativa-c02-local).

Na entrega de alertas do Mandato, os workers de e-mail e WhatsApp exigem `politica.noticias.read` efetivo para destinatários C02 no momento de seleção e novamente antes do envio. A exceção do WhatsApp vale apenas para jobs de alerta; a consulta conversacional legada não recebe esse acesso. Para v1, permanecem os requisitos de papel e vínculo anteriores. Inscrição, consentimento, identidade e estado do login seguem necessários; os estados da outbox e do provedor não comprovam recebimento.

`mandatoAlertCenter` prepara Emendas e Programas por origem sob gate desligado. Exige vínculo v2 e `orcamento.emendas.read`; recibos exigem também `orcamento.alertas.mark_read`. A Callable deriva tenant e ator, limita Emendas aos escopos verificados da identidade atual e Programas ao escopo persistido do tenant, assina o cursor por ator/origem/escopos e revalida autoridade antes de responder ou gravar. Nenhum grant foi atribuído automaticamente. [Contrato local](specs/stitch-resultados-noticias-transicao-c02.md#leitura-local-das-origens-emendas-e-programas).

A action `webNews` de `mandatePublicData` exige autenticação, perfil persistido ativo com papel `admin`, sem escopo `territory_agenda`, e vínculo ao tenant selecionado. Somente `platformRole=platform_admin` explícito permite selecionar outro tenant; não há exceção por email. O tenant deve existir, estar `active`, em `systemMode=mandate`, e ter parlamentar cadastrado. Nome e identidade do payload são ignorados: o backend passa somente a identidade persistida e as datas validadas ao conector RSS. Falhas de vínculo são negadas antes de ler o tenant solicitado.

Esta autorização é específica da action; não muda as actions legadas. Ela é executada em cada chamada, antes de qualquer leitura de cache, incluindo cache hit. O nome e o par oficial `id`/`source` persistidos precisam ser válidos; a chave inclui esses valores e o tenant, impedindo reaproveitamento entre identidades ou clientes. A autorização/identidade é resolvida no início da requisição; uma alteração de cadastro afeta as chamadas seguintes e não transfere o resultado em andamento para a nova identidade.

A integração não aceita URLs de consulta do navegador e não segue redirecionamentos ou links dos itens. `mandateWebNewsCache/{tenantId}/queries/{queryHash}` é backend-only, com negação explícita recursiva em `firestore.rules`, inclusive para administradores de plataforma. Não há leitura direta pelo frontend nem mudança em Storage. Cache e locks são manipulados pelo Admin SDK; `force` e filtros livres não são repassados ao serviço. Testes: `functions/test/mandate-web-news.test.cjs`, `functions/test/mandate-web-news-cache.test.cjs` e `functions/test/tenant-rules.test.cjs`.

### Leitura coletiva salva e filtros de relatórios

`collectiveSnapshot` valida usuário autenticado, perfil persistido admin ativo sem `territory_agenda`, tenant ativo e vínculo ao tenant; somente `platform_admin` explícito pode atravessar tenants, sem exceção por email. Exercício/autoria são resolvidos a partir dos escopos salvos autorizados. Linhas normalizadas e hash pertencem à mesma posição materializada; a raiz de outro retrato não é fallback. A leitura não chama o coletor financeiro externo. O contrato e as lacunas de campos legados estão em [Emendas — filtragem avançada](modules/amendments.md#filtragem-avançada-e-exportação-do-recorte-atual).

Caches de filtros/retratos incluem usuário, tenant e hash da identidade parlamentar. O contexto é revalidado antes de reutilizar linhas e filtros do escopo anterior não atravessam a troca de identidade. Prévia, relatório e download pendente são invalidados nessa troca; a geração assíncrona confere novamente o escopo antes de criar o arquivo. O backend continua sendo a fronteira de autorização, independentemente das opções exibidas no navegador.

### Notificações de emendas

A consulta `beneficiaryProfile` exige a autorização administrativa da área Emendas antes de ler cache empresarial ou visão de emendas. O CNPJ é reduzido a 14 dígitos; a URL externa tem host fixo, sem parâmetros livres nem redirecionamento. A pesquisa de vínculos usa o exercício e autor do tenant, valida o documento de escopo materializado e filtra cada linha pelo CNPJ exato antes de responder. O cache empresarial está em `amendmentMonitors/{tenantId}/companyProfiles/{cnpj}`, acessível somente pelo Admin SDK. O navegador guarda a resposta por cinco minutos na aba, sob chave de usuário e tenant.

As contagens e páginas de notificações de Emendas passam pela autorização administrativa vigente de `handleAmendments`. `notificationPage` aceita somente categoria e cursor; caminhos, tenant efetivo e escopos não são derivados do cursor. O documento do cursor é relido sob `amendmentMonitors/{tenantId}` e deve pertencer ao escopo autorizado antes de continuar a consulta. As coleções continuam bloqueadas para acesso direto pelo navegador.

As ações de acompanhamento de emendas usam a mesma autorização administrativa da Callable. O número deve corresponder ao exercício e autor do parlamentar do tenant; uma emenda só pode entrar na lista após existir na visão materializada autorizada. Lista e anotações são filtradas novamente pelo autor e exercício vigentes. O navegador não lê nem escreve diretamente `trackedAmendments` ou `notes`; o fechamento do acompanhamento preserva o histórico interno, sem alterar fontes oficiais.

As gravações de acompanhamento revalidam a autorização administrativa na transação que aplica a mudança ou confirma uma repetição. O perfil, o gabinete e a identidade parlamentar participam da leitura transacional. Trocas de identidade depois da confirmação da autoria interrompem a operação.

A listagem `trackedPage` revalida perfil, gabinete e autoria materializada em cada página. A consulta e a âncora ficam sob o mesmo gabinete e são restritas a exercício, código de autor e estado ativo. A projeção lê somente os retratos oficiais das emendas selecionadas.

`trackedSummary` aplica a mesma autorização transacional e os mesmos filtros de gabinete, exercício, autor e estado ativo às contagens agregadas.

`trackedOperation` confere um vínculo privado do recibo ao operador e à identidade parlamentar vigente. Recibos sem esse vínculo retornam o mesmo estado desconhecido de uma operação ausente. A resposta permite confirmar revisão e horário e mantém os hashes privados no servidor.

`dossierTracking` revalida perfil administrativo, gabinete ativo e autoria confirmada no monitor na mesma leitura que projeta o acompanhamento. A ação acessa somente o recorte da emenda solicitada, com prévias limitadas e sem os IDs internos de autores.

As ações de leitura de Emendas, Programas e Comunicação gravam recibos em `alertReadTenants`, sempre sob o UID autenticado. O backend verifica o evento e seu escopo antes de gravar; o navegador não pode ler nem escrever recibos diretamente. Contagens e páginas são projetadas para o usuário autenticado, preservando os estados dos demais usuários do mesmo tenant. A página `/alertas` é visível somente a administradores do Mandato; ela não amplia a autorização das Callables.

`alertDeliveryOutbox` e `alertDeliveryTenants` também são privadas do backend. A outbox não concede acesso ao evento: o processador relê sua origem e valida tenant, inscrição, perfil e identidade antes de enfileirar ou enviar. As opções centrais são alteradas somente pelas Callables autorizadas de Comunicação e de configuração do assistente; os registros legados são lidos durante a transição descrita no [ADR 018](adr/ADR-018-preferencias-e-entregas-de-alertas.md).

A Callable `manageAlertDeliveryTest` rejeita chamadas fora do emulador de Functions. Exige administrador ativo do próprio tenant de Mandato, login Firebase válido e contato WhatsApp consentido e vinculado ao mesmo usuário. O remetente e o destinatário informados são validados como e-mails; o provedor ainda precisa aceitar o domínio do remetente. A Callable limita disparos por conta e hora e usa um ID fornecido pela interface para impedir reenvio por repetição da requisição. O estado de cada canal é privado do usuário em `testUsers/{uid}`. Essa ferramenta diagnóstica não é uma confirmação de publicação oficial nem de recebimento pelo destinatário.

### Coleta pública do FNS

A fonte remota é pública; as ações de emendas, snapshots e brutos continuam privados e sujeitos à autorização e autoria do tenant. O conector não aceita URL/endpoints ou tokens FNS enviados pelo navegador, não segue redirects e não contorna login/CAPTCHA. CNPJ e código de autoria são derivados do SIOP autorizado e conferidos no detalhe oficial. A reutilização de respostas limita-se à coleta atual; não há cache compartilhado de dados entre tenants. Logs recebem endpoint sem filtros nem payload pessoal; a evidência bruta fica no caminho privado do tenant, incluindo snapshots legados. Contrato e limites: [Integrações — FNS](integrations.md#fns-coleta-do-portal-público).

A validação FNS local usa exclusivamente o ID token de homologação da sessão existente, verifica assinatura/projeto e relê perfil/tenant pelas regras Firestore remotas antes de consultar ou servir cache. Exige administrador do próprio tenant, sem exceção por email ou papel global; não possui credenciais administrativas nem acesso a coleções backend-only. Não há mutação remota. A origem e o bind são restritos a loopback; o contrato está em [Integrações — validação FNS local](integrations.md#validação-fns-local-somente-leitura).

### Storage

O acesso direto é bloqueado pelas regras atuais. O backend arquiva e entrega documentos públicos autorizados. Adicionar um novo caminho exige revisar `storage.rules` e o fluxo de download.

## Dados sensíveis

São sensíveis, entre outros: CPF, telefone, endereço, credenciais BB/SIOP/Meta, certificados A1, tokens, conteúdo de mensagens e arquivos financeiros.

- Em HML, tokens globais vêm de envelopes cifrados backend-only no Firestore remoto; demais ambientes preservam Secret Manager. Contrato e separação da raiz de proteção/identidade inicial: [Integrações](integrations.md#credenciais-no-firestore-remoto-de-homologação).
- Configurações por tenant são cifradas antes de persistir.
- `BB_BANK_CONFIG_KEY` protege configurações já armazenadas e não pode ser substituída sem plano explícito de migração.
- Credenciais não devem aparecer em documentação, fixtures, mensagens de erro ou logs.
- Dados pessoais não devem ser incluídos em snapshots públicos do TSE.

## Invariantes obrigatórios

Sessão temporária de suporte da plataforma é vinculada a um único gabinete ativo, UID, justificativa, prazo e permissões canônicas selecionadas. Cada Callable adaptada confirma a sessão ainda válida e a permissão específica antes de ler ou alterar dados. Revogação é imediata. A sessão não muda o vínculo permanente e não autoriza acesso direto ao Firestore/Storage ou consumidores legados sem integração. Regras completas em [ADR 021](adr/ADR-021-sessoes-temporarias-de-suporte.md) e [C02](specs/mandato-prime-governance-contract.md#sessões-temporárias-de-suporte-da-plataforma).

- Consultas e mutações nunca atravessam tenants por parâmetro controlado pelo cliente.
- A identidade do candidato/parlamentar vem do cadastro do tenant.
- Líder não acessa árvores de outros líderes.
- Usuário com escopo territorial não acessa finanças.
- Tenant pausado perde o acesso operacional normal.
- Webhooks verificam autenticidade e vínculo antes de produzir efeitos.
- Falha de autorização não deve revelar se um registro de outro tenant existe.

## Exceções legadas conhecidas

- `lib/tenant.ts` mantém fallback do frontend para o tenant histórico quando o perfil não contém `tenantId`. Esse fallback é compatibilidade de interface e não pode ser usado pelo backend como prova de autorização.
- Há verificações específicas de compatibilidade para administração de plataforma e acesso musical nas regras/handlers atuais. Novos fluxos não devem reproduzir identificação por email ou nome; devem usar papel ou permissão explícita.

Remover essas exceções exige migração dos perfis existentes, testes de acesso e implantação coordenada de frontend, backend e regras.

O [inventário de caminhos legados do C02](specs/mandato-prime-governance-contract.md#inventário-dos-caminhos-legados-que-bloqueiam-ativação) identifica writers de identidade/vínculo/estado, riscos de contorno e a proposta de transição. É uma auditoria estática do código; não comprova exploração nem migração de contas. A matriz de reconciliação e os testes futuros ali listados continuam bloqueadores de ativação granular.

A [correção local de `createStaff`](specs/mandato-prime-governance-contract.md#correção-local-da-fronteira-legada-de-equipe) acrescenta validação de tenant ativo e vínculo de source/owner, nega ampliação de escopo territorial e impede esse writer de alterar perfis já marcados com política C02. A [exclusão transacional](specs/mandato-prime-governance-contract.md#exclusão-legada--etapa-firestore-transacional) relê autorização e recursos no commit Firestore, com pessoas/fallback do próprio tenant. A [criação transacional](specs/mandato-prime-governance-contract.md#criação-legada--confirmação-transacional-do-vínculo) confirma perfil/source/auditoria sem tomar vínculo ou sobrescrever perfil existente. O [convite legado transacional](specs/mandato-prime-governance-contract.md#convite-legado--confirmação-transacional) revalida também a conta-alvo e preserva Auth em resultado incerto. A [atualização transacional](specs/mandato-prime-governance-contract.md#atualização-legada--confirmação-transacional) exige o proprietário original e a mesma versão da source no commit; preserva Auth anterior e sinaliza incerteza em falhas. Efeitos parciais e compensação Auth/Firestore continuam sem saga. A política granular permanece desabilitada.

A [compensação de criação](specs/mandato-prime-governance-contract.md#compensação-de-criação--controle-de-resultado-incerto) não apaga a conta Auth quando o commit é incerto, a observação falha ou há perfil/claim do UID. Falha na limpeza é pendência explícita sanitizada, sem apagar evidência ou declarar rollback. Essa proteção não é recuperação durável nem bloqueia writers posteriores à observação.

O provisionamento legado exige vínculo persistido para redefinir credenciais de uma conta existente e protege perfis de plataforma e perfis geridos pelo C02. A transação revalida o operador, o gabinete e as contas envolvidas. A etapa externa do Auth continua sujeita a conciliação. [Contrato de provisionamento legado](specs/mandato-prime-governance-contract.md#provisionamento-legado-de-administrador)

A inicialização legada de plataforma registra seu UID uma única vez e preserva perfis existentes. `platformBootstrap/initialAdmin` é privado ao backend. A recuperação de um administrador que foi removido ou desativado exige revisão administrativa. [Contrato de inicialização legada](specs/mandato-prime-governance-contract.md#inicialização-legada-da-plataforma)

O bootstrap inicial por CLI é uma operação remota de alto privilégio, separada do login e do C02. Os comandos têm projetos fixos HML/produção, exigem ADC, confirmação do destino e senha interativa sem eco. Criam somente o primeiro perfil global sem vínculo de gabinete; não redefinem a senha de uma conta Auth existente nem promovem perfil Firestore preexistente. A reserva e o perfil usam o marcador privado `platformBootstrap/initialAdmin`; outros casos exigem conciliação autorizada.

A migração histórica exige autorização de plataforma persistida em cada página e preserva vínculos existentes e perfis protegidos. Antes de repetir uma operação interrompida, confira as páginas que já podem ter sido gravadas. [Contrato da migração histórica](specs/mandato-prime-governance-contract.md#migração-histórica-de-isolamento)

A listagem administrativa local relê a autorização a cada página e restringe a resposta a ID, nome de exibição, estado e revisão. Seu cursor só vale para o operador e o filtro que o geraram. [Contrato da listagem de gabinetes](specs/mandato-prime-governance-contract.md#listagem-local-de-gabinetes-da-plataforma)

A consulta local de membro exige `gabinete.equipe.read` no gabinete e devolve o perfil administrativo resumido. Cadastro ausente, estrangeiro ou com política inválida produz a mesma negativa. [Contrato da consulta individual](specs/mandato-prime-governance-contract.md#consulta-individual-da-equipe)

A listagem de equipe aplica a mesma autorização por gabinete e mantém o cursor vinculado ao operador e ao filtro usados. [Contrato da listagem paginada](specs/mandato-prime-governance-contract.md#listagem-paginada-da-equipe)

## Revisão de segurança

### Transição financeira para C02 — especificação sem ativação

O [mapa financeiro v1](specs/stitch-financeiro-transicao-c02.md) registra as ações propostas e os cenários negativos para a migração Stitch. Os endpoints BB/Reembolsos atuais usam a barreira legada sem mapa financeiro C02; as regras de acesso direto continuam restringindo essas coleções a clientes legados autorizados. A especificação não adiciona grants nem libera contas migradas. A convergência deve cobrir roteador, handler, regras e writers derivados antes da ativação; suporte de equipe/perfis e administração de plataforma não concedem finanças implicitamente.

Na transição de planos eleitorais, `mandatoElectoralPlans` valida um recorte TSE sem tenant fornecido pelo cliente e exige `legislativo.planos-eleitorais.read` no contexto C02 v2 antes e depois da consulta. O gate inicia desligado; a rota ainda não é anunciada. As actions `proposalCandidates`, `proposalDocument` e `proposalCities` de `mandatePublicData` recusam gabinetes v2 pela barreira legada, sem afetar o contrato v1. [Mapa e limites](specs/stitch-resultados-noticias-transicao-c02.md#primeiro-adapter-local-planos-eleitorais).

Mudanças em papéis, regras, coleções privadas, webhooks, criptografia ou integrações financeiras exigem:

1. teste positivo do perfil autorizado;
2. teste negativo de outro tenant;
3. teste negativo de papel/escopo inadequado;
4. revisão de exposição em resposta e log;
5. atualização deste documento e, se estrutural, um ADR.

Referências executáveis: `firestore.rules`, `storage.rules`, `lib/tenant.ts`, handlers em `functions/src/` e `functions/test/tenant-rules.test.cjs`.

A coleção `integrationCredentials` nega leitura e escrita pelo cliente, inclusive para `platform_admin`; somente o backend autorizado usa o Admin SDK. Documentos globais não aceitam `tenantId`; os cadastros por tenant continuam em seus caminhos existentes, sem fallback global. AAD vincula cada segredo global ao projeto, nome e revisão. O BB valida tenant e ambiente também nos metadados persistidos e exige papel explícito de plataforma para administração cruzada, sem exceção por email ou tenant histórico.

As configurações protegidas em HML validam também o projeto efetivo do cliente Firestore antes de acesso; um app/cliente de produção não pode ser legitimado por variáveis HML. A configuração bancária ausente é um estado administrativo explícito, distinto de negação/indisponibilidade, com primeira gravação sob controle de concorrência. OAuth/Graph/IA dos consumidores afetados não propagam mensagens brutas nem as persistem em resumos de erro; o escopo e a evidência das regras publicadas estão em [Integrações](integrations.md#cadastro-inicial-bancário-e-correções-da-revisão).

Um input secreto vazio não indica ausência: os painéis usam apenas flags de armazenamento. Falta da raiz de proteção e falha AES/AAD são erros tipados distintos, sem fallback ou plaintext, conforme o [contrato de diagnóstico](integrations.md#cadastro-do-painel-máscara-e-falha-de-descriptografia). Uma configuração importada sem envelope não pode ser tratada como credencial recuperável.

### Diagnóstico local de Emendas

A ação `diagnostics` exige `FUNCTIONS_EMULATOR=true`, usuário autenticado, perfil persistido ativo com papel admin, escopo permitido e tenant ativo. Apenas `platform_admin` explícito autoriza outro tenant; não existe exceção por email. Exercício e autor são resolvidos a partir dos escopos materializados e identidade atual. Cursores de emendas, operações e etapas são relidos no escopo autorizado. O DTO técnico permite somente campos estruturados; referências de registros e deduplicação recebem hash ligado ao tenant. Endpoints usam host catalogado e hash da rota, sem parâmetros. Evidência bruta não faz parte desse DTO. Ver [ADR 019](adr/ADR-019-diagnostico-dev-emendas.md).

### Entrada da nova interface Mandato Prime

A Callable aditiva `getMandatoAccess` tem seu DTO, erros e limites definidos no [contrato de acesso v1](specs/mandato-prime-access-contract.md). Sua resposta orienta a entrada e não substitui verificações por operação nas Callables/regras legadas. Perfis granulares e recepção ainda exigem contratos próprios.

O núcleo de [política C02](specs/mandato-prime-governance-contract.md#primeira-fatia-executável--política-local) valida grants explícitos sem inferi-los de papéis legados. O [serviço transacional local](specs/mandato-prime-governance-contract.md#integração-local--atribuição-transacional) aplica atribuição, revisão, contador de gestores, recibo e auditoria em um commit. Continua sem Callable registrada e com fronteira desabilitada por padrão. `mandatoGovernance` é backend-only com negação recursiva explícita, inclusive para plataforma; o serviço não cria nem ativa o guard. As regras de `users` e os handlers antigos conservam seu comportamento e precisam convergir antes de qualquer ativação granular.

O [alcance do superadmin](specs/mandato-prime-governance-contract.md#alcance-do-superadmin) separa navegação global C01 de grants operacionais C02. Seleção de contexto não muda vínculo e não autoriza dados financeiros/pessoais automaticamente. Bootstrap, recuperação, delegação global e transição das exceções por e-mail têm [propostas e bloqueios explícitos](specs/mandato-prime-governance-contract.md#propostas-de-superadmin-e-transição--ainda-sem-ativação); nenhum papel persistido foi migrado ou privilégio legado removido nesta entrega.

## Legislativo C06

A Callable `mandatoLegislative` permanece desativada por padrão e deriva o gabinete exclusivamente do perfil persistido. Exige governança pronta e grants específicos para leitura, minutas e monitores; administrador de plataforma não os contorna. `mandatoLegislative/{document=**}` e `mandatoLegislativeJobs/{document=**}` negam acesso direto. Jobs mantêm o tenant fixado e são cancelados quando o vínculo muda; produção oficial revalida identidade também no cache e antes de servir o último resultado após falha. A publicação de uma coleta relê grants, configuração e posse do lease; revogação ou resposta tardia impede persistir evidências/eventos daquela operação. Recibos são privados por operador. Interesses e referências declaradas de minutas usam essa mesma fronteira. Fontes recorrentes são selecionadas exclusivamente do catálogo do servidor; domínios arbitrários não entram no request. Destinatários WhatsApp exigem consentimento, contato ativo no próprio gabinete e leitura de produção; operador e destinatário são revalidados antes do provedor. O enfileiramento separado conserva uma identidade estável por evento/contato e a entrega observa o gate C06. Detalhes e limites ficam no [contrato C06](specs/mandato-prime-legislative-contract.md).

## Diretório e recepção C07

A Callable `mandatoPolitical` permanece desativada por padrão, exige grants C02 e preserva a restrição legada de líderes por raiz. A recepção usa projeção própria, sem contatos, documentos, notas ou finanças. A coleção interna é negada no cliente. O serviço não amplia regras legadas nem dispensa sua migração antes da ativação. Contrato: [C07](specs/mandato-prime-political-contract.md).

## Eventos e exportações C08–C09

Os [contratos C08](specs/mandato-prime-events-contract.md) e [C09](specs/mandato-prime-briefs-contract.md) derivam identidade do perfil persistido e exigem grants C02 por seção. Convite público não permite escolher tenant ou emissor; retirada só reduz consentimentos. Acervo revalida declarações/consentimentos atuais e emite links de até 60 segundos para geração imutável, sem token permanente. Relatórios são privados por operador e revalidam identidade/grants na exportação. As novas árvores Firestore e todos os objetos Storage negam acesso direto. Flags permanecem desativadas; handlers não dispensam convergência das entradas legadas e homologação.

Exportações assíncronas C09 fixam dono, tenant e hash da origem. Fila nega acesso direto inclusive à plataforma; o worker e o download revalidam os grants do relatório. Arquivos por geração ficam no bucket do próprio projeto e recebem URL de até 60 segundos após nova conferência de acesso. Validade e retenção são distintas no [contrato C09](specs/mandato-prime-briefs-contract.md#exportações-assíncronas).

O perfil próprio C02 grava apenas o complemento privado `mandatoSelf`, com UID/tenant derivados da sessão e grants self. Preserva nomes/papéis/scopes legados usados na autorização e não configura contato, Auth ou consentimento. A API não aceita alvo de outro usuário; comportamento no [C02](specs/mandato-prime-governance-contract.md#equipe-perfis-e-perfil-próprio).

Captação por assessor revalida emissor/tenant/raiz/link, limita consultas ao próprio operador e recusa origem escolhida no formulário. Pesquisa operacional usa credencial própria vinculada à inscrição, com grants de comunicação e consentimento específico. Gestão pública só reduz finalidades/retira registros, inclusive com as features desativadas. Novos índices e respostas são backend-only; detalhes nos [C07](specs/mandato-prime-political-contract.md#captação-por-credencial-do-assessor-rf-06) e [C08](specs/mandato-prime-events-contract.md#pesquisas-operacionais-rf-29). A capacidade pública exige monitoramento de abuso; supressão de estatísticas pequenas não promete anonimização.

O backend C02 v2 exige guard v2 pronto, marca explícita de convergência e vínculo coincidente de membro/tenant, sem fallback v1 ou inferência por nome/papel global. Atribuições verificam diferenças delegáveis; perfis próprios/de sistema são protegidos, com exceção de autogestão ao administrador vinculado ao acordo C10 e portador de `plan_administrator`, sem ampliar grants. Nomes têm reserva transacional e retirada de gestor confirma outro gestor ativo. Recibos e cursores são privados/vinculados ao operador. Preparar plano não migra nem concede ações. Gate global segue desativado; consumidores legados ainda exigem convergência antes de aplicar qualquer plano. Detalhes no [C02 v2](specs/mandato-prime-governance-contract.md#implementação-local-do-backend-v2) e no [ADR 054](adr/ADR-054-autogestao-administrador-plano.md).

A [fronteira operacional v1/v2](specs/mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2) relê membro, guard e perfis dentro das transações dos consumidores; DTOs forjados não são contextos válidos. Serviços convertidos mantêm grants específicos e revalidação antes de publicar resultados. Entradas legadas cercadas pela fronteira são negadas para conta/gabinete v2, mesmo com papel global. Regras de SDK preservam bootstrap próprio e fecham coleções operacionais legadas para v2 ou membro v1 em gabinete migrado. Esses bloqueios locais não comprovam inventário completo de todas as entradas nem autorizam ativação.

O [ciclo C02 v2](specs/mandato-prime-governance-contract.md#ciclo-de-membros-v2-e-transporte-de-plataforma) usa identidade Firebase e e-mail verificado nos convites legados C02; convites não criam contas Auth nem reassociam perfis existentes. `onboardingOnly` fecha os acessos legados e o SDK até a conclusão. `mandatoActivation`, `mandatoOnboarding` e as Callables de membros não exigem App Check e mantêm gates desativados; `mandatoPlatform` exige Firebase Auth e autorização de plataforma no backend. Veja o [ADR 048](adr/ADR-048-desativacao-app-check.md). O executor de corte/rollback é restrito a projeto demo emulado. Escritores globais ambíguos são bloqueados em coexistência com v2; tráfego/tarefas em andamento exigem drenagem na operação real. Cancelamento de tenant é soft-delete terminal: não apaga dados, bloqueia o acesso operacional pelo guard de tenant ativo e só libera a identidade oficial para novo cadastro quando os registros anteriores estiverem cancelados.

## Teto comercial C10

[Planos Mandato](specs/mandato-prime-platform-billing-contract.md) nunca concedem plataforma. Autorização v2 e suporte intersectam grants com o teto de acesso efetivo em transação; a [antecipação C10](adr/ADR-061-antecipacao-acesso-plano.md) pode usar o próximo termo agendado apenas para permissões, preservando preço e calendário de cobrança. Não há fallback quando o acordo marcado falta. Ações de plataforma relêem o perfil persistido; aceite inicial exige e-mail Auth correspondente, token atual e UID sem perfil/vínculo anterior. Coleções comerciais negam SDK direto inclusive plataforma; tenants C10 negam edição/criação pelo SDK legado. Justificativas ficam no domínio privado, sem duplicação em logs/auditoria. O [ADR 048](adr/ADR-048-desativacao-app-check.md) retira App Check; aceite mantém validação de Auth, destinatário e token.

A recuperação do endereço de implantação segue o [ADR 025](adr/ADR-025-destinatario-recuperavel-implantacao.md): cifra autenticada com AAD do gabinete, chave derivada com domínio separado, validação contra HMAC e exposição somente em `getDeployment` sob autorização persistida de plataforma. Não expor em listagem, auditoria, recibos ou logs; não usar o endereço retornado como prova de verificação ou de aceite.

O [ADR 027](adr/ADR-027-email-do-convite-na-ativacao.md) permite consultar o destinatário pelo token válido do convite C10. A ativação preenche e bloqueia o endereço retornado; tokens indisponíveis não revelam e-mail. Sem envelope em cadastro antigo, reemitir o convite. O aceite C10 exige e-mail Auth correspondente ao HMAC; a confirmação ocorre depois, conforme o ADR 047.

O [ADR 028](adr/ADR-028-email-no-fragmento-do-convite.md) define o e-mail codificado no fragmento do link C10. A inspeção valida o endereço contra HMAC antes de retornar ou preencher o campo; alteração na URL não altera o destinatário nem concede acesso. Aceite usa exclusivamente identidade Auth com e-mail correspondente ao convite. Sem envelope em acordo antigo, o endereço fornecido no link e correspondente ao HMAC permite recuperar o campo sem migrar dados.

O [ADR 048](adr/ADR-048-desativacao-app-check.md) dispensa App Check em todas as Callables após a publicação do backend atualizado. A inspeção continua validando o convite; o aceite C10 exige Auth e e-mail correspondente, enquanto C02 preserva sua verificação; login CLI não autentica o navegador.

O [ADR 030](adr/ADR-030-ativacao-automatica-apos-aceite.md) ativa automaticamente implantações C10 prontas no aceite verificado. Convites já aceitos podem retomar a ativação por uma mutação autenticada exclusiva do administrador vinculado; o login relê C01 após sucesso. C01 permanece read-only e implantação incompleta/pausada/cancelada não libera acesso. A data de ativação efetiva conserva a regra comercial da primeira competência no mês seguinte.

O [ADR 031](adr/ADR-031-reutilizacao-conta-gabinete-cancelado.md) permite reutilizar a conta Auth do administrador de gabinete C10 cancelado somente pelo novo aceite verificado. Perfil/binding são substituídos atomicamente, sem herdar permissões antigas; o vínculo anterior é arquivado em `mandatoBillingAgreements/{oldTenant}/formerAdministrators/{actorHash}`. Contador de gestores antigo é ajustado e histórico financeiro permanece preservado. Não reassociar conta de gabinete ativo, onboarding ou pausado, plataforma, legado, perfil desativado ou vínculo inconsistente.

O CPF da identidade parlamentar C10 é cifrado no acordo privado e só é devolvido a um superadmin autorizado por `getDeployment`. O tenant, listagens, recibos, auditorias e logs não carregam CPF em claro. Validação de dígitos verificadores não substitui confirmação em fonte oficial; ver [ADR 032](adr/ADR-032-cpf-parlamentar-implantacao.md).

`mandatoTeam` não exige App Check, conforme o [ADR 048](adr/ADR-048-desativacao-app-check.md). Ela não altera o gate C02 nem validação de membro, plano, tenant ou permissões; o transporte HTTP continua recusando ausência de Auth.

O C03 guarda o login SIOP GraphQL em envelope privado por UID e tenant. A Callable deriva ambos da sessão autorizada; o SDK não lê nem escreve o documento. A coleta agendada não assume o login de um membro. Escopo e migração constam no [ADR 062](adr/ADR-062-credencial-siop-por-usuario.md).

### Formulários públicos de feedback

As coleções `mandatoFeedback`, `mandatoFeedbackLinks` e `mandatoFeedbackWithdrawals` negam acesso direto. A Callable revalida o emissor, tenant, raiz, grants e estado antes de acesso público positivo; uma capacidade independente permite retirada sem conceder leitura ou contato. Formulários não criam consentimento para mensagens. Limites e lacunas de ativação constam no [contrato C08](specs/mandato-prime-events-contract.md#formulários-públicos-e-campanhas-rf-29).

## Central de e-mails

A central registra novos envios pela Hostinger em `platformEmailDeliveries`, com destinatário cifrado, metadados e estados de tentativa. A leitura global ocorre pela Callable C10 autorizada; SDK direto é negado. A confirmação da própria conta usa `mandatoAccountEmail` e links gerados pelo Firebase Admin SDK, sem conceder acesso ao gabinete. Contratos, dados e limites: [Central de e-mails](specs/platform-email-delivery-contract.md) · [ADR 045](adr/ADR-045-central-emails-hostinger.md).

A leitura de contas de uma implantação C10 é exclusiva da plataforma e verifica a autoridade antes e após consultar o Firebase Auth. O tenant limita a seleção de UIDs; dados de conta do convite pendente não são tratados como associação ao gabinete. O contato parlamentar é cifrado no acordo privado e retornado apenas nos detalhes autorizados, sem mudança de regras SDK. Unicidade de e-mail pertence ao Auth; uma recusa de cadastro não altera a identidade existente nem aceita convites. [ADR 046](adr/ADR-046-contato-parlamentar-contas-implantacao.md) · [Contrato C10](specs/mandato-prime-platform-billing-contract.md#contato-parlamentar-e-consulta-de-contas-v110).
