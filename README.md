# Gerenciador de Campanha e Mandato

Aplicação React/TypeScript com frontend Vite, autenticação e banco no Firebase e backend em Cloud Functions (Node.js 22). O mesmo sistema atende vários clientes, com perfis de campanha e mandato.

## Instalar e executar localmente

Requisitos: Node.js 22.13+ da linha 22, npm e Git; ou Docker Engine com Compose v2.

O fluxo padrão de desenvolvimento usa o **Firebase remoto de homologação** (`campanha-ulissis-lima-hml`), sem seed ou cópia automática de dados de produção; um recorte sanitizado exige solicitação explícita e operação separada. Nesse fluxo, a configuração pública real do app web é obrigatória; a aplicação recusa iniciar sem ela e recusa produção em desenvolvimento ou em hostname loopback.

Exceção isolada para testar o Assistente: `npm run preview:assistant:emulator` abre a mesma SPA em `http://127.0.0.1:5175/assistente`, com Auth/Firestore locais e gabinetes fictícios. Usa a configuração Gemini protegida deste computador; `preview:assistant:emulator:fixture` identifica explicitamente respostas simuladas. Não altera a nuvem ou o modo padrão. Requisitos e comandos em [Testes](docs/testing.md), decisão no [ADR 014](docs/adr/ADR-014-previa-assistente-emuladores.md).

Homologação remota: [abrir painel](https://campanha-ulissis-lima-hml.web.app/painel). Hosting, regras/índices Firestore, Storage e a Function `mandatePublicData` foram publicados. As demais Functions e o CI/CD automático continuam pendentes. Verificações e limites estão no [registro de validações](docs/validation-log.md).

Com Docker:

```bash
cp .env.homologacao.example .env.homologacao
# Preencha HOMOLOG_FIREBASE_WEB_CONFIG com o JSON público real da homologação.
npm run dev:docker
```

Abra http://127.0.0.1:5173/painel e use uma conta autorizada da homologação. O frontend mantém HMR; Auth, Firestore, Functions e Storage pertencem ao projeto remoto selecionado. `docker compose --env-file .env.homologacao logs -f` mostra os logs; `docker compose --env-file .env.homologacao stop` interrompe o frontend.

Sem Docker:

```bash
npm run setup
cp firebase-app/.env.example firebase-app/.env.local
# Preencha VITE_FIREBASE_CONFIG com o mesmo JSON público de homologação.
npm run dev
```

Detalhes, requisitos externos e limitações atuais: [Operação](docs/operations.md).

Para experimentar OpenAI no Assistente isolado, execute `npm run preview:assistant:openai`, configure uma chave na página local `http://127.0.0.1:5175/__preview/openai` e abra `/assistente`. Use os botões de gabinetes fictícios, sem senha real. Essa opção não ativa OpenAI na nuvem; limites e proteção da chave estão no [contrato local](docs/chat-leitura-contrato-local.md#implementação-local--openai-na-prévia-isolada).

## Artefato de produção com Docker

O backend do Assistente também aceita seleção explícita de OpenAI na Callable existente, conforme o [ADR 017](docs/adr/ADR-017-openai-callable-assistente.md). A [configuração de ativação](docs/chat-leitura-contrato-local.md#integração-preparada--openai-no-backend-do-site) usa segredo backend e flags separadas da prévia. Publicar uma branch não configura nem ativa o serviço no site remoto.

```bash
cp .env.producao.example .env.producao
# Preencha PROD_FIREBASE_WEB_CONFIG com o JSON público real de produção.
npm run compose:producao
```

O Compose de produção constrói um bundle próprio e o serve com Nginx na porta 8082, sem HMR ou volumes de código. O healthcheck local valida o artefato HTTP; o navegador em loopback continua bloqueado para Firebase de produção. Seu uso funcional requer o hostname remoto de produção e infraestrutura HTTP/TLS apropriada. A publicação oficial continua no Firebase Hosting pelo CI/CD; executar Compose não publica Functions, regras ou dados.

## Validar

```bash
npm run lint
npm run check:types
npm run check:docs
npm run check:build
npm run test:unit
npm run test:ci-config
```

`check:build` compila frontend e Functions com uma fixture pública exclusiva de compilação, sem acessar dados ou publicar o bundle. `check:deploy` também verifica **somente compilação**, com configuração explícita real; não executa a suíte completa nem autoriza publicar. A integração de regras/handlers usa Firestore efêmero exclusivamente como ferramenta de testes no CI, nunca como backend da aplicação.

## Fluxo de pull requests

O fluxo de trabalho é `feature/...` → `developer` → `main`:

1. Crie uma branch de trabalho, como `feature/nova-funcionalidade`, a partir da `developer` atualizada.
2. Implemente a mudança, execute as verificações da seção [Validar](#validar), faça os commits e envie a branch para o GitHub.
3. Abra um PR com **origem `feature/nova-funcionalidade` e destino `developer`**. Aguarde o CI e a revisão antes de fazer merge.
4. Depois do merge, publique e valide a mudança na homologação.
5. Com a homologação aprovada, abra outro PR com **origem `developer` e destino `main`**, para revisão e liberação de produção.

O pull request é um recurso do GitHub. Você pode abri-lo pelo site em **Pull requests → New pull request**, escolhendo a branch de destino em **base** e a de origem em **compare**, ou pelo terminal com a GitHub CLI (`gh`). Git versiona e envia os commits; a GitHub CLI cria o PR no GitHub.

Exemplo pelo terminal, depois de fazer os commits na branch de trabalho, com `gh` instalado e autenticado (`gh auth login`):

```bash
git push -u origin feature/nova-funcionalidade
gh pr create --base developer --head feature/nova-funcionalidade --fill
```

Após aprovar a homologação, o PR de promoção pode ser aberto com:

```bash
gh pr create --base main --head developer --fill
```

A abertura do PR executa o CI. Depois do merge, o push em `developer`/`main` valida novamente o SHA efetivo: aprovação do SHA de PR não substitui aprovação do merge commit. O deploy automático continua desativado até configurar os pré-requisitos externos. O comando manual também depende do workflow protegido; não executa Firebase localmente. `npm run dev` inicia somente o ambiente local. Detalhes e limites: [CI/CD](docs/ci-cd.md).

## CI/CD e publicação

`developer` corresponde à homologação; `main`, à produção (`campanha-ulissis-lima`). O workflow valida cada SHA, usa environments separados, confere suas proteções e autentica por OIDC/WIF. O CD só é ativado com a variável de repositório `FIREBASE_CD_ENABLED=true` depois da configuração externa revisada. Produção exige revisores e bloqueio de autoaprovação. Nenhum deploy é feito por PR.

O caminho manual exige ambiente e CI explícitos; a configuração vem do environment GitHub:

```bash
npm run deploy -- --environment=homologacao --ci-run=ID_DO_CI_PUSH_APROVADO
# ou, somente quando autorizado:
npm run deploy -- --environment=producao --ci-run=ID_DO_CI_PUSH_APROVADO
```

Use GitHub CLI autenticado e checkout limpo na branch do ambiente. O comando exige CI completo do mesmo commit na ponta remota, workflow aprovado e configuração/proteções do environment; solicita um novo workflow com SHA explícito. A publicação só ocorre no Actions, após repetir os testes, conferir os arquivos gerados e obter aprovação de produção. Configurações vêm do environment GitHub; arquivos/credenciais locais não são publicados. A falta dessas proteções bloqueia também o caminho manual. Não há projeto `default` nem publicação atômica entre serviços Firebase.

Configuração administrativa, variáveis, bloqueios e recuperação: [CI/CD](docs/ci-cd.md). Não substituir `BB_BANK_CONFIG_KEY` nem copiar credenciais de produção para homologação.

## Organização

- `firebase-app/`: entrada do frontend publicado.
- `app/`, `components/`, `hooks/`, `lib/`: telas, componentes e serviços.
- `functions/src/`: backend, pagamentos, reconciliação, emendas, WhatsApp e demais integrações.
- `functions/test/`, `tests/`: testes.
- `firestore.rules`, `firestore.indexes.json`: controle de acesso e índices.
- `public/`: imagens e dados públicos de apresentação.
- `app/` preserva a estrutura original de componentes; o build e o deploy Firebase usam `vite.firebase.config.ts`.

## Documentação e fonte única de verdade

O índice oficial da documentação está em [docs/README.md](docs/README.md). Ele define onde registrar arquitetura, regras de negócio, segurança, integrações, operação, decisões e evidências de validação.

Ao alterar comportamento, dados, permissões ou operação, atualize no mesmo pull request o documento correspondente e os testes afetados. Relatos datados de deploy ou validação são evidências históricas e não substituem a especificação vigente.

## Regras de negócio que precisam ser preservadas

- Isolamento por cliente/tenant em consultas, cadastros, relatórios e WhatsApp.
- A identidade do candidato deve corresponder ao cliente cadastrado.
- A plataforma envia lotes BB para aprovação; **não deve liberar pagamentos de produção pela API**.
- “Consistente”, “enviado” e débito de provisão não equivalem a pagamento concluído. Preserve estados individuais, rejeições, cancelamentos e comprovantes.
- Não reenviar despesas pagas ou já vinculadas a remessa ativa. Limite operacional da interface: 250 itens por lote.
- O nome retornado em uma consulta não é, por si só, prova de titularidade de uma chave Pix.

## Dados e acesso

Esta distribuição não contém certificados, senhas, tokens, extratos, planilhas de pagamento ou bases pessoais de importação. Os módulos de importação histórica permanecem com listas vazias. Os dados reais continuam no Firebase; compartilhar o código não concede acesso ao banco nem ao Secret Manager.

A configuração Firebase do navegador contém identificadores públicos, não uma credencial administrativa. A segurança depende das regras do Firestore e da autorização das Functions. Cadastre credenciais bancárias e certificados na configuração protegida de cada cliente; não no código-fonte.

Código privado. Acesso e uso sujeitos à autorização do proprietário.

## Dependências

Os locks preservam as versões usadas pelo projeto. A instalação pode apontar avisos de segurança em dependências existentes; revise com `npm audit` e valide as atualizações antes de publicar. Não use `npm audit fix --force` diretamente em produção.

## Modo Mandato — atualização de 24/10/2026

Interface branca e azul GC, Meu Resultado como entrada, agenda com fontes do gabinete/Câmara/Senado e mapa navegável Brasil/UF/município ou RA. Histórico por ano da eleição desde 1990, conforme disponibilidade do TSE; não representa ocupação efetiva do cargo em qualquer data.

Detalhes de fontes, fotos, lacunas do acervo e publicação: [docs/mandato-layout.md](docs/mandato-layout.md). Os dados históricos públicos são carregados por ano e UF sob demanda. Instalação e deploy continuam pelos comandos npm descritos acima.
