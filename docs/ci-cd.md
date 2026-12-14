# CI/CD — homologação e produção

## Estado da implementação

O workflow está em `.github/workflows/ci-deploy.yml`. O job `deploy` executa somente em push para `developer`, após os dois jobs de validação, e seleciona exclusivamente `homologacao`. PRs e pushes em `main` não publicam. O environment, suas variáveis e a identidade federada de HML foram provisionados e a execução do SHA `4b4a1f512d935d98d75950ad5de39e05171ab16e` terminou com sucesso em 28/11/2026. CI verde isolado não significa deploy realizado; conferir o job de publicação e o SHA. Consulte as evidências e limitações em [Registro de validações](validation-log.md).

O plano atual do repositório privado não oferece proteção nativa de branches ou rulesets (API GitHub retornou HTTP 403). O environment `homologacao` aceita somente `developer`, e a identidade federada exige ID imutável do repositório e proprietário, evento `push`, essa branch e o environment. Isso restringe o deploy, mas não substitui a exigência de revisão e checks para aceitar mudanças em `developer`. A equipe deve habilitar proteção efetiva na plataforma antes de considerar esse controle concluído. Produção permanece desativada.

A ativação futura de produção exige alteração revisada, aprovação efetiva no environment `producao` e confirmação de todos os pré-requisitos administrativos abaixo. Não alterar `needs: [validate, integration]` para contornar um CI vermelho. O comando manual `npm run deploy` continua exigindo autorização própria.

Não cadastrar credenciais/permissões de produção antes de confirmar as proteções descritas abaixo. Apenas declarar `environment: producao` no YAML **não cria uma aprovação obrigatória**: os revisores e restrições devem estar configurados no GitHub. Se o plano/visibilidade do repositório não oferecer essa proteção, não ativar o deploy de produção até definir e revisar uma alternativa efetiva.

## Branches, eventos e ambientes

| Evento | Validação | Publicação |
| --- | --- | --- |
| PR para `developer` | estática/build/unitários e integração | nenhuma |
| Push/merge em `developer` | mesmos dois jobs | homologação, somente após ambos passarem e com ambiente configurado |
| PR para `main` | estática/build/unitários e integração | nenhuma |
| Push/merge em `main` | mesmos dois jobs | nenhuma; deploy explicitamente desativado |

Fluxo de trabalho: branch de trabalho → PR para `developer` → homologação → PR de promoção para `main` → produção. O workflow verifica o SHA final de cada push, mesmo quando o merge altera o SHA antes testado no PR. Não há deploy em PR, `pull_request_target` ou `workflow_run`.

Produção usa `campanha-ulissis-lima`. A [homologação de desenvolvimento](operations.md#ambientes) usa `campanha-ulissis-lima-hml`. A publicação depende da configuração do GitHub Environment, das permissões e dos destinos documentados abaixo.

## O que o workflow executa

### Validação estática, build e unitários

- Instala Node.js 22 e dependências pelos lockfiles da raiz e de `functions`, com cache npm.
- Executa os testes do preparo do deploy, lint e checagem de documentação.
- Compila frontend Vite e backend TypeScript com `check:build`, usando uma configuração pública sintética de homologação exclusiva dessa verificação.
- Executa `test:unit`, incluindo os testes de resolução da configuração Firebase.

O build Vite não equivale a uma checagem TypeScript independente do frontend. O workflow não introduz essa nova checagem nesta entrega.

A fixture de compilação nunca é usada por `dev`, Compose ou publicação. O job de deploy continua recompilando com a configuração pública real validada do ambiente.

### Integração

- Usa Node.js 22 e Java 21.
- Executa `npm run test:integration`: compila Functions e inicia apenas o emulador Firestore por `emulators:exec`, com `firebase.test.json` e projeto fictício `demo-campanha-bb`.
- Executa os arquivos legados de integração, incluindo a cota RP6, e descobre as suítes `*.integration.cjs` conforme [Testes](testing.md).
- Não executa `test:bb:connection`, seed em projeto real ou testes externos de pagamento/mensagens.

### Publicação em homologação

O job `deploy` depende dos dois jobs anteriores, roda apenas após push em `developer`, faz checkout do mesmo SHA e usa o environment `homologacao`. Ele:

1. Valida todas as variáveis obrigatórias antes de autenticar, incluindo a chave pública do App Check.
2. Gera `firebase.ci.json`, preservando regras/índices/Functions e o template de Hosting de `firebase.json`, mas substituindo os sites pelos explicitamente configurados no environment. Templates de Hosting divergentes são rejeitados, em vez de escolher silenciosamente um deles.
3. Exporta a configuração pública do frontend em `VITE_FIREBASE_CONFIG` e recompila para o ambiente selecionado. O artefato é reconstruído a partir do SHA validado; não se promove o bundle de homologação para produção.
4. Autentica com `google-github-actions/auth` por OIDC/WIF e Application Default Credentials, sem chave JSON permanente.
5. Publica com `--project`, `--config` e `--non-interactive` explícitos. O seletor de Functions é gerado a partir dos endpoints exportados pelo build; o deploy não remove automaticamente Functions remotas ausentes nesta revisão. A aposentadoria dessas Functions exige análise e publicação separadas.
6. Registra SHA, ambiente, projeto e sites no resumo da execução. O resumo de sucesso só é escrito se o comando de deploy terminar com sucesso.

Escopo publicado: **Hosting, Functions, regras e índices do Firestore**. Storage está deliberadamente fora, por paridade com o script `npm run deploy` existente. Mudanças em `storage.rules` precisam de publicação autorizada específica; não presumir que foram aplicadas pelo CD.

Publicações são serializadas por ambiente com `cancel-in-progress: false`. Não há cancelamento global que interrompa um deploy em curso. A fila de concorrência do GitHub não deve ser tratada como histórico FIFO de todas as revisões: conferir o SHA efetivamente publicado no resumo.

## Configuração administrativa obrigatória

### 1. Preparar o projeto Firebase de homologação

Responsável pelo ambiente deve criar/provisionar:

- Projeto Firebase separado, com plano/faturamento e APIs compatíveis com as Functions utilizadas.
- App web e site(s) Hosting próprios.
- Auth, Firestore, Storage e localização dos recursos conforme a arquitetura da aplicação.
- Provedores de login e domínios autorizados no Auth de homologação.
- Secret Manager e configurações por tenant exclusivas de homologação.
- Dados fictícios e usuários de teste com papéis adequados.

Não copiar dados, certificados, tokens ou chaves reais. Revisar todas as Functions publicadas: gatilhos, webhooks e agendamentos também serão implantados. Integrações bancárias, WhatsApp, Instagram e demais efeitos externos devem permanecer desabilitados ou apontar para sandbox com contas próprias. A separação do projeto, sozinha, não torna uma integração externa segura.

### 2. Criar GitHub environments

No repositório `Estratos-Tech/gerenciador-campanha-mandato`, criar:

| Environment | Branch permitida | Aprovação |
| --- | --- | --- |
| `homologacao` | somente `developer` | automática, sem revisão de deploy |
| `producao` | somente `main` | required reviewers; impedir autoaprovação e bypass conforme política |

Conferir que o plano do GitHub oferece essas proteções para a visibilidade do repositório. Não considerar o mecanismo operacional enquanto essa verificação estiver pendente.

### 3. Cadastrar as variáveis em cada environment

Usar **Environment variables** (`vars`), com valores próprios para cada ambiente:

| Variável | Conteúdo |
| --- | --- |
| `FIREBASE_PROJECT_ID` | ID real do projeto. Produção exige `campanha-ulissis-lima`; homologação rejeita esse ID e projetos `demo-*` |
| `FIREBASE_HOSTING_SITES` | Array JSON não vazio de IDs de sites já criados, por exemplo `["site-homologacao"]`; o exemplo não é um recurso provisionado |
| `FIREBASE_WEB_CONFIG` | Objeto JSON público fornecido pelo app web Firebase, com `apiKey`, `authDomain`, `projectId`, `appId`, `storageBucket` e `messagingSenderId` obrigatórios |
| `FIREBASE_APP_CHECK_SITE_KEY` | Chave **pública** reCAPTCHA v3 do app web daquele ambiente; obrigatória para preparar/publicar o bundle |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Recurso completo `projects/NUMERO/locations/global/workloadIdentityPools/POOL/providers/PROVIDER` |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | E-mail da conta de serviço de deploy daquele ambiente |

O `projectId` do app web deve coincidir com `FIREBASE_PROJECT_ID`. Homologação também rejeita os hosts conhecidos de Auth e Storage de produção, antes da autenticação e do deploy. Não há fallback para o projeto default de `.firebaserc` no workflow.

Em produção existem dois sites no `firebase.json`: `campanha-ulissis-lima` e `gerenciador-campanha-mandato`. O responsável deve escolher explicitamente quais publicar em `FIREBASE_HOSTING_SITES`; a lista não é herdada automaticamente.

A configuração web é pública e vai para o bundle do navegador. **Não inserir segredos nessa variável, em variáveis `VITE_*`, no YAML ou no repositório.** Credenciais de integrações devem permanecer no Secret Manager e nas configurações cifradas do ambiente. Não trocar `BB_BANK_CONFIG_KEY` de uma instalação existente.

### 4. Configurar OIDC/WIF e IAM

Provisionar preferencialmente uma conta de serviço de deploy e um provider/restrição de confiança por ambiente. O workflow solicita `id-token: write` somente no job de deploy; os jobs de PR têm apenas leitura do repositório e não usam a identidade de publicação.

A configuração de confiança deve restringir **organização/repositório, evento push, branch e environment**, e não apenas confiar no emissor global do GitHub. Para jobs que usam environment, o `sub` padrão referencia o environment (por exemplo, `repo:Estratos-Tech/gerenciador-campanha-mandato:environment:homologacao`), não a branch. Por isso validar também a claim `ref` correspondente. Mapear os atributos necessários e, quando disponível, preferir IDs imutáveis de organização/repositório nas condições para reduzir riscos de reutilização de nomes.

Autorizar a identidade federada a assumir somente a conta de serviço correspondente, com `roles/iam.workloadIdentityUser`. Conceder à conta de deploy apenas os acessos necessários aos recursos do projeto de destino: publicação de Hosting e Functions, regras/índices, serviços de build/artefatos utilizados e uso das contas de runtime necessárias. A lista final de permissões depende da configuração de Functions/APIs do projeto e deve ser validada pelo administrador; não conceder Owner/Editor para contornar erro de deploy e não conceder acesso ao outro ambiente.

A conta de runtime das Functions deve permanecer distinta da identidade de deploy. IAM de invocação pública, políticas organizacionais, segredos e infraestrutura base exigem revisão própria; não alterá-los automaticamente para fazer a publicação passar.

O arquivo temporário `gha-creds-*.json` e `firebase.ci.json` estão ignorados pelo Git. O arquivo de credencial é criado depois do build, não deve ser incluído em artefatos/cache e é removido no cleanup da action. Não executar `firebase login:ci` nem cadastrar chave permanente como atalho.

### 5. Proteger as branches

- Exigir pull request e revisão em `developer` e `main`.
- Exigir os checks `Static, build and unit validation` e `Firestore emulator integration validation`; confirmar os nomes exibidos depois da primeira execução.
- Restringir pushes diretos, force-push e bypass conforme a política da equipe.
- Revisar especialmente mudanças em `.github/workflows`, scripts de deploy e regras de acesso.
- Promover de `developer` para `main` por PR. O YAML reage à branch de destino; a política de promoção precisa ser aplicada na revisão/proteção do repositório.

## Reproduzir as validações localmente

Requisitos: Node.js 22.13+ da linha 22, npm, Java 21 e OpenSSL no `PATH` (testes de certificados). A compatibilidade de geração do PFX legado ainda é um bloqueio conhecido.

```bash
npm ci
npm --prefix functions ci
npm run lint
npm run check:docs
npm run check:deploy
npm run test:unit
npm run test:integration
npm run test:ci-config
```

No NixOS, usar `devenv shell` antes dos comandos acima ou `devenv shell -- npm run NOME_DO_SCRIPT`. O `devenv.nix` fornece Node.js 22, npm, Java 21, OpenSSL e actionlint; não é necessário complementar essas ferramentas com um shell Nix separado.

Para revisar o YAML, executar `devenv shell -- actionlint .github/workflows/ci-deploy.yml`. Essa checagem é local; não há job de actionlint no workflow atual.

Não ignorar um comando que falhou: registrar o resultado e corrigir a causa. A passagem dos testes de configuração não significa que unitários e integração completos passaram.

## Checklist de ativação e primeira publicação

- [ ] Corrigir os bloqueios de testes registrados em [Registro de validações](validation-log.md).
- [ ] Triar os avisos de segurança de dependências antes de publicar; não aplicar atualização forçada sem revisão.
- [ ] Criar/proteger branches e environments, incluindo a aprovação efetiva de produção.
- [ ] Provisionar homologação e comprovar isolamento de dados e efeitos externos.
- [ ] Configurar variáveis, WIF/IAM e permissões por ambiente.
- [ ] Executar um PR no GitHub e confirmar ambos os checks; conferir que PR não executa deploy.
- [ ] Confirmar o environment `homologacao`, variáveis, WIF/IAM, sites e efeitos externos antes do primeiro push em `developer` com o job ativo.
- [ ] Após merge autorizado em `developer`, verificar o resumo, SHA, projeto e sites publicados.
- [ ] Verificar login/perfil, tenant e papéis, módulo alterado, Functions/logs, índices e falhas parciais. Não realizar pagamentos nem enviar mensagens reais como smoke test.
- [ ] Confirmar que alteração de código com teste falho impede deploy e que identidade de homologação não consegue publicar em produção.
- [ ] Abrir PR de promoção, conferir espera por aprovação e só então autorizar a primeira produção.
- [ ] Registrar execução, validações e eventuais incidentes com ambiente/SHA/data no log.

## Falhas e recuperação

Antes do deploy: erro de instalação, lint, documentação, build, teste ou configuração deve impedir publicação. Não contornar alterando `needs`, usando `continue-on-error` ou desabilitando testes.

Durante o deploy: a operação entre Hosting, Functions, regras e índices não é atômica. Uma execução vermelha pode ter atualizado parte dos serviços. Não existe rollback global automático neste workflow.

1. Identificar a execução, SHA, ambiente, projeto e quais serviços foram realmente atualizados.
2. Preservar logs e evidências, sem registrar dados sensíveis. Não reenviar operações financeiras ou webhooks para testar.
3. Conferir as versões/releases de Hosting e Functions, regras e estado de criação dos índices. Índices podem ainda estar sendo construídos após o envio da configuração.
4. Avaliar compatibilidade entre frontend/backend, regras e dados antes de escolher recuperação. Quando apropriado, restaurar uma release anterior de Hosting por procedimento autorizado; isso não reverte os outros serviços.
5. Para correção de código, preferir um PR de correção/reversão sobre a revisão atual, executar o CI e publicar novamente pelo ambiente correto. Não reexecutar indiscriminadamente um workflow antigo: ele pode publicar um SHA anterior ao atualmente em uso.
6. Regras, índices, segredos e alterações de dados precisam de decisão específica. Não assumir que restaurar código recupera dados ou operações externas.
7. Repetir os smoke checks seguros e registrar o resultado no [Registro de validações](validation-log.md).

O procedimento remoto de recuperação ainda não foi ensaiado. Validá-lo primeiro em homologação antes de declarar o CD operacional.

## Referências oficiais

- [Firebase CLI: autenticação em CI e publicação](https://firebase.google.com/docs/cli)
- [GitHub: deployments, environments e regras de proteção](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
- [Google Cloud: Workload Identity Federation para pipelines](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines)
- [Action oficial de autenticação Google Cloud](https://github.com/google-github-actions/auth)

O grupo principal do roteiro de integração inicia Auth e Firestore emulados no projeto demo; o grupo de governança conserva seu Firestore isolado. Isso permite verificar cadastro/login local e o ciclo C02 sem identidade remota, sem alterar gates ou a exigência de App Check das Callables. Escopo e comando direcionado em [Testes](testing.md#login-convite-e-onboarding-com-auth-local).

## App Check no bundle de homologação

O GitHub Environment `homologacao` fornece `vars.FIREBASE_APP_CHECK_SITE_KEY`. O job de deploy entrega esse valor ao preflight; `prepare-deploy.mjs` o valida e exporta `VITE_APP_CHECK_SITE_KEY` por `GITHUB_ENV`, antes de `npm run check:deploy`. Configuração ausente, vazia, com whitespace/controles ou formato inseguro impede a preparação antes da autenticação de deploy. O build Vite também exige a variável diretamente, cobrindo builds manuais que não passam pelo preflight. A validação de formato não comprova registro no provedor nem correspondência com o app.

O provisionamento externo segue [Operação — App Check](operations.md#app-check-para-equipe-c02-em-homologação). A chave pública pertence a Environment variables, não a Secret Manager nem à coleção cifrada de credenciais backend. A chave secreta do provedor não entra em `VITE_*`, YAML, `GITHUB_ENV` ou bundle. Não substituir uma pela outra.

`npm run check:build` injeta uma chave pública sintética de compilação, separada do fluxo de deploy; ela não atesta requisições. Nenhuma fixture é fallback para a variável real do job. O workflow não fornece debug token, não desativa `enforceAppCheck` e não habilita os gates C02. A passagem para E2E está no [roteiro de ambiente](specs/mandato-prime-backend-readiness.md#e2e-autenticado-de-equipe-em-homologação).

## Publicação da Jornada 1

Antes de qualquer publicação de Functions, o workflow consulta as Functions ativas em HML pela identidade federada, exige concordância nos nove gates `MANDATO_*_ENABLED` e grava os valores confirmados em `functions/.env.campanha-ulissis-lima-hml` para o Firebase CLI. Falha de leitura, valor ausente/inválido ou divergência entre Functions interrompe o deploy; o CI não habilita gates por padrão.

Um push em `developer` com `[deploy:jornada-1]` na mensagem do commit final executa as validações usuais e publica em homologação as seis Callables de acesso, plataforma, IAM, faturamento, ativação e confirmação da conta. A preservação dos gates também se aplica a esse recorte. O frontend Next.js desta etapa pode ser executado pelo [roteiro local](../frontend/README.md).
