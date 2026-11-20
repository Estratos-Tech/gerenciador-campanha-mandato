# Operação

## Ambientes

| Uso | Projeto Firebase remoto | Configuração |
| --- | --- | --- |
| Desenvolvimento local e homologação | `campanha-ulissis-lima-hml` | `VITE_DEPLOY_ENVIRONMENT=homologacao`, branch `developer` |
| Produção | `campanha-ulissis-lima` | `VITE_DEPLOY_ENVIRONMENT=producao`, branch `main` |

`functions/src/firebase-environments.json` registra os IDs, números dos projetos e sites conhecidos; `lib/firebase-environments.mjs` compartilha esse registro público com o frontend. A leitura autenticada de 19/11 confirmou ambos os projetos e seus sites registrados. O JSON público real da homologação foi obtido pela API Firebase e gravado no arquivo local ignorado `.env.homologacao`, com permissão 0600. Firestore existe em `southamerica-east1`; Auth foi inicializado com e-mail/senha e uma conta vinculada ao tenant solicitado. Frontend, regras e índices foram publicados na homologação. Após ativar faturamento em 20/11 por solicitação explícita, foram publicados Storage e a Function `mandatePublicData`. As demais Functions e o CI/CD automático continuam pendentes. Veja evidências e limites no [Registro de validações](validation-log.md).

A política arquitetural está no [ADR 011](adr/ADR-011-ambientes-firebase-remotos.md). O runtime local sempre usa homologação remota. Não inicia emuladores nem executa seed, importação de snapshot ou criação de contas demo. A suíte de integração do CI pode usar Firestore efêmero para proteger regras/handlers, separada do produto e sem dados reais.

## Configuração pública obrigatória

`VITE_FIREBASE_CONFIG` deve conter `apiKey`, `projectId`, `authDomain`, `appId`, `storageBucket` e `messagingSenderId` do app web real. O resolvedor recusa campos ausentes, projeto/app/número incompatíveis, Auth ou Storage de outro projeto, flags de emulador e produção em desenvolvimento/loopback. Ausência de configuração interrompe Vite antes de servir a aplicação. Não existe fallback. Antes de inicializar os SDKs, o navegador confere o número do projeto na configuração pública de Auth; chave pública de outro projeto, indisponibilidade ou erro interrompem a inicialização. Nenhum dado de usuário é consultado nessa conferência.

O Auth usa o domínio Firebase do projeto; Firestore e Functions usam o mesmo `firebaseApp`, Functions em `southamerica-east1`, e Storage usa o bucket explícito desse projeto. Usuário, tenant e permissões precisam existir no ambiente. O modo Campanha/Mandato é o cadastro real do tenant, sem alteração automática.

## Desenvolvimento com Docker

```bash
cp .env.homologacao.example .env.homologacao
# Preencha HOMOLOG_FIREBASE_WEB_CONFIG com a configuração pública real.
npm run dev:docker
```

O único serviço de `compose.yaml` é `frontend`, Vite com HMR em http://127.0.0.1:5173/painel. A porta pode ser alterada com `DEV_PORT`. Os diretórios de interface são montados somente para leitura; dependências vêm da imagem e não são copiadas do host. Arquivos de credenciais, configuração local e dados são excluídos do build. Não há Java, serviços Firebase locais ou volume de banco.

```bash
docker compose --env-file .env.homologacao ps
docker compose --env-file .env.homologacao logs -f
docker compose --env-file .env.homologacao stop
docker compose --env-file .env.homologacao up --build --wait
```

Os containers persistem com `restart: unless-stopped`. Reiniciar o frontend não altera o banco remoto. Mudanças nas Functions exigem publicação separada autorizada; o frontend consome as Functions já disponíveis na homologação.

### Provisionamento remoto e pendências

O frontend usa somente login por e-mail/senha, implementado em `app/production-page.tsx`. Esse provedor e os domínios `campanha-ulissis-lima-hml.firebaseapp.com`, `campanha-ulissis-lima-hml.web.app`, `gerenciador-campanha-hml.web.app`, `localhost` e `127.0.0.1` já foram configurados na homologação. Não é necessário habilitar Google, login anônimo, telefone ou outro provedor para o fluxo atual. A tela de login carrega com a configuração real. Após solicitação explícita de configuração da credencial, a validação de 20/11 confirmou login no Auth e leitura do próprio perfil/tenant pelas regras Firestore; esse teste restrito não valida as Functions ainda ausentes.

Em outro ambiente sem Auth, a configuração de provedores tem caminho suportado pelo [Firebase CLI](https://firebase.google.com/docs/auth/configure-providers-cli). O CLI instalado usa `POST https://firebase.googleapis.com/v1alpha/firebase:provisionFirebaseApp` com projeto/app existentes e somente `firebaseAuthInput.emailAuthProviderMode=PROVIDER_ENABLED`. Essa operação específica requer autorização de configuração Auth; não autoriza uma publicação geral nem deve incluir AI Logic ou faturamento. A inicialização da homologação usou esse caminho e conferiu cobrança desativada antes/depois. A resposta reportou subtipo `IDENTITY_PLATFORM` mesmo com `billingEnabled=false`; não confundir esse campo com habilitação de faturamento. O endpoint distinto `identityPlatform:initializeAuth` não foi necessário. Guarde o recibo e confira o resultado sem reenviar uma mutação de desfecho incerto.

O bucket do JSON público real é `campanha-ulissis-lima-hml.firebasestorage.app`. Sua criação foi confirmada em 20/11 pela API Firebase Storage e pelos metadados Cloud Storage: projeto `110983028593`, classe `STANDARD`, região `southamerica-east1` e acesso uniforme habilitado. As regras publicadas correspondem a `storage.rules`: clientes não podem ler, listar ou gravar diretamente, inclusive autenticados. Não houve cópia de objetos nem gravação de arquivo de teste. Faturamento foi autorizado separadamente; não foi ativado para contornar o bloqueio inicial de Auth.

As Functions usam Node.js 22 em `southamerica-east1`. `mandatePublicData` está ativa, com 512 MiB, 1 CPU, timeout de 120 segundos e nenhuma instância mínima. O preflight retorna 204; chamadas sem login são negadas, e a action `communication` foi validada no próprio tenant e negada para outro tenant. O procedimento seletivo e o controle do transporte Cloud Run estão no [CI/CD](ci-cd.md#publicacao-seletiva-inicial-de-mandato-na-homologacao). A conta Compute usada pelo Cloud Build recebeu `roles/cloudbuild.builds.builder` somente na homologação, após falha de permissão comprovada; não foram concedidos Owner/Editor. O repositório `gcf-artifacts` da região tem limpeza de imagens de build após sete dias, sem afetar documentos ou objetos da aplicação.

As contas `firebase-adminsdk-fbsvc@campanha-ulissis-lima-hml.iam.gserviceaccount.com` e `github-deploy@campanha-ulissis-lima-hml.iam.gserviceaccount.com` existem e estão habilitadas; existência não comprova todas as permissões das demais operações. As demais Functions não foram publicadas. Secret Manager respondeu `403 SERVICE_DISABLED` na preparação; nenhum valor de segredo foi consultado ou criado para contornar esse bloqueio. O inventário dos nomes declarados está no [CI/CD](ci-cd.md#identidade-e-urls-das-functions). Integrações precisam de credenciais próprias de homologação; a sincronização de contratos fica desabilitada sem endpoint aprovado. Nenhum agendamento ou integração de efeitos reais foi ativado nesta publicação seletiva.

### Snapshot lean remoto, somente por solicitação explícita

`scripts/firestore-lean-snapshot.mjs` implementa uma operação manual de cópia sanitizada de **um tenant** de `campanha-ulissis-lima` para `campanha-ulissis-lima-hml`. Essa operação não faz parte de `dev`, Compose ou CI, não recria o seed e não inicializa serviços, faturamento ou emuladores. Produção recebe somente leituras. O destino aceita somente criação de documentos ausentes; conflito interrompe a operação sem sobrescrever. Uma retomada explícita compara os documentos já criados, sem regravá-los. Não há retentativa automática após resultado incerto de escrita.

```bash
# N é o índice da conta autorizada no Firebase CLI; não informar tokens.
node scripts/firestore-lean-snapshot.mjs plan --out=.local/recorte-revisado --account-index=N --tenant=ID --year=2026
# Conferir manifest.json, contagens e a política antes da aplicação autorizada:
node scripts/firestore-lean-snapshot.mjs apply --out=.local/recorte-revisado --account-index=N
```

O plano preserva o tenant, seus perfis, IDs e relacionamentos selecionados, tipos Firestore e identidade parlamentar pública. Mantém até 100 documentos por coleção operacional, fontes/escopos do ano escolhido, todos os programas com status `open`/`closing`, até 40 notificações, 12 datas de pagamento, 20 notificações de programas e duas pesquisas legislativas. Cada escopo inclui até 100 emendas e 25 fontes materializadas. As amostras seguem ordem de ID, sem prometer os registros mais recentes. O manifesto informa limites atingidos. A leitura sequencial forma um recorte lógico, não um backup transacional consistente de toda a base.

Não são copiados configurações bancárias, integrações, filas, auditoria, sessões públicas, anexos, bytes, evidências brutas ou segredos. Contatos e textos privados são removidos ou pseudonimizados; concessões de administrador de plataforma são removidas e o monitor importado fica desabilitado. Referências Firestore são reescritas somente quando apontam para documentos incluídos. Dados de homologação não comprovam execução financeira real.

Quando **Auth também for solicitado**, a cópia preserva somente UID, e-mail de login, verificação do e-mail e estado habilitado/desabilitado das contas vinculadas aos perfis do tenant. Essa exceção explícita permite a identidade mínima de acesso no Auth remoto; os e-mails dos perfis Firestore continuam pseudonimizados. A lista Auth é lida em memória e não é salva no snapshot ou nos logs. Senhas, hashes, salts, sessões, tokens, telefone, MFA, provedores federados e claims de produção não são importados. Não há senha comum, envio de e-mail ou login de teste automático. A senha de homologação deverá ser definida por recuperação de acesso no próprio projeto após inicializar Auth.

Para a conta recém-importada, foi gerado um link de definição de senha com `returnOobLink=true`: a API retorna o link sem enviar e-mail. Um link dessa natureza pertence somente à homologação e deve ficar em HTML local ignorado com permissão 0600, sem aparecer em logs, conversa, documentação ou commits. Não abrir/consumir o link como smoke test nem redefinir uma conta existente sem solicitação específica. Posteriormente, o usuário forneceu a credencial desejada e autorizou sua configuração direta no Auth de homologação; a senha foi transmitida somente em memória, sem persistência no projeto. O HTML local antigo passou a conter apenas uma mensagem de configuração concluída, sem o link temporário. O resultado da retomada Auth fica separado da evidência histórica do primeiro import Firestore; o resumo de conclusão reúne ambos sem regravar os documentos.

As duas APIs não oferecem transação conjunta. Se Auth estiver ausente, o Firestore autorizado pode ser copiado e verificado, com `authPending` e `complete: false` no resultado. Depois da ativação do Auth, a mesma aplicação explícita retoma somente o que faltar. Outros erros de Auth interrompem antes de gravar Firestore. A importação recusa Functions existentes no destino até revisar seus efeitos, para não disparar integrações inadvertidamente. Também exige ausência de release de regras (negação padrão) ou uma release exatamente igual à política local revisada de isolamento; qualquer outra política exige revisão separada. Não publica regras automaticamente. Artefatos ficam em `.local/`, ignorados e com acesso restrito; não devem ser anexados a PRs.

## Desenvolvimento sem Docker

```bash
npm run setup
cp firebase-app/.env.example firebase-app/.env.local
# Preencha VITE_FIREBASE_CONFIG com o JSON real da homologação.
npm run dev
```

Node.js 22.13+ da linha 22 e npm são obrigatórios. Não é necessário iniciar outro backend local. Valores `VITE_*` são públicos; credenciais administrativas e de integrações ficam fora desses arquivos.

## Compose de produção

`compose.producao.yaml` é independente do Compose de desenvolvimento. Use `.env.producao.example` como modelo de `.env.producao`, preencha `PROD_FIREBASE_WEB_CONFIG` e execute `npm run compose:producao`. O build compila exclusivamente para o projeto de produção; configuração ausente ou cruzada falha antes do bundle.

O serviço Nginx serve o artefato na porta 8082 (`PROD_PORT`), tem `/healthz` e fallback de rotas para `painel.html`; não monta código nem executa Node/Firebase CLI. A configuração fica compilada no artefato; mudar de ambiente exige outro build. O navegador em hostname loopback recusa Firebase de produção. Para operação funcional, use hostname remoto e proxy/TLS adequado. O Compose não substitui a publicação Firebase, não publica backend/regras e não configura domínio ou certificado automaticamente.

Logs/parada: `docker compose --env-file .env.producao -f compose.producao.yaml logs -f` e `docker compose --env-file .env.producao -f compose.producao.yaml stop`.

## Validação antes de publicar

```bash
npm run check:deploy
npm run test:unit
npm run test:ci-config
```

A integração com Firestore efêmero é uma suíte de testes do CI; não inicia o backend da aplicação. Testes externos exigem autorização e registro de ambiente.

## Publicação

O fluxo oficial, a ativação do CD e os requisitos externos são definidos em [CI/CD](ci-cd.md). Para solicitar uma publicação manual, siga a seção canônica [Solicitação manual protegida](ci-cd.md#solicitacao-manual-protegida): ela exige checkout limpo, CI de push aprovado do commit exato, `--ci-run` e configuração remota do environment. O comando solicita o workflow protegido; não publica pelo Firebase CLI local.

A publicação manual de homologação de 19/11 foi restrita a `hosting,firestore:rules,firestore:indexes`, com projeto `campanha-ulissis-lima-hml` e `firebase.ci.json` gerado pelo preparador de destinos. O build usou o JSON público real e passou em `check:deploy`. Os endereços publicados são [painel principal](https://campanha-ulissis-lima-hml.web.app/painel) e [painel secundário](https://gerenciador-campanha-hml.web.app/painel). Ambos exibiram o login sem erro fatal no navegador. A conferência pós-deploy encontrou os 13 índices em `CREATING`; não houve espera em loop para promover esse estado a pronto.

As regras compiladas e liberadas correspondem ao arquivo local revisado; leitura anônima do tenant continuou negada. Nenhuma sessão autenticada foi usada no smoke. As Functions ainda não existem e o bucket não foi provisionado. O rewrite `/integrations/contracts-finance` foi preservado no Hosting, mas seu destino `syncCompletedContractToFinance` não está disponível: o CLI registrou o aviso ao publicar. Acesso às funcionalidades de backend não deve ser declarado validado somente pela tela de login. A publicação manual não ativou o CD/GitHub e não alterou produção ou faturamento.

Hosting, Functions, regras/índices do Firestore e regras de Storage não têm publicação atômica. Em falha parcial, confira quais recursos mudaram, preserve evidências e registre a recuperação antes de repetir. Não altere IAM, políticas organizacionais ou chaves de criptografia para contornar falhas.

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

- Homologação usa Secret Manager e configurações próprias; o frontend local só recebe a configuração pública do app web.
- Produção usa Secret Manager e configurações cifradas por tenant.
- Nunca copie segredos ou dados pessoais de produção para homologação. A única exceção desta operação manual é a identidade mínima do Auth quando o usuário solicitar explicitamente sua inclusão, conforme a política do snapshot lean; os demais dados pessoais são sanitizados.
- A configuração pública do Firebase no navegador identifica o projeto; não concede acesso administrativo.
- Não substitua `BB_BANK_CONFIG_KEY` em uma instalação existente.

## Verificação pós-deploy

A solicitação manual suportada usa a mesma barreira do Actions e exige SHA pós-merge com CI completo aprovado. `check:deploy` sozinho só compila. Contrato, comandos atuais e limitações do plano GitHub/IAM: [CI/CD](ci-cd.md#solicitacao-manual-protegida). Receitas administrativas históricas não autorizam contornar essa barreira.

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
