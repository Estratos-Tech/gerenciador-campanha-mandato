# Operação

## Ambientes

| Ambiente | Identificação | Observações |
| --- | --- | --- |
| Desenvolvimento local | projeto fictício `demo-campanha-local` | Auth, Firestore e Functions em emuladores |
| Homologação | projeto Firebase separado, a provisionar | branch `developer`, GitHub environment `homologacao`, dados fictícios e integrações isoladas |
| Produção | `campanha-ulissis-lima` | branch `main`, GitHub environment `producao`, dados reais e integrações protegidas |

O fluxo de branches, variáveis, autenticação de deploy e aprovação está em [CI/CD](ci-cd.md). A configuração externa ainda precisa ser ativada; consultar os resultados locais e bloqueios em [Registro de validações](validation-log.md).

O frontend usa emuladores quando servido em `localhost`, `127.0.0.1` ou `::1`, inclusive no preview local da build, salvo opção explícita `VITE_USE_EMULATORS=false`. Essa opção pode apontar o navegador local para o backend real e não deve ser usada sem autorização e conta adequada.

## Preparação local

Requisitos: Node.js 22.13 ou superior da linha 22, npm, Git e Java 21 para emuladores. No NixOS, entrar com `devenv shell`; o ambiente também fornece OpenSSL para os testes de certificados e actionlint para revisar o workflow.

```bash
npm run setup
npm run dev:backend
npm run dev
```

Em outro terminal, depois que os emuladores estiverem disponíveis:

```bash
npm run seed:dev
```

O seed usa identificadores determinísticos, portanto pode ser repetido sem duplicar registros. Ele se recusa a executar se Auth e Firestore não estiverem disponíveis nos endereços locais configurados. Os dados são marcados com `seedVersion: dev-mock-v1`, usam o tenant `demo-campanha-2026` e são inteiramente fictícios.

Contas criadas no Auth Emulator, todas com a senha `Demo@123456`:

| Perfil | E-mail | Escopo |
| --- | --- | --- |
| Administrador | `admin@demo.local` | operação completa do cliente de demonstração |
| Liderança | `lider@demo.local` | árvore da liderança Ana |
| Território | `territorio@demo.local` | mapa e agenda |

Os emuladores começam vazios quando o seed não é executado. Dados de demonstração devem ser fictícios e possuir os vínculos de tenant e permissão necessários às regras.

### Demonstração com Docker Compose

Na raiz do repositório, com Docker Engine e Compose v2 com suporte a `--wait`:

```bash
docker compose up --build --wait --wait-timeout 900
```

O `Dockerfile` instala as dependências pelos locks, inclui Node.js 22 e Java 21 e compila as Functions. Os serviços `emulators` e `frontend` usam a mesma definição de imagem, sem bind mounts do código ou das credenciais do host. Alterações no código exigem repetir o comando com `--build`.

`scripts/docker-dev.mjs` gera uma configuração independente de `firebase.json` e `.firebaserc`, fixa `demo-campanha-local` e inicia somente Auth, Firestore e Functions. Os listeners escutam em `0.0.0.0` dentro do container; as portas publicadas pelo Compose ficam restritas a `127.0.0.1` do host:

| Porta | Serviço |
| --- | --- |
| 5173 | Vite; painel em `/painel` |
| 4000 | Interface dos emuladores |
| 9099 | Auth Emulator |
| 8080 | Firestore Emulator |
| 5001 | Functions Emulator, região `southamerica-east1` |
| 4400 | Emulator Hub, usado pela interface dos emuladores |
| 4500 | Logging dos emuladores |

O navegador deve rodar no mesmo host Docker e acessar `http://127.0.0.1:5173/painel`; acesso por LAN, host Docker remoto e HTTPS não são suportados por esta configuração. O frontend mantém os endpoints de emuladores em loopback e o launcher força `VITE_USE_EMULATORS=true`.

A prontidão exige resposta de Auth e Firestore, preflight CORS da callable `createPerson` sem executar uma operação de negócio e conclusão bem-sucedida do seed. O marcador de prontidão é removido em cada início e no encerramento. O healthcheck continua consultando os serviços depois do seed; o frontend só inicia após o backend saudável e possui seu próprio healthcheck HTTP. Isso não valida todas as Functions ou integrações. O Compose não reinicia automaticamente serviços que ficam unhealthy nem interrompe um frontend já iniciado quando o backend falha.

O primeiro início precisa de internet para imagens, dependências e download dos emuladores; o volume `emulator-cache` preserva apenas os binários baixados. O launcher aguarda até dez minutos pelos serviços e limita o seed a dois minutos. Se houver falha ou conflito de portas, consulte `docker compose logs emulators frontend`, corrija a causa e repita o comando; `--wait` retornar erro não remove automaticamente os containers.

O seed existente é executado dentro do container dos emuladores, preservando sua restrição a endereços loopback. Dados são efêmeros, não há importação/exportação automática nem cópia de snapshots; reiniciar os emuladores recria a demonstração. As contas e escopos são os da tabela de preparação local acima. `docker compose down` remove os containers; `docker compose down --volumes` também remove o cache de downloads.

O contexto de build usa a allowlist de `.dockerignore`, excluindo `.env*`, `.secret*`, credenciais, snapshots, dependências e configuração de deploy do host. O launcher também remove variáveis herdadas de configuração Firebase/Google/Vite, não monta autenticação e grava valores vazios locais para os `defineSecret` declarados no backend, evitando buscas no Secret Manager. Não adicione credenciais reais à imagem ou aos containers.

Esta separação direciona Auth/Firestore/Functions ao projeto fictício; não é um sandbox de rede: o backend ainda pode consultar APIs públicas externas. BB, Meta, IA e demais serviços com credenciais não são simulados nem ficam operacionais com placeholders vazios. Storage, Hosting, Pub/Sub, tarefas e agendamentos de produção não são reproduzidos por este Compose. Nenhuma configuração ou regra de produção é alterada.

### Configurar Mandato na demonstração

Após o seed e com os emuladores ativos, selecione um parlamentar pelo nome oficial completo e pela Casa (`camara` ou `senado`). Dentro do container dos emuladores, já com a imagem reconstruída:

```bash
docker compose exec emulators npm run seed:mandate -- --source=camara --name="Fernando Máximo"
```

No desenvolvimento sem containers, após instalar dependências e compilar as Functions, use `npm run seed:mandate -- --source=camara --name="Fernando Máximo"` no host. O script fixa o projeto `demo-campanha-local`, o tenant `demo-campanha-2026` e os emuladores em loopback; não aceita destino de produção. Exige o cliente fictício ativo marcado pelo seed e consulta o catálogo oficial. Falha de rede, nome ausente ou ambíguo não altera o cadastro anterior.

A operação ativa o modo Mandato e grava a identidade parlamentar, preservando os outros campos do cliente. Os dados operacionais continuam fictícios; não há envio de mensagens ou pagamentos. Entre com `admin@demo.local` e recarregue `/comunicacao`. Como os dados dos emuladores são efêmeros, repita a configuração quando forem recriados. Esse comando não torna o cadastro automático no seed.

Teste sem rede ou emuladores: `node --test tests/demo-mandate.test.mjs`.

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

**O deploy automático está explicitamente desativado no [workflow de CI/CD](ci-cd.md), inclusive quando o CI passa.** O caminho futuro, após ativação revisada, é: `developer` publica homologação após CI aprovado; `main` publica produção após CI aprovado e aprovação no environment do GitHub. Essa aprovação depende de configuração administrativa, não apenas do YAML.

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
