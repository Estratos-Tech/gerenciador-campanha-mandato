# Operação

## Ambientes

O modo local de homologação usa `campanha-ulissis-lima-hml`: Auth, Firestore e Storage remotos e Functions locais. Para execução isolada, `npm run dev:backend` inicia Auth, Firestore e Functions emulados em `demo-campanha-local`.

## Desenvolvimento com Docker Compose

Use Linux, Docker Compose v2.24+, Node.js 22.13+ e conta Firebase CLI autorizada no Firestore HML.

```bash
npm ci
node scripts/functions-local-identity.mjs accounts
cp .env.homologacao.example .env.homologacao
cp frontend/.env.example frontend/.env.local
# Preencher a configuração pública do app Firebase HML em frontend/.env.local.
npm run dev
```

Em `.env.homologacao`, informe `FUNCTIONS_LOCAL_ACCOUNT_ID` com a referência da conta listada e `FUNCTIONS_LOCAL_ENV_FILE` com o caminho absoluto do arquivo privado de backend HML. O Compose monta esse arquivo em modo somente leitura. O launcher valida o projeto, prepara a identidade temporária e remove a credencial ao encerrar. Functions escutam em `127.0.0.1:5011` e Emulator UI em `http://127.0.0.1:4011`.

O Next.js escuta em `http://127.0.0.1:5173`, com hot reload dos fontes montados. `FRONTEND_DEV_PORT` altera a porta no host; o cache fica no volume `frontend_dev_next`. Alterações de dependências exigem reconstrução da imagem (o launcher já usa `--build`). Sem configuração pública o aplicativo permanece fechado; configuração apontando para outro projeto é recusada pelo launcher antes de adquirir a identidade HML.

O código das Functions é copiado para a imagem, sem montagem dos fontes. Após mudar ou publicar o backend, reinicie o ambiente com `npm run dev` para reconstruir a imagem local; publicar a Function remota não atualiza o emulador. Use o launcher completo: ele gerencia a credencial temporária e o ciclo de vida dos dois contêineres.

Se o login mostrar `internal [0]` e os logs das Functions locais registrarem `invalid_grant` com `invalid_rapt`, a credencial temporária do operador expirou. Reiniciar somente o contêiner reaproveita o token antigo. Saia do Firebase CLI, entre novamente **com a mesma conta** e execute `npm run dev` para gerar uma nova credencial temporária e recriar as Functions. Não copie o token ou o arquivo de credencial para o frontend.

`FRONTEND_DEV_ENV_FILE` seleciona o arquivo de configuração pública do navegador (padrão `frontend/.env.local`). Não usar o arquivo privado das Functions nesse campo: o launcher aceita apenas chaves `NEXT_PUBLIC_*` e `APP_URL` no arquivo web. O Compose força Functions locais na porta 5011 e mantém Auth remoto; o hostname padrão do emulador é `127.0.0.1` **do navegador**, não o nome Docker do serviço. Este Compose atende ao navegador no próprio host: as Functions escutam somente em loopback. Acesso por outra máquina exige configurar explicitamente o binding do emulador e um `NEXT_PUBLIC_FUNCTIONS_EMULATOR_HOST` alcançável, além das origens autorizadas no Firebase Auth. Isso não muda a autorização do servidor. O frontend aguarda a saúde das Functions; nenhuma credencial administrativa é montada nele.

## Frontend de produção com Docker Compose

O [ADR 040](adr/ADR-040-nextjs-docker-dev-prod.md) define a imagem standalone em `frontend/Dockerfile` e o Compose independente `compose.prod.yaml`. O backend de produção continua no Firebase, sem emuladores neste Compose.

```bash
cp frontend/.env.example frontend/.env.production
# Preencher somente configuração pública do projeto Firebase de produção.
npm run compose:prod:build
# No host de execução autorizado:
npm run compose:prod:up
# Encerrar apenas este projeto Compose:
npm run compose:prod:down
```

O script `up` executa build e inicia o container em segundo plano. Porta padrão `127.0.0.1:8080`; `FRONTEND_PROD_PORT`, `FRONTEND_PROD_BIND_IP` e `FRONTEND_IMAGE_TAG` são configuráveis no arquivo público ou no ambiente do comando. O processo Node escuta em 3000 no container, como usuário `node`, com healthcheck e reinício automático. Não há fontes montados ou `next dev` nesse runtime.

As quatro entradas `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID` e `NEXT_PUBLIC_FIREBASE_APP_ID` são obrigatórias no build. Storage usa o valor público correspondente do projeto; App Check e chave reCAPTCHA não são necessários, conforme o [ADR 048](adr/ADR-048-desativacao-app-check.md). Variáveis `NEXT_PUBLIC_*` são incorporadas ao JavaScript: mudar apenas o ambiente do container já construído não troca o projeto Firebase; reconstruir a imagem. Nenhum segredo do backend deve ser fornecido ao build ou ao runtime web.

O Compose não publica a release de Hosting nem configura domínio/TLS/proxy. Na infraestrutura de publicação, encaminhar o tráfego HTTPS ao binding escolhido e preservar os links públicos e webhooks do [guia de integração](specs/stitch-mapa-de-rotas.md). A disponibilidade do container não declara o corte público ou a homologação das seis telas ainda bloqueadas.

## Frontend Next.js na homologação

O [ADR 064](adr/ADR-064-nextjs-hosting-cloud-run-hml.md) fixa o destino somente de HML: serviço Cloud Run `mandato-prime-frontend-hml` em `southamerica-east1`, atrás dos sites Firebase Hosting `campanha-ulissis-lima-hml` e `gerenciador-campanha-hml`. A configuração separada `firebase.frontend.hml.json` mantém `/integrations/contracts-finance` na Function existente antes do rewrite geral para o Next.js. `firebase.json` e o CI do backend não publicam Hosting. Produção conserva a release atual.

Antes de publicar, confira que os dois sites HML e a Function `syncCompletedContractToFinance` existem no projeto, que há um repositório Docker no Artifact Registry em `southamerica-east1`, e que a identidade de publicação pode enviar imagens, atualizar Cloud Run e publicar Hosting. Use uma conta de runtime própria do frontend, sem papéis administrativos do Firebase. A integração nativa de [Hosting com Cloud Run](https://firebase.google.com/docs/hosting/cloud-run) exige ingress `all`; a política de compartilhamento restrito deste projeto usa `--no-invoker-iam-check` para a aplicação web pública. O serviço ainda exige Firebase Auth e autorização de servidor para dados privados.

Prepare apenas as variáveis públicas do app web HML:

```bash
cp frontend/.env.hml.example frontend/.env.hml
# Complete API key, app ID e Storage bucket do app Firebase HML.
# O projeto e o gate IAM ficam fixos no Compose exclusivo de HML.
docker compose --env-file frontend/.env.hml -f compose.frontend.hml.yaml build frontend
```

O arquivo `frontend/.env.hml` é local e ignorado pelo Git. O build incorpora `NEXT_PUBLIC_*`; não passe segredos nem configuração de produção. O Compose fixa `NEXT_PUBLIC_FIREBASE_PROJECT_ID=campanha-ulissis-lima-hml` e mantém o gate IAM desligado; o Dockerfile força os emuladores a ficar desligados. A imagem local é `mandato-prime-frontend:hml`.

Na publicação autorizada, substitua os valores entre `<...>` por um repositório existente, uma tag imutável e uma conta de runtime criada em HML:

```bash
gcloud auth configure-docker southamerica-east1-docker.pkg.dev
docker tag mandato-prime-frontend:hml southamerica-east1-docker.pkg.dev/campanha-ulissis-lima-hml/<repositorio>/mandato-prime-frontend:<tag>
docker push southamerica-east1-docker.pkg.dev/campanha-ulissis-lima-hml/<repositorio>/mandato-prime-frontend:<tag>
gcloud run deploy mandato-prime-frontend-hml \
  --project campanha-ulissis-lima-hml --region southamerica-east1 \
  --image southamerica-east1-docker.pkg.dev/campanha-ulissis-lima-hml/<repositorio>/mandato-prime-frontend:<tag> \
  --service-account <conta-runtime-hml> \
  --port 3000 --ingress all --no-invoker-iam-check
gcloud run services describe mandato-prime-frontend-hml \
  --project campanha-ulissis-lima-hml --region southamerica-east1 \
  --format='value(status.url)'
```

Valide `/entrar`, recarga em URL direta, assets `/_next/`, login Firebase HML, uma Callable autenticada e a separação por tenant na URL Cloud Run antes de alterar Hosting. Então, para cortar **somente HML**, execute `npm exec firebase -- deploy --project campanha-ulissis-lima-hml --config firebase.frontend.hml.json --only hosting --non-interactive`. Esse comando publica os dois sites declarados. Confira os mesmos fluxos nos dois domínios `.web.app` e o roteamento do webhook sem enviar um contrato real de teste. Um deploy de Hosting e um deploy de Cloud Run não são atômicos; guarde a versão anterior para rollback. Não use `npm run deploy:hml` para publicar o frontend.

## Segredos e operação do backend

Para criar ou atualizar **qualquer segredo no Secret Manager** pela linha de comando, informe seu nome e selecione explicitamente um ambiente cadastrado ou o ID de outro projeto:

```bash
npm run secret:set -- MANDATE_ALERT_SMTP_PASSWORD --env producao
npm run secret:set -- NOME_DO_SEGREDO --env homologacao
npm run secret:set -- NOME_DO_SEGREDO --project id-do-outro-projeto
```

O Firebase CLI solicita o valor sem incluí-lo nos argumentos ou no histórico do shell. O comando não publica Functions; após alterar um segredo usado por uma Function implantada, ela precisa ser publicada novamente para receber a nova versão. Em HML, o comando grava no Secret Manager desse projeto, mas as **credenciais de integração deste app** são resolvidas do [Firestore protegido](integrations.md#credenciais-no-firestore-remoto-de-homologação), não desse segredo. O script exige um destino explícito e não assume produção.

Para cadastrar **Cloudflare Account ID** e **Workers AI token** no cadastro que a pesquisa legislativa lê em HML, use `npm run workers-ai:provision:hml` em um terminal interativo. O comando solicita a conta e o token sem colocá-los na linha de comando; o token não aparece na tela. Exige o mesmo login Firebase CLI e acesso a `BB_BANK_CONFIG_KEY` descritos abaixo. Grava no documento `whatsappAssistantPrivate/integration` com o envelope cifrado existente, preserva os campos e o estado do WhatsApp, e protege a gravação pela revisão observada. Se o documento não existir, cria-o com o WhatsApp desativado. Não publica Functions. O destino é exclusivamente HML; não use `secret:set` para esse cadastro.

Para cadastrar a senha SMTP da Hostinger no **Firestore protegido de HML**, use o provisionador administrativo (não `secret:set`):

```bash
npm ci
npm --prefix functions ci
npm run smtp:provision:hml
# Para substituir uma credencial já cadastrada:
npm run smtp:provision:hml -- --rotate
```

Antes de executar, autentique o Firebase CLI (`npm run firebase:login`) com uma identidade que possa ler o segredo `BB_BANK_CONFIG_KEY` e gravar documentos no Firestore do projeto `campanha-ulissis-lima-hml`. O script usa esse mesmo login para ambos os serviços; não exige Application Default Credentials. Ele fixa o destino HML, recusa emulador e variáveis de projeto divergentes, consulta a chave de proteção existente pelo Firebase CLI sem imprimi-la, solicita a senha da **caixa de e-mail** em um terminal interativo sem eco e grava somente um envelope cifrado em `integrationCredentials/MANDATE_ALERT_SMTP_PASSWORD`. Não passe senhas como argumentos, variáveis de ambiente ou arquivos. Uma gravação existente só pode ser substituída com `--rotate`, sob pré-condição de revisão; o comando mostra apenas caminho e UUID da nova revisão. O provisionamento não publica Functions; a versão implantada precisa vincular `BB_BANK_CONFIG_KEY` às Functions consumidoras. Após publicação, confirme o estado no painel de saúde e faça um teste de entrega.

Para cadastrar ou girar a chave OpenAI consumida pelo chat factual em HML:

```bash
npm run openai-key:provision:hml
# Para substituir a chave existente:
npm run openai-key:provision:hml -- --rotate
```

Autentique antes com `npm run firebase:login`. O comando solicita a chave sem eco, lê `BB_BANK_CONFIG_KEY` pelo Firebase CLI e grava o envelope cifrado em `integrationCredentials/OPENAI_API_KEY`, com proteção contra sobrescrita concorrente. Não passe a chave como argumento, variável de ambiente ou arquivo. O destino é fixo no projeto HML. A Function lê a credencial a cada chamada, portanto a gravação não requer novo deploy; mantenha `MANDATO_AI_CHAT_ENABLED=true` e a função publicada.

### Bootstrap do primeiro superadmin

Para o chat C11 com Gemini, execute `npm run gemini-key:provision:hml` em terminal interativo após `npm run firebase:login`. Digite a chave somente no prompt oculto. Para substituição, use `npm run gemini-key:provision:hml -- --rotate`. O script cifra e grava `integrationCredentials/GEMINI_API_KEY` em HML usando `BB_BANK_CONFIG_KEY`, com as mesmas pré-condições de revisão do provisionador OpenAI. A troca de provedor exige publicação de `mandatoAiChat`; a rotação posterior da credencial não exige novo deploy. Modelo padrão: `gemini-4-hydrogen`; HML pode configurar `MANDATO_AI_CHAT_MODEL` no ambiente privado da Function. Em 2026-12-08, o modelo HML foi configurado como `gemini-3.5-flash-lite` após respostas 503 por excesso de demanda nos modelos Hydrogen e 3.8 Flash.

A reconciliação restrita do administrador único do gabinete HML Fernando Máximo usa `node scripts/reconcile-single-admin-hml.mjs` para prévia sem gravação e `--apply` para a transação autorizada. Destino e conta são fixos no script; origem divergente ou governança existente são recusadas. Não reutilizar como migrador geral. Limites e recuperação no [ADR 035](adr/ADR-035-reconciliacao-admin-unico-hml.md).

Os comandos abaixo criam uma conta inicial no Firebase Auth e seu perfil global `platform_admin` no Firestore, com destino fixo por ambiente:

```bash
npm --prefix functions ci
pnpm bootstrap:admin:hml
pnpm bootstrap:admin:prod
```

Execute somente o comando do ambiente desejado. O script exige terminal interativo e confirmação digitada do ID completo do projeto. Se não conseguir obter um token ADC, inicia `gcloud auth application-default login` no mesmo terminal; se o fluxo padrão falhar, tenta novamente com `--no-launch-browser` para que a pessoa abra o link manualmente, aceite os escopos solicitados e informe o código de autorização. Depois repete a verificação. A identidade autenticada precisa poder administrar usuários do Firebase Auth e ler/gravar Firestore. A senha é solicitada sem eco e não aparece em argumentos, histórico de shell ou arquivos; fica no Firebase Auth. Use um gerenciador de senhas para entregá-la ao responsável.

O perfil inicial não tem `tenantId`, então a primeira entrada abre a administração global sem escolher gabinete. O comando não redefine senha de conta Auth existente, não promove um perfil Firestore existente e recusa outro marcador ou qualquer superadmin já cadastrado. Usuários comuns podem existir. O marcador privado `platformBootstrap/initialAdmin` reserva a execução e permite retomar a mesma conta se houver interrupção; reserva incompatível exige conciliação manual. A conta nova fica com e-mail não verificado. Este bootstrap grava dados remotos imediatamente, mas não publica Functions ou Hosting.

```bash
docker logs -f campanha-fns-fontes-publicas-functions-1
# Para consultar/parar sem fornecer caminhos temporários, use os nomes dos containers:
docker ps --filter label=com.docker.compose.project=campanha-fns-fontes-publicas
```

A parada normal é Ctrl+C no launcher. Não há seed, importação, sincronização automática, publicação, mudança IAM ou emulação de Auth/Firestore/Storage. Iniciar o emulador não executa agendas; ações posteriores podem gravar dados reais HML. O healthcheck faz somente OPTIONS de `manageAmendments`, sem executar negócio. HTTP 200/204 não comprova login ou coleta autenticada.


### Snapshot sanitizado de produção

Para reproduzir estrutura e relacionamentos reais sem copiar credenciais, use `scripts/firebase-prod-snapshot.mjs`. O export preserva caminhos, IDs, UID e e-mail de login, mas sanitiza CPF/CNPJ, outros e-mails, telefones, endereços, conteúdo livre, dados bancários e segredos. Senhas e hashes de senha nunca são exportados.

```bash
npm run firebase:login
npm run snapshot:prod:export
npm run snapshot:dev:import
```

Para o recorte funcional sanitizado do tenant do Dr. Fernando Máximo, sem payloads brutos, anexos ou credenciais de integrações:

```bash
npm run snapshot:fernando:export
npm run snapshot:fernando:import
```

O recorte preserva IDs, vínculos e e-mails de login, substitui senhas no Auth Emulator e deixa monitores e contatos de integração desativados até receberem configuração local.

Para obter a cardinalidade real das coleções raiz da Agenda Oficial no projeto Firebase que contém os dados legados, entre no Firebase CLI e execute o recorte de auditoria seguido do auditor. Substitua o projeto autorizado; use uma pasta de saída nova em cada execução:

```bash
node scripts/firebase-prod-snapshot.mjs agenda-export --project=PROJETO_FIREBASE --out=.local/stitch-agenda-sanitized-2026-12-09 && node scripts/audit-stitch-agenda-snapshot.mjs .local/stitch-agenda-sanitized-2026-12-09
```

Esse modo lê somente as coleções raiz `events`, `people` e `sources` no Firestore e não escreve no projeto remoto. Ele não lê Auth. O arquivo local contém caminhos sequenciais fictícios e apenas indicadores necessários ao auditor; não contém IDs, nomes, endereços, coordenadas ou texto livre. A relação de igualdade entre endereço e comunidade é preservada por pseudônimos temporários. O resultado é agregado para o projeto inteiro, inclusive linhas sem `tenantId`; não atribui essas linhas a um gabinete e não pode ser importado ou usado como seed. Confira `sourceProject`, `collectionCounts` e `documents` no `manifest.json` antes de interpretar contagens zero. A varredura de páginas de coleções vivas não é transacional: se houver escritas concorrentes, repita a leitura em uma janela estável antes de usar a contagem como baseline. A pasta permanece privada em `.local/`.

Para gerar e usar um seed lean desse recorte, inicie os emuladores, importe o snapshot sanitizado e crie a baseline de programas com **Consultar agora**. Em seguida:

```bash
npm run snapshot:fernando:lean
npm run seed:fernando
```

O seed lean mantém as raízes do tenant, o usuário de login, as fontes oficiais de emendas de 2026 e amostras determinísticas de alertas, datas de pagamento e pesquisas. A baseline local de programas preserva automaticamente todos os registros com prazo aberto ou próximo do encerramento, sem limite configurável; futuros e encerrados são excluídos. O e-mail de login permanece igual; a senha existe somente no Auth Emulator e continua sendo `DEV_SNAPSHOT_PASSWORD` ou, na ausência da variável, `Demo@123456`.

No uso normal, abrir o painel de programas cria a baseline quando ela não existe e a renova quando a última consulta bem-sucedida tem mais de uma hora. Essa leitura usa a API pública do Transferegov e independe das credenciais das demais fontes. Depois de uma falha, novas tentativas aguardam cinco minutos para evitar sobrecarga da fonte externa.

O comando de geração recusa baselines remotas, exige um snapshot já sanitizado e grava `.local/firebase-dr-fernando-lean`, também ignorado pelo Git. Execute-o novamente depois de atualizar a baseline de programas quando quiser renovar os exemplos do seed.

O export fica exclusivamente em `.local/firebase-prod-sanitized`, ignorado pelo Git. A importação se recusa a usar hosts remotos e recria os usuários no Auth Emulator com `DEV_SNAPSHOT_PASSWORD` ou, quando ausente, `Demo@123456`. O snapshot cobre Firestore e Firebase Auth; objetos do Cloud Storage não são copiados.

## Validação antes de publicar

```bash
npm run lint
npm run check:docs
npm run check:deploy
npm run test:unit
npm run test:integration
npm run test:ci-config
```

## Publicação

A automação publica Functions nomeadas, regras e índices do Firestore em homologação. Consulte [CI/CD](ci-cd.md). Para publicação manual autorizada, `npm run deploy:hml` e `npm run deploy:prod` usam destinos fixos e o mesmo escopo. Para publicar somente as Functions, use `npm run functions:deploy:hml` ou `npm run functions:deploy:prod`. Confira o projeto, as Functions, os logs e a aplicação das regras e índices em caso de falha parcial. A troca de Hosting e a publicação de regras do Storage têm procedimentos próprios.

Na HML, `manageAmendments` é uma Callable usada pelo navegador. O handler exige Firebase Auth, administrador ativo e tenant autorizado. O projeto restringe bindings IAM para `allUsers`; o serviço Cloud Run precisa de revisão específica para usar `invokerIamDisabled=true`, como já ocorre em `mandatepublicdata`. O Firebase CLI pode criar a Function e falhar ao atribuir o invocador na primeira publicação. Após uma configuração autorizada no serviço, repita o deploy direcionado e confirme que uma chamada sem login chega ao handler e retorna `UNAUTHENTICATED`, sem expor dados. Não altere a política da organização nem aplique a mesma abertura a outras Functions por analogia.

Em 2026-12-08, a checagem IAM de invocação foi desativada especificamente no serviço Cloud Run `bootstrapadmin` de HML, após autorização do responsável, para permitir que o navegador alcance a Callable `bootstrapAdmin`. O controle de Firebase Auth e as permissões por ação continuam no handler. Após uma publicação da Function, confira se a configuração do serviço foi preservada. Uma requisição sem login para o namespace `strategy` deve retornar `UNAUTHENTICATED` em JSON; o bootstrap inicial sem identidade autorizada retorna `PERMISSION_DENIED` em JSON.

Na mesma data, após autorização específica, a checagem IAM de invocação também foi desativada no serviço Cloud Run `createperson` de HML. A Callable `createPerson` exige Firebase Auth e perfil ativo no handler. Após uma publicação dessa Function, confira se `run.googleapis.com/invoker-iam-disabled` permanece `true` e se um POST sem login retorna `UNAUTHENTICATED` em JSON.


### Invocação das Functions de produção

O [ADR 038](adr/ADR-038-invocacao-sem-checagem-iam-producao.md) registra a solicitação explícita de desabilitar a checagem IAM de invocação em todas as Functions de `campanha-ulissis-lima`. O inventário inicial de todas as regiões encontrou 40 serviços de segunda geração em `southamerica-east1`; um já estava configurado e 39 precisavam de alteração. A operação muda somente `invokerIamDisabled` no serviço Cloud Run, preservando os templates e as identidades de execução.

Em 9/12/2026, a operação foi concluída e verificada nos 40 serviços: 39 alterados e um já configurado, com templates idênticos ao backup. A evidência detalhada fica no [registro de validação](validation-log.md#2026-12-09--checagem-iam-de-invocação-desabilitada-nas-40-functions-de-produção).

O script administrativo [disable-prod-function-invoker-iam.mjs](../scripts/disable-prod-function-invoker-iam.mjs) possui ações explícitas:

```bash
node scripts/disable-prod-function-invoker-iam.mjs snapshot
node scripts/disable-prod-function-invoker-iam.mjs apply
node scripts/disable-prod-function-invoker-iam.mjs verify
```

`snapshot` lê todas as regiões, recusa geração/estado/projeto inesperados e grava o valor anterior, ETag e hash do template de cada serviço em `.local/prod-function-invoker-iam/backup.json`. O backup não contém credenciais ou valores de configuração do template. `apply` relê o inventário e o template antes de cada alteração, usa o [comando oficial do Cloud Run](https://docs.cloud.google.com/run/docs/authenticating/public) `gcloud run services update --no-invoker-iam-check` e grava progresso retomável em `execution.json`; serviços já ajustados são somente conferidos. `verify` relê todas as Functions e serviços e grava `verification.json`. Divergência de inventário/template ou atualização em andamento exige inspeção. Tokens administrativos ficam somente em memória.

A checagem administrativa não chama endpoints de negócio nem altera bindings de IAM, contas de serviço, código, Firebase Auth, App Check ou permissões de gabinete. A invocação desses serviços passa a ser pública no transporte, inclusive nos serviços de tarefas/eventos do inventário, com o alcance definido no ADR. Não interpretar isso como certificado de proteção dos handlers ou como solução para um gate C02 desligado.

A recuperação precisa de solicitação explícita e de comparação com o backup. Para serviços cujo valor original era `false`, o inverso é `gcloud run services update NOME --invoker-iam-check --region=REGIAO --project=campanha-ulissis-lima`; conservar os originalmente `true`. Não substituir o backup nem reaplicar contra inventário/template diferente sem revisão. Conferir o campo novamente após deploys posteriores. A existência do script não autoriza operação automática ou recorrente.

## Publicação da documentação no GitBook

O GitBook usa `.gitbook.yaml` na raiz do repositório, `docs/README.md` como página inicial e `docs/SUMMARY.md` como navegação.

Na configuração do Git Sync:

- repositório: `EstratosTech/gerenciador-campanha-mandato`;
- branch principal: `main`;
- direção da primeira importação: GitHub → GitBook;
- escopo concedido ao aplicativo: somente este repositório;
- fluxo de edição: branch/change request, revisão e merge;
- publicação: somente após `npm run check:docs` e conferência da prévia.

O GitBook é uma apresentação sincronizada, não uma segunda fonte de verdade. Alterações feitas no editor visual precisam resultar em commits revisáveis. Mudanças diretas que ignorem a revisão da branch principal não fazem parte do processo aprovado.

## Segredos e configuração

- A demonstração isolada usa valores fictícios em `functions/.secret.local`, que não devem ser versionados. O backend HML usa a [origem de credenciais remota](integrations.md#credenciais-no-firestore-remoto-de-homologação), com identidade inicial e chave de proteção separadas.
- Produção usa Secret Manager e configurações cifradas por tenant.
- Nunca copie segredos de produção para demonstração.
- A configuração pública do Firebase no navegador identifica o projeto; não concede acesso administrativo.
- Não substitua `BB_BANK_CONFIG_KEY` em uma instalação existente.

## Verificação pós-deploy

- autenticação e carregamento do perfil;
- isolamento entre tenants e papéis;
- rota/módulo alterado;
- Functions alteradas e seus logs sem dados sensíveis;
- regras e índices publicados;
- webhooks/agendamentos afetados;
- comportamento de falha parcial das fontes externas;
- nenhuma operação financeira real como teste exploratório.

## Logs e rastreamento de emendas

No console Firebase, abra **Hosting & Serverless → Functions → Logs** e filtre os eventos estruturados por `jsonPayload.module="amendments"`. Para seguir uma execução, filtre por `jsonPayload.operationId`. O mesmo identificador aparece no Firestore em `operationRuns/{operationId}`, com as chamadas externas e etapas de linhagem na subcoleção `steps`.

`clientRequestId` correlaciona a interação do navegador quando presente. `operationId` é a referência autoritativa criada pelo backend. Não copie payloads ou credenciais para consultas salvas, alertas ou registros de incidente.

## Incidentes

Em incidente de segurança ou financeiro:

1. preserve evidências e identifique tenant, função, versão e intervalo de tempo;
2. interrompa somente o componente afetado quando houver mecanismo seguro;
3. não apague lotes, logs ou documentos para “limpar” o estado;
4. confirme o estado na fonte externa antes de reenviar qualquer operação;
5. corrija, teste e documente a causa;
6. registre decisão estrutural em ADR quando aplicável.

O `README.md` da raiz continua sendo o guia rápido. Este documento é a referência operacional detalhada.
# Migração local da visão de emendas

Com o Firestore Emulator ativo e um seed local carregado, execute `node scripts/migrate-amendment-cache.mjs --dry-run` e depois `node scripts/migrate-amendment-cache.mjs`, definindo `FIRESTORE_EMULATOR_HOST` e `GCLOUD_PROJECT` para o projeto fictício. O script é idempotente, lê os arrays legados, grava documentos por emenda e preserva a origem. Sem emulador, recusa a execução salvo quando `--allow-production` e `--project=<id>` forem informados explicitamente; a execução em produção requer autorização separada.



## Transporte de Equipe C02 em homologação

A Callable `mandatoTeam` exige Firebase Auth, gate e política prontos. A versão atual não exige App Check, conforme o [ADR 048](adr/ADR-048-desativacao-app-check.md). Após publicar as Functions atualizadas, validar a autorização de Equipe com uma conta de gabinete elegível e a negativa com conta sem grant.

## Migração administrativa C02 v2 do gabinete único em HML

O transporte administrativo [migrate-mandato-hml-v2.mjs](../scripts/migrate-mandato-hml-v2.mjs) e o núcleo [mandato-hml-migration.ts](../functions/src/mandato-hml-migration.ts) atendem somente o recorte de administrador único do gabinete HML já reconciliado no [contrato C02](specs/mandato-prime-governance-contract.md#preparação-operacional-hml--gabinete-fernando-máximo). Não são Callable, agenda ou substituto do executor local de ensaio. A autoridade administrativa é a identidade IAM existente do Firebase CLI, registrada por hash; não se concede papel de plataforma à conta do gabinete.

Comece sempre pela prévia, depois de compilar as Functions:

```bash
npm --prefix functions run build
node scripts/migrate-mandato-hml-v2.mjs --preview
```

A prévia não grava no Firestore. Confere tenant ativo em modo Mandato sem faturamento versionado, guard v1 pronto, inventário de exatamente um membro ativo administrador full, ausência de autoridade v2 parcial e os perfis já atribuídos `assessor_orcamento` e `gestor_gabinete`. Não infere grants de `full`, não acrescenta ações e não altera Auth, senha, vínculo ou dados funcionais. Recortes diferentes exigem revisão; o adaptador não oferece `--force`, outro projeto ou outro gabinete.

O preflight também lê os pacotes efetivamente implantados das 34 Functions legadas enumeradas em `legacyFunctions`, compara individualmente os arquivos de segurança com o compilado local e verifica a release Firestore contra as regras versionadas. Não usa a coincidência de CRC de dois arquivos como prova de convergência. Diferença, ausência de módulo, gate ativo ou falha de leitura bloqueiam a aplicação. Compatibilidade de código não comprova manutenção ou integração autenticada. O diagnóstico enumera as Functions e arquivos divergentes; códigos/pacotes devem ser revisados antes de qualquer publicação, pois o workspace pode conter alterações de outros escopos.

Aplicação depende de implantação explicitamente autorizada das proteções necessárias e manutenção revisada de HML: preservar as políticas IAM e os estados anteriores, pausar agendamentos/filas e fechar as entradas de invocação durante o corte. Isso interrompe temporariamente as chamadas do ambiente, inclusive integrações legadas; não executar como efeito colateral de uma prévia. Com o gate C02 ainda desligado, o operador registra a observação somente depois de comprovar esse fechamento:

```bash
node scripts/migrate-mandato-hml-v2.mjs --observe-maintenance
```

O controlador `scripts/mandato-hml-maintenance.mjs` disponibiliza `snapshot` (leitura remota e backup local privado), `pause`, `status` e `restore`. A pausa é disruptiva e requer autorização explícita da manutenção; aprovação de deploy não a substitui. O snapshot registra os estados anteriores, inclusive a configuração da verificação IAM de invocação. Durante a pausa, além de retirar bindings de invocação, é necessário habilitar essa verificação onde estava desabilitada, para que a restrição seja efetiva. A restauração repõe a política e a configuração exatas de cada serviço antes de reabrir os agendamentos/filas. Não substituir o backup nem sobrescrever política divergente. O controlador usa o comando oficial `gcloud run services update` com `--invoker-iam-check`/`--no-invoker-iam-check` para esse campo e confere o template antes/depois; o PATCH REST isolado pode ser recusado por conflito de revisão. Após qualquer falha, inspecione o estado remoto e o backup antes de continuar ou restaurar; não repita uma mutação de resultado desconhecido.

Esse comando exige código/regras compatíveis, Scheduler/Cloud Tasks pausados e ausência de bindings `roles/run.invoker` nas Functions conferidas. Grava somente uma observação local em `.local/stitch-c02-readiness/maintenance-observation.json`, sem credenciais ou principals IAM. Após o timeout máximo das Functions mais 60 segundos, a aplicação relê essas condições e confere a mesma impressão de manutenção/implantação e o hash da origem. Não aceita um horário arbitrário passado pelo operador como prova de drenagem.

```bash
node scripts/migrate-mandato-hml-v2.mjs --apply --operation-id=UUID --source-hash=SHA256_DA_PREVIA
```

A transação única revalida o inventário e os hashes, cria os seis perfis de sistema e suas reservas de nome, preserva as duas atribuições existentes e limita a delegação à união das ações já atribuídas. Atualiza membro/guard com revisões novas, grava backup somente de autoridade em `mandatoGovernance/{tenant}/hmlCutovers/{uuid}` e auditoria privada. A conta não recebe as ações novas de administração de perfis por conveniência. Qualquer divergência aborta sem expor migração parcial. Repetição do mesmo UUID/hash verifica o alvo antes de recuperar o resultado; não reaplica grants.

O script não ativa gates, publica código/regras nem restaura manutenção automaticamente. Somente após releitura do alvo, restaurar exatamente as entradas/filas anteriormente existentes e ativar o gate sob a autorização vigente. Verificar Auth e a Callable com identidade autorizada; resultado do script não é E2E de navegador.

Para recuperar antes de uso operacional, manter ou voltar o gate para desligado, conferir manutenção e executar explicitamente:

```bash
node scripts/migrate-mandato-hml-v2.mjs --rollback --operation-id=UUID
```

O rollback exige a mesma identidade administrativa, gate desligado e hashes exatos de tenant, guard, membro, perfis e nomes. Restaura somente os campos de autoridade e o guard anterior; remove os perfis/nomes criados e preserva backup e auditoria. Mudança operacional posterior exige revisão e não é sobrescrita. Após aplicar ou recuperar, atualizar a passagem e o registro de validação, separando a operação remota dos ensaios sintéticos.

## Corte da administração global por IAM

O [ADR 041](adr/ADR-041-superadmin-iam.md) define a nova autoridade; o [contrato C02](specs/mandato-prime-governance-contract.md#transição-local-da-administração-global-por-iam) descreve o estado local. A ativação remota requer publicação explicitamente solicitada, a permissão `resourcemanager.projects.getIamPolicy` para a identidade de execução das Functions e acesso de leitura às contas Firebase Auth. A política considera somente usuários com `roles/owner` ou `roles/firebase.admin` diretos e incondicionais; não expande grupos ou heranças. Conferir que ao menos um proprietário tem conta Auth ativa e e-mail verificado antes de qualquer corte.

Na homologação autorizada: validar o novo backend e as regras como um conjunto; configurar `MANDATO_PLATFORM_IAM_ENABLED=true`; reconstruir o frontend com `NEXT_PUBLIC_ENABLE_IAM_ADMIN=true`; entrar com o proprietário para o bootstrap e validar C01, Console, lista de candidatos, faturamento e suporte. A retirada em massa de marcadores `platformRole` não está disponível no console ou na Callable. Uma eventual limpeza de dados legados requer inventário, autorização e procedimento específico, preservando perfis e gabinetes.

O frontend não inicializa App Check e nenhuma Callable exige token de atestação na versão atual do código. Não há chave reCAPTCHA nem token de depuração para configurar no navegador. A inspeção de convites continua pública mediante token; aceite e retomada exigem Auth e as verificações do contrato C10/C02. Uma versão remota anterior das Functions pode continuar recusando chamadas até a publicação autorizada da versão atual. Veja o [ADR 048](adr/ADR-048-desativacao-app-check.md).

Para homologar as ações do [ADR 042](adr/ADR-042-gestao-iam-delegada.md), confira se a conta proprietária tem o provedor Google vinculado no Firebase Auth e se o cliente OAuth permite consentimento ao escopo `cloudplatformprojects`. Na aba IAM, teste com uma conta de teste que o proprietário consegue revogar o grant do Mandato, trocar o papel direto e retirar os vínculos diretos no projeto. Confira a política atualizada e o registro no Cloud Audit Logs. A conta de serviço das Functions conserva acesso de leitura IAM. Operações reais exigem publicação e validação autorizadas.

A aba IAM consulta o acesso ao abrir. Se **Acessos do projeto Google Cloud** indicar que o backend precisa ser atualizado, confirme para qual instância de `mandatoPlatformIam` o frontend está apontando. A edição depende de uma versão da Callable que informe `canManageProjectIam` ao listar candidatos.

Antes da limpeza, registrar inventário restrito e plano de recuperação. O retorno ao gate antigo após apagar os marcadores não restaura superadmins automaticamente. Mudanças simultâneas no IAM não são atomicamente coordenadas com transações Firestore. Resultado local com políticas sintéticas não comprova IAM, Auth ou transportes reais. Nada neste procedimento publica ou habilita os serviços automaticamente.

## E-mail do convite de implantação

O console oferece `Enviar convite por e-mail` depois da emissão. Essa ação usa `mandatoPlatformBilling` e o SMTP Hostinger já configurado por `MANDATE_ALERT_SMTP_PASSWORD` e remetente do ambiente. Em HML, a credencial continua cifrada em `integrationCredentials`, conforme o ADR 014; não cadastrar senha no frontend. A publicação necessária é somente da Callable de faturamento, com os bindings protegidos existentes. O envio não cria nem reemite convite. Estados e limites estão no [ADR 044](adr/ADR-044-envio-email-convite-implantacao.md).

Para confirmar titularidade, uma conta por senha não verificada usa o Firebase Auth. Confira a resposta de envio, a caixa de spam e o domínio autorizado do retorno antes de afirmar que houve entrega. Conta já verificada não exibe reenvio. A criação de conta pode concluir mesmo quando a solicitação do e-mail falha; nessa situação, a UI preserva a sessão e orienta reenvio.

## Ativação da central de e-mails

A publicação e a validação dos índices estão no [contrato da central](specs/platform-email-delivery-contract.md#erros-e-ativação). Não importar entregas anteriores nem enviar mensagens reais como parte dos testes automatizados. A recuperação de processamento vencido utiliza a rotina de alertas existente. A confirmação Auth passa pela Hostinger; os templates de envio também geram a prévia pelo comando `npm run generate:email-previews`. A publicação requer autorização explícita.
