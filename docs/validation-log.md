# Registro de validações

## 2026-11-28 — Deploy automático de homologação a partir de `developer`

- A PR [#13](https://github.com/Estratos-Tech/gerenciador-campanha-mandato/pull/13) foi integrada no SHA `4b4a1f512d935d98d75950ad5de39e05171ab16e`. A [execução automática 46195709865, tentativa 3](https://github.com/Estratos-Tech/gerenciador-campanha-mandato/actions/runs/46195709865/attempts/3) passou nos jobs de validação estática/unitária e integração Firestore e concluiu o job `Deploy validated SHA` no projeto `campanha-ulissis-lima-hml`.
- O Firebase CLI confirmou release completa nos sites `campanha-ulissis-lima-hml` e `gerenciador-campanha-hml`. Ambos responderam HTTP 200 em `/emendas`. O deploy incluiu os endpoints de Functions presentes no build, regras e índices do Firestore. A Function remota legada `refreshPublicBudgetCatalog` permaneceu `ACTIVE`; sua exclusão não foi autorizada nem executada.
- O WIF usa IDs imutáveis do repositório e proprietário e restringe `push` em `developer` no environment `homologacao`. A conta de deploy recebeu leitura de metadados em 12 segredos existentes, individualmente; `roles/iam.serviceAccountUser` somente na conta compute de HML; e papel personalizado com oito permissões de criação, leitura e atualização de jobs do Scheduler e filas do Cloud Tasks. Não foi concedido acesso a payloads de segredos nem alterado IAM de produção.
- Limite: o plano GitHub do repositório privado retornou HTTP 403 para proteção de branches e rulesets. A execução demonstra o fluxo automático e o bloqueio por falha nos jobs, mas não comprova que pushes diretos em `developer` estejam proibidos. Não houve teste autenticado de navegação ou de envio de alertas após a release.

## 2026-11-25 — Amostras do ensaio do DOU

- No terminal local com Node.js 24, `node scripts/dou-homologacao.mjs --once --date=2026-11-24` encontrou a regular 220 e as extras 220-A e 220-B e abriu um artigo de cada edição. O índice devolveu 400 publicações regulares e 25 extras. O comando saiu com código 0.
- Um ciclo local com a data corrente encontrou a regular 221 e registrou ausência explícita de extra no momento da consulta. Os três testes de `node --test tests/dou-homologacao.test.mjs` cobriram repetição entre ciclos, aparecimento de extra após uma consulta vazia e leitura parcial.
- Pendências de aceite: executar os dois ciclos reais no host de homologação e verificar a cobertura além da resposta observada no índice.

## 2026-11-22 — Limpeza local de filtros e datas nas coletivas

- Na tela React real, “Limpar filtros” redefine facetas e datas e preserva “Somente com pagamentos registrados”. A regressão confere as duas buscas já feitas, seus parâmetros e a ausência de uma terceira. O intervalo das coletivas inclui o dia dos limites e exclui emendas com data nula ou ausente quando qualquer limite está preenchido.
- Passaram 32 testes direcionados de frontend, 21 cenários no Chrome, TypeScript direcionado, build frontend isolado, lint com avisos, documentação e diff. O TypeScript global reproduziu os mesmos 17 diagnósticos preexistentes nos módulos de WhatsApp.
- As duas regressões reproduziram os achados no Chrome usando as versões anteriores dos componentes. Os resultados e o delta reaplicável ficam em `.local/fns-visual-review-final/`. A comparação dos 158 arquivos versionados de Functions com o HEAD `07a69e8` confirma igualdade byte a byte.

## 2026-11-22 — Hierarquia visual com as Functions idênticas ao HEAD

- Os quatro arquivos de backend e testes que ainda divergiam foram restaurados ao commit `07a69e826684b7891b72eff749ea16ca8979b98f`. `git diff --quiet HEAD -- functions` retornou 0 e `git diff --name-only HEAD -- functions` retornou vazio. Os hashes dos arquivos versionados de Functions coincidem com os blobs do HEAD.
- Os quatro autocompletes e o intervalo de datas filtram somente o que já foi carregado. O ensaio no Chrome confirmou zero chamadas ao aplicar e limpar esses controles locais e verificou os campos originais enviados para paginação e pagamentos registrados. Os cards, a expansão FNS, os temas e as regressões do modal passaram.
- Passaram 32 testes de frontend, 52 de backend e 20 cenários no Chrome, além do TypeScript direcionado, dos builds isolados, do lint com avisos, da documentação e do diff. O TypeScript global manteve os mesmos 17 diagnósticos preexistentes nos módulos de WhatsApp. Os logs, os hashes e os patches reaplicados ficam em `.local/fns-visual-head/`. A verificação foi local e usou dados fictícios.

## 2026-11-22 — Hierarquia visual com filtros locais de emendas

- O backend e seus testes coincidem byte a byte com a cópia anterior à hierarquia sobre `07a69e8`. A coleta pública do Portal da Transparência, Transferegov, Planejamento e FNS e o complemento SIOP mantêm seus conectores e contratos. O recorte visual usa apenas as emendas recebidas da página. O total da consulta e a contagem local de itens exibidos são apresentados separadamente.
- Passaram 31 testes direcionados de frontend, 56 testes direcionados de backend, TypeScript dos arquivos da entrega e builds isolados do frontend e das Functions. O build frontend usou configuração Firebase pública sintética e manteve o aviso de chunks grandes. O lint passou com avisos. A checagem TypeScript global reproduziu os mesmos 17 diagnósticos preexistentes em três arquivos do WhatsApp.
- Passaram 20 cenários em Chrome com a tela real e Callables fictícias. O teste de autocomplete registrou zero novas chamadas ao aplicar ou limpar os quatro filtros. Paginação, pagamento e datas conservaram os campos da consulta existente. A expansão da proposta FNS e as regressões de foco e carregamento foram verificadas em desktop e celular, com temas claro e escuro.
- O manifesto SHA-256, os patches reproduzíveis e os logs ficam em `.local/fns-visual-only/`. A conferência foi local com dados fictícios. O runtime da aplicação e os dados remotos ficaram fora da validação.

## 2026-11-22 — Correções P2/P3 da revisão do modal de emendas

- Delta restrito à revisão independente, sobre a entrega de UI `5ec2f32129c6345d119cc7ec334bff17fe07752b7706d6894d111b10a5773a7b`. O pacote anterior, preimages e evidências permanecem imutáveis. Somente dois arquivos de produto mudam: invalidação/retorno de foco em `app/amendments-view.tsx` e propagação de disabled em `app/amendment-report-autocomplete.tsx`; backend/contrato, integração pública e runtime não foram alterados.
- P2-1: invalidar/fechar detalhes libera imediatamente apenas sua ocupação e preserva a geração que rejeita sucesso/erro tardios. Uma resposta cancelada não reabre o modal nem preenche cache; a conclusão antiga não libera uma consulta nova. P2-2: guarda o acionador antes de desabilitá-lo e usa `finalFocus` do diálogo existente, com verificação de conexão, escopo/filtros/página e indisponibilidade do elemento. P3: input recebe disabled nativo e aria-disabled, propagando também a indisponibilidade ao acionador do autocomplete.
- Node22.21.1: 28/28 testes direcionados de frontend, TypeScript direcionado, build frontend isolado, lint e documentação passaram. Build usou configuração pública sintética e saída própria, sem substituir artefatos do runtime; permanece o aviso de chunks grandes e avisos de lint preexistentes. Backend não foi recompilado porque não mudou.
- `node tests/amendment-report-dialog.browser.mjs`: 14/14 regressões no componente React real passaram. Cobrem fechamento durante carga em desktop/mobile, sucesso/erro posteriores, nova consulta pendente, foco na primeira carga/cache, erro ativo, acionador de operação, inputs/acionadores nativos e ARIA, descarte por tenant/ano/página. Sem erros JavaScript/console ou requests inesperados; arquivos interceptados localmente, sem iniciar serviços de aplicação.
- O mesmo roteiro com `AMENDMENT_DIALOG_BASELINE=1` carrega as preimages antigas em compilação isolada e falha em 13/14 cenários, reproduzindo os três achados e seus efeitos de bloqueio. São cenários derivados dos achados, não treze defeitos distintos. As tentativas preliminares ajustaram seletores para inspecionar controles sob o modal inerte e diferenciar a vista de registro, que não usa o skeleton da emenda; os resultados finais usam o mesmo roteiro para baseline e correção.
- Evidências e delta reprodutível em `.local/fns-hierarchy-review-fixes/`. Sem commit, push, deploy, coleta/escrita remota, operação de runtime ou alteração de arquivos alheios. Pronto para rechecagem independente; o relatório não é aceite.


## 2026-11-22 — Hierarquia e autocomplete das emendas por fontes públicas

- Implementação local na `feat/fns-fontes-publicas`, sobre HEAD `07a69e8`, preservando as alterações anteriores do worktree. A referência `/tmp/cas-chat-images-S3wpJC/...html` estava ausente; foi lida a cópia local de mesmo nome em Downloads (106498 bytes, SHA-256 `b1e7df6565c833aa213c81058ffa49da4ac1d1a36b7be9b1c9121361900be22c`). Nenhum número estático do relatório foi incorporado como dado real.
- Cartões por emenda com programa no topo, execução retornada e expansão por beneficiário/operação, indicações separadas e documentos sem somar etapas. Fonte+ID precede CNPJ; conflitos de identidade e variantes ficam explícitos. Botões nativos Ver detalhes reutilizam modal/breadcrumb/cache; todas as observações e referências de documentos/cálculo/eventos do registro permanecem disponíveis. Referências textuais não são contadas como pessoas distintas. Tokens, labels e campos responsivos respeitam os dois temas.
- Autocomplete de programa, ação, município/localidade e órgão, com busca normalizada, teclado, vazio e limpeza. Escape/sair do campo restaura a seleção confirmada. Ação/localidade acrescentam contrato de leitura `reportFilterVersion: 1`, opções do acervo autorizado antes da paginação e eco dos filtros, sem coleta ou persistência adicional. Favorecido de execução, entidade e CNPJ não viram município. Recortes individuais não exibem conflitos coletivos ocultos.
- Node.js 22.21.1: 27/27 testes direcionados de frontend e 22/22 de backend passaram; TypeScript direcionado sem erros. Backend compilado em saída isolada, sem substituir `functions/lib`. Frontend compilado pelo comando canônico com `--outDir` isolado e configuração pública sintética apenas para build; o ambiente não tinha `VITE_FIREBASE_CONFIG`. Isso não valida a identidade/API key HML. Lint sem erros, mantendo avisos anteriores; documentação e diff verificados. Permanece o aviso de chunks grandes.
- Chrome com tela real e Callables fictícias: seis grupos de verificações cobrem página posterior, combinação/vazio/limpeza, setas/Enter/Escape, modal por Enter/Espaço, cache, variantes e seus dois documentos, filtros/tenant com respostas fora de ordem. Oito combinações de tema e largura (1440/768/390/320) ficaram sem overflow; contraste medido de texto/rótulo/estado acima de 4,5:1. Sem exceções ou erros de console. Os arquivos são interceptados pelo navegador, sem abrir servidor/porta de aplicação e sem tráfego remoto.
- Logs, capturas, preimages, mapa da referência e delta próprio em `.local/fns-hierarchy-ui/`. A compilação e os ensaios finais não iniciaram nem reiniciaram serviços da aplicação/Functions, não fizeram coleta/escrita remota e não tocaram configurações, launchers, CI ou coletores FNS/públicos. Sem commit, push, deploy ou publicação. Integração autenticada/live e aplicação do novo contrato ao runtime são verificações posteriores do responsável pelo ambiente.


Este arquivo indexa evidências datadas. A especificação vigente está nos documentos de módulo; uma validação antiga não garante o estado atual.

## 2026-11-12 — Deploy manual no Firebase de produção

- Ambiente: Windows, branch `codex/emendas-cache-fontes-ux`, HEAD `538d710`, com alterações locais de emendas ainda não commitadas; projeto `campanha-ulissis-lima`.
- Verificações locais: lint sem erros (com avisos), `node scripts/check-docs.mjs` aprovado, 42 testes de configuração de deploy aprovados e `node scripts/validate-local.mjs` aprovado (300 testes unitários, 45 de integração com emuladores, build das Functions e do frontend). O frontend foi novamente compilado com `VITE_DEPLOY_ENVIRONMENT=producao` e configuração pública explícita do projeto de produção.
- Publicação: regras e índices do Firestore, 28 Functions presentes no código local e os sites Hosting `campanha-ulissis-lima` e `gerenciador-campanha-mandato`. A primeira tentativa conjunta parou porque duas Functions remotas ausentes do código local exigiam confirmação de exclusão. A publicação seletiva preservou `instagramAnalytics` e `instagramOAuthCallback`.
- A atualização de `processWeekdayMassAuditBatch` exigiu uma correção transitória somente em `node_modules/firebase-tools/lib/gcp/cloudtasks.js`: tratar como lista vazia uma política IAM de Cloud Tasks retornada sem `bindings`. A tentativa isolada posterior concluiu com sucesso. O código versionado do projeto não foi alterado por essa correção do CLI.
- Pós-deploy: `/emendas` retornou HTTP 200 nos dois domínios `web.app`; o SHA-256 do `painel.html` servido em ambos correspondeu ao arquivo local `firebase-dist/painel.html`. `functions:list` mostrou `manageAmendments`, `pollAmendments` e `processWeekdayMassAuditBatch` ativos, além das duas Functions antigas preservadas.
- Limitações: não foi executado fluxo autenticado no navegador nem operação real de busca de emendas após o deploy. Não houve commit ou push; a publicação inclui alterações locais ainda não registradas em Git.

## 2026-10-31 — Estrutura documental

- Criado índice canônico da documentação.
- Separadas especificação, decisão arquitetural e evidência histórica.
- Registradas decisões iniciais sobre fonte de verdade, tenant e confirmação financeira.
- Adicionado `npm run check:docs` para verificar documentos canônicos e links locais.
- Configurado GitBook com raiz em `docs/`, página inicial e navegação explícita em `SUMMARY.md`.

## 2026-11-12 — Roteamento e carregamento inicial do frontend

- Ambiente: build e preview locais, sem deploy.
- Escopo: React Router, links diretos, chunks tardios, escopo de listeners e cache do Hosting.
- Procedimento: build Vite de produção, `tests/app-routes.test.mjs`, smoke headless no Edge para `/` e `/emendas`, e medição pela Navigation/Performance API.
- Resultado: build aprovado; 3 testes específicos aprovados; nenhum erro no console do preview. O bundle inicial passou de 1.828,78 kB/512,36 kB gzip para 1.219,60 kB/360,53 kB gzip, redução aproximada de 29,6% no gzip. Na rota `/`, o preview local mediu TTFB de 60,6 ms, FCP de 1.220 ms e LCP de 1.408 ms. O link direto `/emendas`, sem sessão, exibiu corretamente o login e não gerou erro no console. Na suíte ampla, 188 de 189 testes passaram; o único arquivo que não executou depende do binário `openssl`, ausente no ambiente.
- Avaliação Next.js: um protótipo isolado e ignorado pelo Git usou Next.js 16.4.6 com App Router e exportação estática. O build de três rotas estáticas passou em 29,9 s e produziu aproximadamente 181,8 kB gzip de JavaScript somando todos os chunks, mas sem Firebase, autenticação ou telas reais. A comparação não demonstrou ganho que justifique migrar o produto; React Router e divisão de chunks preservam a arquitetura vigente com risco menor.
- Limitações: as métricas são locais, em uma execução headless, e não substituem RUM nem medição pós-deploy. A produção não recebeu a nova política de cache porque nenhum deploy foi solicitado. O protótipo Next mede somente o custo mínimo do framework, não uma migração funcional.

## 2026-11-09 — Validação local da implementação de CI/CD

- Ambiente: Linux/Nix local, branch `feat/ci-cd`, alterações de CI/CD ainda não commitadas.
- Toolchain: Node.js `22.23.4`, npm `10.9.9`, OpenJDK `21.0.12.1`; repetição dos testes com OpenSSL `3.6.5` disponível no `PATH`.
- Escopo: instalação pelos dois lockfiles, lint, documentação, builds, testes unitários, integração Firestore e proteções da configuração de deploy.
- Dados: projeto fictício `demo-campanha-bb` no emulador; nenhum deploy ou teste bancário externo executado.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| `npm ci` | aprovado | 1.256 pacotes instalados; lockfile inalterado |
| `npm --prefix functions ci` | aprovado | 285 pacotes instalados; lockfile inalterado |
| `npm run lint` | aprovado com avisos | 49 warnings, nenhum erro |
| `npm run check:docs` | aprovado | estrutura canônica e links locais válidos |
| `npm run check:deploy` | aprovado | frontend Vite e TypeScript de Functions compilados; aviso não fatal de chunks maiores que 500 kB |
| `npm run test:unit` com OpenSSL | falhou | 155 testes reportados: 154 aprovados, 1 falhou ao carregar o arquivo de certificados |
| `npm run test:integration` com OpenSSL | falhou | 39 testes: 38 aprovados, 1 falhou; emulador iniciado e encerrado corretamente |
| `npm run test:ci-config` após revisão | aprovado | 42 testes das proteções e geração de configuração de deploy |
| `actionlint .github/workflows/ci-deploy.yml` | aprovado | actionlint `1.7.12`, sem achados |
| Diagnósticos do editor | aprovado na revisão | nenhum diagnóstico reportado |

### Bloqueios encontrados

1. **Certificado legado:** `functions/test/certificate-settings.test.cjs` executa OpenSSL para gerar `legacy.pfx` com `PBE-SHA1-RC2-40` e `PBE-SHA1-3DES`. Na primeira execução faltava o binário (`ENOENT`). Com OpenSSL instalado, a geração ainda termina com código 1. O teste suprime stderr, portanto a causa exata de configuração/provider não foi confirmada. O arquivo falha antes de registrar todos os seus cenários; a contagem reportada não representa todos os casos pretendidos. Investigar compatibilidade da fixture com o OpenSSL utilizado, preservando a cobertura de RC2 e de identidade do certificado.
2. **Emendas:** `functions/test/amendments-auth-handler.test.cjs`, cenário `monitor de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos`, retorna `UF do parlamentar não está configurada no cliente.` durante a sincronização. Investigar a preparação do tenant e o contrato da sincronização antes de alterar a regra ou o cenário.

Nenhum teste foi removido, ignorado ou enfraquecido para tornar o pipeline verde. Os arquivos desses testes não foram alterados nesta implementação. O CI deve continuar bloqueando a publicação enquanto essas falhas persistirem.

### Avisos e limites

- O relatório automático do npm na instalação apontou 59 vulnerabilidades na raiz (2 baixas, 28 moderadas, 26 altas, 3 críticas) e 13 em `functions` (9 moderadas, 3 altas, 1 crítica). Esses números são evidência desta instalação, não triagem de explorabilidade. Não foi executado `npm audit fix`; a atualização das dependências exige análise própria.
- O build do frontend não substitui uma checagem TypeScript independente do frontend; o workflow atual compila TypeScript do backend e empacota o frontend.
- Os testes novos de resolução da configuração Firebase estão incluídos em `test:unit`; a falha de certificado é independente deles.
- Não houve execução dos workflows no GitHub, autenticação real por OIDC/WIF, publicação em homologação/produção ou ensaio de recuperação remoto.
- Aprovações, proteção de branches, projeto de homologação, sites e permissões ainda precisam ser configurados externamente. Consulte [CI/CD](ci-cd.md).
- Os logs locais desta execução ficaram em `/tmp/campanha-validation-*.log`; são temporários e não constituem artefatos publicados ou permanentes.

## 2026-11-10 — CI isolado, devenv e confirmação das falhas

- Ambiente: NixOS, branch local `developer`, HEAD `facd89a`, com alterações locais de CI/documentação/devenv ainda não commitadas.
- O job `deploy` foi explicitamente desativado com `if: ${{ false }}`. Os dois jobs de validação e a dependência `needs: [validate, integration]` foram preservados. Mesmo um CI verde não habilita publicação nesta etapa.
- Toolchain fornecida pelo `devenv.nix`: Node.js `22.23.4`, npm `10.9.9`, OpenJDK headless `21.0.12.1`, OpenSSL `3.5.9` e actionlint. Todas as validações da tabela foram executadas por `devenv shell`, sem complementar ferramentas por um shell Nix separado.
- Dados de integração: emulador Firestore, projeto fictício `demo-campanha-bb`. Nenhum deploy executado.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| `npm ci` | aprovado | 1.256 pacotes; lockfile inalterado |
| `npm --prefix functions ci` | aprovado | 285 pacotes; lockfile inalterado |
| `npm run test:ci-config` | aprovado | 42 aprovados, nenhum falhou |
| `npm run lint` | aprovado com avisos | 49 warnings, nenhum erro |
| `npm run check:docs` | aprovado | documentos canônicos e links locais válidos |
| `npm run check:deploy` | aprovado | frontend e Functions compilados; aviso de chunks maiores que 500 kB |
| `npm run test:unit` | falhou | 155 reportados: 154 aprovados, 1 falhou na geração de `legacy.pfx` |
| `npm run test:integration` | falhou | 39 testes: 38 aprovados, 1 falhou por UF não configurada; emulador encerrado corretamente |
| actionlint com exceção específica | aprovado | `actionlint -ignore 'constant expression "false" in condition' .github/workflows/ci-deploy.yml`; somente o aviso da trava deliberada do CD é filtrado |

### Comparação com a base

Antes do ajuste do devenv, os dois arquivos problemáticos também foram executados na revisão atual `facd89a` e em uma cópia isolada de `3b354de` (base comum com a `main` local), extraída em `/tmp`, sem trocar a branch de trabalho. Foram usadas as mesmas dependências dos lockfiles inalterados e a mesma toolchain em ambas: Node.js `22.23.4`, Java `21.0.12.1` e OpenSSL `3.6.5`, complementadas temporariamente via Nix a partir do devenv que ainda estava incompleto.

- `certificate-settings.test.cjs`: ambas as revisões falham no comando OpenSSL de geração de `legacy.pfx`, linha 19. A causa exata continua pendente; stderr é suprimido pelo teste.
- `amendments-auth-handler.test.cjs`: ambas reportam 1 cenário aprovado e 1 falho, com `UF do parlamentar não está configurada no cliente.` em `programUf`/`syncPrograms`.
- Todo o diretório `functions`, ambos os lockfiles e `firebase.test.json` estão inalterados entre a base e a implementação de CI/CD.

Isso confirma que as duas falhas são reproduzíveis na base e não foram introduzidas pelas mudanças de CI/CD. As correções ficam para uma etapa própria, sem enfraquecer o CI nesta entrega.

### Limitações e pendências

- A execução agregada local continuou para os demais comandos depois de uma falha apenas para coletar evidências; seu resultado final foi código 1. O workflow continua falhando normalmente nos testes, sem `continue-on-error`.
- Sem a exceção específica, actionlint acusa a condição constante `false` do deploy. Essa condição é deliberada e não foi substituída por uma variável externa que pudesse reativar publicação acidentalmente.
- Instalação novamente reportou 59 vulnerabilidades na raiz e 13 em Functions; não houve triagem nem `npm audit fix`.
- Não houve push, criação de PR, execução remota, alteração de proteção de branches/environments ou autenticação de deploy. GitHub CLI não está disponível no devenv. É necessário publicar as alterações mediante autorização, conferir os dois checks no GitHub e então configurar sua exigência conforme a política do repositório.
- Como os testes continuam vermelhos, tornar os checks obrigatórios bloqueará merges até que as correções sejam integradas; não contornar removendo testes ou dependências do deploy.
- Logs locais em `/tmp/campanha-ci-*.log`, temporários. O build não substitui checagem TypeScript independente do frontend.

## 2026-11-10 — Resolução local da integração do assistente com developer

- Ambiente: NixOS, `devenv shell`, Node.js `22.23.4` e npm `10.9.9`.
- Revisões: branch `integracao-assistente-virtual` em `6fba623`, integrando `origin/developer` em `54f6187` com `git merge --no-commit --no-ff`. Evidência obtida antes de commit/push da resolução.
- Conflitos resolvidos: `.gitignore` mantém os dois conjuntos de arquivos locais/gerados; `AmendmentRow` mantém `actionCode` e os novos campos financeiros/cobertura; `amendments.ts` mantém tanto `paymentDateCache` quanto `programUf`, além de programas, cache, preservação parcial e deduplicação de notificações.
- Workflow preservado com deploy explicitamente desativado. Nenhum teste foi editado manualmente para contornar falhas; o Git também combinou automaticamente as adições de ambos os lados em `amendment-documents.test.cjs`.

| Procedimento | Resultado | Evidência |
| --- | --- | --- |
| Instalações `npm ci` na raiz e em Functions | aprovado | dependências reinstaladas pelos lockfiles integrados |
| `npm run test:ci-config` | aprovado | 42 testes |
| `npm run lint` | aprovado com avisos | 62 warnings, nenhum erro |
| `npm run check:docs` | aprovado | documentos e links locais válidos |
| `npm run check:deploy` | aprovado | frontend e Functions compilados |
| `npm run build:mandatoprime` | aprovado | frontend e empacotamento da landing page |
| `npm run test:unit` | falhou | 244 reportados: 243 aprovados, falha conhecida de geração de `legacy.pfx` |
| `npm run test:integration` | falhou | 45 testes: 43 aprovados, 2 falharam por UF ausente |
| actionlint com exceção específica da trava de CD | aprovado | nenhum outro achado |

Os dois cenários de integração que falham são `monitor de todos os mandatos isola ano indisponível e estabelece baseline sem alertas antigos` e `payment notifications preserve read state on repeated events and carry the official date`. O segundo é novo na branch do assistente e também cria tenant sem UF. A combinação preserva o fluxo de programas de developer e confirma que a nova branch não corrigia essa causa: `programUf` continua sendo chamado antes do `try` em `syncPrograms`.

Limitações: unitários e integração foram executados com um preload temporário em `NODE_OPTIONS` que bloqueia `fetch` para hosts externos; isso evita consultar APIs reais com credenciais de teste. Testes que fornecem seus próprios mocks continuam usando-os. Firestore executado apenas no emulador, projeto `demo-campanha-bb`. Não foi validado o contrato das APIs governamentais reais nem o CI remoto. Nenhum deploy, commit ou push foi feito nesta validação. Logs temporários em `/tmp/campanha-merge-*.log`.

## Registros anteriores preservados

- [Emendas e pesquisa legislativa](emendas-e-pesquisa-legislativa.md): implementações, testes e verificações externas de outubro de 2026.
- [Fontes públicas do mandato](mandato-fontes-publicas.md): verificações de propostas e comunicação.
- [Layout e histórico do mandato](mandato-layout.md): validações de interface, mapas, fotos e histórico eleitoral.

Esses arquivos contêm detalhes úteis de execução e contexto. Regras permanentes extraídas deles estão resumidas nos documentos normativos de módulo.

## Modelo de entrada

```markdown
## AAAA-MM-DD — título

- Ambiente: local, homologação ou produção.
- Versão/commit: identificador, quando disponível.
- Escopo: componentes e integrações testados.
- Procedimento: comandos ou cenário executado.
- Resultado: aprovado, parcial ou falhou.
- Limitações: o que não foi testado ou depende de terceiro.
- Dados: somente identificadores não sensíveis.
```

## 2026-11-23 — Transplante do protótipo de Emendas

- Interface limitada ao dashboard e à consulta expansível, com HTML/CSS de `prototypes/amendments-neural-dashboard.html` transpostos para React. Backend, regras e contratos Callable não foram alterados nesta entrega.
- `npm run build:firebase` aprovado com Node 22.21.1 e configuração pública HML já existente, sem publicação. `npm --prefix functions run build` aprovado no início de `npm run test:unit`.
- `npm run lint` aprovado com avisos em arquivos fora desta alteração; `npm run check:docs` aprovado.
- `node --test tests/amendments-ui.test.mjs tests/amendment-card-program.test.mjs`: 35 testes aprovados.
- `node tests/amendments-prototype.browser.mjs`: aprovado com transporte isolado e dados fictícios; paginação completa, totais independentes da página e filtros, expansão nativa, troca de exercício, coletivas e ausência de overflow global em 1440/390/320px. Capturas da implementação e do HTML de referência foram comparadas em desktop e celular. Essa validação não comprova os dados remotos do tenant.
- Acesso à página real `http://127.0.0.1:5175/emendas` confirmou a tela de autenticação. A sessão de navegador usada no teste não estava autenticada; não foi possível validar o tenant real visualmente.
- Suíte geral: 517 testes, 508 aprovados e 9 falhas fora dos arquivos alterados nesta entrega: chave do cache, revisão de credenciais, eleições gerais, configuração do demo e cinco testes de configuração Firebase. A checagem TypeScript geral também aponta 17 erros de tipo `unknown` nos módulos WhatsApp election/history/vote-origin; nenhum erro nos arquivos desta entrega.
- Sem commit, push ou deploy.

### Complemento — legibilidade dos cards e configuração SIOP

- Ampliadas as fontes de títulos, metadados, valores, resumo e tabelas dos cards. Em telas até 380px, os indicadores usam uma coluna para preservar a leitura dos valores completos.
- Adicionado bloco recolhível de acesso SIOP com os contratos existentes `state`, `save` e `sync`, controle de revisão, CPF/senha ou token, máscaras de presença e limpeza dos campos ao fechar/salvar. Nenhuma credencial real foi cadastrada nesta validação.
- Navegador isolado aprovado em 1440/390/320px, incluindo gravação fictícia por CPF/senha, troca para token, preservação por campo vazio sem envio da máscara e atualização no exercício selecionado. O transporte foi interceptado integralmente.
- 35 testes de interface/projeção e 5 testes do contrato de autenticação SIOP aprovados; build frontend, lint e documentação aprovados. A validação real autenticada continua dependente da sessão do tenant.

### Complemento — ativação SIOP e estado do snapshot

- O estado exibido do SIOP passa a combinar metadados atuais de configuração com o último retrato coletado. Credencial cadastrada em modo enriquecido com retrato `not_configured` mostra “Acesso salvo · atualizar fontes”; isso não confirma login ou coleta. O modo público continua identificado como complemento desativado, e erros de coleta não viram sucesso.
- Metadados de presença/revisão são lidos na entrada da área, sem recuperar segredos no frontend. Salvar e atualizar propagam os metadados devolvidos pelo contrato existente.
- 36 testes focados e o teste de navegador isolado aprovados, incluindo alteração do indicador após gravação fictícia. Build frontend, lint e documentação aprovados. Sem alteração de configuração real, backend ou publicação.

### Complemento — propostas vigentes na expansão

- A expansão dos cards individuais passa a consumir `unifiedDetails`, contrato existente que consulta propostas/instrumentos de Parcerias não necessariamente presentes no snapshot materializado. A projeção financeira retornada atualiza somente Propostas vigentes do card; totais do dashboard não misturam o resultado individual com o escopo completo.
- Número da proposta e parcela atribuída à emenda aparecem separadamente do valor global. A consulta mantém cache somente em memória por tenant/exercício/emenda/revisão, reutiliza resultados ao reabrir e invalida ao atualizar ou trocar escopo/configuração. Falha preserva o retrato e oferece nova tentativa. Nenhum backend ou modal foi adicionado.
- 55 testes focados aprovados, incluindo projeção financeira e apresentação. Navegador isolado aprovado em desktop/celular, com proposta fictícia ausente do snapshot adicionada pela consulta individual, valor global separado, total do panorama estável e reutilização da consulta. Build, lint e documentação aprovados. A emenda real relatada ainda não foi identificada pelo usuário.

### Complemento — FNS com múltiplos beneficiários

- Diagnóstico somente leitura do estado HML e reprodução com orçamento HTTP zero identificaram rejeição anterior à coleta: a emenda afetada possuía 19 CNPJs oficialmente indicados, excedendo o antigo limite de dez. Nenhuma credencial, CNPJ ou resposta bruta foi registrada nesta evidência.
- O conector aceita até cem beneficiários oficiais por emenda, mantendo os orçamentos de requisições/tempo/bytes, validação de autoria/CNPJ e checkpoints existentes. Limites de beneficiários/grupos/propostas agora recebem classificação segura `RESPONSE_LIMIT_EXCEEDED`, sem falha genérica. Não há confirmação financeira ou ausência inferida por coleta incompleta.
- 29 testes FNS/setoriais aprovados, incluindo duas etapas de retomada para 19 beneficiários, reaproveitamento de vinte respostas sem novo HTTP e bloqueio seguro acima de cem. Build das Functions, lint, documentação e `git diff --check` aprovados.
- Serviço Functions local reconstruído e reiniciado. Container saudável, preflight Callable HTTP 204 e reprodução no runtime novo confirmaram que 19 beneficiários passam à etapa de orçamento/continuação, sem HTTP externo. Nenhuma coleta real completa ou atualização do snapshot HML foi executada nesta verificação; a próxima ação Atualizar fontes usará a correção. Sem deploy remoto, commit ou push.

### Complemento — escopo de beneficiários conforme cada emenda

- Por orientação do usuário, foi removido também o teto fixo de cem CNPJs. O aceite considera o conjunto de beneficiários oficialmente vinculados à emenda; não existe corte administrativo por quantidade de beneficiários.
- Permanecem os limites operacionais por execução/resposta, a validação de vínculo, a cobertura parcial, os checkpoints e a retomada. Os limites técnicos de descoberta por beneficiário continuam documentados em Integrações; esta mudança não afirma cobertura irrestrita do portal.
- 29 testes focados aprovados, incluindo aceite de conjuntos fictícios com 1, 19, 101 e 251 vínculos e adiamento por orçamento, sem chamadas HTTP quando não há orçamento. O teste de 19 beneficiários conserva a retomada em duas etapas sem repetir as respostas anteriores. Build das Functions, lint e documentação aprovados.

## 2026-11-24 — Materialização e aceitação dos cards de Emendas

- Referências: snapshot sanitizado criado em `2026-11-24T09:43:32.219Z` e relatório HTML de Emendas fornecido pelo usuário. O HTML definiu composição e checklist; seus valores e situações não foram importados. Alterações locais anteriores foram preservadas.
- Parcerias agora materializa distribuição, proposta e instrumento durante a coleta, com ID interno, número público quando relacionado oficialmente, papel, documento, situação, data e parcela atribuída. A leitura compatível do esquema 1 recalcula a projeção preservada sem rede/escrita. A expansão complementa operações e não recalcula os indicadores do card.
- Regressão 012 confirmada no retrato de revisão: dotação/indicação de R$ 4.260.000, empenhado de R$ 3.910.000, sem indicação e excesso iguais a zero, indicado ainda não empenhado de R$ 350.000. As duas indicações de R$ 200.000 permanecem em GND distintos. Na 006, dotação/indicação de R$ 430.000 e excesso zero; o acréscimo histórico do HTML não foi importado.
- Reconciliação pública somente leitura concluída às `2026-11-24T10:28:11.421Z`: 29 consultas dirigidas de propostas FNS responderam HTTP 200 e seis planos foram vinculados oficialmente. O estado histórico `unauthorized` não se reproduziu nessas consultas; isso não certifica toda a descoberta municipal nem acesso futuro. Pagamentos agregados publicados na proposta permanecem separados de “Pago” pela emenda. A coleta mantém tentativas, falhas por alvo, evidência anterior e retentativas.
- Dos 45 números de propostas/planos do checklist, 35 foram reconciliados com vínculo oficial. Dez números convencionais foram localizados em Discricionárias e Legais, mas o endpoint consultado não confirmou a emenda nem sua parcela financeira: permanecem divergências a investigar. A diferença de identificadores internos versus públicos não foi tratada como ausência de treze propostas. Quatro aplicações diretas foram localizadas pela modalidade oficial.
- FNAS e FNDE permanecem sem contrato conectado. As 43 propostas de Parcerias da 012 não foram convertidas nos 34 repasses FNAS. A leitura das tabelas do HTML identificou 34 repasses nomeados e uma execução agregada sem beneficiário na tabela FNAS, além de cinco linhas explícitas sem proposta nas demais tabelas; a execução agregada não foi convertida artificialmente no sexto valor sem proposta. Cada linha possui classificação na reconciliação local.
- Evidências locais: `.local/emendas-acceptance/reconciliation.html`, `reconciliation.json`, `public-evidence.json` e `materialized-review.json`. Identidades sanitizadas não foram fundidas com CNPJs reais das consultas novas. Não houve escrita no Firebase nem alteração do snapshot original.
- Interface: seis indicadores com memória acessível no card; narrativa determinística; papéis e datas preservados; limites com âncora/foco; agrupamentos com rolagem interna; cache mantido ao reabrir e retornar. O mapa compartilhado foi exercitado com município selecionado, sem inferir localidade pelo nome do fundo.
- Validação focada: 77 testes aprovados em projeção financeira, Parcerias, leitura materializada, FNS, interface e mapa; após os últimos ajustes de apresentação, 52 testes de interface, hierarquia e programas aprovados. O roteiro de navegador do protótipo passou em paginação, cache, filtros, exercícios e 1440/390/320 px. A aceitação visual passou em 1440/1024/390 px e temas claro/escuro, incluindo ausência de overflow global, valores sem corte, explicação de indicadores e foco das limitações.
- Capturas produzidas e inspecionadas em `.local/emendas-acceptance/visual/gallery.html`: dashboard, card fechado, proposta expandida, múltiplas partes, aplicação direta, valor sem proposta, crítico, financeiro, indisponibilidade, mapa selecionado e versões móveis/temas. Situações fictícias estão identificadas como cenários de teste. O navegador utilizou transporte local interceptado; não certifica uma sessão autenticada do tenant nem uma implantação.
- Builds de frontend e Functions aprovados com Node 22.21.1; lint aprovado com avisos e build frontend com aviso de tamanho de chunks. A suíte geral executada teve 542 testes, 534 aprovados e oito falhas fora do escopo alterado: revisão de credenciais (uma), eleições gerais (uma comparação de timestamps com diferença de 1 ms), entrada/configuração local (uma) e configuração Firebase (cinco). Essas falhas não foram encobertas nem corrigidas por alteração de trabalho não relacionado.
- Sem commit, push ou deploy. A atualização do ambiente executando versões anteriores e a coleta autenticada completa não foram realizadas nesta entrega local.

### Complemento — investigação de integração FNAS

- Em 24/11, a exportação pública de microdados do painel FNAS gerou XLSX com 24.670 linhas de dados e colunas de programação, GND, ordem bancária, fundo, parlamentar e valor de repasse; sem coluna de número da emenda. O arquivo foi mantido somente em `.local/fnas-review/`, sem importação no Firebase.
- A publicação FNAS de 09/03/2026 apresentou 37 linhas históricas de pendências para Dr. Fernando Máximo/43600012, incluindo 21 números de programação e 16 linhas então não cadastradas. O cruzamento exato da programação, com parlamentar e GND conferidos, localizou 19 repasses no XLSX, somando R$ 1.500.000. Duas programações da publicação não apareceram na exportação; isso não prova falta de pagamento. A data da publicação não foi reutilizada como data de mudança da situação atual.
- `node scripts/reconcile-fnas-export.mjs <exportacao.xlsx>` produziu `.local/fnas-review/reconciliation.json` e `.rows.json`, com URLs, hashes SHA-256, chaves conciliadas e cobertura parcial. Essas linhas são preparação local para revisão, não conector ativado no monitor nem confirmação do total de 34 repasses do HTML. O indicador pago do Portal permanece separado.
- Complemento de apresentação: os 19 registros FNAS normalizados foram renderizados em cenário de navegador com expansão, fundo recebedor, programação e OB; a cobertura parcial aparece no card. A linha FNAS não entra em “Propostas vigentes” nem em “Pago”; teste de regressão de duas OBs para a mesma programação foi acrescentado. A URL XLSX observada em `/public/tempcontent/` foi gerada por sessão Qlik e não constitui endpoint agendável estável.

### Complemento — coleta FNAS sem navegador

- A chamada pública Qlik `OpenDoc` → `GetObject` → `ExportData` foi reproduzida pelo backend com sessão WebSocket e cookie da própria sessão. A exportação temporária retornou 24.670 linhas; o cruzamento com a publicação FNAS de 09/03/2026 produziu 19 repasses e R$ 1.500.000 para a emenda 202643600012, com duas programações publicadas sem linha correspondente no XLSX. O monitor agora executa essa coleta apenas para emendas 2026 com rota FNAS, marca cobertura `partial` e preserva linhas anteriores diante de falha ou lacuna da exportação. Nenhuma atualização foi feita no Firebase nesta validação local.
- `npm --prefix functions run build`, `npm run lint` e `npm run check:docs` passaram. Os 27 testes dirigidos de FNAS, roteamento setorial e projeção financeira passaram com Node 22. A suíte geral com Node 22 terminou em 543/550: uma falha em teste de credenciais/roster e seis em testes de configuração Firebase/local, sem relação com os arquivos FNAS alterados nesta etapa. A tentativa anterior com Node 20 falhou adicionalmente ao carregar `.ts`; o projeto exige Node 22.
- O detalhamento individual passou a carregar o FNAS já materializado do mesmo escopo, sem nova exportação Qlik na abertura do card. O dossiê deixou de rotular um snapshot parcial como “não conectado”. O seletor de snapshot rejeita outro tenant/ano/emenda, a fusão conserva repasses anteriores com aviso de cobertura e IDs de payloads do monitor são aceitos pela consulta auditável.
- Na simulação com o snapshot sanitizado de 24/11, a classificação orçamentária encaminhou 202643600006 e 202643600012 ao FNAS. A inclusão das 19 linhas conciliadas elevou de 163 para 182 os registros da emenda 012, enquanto o valor Pago do Portal permaneceu R$ 3.310.000 em ambos os retratos. Foram aprovados 29 testes dirigidos de backend e 39 testes de interface; builds de Functions e frontend de homologação com configuração sintética, lint, documentação e `git diff --check` passaram. O frontend oferece download do XLSX/PDF arquivado sem renderizar o base64 como texto.
- A checagem TypeScript global (`npx tsc --noEmit --incremental false`) ainda falha em `app/amendments-html-export.ts`, módulos WhatsApp e fixture de protótipo; não relatou erro nos arquivos FNAS alterados nesta etapa. Nenhum deploy ou escrita no Firebase remoto foi feito.
- A validação de ponta a ponta local passou em duas camadas: o monitor real com fonte FNAS simulada materializou o repasse e preservou a linha após falha; no emulador Firestore do projeto fictício `demo-campanha-bb`, a leitura retornou cobertura parcial, Pago do Portal isolado, histórico preservado em erro e payload bruto acessível apenas ao tenant autorizado. O teste foi integrado a `test:integration`. A suíte de integração completa ainda encerrou com 26 falhas em casos antigos de configuração de credenciais, modo de coleta e WhatsApp; o caso FNAS passou. A alteração do harness manteve os seis testes dirigidos de retomada e falha FNS/FNAS aprovados.

### Complemento — vínculo direto do painel público EstruturaSUAS em 24/11/2026

- O painel público de acompanhamento do EstruturaSUAS exportou 25.752 linhas, com recarga informada pelo Qlik em `2026-11-24T17:05:43.570Z`. Ao contrário da exportação isolada de repasses, suas colunas incluem emenda completa, programação, GND, ente, CNPJ, situação, OB e valores. A coleta local salvou o XLSX em `.local/fnas-review/estruturasuas-2026-public.xlsx`; nenhum dado foi enviado ao Firebase remoto.
- Para `202643600012`, a exportação publica 46 programações distintas, R$ 4.260.000 programados, R$ 3.910.000 empenhados e R$ 3.310.000 com OB. As 39 linhas com OB têm correspondência exata na exportação de repasses por programação, GND, UF, IBGE, município, autor, OB e valor. Sete programações estão sem OB no painel: uma em análise técnica, quatro empenhadas e duas em complementação/retificação. Essas sete linhas não foram classificadas como repasses nem como valores sem proposta.
- Nenhuma linha de `202643600006` apareceu nessa exportação; a cobertura parcial não permite concluir ausência de repasse ou proposta. A tabela do HTML reúne 34 fundos recebedores em linhas agregadas; as 39 OBs atuais correspondem exatamente aos mesmos 34 CNPJs e aos mesmos valores por CNPJ, totalizando R$ 3.310.000. Porto Velho aparece no HTML em uma linha de R$ 700.000 e na fonte atual em cinco OBs; Ji-Paraná aparece em uma linha de R$ 550.000 e em duas OBs. As demais 32 linhas têm uma OB cada. O cruzamento de 19 repasses pelo PDF histórico foi superado pela conciliação direta entre os dois painéis públicos. A lista de março continua evidência histórica, sem prevalecer sobre o painel de 24/11.
- A rotina de coleta do backend foi executada contra os dois painéis públicos em 24/11, sem escrita remota. Retornou 46 programações, 39 OBs conciliadas, sete programações sem OB e R$ 3.310.000 em repasses; a recarga EstruturaSUAS informada nessa execução foi `2026-11-24T17:35:44.532Z`. O build das Functions, o build Vite com identidade Firebase sintética de homologação, `check:docs`, `lint`, nove testes dirigidos de backend, 41 testes de interface e o caso FNAS no emulador Firestore passaram. O build Vite sem `VITE_FIREBASE_CONFIG` falhou como esperado na validação obrigatória da configuração. Nenhum commit, push ou deploy foi feito.
- Revisão visual posterior dos cards: a expansão ficou mais compacta, os cabeçalhos da tabela passaram a quebrar dentro de suas colunas, o estado crítico usa fundo discreto com marca lateral e texto legível nos temas claro e escuro, e o comando dos beneficiários não acrescenta uma linha vertical. Identificadores iguais de proposta/programação deixaram de ser repetidos na mesma célula. A captura com cenário fictício e a revisão do retrato materializado corrigido (`materialized-review.json`) com 46 linhas FNAS locais passaram em 1440, 1024 e 390 px, ambos os temas; 42 testes de interface e o build Vite com configuração sintética passaram. O teste visual usa dados locais e não certifica o estado do Firebase remoto.
- A exportação EstruturaSUAS publica CNPJ na mesma programação e OB que concilia o repasse. Após confirmar que os 39 registros com OB representam os 34 CNPJs e valores agrupados do HTML, o CNPJ passou a acompanhar a linha FNAS com o rótulo explícito da fonte; o nome do fundo permanece originário da exportação de repasses. A expansão local agora agrupa os 39 registros pagos em 34 fundos, mantendo as sete programações sem OB em grupos de papel distinto. O badge de sucesso dessas transferências diz “OB publicada”, sem atribuir novamente o valor ao indicador Pago da emenda.
- O usuário observou que o painel ainda mostrava FNAS como “Não conectado”. O retrato local de 24/11 confirmou `sourceCoverage.fnas=not_connected` e zero linhas FNAS, pois foi materializado antes do novo conector. A apresentação de 2026 passou a dizer “Sem coleta neste retrato”, inclusive nos limites e no dossiê; a consulta individual sem snapshot usa `never_checked`. Isso não altera o estado gravado nem disponibiliza os dados no Firebase remoto. A captura local reproduziu o estado histórico e mostrou a mensagem revisada; a integração exige publicação do código e nova atualização das fontes para materializar os 46 registros.

### Complemento — conciliação de indicação SIOP e Parcerias

- A projeção passou a usar as indicações do SIOP como posição vigente e a tratar valores de Parcerias como evidência de vínculo, sem adicioná-los à soma. Beneficiário ou valor de Parcerias sem correspondência segura causa conflito e bloqueia “Sem indicação”, “Excesso indicado” e “Indicado ainda não empenhado”; sem SIOP, o valor de Parcerias permanece parcial. A explicação aparece em “Limites da consulta”.
- No retrato local de 24/11, o antigo excesso de R$ 5.185.000 da emenda 202643600012 deixou de ser confirmado. A emenda 202643600006 continua com R$ 430.000 de indicações do SIOP e nenhum registro adicional de Parcerias; os R$ 200.000 do HTML histórico não foram incorporados sem evidência oficial. As emendas 007, 008, 009 e 013 também passam a indicar conflito onde Parcerias publica beneficiários ou valores não conciliados. A leitura materializada recalcula a projeção a partir das linhas preservadas; nenhuma escrita remota foi feita nesta validação.
- Passaram 19 testes dirigidos da projeção, 48 testes de interface, builds de Functions e Vite, lint dos arquivos alterados, `check:docs` e `git diff --check`. O HTML local de revisão das emendas 009 e 012 conservou as contagens de propostas, fundos e OBs após a mudança de cálculo.

### Complemento — confronto dos 12 cards com o relatório e conciliação oficial em 24/11/2026

- O `siconv_emenda.csv` oficial do Transferegov contém, para a 006, uma indicação de R$ 200.000 ao CNPJ 15.862.741/0001-59 no programa 5500020260005, sem ID de proposta. A coleta local de Discricionárias inclui esse registro. Com status `ok` da fonte, a projeção combina esse beneficiário distinto com R$ 430.000 do SIOP, chega a R$ 630.000 indicados e calcula R$ 200.000 acima da dotação. A chamada do card passa a mostrar “3 propostas vigentes e 1 valor sem proposta”; a tabela mostra o CNPJ e declara que o número oficial não foi publicado. A linha da 004 com mesmo CNPJ e valor SIOP é excluída da soma duplicada.
- Na 012, 46 programações FNAS somam R$ 4.260.000 e coincidem por CNPJ e valor com as indicações SIOP, inclusive as duas parcelas legítimas de R$ 200.000 em classificações diferentes. Com FNAS `partial`, o card exibe o valor SIOP conhecido e os vínculos de Parcerias divergentes, enquanto os saldos derivados permanecem parciais. Os 34 fundos pagos, 39 OBs e sete programações sem OB mantêm identidades e contagens separadas.
- A conferência dos 12 cards contra o HTML de 13/11 e o retrato local de 24/11 registrou: 002–003 preservam proposta/aplicação direta, mas a situação atual inclui impedimento ou análise; 004 tem três propostas na coleta atual contra ausência no HTML antigo; 005 mantém proposta e aplicação direta com ação 2E87; 006 incorpora a indicação oficial sem proposta; 007–008 mantêm contagens de propostas, mas as situações de atraso do HTML não são afirmadas com FNS parcial; 009 mantém cinco propostas e aplicação direta, com três aguardando formalização no retrato atual; 010 mantém seis planos de ação, complementação e impedimento; 011 mantém uma proposta em análise com ação 20ZG; 012 distingue fundos, OBs e programações; 013 tem três propostas no retrato local atual, mas a cobertura FNS parcial impede afirmar paridade com as duas do HTML. Os badges refletem a situação publicada no retrato, não a data histórica do HTML.
- A página local `http://127.0.0.1:5175/emendas` foi observada autenticada no tenant Fernando Máximo após reconstrução das Functions: 12 emendas, Discricionárias `ok` com 16 registros, FNAS `partial`, FNS `partial`; o radar mostra R$ 200 mil confirmados acima da dotação com cobertura de 7/12 emendas. O card 006 expandido foi conferido em viewport desktop e 390 px; a tabela fica rolável horizontalmente no celular. Isso valida a homologação local, sem deploy. Os limites das fontes parciais seguem apontados no fim da página.

### Complemento — mapa, descrições, linha do tempo e alertas em 24/11/2026

- O mapa deduplica grafias equivalentes de municípios e deixou de atribuir a dotação integral da emenda a cada localidade. A lista territorial agora mostra contagem de emendas e identifica que o valor municipal não foi atribuído; os indicadores financeiros da seleção continuam identificados como pertencentes às emendas completas.
- Na 006, a indicação oficial de R$ 200 mil continua sem número de proposta publicado. O nome do beneficiário foi recuperado apenas do retrato histórico de impedimentos para o mesmo CNPJ e emenda, com essa origem temporal explicitada na tabela; nenhum número foi inventado.
- O card mostra o nome de programa publicado, objeto da proposta quando disponível e abre as descrições sob demanda. A linha do tempo usa somente eventos com datas verificáveis, separa emenda, proposta, plano e programação, e não converte a posição do impedimento histórico em evento atual. O modal respeita `prefers-reduced-motion`.
- A rota de alertas foi restaurada no painel. O assunto apresenta a situação pública e o vínculo com proposta, plano ou programação, sem promover IDs internos a números oficiais. O link abre a emenda no exercício e tipo corretos; a leitura foi conferida em uma emenda coletiva RP7 de 2024. A consulta de alertas usa índice composto quando disponível e possui fallback restrito ao tenant para o ambiente HML sem esse índice, com custo de leitura maior até sua publicação.
- A página autenticada foi conferida em desktop e em 390 × 844 px: sem estouro horizontal global; a tabela de propostas rola dentro do card. O build Firebase/Vite passou, assim como 49 testes de interface, os testes dirigidos de mapa, eventos, alertas e cobertura FNS, a retomada da coleta FNS, lint, documentação e `git diff --check`. Não houve commit, push ou deploy nesta etapa.
- Após reconstruir a imagem local das Functions, a coleta HML FNS retomou as emendas 007, 008, 009 e 013 até não restarem alvos adiados: o painel mostrou quatro emendas consultadas e 31 propostas vinculadas. O status da fonte continua `partial` pela limitação declarada do portal público FAF, sem alegar cobertura integral de repasses ou pagamentos. O teste de retomada passou em 3/3 casos, inclusive atualização forçada que preserva alvos já concluídos. A interface da 013 passou a atribuir o aviso de adiamento somente à emenda afetada durante a coleta, sem repetir o número global de pendências no card.


### Complemento — deploy parcial das Functions HML em 25/11/2026

- A compilação `npm --prefix functions run build` passou. Após a ativação da Secret Manager API no projeto `campanha-ulissis-lima-hml`, a tentativa de deploy deixou de falhar na API e revelou a ausência do segredo `BB_WEBHOOK_EDGE_KEY`. Nenhum segredo substituto foi criado.
- A publicação direcionada de `mandatePublicData` e `manageAmendments` usou pacote temporário com somente esses exports e o projeto HML explícito, preservando os arquivos versionados e as demais Functions. O Firebase informou atualização bem-sucedida de `mandatePublicData` e falha ao configurar a política de invocação do serviço Cloud Run `manageamendments`.
- `firebase functions:list` passou a listar ambas. Uma requisição GET sem payload retornou HTTP 400 em `mandatePublicData` (a Callable foi alcançada) e HTTP 403 em `manageAmendments` (invocação bloqueada). Não houve teste autenticado dos dados do tenant. A Function `createPerson` não foi publicada. O deploy de Functions permanece incompleto; a permissão de invocação de `manageAmendments` exige correção por administrador do projeto, sem alterar políticas de forma improvisada.


### Complemento — conclusão da invocação de Emendas HML em 25/11/2026

- Leitura somente de configuração confirmou `invokerIamDisabled=true` no Cloud Run `mandatepublicdata` e ausência da opção em `manageamendments`; ambos os serviços tinham bindings IAM vazios. O código da Callable de Emendas permanece com `invoker: 'private'`, e seu handler exige Firebase Auth, administrador ativo, tenant autorizado e cliente ativo.
- Após validação `validateOnly` da alteração restrita ao serviço `manageamendments`, a checagem IAM de invocação foi desativada somente nele, sem alterar política da organização nem criar binding `allUsers`. A operação Cloud Run terminou sem erro. O deploy direcionado de `manageAmendments` foi repetido e concluído com sucesso; a revisão pronta passou a `manageamendments-00003-gaw`, mantendo `invokerIamDisabled=true`.
- Uma POST sem autenticação com `action=state` retornou HTTP 401 e `UNAUTHENTICATED` pelo handler, em vez do 403 anterior do Cloud Run. Isso valida o caminho de invocação e a barreira de autenticação; não valida uma consulta autenticada de tenant. O pacote de deploy temporário foi removido e alterações locais anteriores foram preservadas. A publicação geral das Functions e `createPerson` não fizeram parte desta conclusão.


### Complemento — restauração das fontes no Hosting HML em 25/11/2026

- `functions:list` mostrou `manageAmendments` e `mandatePublicData`, mas não `createPerson` nem `pollAmendments`. O frontend de Emendas ainda enviava suas ações por `createPerson`; isso impedia a leitura do painel apesar de `manageAmendments` já estar publicada. O transporte do dashboard, propostas, documentos, votos, evidências e catálogo de autores foi direcionado à Callable dedicada, mantendo `action`, `tenantId` e o contrato de autorização do handler. O cruzamento suplementar de cargo no seletor de autores ainda depende de `createPerson` e é não bloqueante.
- `npm run check:deploy` passou com a configuração pública HML fornecida ao processo de build. `npm run lint` passou com avisos preexistentes. O Hosting foi publicado com sucesso em `campanha-ulissis-lima-hml` e `gerenciador-campanha-hml`; ambos serviram o novo bundle `assets/painel-BgCicxN0.js`. A publicação de Hosting avisou que o rewrite `syncCompletedContractToFinance` não tem endpoint HML, sem impedir a publicação.
- `pollAmendments` foi publicada com sucesso como Function agendada a cada 60 minutos. A leitura somente dos estados do monitor `fernando-maximo-mandato` confirmou `publicMonitoring=true`; em 2026, SIOP, Parcerias, Transferegov, Transparência, Coletivas e Discricionárias estavam `ok`, FNS e FNAS `partial`, FNDE `not_connected`. As fontes principais foram consultadas em 25/11 por volta de 21h30 UTC. Isso comprova registros materializados, não uma coleta nova produzida pelo agendamento recém-publicado. Não houve consulta autenticada pelo navegador nem confirmação de que cada indicador renderizou corretamente após o deploy.
- Os pacotes de deploy temporários foram removidos. Nenhum commit ou push foi feito; alterações locais anteriores permaneceram intactas.

### Diagnóstico de valores em DEV — 29/11/2026

- Ambiente: checkout de desenvolvimento servido em `127.0.0.1:5175`, Functions Emulator em `127.0.0.1:5011`, Auth/Firestore HML remotos. A conta previamente autorizada foi reautenticada pelo fluxo padrão do CLI. A credencial temporária do launcher permanece restrita ao processo local; o arquivo temporário do código de autorização foi removido após a troca. Nenhuma configuração de identidade ou credencial foi adicionada ao repositório.
- `npm --prefix functions run build`, `npm run build:firebase`, `npm run check:docs` e `git diff --check` passaram. A análise estática dirigida aos arquivos afetados terminou sem erros, com quatro avisos em trechos anteriores. A build manteve o aviso de bundles grandes.
- A bateria ampliada de diagnóstico, observabilidade, projeção financeira, monitor público, FNS, FNAS, Parcerias, captura bruta, cache e políticas de atualização passou em 85 testes. Após os últimos ajustes de identificação da fonte, endpoint e filtros, 28 testes diretamente relacionados foram repetidos e passaram. Os testes cobrem autorização dev/tenant, cursores, chamada API localizada após a primeira página, memória paginada, correlação HTTP/captura, sanitização e neutralidade dos metadados de rastreabilidade nos alertas e hashes semânticos.
- A navegação autenticada no ambiente aberto carregou 12 emendas reais do retrato autorizado. A pesquisa por código exato restringiu a resposta; a memória de uma métrica paga preservou suas duas parcelas e fórmula. A cadeia de seis etapas identificou corretamente a ausência de vínculos históricos de API. A lista de execuções apresentou eventos HML reais com status e duração; abrir uma execução sem etapas mostrou estado vazio, sem erro nem eventos fabricados. A projeção local conferiu com os indicadores do dashboard.
- Foram reiniciados somente os processos locais desta sessão; o frontend recebeu o opt-in de Functions Emulator no ambiente do processo, sem alterar `.env`. Não houve sincronização de fontes, coleta financeira nova, seed, envio de alertas, deploy, commit ou push. O teste da interface não demonstra a coleta futura dos novos metadados; essa coleta exige autorização própria.

### Indicação municipal em substituição à dotação integral — 29/11/2026

- A leitura autorizada do retrato de 2026 em HML, sem consultar fontes externas, confirmou que a soma integral de dotação das emendas vinculadas a Porto Velho era R$ 23.402.006,00. O novo helper canônico municipal encontrou R$ 8.803.095,00 em indicações localizadas: R$ 7.853.095,00 em parcelas financeiras confirmadas e R$ 950.000,00 com cobertura parcial. Fontes alternativas, propostas, programações e repasses não foram somados como novas indicações. A cobertura territorial permanece parcial pelas lacunas de localização e indicação.
- A navegação autenticada em `127.0.0.1:5175`, com Functions locais em `5011`, exibiu **Valor indicado ao município**, R$ 8.803.095,00 e cobertura parcial para Porto Velho. A ajuda informou oito emendas com parcela localizada e 18 indicações sem localização segura fora da soma. Trocar para Vilhena exibiu R$ 5.785.123,00 parcial e retornar a Porto Velho restaurou seu subtotal. O diagnóstico de interface e a opção municipal do ranking conferiram com o mesmo valor do helper backend.
- `npm --prefix functions run build`, `npm run build:firebase`, `npm run check:docs` e `git diff --check` passaram. Cinquenta testes backend e 83 testes frontend relacionados passaram; incluem identidade territorial, UF homônima, duplicatas, conflito de outro beneficiário, corroboração FNAS, ausência de dados, preservação de sinal/centavos, diagnóstico sanitizado, cache e leitura sem rede/escrita financeira. A análise estática dirigida terminou sem erros e com quatro avisos anteriores. A build manteve o aviso de bundles grandes.
- O worker antigo das Functions locais precisou ser reiniciado para servir o contrato novo. O namespace do cache de leitura do navegador passou para `v4`, descartando respostas anteriores sem a projeção municipal. Houve releitura do retrato existente; nenhuma atualização de fontes, seed, envio, deploy, commit ou push foi executada. Totais gerais e financeiros por emenda permaneceram inalterados. O ambiente local permaneceu ativo para revisão.

### Cards agregados e retorno hierárquico do mapa — 29/11/2026

- O panorama passou a exibir quatro cards: dotação, propostas vigentes, empenhado e pago. Foram retirados o card global de indicações publicadas e o agregado “Indicações totais das emendas” do detalhamento territorial. Memórias, cobertura, análises e indicações individuais continuam disponíveis.
- A parcela municipal passou a usar o rótulo **Dotação do município**, com subtítulo **Valor indicado ao município**. Ranking e diagnóstico usam rótulo equivalente. O helper, os valores e a cobertura municipais não foram alterados nesta revisão; não houve retorno à dotação integral das emendas vinculadas.
- **Voltar** segue somente Município → UF → País, limpa a busca municipal ao subir e fica desabilitado no país. A troca entre municípios não cria histórico cronológico; uma seleção direta pela busca também retorna à sua própria UF. O botão não usa o histórico do navegador nem altera exercício ou filtros financeiros da consulta.
- `npm run build:firebase`, `npm run check:docs`, análise estática dirigida e `git diff --check` passaram. Oitenta testes frontend/mapa/SSR passaram, incluindo quatro cards/três setas, ausência dos agregados removidos, rótulo municipal com valor parcial preservado e retorno hierárquico. O cenário de navegador existente foi ajustado às novas expectativas, mas não foi executado nesta revisão.
- Os processos locais foram reiniciados após a interrupção da sessão: frontend em `5175` respondeu HTTP 200 e Functions Emulator em `5011` respondeu HTTP 204 ao preflight. A sessão autenticada do gabinete no navegador havia encerrado; por isso, a validação interativa com dados reais não foi repetida nesta revisão. Não houve alteração de autenticação, coleta, atualização de fontes, envio, deploy, commit ou push. O ambiente permaneceu ativo.

## 2026-11-29 — Execução municipal por parcelas e preservação documental

- Implementado normalizador Portal CSV v3: valores documentais separados dos totais consolidados, classificação/identidade estável, destino distinto da sede do favorecido e baseline sem alertas retroativos por enriquecimento.
- Leitura derivada `municipalFinancials` v1, sem sync: empenho SIOP por beneficiário/classificação, FNAS alternativo, repasses por OB/programação e saldo por parcela com operandos compatíveis. Ausências, conflitos, estornos e operações compartilhadas impedem confirmação indevida. Documentos Portal sem prova de parcela exclusiva e totais globais FNS permanecem excluídos. Conciliação operacional entre fontes é parcial; chave completa coincidente não promove valor global à emenda.
- Cache do navegador v5 recusa resposta antiga sem DTO; reconstrução de documentos salvos valida tenant/ano/autor, posição materializada, versão e integridade, com cache/limites explícitos. Na HML atual, nenhuma captura da janela limitada corresponde à versão do retrato; evidência documental reconstruída permanece indisponível, sem substituir a posição por captura antiga.
- Backend: build TypeScript e 82 testes focados passaram (projeção financeira/fatos, Portal/monitor, indicações/execução municipal, reconstrução e diagnóstico/ACL). Frontend: 92 testes passaram (mapa, interface SSR, modelo/cache do dashboard e PDF). Build Vite passou; documentação/links, lint dirigido e `git diff --check` verificados. O teste browser prototype foi atualizado, mas não executado nesta bateria.
- Leitura HML autorizada e somente leitura: 12 emendas. Porto Velho: indicado R$ 8.803.095 parcial, empenho localizado R$ 8.087.553 parcial, repasse FNAS conhecido R$ 700.000 parcial e sem empenho não informado. Guajará-Mirim/emenda 202643600006: indicação R$ 130.000 parcial, empenho R$ 130.000 parcial, pago e sem empenho não informados. O saldo técnico da parcela conciliada é zero; outra parcela sem identidade/localização impede tratá-lo como total municipal.
- Revisão interativa pelo agente principal no ambiente local autenticado: mesmos valores de Porto Velho e Guajará-Mirim; Voltar sobe à UF e depois ao país; diagnóstico municipal da emenda 006 mostrou três localidades (R$ 200 mil, R$ 130 mil e R$ 100 mil), memória com inclusão e lacuna excluída, seis etapas e ausência histórica de ligação API explícita. Layout da Dotação corrigido e conferido em viewport de aproximadamente 719 px. Captura visual salva no ambiente de revisão, sem dados pessoais no registro.
- Somente Functions locais foram reiniciadas para carregar o backend compilado; Vite mantido. Nenhuma coleta, sync, seed, envio, escrita financeira, commit, push ou deploy foi executado.

## 2026-11-29 — Grade uniforme dos indicadores do detalhamento

Dotação, Empenhado, Pago / repasse publicado e Sem empenho agora são quatro cards irmãos na mesma grade e com o mesmo nível visual. Os títulos não usam sufixo territorial; o cabeçalho mantém o município selecionado e a Dotação explica “Valor indicado”. Ajuda, cálculos e cobertura preservados. Grade com quatro colunas, duas até 900 px e uma até 480 px, sem bloco de Dotação ampliado separado.

Verificado: 73 testes de interface SSR passaram, build frontend, documentação/links, lint dirigido e `git diff --check` aprovados. Vite permaneceu HTTP 200 e Functions locais HTTP 204; backend não alterado nem reiniciado nesta mudança. Teste browser prototype atualizado, sem execução nesta bateria. Nenhuma coleta, sync, envio, publicação, commit ou push.


A grade uniforme foi revisada interativamente pelo agente principal em Vilhena: duas colunas legíveis no viewport de aproximadamente 762 px e quatro cards lado a lado em 1280 × 900. O viewport original foi restaurado após a conferência.

## 2026-11-29 — Cobertura somente na ajuda dos cards territoriais

Os quatro cards recolhidos do detalhamento territorial não exibem mais status de cobertura. Títulos, valores, subtítulo “Valor indicado”, “Entenda o indicador” e valores ausentes como “Não informado” foram preservados. Cobertura permanece na ajuda expandida, nos contratos e no diagnóstico. Outras áreas não foram alteradas. Verificados 73 testes de interface SSR, build frontend, documentação/links, lint dirigido e diff check; backend e fontes preservados, sem coleta ou reinício dos serviços.

A remoção dos avisos de cobertura também foi conferida interativamente pelo agente principal: os quatro summaries mantêm títulos, valores, “Valor indicado” e “Entenda o indicador”, sem avisos de cobertura.

## 2026-11-29 — Ranking após o detalhamento municipal

Ranking extraído para `AmendmentsMunicipalityRanking` no mesmo módulo de gráficos e apresentado imediatamente após o mapa e seu detalhamento condicional, na Consulta de emendas. Sem seleção municipal, permanece no mesmo ponto após o mapa. A seção Análises conserva situação das propostas, cobertura e comparação por emenda, sem cópia do ranking. Universo do retrato RP6 completo, seletores, cálculos e cobertura do ranking preservados; a mudança é de apresentação.

Verificados 74 testes de interface SSR (incluindo posição única após o mapa e preservação das demais análises), build frontend, documentação/links, lint dirigido e diff check. Backend, fontes e serviços preservados; sem coleta, sync, publicação, commit ou push.

## 2026-11-29 — PDF territorial, dropdown e detalhamento estadual

- Causa comprovada no código: a seleção já restringia códigos de emendas por vínculo, mas a construção do relatório usava todas as propostas/beneficiários de cada emenda. A visão operacional e o gráfico agora usam somente registros territorialmente atribuíveis por localidade oficial direta ou CNPJ completo unívoco; registros excluídos são contabilizados. Totais financeiros originais permanecem identificados como totais das emendas completas. O contrato do relatório também valida explicitamente UF/município/exercícios, preservando os demais filtros do conjunto recebido.
- Corrigido o contador de propostas que ignorava propostas reais agrupadas em programações FNAS: lista e gráfico compartilham a união deduplicada dos registros principal e vinculados, filtrando vigência no gráfico; OBs, repasses e programações não são contados como propostas.
- Gerar PDF abre prévia do HTML real em iframe na aplicação; imprimir/salvar é ação explícita sobre a mesma prévia. Não depende de popup nem imprime automaticamente. Leitura territorial tornou-se dropdown nativo, preservando ranking e controles.
- Novo `projectStateFinancials` deriva memórias municipais completas, deduplica chaves canônicas antes de resumir, exclui geografia divergente e métricas municipais anuladas, mantém FNAS alternativo e recusa saldo sem operandos completos. DTO estadual derivado na leitura e cache frontend v6; valores ou contagens ausentes não viram zero. Diagnóstico estadual usa o mesmo helper sanitizado. Nenhuma alteração de arquitetura ou nova fonte.
- Verificação: 88 testes backend e 99 frontend passaram; builds backend/frontend, documentação/links, lint dirigido e diff check aprovados. Testes cobrem códigos exatos UF/município/ano e homônimos, proposta multimunicipal/território ambíguo, gráfico local e proposta FNAS vinculada, dedup estadual, estado homônimo, UF-only, falta de valor, estorno e paridade diagnóstico/DTO. Worker Functions reiniciado para código compilado; serviços locais preservados.
- Leitura HML autorizada sem coleta: 12 emendas; RO com 10 emendas e 45 municípios identificados, subtotal conhecido de indicação R$ 32.197.934, empenho R$ 28.402.034, repasses FNAS R$ 3.310.000 e sem empenho não informado. Subtotais estaduais têm cobertura parcial e não representam todo valor exclusivo da UF.
- Revisão CUA pelo agente principal: Colorado teve os mesmos quatro códigos na tela e na prévia (202643600004, 202643600007, 202643600008 e 202643600012), propostas/beneficiários sem Porto Velho, Vilhena ou Curitiba e gráfico com quatro propostas vigentes. RO teve exatamente os mesmos dez códigos da tela na prévia, sem Curitiba; “Paraná” observado em texto pertencia legitimamente a Ji-Paraná/RO. Dropdown abriu/fechou e valores/contagens estaduais conferiram. Atualizar retrato usado somente para releitura, sem fontes externas. Capturas da prévia e do detalhe estadual preservadas na pasta de revisão local.
- Limite: conferida a prévia HTML real e o caminho que imprime o iframe; não foi salvo nem auditado um arquivo PDF nativo nesta revisão. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — PDF direto com tema incorporado, resumo e mini dashboard

- A impressão HTML dependia da preferência de fundos do navegador. A tentativa de camada SVG não foi validada em impressão nativa: acesso às aplicações Chrome/Safari por automação ficou indisponível. Esse caminho não é apresentado como correção comprovada. A ação principal foi substituída por **Baixar PDF**, gerando bytes PDF no cliente com `pdf-lib` e fontes Manrope locais incorporadas por `@pdf-lib/fontkit`, carregados sob demanda. Cada página contém seu preenchimento vetorial claro/escuro e rodapé numerado; nenhuma fonte financeira ou serviço externo é consultado. Loading e falha de geração/fonte aparecem no modal.
- `prepareAmendmentsReport` é compartilhado por prévia HTML e PDF para preservar códigos, exercícios, filtros, recorte operacional, métricas e limites. O renderizador somente pagina e desenha. Fichas mostram o resumo operacional e os mesmos seis indicadores da interface; propostas opcionais ficam em seção própria e metodologia/exclusões são centralizadas, sem repetir texto técnico em cada ficha. Cabeçalho e mini dashboard permanecem juntos; textos longos continuam sem truncamento. Título da seção de fichas reserva espaço junto à primeira ficha.
- Verificados 101 testes frontend na bateria completa; os 10 testes de PDF foram repetidos após o último ajuste de paginação e passaram. Build frontend, lint dirigido, documentação/links e diff check aprovados. Testes incluem geração de PDF real em Node, cor do tema em todas as páginas, fontes Unicode incorporadas, resumo e indicadores da apresentação canônica, além dos recortes territoriais já protegidos.
- Fixtures sintéticas do builder/modelo real produziram PDF claro e escuro com 14 páginas cada. Extração confirmou primeiro/último código, resumos e início/fim de descrição longa. Renderização Poppler das 28 páginas e revisão visual aprovaram legibilidade, acentos, valores, continuidade e ausência de cortes visíveis; todas as páginas escuras tiveram canto RGB (7,11,22), e claras (244,248,252).
- Download real pela interface foi confirmado pelo evento da ferramenta de revisão. PDF escuro de 25 páginas foi salvo e renderizado com Poppler; todas as páginas mantiveram fundo RGB (7,11,22). Novo download após ajuste final foi conferido nas páginas 2 e 3: título da seção junto da primeira ficha, seis indicadores e resumo legíveis. Arquivo final e provas visuais foram preservados fora do repositório na área local de revisão, sem copiar conteúdo pessoal para este registro.
- Servidor temporário de fixtures da porta 5186 encerrado após a revisão; Vite 5175 e Functions 5011 preservados. Backend não alterado nem reiniciado nesta mudança. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Multisseleção de estados e municípios

- Foco de navegação separado do filtro: nomes/mapa/Abrir UF detalham o território; caixas marcam UFs inteiras e municípios qualificados por UF+nome canônico. A seleção é uma união. UFs abrangem suas cidades sem duplicar códigos ou valores; marcas explícitas de municípios são preservadas ao retirar a UF. Chips removem cada escolha e limpar marcações restaura todos os territórios compatíveis com os demais filtros. Voltar/Ver Brasil mudam somente o foco hierárquico, preservando as marcações.
- Detalhes financeiros permanecem exclusivamente da localidade em foco, derivados dos DTOs canônicos no mesmo recorte anterior ao filtro geográfico do mapa. Diagnóstico separa o foco da seleção da lista/PDF e não incorpora emendas de outra UF apenas por estar marcada. Nenhum agregado financeiro novo da multisseleção foi inventado.
- Lista, preparação compartilhada, prévia e PDF direto usam o mesmo normalizador/matcher. Contrato de filtro múltiplo vazio prevalece sobre foco legado e significa todos; identidades inválidas não são descartadas para produzir todos. Seleção única legada do relatório continua aceita. Códigos e visão operacional são deduplicados; recortes de exercício e demais filtros são preservados. Não houve alteração backend ou novo acesso a fontes.
- Verificados 105 testes frontend (mapa, interface SSR, modelo/cache e PDF), build frontend, documentação/links, lint dirigido e diff check aprovados. Casos sintéticos incluem homônimos em UFs diferentes, união estado+cidade, retirada de UF preservando cidades explícitas, normalização, identidade inválida, prioridade do filtro vazio e paridade de códigos/totais no relatório. Homônimos foram conferidos por testes automatizados, sem alegar esse caso na base HML. O browser prototype teve expectativas ajustadas, mas não foi executado nesta bateria.
- CUA pelo agente principal: Porto Velho isolado resultou em oito emendas; Porto Velho+Vilhena em dez; as duas cidades+Curitiba em onze. Marcar RO e PR inteiros com cidades redundantes manteve onze códigos e os mesmos valores/contagens do panorama do relatório. Foco em Curitiba, Voltar para PR e depois país preservou as marcações. Remover Vilhena resultou em nove; remover Curitiba deixou oito; busca global permitiu restaurar escolhas.
- Prévia das três cidades e download PDF real de 14 páginas confirmaram onze códigos exatos: 202643600002, 202643600003, 202643600004, 202643600005, 202643600006, 202643600007, 202643600008, 202643600009, 202643600011, 202643600012 e 202643600013. Emenda 010 não entrou nesse recorte; propostas de Guajará-Mirim/Colorado não apareceram na visão operacional selecionada. Prévia das UFs sobrepostas às cidades manteve exatamente os mesmos códigos e totais, sem duplicação. Captura da seleção múltipla preservada na área local de revisão.
- Vite e Functions preservados; nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Filtros avançados compartilhados e leitura coletiva salva

- Consulta e modal de exportação passam a usar o mesmo componente e predicado de filtragem avançada: anos/exercícios, tipos, órgãos, programas, seleção territorial múltipla e badges canônicas com qualquer/todas. O rascunho de exportação possui leitura própria de exercícios, preservando URL e seleção da consulta; prévia/PDF recebem o conjunto exato já filtrado. Facetas ausentes preservam escolhas e não alargam o recorte.
- Nova ação Callable `collectiveSnapshot` lê apenas `normalizedRows` da posição materializada autorizada, validando autoria/exercício/hash. Não executa o coletor financeiro legado nem escreve retratos financeiros. A consulta externa coletiva continua em botão explícito; não foi acionada nesta validação. Amount legado ambíguo não é convertido em pago/indicação. Logs operacionais registram a leitura salva, sem eventos HTTP inventados.
- Contexto parlamentar é revalidado antes de reutilizar retratos, com identidade opaca no escopo local. Cache legado sem identidade é recusado. Leituras pendentes de outro tenant/autoria não restauram entradas invalidadas; acompanhamento indisponível permanece desconhecido. Troca de escopo invalida rascunho/prévia/relatório e cancela download antes de criar arquivo; geração de PDF foi testada com cancelamento durante o carregamento/geração.
- Verificados 118 testes frontend (interface, mapa, PDF, cache e filtros/carregador), 52 backend (ACL/leitura coletiva, diagnóstico e projeções territoriais) e mais 11 regressões de escopo/cache/tipos coletivos/múltiplos exercícios. Builds frontend/backend, documentação/links e diff check passaram. Lint dirigido de componentes/modelos e novos handlers passou sem alertas; uma execução ampliada sobre o arquivo legado `amendments.ts` apontou três avisos preexistentes fora das mudanças desta tarefa. Testes incluem falha na segunda página, RP6 disponível e tipos coletivos ausentes no mesmo ano, histórico institucional `amount` ambíguo, zero explicitamente salvo, hash/ano/autoria divergentes, acompanhamento desconhecido com nenhum resultado conhecido e anos parcialmente indisponíveis, preservação de critério indisponível, cancelamento de PDF e invalidação de promessa/cache entre tenants.
- CUA inicial pelo agente principal: RP6 em 2026+2025 resultou em 22 emendas; RP6+RP7 em 2026 resultou em 20, sendo oito coletivas salvas, sem executar coleta externa. UO 36901 + programa 5119 + badge de conferência resultou nas emendas 007/013; combinação com acompanhamento em “todas” resultou em zero com os critérios preservados, e “qualquer” recuperou duas. Rascunho independente 2026+2025 com RP6+RP7 e sem os demais critérios apresentou 38 emendas e prévia correspondente. Fechar preservou as duas emendas da consulta e a URL de 2026. Marcas RO+PR+Porto Velho+Vilhena não duplicaram quatro registros do rascunho; “Usar filtros da consulta” recuperou exatamente 007/013 na prévia. Rótulos humanos foram conferidos sem IDs internos no relatório. Captura da prévia preservada fora do repositório. Esta rodada conferiu prévia HTML real, sem alegar novo download de PDF.
- Ajustes finais compartilham o vínculo oficial já existente LOA 2026 UO 36901 → órgão 36000 entre ficha e faceta, preservam UO distinta e recusam inferência em outro exercício/código; acompanhamento desconhecido não mostra contagem zero. Avisos de lacuna aparecem sempre no cabeçalho da prévia/PDF, inclusive com a seção Limites desmarcada; anos com apenas um tipo disponível não são descritos como inteiramente excluídos. Etapa de leitura coletiva e fonte unitária são reconhecidas na projeção sanitizada do diagnóstico.
- CUA final aprovada pelo agente principal: Saúde 36000 identificou quatro fichas, Saúde+Cultura cinco; programas 5118+5119 com badge de conferência identificaram quatro, e 5119 isolado preservou exatamente 007/013. A combinação de anos/tipos/UFs/municípios no relatório permaneceu independente da consulta. Parágrafo do dropdown no modal escuro teve contraste corrigido e conferido visualmente; captura final da exportação arquivada na área local de revisão.
- Download real `emendas-2026-2025-dark.pdf` confirmado, com sete páginas e exatamente os códigos 202643600007/202643600013. Texto extraído confirmou os filtros humanos efetivos de órgãos, programa, badge, territórios, anos e tipos, sem IDs internos. Página 1 foi renderizada com Poppler e conferida legível, com fundo escuro; não se afirma inspeção visual de todas as sete páginas nesta rodada. A consulta permaneceu com duas emendas/ano 2026 após o rascunho independente de 38 emendas e o recorte final de duas. O botão externo coletivo não foi acionado.
- Functions locais reiniciadas exclusivamente para carregar a versão compilada final; health OPTIONS 204 e Vite 200 conferidos. Nenhuma coleta financeira, sync, escrita financeira, envio, alteração de autenticação, commit, push ou deploy.

## 2026-11-29 — Filtros no topo, campos multiselect e PDF do recorte atual

- Um único bloco de filtragem avançada fica imediatamente após o banner e antes das ações superiores. Anos/exercícios, tipos, órgãos, programas, estados, municípios e badges usam campos multiselect buscáveis com chips removíveis dentro do campo, sem listas de checkboxes como controles principais. Busca ignora acentos; setas/Enter navegam e selecionam, Escape fecha opções e Backspace em campo vazio remove a última escolha. Seleções sem opção disponível continuam identificadas, sem alargar os critérios.
- Seletores legados de ano/tipo do topbar e bloco repetido na consulta foram retirados. O modal PDF mantém tema/seções e um resumo somente de leitura: usa `queryFilters` e exatamente `queryResult.rows`/`visible`, sem estado ou critérios independentes. Cache, validação de autoria/tenant, leitura de anos completos, desconhecidos e cancelamento seguro de download foram preservados.
- A seção Leitura territorial/Ranking de municípios e o eyebrow homônimo do mapa foram removidos. Mapa, marcações territoriais, detalhes municipal/estadual e as demais análises permanecem; a descrição de Análises agora menciona somente situações, comparações e cobertura. Nenhuma regra financeira ou backend foi alterada.
- Verificação: 119 testes frontend passaram (interface SSR, mapa, PDF, cache e filtros/carregador); build frontend, lint dirigido, documentação/links e diff check aprovados. Testes conferem bloco único após banner/antes topbar, ausência do ranking e seletores legados, sete comboboxes e chips removíveis sem checkboxes, além das regressões financeiras/territoriais e de segurança já protegidas. Não foi executado harness browser legado nem nova bateria backend, pois esta mudança é de apresentação e composição frontend.
- CUA pelo agente principal aprovou a posição dos filtros e a escolha de 2025 como chip. Modal de PDF mostrou 2026/2025 sem filtros próprios e a consulta foi restaurada para 2026 ao final. Não se afirma novo download de arquivo PDF nesta rodada. Vite e Functions foram mantidos ativos; nenhuma coleta, sync, escrita financeira, alteração de autenticação, envio, commit, push ou deploy.

## 2026-11-29 — Ranking em Análises e detalhes territoriais sem mapa

- Ranking de municípios restaurado exclusivamente em Análises, recolhido por padrão e com as mesmas métricas/projeção e universo RP6 dos exercícios selecionados. As demais análises permanecem.
- O bloco identificado pelo título “Distribuição das emendas no mapa”, em `app/amendments-map.tsx`, foi substituído por `AmendmentsTerritoryDetails`: removidos geometria/SVG geográfico, mapas nacional/municipal e carregamentos cartográficos/IBGE. O gráfico decorativo do banner não pertence a essa distribuição e não foi alterado.
- Detalhes municipal/estadual continuam usando os mesmos DTOs/helpers e quatro cards, sem mudar cálculo. O seletor explícito Território em foco abre UF/município por UF+nome publicado. Adicionar uma marca no multiselect abre o último território adicionado, sem apagar escolhas; trocar o foco e Voltar município → UF → país preservam a união que filtra listagem/PDF. Nenhuma soma de territórios múltiplos foi criada.
- Verificação: 120 testes frontend passaram, incluindo detalhes estadual/municipal, ausência de geometria/filtros duplicados no painel, foco entre municípios homônimos de RO/SC, preservação de marcações, ranking único dentro de Análises/recolhido, filtros e paridade territorial do PDF. Build frontend, lint dirigido, documentação/links e diff check passaram. Backend não alterado nem reiniciado.
- CUA pelo agente principal aprovou ranking recolhido em Análises e o painel Detalhamento territorial na Consulta, com opções de RO/Porto Velho e sem mapa. Não se afirma nova auditoria dos valores financeiros HML nem novo PDF baixado nesta rodada. Vite/Functions preservados; nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Simplificação dos critérios avançados

- Retirados Combinação de badges, Etapa da execução e Cobertura dos indicadores dos controles, contrato de filtro, estado do dashboard, predicado e rótulos do relatório. Esses critérios não eram persistidos em URL ou cache; não houve migração nem invalidação de retratos financeiros.
- Badges e situações permanece multiselect e combina qualquer badge selecionada. Correspondência conhecida prevalece; acompanhamento desconhecido continua desconhecido quando nenhuma badge conhecida satisfaz o recorte. Badges canônicas de cobertura/situação, pagamentos e demais filtros permanecem; metadados e memórias de cobertura financeira não foram removidos.
- Verificados 121 testes frontend, build, lint dirigido, documentação/links e diff check. Regressão confirma ausência dos controles/labels, ineficácia de campos legados removidos, OR entre badges, tracking desconhecido e filtro de pagamento positivo/zero preservado. CUA pelo agente principal confirmou os filtros expandidos com badges e Pagamentos, sem os três controles retirados.
- Backend não alterado nem reiniciado; serviços preservados. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Retirada do critério de pagamentos

- Pagamentos removido da filtragem avançada, do campo/default do modelo compartilhado, do estado do dashboard, do predicado e do resumo de critérios do modal/PDF. `onlyPaid` saiu do contrato de exportação e não produz metadado no HTML. O leitor de retratos continua solicitando o conjunto completo; o contrato backend usado por outros consumidores não foi alterado.
- Valores de Pago/repasse, zeros publicados, métricas, memórias, fontes, badges e demais filtros foram preservados. Não havia preferência de pagamento persistida em URL/cache da filtragem avançada, portanto não se invalidaram retratos financeiros.
- Verificados 122 testes frontend, build, lint dirigido, documentação/links e diff check. Regressões confirmam que propriedade legada de pagamento não exclui registro com pago zero nem gera rótulo de filtro no PDF; os valores financeiros permanecem intactos.
- Backend não alterado nem reiniciado; serviços preservados. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Rascunho de filtros com aplicação explícita

- Campos e busca editam rascunho local separado dos filtros aplicados. Aplicar fica abaixo de Limpar filtros avançados e transfere o recorte para a consulta; somente então anos/tipos atualizam URL, leituras autorizadas e foco decorrente de novas marcações. Lista, contagem, diagnóstico, ranking por exercícios e PDF continuam ligados ao recorte aplicado, sem leitura de novos exercícios por edição do rascunho.
- Limpar prepara somente o rascunho com seus anos selecionados e os demais padrões, sem alterar os resultados/PDF até Aplicar. Mensagens distinguem alterações não aplicadas de carregamento. Durante a leitura o botão aguarda, mas os campos continuam editáveis e edições subsequentes permanecem visíveis. A busca inicial de `?emenda=` é preservada.
- Rascunho usa cópia dos campos e vínculo ao usuário/tenant/autoria e à base de filtros aplicados. Outra navegação aplicada ou troca de escopo não reaproveita edição antiga. Navegação de foco/Voltar e as regras financeiras/cache permanecem preservadas; nenhuma soma territorial nova foi introduzida.
- Verificados 125 testes frontend, build, lint dirigido, documentação/links e diff check. Regressões incluem busca/ano/tipo/território pendentes sem alterar filtros/lista/PDF aplicados, Limpar sem mutar estado aplicado, cópia sem referências compartilhadas, invalidação de rascunho por outro escopo/navegação e apresentação/ordem dos botões com estados pendente/carregando. Backend não alterado nem reiniciado.
- CUA pelo agente principal: busca editada sem Aplicar manteve PDF com 12 emendas e busca “todas”; Aplicar executou a alteração. Limpar e aplicar novamente restauraram o estado de filtros aplicados. Esta rodada interativa não acrescenta afirmação de inspeção de rede para todos os tipos/anos; os efeitos de leitura continuam dependentes somente do estado aplicado. Serviços preservados; nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — Tabela de detalhamento no PDF

- Retiradas fichas/apêndice individualizado de propostas. Cada emenda mantém resumo e mini dashboard e recebe a Tabela de detalhamento, opção que substitui o rótulo Propostas. Linhas de propostas continuam somente quando pertencem à tabela canônica do site, junto de fundos, programações, planos, aplicações diretas e indicações.
- Montagem original extraída para `amendment-report-table-model.tsx` sem duplicar regras financeiras. Site mantém interações/paginação de 12; HTML/PDF usam a projeção completa de nove colunas, grupos, valores, rótulos e qualificadores relevantes. As métricas gerais não são recalculadas com as linhas operacionais. Detalhes já abertos podem ser reutilizados somente do cache exato autorizado, com ano/emenda validados e fontes/posições identificadas; não há nova consulta ou resolução cadastral no PDF.
- PDF direto em A4 paisagem, cabeçalhos repetidos, continuação de células extensas sem corte e tema incorporado em cada página. HTML usa as mesmas linhas. Agregados operacionais, fontes, lacunas e metodologia permanecem; ausência não vira zero nem pagamento confirmado.
- Otimização autorizada após espera observada no modal: exportação agrega sincronamente as posições completas já carregadas da consulta, pelo mesmo agregador de metadados, sem reler `unifiedSearch`/`collectiveSnapshot` ou reconstruir evidência ao abrir o PDF. Datas, métricas e lacunas são as da tela aplicada. Atualizar retrato permanece separado.
- Verificados 128 testes frontend, build, lint dirigido, documentação/links e diff check. Paridade das nove células foi comparada ao HTML do site; teste com 15 registros confirma inclusão além das 12 linhas da tela. Há regressões de isolamento do cache de detalhes, ano/emenda divergentes, conservação das métricas originais e agregação síncrona sem nova leitura. Backend não alterado nem reiniciado.
- Fixtures sintéticas claro/escuro geraram 18 páginas cada; stress de 20 registros/célula extensa gerou 26 páginas por tema. Extração confirmou início/fim integral da célula longa, último identificador e cabeçalhos de continuação. Páginas representativas foram renderizadas com Poppler e conferidas, sem alegar inspeção visual de todas as páginas das fixtures.
- CUA pelo agente principal confirmou a opção, a tabela real da emenda 003 com nove colunas/quatro linhas e ausência do apêndice. Download real de cinco páginas A4 paisagem foi confirmado; página 3 renderizada/inspecionada mostrou tema escuro legível e colunas completas, sem truncamento aparente. Extração confirmou ausência dos títulos do apêndice. A otimização de reaproveitar a posição carregada foi concluída após essa revisão e protegida por teste, sem nova alegação de download após ela.
- Serviços preservados; nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.

## 2026-11-29 — PDF sem comparação por emenda

- Removida Comparação por emenda da preparação/renderização do relatório: barras, legenda, escala e nota correspondentes não aparecem na prévia HTML nem no PDF direto. A comparação do site permanece intacta.
- Resumo agregado Propostas vigentes identificadas foi preservado. A opção Gráficos passou a Situações das propostas; o campo interno `charts` permanece por compatibilidade, contendo somente essa seção operacional. Resumo, mini dashboard, tabela completa, fontes e demais seções foram preservados.
- Verificados 129 testes frontend, build, lint dirigido, documentação/links e diff check. Regressão confirma ausência da comparação/barras/legenda e controle independente da situação operacional, sem retirar tabela e resumo.
- Fixtures sintéticas claro/escuro regeneradas com 16 páginas cada; extração pypdf de ambos confirmou ausência do título da comparação e presença de situações/tabela. Página 1 escura renderizada com Poppler e inspecionada: indicadores e agregado operacional legíveis, sem barras. Não se afirma novo download real nesta rodada.
- Backend não alterado nem reiniciado; serviços preservados. Nenhuma coleta, sync, escrita financeira, envio, commit, push ou deploy.
