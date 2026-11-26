# CI/CD — homologação e produção

## Contrato dos ambientes

| Branch | GitHub environment | Projeto Firebase | Sites registrados |
| --- | --- | --- | --- |
| `developer` | `homologacao` | `campanha-ulissis-lima-hml` | `campanha-ulissis-lima-hml`, `gerenciador-campanha-hml` |
| `main` | `producao` | `campanha-ulissis-lima` | `campanha-ulissis-lima`, `gerenciador-campanha-mandato` |

`functions/src/firebase-environments.json` é o registro público único de projetos, números, sites de Hosting e origens externas aprovadas de contratos; `lib/firebase-environments.mjs` o compartilha com o frontend. O projeto, número do app, Auth, bucket de Storage, sites, conta de deploy e provider WIF precisam pertencer ao mesmo ambiente. Não existe projeto `default` ou fallback de produção. Desenvolvimento local segue [Operação](operations.md) e o [ADR 011](adr/ADR-011-ambientes-firebase-remotos.md): somente homologação remota, sem seed.

A leitura autenticada de 19/11/2026 confirmou a homologação, seu número, app web, os dois sites e Firestore em `southamerica-east1`. Auth foi inicializado separadamente pela API usada no CLI, com e-mail/senha e uma conta vinculada ao tenant selecionado. Faturamento permaneceu desativado; Storage e Functions tiveram listas vazias. O JSON público real está no arquivo local ignorado. O [Registro de validações](validation-log.md) distingue configuração Auth, login renderizado e acesso autenticado ainda não testado.

## Workflow

`.github/workflows/ci-deploy.yml` reage a PRs, pushes para `developer`/`main` e pedidos explícitos por `workflow_dispatch`. O CI valida o SHA exato com:

- Node.js 22, instalação pelos dois lockfiles, lint e documentação;
- testes do preparo de deploy, resolução dos ambientes e proteções de publicação;
- build do frontend e das Functions com `check:build`, usando fixture pública exclusiva de compilação;
- unitários e integração de regras/handlers com Firestore efêmero no CI, sem backend real, seed de aplicação ou credenciais de clientes.

A fixture de compilação nunca é usada por `dev`, Compose ou publicação. O job de deploy recompila com a configuração pública real do ambiente. Artefatos de homologação não são promovidos para produção.

## Ativação e proteções do CD

O job `deploy` exige sucesso de `validate` e `integration` para o mesmo SHA e branch correspondente. Publicação automática por push exige a variável **de repositório** `FIREBASE_CD_ENABLED=true`; publicação solicitada por `workflow_dispatch` exige SHA, environment e run anterior de push explicitamente informados. Ambos os caminhos usam a mesma barreira, sem fallback local. Configure os pré-requisitos externos antes de ativar a variável; esta alteração local não cadastra ambientes, permissões, faturamento ou variáveis remotas.

O environment é selecionado pela branch e cada ambiente tem fila independente, sem cancelamento de publicação em curso. PRs nunca fazem deploy, e não há `pull_request_target` nem `workflow_run` que reaproveite artefatos de PR para publicar.

Antes de autenticar no Google, `release-gate.mjs` consulta a API GitHub e reutiliza a validação de `check-github-environment.mjs`, exigindo:

- política personalizada que permita exclusivamente a branch `developer` em `homologacao` e exclusivamente `main` em `producao`, sem padrões de tags ou curingas;
- revisores obrigatórios e `prevent_self_review=true` em produção;
- acesso de leitura à configuração dessas proteções; HTTP 401/403/404 interrompe a publicação.

O gate também exige a aprovação externa do digest do workflow, os jobs/etapas completos do SHA exato e, em produção, ausência de bypass e histórico real de aprovação independente. A configuração abaixo é necessária para publicação automática **e** manual.

Apenas declarar `environment: producao` no YAML não cria aprovação obrigatória. O job mantém `contents: read` para checkout e `id-token: write` para WIF. A leitura das APIs do gate usa uma credencial dedicada, conforme a seção seguinte; o `github.token` integrado não concede todas as permissões necessárias. Configure restrições de bypass e proteção de branches conforme a política da equipe. Não desative os checks ou o verificador de environments para contornar limitações do plano GitHub.

## Credencial de leitura GitHub para o gate

Cada environment precisa do secret **`FIREBASE_RELEASE_READ_TOKEN`**, fornecido externamente por uma identidade dedicada com personal access token **fine-grained**, resource owner `Estratos-Tech` e acesso selecionado somente a `gerenciador-campanha-mandato`. As permissões exigidas são de repositório, sem escrita:

| Permissão de leitura | Uso |
| --- | --- |
| `Contents` | ponta da branch e bytes do workflow no SHA exato |
| `Actions` | workflow, runs, jobs/steps, environment, políticas de branch e histórico de aprovação |
| `Variables` | aprovação externa `FIREBASE_CI_WORKFLOW_SHA256` |
| `Environments` | variáveis do environment |
| `Metadata` | leitura implícita dos metadados do repositório |

Provisionamento externo revisado: selecionar somente esse repositório e essas permissões, definir expiração e responsável pela rotação, obter a aprovação organizacional necessária e cadastrar o secret em cada environment. Usar identidades/credenciais separadas por ambiente quando a política exigir. Não conceder `write`, administração, leitura de secrets, acesso a todos os repositórios ou token clássico `repo` como atalho. A identidade leitora não deve ser a custodiante que altera o pin ou aprova produção. Guardar evidência da seleção/permissões e testar as leituras reais antes de ativar o CD; o script limita as requisições ao repositório fixo, mas não consegue provar por uma credencial opaca todos os acessos que ela possui externamente.

As permissões `Variables` e `Environments` são do token fine-grained; não são chaves adicionais válidas em `jobs.permissions`. A API de [variáveis de repositório](https://docs.github.com/en/rest/actions/variables#get-a-repository-variable) exige `Variables: read`; [variáveis de environment](https://docs.github.com/en/rest/actions/variables#list-environment-variables) exigem `Environments: read`. O [environment](https://docs.github.com/en/rest/deployments/environments#get-an-environment) e o [histórico de aprovação](https://docs.github.com/en/rest/actions/workflow-runs#get-the-review-history-for-a-workflow-run) exigem `Actions: read`. Não adicionar permissões YAML ou inputs de emissão não suportados. A action oficial de emissão de GitHub App consultada não declara um input `permission-variables`; por isso esta implementação recebe o token fine-grained provisionado, sem simular uma emissão que não foi validada.

O workflow injeta o secret somente como `RELEASE_GITHUB_READ_TOKEN` nas três etapas `verify`, `capture` e `publish`; não o entrega aos comandos npm, à autenticação Google nem ao Firebase CLI. Não o persistir em arquivo, outputs ou logs. Ausência, valor inválido, expiração, API indisponível ou HTTP 401/403/404 interrompem antes de Firebase. `github.token`, `GITHUB_TOKEN`, credenciais do `gh` e variáveis locais não são fallback no Actions. O código continua exigindo CI, workflow/pin, destino, árvore/artefato e aprovação: fornecer um token não autoriza publicar.

O secret e sua identidade **não foram criados nem exercitados remotamente** nesta correção. Os testes usam apenas credenciais fictícias e respostas HTTP simuladas. Falta do recurso/permissão na instalação ou limitação do plano mantém o bloqueio; não substituir por uma credencial ampla para fazer o gate passar.

## Variáveis por environment

| Nome | Valor exigido |
| --- | --- |
| `FIREBASE_PROJECT_ID` | ID do projeto da tabela |
| `FIREBASE_HOSTING_SITES` | Array JSON não vazio, subconjunto dos sites registrados do próprio ambiente |
| `FIREBASE_WEB_CONFIG` | JSON público real do app web: `apiKey`, `projectId`, `authDomain`, `appId`, `storageBucket`, `messagingSenderId` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/NUMERO/locations/global/workloadIdentityPools/POOL/providers/PROVIDER`, no projeto do ambiente |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Conta de deploy pertencente ao próprio projeto |

Números confirmados: homologação `110983028593`; produção `682289196715`. A conta de deploy deve ser distinta da conta de execução das Functions. O provider de homologação `projects/110983028593/locations/global/workloadIdentityPools/github-actions/providers/github-homologacao` está ativo, e a conta `github-deploy@campanha-ulissis-lima-hml.iam.gserviceaccount.com` existe e está habilitada. Porém, tanto sua condição OIDC quanto o vínculo `roles/iam.workloadIdentityUser` ainda confiam em `EstratosTech/gerenciador-campanha-mandato`, enquanto a API GitHub confirma `Estratos-Tech/gerenciador-campanha-mandato`. Essa divergência bloqueia a autenticação esperada. Não foi alterada automaticamente.

Uma correção externa revisada precisa alinhar a condição `assertion.repository` e o membro `principalSet` ao nome real do repositório, preservando as restrições de branch, evento e environment. A condição esperada para homologação é `assertion.repository == 'Estratos-Tech/gerenciador-campanha-mandato' && assertion.ref == 'refs/heads/developer' && assertion.environment == 'homologacao' && assertion.event_name in ['push', 'workflow_dispatch']`; o vínculo deve terminar em `/attribute.repository/Estratos-Tech/gerenciador-campanha-mandato`. A listagem de pools de produção retornou vazia; não inventar um provider de produção nem reutilizar o de homologação. A inclusão de `workflow_dispatch` na confiança WIF é uma mudança externa pendente, necessária para o pedido manual protegido; não foi aplicada automaticamente.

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

A publicação inicial foi uma operação administrativa manual, registrada historicamente em [Validações](validation-log.md), anterior à barreira atual. O CLI 15.30 resolve segredos de todo o entrypoint antes de aplicar o filtro; por isso foi necessário preparar uma entrada que exporta somente o mesmo handler `mandatePublicData`. `scripts/prepare-mandate-deploy.mjs` continua sendo um preparador sem efeito remoto, testado e restrito à homologação. Ele não é uma autorização de publicação nem uma alternativa à barreira.

O caminho suportado atual publica o layout completo conhecido; uma futura publicação seletiva precisa integrar seu escopo/configuração à identidade verificada e ao workflow aprovado. Não reaplicar a receita administrativa antiga para contornar CI, segredos ausentes ou aprovação. O transporte Cloud Run da Function já publicada e suas limitações constam no registro histórico; nenhum ajuste remoto é executado por esta correção.

### Solicitação manual protegida

Requisitos: Node.js 22, GitHub CLI autenticado por um operador com leitura das APIs da tabela e permissão de solicitar workflow dispatch, checkout sem alterações rastreadas ou arquivos não rastreados, branch `developer` para homologação ou `main` para produção, e CI **de push pós-merge** completo do SHA atual na ponta remota. Detached HEAD, branches de trabalho e SHA antigo são recusados no comando local.

```bash
npm run deploy -- --environment=homologacao --ci-run=ID_DO_CI_PUSH_APROVADO
# Produção exige solicitação própria:
npm run deploy -- --environment=producao --ci-run=ID_DO_CI_PUSH_APROVADO
```

O comando não compila nem executa Firebase CLI localmente: verifica as evidências pela API GitHub e solicita o workflow protegido com SHA e destino explícitos. O retorno confirma somente a solicitação; acompanhar o resultado do Actions. Em timeout/erro de resultado incerto, consultar Actions antes de repetir, sem retentativa automática. Configuração do ambiente vem das variables remotas, incluindo projeto, sites, app, provider WIF e conta de deploy; não é substituída por arquivos locais.

`release-gate.mjs` recusa API indisponível/401/403/404, run ausente/pendente/falho, SHA/repositório/branch/workflow divergentes, resultados de PR, lista parcial, job ou etapa obrigatória ausente/duplicada/pulada. Os jobs exigidos são `Static, build and unit validation` e `Firestore emulator integration validation`, com todas as etapas obrigatórias bem-sucedidas no mesmo run/attempt. Um check verde genérico ou outro workflow não é prova suficiente.

O arquivo integral do workflow é fixado por SHA-256 em `scripts/release-policy.mjs` e precisa corresponder também à variável externa **de repositório** `FIREBASE_CI_WORKFLOW_SHA256`. Uma edição que suprima testes não passa somente por manter os nomes dos jobs. Mudanças legítimas de workflow exigem revisão do contrato e atualização explícita dessa aprovação externa; o próprio código não atualiza a variável. O valor revisado pode ser conferido com `sha256sum .github/workflows/ci-deploy.yml`. É uma dependência ainda não configurada, não uma autorização implícita para alterar o GitHub.

No Actions, `needs` aguarda os dois jobs desta execução. O pedido manual também precisa apresentar o run de push anterior completo para o mesmo SHA; um avanço da branch entre solicitação e execução causa rejeição. No push automático, o run como um todo ainda está em andamento por incluir o próprio deploy, mas **ambos os jobs de validação e suas etapas já precisam estar concluídos com sucesso**. Não há aceitação de validação pendente.

Produção exige política de branch, revisores, impedimento de autoaprovação e `can_admins_bypass=false`. Antes de Firebase, a API de histórico de aprovações precisa comprovar aprovação independente deste run/environment. Histórico ambíguo, rejeição, identidade ausente ou reaproveitamento em outro attempt bloqueiam; solicitar um novo run em vez de reutilizar aprovação. A configuração e o histórico precisam ser legíveis pelo token do verificador, inclusive acesso às variables; indisponibilidade/permissão ausente não libera um caminho alternativo.

### Identidade do build e do commit

`check:deploy` significa apenas compilação de frontend/Functions com a configuração informada. Não executa os testes completos e não autoriza publicação. O workflow recompila o commit validado com as variáveis reais do environment, em checkout do Actions; o build com fixture de PR não é um artefato publicável.

Depois do build e antes da autenticação Google, `release-artifact.mjs capture` confere CI/proteções e produz um manifesto ignorado, com SHA, ambiente, projeto, sites, identidade da configuração pública e digest dos arquivos de entrada: frontend, código/compilados/pacotes Functions, configurações e regras. O layout é restrito aos caminhos conhecidos; symlinks e configuração gerada divergente são recusados. Dependências locais de Functions não são enviadas; sua instalação no runner usa o lockfile. O manifesto descreve os arquivos de entrada, não o ZIP opaco produzido internamente pelo Firebase CLI.

Imediatamente antes de invocar Firebase, `release-artifact.mjs publish` repete a verificação GitHub/Git e recalcula essa identidade. Mudança de compilados, configuração, regras, arquivos de ambiente ou SHA impede que o processo Firebase seja iniciado. Um manifesto copiado de outro ambiente/commit também é recusado. O runner e os passos de build aprovados são parte da confiança; o manifesto não torna seguro código de build malicioso autorizado por um administrador.

O publisher também exige ADC `external_account` da action de autenticação, fonte OIDC viva do Actions e provider/conta iguais aos aprovados. Token `FIREBASE_TOKEN`, chave de service account e contas de usuário Firebase em cache são recusados como fallback. Essa conferência não substitui a restrição IAM/WIF no Google, que valida a assinatura e a confiança do token e permanece uma configuração externa necessária.

### SHA de PR e SHA pós-merge

Aprovação do PR não autoriza diretamente publicação. Merge commit, squash e rebase podem produzir SHA diferente, e o evento de PR pode testar uma referência sintética de merge. O caminho implementado exige a nova execução de **push em developer/main**, ainda que os arquivos pareçam iguais. Com CD automático desativado, esse push apenas valida; depois de concluído, seu ID pode autorizar a solicitação manual. Não se reutiliza CI de outro SHA por igualdade de árvore e não se aceita validação parcial. Outra estratégia possível é validar um artefato pós-merge em workflow separado com proveniência verificável; isso não está implementado como fallback.

### Limites e solução externa para o plano atual

A API de proteção da main retornou 403 com exigência de plano compatível. Portanto, este projeto não afirma que o GitHub bloqueia tecnicamente todos os merges. Não houve upgrade, mudança de visibilidade, bypass de proteção ou alteração automática de permissões.

Sem mudar o plano, uma solução concreta é restringir a escrita/merge a uma identidade de integração dedicada e protegida, que só aceite o SHA com CI completo e revisão independente; demais colaboradores trabalham por PR com acesso de leitura ao repositório de destino. Isso exige configuração externa revisada e proteção das credenciais dessa identidade. Proprietários/administradores continuam com autoridade administrativa; o código do repositório não pode garantir bloqueio absoluto contra eles.

Para produção, enquanto a aprovação de environment não estiver disponível/verificável, o caminho suportado permanece bloqueado. Uma alternativa externa sem upgrade GitHub é um build de publicação no Cloud Build com aprovação obrigatória, papel de aprovador separado e conta de publicação exclusiva; o executor deve verificar o SHA/CI/artefato com o mesmo rigor. Essa alternativa precisa de implementação/revisão própria e autorização dos recursos/custos; não foi criada nem usada como fallback nesta entrega.

No plano atual, uma condição WIF de repositório/branch sozinha não protege contra remoção do gate no próprio workflow. A configuração externa precisa também restringir a origem executável revisada: por exemplo, `assertion.workflow_ref` exato e `assertion.workflow_sha` limitado ao commit de publicação aprovado, atualizado por responsável independente a cada liberação; ou um workflow reutilizável de publicação fixado em revisão imutável e sob custódia separada. Essa confiança não foi provisionada. Não aceitar uma referência de branch mutável como equivalente a um workflow de publicação imutável.

Em ambos os casos, a barreira efetiva contra Firebase CLI direto depende de IAM: restringir os papéis de publicação às identidades controladas e rever privilégios humanos, chaves e confiança WIF. Um administrador com credenciais Firebase suficientes ainda pode invocar o CLI fora dos scripts. O que esta alteração garante é o bloqueio do **caminho suportado pelo projeto**, com evidências testadas de que ele não inicia Firebase em estados proibidos. A configuração IAM/GitHub externa e a revisão de quem pode alterar a aprovação do workflow permanecem pendentes.

## Pré-requisitos externos ainda pendentes

Na inspeção de 19/11/2026, a API GitHub retornou lista vazia de environments e de variáveis de repositório. A leitura de proteção de branch retornou HTTP 403 com exigência de plano compatível. Nenhuma configuração remota foi modificada.

O acesso, a configuração pública real e o Auth de homologação já foram preparados; faturamento foi ativado por solicitação explícita em 20/11/2026. Hosting, regras/índices Firestore, Storage e `mandatePublicData` já tiveram publicação manual autorizada. As demais Functions continuam pendentes; a publicação seletiva não comprova funcionamento de todo o backend. Para liberar o novo caminho suportado, ainda é necessário provisionar e validar a credencial fina de leitura `FIREBASE_RELEASE_READ_TOKEN`, revisar e registrar `FIREBASE_CI_WORKFLOW_SHA256`, disponibilizar o workflow/contrato revisados em cada branch de destino por PR autorizado, resolver serviços/segredos próprios, corrigir WIF/IAM e configurar environments/variáveis/proteções com leitura suficiente pela API. Produção requer identidade e aprovação próprias. Nada disso foi criado automaticamente. Só após configurar e validar essas condições se considera ativar `FIREBASE_CD_ENABLED` para pushes; pedidos manuais também permanecem bloqueados enquanto faltar proteção. O [Registro de validações](validation-log.md) lista verificações efetivamente executadas.

## Recuperação

Hosting, Functions, regras e índices não têm rollback atômico. Em falha parcial, identificar SHA/projeto/serviços alterados, preservar evidências e escolher uma correção compatível com os dados. Restaurar Hosting não reverte Functions, regras, índices ou dados. Preferir correção revisada e CI aprovado; não reexecutar indiscriminadamente um workflow antigo. Smoke tests não devem enviar mensagens, executar pagamentos ou alterar dados pessoais.

## Consulta de fontes reais sem publicação Firebase

O workflow `monitor-fontes-reais.yml` é separado do fluxo de release: somente `workflow_dispatch`, `contents: read`, instalação/compilação do backend e execução de `scripts/monitor-fontes-reais.mjs`. Não tem gatilho de push, PR ou cron, acesso a secrets, OIDC/WIF, projeto Firebase ou etapa de deploy. O push de uma branch `codex/...` também não satisfaz os filtros de branch do CI/release existente. Preparar/publicar esses arquivos não inicia a consulta.

O [roteiro de consulta real](testing.md#consulta-manual-com-dados-oficiais-reais) descreve parâmetros, relatório agregado, limites de cobertura e a exigência do GitHub de o workflow existir na branch padrão para execução manual. Na entrega de 26/11/2026 o usuário autorizou somente uma nova branch, sem merge/PR, testes ou banco. O workflow fica preparado; não há autorização implícita para colocá-lo na branch padrão ou executá-lo.

## Referências oficiais

- [Firebase: projetos separados por ambiente](https://firebase.google.com/docs/projects/dev-workflows/general-best-practices)
- [GitHub: environments e proteções](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [Compose: variáveis obrigatórias e interpolação](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)
