# Modelo de segurança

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

Handlers devem:

- exigir `request.auth` quando o fluxo não for explicitamente público;
- carregar `users/{uid}` e validar `active`, papel, escopo e tenant;
- carregar o tenant e respeitar `status`;
- validar forma, tamanho e enumerações de toda entrada;
- conferir que identidades eleitorais/parlamentares pertencem ao tenant;
- em leitura da visão materializada de emendas, usar somente o código do parlamentar persistido no tenant e conferir ano e autor no documento de escopo antes de retornar linhas; se o código faltar, validar a autoria na fonte oficial;
- evitar retornar respostas brutas que possam conter segredos de terceiros.

### Notícias na web (Mandato)

A action `webNews` de `mandatePublicData` exige autenticação, perfil persistido ativo com papel `admin`, sem escopo `territory_agenda`, e vínculo ao tenant selecionado. Somente `platformRole=platform_admin` explícito permite selecionar outro tenant; não há exceção por email. O tenant deve existir, estar `active`, em `systemMode=mandate`, e ter parlamentar cadastrado. Nome e identidade do payload são ignorados: o backend passa somente a identidade persistida e as datas validadas ao conector RSS. Falhas de vínculo são negadas antes de ler o tenant solicitado.

Esta autorização é específica da action; não muda as actions legadas. Ela é executada em cada chamada, antes de qualquer leitura de cache, incluindo cache hit. O nome e o par oficial `id`/`source` persistidos precisam ser válidos; a chave inclui esses valores e o tenant, impedindo reaproveitamento entre identidades ou clientes. A autorização/identidade é resolvida no início da requisição; uma alteração de cadastro afeta as chamadas seguintes e não transfere o resultado em andamento para a nova identidade.

A integração não aceita URLs de consulta do navegador e não segue redirecionamentos ou links dos itens. `mandateWebNewsCache/{tenantId}/queries/{queryHash}` é backend-only, com negação explícita recursiva em `firestore.rules`, inclusive para administradores de plataforma. Não há leitura direta pelo frontend nem mudança em Storage. Cache e locks são manipulados pelo Admin SDK; `force` e filtros livres não são repassados ao serviço. Testes: `functions/test/mandate-web-news.test.cjs`, `functions/test/mandate-web-news-cache.test.cjs` e `functions/test/tenant-rules.test.cjs`.

### Leitura coletiva salva e filtros de relatórios

`collectiveSnapshot` valida usuário autenticado, perfil persistido admin ativo sem `territory_agenda`, tenant ativo e vínculo ao tenant; somente `platform_admin` explícito pode atravessar tenants, sem exceção por email. Exercício/autoria são resolvidos a partir dos escopos salvos autorizados. Linhas normalizadas e hash pertencem à mesma posição materializada; a raiz de outro retrato não é fallback. A leitura não chama o coletor financeiro externo. O contrato e as lacunas de campos legados estão em [Emendas — filtragem avançada](modules/amendments.md#filtragem-avançada-e-exportação-do-recorte-atual).

Caches de filtros/retratos incluem usuário, tenant e hash da identidade parlamentar. O contexto é revalidado antes de reutilizar linhas e filtros do escopo anterior não atravessam a troca de identidade. Prévia, relatório e download pendente são invalidados nessa troca; a geração assíncrona confere novamente o escopo antes de criar o arquivo. O backend continua sendo a fronteira de autorização, independentemente das opções exibidas no navegador.

### Notificações de emendas

A consulta `beneficiaryProfile` exige a autorização administrativa da área Emendas antes de ler cache empresarial ou visão de emendas. O CNPJ é reduzido a 14 dígitos; a URL externa tem host fixo, sem parâmetros livres nem redirecionamento. A pesquisa de vínculos usa o exercício e autor do tenant, valida o documento de escopo materializado e filtra cada linha pelo CNPJ exato antes de responder. O cache empresarial está em `amendmentMonitors/{tenantId}/companyProfiles/{cnpj}`, acessível somente pelo Admin SDK. O navegador guarda a resposta por cinco minutos na aba, sob chave de usuário e tenant.

As contagens e páginas de notificações de Emendas passam pela autorização administrativa vigente de `handleAmendments`. `notificationPage` aceita somente categoria e cursor; caminhos, tenant efetivo e escopos não são derivados do cursor. O documento do cursor é relido sob `amendmentMonitors/{tenantId}` e deve pertencer ao escopo autorizado antes de continuar a consulta. As coleções continuam bloqueadas para acesso direto pelo navegador.

As ações de acompanhamento de emendas usam a mesma autorização administrativa da Callable. O número deve corresponder ao exercício e autor do parlamentar do tenant; uma emenda só pode entrar na lista após existir na visão materializada autorizada. Lista e anotações são filtradas novamente pelo autor e exercício vigentes. Leituras paginadas, resumos e dossiês exigem identidade e autoria verificadas no monitor; gravações revalidam a autorização e a identidade na transação. Revisões e recibos impedem sobrescritas concorrentes e repetições de operações. O navegador não lê nem escreve diretamente `trackedAmendments`, anotações, histórico ou recibos; o fechamento do acompanhamento preserva o histórico interno, sem alterar fontes oficiais. A sondagem SIOP usa apenas a credencial salva, tem intervalo mínimo de 60 segundos por tenant e retorna status resumido sem token ou payload.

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

## Revisão de segurança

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
