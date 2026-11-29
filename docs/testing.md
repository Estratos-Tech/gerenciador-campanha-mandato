# Testes

## Objetivo

Os testes são parte da fonte de verdade porque protegem regras que não podem depender apenas de revisão visual ou memória operacional.

## Camadas

A apresentação B2 possui prévia isolada por `npm run dev:biblioteca-2`; entradas e limites ficam no [sistema visual](design-system.md). `npm run check:frontend` verifica as fontes React/Vite, componentes e fixtures sem redirecionar os tipos Firebase. `app/layout.tsx`, legado de outra entrada e fora do build publicado, é excluído dessa configuração; não se instala Next.js para uma migração da SPA. `npx tsc -p tsconfig.biblioteca-2.json` continua como checagem menor do catálogo e de suas dependências.

| Camada | Local | Finalidade |
| --- | --- | --- |
| Unidade frontend/compartilhada | `tests/` | períodos, estados, históricos, exportações e regras puras |
| Unidade backend | `functions/test/` | autorização, integrações, consolidação e transições |
| Integração com Firestore | `functions/test/` + emulador | regras, handlers e isolamento por tenant |
| Build/TypeScript | scripts npm | compatibilidade e empacotamento |
| Teste externo controlado | execução manual autorizada | contrato real com fonte externa |

## Comandos canônicos

Requisitos: Node.js 22.13+ da linha 22, npm, Java 21 para integração e OpenSSL no `PATH` para os testes de certificados. No NixOS, usar `devenv shell`: essas ferramentas estão declaradas no `devenv.nix`. Também é possível executar cada comando com `devenv shell -- npm run NOME_DO_SCRIPT`.

```bash
npm run lint
npm run check:deploy
npm run check:docs
npm run test:unit
npm run test:integration
npm run test:ci-config
```

`test:unit` inclui os testes de configuração Firebase do frontend. `test:integration` compila o backend e executa os arquivos de integração no emulador Firestore, incluindo entrega de alertas e materialização FNAS, com `firebase.test.json` e projeto fictício `demo-campanha-bb`. `test:ci-config` testa geração de configuração de publicação e rejeição de destinos inconsistentes, sem autenticar ou publicar.

`functions/test/alert-delivery-test.test.cjs` cobre autorização, registro da notificação de teste, aceite simulado por e-mail, leitura individual e repetição idempotente. `functions/test/whatsapp-assistant-handler.test.cjs` cobre os quatro templates de teste com resposta simulada da Meta. Nenhum desses testes envia mensagem real.

`node scripts/validate-local.mjs` continua disponível como validação agregada legada, mas repete parte dos testes/builds acima. Não é necessário executá-lo adicionalmente no workflow.

Testes específicos podem ser executados com `node --test`, depois da compilação do backend quando importarem `functions/lib`. O build Vite não substitui uma checagem TypeScript independente do frontend.

Consulte [CI/CD](ci-cd.md) para o fluxo de branches e ambientes e [Registro de validações](validation-log.md) para o resultado efetivamente obtido. A validação local de 2026-11-09 encontrou bloqueios nos testes de certificado legado e sincronização de emendas; eles não foram ignorados pelo workflow.

O seed fictício `npm run seed:dev` continua sendo a base isolada para testes comuns. Para smoke tests locais com estrutura próxima da produção, use o seed lean sanitizado descrito em [operations.md](operations.md); ele não substitui fixtures determinísticas nem autoriza conexão do frontend ao projeto real.

## Cenários mínimos por risco

### Multi-tenant e autorização

- perfil autorizado no próprio tenant;
- tentativa de outro tenant;
- usuário inativo;
- tenant pausado;
- líder fora da própria árvore;
- administrador com escopo territorial tentando acessar finanças.

### Financeiro

- despesa elegível e inelegível;
- duplicidade e idempotência;
- lote parcial com rejeições individuais;
- reconsulta sem reenvio indevido;
- cancelamento e comprovante;
- resposta bancária que não confirma pagamento.

### Fontes externas

- sucesso, resposta vazia, timeout, erro de autenticação e resposta parcial;
- paginação e limites;
- identificador ou autoria divergente;
- ausência de campos sem conversão indevida para zero;
- deduplicação entre fontes.

### Ensaio horário do DOU

Execute na pasta da branch do PR, no host de homologação, com Node.js 22.13+.

```bash
node scripts/dou-homologacao.mjs
```

O comando faz dois ciclos com uma hora entre os inícios. Usa a data de São Paulo em cada ciclo e mantém os IDs observados em memória para medir repetição. A saída é JSON por linha. Um índice com ausência explícita de extra aparece como `empty`. Erro de acesso ou formato aparece como `error` e falha na leitura de artigo aparece como `partial`. O processo sai com código 1 se observar falha ou se os ciclos terminarem sem uma amostra legível de cada modalidade.

Para um teste rápido com uma data histórica que publicou edições regulares e extras:

```bash
node scripts/dou-homologacao.mjs --once --date=2026-11-24
node --test tests/dou-homologacao.test.mjs
```

O script usa apenas HTTPS de leitura para o portal da Imprensa Nacional e grava o relatório na saída padrão. [Contrato e cobertura do ensaio](integrations.md#diário-oficial-da-união).

### Webhooks e filas

- assinatura/segredo inválido;
- evento repetido;
- evento de outro tenant ou lote;
- processamento parcial e repetição segura;
- destinatário sem consentimento ou configuração válida.

## Evidência e atualização

O número de testes aprovados é uma evidência datada, não uma propriedade permanente do módulo. Registre execuções relevantes em [validation-log.md](validation-log.md), informando data, ambiente, comando ou cenário e limitações.

Ao corrigir um defeito, acrescente primeiro ou junto um teste que reproduza a regressão. Ao mudar intencionalmente uma regra, atualize teste e documento canônico no mesmo conjunto de mudanças.

Os testes `functions/test/integration-credentials*.test.cjs` verificam origem HML, ausência e permissão, ausência de fallback, criptografia/AAD, isolamento e autorização bancária, rotação sem cache e proveniência sem valores secretos. As fixtures são geradas em memória, sem consultas ou gravações remotas. O teste de regras de `integrationCredentials` integra a suíte existente de Firestore isolado; ele não publica regras remotas.

A correção da revisão de credenciais acrescenta `functions/test/credentials-review-acceptance.test.cjs` (as sete reproduções convertidas em aceitação), `credentials-regressions.test.cjs` e fixtures isoladas em `helpers/credential-fixtures.cjs`. O navegador exercita o componente bancário real contra as callables compiladas com Firestore em memória: primeira gravação, reabertura, conflito, separação de ambientes e falha de leitura, sem escrita real. Os testes de fornecedor usam marcadores sintéticos e verificam respostas, logs e resumos persistidos; as caracterizações antigas que reproduzem defeitos não são evidência de aceitação.

`functions/test/credential-panel-contract.test.cjs` exercita gravação/leitura reais dos handlers de Emendas e Assistente com Firestore em memória, verificando caminhos existentes, máscaras sem plaintext, campos vazios que preservam valores e distinção de erros de chave/descriptografia/leitura. Os dados e as chaves são sintéticos, e qualquer HTTP externo é proibido nesse ensaio.

## Inicialização Compose FNS

`node --test tests/functions-compose-local.test.mjs` verifica falha fechada antes de adquirir identidade e limpeza da credencial temporária após erro do Compose. O smoke operacional exige frontend HTTP 200, preflight Functions 204, UI HTTP 200 e containers saudáveis; não executa negócio nem comprova consulta autenticada. Veja [Operação](operations.md#desenvolvimento-com-docker-compose).

## Hierarquia e filtros das emendas públicas

`tests/amendment-report-hierarchy.test.mjs` protege identidade antes do beneficiário, variantes, documentos separados, ausência/zero e labels do autocomplete. `tests/amendments-ui.test.mjs` verifica o botão nativo de detalhes e o modal/navegação existentes. Os testes de `amendment-program` e do handler protegem a compatibilidade do contrato existente. Os testes de hierarquia cobrem a derivação de opções da página, a combinação dos filtros locais e o descarte de localidades indevidas. O middleware Vite desses testes desativa watchers e WebSocket; não requer porta de aplicação.

A verificação visual usa bundle de fixture com a tela real e Callables em memória, servido ao navegador por interceptação de arquivos locais, sem iniciar serviços. Verifica teclado, modal/cache, variantes, filtros/vazios/limpeza, respostas atrasadas e temas claro/escuro em desktop/mobile. O registro datado aponta para os artefatos executados; esse ensaio não certifica Auth/Firebase remotos nem coleta pública live.

`node tests/amendment-report-dialog.browser.mjs` valida o `AmendmentsView` real com dados fictícios. Cobre fechamento durante carga, resposta tardia, retorno de foco, cache, descarte por tenant/ano/página e controles nativos e ARIA. Cobre também os quatro autocompletes em página mista e posterior, o estado sem correspondências, a limpeza local com pagamentos registrados já selecionados e o intervalo de datas. Para coletivas, testa separadamente os limites inicial e final com datas nulas ou ausentes. Confere a contagem exata de chamadas e os campos da Callable no HEAD. Confere a expansão de uma proposta FNS já recebida, sem nova consulta, em desktop e celular nos dois temas. As fixtures ficam em `tests/fixtures/amendment-report-dialog*.ts*`. Use `CHROME_BIN` e `PLAYWRIGHT_MODULE` para indicar instalações locais. O roteiro compila um bundle isolado, intercepta somente arquivos locais e grava o resultado em `.local/fns-visual-review-final/browser/`.


### Aceitação dos cards operacionais

`functions/test/amendments-materialized-read.test.cjs` verifica leitura do snapshot legado sem rede/escrita e isolamento de tenant/autor. `functions/test/amendment-financial-projection.test.cjs` protege custeio/investimento da emenda 012, ausência de indicação adicional na 006 e cancelamento de proposta com distribuição antiga. Os testes de Parcerias verificam paginação e identidades.

Após compilar as funções, execute `node tests/amendments-acceptance.browser.mjs` com Node 22 e Playwright disponível em `PLAYWRIGHT_MODULE`. Por padrão usa cenários fictícios identificados. `AMENDMENTS_REVIEW_SNAPSHOT` permite apontar um retrato local gerado pela ferramenta de reconciliação, sem gravar no Firebase. Capturas e resultado ficam em `.local/emendas-acceptance/visual/`. Verifica 1440/1024/390 px, ambos os temas, indicadores independentes de expansão, foco de limitações e overflow; capturas de situações fictícias permanecem identificadas, sem serem apresentadas como fatos do parlamentar.

O roteiro `tests/amendments-prototype.browser.mjs` valida também paginação, retorno à área e reutilização do cache. A navegação adicional para uma aplicação real é opcional, por `AMENDMENTS_LIVE_URL`; sem essa variável, todas as chamadas ficam isoladas na fixture.
