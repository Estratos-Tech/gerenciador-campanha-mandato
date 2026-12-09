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
npm run check:types
npm run check:build
npm run check:docs
npm run test:unit
npm run test:ci-config
```

`test:unit` inclui os testes de configuração Firebase do frontend e os contratos do monitor. `test:integration` compila o backend e executa regras e handlers no Firestore efêmero, incluindo monitor, boletins e conciliação, com `firebase.test.json` e projeto fictício `demo-campanha-bb`. `test:ci-config` testa geração de configuração de publicação e rejeição de destinos inconsistentes, sem autenticar ou publicar.

O cenário `functions/test/mandate-alerts-flow.integration.test.cjs` integra dois gabinetes fictícios, configuração, coleta materializada, fila e transporte simulado. Os testes de conciliação cobrem paginação, autorização, comprovante, reserva expirada, repetição e reparo sem reenvio. Isso não comprova agenda ou recebimento no Gmail remoto.

`node tests/mandate-bulletin-reconciliation.browser.mjs` verifica o componente e o cliente reais com Callable simulada e todas as requisições de rede interceptadas. Exige Playwright disponível (`PLAYWRIGHT_MODULE` pode indicar seu módulo) e um navegador (`BROWSER_EXECUTABLE` opcional). Cobre página intermediária vazia, comprovante obrigatório, erro/retentativa, conclusão e ausência de tenant no payload. Não conecta a aplicação aos emuladores nem à homologação.

A integração carrega `functions/test/helpers/integration-network.cjs` antes dos arquivos de teste. Fetch, conexões TCP/TLS e resolução DNS não simulados são limitados a loopback/fixtures locais. Uma tentativa externa faz o arquivo falhar ao finalizar, mesmo quando o código captura a exceção; os logs incluem somente tipo de acesso e host, sem caminhos, query ou credenciais. Fetch nativo não segue redirecionamentos automáticos de fixtures; respostas com redirect devem ser simuladas explicitamente quando necessárias.

O mesmo preload define `METADATA_SERVER_DETECTION=none` antes de importar os SDKs Google, conforme a [configuração documentada do SDK GCP Metadata](https://github.com/googleapis/gcp-metadata#environment-variables). A descoberta automática do servidor GCP não é necessária no Firestore efêmero de testes e, sem essa configuração, produz tentativas de conexão externas mesmo quando todas as asserções dos handlers passam. A definição fica somente no ambiente de teste; não altera as credenciais, o runtime das Functions nem a aplicação. Acesso explícito ao IP/hostname de metadados continua bloqueado, inclusive quando sua exceção é capturada. As regressões usam a dependência real `gcp-metadata` sem iniciar Firebase ou consultar serviços externos.

`npm run test:monitor-evidence` usa Firestore em `127.0.0.1:8080` e Storage em `127.0.0.1:9199`, exclusivamente com projeto fictício e rede externa bloqueada. O cenário `functions/test/legislative-monitor-dou-storage.integration.cjs` verifica retomada após interrupção, persistência de checkpoint, falha recuperada, entrega já enviada e bytes/hash em dois gabinetes fictícios. Não integra o runtime da aplicação aos emuladores.

Para revisar um ZIP XML local, compile as Functions e execute `node scripts/audit-dou-xml.mjs --file=CAMINHO_LOCAL.zip --date=AAAA-MM-DD`. A saída contém contagens, edições, rejeições e hash do arquivo, com cobertura explicitamente não certificada. Código 0 significa execução sem rejeição, 2 indica documentos rejeitados e 1 indica falha de entrada/formato/limite. As fixtures da suíte desse auditor são sintéticas; não comprovam sozinhas o contrato real do INLABS. A ferramenta não realiza conexões nem grava dados remotos.

Os adaptadores de coletivas, Câmara e Transferegov nos testes de emendas usam mocks restaurados ao finalizar cada cenário. Leitura de cache e cache miss também recusam invocação de adaptadores e contam tentativas capturadas. Os testes do próprio bloqueio de rede usam apenas servidores locais efêmeros, sem Firebase, seed ou porta 5173. Essa verificação não substitui a execução da suíte de handlers com Firestore no CI.

`check:build` usa configuração pública fictícia apenas para compilar frontend e Functions, sem consultar Firebase; o artefato não deve ser publicado. O build de publicação usa `check:deploy` com configuração explícita real do ambiente. Testes de configuração cobrem projeto, Auth, Storage, app/número, bloqueio de produção local, políticas de aprovação e isolamento de conta/provider/sites de deploy.

`check:deploy` verifica somente compilação; não é um gate de liberação. `tests/release-gate.test.mjs` testa o comando manual e a entrada de publicação do Actions com GitHub/Git/Firebase simulados. Casos positivos exigem evidência completa do SHA/branch/workflow e aprovação independente de produção. Casos negativos comprovam zero chamadas ao executor Firebase ou ao dispatcher: árvore suja, API indisponível, CI ausente/pendente/falho/parcial, checks de outro workflow/commit, etapas puladas, alteração do workflow, revisão inválida e divergência dos arquivos gerados. Fixtures de arquivos verificam hashes de compilados, regras, configuração e ambiente; não iniciam Firebase, emuladores ou seed.

Testes específicos podem ser executados com `node --test`, depois da compilação do backend quando importarem `functions/lib`. O build Vite não substitui uma checagem TypeScript independente do frontend. `check:types` verifica o programa frontend/prévia pelo `tsconfig.json` da raiz e depois compila todo o backend pelo `functions/tsconfig.json`; as Functions não são enumeradas como fontes do programa frontend, mas imports reais continuam sendo verificados. Isso preserva os contratos de cada runtime, sem excluir a compilação do backend.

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

As regressões de recuperação ficam em `functions/test/legislative-monitor-recovery.test.cjs`, `legislative-monitor-state-recovery.test.cjs`, `legislative-monitor-camara.test.cjs` e `legislative-monitor-source-flow.test.cjs`. Cobrem intervalo completo, páginas posteriores ao primeiro lote, documento falho que sai da listagem, alternância de arquivos, filas volumosas, codec compactado, stream acima do limite e movimento novo encontrado durante a recuperação inicial. `legislative-monitor-handler.test.cjs` verifica o checkpoint compactado no Firestore efêmero e a fronteira entre gabinetes.

Os testes de `state-api`, `sources` (SAPL), `state-north`, `state-other` (CE), `ma`, `ms` e `pr` também verificam continuação além dos antigos lotes, retenção de documentos fora da próxima listagem e separação entre orçamento de execução e descarte de dados. MS verifica que a referência opaca de download não entra no checkpoint. O helper de dias cobre alternância de datas falhas sem bloquear a consulta atual. Os casos de inteiro teor tardio devem conservar a identidade e a data do evento original para continuar elegíveis no núcleo.

`legislative-monitor-executive-sp.test.cjs` usa atos e PDFs fictícios no contrato da API pública: continuações, mais de cem atos, falha de corpo, identificação do emissor, anexo com termo ausente do HTML, data civil sem hora inventada e sobreposição de páginas. Consultas reais a fontes públicas são executadas separadamente, sem SDK administrativo, banco remoto ou transporte de e-mail. Sucesso desses testes não certifica a cobertura integral de um portal nem o aceite do piloto.

`legislative-monitor-executive-df.test.cjs` reproduz DataTables/SINJ, páginas impressas e segmentos fictícios do DODF. Inclui título e corpo na mesma linha, títulos numerados/datados em caixa mista, referências no corpo que não encerram o ato, preâmbulo usado somente como contexto institucional, nomes formais FHB/UnDF, emissor explícito na abertura, órgão desconhecido sem herança, exclusão de outro Poder, retomada e ID derivado estável quando o corpo muda. Extras do dia-base continuam retidas no dia seguinte; extras de data civil posterior podem ser lidas. `test:monitor-evidence` também percorre o adaptador DF até o Storage e a ocorrência isolada por gabinete, conservando a edição HTML original. Os testes não certificam formatos ainda não reconhecidos na leitura real.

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

### Ensaio horário do DOU

As regressões `legislative-monitor-dou-certified.test.cjs`, `legislative-monitor-dou-identity.test.cjs`, `legislative-monitor-dou-pdf.test.cjs` e `legislative-monitor-dou-cross-format.test.cjs` cobrem catálogo independente, extras, páginas além do lote, falhas persistidas, migração de checkpoint, código impresso, limites de atos/colunas e identidade derivada compartilhada com HTML. O ensaio Firestore/Storage também verifica que falha ao preservar um documento-fonte impede alerta e checkpoint. Fixtures sintéticas não certificam a deduplicação ao vivo entre todos os formatos; consultas públicas e replay dos PDFs reais são evidências separadas.

Execute na pasta da branch do PR, no host de homologação, com Node.js 22.13+.

```bash
node scripts/dou-homologacao.mjs
```

O comando faz dois ciclos com uma hora entre os inícios. Usa a data de São Paulo em cada ciclo e mantém os IDs observados em memória para medir repetição. A saída é JSON por linha. Um índice com ausência explícita de extra aparece como `empty`. Erro de acesso ou formato aparece como `error` e falha na leitura de artigo aparece como `partial`. O processo sai com código 1 se observar falha ou se os ciclos terminarem sem uma amostra legível de cada modalidade.

Para um teste rápido com uma data histórica que publicou edições regulares e extras:

```bash
node scripts/dou-homologacao.mjs --once --date=2026-11-24
node scripts/dou-homologacao.mjs --once --certified --date=2026-11-24
node --test tests/dou-homologacao.test.mjs
```

O script usa HTTPS de leitura e grava o relatório na saída padrão. Com `--certified`, usa também o formulário oficial do catálogo e registra divergências entre número de edição e intervalo das páginas. O modo certificado não requer acesso ao ambiente Firebase. [Contrato e cobertura do ensaio](integrations.md#diário-oficial-da-união).

## Consulta manual com dados oficiais reais

Para a leitura documental da Câmara, `official-pdf-reader.test.cjs` verifica substituição de PDF no mesmo processo sem misturar texto, leitura Word em Buffer e recusa de ZIP incompatível. `official-pdf-ocr.test.cjs` cobre rotação raster sem cortar a área, resolução sob teto de pixels e modelo fixado. `legislative-monitor-camara.test.cjs` cobre Word com MIME legado, PDF acima de 15 MB mantendo teto JSON, OCR com proveniência, retomada de páginas e continuidade do runtime quando os primeiros lotes ainda não correspondem ao termo. Corpo incompleto não deve entrar no matching; páginas ainda desconhecidas não podem ser unidas como se fossem texto contínuo. Fixtures são sintéticas e não incluem os documentos oficiais do ensaio.

As regressões da recuperação da Câmara estão em `functions/test/legislative-monitor-camara.test.cjs`, `functions/test/official-source-search.test.cjs` e `tests/official-query-runner.test.mjs`: enumeração concluída sem reinício, fases bem-sucedidas reaproveitadas só na consulta, avisos conservados após outro lote, registros inválidos sem bloquear páginas válidas, descarte/isolamento dos recursos RAM, HTTP/timeout/rede/orçamento, `Retry-After` em segundos/data, limite de tentativas e cancelamento durante espera. `functions/test/legislative-tracking.test.cjs` cobre a recuperação independente das leituras diretas e o prazo oficial que excede os trinta segundos; `tests/legislative-tracking-view.test.mjs` cobre a apresentação do balanço/espera. O procedimento do [plano de correção](camara-plano-correcao-leitura.md#conferência-oficial-real) exige encerrar os ensaios oficiais ou registrar o impedimento específico, sem apresentar fixtures como prova de disponibilidade externa.

Para a aba de tramitação, use Câmara/Senado e uma identidade verificada no catálogo oficial. Confirme número/ano, autoria/situação quando disponíveis, ID e movimentos contra as URLs de evidência. Verifique data civil do Senado com espaço, data ausente sem substituição, seleção temporária, limpeza, troca de abas/tenant, erros e paginação. Não confunda lista sem paginação documentada com cobertura integral. `legislative-tracking.test.cjs` cobre transporte e normalização; `legislative-tracking-{contract,view}.test.mjs` cobre contrato/apresentação; `official-source-handler.integration.test.cjs` cobre tenant ativo, revogação e concorrência com fixtures no Firestore local. A inspeção visual deve incluir claro/escuro e viewport móvel.

Na prévia isolada da porta 4176, o botão Usar tema claro/escuro altera somente o estado React da prévia e permite conferir os mesmos componentes nos dois temas, sem salvar preferências. Para testar responsividade, confirme a largura efetiva do documento; aplicar uma configuração de viewport sem observar a mudança não comprova o cenário móvel. Nas tarefas 88/89, confira também situação histórica versus atual, órgão com identidade divergente, leitura versus captura documental, alteração somente de metadados, prioridade não inventada, fase ausente, continuidade de páginas e limpeza. O roteiro de aceite está no [plano local](stitch-tramitacao-plano-local.md#roteiro-para-o-solicitante-testar).

Regressão manual de filtros: abrir uma proposição, selecionar como interesse, ativar Interesse desta sessão e remover o interesse para deixar a lista vazia. Voltar à pesquisa temática e acionar Ver tramitação em um resultado federal. A lista deve exibir o item aberto, com Todas ativo, página inicial e sem erros de consultas anteriores. Recarregar na mesma aba autenticada deve manter o login quando permitido pela política de sessão e descartar resultados/interesses. A execução desse cenário e seu resultado devem ser registrados; renderização SSR isolada não comprova os efeitos de navegação.

`scripts/monitor-fontes-reais.mjs` consulta os mesmos adaptadores públicos do monitor, com Node.js 22 e Functions compiladas. Não importa o serviço de persistência, não recebe tenant/credenciais Firebase e não envia boletins. O transporte aceita somente consultas HTTPS a domínios `gov.br`/`leg.br`, sem seguir redirecionamentos. URL fora dessas origens fica como falha, não libera outra origem silenciosamente. São consultas aos dados publicados pelos órgãos, não fixtures nem cópia de dados de gabinetes.

Quando houver autorização para executar, a sequência em um checkout da branch é:

```bash
npm ci --prefix functions
npm --prefix functions run build
node scripts/monitor-fontes-reais.mjs --from=2026-11-23 --sources=dou,executivo-df,executivo-sp --cycles=2
```

A data inicial deve ser válida e estar nos últimos 31 dias, conforme São Paulo; atualize o exemplo conforme o dia da execução. `--sources=all` seleciona o registro implementado, incluindo as 27 UFs legislativas e somente os pilotos executivos DF/SP. Também aceita IDs individuais do registro. Isso não aprova a expansão executiva nem certifica que todas as fontes responderão.

O processo executa de um a três ciclos por fonte, conservando checkpoints em memória, com orçamento global de vinte minutos e os limites de cada adaptador. Não grava checkpoints, corpos, documentos, títulos ou dados de destinatários no relatório. `.local/monitor-fontes-reais/summary.json` contém período, status de cada ciclo, contagens, correspondências e hashes dos checkpoints. Eventos são deduplicados por fonte/assunto/evento e os termos seguem a regra do núcleo, incluindo SUS como palavra inteira. São observações de consulta, não entregas nem alertas retroativos. Uma falha retorna código 1; cobertura parcial pode retornar 0 com `incompleteRun=true`, e `coverageCertified` permanece falso. Zero correspondências com cobertura parcial não prova ausência.

O workflow `monitor-fontes-reais.yml` prepara essa mesma consulta no GitHub Actions, com permissões de leitura e acionamento exclusivamente manual, sem segredos, autenticação Firebase, deploy, banco ou e-mail. Guarda somente o resumo agregado por três dias. Não há gatilho de push/PR/agendamento. Conforme a [documentação oficial do GitHub](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow), um workflow novo precisa existir na branch padrão para aceitar `workflow_dispatch`; publicar apenas esta branch não torna automaticamente disponível o botão de execução. Até essa incorporação ser aprovada, o comando acima pode ser executado pelo responsável em um checkout da nova branch, inclusive em terminal GitHub Codespaces autorizado. Nenhuma incorporação à branch padrão é autorizada por esse roteiro.

Esta rotina e o workflow foram **preparados sem execução** a pedido do solicitante. Não substituem os testes isolados de regressão nem comprovam agora as pendências reais de cobertura descritas em [Integrações](integrations.md) e no [registro de validações](validation-log.md).

## Prévia local com consultas reais

Com Node.js 22 e dependências instaladas, execute `npm run preview:monitor -- --port 4176` e abra `http://127.0.0.1:4176/`. A prévia compila código de leitura em cache local de build; isso não é armazenamento de documentos ou resultados. Firebase e persistência ficam bloqueados. A área do candidato monta `LegislativeResearchView`, com fontes oficiais e notícias por tema. Temas são livres; não há configuração de boletins ou histórico.

Para o DOU, a prévia usa automaticamente a configuração protegida do INLABS, cifrada por DPAPI fora do repositório Windows, ou o ambiente técnico protegido. Não há login no formulário do candidato. A manutenção opcional fica em `http://127.0.0.1:4176/__preview/operator`. Nunca forneça credenciais em comandos, logs ou arquivos de texto. `tests/local-protected-inlabs.test.mjs` valida o contrato com cifra sintética; `tests/local-inlabs-dpapi.windows.integration.mjs` verifica a proteção nativa com dados fictícios. Um teste real exige leitura oficial autenticada e não é comprovado por essas fixtures.

Testes reais devem receber e processar os documentos somente em RAM. Registre apenas contagens e erros sanitizados, sem salvar payloads, textos ou credenciais. Testes sintéticos de credenciais, sessões, regras e isolamento podem gerar logs técnicos locais. O [ADR 012](adr/ADR-012-consultas-tematicas-efemeras.md) define o comportamento vigente; ensaios horários e testes de fila existentes são regressões legadas, sem ativar o produto antigo.

As regressões de consulta abrangem termos livres, OU, acentos, SUS como palavra inteira, cursores vinculados ao usuário/tenant, lotes incrementais, paginação local, descarte ao concluir, expiração ativa, concorrência, cancelamento inclusive antes da primeira resposta, falhas parciais e ausência de escrita. O runner do navegador é verificado em `tests/official-query-runner.test.mjs`, incluindo fontes sequenciais e respostas tardias após cancelar. `official-source-runtime.test.cjs` valida o registro INLABS com ZIP sintético; `inlabs-client.test.cjs` valida autenticação/renovação e segurança de transporte. Os ensaios em Firestore efêmero usam apenas fixtures fictícias, com rede externa bloqueada. Não persistir neles resultados de leituras reais.

O fallback OCR de SP é exclusivo das consultas interativas, ativado pelo runtime; o coletor legado mantém o padrão sem OCR. `official-pdf-ocr.test.cjs` usa PDF escaneado fictício em RAM e verifica modelo local, pixels, cancelamento, deadline e fila global. Os testes SP cobrem retomada de três páginas em dois lotes, preservação do texto nativo, PDF acima de 10 MB sem cópia Base64 e ausência de espera horária por orçamento esgotado, inclusive sem HTML. Regressões independentes verificam a última página diária após conclusão do histórico e cancelamento de corpos HTTP/MIME recusados. Não há busca dinâmica do modelo ou envio do documento a outro serviço. Provas sintéticas não certificam a leitura de anexos reais nem cobertura integral; ensaios públicos separados ficam no [registro de validações](validation-log.md).

`official-pdf-reader.test.cjs` verifica texto, localizadores, inventário e renderização em processo filho, com dados fictícios. Inclui prazo, cancelamento durante a reserva/fila/leitura e liberação para um novo PDF. A regressão SP de cinco páginas em três lotes impede restaurar somente as duas primeiras páginas já reconhecidas. A leitura de PDF real é ensaio separado; timeouts e falta de cobertura não devem ser tratados como ausência de atos.

Regressões adicionais verificam o inventário parcial de imagens, sete páginas OCR em um lote com orçamento interativo de oito, corpo acima de dois milhões de caracteres sem truncamento e recuperação de limite interno de400requisições sem adiar por uma hora ou contornar falha HTTP. A consulta delimitada conserva a janela e o catálogo concluído enquanto há documentos para recuperar; o teste legado de mudança de período permanece separado.

Duas regressões SP reproduzem falha do inventário com renderização ainda utilizável e OCR vazio na primeira página de um PDF com texto legível nas páginas seguintes. Verificam a reabertura do leitor, o aviso, a retomada sem perder páginas posteriores e a preservação da página vazia como não verificada.

`tests/official-issuer-view.test.mjs` renderiza a interface com dados fictícios para verificar a separação do grupo “Órgão ainda não confirmado”, seus links e a ausência de atribuição de Executivo confirmado. A integração autenticada mantém essa distinção e bloqueia outro tenant.

A prévia permite recarregar o backend de leitura por uma operação técnica restrita a loopback e à origem exata (`POST /__preview/reload-backend`, JSON). A configuração protegida do operador é preservada; leituras anteriores são abortadas e seus resultados e cursores descartados na recarga. O diagnóstico local `/__preview/inlabs-index` retorna somente metadados de arquivos e estrutura do índice, sem HTML, credenciais ou cookie. Essas operações não existem na Callable pública. O transporte da prévia comporta até 500 requisições/150 segundos por chamada, cobrindo o orçamento do conector SP sem transformar um corte externo em falha da fonte.

Para testar dentro do site completo, com a configuração pública real de homologação do frontend, execute `npm run preview:site` e abra `http://127.0.0.1:5174/pesquisa-legislativa`. Entre com uma conta existente de administrador do próprio cliente ativo em HML. O frontend é o mesmo SPA do produto; somente a pesquisa é encaminhada ao backend local por uma flag exclusiva de desenvolvimento. Em produção continua usando a Callable. Não há deploy ou criação de usuário/tenant nessa preparação.

As prévias do site e do monitor usam diretórios distintos de cache de compilação Vite, separados também do `npm run dev`. Esse cache contém módulos de código, não documentos ou resultados das fontes. Compartilhar o cache entre configurações diferentes causou HTTP504 nos módulos Firebase e tela em branco no ensaio real.

O backend integrado valida o ID token no Firebase Auth de HML e lê perfil e tenant pela API REST do Firestore com a identidade do usuário e suas regras. Não usa credencial Admin nem escreve no banco. Reautoriza antes de entregar resultados, vincula cursores a tenant/UID e mantém as fontes em RAM. As outras rotas técnicas da prévia isolada não ficam disponíveis nessa porta. As demais telas do site conservam seus serviços de homologação; o teste autorizado restringe-se ao login e à pesquisa. `site-research-auth.test.mjs`, `site-research-client.test.mjs` e `official-preview-api.test.mjs` protegem autenticação, autorização, revalidação, transporte local e separação de produção. O fluxo visual autenticado exige a entrada manual do usuário; testes simulados não o comprovam.

## Evidência e atualização

O [chat de leitura local](chat-leitura-contrato-local.md) tem testes em `functions/test/chat-*.test.cjs`, `tests/read-chat-*.test.mjs` e `tests/chat-simulation.test.mjs`. A suite unitária exclui `chat-runtime.integration.test.cjs`, executado por `npm run test:integration` no emulador. O teste de worker WhatsApp também simula Gemini/Meta para comprovar recusa de escrita e deduplicação, sem mensagem real. A prévia oferece os dois canais simulados; isso não substitui teste de configuração Gemini, entrega Meta ou navegação autenticada no ambiente publicado.

O número de testes aprovados é uma evidência datada, não uma propriedade permanente do módulo. Registre execuções relevantes em [validation-log.md](validation-log.md), informando data, ambiente, comando ou cenário e limitações.

Ao corrigir um defeito, acrescente primeiro ou junto um teste que reproduza a regressão. Ao mudar intencionalmente uma regra, atualize teste e documento canônico no mesmo conjunto de mudanças.
