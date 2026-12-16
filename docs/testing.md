# Testes

## Objetivo

Os testes são parte da fonte de verdade porque protegem regras que não podem depender apenas de revisão visual ou memória operacional.

## Camadas

| Camada                         | Local                        | Finalidade                                                |
| ------------------------------ | ---------------------------- | --------------------------------------------------------- |
| Ferramentas do backend        | `tests/` e `scripts/`        | configuração, provisionamento e validação de deploy |
| Unidade backend                | `functions/test/`            | autorização, integrações, consolidação e transições       |
| Integração com Firestore       | `functions/test/` + emulador | regras, handlers e isolamento por tenant                  |
| Build/TypeScript               | scripts npm                  | compatibilidade e empacotamento                           |
| Teste externo controlado       | execução manual autorizada   | contrato real com fonte externa                           |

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

`test:unit` inclui os testes do backend e das ferramentas operacionais; usa o mesmo preload de bloqueio de rede externa, concorrência de dois arquivos e limite de cinco minutos por arquivo para impedir espera indefinida, acomodando os cenários que mantêm o throttling de fonte oficial. `test:integration` compila o backend e usa [integration-suite.mjs](../scripts/integration-suite.mjs): mantém os nove arquivos legados e descobre todos os arquivos `*.integration.cjs`, incluindo C02–C09. Executa Auth (9099) e Firestore (8180) emulados em `demo-campanha-bb`, e Firestore de governança em `demo-mandato-governance`/8288. Todos os serviços escutam em loopback. Cada arquivo de governança começa com banco sintético limpo. A suíte C10 do catálogo de faturamento também começa em banco limpo, no emulador principal, para isolar as fixtures de contratos parciais dos testes financeiros. A limpeza recusa qualquer outro projeto, porta ou destino; o preload impede rede externa nos testes. Não apontar esse comando para emulador já em uso. `test:ci-config` testa geração de configuração de publicação e rejeição de destinos inconsistentes, sem autenticar ou publicar.

`functions/test/alert-delivery-test.test.cjs` e `functions/test/whatsapp-assistant-handler.test.cjs` verificam autorização e entrega simulada por e-mail e WhatsApp. Execute testes individuais com `node --test` após compilar as Functions quando os testes importarem `functions/lib`.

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

Os testes `functions/test/integration-credentials*.test.cjs` verificam origem HML, ausência e permissão, ausência de fallback, criptografia/AAD, isolamento e autorização bancária, rotação sem cache e proveniência sem valores secretos. `tests/provision-smtp-hml.test.mjs` valida que o envelope gerado pelo provisionador pode ser aberto pelo leitor real, sem consultar serviços remotos. As fixtures são geradas em memória, sem consultas ou gravações remotas. O teste de regras de `integrationCredentials` integra a suíte existente de Firestore isolado; ele não publica regras remotas.

A correção da revisão de credenciais acrescenta `functions/test/credentials-review-acceptance.test.cjs` (as sete reproduções convertidas em aceitação), `credentials-regressions.test.cjs` e fixtures isoladas em `helpers/credential-fixtures.cjs`. O navegador exercita o componente bancário real contra as callables compiladas com Firestore em memória: primeira gravação, reabertura, conflito, separação de ambientes e falha de leitura, sem escrita real. Os testes de fornecedor usam marcadores sintéticos e verificam respostas, logs e resumos persistidos; as caracterizações antigas que reproduzem defeitos não são evidência de aceitação.

`functions/test/credential-panel-contract.test.cjs` exercita gravação/leitura reais dos handlers de Emendas e Assistente com Firestore em memória, verificando caminhos existentes, máscaras sem plaintext, campos vazios que preservam valores e distinção de erros de chave/descriptografia/leitura. Os dados e as chaves são sintéticos, e qualquer HTTP externo é proibido nesse ensaio.

## Inicialização Compose

`node --test tests/functions-compose-local.test.mjs` cobre a validação do destino e a limpeza da credencial temporária. O smoke operacional confere Functions e Emulator UI em loopback. [Operação](operations.md#desenvolvimento-com-docker-compose)

## Contrato de entrada Mandato Prime

Após compilar as Functions, `node --test functions/test/mandato-access.test.cjs` verifica o resolvedor local com leitores em memória, incluindo falhas de identidade, vínculo, tenant, escopo e tentativas de elevação. Não executa Auth/Firestore reais nem E2E do navegador. Estados e critérios para a futura integração frontend estão no [contrato v1](specs/mandato-prime-access-contract.md#verificação-mínima).

`node --test functions/test/mandato-policy.test.cjs functions/test/mandato-access.test.cjs`, após o build das Functions, verifica catálogo/união de permissões C02, limites de delegação, vínculo de gabinete, revisão e planejamento de atribuição. A proteção transacional contra concorrência ainda depende da futura Callable; os testes locais não simulam implantação ou revogação de sessão real.

## Validação local da integração transacional C02

Após o build das Functions, esta verificação cobre C01, núcleo C02 e o serviço com double transacional, sem executar suites frontend:

```bash
npm --prefix functions run build
node --test functions/test/mandato-access.test.cjs functions/test/mandato-policy.test.cjs functions/test/mandato-team.test.cjs
```

O adaptador transacional também pode ser verificado em Firestore isolado, sem Auth real nem Callable implantada:

```bash
./node_modules/.bin/firebase emulators:exec --only firestore --config firebase.governance.test.json --project demo-mandato-governance 'GCLOUD_PROJECT=demo-mandato-governance node --require ./functions/test/helpers/integration-network.cjs --test functions/test/mandato-team.integration.cjs'
```

A configuração usa Firestore loopback na porta 8288 e projeto demo; o preload bloqueia rede externa no processo de teste. O roteiro recusa projeto diferente ou host fora de loopback. As fixtures criam usuários/tenants/guards apenas no banco emulado. Verifica repetição concorrente com um efeito/recibo/auditoria, remoção mútua preservando um gestor, isolamento por gabinete, papéis e estados inadequados, tentativas de autoatribuição/elevação, conflito de idempotência e revogação antes da repetição. Testa negação de leitura/escrita/exclusão direta do guard, recibos e auditoria para perfil de plataforma. Não inicia Functions, Auth, envio de convite, HML ou produção. Resultado de emulador não prova integração real; liberação depende dos gates e da migração descritos no [C02](specs/mandato-prime-governance-contract.md#integração-local--atribuição-transacional).

A continuação de `inspectOperation` no serviço de equipe usa os mesmos comandos acima: testa leitura do recibo próprio com DTO mínimo, retorno `unknown` sem confirmação, isolamento entre gestores, revogação e nenhuma escrita/revisão adicional. `unknown` não autoriza reenviar uma mutação. A consulta continua local, desabilitada na fronteira por padrão e sem Callable registrada; não é a consulta de provisionamento global proposta no C02.

A leitura local `listAssignableProfiles` é coberta pelos mesmos roteiros. Verifica DTO mínimo do catálogo finito, grants conhecidos, delegação limitada ao conjunto do ator, negação de plataforma sem grant local, payload estrito, estados/gates, cópias editadas do DTO e revogação entre listagem e atribuição. Não executa escrita ou enumeração da equipe. Para exibir os 25 cenários individuais do arquivo de equipe, também pode executar `node functions/test/mandato-team.test.cjs` após o build.

## Isolamento local do endpoint legado de equipe

Após compilar as Functions, `node functions/test/legacy-staff-access.test.cjs` executa sete cenários dos guards com leitores em memória. Para executar a Callable legada localmente contra Firestore emulado, junto às regressões C02:

```bash
npm --prefix functions run build
./node_modules/.bin/firebase emulators:exec --only firestore --config firebase.governance.test.json --project demo-mandato-governance 'GCLOUD_PROJECT=demo-mandato-governance node --require ./functions/test/helpers/integration-network.cjs --test functions/test/legacy-staff.integration.cjs functions/test/mandato-team.integration.cjs'
```

`legacy-staff.integration.cjs` chama `createStaff.run` com sessão simulada e banco emulado. Os métodos de Firebase Auth são substituídos por fixtures; efeitos não esperados falham o teste. Verifica alteração própria, tenant ausente/inativo, ator inativo/perfil inadequado, source/owner de outro tenant, perfil já gerido por C02, tentativa de criação full por admin territorial, source já vinculada, convite indevido, exclusão limitada ao tenant e UID de proprietário com 128 caracteres sem truncamento. Também verifica revalidação após preflight, duas exclusões concorrentes, limite de 451 pessoas sem gravação parcial e falha Auth simulada após commit sanitizada. Não cria ou modifica contas reais. O roteiro conjunto tem 48 cenários (quarenta do legado, oito C02), incluindo criação de source existente/nova, disputa de vínculo e compensação Auth simulada, proteção de perfil já existente e revalidação após a criação Auth.

O emulador não comprova índices remotos, transporte Callable implantado, integração Auth real ou eliminação de todas as corridas dos demais writers/etapas Auth. As etapas Firestore de exclusão/criação têm cobertura de concorrência; atualização de liderança também confirma o banco em transação, preservando a etapa Auth anterior. Compensação e resultados incertos de Auth/commit não possuem recuperação durável implementada. Não executar fixture em HML/produção. A mudança e seus limites estão no [contrato de governança](specs/mandato-prime-governance-contract.md#correção-local-da-fronteira-legada-de-equipe).

O controle de compensação adiciona falhas injetadas antes/depois do commit, claim de UID sem perfil, erro na observação e limpeza Auth que falha/retorna conta ausente. Verifica ausência de exclusão Auth automática em resultado incerto e sanitização de STAFF_CREATE_OUTCOME_UNCERTAIN/STAFF_AUTH_CLEANUP_PENDING. Não simula uma operação durável completa ou prova falha real de provedor.

O convite legado também é verificado com conta Auth nova/existente, revogação após preflight, dois convites concorrentes e erro injetado antes/depois do commit. Confirma uma única vinculação e preserva Auth em resultado incerto, com auditoria nova sem email bruto. A última execução usou `--test-reporter=spec` para saída compacta; isso não altera os cenários do comando acima. Não equivale a convite C02 com token/aceite ou envio real.

A atualização legada acrescenta verificação de estado/ownership após preflight, duas atualizações concorrentes sem Auth, UID e ordem de email preservados, falha Auth antes do banco, mudanças posteriores ao Auth e erro de transporte antes/depois do commit. A revisão comparada é a do snapshot do servidor, não de formulário antigo na interface; CPF e efeitos Auth não ganharam atomicidade conjunta. STAFF_UPDATE_OUTCOME_UNCERTAIN não autoriza rollback ou reenvio automático.

O mesmo roteiro chama `provisionTenantAdmin.run` com Auth simulado para verificar criação e atualização durante onboarding, negações antes da mutação Auth, revalidação após Auth, concorrência sobre o responsável do gabinete e perda da resposta depois do commit.

## Inicialização legada da plataforma

A suíte de bootstrap precisa executar primeiro em uma instância nova do emulador porque testa uma base de perfis vazia. As suítes de bootstrap e isolamento histórico executam antes das regressões de equipe e usam dados sintéticos.

```bash
npm --prefix functions run build
./node_modules/.bin/firebase emulators:exec --only firestore --config firebase.governance.test.json --project demo-mandato-governance 'export GCLOUD_PROJECT=demo-mandato-governance && node --require ./functions/test/helpers/integration-network.cjs --test --test-reporter=spec functions/test/legacy-platform-bootstrap.integration.cjs && node --require ./functions/test/helpers/integration-network.cjs --test --test-reporter=spec functions/test/legacy-tenant-isolation.integration.cjs && node --require ./functions/test/helpers/integration-network.cjs --test --test-reporter=spec functions/test/legacy-staff.integration.cjs functions/test/mandato-team.integration.cjs'
```

A suíte valida criação atômica e concorrente, repetição sem efeitos, reconhecimento de um perfil anterior, bloqueio de reativação e de recriação após remoção. Também testa a negação na Callable com identidade simulada e a privacidade do marcador pelas regras Firestore.

A suíte de isolamento verifica autorização, preservação de perfis e configurações, cópia financeira compatível, paginação com vínculo alterado e interrupção por revogação seguida de repetição no banco emulado.

## Listagem local da plataforma C02

Após o build das Functions, execute em uma instância nova do emulador:

```bash
./node_modules/.bin/firebase emulators:exec --only firestore --config firebase.governance.test.json --project demo-mandato-governance 'GCLOUD_PROJECT=demo-mandato-governance node --require ./functions/test/helpers/integration-network.cjs --test --test-reporter=spec functions/test/mandato-platform.integration.cjs'
```

A suíte testa a projeção dos três estados, revisões legadas, paginação, adulteração e reutilização de cursor, mudança de estado da âncora, revogação e validação do contrato. A própria suíte gera uma chave temporária e usa perfis sintéticos. A cobertura é do serviço interno com Firestore emulado.

## Consulta individual de equipe C02

Após o build, o roteiro de Firestore emulado pode executar somente `functions/test/mandato-team.integration.cjs` com o preload de rede local documentado acima. Os três casos de consulta individual verificam a resposta mínima para membro ativo e inativo, equivalência das negativas e revogação do gestor. O arquivo local `mandato-team.test.cjs` também confere que o serviço desativado e parâmetros inválidos são recusados antes de iniciar a transação.

## Listagem paginada de equipe C02

Execute `functions/test/mandato-team.integration.cjs` com o roteiro Firestore emulado. Os casos de `listMembers` verificam projeção, isolamento por gabinete, filtro de ativos, duas páginas, exclusão de legados, revogação e validação de cursor por operador, ação, gabinete, filtro e âncora. Execute também `functions/test/mandato-platform.integration.cjs` para regredir o assinador compartilhado. As chaves de teste são geradas localmente para cada suíte.

## Convites de ativação, onboarding e saúde das integrações

Execute `mandato-platform.integration.cjs` e `mandato-activation.integration.cjs` em sequência na instância demo do roteiro anterior. O catálogo de plataforma enumera todos os tenants do projeto. Execuções paralelas compartilham registros sintéticos e mudam a página esperada. A suíte de ativação cobre emissão, inspeção, reemissão, revogação, aceite com identidade verificada, rascunho e conclusão de onboarding com gestor/guard preparados e negação de acesso direto às coleções privadas. `mandato-team.integration.cjs` verifica também inativação, reativação, recibos e a preservação do último gestor.

Após compilar as Functions, `node functions/test/mandato-integration-health.test.cjs` verifica preservação de sucesso e publicação, datas, escopo e separação entre GraphQL e SOAP. Execute `functions/test/mandato-integration-health.integration.cjs` no roteiro Firestore emulado. A suíte confere autorização e revogação, revisão da configuração, ausência de escrita na consulta e exclusão de evidência fora do recorte confirmado. Os testes usam dados sintéticos.

Para o teste de conexão C03, a mesma suíte emulada usa envelopes sintéticos e um provedor substituto. Os cenários cobrem a reserva por gabinete, revisão concorrente, revogação, rejeição de envelope de outro gabinete e preservação da saúde da coleta. `functions/test/siop-auth.test.cjs` verifica a consulta GraphQL com respostas HTTP simuladas, incluindo lista vazia, erros GraphQL e retorno de outra autoria ou exercício.

Os testes de gravação C03 no emulador cobrem cadastro inicial, ativação explícita do complemento, troca e remoção de métodos, proteção das demais credenciais, atomicidade da auditoria, disputa pela revisão e falha de descriptografia. A suíte exercita o registro da Callable com o parâmetro de ativação ligado e desligado.

## Anotações do acompanhamento C04

Após compilar as Functions, execute `functions/test/amendments-tracking-handler.test.cjs` no Firestore de `firebase.test.json` com o projeto `demo-campanha-bb` e o preload de rede local. A suíte verifica que uma única anotação persiste quando autor e texto coincidem e que repetir o ID com outro operador ou conteúdo retorna conflito. Ela confere também a preservação da nota original e da situação financeira publicada.

A mesma suíte verifica edição e movimentação concorrentes com a mesma revisão, documentos legados, validação de `expectedRevision`, mudanças de estado do acompanhamento e independência das notas. Uma leitura anterior ao encerramento e à retomada fica obsoleta mesmo quando a etapa final coincide com a inicial.

Os cenários de histórico verificam o evento da operação vencedora, o cancelamento da mutação quando o evento falha, escopo por gabinete e autoria, leitura após encerramento, paginação estável com nova revisão e bloqueio de acesso direto no Firestore.

Os cenários de `dossierTracking` verificam revalidação administrativa, autoria materializada, ausência de acesso a outro gabinete, consulta local sem chamada ao catálogo e paginação das duas prévias. A suíte compara a revisão dos registros oficiais antes e depois da leitura interna e confere a disponibilidade do histórico após encerramento.

A suíte de acompanhamento altera perfil, vínculo, escopo administrativo, estado do gabinete e identidade parlamentar entre a autorização inicial e a gravação. Ela verifica a negativa antes de qualquer alteração no registro, no histórico ou nas notas, incluindo a repetição de uma nota existente.

Os cenários de recibos de acompanhamento enviam `operationId` com revisão esperada e verificam repetição concorrente, recuperação após alterações posteriores, conflito entre solicitações e operadores e negativa após revogação. Uma falha ao gravar o histórico deve cancelar também o recibo e a mudança.

Os cenários de leitura paginada verificam revogação e mudança de identidade após a resolução da autoria, tanto na primeira página quanto nas continuações de notas e histórico. Uma página de notas com timestamps iguais e uma nota posterior confere ausência de duplicação na continuação e ausência de escrita durante a consulta.

A listagem `trackedPage` usa 25 acompanhamentos sintéticos para verificar duas páginas, isolamento por exercício, autoria e estado, projeção de registros legados e retrato ausente. A suíte testa também cursor inválido, âncora encerrada, revogação e troca da identidade antes da continuação.

Os cenários de `trackedSummary` comparam as contagens das etapas com as duas páginas do mesmo recorte. Eles verificam registros legados, alteração de estado ativo, conjunto vazio e negativas de autorização e autoria.

Os cenários de `trackedOperation` verificam recuperação da revisão original após alterações posteriores, privacidade entre operadores, recibos anteriores sem vínculo de titularidade, ausência de escrita durante a consulta e bloqueio após revogação ou troca de identidade.

## Resumo executivo C05

Após o build das Functions, `functions/test/mandato-budget-summary.test.cjs` verifica centavos, zero conhecido, ajustes, lacunas, conflitos, unicidade e recorte. A suíte usa também a projeção financeira real para conferir a composição do total pago. `functions/test/amendments-auth-handler.test.cjs` verifica o agregado pela busca materializada no roteiro Firestore emulado.

A classificação C05 testa cinco faixas exclusivas, soma das contagens, sobreposição entre conflito e pagamento, ausência de evidência, cobertura parcial, zero confirmado e conflitos da própria emenda. A integração verifica que a busca materializada retorna a classificação do mesmo conjunto do resumo.

Os testes do funil verificam razões sobre populações comparáveis, ausência de cobertura, base zero e taxas acima de 100%. `whatsapp-budget-executive.test.cjs` e `whatsapp-query.test.cjs` verificam intenção, filtros aceitos e resposta determinística. O cenário “resumo executivo C05” de `whatsapp-assistant-handler.test.cjs` usa Firestore emulado e Auth simulado para conferir dados públicos sem envelope, taxa calculada, autorização e autoria.

A seleção de múltiplos exercícios verifica listas, intervalos, contexto e seleção automática dos anos materializados. O consolidado é testado com bases anuais diferentes para distinguir a razão entre somas da média de taxas, além de preservar a cobertura parcial quando um ano solicitado estiver indisponível.

A resposta longa é testada com 18 exercícios. Todas as páginas precisam caber na mensagem, repetir os avisos e cobrir cada exercício uma vez. O TXT precisa conter o recorte completo. A integração do assistente verifica a continuação por “mais” sobre a mesma seleção e as lacunas nos dois trechos da resposta.

Os comparativos entre exercícios verificam ordem cronológica, seleção de anos não consecutivos, centavos, crescimento acima de 100%, queda, ajustes, base zero ou negativa, cobertura incompleta, conflito e precisão segura. Um par completo continua calculável quando outro ano solicitado está ausente. A integração executiva confere os valores da variação do pago nos retratos materializados e a indisponibilidade após falha de um exercício. O texto precisa identificar valores nominais e explicar percentuais indisponíveis, inclusive nas páginas da conversa.

`functions/test/mandato-budget-territory.test.cjs` exercita o agregado por UF com as projeções financeiras e territoriais canônicas. Confere cópias, centavos, zero, ajustes, várias UFs por emenda, registros somente estaduais, ausência de projeção, conflitos geográficos, OB compartilhada, múltiplos exercícios e precisão segura. O cenário “resumo territorial C05” de `amendments-auth-handler.test.cjs` verifica o mesmo agregado em duas páginas de 21 emendas, filtro de pagas, isolamento, troca de autoria e revogação. Use o roteiro Firestore emulado já documentado para essa suíte.

A consulta territorial do assistente é coberta em `whatsapp-budget-executive.test.cjs` e `whatsapp-query.test.cjs`: nomes e siglas estaduais, continuação por exercício/UF, troca para execução, rejeição de filtros incompatíveis, parcelas negativas e zero conhecido, conflitos, ausência de projeção, paginação de 27 UFs e posições anuais. O cenário executivo emulado também executa o processamento real do job com provedores simulados: resposta territorial, TXT com dois exercícios e orientação para seleção de várias UFs. Qualquer chamada não simulada ao modelo ou transporte externo falha o teste.

`mandato-budget-dimensions.test.cjs` verifica parcelas municipais derivadas das decisões estaduais, cópias, geografia ambígua, conflito com outra parcela conhecida, ajustes, centavos, homônimos qualificados e múltiplos exercícios. Os testes de órgãos verificam integridade e UOs dos 18 catálogos anuais, atribuição de memória financeira, valores globais sem rateio, ausência de classificação, códigos por exercício e classificação duplicada com órgãos divergentes. A suíte do assistente cobre intenção, validação e apresentação dessas dimensões.

`amendments-house-position.test.cjs` verifica universo completo com correspondência positiva e unívoca à Câmara, autores externos excluídos, empates, médias sem cotas dos pares, cenário identificado e precisão/recorte do CSV. A integração “benchmark C05” confere cota exclusivamente RP6, indisponibilidade com fonte parcial e revogação ou troca de identidade durante a operação. O cenário executivo emulado inclui processamento real do job para respostas municipais e por órgão, com transportes simulados.

## Legislativo C06

`functions/test/mandato-legislative.integration.cjs` usa o roteiro Firestore emulado com o preload de bloqueio de rede externa. A suíte verifica gravação concorrente idempotente, histórico imutável, revisão conflitante, recibo privado, grants sem bypass de plataforma, tenant isolado, referências de pesquisa do próprio gabinete e paginação. Nos monitores, cobre linha de base por fonte, resultados parciais, alterações A→B→A, cap de 100 registros, paginação de eventos, consulta concorrente, revogação, troca de configuração e fencing após lease expirado. A Callable permanece desativada em produção; os testes habilitam somente a função de serviço em memória.

O C06 inclui regressões de fila agendada e produção oficial: enfileiramento concorrente, repetição após conclusão, operador revogado/transferido, tentativas limitadas e falha parcial. `mandato-legislative-production.test.cjs` valida os parâmetros publicados nas APIs e a impossibilidade de substituir relatoria indisponível por autoria. As integrações conferem cache, revalidação, identidade alterada e ausência de detalhe. `legislative-http.test.cjs` verifica preservação da captura UTF-8/BOM e cancelamento de stream acima do limite.

## PDF factual C09

Depois de compilar as Functions, `node functions/test/mandato-brief-pdf.test.cjs` verifica fonte incorporada, acentos, valores com sinal, referências, documento longo sem perda de parágrafos, paginação e limites. `mandato-briefs.integration.cjs` acrescenta exportação real do PDF e revogação durante renderização em Firestore emulado, com bloqueio de rede externa. O contrato está no [C09](specs/mandato-prime-briefs-contract.md#exportação-pdf-local).

A fixture `functions/test/fixtures/mandato-brief-pdf.cjs` contém somente dados sintéticos para renderização/revisão visual. Extração textual não substitui inspeção: gerar o PDF com `renderMandatoBriefPdf`, rasterizar com Poppler compatível e conferir todas as páginas, acentos, rodapés e referências. Intermediários ficam em `tmp/pdfs/`, ignorado pelo Git. Não usar dados reais de gabinete nessa fixture.

## Complementos C02/C07 e processamento C09

As suítes `mandato-self.integration.cjs`, `mandato-political-relations.integration.cjs`, `mandato-brief-exports.integration.cjs` e `mandato-coach.integration.cjs` usam somente Firestore loopback em projeto demo. Aplicar o preload `functions/test/helpers/integration-network.cjs`: IA, upload e assinatura devem ser substituídos por fixtures; qualquer rede externa inesperada invalida a execução. Contratos e limites: [C02](specs/mandato-prime-governance-contract.md), [C07](specs/mandato-prime-political-contract.md) e [C09](specs/mandato-prime-briefs-contract.md).

Os cenários incluem concorrência/recibos, versões e raiz, referência sem expansão de acesso, preservação de campos de autoridade legados, fila/backoff/retomada, bloqueio após cancelamento/revogação, validade e bucket, contexto mínimo enviado ao modelo, saída por IDs autorizados e invalidação do retrato alterado. `mandato-private-rules.integration.cjs` usa o SDK cliente para conferir negação direta inclusive a anônimo/plataforma. Nenhuma suíte comprova transporte Callable, IAM/Storage, fonte oficial ou modelo reais.

O teste de PDF inclui background com mais de 80 páginas, marcador final preservado e limite máximo de 240 páginas, além dos limites interativos. Retenção/lifecycle dos artefatos privados continuam uma verificação operacional distinta da validade de download.

## Captação e pesquisas operacionais

`mandato-intake.integration.cjs` verifica origem/escopo próprios, repetição concorrente, consentimentos, retirada e revogação por canal com a feature desativada, cotas, rotação e ausência de efeitos nos cadastros legados. `mandato-event-surveys.integration.cjs` integra a inscrição real C08 no emulador e verifica consentimento específico, resposta única, estatísticas/retirada, configuração versionada, revogação, limites e scopes. Não usam transportes/modelos reais. As coleções/índices também entram em `mandato-private-rules.integration.cjs`.

`tests/integration-suite.test.mjs` confere descoberta de todos os arquivos e recusa de limpeza fora dos projetos demo/portas loopback fixados. O comando padrão de integração usado no CI inclui essas suítes, com governança isolada por arquivo. A mesma execução não comprova App Check, credencial implantada, QR visual ou homologação externa.

## Backend C02 v2

`mandato-team-v2.integration.cjs` verifica perfil/nome/revisão, repetição canônica, disputa de nome/arquivo/atribuição, delegação de diferenças, sistema/perfil próprio, último gestor, cursor por ator/filtro/geração, navegação disponível, recibo histórico, corrupção e convivência com v1. `mandato-migration-v2.integration.cjs` verifica preparação completa sem alteração da origem, inventário/revisões/contadores, provisionamento explícito e limite de autoridade. Entram na descoberta do comando padrão `test:integration`, em `demo-campanha-bb`. Aplicar o preload de bloqueio de rede externa. Regras privadas incluem planos, perfis e recibos v2. Não são migração aplicada, adapter de frontend ou homologação App Check/Callable.

`mandato-operational-v2.integration.cjs` usa perfis personalizados reais no Firestore emulado e operações C02 para mudar grants sem alterar a revisão do membro. Cobre contexto forjado, versões/vínculo inconsistentes, C03, preferências próprias, minutas C06, raiz/projeção C07, revogação do emissor C08, relatório tardio e cancelamento de job C09, leitura/escrita separadas e troca de identidade C04, dispatcher Callable, interseção de módulos/grants WhatsApp, barreira legada, link público de grupo com corte de versão e SDK v1/v2. Falha de infraestrutura antes do envio não é tratada como revogação: e-mail é adiado sem envio e WhatsApp propaga a falha de leitura. Usa leitores/artefatos sintéticos, sem modelo, transporte ou fonte externa real.

`mandato-membership-v2.integration.cjs` cobre convites/recibos, identidade verificada, concorrência, UID ocupado, revisões, reemissão, chave/expiração/revogação, delegação, estado e último gestor real. `mandato-cutover-v2.integration.cjs` cobre fechamento, páginas, retomada concorrente, rollback parcial/completo, corrupção/divergência e recusa de execução remota. `mandato-onboarding-lifecycle.integration.cjs` integra ativação, primeiro gestor, onboarding, preparação/corte v2 e aceite de membro em um único fluxo no Firestore emulado; Auth é uma identidade de requisição sintética, sem chamadas a provedor real.

`mandato-closure.integration.cjs` verifica cadastro C07 sem Auth, raiz e idempotência; marcação C04 individual/em lote com revogação antes do commit; proteção do provisionamento legado antes de Auth; e recusa de conexão Instagram migrada antes de chamar o provedor. O build completo usa `npm run check:build` com configuração pública de compilação, sem credencial real.

O [ADR 048](adr/ADR-048-desativacao-app-check.md) retira App Check do transporte. `functions/test/mandato-no-app-check.test.cjs` inspeciona as opções de todas as Callables exportadas; o build Next.js e os cenários Playwright de IAM e ativação verificam que o navegador não precisa de atestação. Essas verificações locais não substituem o E2E autenticado com Functions publicadas.

## Login, convite e onboarding com Auth local

[mandato-auth-lifecycle.integration.cjs](../functions/test/mandato-auth-lifecycle.integration.cjs) integra o SDK cliente de Firebase Auth ao serviço Auth emulado, aos handlers reais C01/C02 e ao núcleo `mandato-session` usado pelo frontend. É descoberto automaticamente pelo roteiro de integração. Antes de inicializar Admin/cliente, exige projeto `demo-campanha-bb`, Firestore `127.0.0.1:8180` e Auth `127.0.0.1:9099`; não há fallback remoto.

O caso cobre cadastro sem privilégio de aplicação, bloqueio de aceite sem e-mail verificado, vínculo por convite, primeiro gestor, restrição de onboarding, conclusão sem obrigar o convite opcional de assessor, corte local v2, logout/login, assessor restrito e perfil temporário somente de leitura. A verificação do e-mail é controlada pelo Admin SDK no Auth emulado, sem envio de e-mail ou contato real. A revogação altera exclusivamente o perfil temporário do assessor: conserva o documento do membro, o token/sessão Auth e o perfil de sistema do gestor, aumenta `policyRevision` e impede nova leitura de Equipe.

Comando direcionado, após compilar as Functions:

```bash
npm --prefix functions run build
./node_modules/.bin/firebase emulators:exec --only firestore,auth --config firebase.test.json --project demo-campanha-bb 'GCLOUD_PROJECT=demo-campanha-bb node --require ./functions/test/helpers/integration-network.cjs --test functions/test/mandato-auth-lifecycle.integration.cjs'
```

Isso não executa uma tela no navegador, transporte Callable HTTP, App Check ou o provedor Auth remoto. As verificações de navegação visual continuam nos testes locais do frontend; a homologação autenticada segue por último no fluxo de demonstração.

## Plataforma, planos e faturamento C10

`functions/test/mandato-platform-billing.integration.cjs` usa Firestore emulado em `127.0.0.1:8180`, projeto `demo-campanha-bb`, identidades sintéticas e bloqueio de rede externa. Exercita implantação/ativação independente do aceite, identidade verificada, vínculo livre, planos versionados, equipe C02, teto transacional, prévia de impacto, restauração de grants, recibos, concorrência, calendário civil, reajuste selecionado, cobrança mensal, pagamento parcial, estorno e cancelamento. O teste é descoberto automaticamente por `scripts/integration-suite.mjs`; não chama catálogo oficial nem Firebase remoto. Os adaptadores recebem identidade simulada de Auth neste arquivo: ele não declara transporte Callable/App Check ou jornada de navegador homologados. A suíte de privacidade cobre também as árvores comerciais privadas.

```bash
npm --prefix functions run build
./node_modules/.bin/firebase emulators:exec --only firestore --config firebase.test.json --project demo-campanha-bb 'GCLOUD_PROJECT=demo-campanha-bb node --require ./functions/test/helpers/integration-network.cjs --test functions/test/mandato-platform-billing.integration.cjs functions/test/mandato-private-rules.integration.cjs'
```

Contrato e limites no [C10 v1](specs/mandato-prime-platform-billing-contract.md). A geração mensal é uma operação administrativa explícita, idempotente por gabinete/competência; não há agendador financeiro automático, gateway ou transporte de convite nesta versão.

## Frontend Next.js recebido

`npm --prefix frontend run lint` verifica os tipos; `npm run build:frontend` gera a aplicação; `npm run test:e2e` executa as personas no Chromium usando as telas originais. A suíte usa sessão e transporte HTTP sintéticos, sem credenciais reais e sem contato com Firebase remoto. Não comprova gates, regras, App Check ou fontes oficiais implantadas. O servidor dos testes usa a porta 3217 e `.next-e2e`, sem reutilizar o servidor de desenvolvimento do usuário. [Recorte, cobertura e bloqueios da integração](specs/mandato-prime-frontend-integration.md).


A jornada de superadmin em `frontend/e2e/superadmin.spec.ts` cobre a negação à persona de gabinete, plano/teto/revisões, implantação pelo catálogo oficial sintético, ativação e ciclo do tenant, convites C10 e C02 anteriores, prévia/troca de plano, reajuste selecionado, emissão e lançamentos manuais/estorno, suporte somente leitura/revogação/expiração e conciliação de resultado incerto. O contrato respondido por `frontend/e2e/support/platform.ts` é uma fixture HTTP do navegador; não executa o serviço de faturamento, o catálogo oficial ou o calendário real do servidor. Os testes existentes do backend continuam sendo a evidência desses serviços. Para executar apenas essa jornada: `npm --prefix frontend run test:e2e -- e2e/superadmin.spec.ts --workers=2`. A opção `PRIME_CAPTURE_SUPERADMIN=/tmp/prime-superadmin` captura os temas claro/escuro durante o cenário de planos, somente com dados sintéticos.


Para executar as mesmas personas contra uma imagem Docker previamente construída com configuração **sintética** (`fake-key`, projeto `demo-prime-e2e`), definir `PRIME_E2E_BASE_URL=http://127.0.0.1:PORTA npm run test:e2e`. Essa opção aceita somente URL HTTP loopback com porta e desliga o servidor Playwright próprio. As respostas Auth/Callable continuam interceptadas; Functions no emulador local 5011 também são interceptadas. Não usar essa execução como homologação de serviços remotos. O teste existente `node --test tests/functions-compose-local.test.mjs` cobre recusa de projeto de frontend divergente ou de arquivo com configuração privada antes da aquisição da credencial do backend, além dos limites anteriores do launcher.


Em 12/12/2026, as imagens Docker foram construídas e iniciadas em projetos Compose isolados, com configuração pública sintética. Healthchecks passaram nos dois runtimes, executados como `node`; a imagem standalone continha `server.js`, assets estáticos e `public`, sem o runtime backend/arquivo de ambiente do host. A suíte de personas passou em **36/36 contra o container de produção** e **36/36 contra o container de desenvolvimento (Turbopack)**. O hot reload foi verificado no navegador por um marcador CSS temporário, removido ao fim. Uma tentativa anterior com Webpack encerrou durante a regressão; a implementação final usa o bundler padrão instalado. Não foi iniciada a stack HML com credenciais reais, nem executada homologação de Firebase ou publicação remota. Os containers de validação são descartáveis e separados dos serviços do usuário.


A jornada local `npm run test:e2e:iam` usa Firestore emulado isolado no projeto demo `demo-prime-iam`, com identidades e políticas IAM sintéticas injetadas. Cobre bootstrap concorrente, autorização de proprietário/admin, preservação de perfil/vínculo, restrições Firestore, ativação, faturamento, suporte e limpeza transacional, negação após remoção IAM/grant e fallback de gabinete durante falha IAM. A execução não consulta IAM/Auth reais nem comprova transporte Callable/App Check implantado. O console é exercitado com `NEXT_PUBLIC_ENABLE_IAM_ADMIN=true npm --prefix frontend run test:e2e -- e2e/superadmin.spec.ts --workers=2`; as respostas são sintéticas.

Em 12/12/2026, a jornada IAM passou no Firestore emulado com usuários e política sintéticos; a regressão do frontend passou em 39/39 cenários com o painel IAM habilitado e respostas HTTP sintéticas. Compilações do frontend e Functions, checagem documental e sete verificações de CI também passaram. Esses resultados não são homologação IAM/Auth/App Check remota nem comprovação de configuração das identidades de execução.
