# Operação

## Ambientes

O desenvolvimento usa exclusivamente `campanha-ulissis-lima-hml`: Auth, Firestore e Storage remotos, com Functions locais na porta 5011 por opt-in DEV/loopback. Produção (`campanha-ulissis-lima`) é recusada pelo frontend local. O fluxo de publicação continua em [CI/CD](ci-cd.md).

## Desenvolvimento com Docker Compose

Requisitos: Linux, Docker Engine/Compose v2, Node.js 22.13+ da linha 22 e uma conta Firebase CLI existente, autorizada no Firestore HML. Execute na pasta da branch `feat/fns-fontes-publicas`, não na pasta de outro worktree:

```bash
npm ci
node scripts/functions-local-identity.mjs accounts
cp .env.homologacao.example .env.homologacao
# Preencha os campos descritos abaixo antes de iniciar.
npm run dev
```

- `HOMOLOG_FIREBASE_WEB_CONFIG`: JSON público real do app web HML. Não contém credencial administrativa.
- `FUNCTIONS_LOCAL_ACCOUNT_ID`: referência estável da conta existente listada pelo comando `accounts`.
- `FUNCTIONS_LOCAL_ENV_FILE`: caminho absoluto para o arquivo de ambiente backend HML existente. É montado somente para leitura; não copiar tokens ou trocar a chave de proteção entre branches. A origem das integrações permanece no [contrato de credenciais](integrations.md#credenciais-no-firestore-remoto-de-homologação).
- `DEV_PORT`: porta do frontend no host, padrão 5173.

O launcher valida configuração e projeto, confirma acesso da identidade ao Firestore HML e cria uma credencial temporária privada fora do repositório. O diretório é montado somente para leitura no container Functions e removido ao encerrar. Use `npm run dev`, mantendo o launcher ativo; não inicie esse Compose em detached ou forneça uma credencial persistente.

O Firebase CLI já é dependência local: use `pnpm run firebase:login` (ou `npm run firebase:login`) quando o comando global `firebase` não estiver no PATH. Se o build parar em `load metadata for docker.io/library/node:22-bookworm-slim` por timeout do Docker Hub, execute `docker pull node:22-bookworm-slim` e repita `pnpm dev`.

| Serviço | Endereço padrão |
| --- | --- |
| Frontend Vite | http://127.0.0.1:5173/emendas |
| Functions HML, região southamerica-east1 | http://127.0.0.1:5011 |
| Emulator UI | http://127.0.0.1:4011 |

O projeto Compose `campanha-fns-fontes-publicas` é independente do Compose da pasta principal. Functions/UI e os serviços auxiliares usam loopback pela rede do host Linux. O frontend espera o preflight HTTP das Functions e monta os diretórios de interface somente para leitura, com HMR por polling para contornar o limite de watchers do host. O cache fica nas dependências da imagem. Dependências e backend são compilados na imagem; após mudar Functions, locks ou configuração, encerre com Ctrl+C e execute `npm run dev` novamente para reconstruir.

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

```bash
docker logs -f campanha-fns-fontes-publicas-frontend-1
docker logs -f campanha-fns-fontes-publicas-functions-1
# Para consultar/parar sem fornecer caminhos temporários, use os nomes dos containers:
docker ps --filter label=com.docker.compose.project=campanha-fns-fontes-publicas
```

A parada normal é Ctrl+C no launcher. Não há seed, importação, sincronização automática, publicação, mudança IAM ou emulação de Auth/Firestore/Storage. Iniciar o emulador não executa agendas; ações posteriores podem gravar dados reais HML. O healthcheck faz somente OPTIONS de `manageAmendments`, sem executar negócio. HTTP 200/204 não comprova login ou coleta autenticada.

Para desenvolvimento do Vite no host com Functions remotas, `npm run dev:vite` continua disponível e exige `VITE_FIREBASE_CONFIG` HML explícito. Os scripts antigos de demonstração/snapshot abaixo são ferramentas históricas separadas e não fazem parte de `npm run dev` nem deste Compose.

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
npm run check:deploy
npm run test:unit
node scripts/validate-local.mjs
```

`validate-local.mjs` inclui cenários que dependem dos emuladores. Testes externos devem ser executados separadamente, com autorização, e registrados como evidência datada.

## Publicação

O [workflow de CI/CD](ci-cd.md) publica somente pushes em `developer`, depois que os dois jobs de validação passam, e usa exclusivamente o environment `homologacao`. Um PR não publica; `main` continua sem deploy automático. A publicação depende de configurar o environment, as variáveis e a identidade federada no GitHub; CI verde, isoladamente, não comprova deploy.

Os comandos abaixo são o caminho manual legado e não selecionam homologação automaticamente. O script `deploy` usa o projeto default de `.firebaserc` (produção) e os sites de `firebase.json`; não utilizá-lo para testar homologação. Uma publicação manual continua exigindo autorização e conferência explícita do projeto, sites e configuração do frontend.

```bash
npm run firebase:login
npm run deploy
```

O deploy publica Hosting, Functions, regras e índices depois das compilações. Como a publicação não é atômica entre serviços, em caso de erro:

1. não presuma rollback automático;
2. identifique quais recursos foram atualizados;
3. confira logs e versão implantada;
4. corrija a causa antes de repetir;
5. registre impacto ou validação relevante em `validation-log.md`.

Não execute deploy sem autorização do responsável pelo ambiente. Não altere políticas da organização, configuração pública de invocação ou chaves de criptografia como tentativa de corrigir um deploy.

Na HML, `manageAmendments` é uma Callable usada pelo navegador. O handler exige Firebase Auth, administrador ativo e tenant autorizado. O projeto restringe bindings IAM para `allUsers`; o serviço Cloud Run precisa de revisão específica para usar `invokerIamDisabled=true`, como já ocorre em `mandatepublicdata`. O Firebase CLI pode criar a Function e falhar ao atribuir o invocador na primeira publicação. Após uma configuração autorizada no serviço, repita o deploy direcionado e confirme que uma chamada sem login chega ao handler e retorna `UNAUTHENTICATED`, sem expor dados. Não altere a política da organização nem aplique a mesma abertura a outras Functions por analogia.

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



## Mensagem de sessão recuperada em Emendas

Depois de renovar a mesma conta CLI e recarregar Functions, uma leitura nova de estado bem-sucedida substitui somente a mensagem antiga de reautenticação por um aviso de conexão restabelecida. Os campos preenchidos são preservados e nenhuma operação anterior é repetida automaticamente. O usuário revisa os campos e aciona novamente o salvamento. Falhas de validação, chave de proteção e outros erros continuam visíveis; leitura de estado não comprova salvamento ou integração externa.

### Diagnóstico local de valores de Emendas

O painel de diagnóstico aparece somente em DEV; sua projeção local usa os dados autorizados já carregados. As leituras de operações, etapas e memória backend exigem Functions locais. Use o fluxo de identidade e Compose deste documento; o launcher host existente `node scripts/functions-local.mjs` também valida a conta selecionada e inicia somente Functions nas portas locais aprovadas. Não conecte Auth ou Firestore a um emulador para esta finalidade.

Após alterar o backend, compile `npm --prefix functions run build` e reconstrua/reinicie somente o serviço Functions da sessão local correspondente. Abrir o painel ou iniciar o runtime não chama `sync`, não faz seed e não envia alertas. Se a identidade selecionada precisar de reautenticação, conclua o login padrão do Firebase CLI antes de repetir a inicialização; não altere permissões ou escolha outra conta automaticamente. Sem runtime saudável, o painel declara a indisponibilidade e não faz fallback de diagnóstico para Functions remotas. Ver [ADR 019](adr/ADR-019-diagnostico-dev-emendas.md).
