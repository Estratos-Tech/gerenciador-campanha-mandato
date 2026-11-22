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

Requisitos: Node.js 22.13+ da linha 22, npm, Java 21 para integração e OpenSSL no `PATH` para os testes de certificados. No NixOS, usar `devenv shell`: essas ferramentas estão declaradas no `devenv.nix`. Também é possível executar cada comando com `devenv shell -- npm run NOME_DO_SCRIPT`.

```bash
npm run lint
npm run check:deploy
npm run check:docs
npm run test:unit
npm run test:integration
npm run test:ci-config
```

`test:unit` inclui os testes de configuração Firebase do frontend. `test:integration` compila o backend e executa os cinco arquivos de integração existentes no emulador Firestore, com `firebase.test.json` e projeto fictício `demo-campanha-bb`. `test:ci-config` testa geração de configuração de publicação e rejeição de destinos inconsistentes, sem autenticar ou publicar.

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
