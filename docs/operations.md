# Operação

## Ambientes

| Ambiente | Identificação | Observações |
| --- | --- | --- |
| Desenvolvimento local | projeto fictício `demo-campanha-local` | Auth, Firestore e Functions em emuladores |
| Homologação | projeto Firebase separado, a provisionar | branch `developer`, GitHub environment `homologacao`, dados fictícios e integrações isoladas |
| Produção | `campanha-ulissis-lima` | branch `main`, GitHub environment `producao`, dados reais e integrações protegidas |

O fluxo de branches, variáveis, autenticação de deploy e aprovação está em [CI/CD](ci-cd.md). A configuração externa ainda precisa ser ativada; consultar os resultados locais e bloqueios em [Registro de validações](validation-log.md).

O frontend usa emuladores em desenvolvimento, salvo opção explícita `VITE_USE_EMULATORS=false`. Essa opção pode apontar o navegador local para o backend real e não deve ser usada sem autorização e conta adequada.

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

- Desenvolvimento usa valores fictícios em `functions/.secret.local`, que não devem ser versionados.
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

## Incidentes

Em incidente de segurança ou financeiro:

1. preserve evidências e identifique tenant, função, versão e intervalo de tempo;
2. interrompa somente o componente afetado quando houver mecanismo seguro;
3. não apague lotes, logs ou documentos para “limpar” o estado;
4. confirme o estado na fonte externa antes de reenviar qualquer operação;
5. corrija, teste e documente a causa;
6. registre decisão estrutural em ADR quando aplicável.

O `README.md` da raiz continua sendo o guia rápido. Este documento é a referência operacional detalhada.
