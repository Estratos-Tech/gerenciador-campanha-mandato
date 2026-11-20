# CI/CD — homologação e produção

## Contrato dos ambientes

| Branch | GitHub environment | Projeto Firebase | Sites registrados |
| --- | --- | --- | --- |
| `developer` | `homologacao` | `campanha-ulissis-lima-hml` | `campanha-ulissis-lima-hml`, `gerenciador-campanha-hml` |
| `main` | `producao` | `campanha-ulissis-lima` | `campanha-ulissis-lima`, `gerenciador-campanha-mandato` |

`functions/src/firebase-environments.json` é o registro público único de projetos, números, sites de Hosting e origens externas aprovadas de contratos; `lib/firebase-environments.mjs` o compartilha com o frontend. O projeto, número do app, Auth, bucket de Storage, sites, conta de deploy e provider WIF precisam pertencer ao mesmo ambiente. Não existe projeto `default` ou fallback de produção. Desenvolvimento local segue [Operação](operations.md) e o [ADR 011](adr/ADR-011-ambientes-firebase-remotos.md): somente homologação remota, sem seed.

A leitura autenticada de 19/11/2026 confirmou a homologação, seu número, app web, os dois sites e Firestore em `southamerica-east1`. Auth foi inicializado separadamente pela API usada no CLI, com e-mail/senha e uma conta vinculada ao tenant selecionado. Faturamento permaneceu desativado; Storage e Functions tiveram listas vazias. O JSON público real está no arquivo local ignorado. O [Registro de validações](validation-log.md) distingue configuração Auth, login renderizado e acesso autenticado ainda não testado.

## Workflow

`.github/workflows/ci-deploy.yml` reage a PRs e pushes para `developer`/`main`. O CI valida o SHA exato com:

- Node.js 22, instalação pelos dois lockfiles, lint e documentação;
- testes do preparo de deploy, resolução dos ambientes e proteções de publicação;
- build do frontend e das Functions com `check:build`, usando fixture pública exclusiva de compilação;
- unitários e integração de regras/handlers com Firestore efêmero no CI, sem backend real, seed de aplicação ou credenciais de clientes.

A fixture de compilação nunca é usada por `dev`, Compose ou publicação. O job de deploy recompila com a configuração pública real do ambiente. Artefatos de homologação não são promovidos para produção.

## Ativação e proteções do CD

O job `deploy` exige push na branch correspondente, sucesso de `validate` e `integration`, e a variável **de repositório** `FIREBASE_CD_ENABLED=true`. Sem essa ativação explícita, o CI não publica. Configure os pré-requisitos externos antes de ativar a variável; esta alteração local não cadastra ambientes, permissões, faturamento ou variáveis remotas.

O environment é selecionado pela branch e cada ambiente tem fila independente, sem cancelamento de publicação em curso. PRs nunca fazem deploy, e não há `pull_request_target` nem `workflow_run`.

Antes de autenticar no Google, `check-github-environment.mjs` consulta a API GitHub e exige:

- política personalizada que permita exclusivamente a branch `developer` em `homologacao` e exclusivamente `main` em `producao`, sem padrões de tags ou curingas;
- revisores obrigatórios e `prevent_self_review=true` em produção;
- acesso de leitura à configuração dessas proteções; HTTP 401/403/404 interrompe a publicação.

Apenas declarar `environment: producao` no YAML não cria aprovação obrigatória. O job usa `actions: read` para conferir as proteções e `id-token: write` apenas para o deploy. Configure restrições de bypass e proteção de branches conforme a política da equipe. Não desative os checks ou o verificador de environments para contornar limitações do plano GitHub.

## Variáveis por environment

| Nome | Valor exigido |
| --- | --- |
| `FIREBASE_PROJECT_ID` | ID do projeto da tabela |
| `FIREBASE_HOSTING_SITES` | Array JSON não vazio, subconjunto dos sites registrados do próprio ambiente |
| `FIREBASE_WEB_CONFIG` | JSON público real do app web: `apiKey`, `projectId`, `authDomain`, `appId`, `storageBucket`, `messagingSenderId` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/NUMERO/locations/global/workloadIdentityPools/POOL/providers/PROVIDER`, no projeto do ambiente |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Conta de deploy pertencente ao próprio projeto |

Números confirmados: homologação `110983028593`; produção `682289196715`. A conta de deploy deve ser distinta da conta de execução das Functions. O provider de homologação `projects/110983028593/locations/global/workloadIdentityPools/github-actions/providers/github-homologacao` está ativo, e a conta `github-deploy@campanha-ulissis-lima-hml.iam.gserviceaccount.com` existe e está habilitada. Porém, tanto sua condição OIDC quanto o vínculo `roles/iam.workloadIdentityUser` ainda confiam em `EstratosTech/gerenciador-campanha-mandato`, enquanto a API GitHub confirma `Estratos-Tech/gerenciador-campanha-mandato`. Essa divergência bloqueia a autenticação esperada. Não foi alterada automaticamente.

Uma correção externa revisada precisa alinhar a condição `assertion.repository` e o membro `principalSet` ao nome real do repositório, preservando as restrições de branch, evento e environment. A condição esperada para homologação é `assertion.repository == 'Estratos-Tech/gerenciador-campanha-mandato' && assertion.ref == 'refs/heads/developer' && assertion.environment == 'homologacao' && assertion.event_name == 'push'`; o vínculo deve terminar em `/attribute.repository/Estratos-Tech/gerenciador-campanha-mandato`. A listagem de pools de produção retornou vazia; não inventar um provider de produção nem reutilizar o de homologação.

`FIREBASE_WEB_CONFIG` é público e entra no bundle; não colocar chaves administrativas, tokens ou segredos em `VITE_*`. O preparador exporta somente os seis campos públicos reconhecidos. Antes de inicializar os SDKs, o navegador verifica se a chave de Auth resolve ao número esperado do projeto; a consulta é de metadados públicos e falha sem fallback. Credenciais bancárias, certificados e tokens de integrações permanecem no Secret Manager e nas configurações cifradas de cada ambiente. Nunca trocar `BB_BANK_CONFIG_KEY` de uma instalação existente ou copiá-la para homologação.

## Identidade e URLs das Functions

`functions/src/runtime-environment.ts` resolve o projeto de `GCLOUD_PROJECT`, `GOOGLE_CLOUD_PROJECT` e `FIREBASE_CONFIG`, rejeitando valores conflitantes. A conta padrão é `firebase-adminsdk-fbsvc@PROJETO.iam.gserviceaccount.com`; uma alternativa explícita `FUNCTIONS_RUNTIME_SERVICE_ACCOUNT` precisa pertencer ao mesmo projeto. Sem contexto de projeto, as opções delegam a escolha ao runtime default do projeto selecionado, sem fallback de produção.

Links públicos e callback OAuth são resolvidos no momento da operação a partir do projeto atual. `APPLICATION_ORIGIN`, quando configurado, aceita somente as origens HTTPS dos sites de Hosting registrados para o projeto em execução, incluindo os sites secundários; sites de outro ambiente, credenciais na URL, portas alternativas, caminhos, query e fragmento são recusados. A associação dos dois sites registrados de cada ambiente foi confirmada por leitura autenticada; isso não comprova que suas rotas estejam publicadas. A conta, as permissões de Tasks e o callback Meta precisam estar disponíveis e autorizados no ambiente antes da ativação do CD. A configuração pública do runtime usa `functions/.env.<projectId>`; `CONTRACT_ROSTER_SYNC_URL` é obrigatório somente para habilitar a sincronização da equipe, com a política de origem definida em [Integrações](integrations.md#plataforma-de-contratos-por-ambiente). Sua ausência desabilita essa operação, sem fallback.

O código declara os seguintes segredos: `BB_BANK_CONFIG_KEY`, `BB_PIX_SANDBOX_CONFIG`, `BB_WEBHOOK_EDGE_KEY`, `CAMPAIGN_ANALYTICS_OPENAI_API_KEY`, `CAMPAIGN_INSTAGRAM_APP_ID`, `CAMPAIGN_INSTAGRAM_APP_SECRET`, `FINANCE_SYNC_TOKEN`, `META_ACCESS_TOKEN`, `META_IG_USER_ID`, `META_INSTAGRAM_ACCESS_TOKEN`, `META_PHONE_NUMBER_ID` e `OPENAI_API_KEY`. Eles são vinculados por Function: inclusive operações agregadas, como `createPerson` e `bootstrapAdmin`, dependem de grupos de integrações declarados no código. Um deploy de todas as Functions precisa resolver essas dependências antes de publicar; não criar valores falsos ou copiar segredos de produção para satisfazer o CLI. A listagem de metadados do Secret Manager da homologação respondeu `403 SERVICE_DISABLED`; nenhum valor foi lido. A ativação da API e o provisionamento de credenciais próprias permanecem externos. Permissões de runtime, invocação, filas e agendadores precisam ser revistas ao publicar, sem acionar mensagens, pagamentos ou monitores reais como smoke test.

## Publicação

O preparador valida os destinos antes do build/autenticação e gera `firebase.ci.json` a partir dos templates existentes, substituindo os sites por sua lista explícita. Templates divergentes são recusados. O mesmo SHA aprovado é compilado com a configuração real do environment, e `google-github-actions/auth` autentica por OIDC/WIF, sem chave permanente.

A publicação manual autorizada de homologação já liberou os dois sites Hosting, as regras/índices Firestore, o bucket/regras Storage e, seletivamente, `mandatePublicData`, usando conta CLI explícita e projeto fixado, sem WIF/GitHub. As demais Functions não foram incluídas porque suas configurações e credenciais próprias continuam pendentes. Isso não comprova funcionamento do workflow remoto nem dispensa as proteções descritas neste documento. Evidência, versões e limitações: [Registro de validações](validation-log.md).

O comando de deploy passa `--project`, `--config`, `--non-interactive` e publica Hosting, Functions, regras/índices do Firestore e regras de Storage. Ele não provisiona projeto, faturamento, banco, bucket, usuários, segredos ou integrações; não copia dados entre ambientes. O resumo de sucesso registra SHA, projeto e sites somente depois de o CLI concluir.

WIF deve restringir organização/repositório, evento push, branch e environment. Para jobs com environment, a claim `sub` contém o environment, portanto a claim `ref` também precisa ser conferida. A identidade federada só assume a conta correspondente, com permissões mínimas no projeto daquele ambiente. Não conceder Owner/Editor para contornar falhas.

## Operação manual explícita

### Publicação seletiva inicial de mandato na homologação

O Firebase CLI 15.30 resolve parâmetros secretos de todo o entrypoint antes de aplicar o filtro `--only`. Por isso, mesmo `functions:mandatePublicData` com `lib/index.js` exige segredos de integrações ainda não configuradas. Não criar valores fictícios para contornar essa dependência.

`functions/src/mandate-entry.ts` inicializa o Admin SDK e reexporta somente o mesmo handler `mandatePublicData`, sem carregar as demais Functions. Após compilar, `scripts/prepare-mandate-deploy.mjs` prepara um artefato local ignorado, preserva os locks e o código compilado, define esse entrypoint e copia somente a origem pública de Hosting. O preparador recusa produção/projeto ausente e não executa publicação. O entrypoint completo e o workflow geral permanecem os mesmos.

```bash
npm --prefix functions run build
FIREBASE_PROJECT_ID=campanha-ulissis-lima-hml node scripts/prepare-mandate-deploy.mjs
# Use o configPath retornado, com uma conta CLI autorizada explicitamente:
npx firebase deploy --project campanha-ulissis-lima-hml --account CONTA_AUTORIZADA \
  --config CONFIG_PATH_RETORNADO --only functions:mandatePublicData --non-interactive
```

Conferir o inventário remoto antes de repetir uma publicação parcial. Não executar um deploy completo desse artefato para substituir outras Functions. O transporte callable de `mandatePublicData` usa a configuração de Cloud Run `invokerIamDisabled` prevista no código, necessária sob Domain Restricted Sharing; o handler continua exigindo Firebase Auth e perfil persistido, além das verificações de tenant por action. Depois da publicação, conferir essa configuração, `OPTIONS` e rejeição anônima. Com `gcloud` instalado e conta autorizada, o ajuste equivalente documentado pelo Google é:

```bash
gcloud run services update mandatepublicdata --project campanha-ulissis-lima-hml \
  --region southamerica-east1 --account CONTA_AUTORIZADA --no-invoker-iam-check
```

Não ampliar IAM para `allUsers` para contornar política organizacional. Um redeploy exige conferir novamente o transporte; a preparação local não aplica configurações Cloud Run. A publicação inicial precisou de uma nova revisão com o mesmo código para aplicar o ajuste, devido a conflito com o nome da revisão gerenciada; os recibos preservam as tentativas e a confirmação final.

### Publicação completa

Após autenticação de uma conta autorizada e configuração de `FIREBASE_PROJECT_ID`, `FIREBASE_HOSTING_SITES` e `FIREBASE_WEB_CONFIG`:

```bash
npm run deploy -- --environment=homologacao
# Produção exige solicitação própria:
npm run deploy -- --environment=producao
```

O script manual valida o destino, compila e publica com projeto/config explícitos. `npm run deploy` sem ambiente falha antes de executar Firebase. Este script não implementa a aprovação do GitHub; sua execução depende de autorização operacional própria.

## Pré-requisitos externos ainda pendentes

Na inspeção de 19/11/2026, a API GitHub retornou lista vazia de environments e de variáveis de repositório. A leitura de proteção de branch retornou HTTP 403 com exigência de plano compatível. Nenhuma configuração remota foi modificada.

O acesso, a configuração pública real e o Auth de homologação já foram preparados; faturamento foi ativado por solicitação explícita em 20/11/2026. Hosting, regras/índices Firestore, Storage e `mandatePublicData` já tiveram publicação manual autorizada. As demais Functions continuam pendentes; a publicação seletiva não comprova funcionamento de todo o backend. Para ativar o fluxo automático, ainda é necessário resolver os serviços e segredos próprios, corrigir WIF/IAM, configurar os environments/variáveis/proteções no GitHub e criar uma identidade separada de produção. Depois, mediante solicitação de commit/push/publicação, validar o CI remoto e só então ativar `FIREBASE_CD_ENABLED`. Não declarar CD operacional antes disso. O [Registro de validações](validation-log.md) lista somente verificações efetivamente executadas.

## Recuperação

Hosting, Functions, regras e índices não têm rollback atômico. Em falha parcial, identificar SHA/projeto/serviços alterados, preservar evidências e escolher uma correção compatível com os dados. Restaurar Hosting não reverte Functions, regras, índices ou dados. Preferir correção revisada e CI aprovado; não reexecutar indiscriminadamente um workflow antigo. Smoke tests não devem enviar mensagens, executar pagamentos ou alterar dados pessoais.

## Referências oficiais

- [Firebase: projetos separados por ambiente](https://firebase.google.com/docs/projects/dev-workflows/general-best-practices)
- [GitHub: environments e proteções](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [Compose: variáveis obrigatórias e interpolação](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)
