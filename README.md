# Gerenciador de Campanha e Mandato

Aplicação React/TypeScript com frontend Vite, autenticação e banco no Firebase e backend em Cloud Functions (Node.js 22). O mesmo sistema atende vários clientes, com perfis de campanha e mandato.

## Instalar

Instale **Node.js 22.13 ou superior da versão 22**, npm e Git. Para emuladores, instale também **Java 21**.

```bash
git clone https://github.com/EstratosTech/gerenciador-campanha-mandato.git
cd gerenciador-campanha-mandato
npm run setup
```

`setup` executa `npm ci` na raiz e em `functions`, usando os dois arquivos de lock. Não é necessário copiar `node_modules`.

## Rodar localmente

### Demonstração com Docker Compose

Com Docker Engine e Docker Compose v2 instalados, execute na raiz do repositório:

```bash
docker compose up --build --wait --wait-timeout 900
```

Não é necessário instalar Node.js, Java ou dependências no host. O comando prepara a imagem, inicia Auth/Firestore/Functions, aguarda a disponibilidade do backend, aplica automaticamente o seed fictício e inicia o frontend. Abra http://127.0.0.1:5173/painel e use `admin@demo.local`, `lider@demo.local` ou `territorio@demo.local`, com a senha `Demo@123456`. A interface dos emuladores fica em http://127.0.0.1:4000.

A demonstração usa exclusivamente o projeto fictício `demo-campanha-local` para os serviços Firebase emulados, sem montar credenciais ou configurações do host. Não é uma instalação de produção nem simula integrações externas. Para parar, use `docker compose down`. Dados não são exportados entre reinicializações dos emuladores; o seed é reaplicado em cada início. Detalhes, portas e limitações estão em [Operação — Docker Compose](docs/operations.md#demonstração-com-docker-compose).

### Desenvolvimento sem Docker

Em um terminal:

```bash
npm run dev:backend
```

Em outro:

```bash
npm run dev
```

Com o backend local ainda aberto, carregue os dados fictícios em um terceiro terminal:

```bash
npm run seed:dev
```

O seed é idempotente e grava exclusivamente nos emuladores locais. Ele cria um cliente de demonstração, registros relacionados e três acessos com a senha `Demo@123456`: `admin@demo.local`, `lider@demo.local` e `territorio@demo.local`.

O Vite informa a URL local. Quando o frontend é servido em `localhost`, `127.0.0.1` ou `::1`, Auth, Firestore e Functions usam os emuladores do projeto fictício `demo-campanha-local`, inclusive no preview local da build. A interface dos emuladores fica em http://127.0.0.1:4000. Sem o seed, os emuladores começam vazios.

Integrações externas (BB, SIOP, Meta, Cloudflare etc.) exigem configuração e não são simuladas automaticamente. Functions que dependem de segredos precisam de valores de teste em `functions/.secret.local`; nunca copie segredos de produção para uma instalação de demonstração. Para consultar o backend real durante o desenvolvimento, é necessário optar explicitamente por `VITE_USE_EMULATORS=false` em `firebase-app/.env.local`, ter autorização e usar uma conta de teste adequada. Isso permite alterações no banco real.

## Validar

```bash
npm run check:docs
npm run check:deploy
npm run test:unit
```

`check:docs` verifica a estrutura canônica e os links locais da documentação. `check:deploy` compila frontend e backend. `test:unit` executa testes locais sem chamar os serviços bancários. Para a suíte com Firestore Emulator e Java 21:

```bash
node scripts/validate-local.mjs
```

## Publicar frontend e backend

Primeiro autentique uma conta com permissão no projeto:

```bash
npm run firebase:login
```

Depois:

```bash
npm run deploy
```

Esse comando compila o frontend e as Functions e, somente se as compilações passarem, publica **Hosting, Functions, regras e índices do Firestore**. Se qualquer etapa falhar, o comando retorna erro. O Firebase não oferece publicação atômica entre todos esses serviços; confira a saída em caso de falha parcial.

**Destino atual:** `.firebaserc` aponta para `campanha-ulissis-lima`. `firebase.json` publica os sites `campanha-ulissis-lima` e `gerenciador-campanha-mandato`. Não execute deploy sem autorização do responsável pela produção. O novo endereço do produto é https://gerenciador-campanha-mandato.web.app/.

Para outro projeto, revise `.firebaserc`, os sites de `firebase.json`, a configuração pública em `lib/firebase.ts`, URLs de integrações e contas de serviço no backend. Este repositório é do sistema existente; não provisiona automaticamente outra instalação. O projeto de destino precisa de faturamento e serviços Firebase/Google Cloud habilitados.

Segredos ficam no Secret Manager e nas configurações protegidas por cliente. A conta que publica precisa das permissões necessárias para as Functions, Hosting e segredos já existentes. **Não substitua a chave `BB_BANK_CONFIG_KEY` em um projeto existente:** ela protege credenciais já criptografadas. Um deploy não cria convênio bancário, certificado A1, assinaturas de webhook, app Meta ou contratos de APIs externas.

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

Use os modelos em [templates/module.md](docs/templates/module.md) e [templates/adr.md](docs/templates/adr.md) para novos documentos.

As integrações HML usam o [contrato protegido de credenciais no Firestore remoto](docs/integrations.md#credenciais-no-firestore-remoto-de-homologação), com identidade inicial e chave de proteção separadas; o cadastro bancário inicial tem estado explícito e controle de revisão.
