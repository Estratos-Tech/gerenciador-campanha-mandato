# Testes

## Objetivo

Os testes são parte da fonte de verdade porque protegem regras que não podem depender apenas de revisão visual ou memória operacional.

## Camadas

| Camada | Local | Finalidade |
| --- | --- | --- |
| Unidade frontend/compartilhada | `tests/` | períodos, estados, históricos, exportações e regras puras |
| Unidade backend | `functions/test/` | autorização, integrações, consolidação e transições |
| Integração com Firestore | `functions/test/` + emulador | regras, handlers e isolamento por tenant |
| Build/TypeScript | scripts npm | compatibilidade e empacotamento |
| Teste externo controlado | execução manual autorizada | contrato real com fonte externa |

## Comandos canônicos

Requisitos locais: Node.js 22.13+ da linha 22, npm e OpenSSL no `PATH` para os testes de certificados. No NixOS, usar `devenv shell`: essas ferramentas estão declaradas no `devenv.nix`. Java 21 pertence ao job de integração do CI, que usa Firestore efêmero separado da aplicação. Também é possível executar comandos com `devenv shell -- npm run NOME_DO_SCRIPT`.

```bash
npm run lint
npm run check:build
npm run check:docs
npm run test:unit
npm run test:ci-config
```

`test:unit` inclui os testes de configuração Firebase do frontend. `test:integration` compila o backend e executa os cinco arquivos de integração existentes no emulador Firestore, com `firebase.test.json` e projeto fictício `demo-campanha-bb`. `test:ci-config` testa geração de configuração de publicação e rejeição de destinos inconsistentes, sem autenticar ou publicar.

A integração carrega `functions/test/helpers/integration-network.cjs` antes dos arquivos de teste. Fetch, conexões TCP/TLS e resolução DNS não simulados são limitados a loopback/fixtures locais. Uma tentativa externa faz o arquivo falhar ao finalizar, mesmo quando o código captura a exceção; os logs incluem somente tipo de acesso e host, sem caminhos, query ou credenciais. Fetch nativo não segue redirecionamentos automáticos de fixtures; respostas com redirect devem ser simuladas explicitamente quando necessárias.

O mesmo preload define `METADATA_SERVER_DETECTION=none` antes de importar os SDKs Google, conforme a [configuração documentada do SDK GCP Metadata](https://github.com/googleapis/gcp-metadata#environment-variables). A descoberta automática do servidor GCP não é necessária no Firestore efêmero de testes e, sem essa configuração, produz tentativas de conexão externas mesmo quando todas as asserções dos handlers passam. A definição fica somente no ambiente de teste; não altera as credenciais, o runtime das Functions nem a aplicação. Acesso explícito ao IP/hostname de metadados continua bloqueado, inclusive quando sua exceção é capturada. As regressões usam a dependência real `gcp-metadata` sem iniciar Firebase ou consultar serviços externos.

Os adaptadores de coletivas, Câmara e Transferegov nos testes de emendas usam mocks restaurados ao finalizar cada cenário. Leitura de cache e cache miss também recusam invocação de adaptadores e contam tentativas capturadas. Os testes do próprio bloqueio de rede usam apenas servidores locais efêmeros, sem Firebase, seed ou porta 5173. Essa verificação não substitui a execução da suíte de handlers com Firestore no CI.

`check:build` usa configuração pública fictícia apenas para compilar frontend e Functions, sem consultar Firebase; o artefato não deve ser publicado. O build de publicação usa `check:deploy` com configuração explícita real do ambiente. Testes de configuração cobrem projeto, Auth, Storage, app/número, bloqueio de produção local, políticas de aprovação e isolamento de conta/provider/sites de deploy.

`check:deploy` verifica somente compilação; não é um gate de liberação. `tests/release-gate.test.mjs` testa o comando manual e a entrada de publicação do Actions com GitHub/Git/Firebase simulados. Casos positivos exigem evidência completa do SHA/branch/workflow e aprovação independente de produção. Casos negativos comprovam zero chamadas ao executor Firebase ou ao dispatcher: árvore suja, API indisponível, CI ausente/pendente/falho/parcial, checks de outro workflow/commit, etapas puladas, alteração do workflow, revisão inválida e divergência dos arquivos gerados. Fixtures de arquivos verificam hashes de compilados, regras, configuração e ambiente; não iniciam Firebase, emuladores ou seed.

Testes específicos podem ser executados com `node --test`, depois da compilação do backend quando importarem `functions/lib`. O build Vite não substitui uma checagem TypeScript independente do frontend.

Consulte [CI/CD](ci-cd.md) para o fluxo de branches e ambientes e [Registro de validações](validation-log.md) para o resultado efetivamente obtido. A validação local de 2026-11-09 encontrou bloqueios nos testes de certificado legado e sincronização de emendas; eles não foram ignorados pelo workflow.

O frontend local usa somente homologação remota, sem seed ou emuladores. Fixtures unitárias permanecem em memória. A suíte de integração usa Firestore efêmero e projeto fictício exclusivamente como ferramenta de testes no CI, sem credenciais ou dados reais. Não apontar testes destrutivos para homologação ou produção. Smoke autenticado exige conta apropriada e não deve executar pagamentos ou mensagens.

O snapshot remoto manual tem regressões em `tests/firestore-lean-snapshot.test.mjs`, incluídas automaticamente nos unitários. Usam transporte simulado e diretórios temporários: verificam isolamento de tenant/projeto, remoção de segredos e dados privados, reescrita de referências, seleção lean, mínimo de identidade Auth, conflito sem sobrescrita, resultado parcial por Auth ausente, retomada idempotente e ausência de retentativa após commit incerto. Não leem nem escrevem Firebase real. A operação autorizada e suas verificações de leitura posterior devem ser registradas separadamente no [Registro de validações](validation-log.md).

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

### Webhooks e filas

- assinatura/segredo inválido;
- evento repetido;
- evento de outro tenant ou lote;
- processamento parcial e repetição segura;
- destinatário sem consentimento ou configuração válida.

## Evidência e atualização

O número de testes aprovados é uma evidência datada, não uma propriedade permanente do módulo. Registre execuções relevantes em [validation-log.md](validation-log.md), informando data, ambiente, comando ou cenário e limitações.

Ao corrigir um defeito, acrescente primeiro ou junto um teste que reproduza a regressão. Ao mudar intencionalmente uma regra, atualize teste e documento canônico no mesmo conjunto de mudanças.
