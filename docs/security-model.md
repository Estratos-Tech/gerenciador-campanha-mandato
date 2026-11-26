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

### Monitor legislativo e boletins

`manageLegislativeMonitor` resolve o gabinete pelo perfil persistido e exige administrador ativo com acesso pleno ao próprio gabinete de mandato. As operações internas da fila verificam novamente o vínculo do destinatário. Configuração e conciliação passam pela Callable; o cliente não escolhe tenant, destinatário ou ocorrência para conciliar. A lista retorna somente título, nome autorizado, estado e ID da entrega, sem expor configuração Gmail. O comprovante é informado pelo administrador após conferência e não representa uma consulta automática ao Gmail. As regras negam acesso direto a `legislativeMonitors`, `mandateBulletinRuns` e `mandateBulletinDeliveries`, inclusive a administradores de plataforma. A evidência bruta em `legislative-monitors/{tenantId}/` no Storage fica restrita ao backend.

### Storage

O acesso direto é bloqueado pelas regras atuais. O backend arquiva e entrega documentos públicos autorizados. Adicionar um novo caminho exige revisar `storage.rules` e o fluxo de download.

## Isolamento entre ambientes

A política de ambientes está no [ADR 011](adr/ADR-011-ambientes-firebase-remotos.md), e os controles operacionais em [CI/CD](ci-cd.md). O frontend exige configuração pública explícita do próprio projeto para Auth e Storage, associa app/número/projeto e compartilha a mesma inicialização com Firestore e Functions. Desenvolvimento e loopback recusam produção. Ausência de homologação não libera fallback. A chave pública opaca de Auth é vinculada ao projeto pela consulta de metadados públicos antes de inicializar os SDKs; erro ou divergência interrompe o acesso.

As contas de execução e URLs públicas das Functions são resolvidas pelo contexto do projeto, com recusa de contas ou origens de outro projeto. Os sites secundários de Hosting vêm do mesmo registro público compartilhado. A sincronização de contratos também exige endpoint explícito autorizado para o projeto e recusa redirecionamentos; sua política está em [Integrações](integrations.md#plataforma-de-contratos-por-ambiente). CI/CD valida também sites, conta de deploy, provider e proteção real do environment antes de autenticar no Google. Nenhuma credencial ou dado de produção é copiado para homologação.

## Dados sensíveis

São sensíveis, entre outros: CPF, telefone, endereço, credenciais BB/SIOP/Meta, certificados A1, tokens, conteúdo de mensagens e arquivos financeiros.

- Credenciais globais ficam no Secret Manager.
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
