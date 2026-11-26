# Registro de validações

## 26/11/2026 — Preparação para publicar uma nova branch

Após a rodada local abaixo, o solicitante autorizou publicação **somente de arquivos alterados/novos** em uma **nova branch GitHub**, sem banco, e determinou não executar testes nesta etapa. Branch preparada: `codex/monitor-fontes-reais-20261126`, derivada do checkout local existente sobre `8a5518852f33af5f8a9c49912613eb6d803beaac`. Os resultados numéricos abaixo pertencem à rodada anterior, não a esta preparação.

Foram preparados `scripts/monitor-fontes-reais.mjs` e o workflow manual `monitor-fontes-reais.yml`, documentados em [Testes](testing.md#consulta-manual-com-dados-oficiais-reais). Consultam fontes oficiais reais, mantêm o estado em memória e exportam somente resumo agregado; não importam persistência Firebase ou transporte de e-mail. Não foram executados testes, build, auditoria real ou workflow nesta etapa. A disponibilidade de `workflow_dispatch` depende da incorporação futura do arquivo à branch padrão, não autorizada aqui. As pendências de cobertura registradas na rodada anterior continuam abertas.

## 26/11/2026 — Rodada 2 local de fontes oficiais

Mesmo checkout, branch `codex/cartao-03-integracao-main-local` e base `8a5518852f33af5f8a9c49912613eb6d803beaac`. Alterações anteriores preservadas. Somente arquivos locais, emuladores de teste e leitura de fontes públicas: nenhum commit, push, PR, deploy, banco remoto ou envio real de e-mail. A aprovação humana da identidade composta do DOU foi incorporada à [especificação](specs/emendas-e-pesquisa-legislativa.md#monitor-temático-de-fontes-oficiais).

### Verificação desta revisão local

- `npm run test:unit`: **864 testes passaram**, zero falhas e zero ignorados, após as correções finais dos conectores e do DODF.
- `npm run test:integration`: **61 testes passaram**, Firestore efêmero e rede externa bloqueada.
- `npm run test:monitor-evidence`: **sete cenários passaram** em Firestore e Storage efêmeros. Inclui RN com dois documentos tardios enriquecendo proposta e movimento originais, duas ocorrências/entregas sem duplicação ao repetir, evidências privadas e isolamento entre gabinetes; falha de Storage impede alertas e avanço do checkpoint.
- `npm run test:ci-config`: **56 testes passaram**. `npm run check:build` compilou frontend com configuração sintética e Functions. Lint terminou sem erros, com avisos existentes. Essas verificações não acessam Firebase remoto nem Gmail.

### Correções cobertas

- Família estadual ES/BA/SE/GO/MG/CLDF, SAPL, CE, MA, MS, PR, Norte, RN, PA e RJ: recuperação de páginas, períodos e tarefas independentes; falhas documentais permanecem recuperáveis fora da próxima lista; a consulta atual não depende de concluir todo o histórico. Limites de bytes e filas falham preservando progresso, sem truncamento silencioso. Os recortes e contratos ainda incompletos estão em [Integrações](integrations.md#fontes-do-monitor-legislativo); paginação retomável não comprova descoberta de movimentos antigos de todas as matérias.
- RN conserva a identidade e a data original de proposta/movimento quando chega o inteiro teor. PDFs ilegíveis, ausência de texto e listas documentais incompletas continuam pendentes. A validação de captura aceita ISO com timezone e segundos sem exigir milissegundos; datas civis impossíveis são recusadas. Normalização da captura não fornece hora de publicação.
- DOU: catálogo independente, PDFs certificados, identidade derivada validada e consolidação de representações HTML/PDF com todas as evidências. Documento de origem é persistido antes de observações, ocorrências e checkpoint. Não se atribui `publishedAfter` por ausência observada anteriormente.
- DOE-SP distingue Executivo confirmado, outro Poder explícito e emissor desconhecido. DODF não encerra um ato por referência mista a “Portaria” no corpo ou menção institucional; reconhece títulos numerados/datados em caixa mista, FHB/UnDF comprovados e contexto institucional do preâmbulo sem inventar páginas. Extra do dia-base permanece retida mesmo no dia seguinte; extra de data civil posterior pode ser lida sem hora artificial.

### Leitura oficial de 23 a 26/11/2026

Termos: “saúde mental”, “orçamento”, “SUS” como palavra inteira e “crédito suplementar”. Resultados referem-se ao que estava disponível no horário de cada consulta, não ao fechamento futuro do dia 26.

- **DOU, Seção 1:** 965 páginas das dez edições regulares/extras disponíveis às 14:07 UTC foram baixadas; zero pendências de download. O replay offline conferiu hash e código impresso das 965 páginas, sem falhas, e identificou três atos elegíveis com correspondência: Portaria GM/MPO 510 (26/11, edição 222, página 114), Portaria GM/MS 12.515 (23/11, edição 219, página 149) e republicação da Portaria GM/MS 12.306 (24/11, edição 220, página 76). São segmentos confirmados com cobertura parcial: as 965 páginas ainda têm algum ponto de extração individual/continuidade não reconciliado. Hora oficial das extras e comparação HTML ao vivo não foram comprovadas. O teste de deduplicação entre formatos é automatizado; não representa reconciliação real de todos os artigos do portal.
- **Rechecagem de 13 fontes legislativas:** 2.409 observações datadas no intervalo, com 120 correspondências, em 909 requisições de rede e 836 leituras de cache. São observações do ensaio, não 120 atos individualmente certificados nem cobertura integral das 27 casas. Todas permaneceram parciais; ES atingiu o orçamento de tempo do ensaio e reteve o checkpoint.
- **DOE-SP:** quatro ciclos sobre cópias retornaram 40 eventos distintos novos, quatro com correspondência; a fila passou de 168 para 202, com novas descobertas e pendências antigas. Em ensaio separado da correção de classificação, partindo novamente de cópia com 168 tarefas, 41 itens explicitamente de outro Poder saíram com evidência e três itens foram resolvidos; 89 emissores desconhecidos permaneceram na fila. A enumeração acrescentou tarefas e o total final foi 280. Não é redução global da fila nem continuação numérica dos quatro ciclos.
- **DODF:** quatro ciclos anteriores recuperaram 103 registros distintos adicionais, cinco com correspondência; seis edições continuaram pendentes. Após as correções finais do segmentador, duas leituras oficiais sobre outra cópia retornaram 177 segmentos por ciclo e mantiveram as seis edições parciais: Normais 216–219 e Extras 130-A/131-A. A 131-A não possui marcadores impressos no texto SINJ; outras pendências envolvem autoria, limites de segmentos e preâmbulo sem página. Não foram substituídas por ausência de resultados.

**Estado:** regressões e integrações locais passaram; homologação integral de cobertura continua pendente. Próximos critérios: reconciliar atos/continuações do DOU; completar paginação/autoria dos formatos DODF; resolver emissores e documentos DOE-SP; fechar contratos legislativos de descoberta de movimentos antigos. O piloto DF/SP ainda não recebeu aceite e não houve expansão executiva. Não foi necessário novo acesso para essas leituras públicas; INLABS, HML autenticado e Gmail real não foram testados.

## 26/11/2026 — Recuperação de conectores e pilotos executivos locais

Checkout `mandato-main-integracao/Mandato Prime`, branch `codex/cartao-03-integracao-main-local`, base `8a5518852f33af5f8a9c49912613eb6d803beaac`. Sem commit, push, PR, deploy, banco remoto ou e-mail real. Preservadas as alterações locais anteriores. Escopo e próximos critérios estão no [plano de implementação](plano-de-acao.md#plano-de-implementação--recuperação-de-fontes-e-piloto-executivo-26112026) e na [especificação](specs/emendas-e-pesquisa-legislativa.md#monitor-temático-de-fontes-oficiais).

### Verificação executada

- `npm run test:unit`: 772 testes passaram, zero falhas. Inclui regressões de migração do checkpoint da ALESP, recuperação de páginas/documentos, codec, fonte→núcleo, escopo e segmentação do Executivo.
- `npm run test:integration`: 61 testes passaram no Firestore efêmero, com rede externa bloqueada.
- `npm run test:monitor-evidence`: três cenários passaram com Firestore e Storage locais: DOU; DOE-SP→evidência→boletim simulado; DODF→segmento→evidência/identidade isolada. Nenhum transporte real.
- `npm run test:ci-config`: 56 testes passaram. `npm run check:build` compilou frontend com configuração sintética e Functions. Lint concluiu sem erros, com avisos existentes; verificação documental e diff foram executados separadamente.

### Evidência pública e limites do ensaio

- ALESP: o feed por data recuperou o movimento `1100014755` de 26/11 do PL 386/2020 (`1000327379`), ausente da busca de publicações daquela semana. Hoje/ontem são reconsultados e falhas históricas alternam sem descarte. A migração inicia o feed na linha de base mesmo com checkpoint legado avançado. O último lote real atingiu o orçamento de 450 requisições do ensaio e conservou tarefas; não equivale a cobertura integral nem a semana sem correspondências.
- ALESC: o corte de dois dias e o reinício dos primeiros lotes foram substituídos por retomada. Os testes cobrem sexta página, sexto documento, arquivo falho sem bloquear os seguintes e termo após 80 mil caracteres. O portal confirmado filtra abertura/entrada; ainda não há contrato comprovado de descoberta agregada de movimentos novos de matérias antigas.
- RS: revisão por registro e fila persistente substituem o primeiro lote fixo; ementa falha continua recuperável quando a matéria sai da lista. O catálogo limitado do provedor e a ausência de inteiro teor permanecem parciais. Família ES/BA/SE/GO/MG/DF legislativo deixou de usar tentativa falha como início da janela; seus demais limites não foram promovidos a cobertura integral.
- DOE-SP: catálogo de 13.946 itens no Executivo, 176 no Empresarial e zero no caderno Jucesp, no intervalo consultado. A página 101 retornou vazia com total maior que dez mil. A divisão em intervalos menores enumerou os 14.122 IDs; zero em Jucesp não exclui atos desse órgão publicados no Empresarial. O ensaio durante as correções leu 13.954 corpos; reclassificação offline com as regras institucionais finais reteve 132 emissores e admitiu 13.822 registros, com 455 correspondências nos quatro termos. Outras 168 tarefas ficaram pendentes de leitura/classificação. As contagens são de ensaio, não certificação de completude de edições ou novidades prontas para envio. O checkpoint real de 1.021.006 bytes foi compactado para 459.468 bytes e reconstituído integralmente.
- DODF: leitura real pelo adaptador corrigido produziu 78 segmentos identificados e três correspondências, com seis edições ainda retidas por formatos/órgãos/limites não comprovados. A Portaria nº 1.119, de 23/11, foi recuperada na publicação de 24/11, com Saúde Mental no corpo. IDs são derivados e não são apresentados como IDs oficiais de atos. O piloto continua parcial e não habilita expansão.
- DOU: PDFs certificados de 23/11, edição 219, páginas 1 e 149, responderam HTTP 200; a página 149 contém a Portaria GM/MS nº 12.256 e SUS. Hashes: `6f51c5f8dda8318bd2e8b05247c52520e3f1fcbbdd39fd8365377995ac049ef7` e `fa65a20558329f0445e5a69ff990d165b98a94a798fc687b664cbd804c06e8a5`. É alternativa oficial pontual confirmada, ainda sem enumeração/reconciliação integral nem hora oficial das extras. Nenhuma extra retida foi liberada por hora de captura ou assinatura.

**Conclusão:** as regressões e a integração local passaram. O produto não está integralmente homologado: faltam cobertura dos formatos/fontes restantes, aceite integral dos pilotos e completude/cronologia exigida do DOU. HML autenticado e Gmail continuam fora desta autorização. Nenhuma expansão executiva foi ativada além de DF/SP.

## 2026-11-20 — Identidade de leitura das APIs do gate

- A revisão independente de `e6b6b47` apontou que `github.token` com `contents/actions: read` não autoriza as leituras de Variables e das variáveis de environment exigidas pelo gate. A documentação REST oficial confirmou `Variables: read` e `Environments: read`. A execução anterior foi de PR, com checkout de merge sintético `f123744c5635cf7cfd9dba93ba182d500b7b0e0c`; seus 462 unitários, 46 de integração e 45 de configuração passaram, mas esse run não autoriza o head do PR nem um futuro commit pós-merge.
- O workflow agora recebe `FIREBASE_RELEASE_READ_TOKEN` por secret do próprio environment, como `RELEASE_GITHUB_READ_TOKEN` apenas nas três etapas do gate. O contrato externo exige token fine-grained, identidade dedicada, somente este repositório e permissões de leitura documentadas. Não foram adicionadas permissões YAML inexistentes. A action de emissão de App consultada não declara `permission-variables`; não foi introduzido input não suportado nem emissão fictícia. Ausência/valor inválido, 403 ou outra indisponibilidade bloqueiam sem fallback para `github.token`.
- O leitor limita requisições GET ao repositório fixo, recusa outras origens/traversal e não expõe corpo inválido ou detalhes de falha de rede. O publisher retira a credencial leitora do ambiente do subprocesso Firebase. O digest do workflow foi atualizado somente no contrato local; a aprovação externa continua pendente e precisa de revisão independente.
- Passaram 134 testes focados, com rede externa bloqueada. Incluem ausência/valor inválido de credencial, falta simulada de permissão no pin e nas variáveis do environment, com zero invocações Firebase, e caminho autorizado simulado de ambos os ambientes. Os positivos exercitam o leitor HTTP real contra respostas simuladas e verificam que o subprocesso não recebe o token. As proteções anteriores de SHA/CI/árvore/artefato/aprovação permanecem cobertas. A receita obsoleta de Operação foi substituída por referência à seção canônica protegida.
- Não houve criação/alteração remota de App, token, secret, environment, IAM, faturamento, deploy ou merge. A credencial real ainda não foi provisionada/testada; as restrições do plano GitHub e os demais pré-requisitos externos permanecem. Esta evidência local não declara o CD operacional.

## 2026-11-20 — Barreira para publicação manual e identidade de liberação

- A lacuna identificada era o caminho manual executar Firebase após apenas compilar. O comando agora exige checkout limpo, branch de destino correta, ponta remota no mesmo SHA e CI de push completo para esse commit, com workflow/repositório/attempt e etapas obrigatórias conferidos pela API. A publicação local foi removida: o comando solicita um workflow protegido, sem informar sucesso de deploy apenas por conseguir solicitar.
- Workflow fixado por SHA-256 no contrato versionado e em aprovação externa de repositório; alterações que preservem os nomes dos jobs mas substituam a integração por `echo skipped` são recusadas. A variável externa ainda não foi configurada. Resultados de PR, SHA sintético/merge distinto, validação pendente/falha/parcial, outra branch/workflow e API indisponível falham antes de iniciar Firebase. O caminho de Actions repete a checagem, incluindo aprovação independente de produção, bloqueio de bypass e recusa de aprovação ambígua/reutilizada.
- O build com configuração real gera identidade dos arquivos de entrada e do destino; o publisher recalcula os hashes antes do Firebase CLI. Fixtures reais de filesystem comprovaram rejeição de mudanças em compilados, regras, configuração e ambiente, além de symlinks. Uma fixture Git real comprovou recusa de arquivos modificados, staged e não rastreados. A identidade do publisher exige WIF/OIDC do Actions, sem tokens/chaves/contas Firebase locais como fallback.
- Foram executados 123 testes focados com rede externa bloqueada, incluindo casos positivos com executores GitHub/Firebase simulados e negativos com contador de invocações igual a zero. As regressões anteriores de configuração/runtime também passaram nessa execução. Build de compilação, lint, documentação e diff foram conferidos. Não houve Firebase real, emulador, seed, merge, mudança de faturamento ou publicação remota de aplicação nesta correção.
- O limite 403 da proteção de main e alternativas externas sem upgrade estão documentados em CI/CD. Nenhuma proteção, visibilidade, plano ou IAM foi alterado automaticamente. A barreira do projeto não equivale a impedir um administrador com credenciais suficientes de usar outro CLI. Aprovação externa do workflow, branches atualizadas por PR autorizado, environments/revisões legíveis e IAM/WIF permanecem pré-requisitos reais; sem eles o caminho suportado permanece bloqueado.

## 2026-11-20 — Correção da descoberta de metadados nos testes de integração

- A primeira execução do CI do PR #4, run `44675131903`, aprovou build/validações/unitários, mas o job de integração terminou com cinco falhas de arquivo. As 46 verificações funcionais haviam passado; o preload registrou tentativas externas a `169.254.169.254` e `metadata.google.internal.` feitas pela descoberta automática do SDK Google. O erro final de encerramento do emulador era consequência dessa reprovação, não sua causa.
- `functions/test/helpers/integration-network.cjs` passou a definir `METADATA_SERVER_DETECTION=none` antes dos imports do SDK. A configuração está restrita ao processo de testes; não foi alterado o workflow, o runtime das Functions ou o Firebase remoto. O bloqueio de rede e a reprovação de tentativas capturadas permanecem ativos.
- Regressão com a dependência real `gcp-metadata`, ambiente herdado `ping-only` e servidor local que responderia como metadados GCP: sem a correção, o teste falhou; com ela, `isAvailable()` retorna falso sem uma única chamada à fixture. Outra regressão comprova que HTTP para o IP de metadados e DNS para seu hostname continuam sendo bloqueados mesmo quando o código captura as exceções.
- Os sete testes de `tests/integration-network-guard.test.mjs` passaram, assim como lint, documentação e diff. Não foi iniciado emulador local nem acessado dado remoto para reproduzir essa regressão. A nova execução dos cinco arquivos com Firestore efêmero fica a cargo do CI do PR no SHA corrigido; seu resultado não é presumido a partir dos testes locais.

## 2026-11-20 — Mandato e Storage publicados na homologação

- Retomada da publicação remota já autorizada, após confirmar cobrança ativa e inventário inicialmente vazio de Functions em `campanha-ulissis-lima-hml` (`110983028593`). Base Git local mantida em `5735db4fe9e489a545fceb2fb685bb9007657654`, com alterações não commitadas. Nenhum commit, push, deploy de produção ou nova alteração de contas de faturamento foi executado.
- `npm run check:deploy` passou com o JSON público real da homologação. Os 57 testes focados de mandato/runtime passaram com rede externa bloqueada. Após adicionar a entrada seletiva, a compilação TypeScript passou novamente e dois testes novos validaram recusa de produção/projeto ausente, preservação do entrypoint completo, exclusão de arquivos secretos e descoberta somente do mesmo handler sem parâmetros secretos. Os três testes de runtime repetidos nessa etapa também passaram. Lint, documentação e `git diff --check` passaram.
- A primeira preparação pelo entrypoint completo parou antes de publicar, porque o CLI 15.30 resolveu o parâmetro bancário `BB_WEBHOOK_EDGE_KEY`, embora o filtro fosse somente `functions:mandatePublicData`; Secret Manager respondeu `403 SERVICE_DISABLED`. O artefato seletivo preparado por `scripts/prepare-mandate-deploy.mjs` usa `functions/src/mandate-entry.ts`, com o mesmo handler e locks, sem copiar `.env` privado ou criar segredos fictícios. O destino e o filtro foram explícitos em todas as tentativas, conforme [CI/CD](ci-cd.md#publicacao-seletiva-inicial-de-mandato-na-homologacao).
- O primeiro build remoto falhou ao buscar o pacote fonte: a conta Compute selecionada pelo Cloud Build não tinha permissões de build. Após confirmar a identidade e o estado `FAILED`, foi adicionado somente `roles/cloudbuild.builds.builder` para essa conta no projeto de homologação, preservando o restante da política com controle de concorrência. Nenhum Owner/Editor foi concedido. O build seguinte `f271c1f2-788f-4e3c-bf5b-5a72a4ea6c4f` terminou `SUCCESS` e a Function ficou `ACTIVE`.
- Recurso publicado: `mandatePublicData`, Node.js 22, `southamerica-east1`, 512 MiB, 1 CPU, timeout 120 segundos, nenhuma instância mínima e nenhum segredo ou trigger de eventos. A conferência final encontrou **uma única Function**. O serviço Cloud Run está pronto na revisão `mandatepublicdata-00002-wj4`, imagem de digest `sha256:d92905266c2a9f5b8ad4cdb4ae1657ad5c433cc197cfc47e186d503c742fe092`.
- O transporte recebeu `invokerIamDisabled=true`, como previsto no código para Domain Restricted Sharing, sem conceder IAM a `allUsers`; Firebase Auth e o perfil persistido continuam obrigatórios. O primeiro ajuste foi recusado com 409 por colisão do nome da revisão gerenciada. A correção foi validada com `validateOnly` e aplicada permitindo uma revisão nova com o mesmo código; a operação terminou sem erro e o serviço retornou `CONDITION_SUCCEEDED`. Não foi feita repetição cega da mutação.
- O `OPTIONS` de `https://southamerica-east1-campanha-ulissis-lima-hml.cloudfunctions.net/mandatePublicData`, antes 404, retornou **204**, com origem, POST e headers de autorização/conteúdo corretos para os dois sites Hosting e para `http://127.0.0.1:5173` e `http://localhost:5173`. POST anônimo retornou 401 `UNAUTHENTICATED`; envelope fora do contrato callable retornou 400 `INVALID_ARGUMENT`.
- A conta restrita já autorizada foi autenticada somente em memória, com conferência do projeto/emissor/UID. Seu perfil e tenant retornaram 200 pelas regras Firestore; caminho sintético de outro tenant foi negado com 403. A action `communication` retornou 200 e envelope callable válido no próprio tenant; a mesma action com outro tenant foi negada com 403 `PERMISSION_DENIED`, sem criar documentos. Senha, tokens, respostas privadas e sessão não foram salvos ou impressos.
- Chrome/Playwright abriu a tela de login remota e local com HTTP 200, sem erros de página ou requisições externas inesperadas. Nos dois contextos, uma chamada callable autenticada executada pelo navegador retornou 200, confirmando CORS real. Não se declarou uma sessão autenticada da interface completa: o formulário continuou sem login e o token descartável foi usado somente na chamada de leitura. Na consulta de teste da Câmara de 19/11/2026, a resposta informou que duas transcrições não puderam ser lidas; zero linhas não foi tratado como prova de ausência de falas. Não foi acionada a action `webNews`, que gravaria cache remoto, nem operações de arquivo/pagamento/mensagem.
- O bucket real `campanha-ulissis-lima-hml.firebasestorage.app` foi criado e vinculado via API Firebase Storage: classe `STANDARD`, região `SOUTHAMERICA-EAST1`, projeto `110983028593` e acesso uniforme habilitado. Publicação `--only storage` terminou com sucesso, sem nova publicação de Hosting ou Functions. Release Storage usa ruleset `e9dacafb-8202-4eaa-b175-120e045fa145`; o conteúdo remoto corresponde ao SHA-256 local `46219fa2cd67f4f2a9f400e45ee5ba46c6c95655f759a20430b6aed6b5feb74f`.
- A listagem de um prefixo sintético no Storage foi negada com 403 tanto anônima quanto autenticada, conforme as regras de bloqueio direto. A primeira sonda usou prefixo sem barra final e recebeu 400; foi corrigida segundo a mensagem da API e esse resultado não foi tratado como evidência de autorização. Nenhum objeto foi copiado, gravado ou baixado. A listagem final dos 13 índices Firestore confirmou todos em `READY`.
- O CLI informou sucesso da atualização da Function, mas encerrou com código 1 na etapa posterior de política de artefatos ausente; esse código foi preservado no recibo. A pendência foi resolvida pela API no repositório novo `gcf-artifacts` de homologação, com limpeza de imagens de build após sete dias, conferida por leitura. Isso não publica outras Functions nem remove documentos/objetos da aplicação; imagens antigas deixam de estar disponíveis para rollback após o prazo.
- Permanecem pendentes as demais Functions, credenciais próprias de integrações, correções WIF/IAM e environments/variáveis/proteções do GitHub. Nenhum agendamento ou integração de efeitos reais foi ativado. O snapshot Firestore não foi reimportado. O container local permaneceu saudável em `127.0.0.1:5173`.

Evidências locais ignoradas em `.local/homologacao-publication/`: `mandate-build.log`, `mandate-focused-tests.log`, recibos/logs de deploy, `mandate-build-diagnostic.json`, `build-iam-correction.json`, `mandate-transport-diagnostic.json`, `mandate-transport-repair-receipt.json`, `mandate-http-verification.json`, `mandate-auth-data-verification.json`, `mandate-auth-callable-verification.json`, `mandate-browser-verification.json`, `storage-provisioning-receipt.json`, `storage-deploy-receipt.json`, `storage-access-verification.json`, `artifact-cleanup-receipt.json` e `mandate-final-inventory.json`. Os artefatos compilados seletivos e os recibos anteriores foram preservados para revisão.

## 2026-11-20 — Redistribuição de cobrança e ativação da homologação

- Solicitação explícita do usuário: mover Sentinela Social para a conta final `CDB939`, desativar a cobrança do Jarvis e vincular homologação à conta final `3653A1`. Identidades/estado ativo dos projetos, contas abertas e permissões de associação foram conferidos antes das alterações.
- As operações foram executadas sequencialmente pela API Cloud Billing, com registro local antes de cada escrita e sem retentativa automática: desvincular `jarvis-gabriel-2026`, transferir `sentinela-social-gabriel-2026` para `CDB939`, vincular `campanha-ulissis-lima-hml` à `3653A1`. As três retornaram HTTP 200 e tiveram os vínculos relidos e confirmados.
- Leitura final independente confirmou Jarvis com `billingEnabled: false`, Sentinela com `billingEnabled: true` na `CDB939` e homologação com `billingEnabled: true` na `3653A1`. Todos os projetos permaneceram `ACTIVE`, sem exclusão de projeto. A cobrança de `campanha-ulissis-lima` permaneceu ativa na conta original; nenhuma escrita foi dirigida à produção.
- A listagem final encontrou cinco projetos associados a cada conta. O bloqueio anterior por quota foi superado para os vínculos solicitados; não se inferiu um limite universal de cinco projetos.
- A desativação da cobrança do Jarvis interrompe os serviços que exigem faturamento; este procedimento não valida disponibilidade de suas aplicações. Ativar a cobrança da homologação não publica automaticamente Functions nem cria Storage. Não houve deploy, commit, push, seed ou emulador nesta etapa.

Evidências locais ignoradas: `.local/homologacao-publication/billing-reassignment-preflight.json`, `billing-reassignment-result.json` e `billing-reassignment-verify.json`. O registro da solicitação e de cada resposta permite conferir resultados sem repetir mutações.

## 2026-11-20 — Ativação de faturamento autorizada, bloqueada por quota

- O usuário autorizou ativar a cobrança da homologação para retomar a publicação da Function de mandato. Foi escolhida e anunciada a mesma conta já utilizada por produção, final `3653A1`, sem alterar a associação de produção.
- A identidade do projeto `campanha-ulissis-lima-hml` e seu número foram conferidos; a conta estava aberta e o projeto ainda não tinha vínculo de cobrança. `PUT projects/campanha-ulissis-lima-hml/billingInfo` foi recusado com HTTP 400 `FAILED_PRECONDITION`.
- Verificações de leitura confirmaram `billing.resourceAssociations.create` na conta e `resourcemanager.projects.createBillingAssignment` no projeto, além de cinco projetos já associados à conta. Após confirmar permissões e ausência de qualquer associação parcial, uma única verificação controlada capturou o detalhe estruturado `google.rpc.QuotaFailure`: `Cloud billing quota exceeded`, com indicação do formulário oficial de aumento de quota. Esse detalhe comprova bloqueio de quota; não foi atribuído a senha, CORS ou IAM ausente.
- A leitura final confirmou `billingEnabled: false` e conta vinculada vazia. Nenhuma cobrança foi habilitada, nenhum projeto de produção foi modificado e a Function não foi publicada. A autorização de faturamento permanece válida; a escolha de outra conta pagadora ou a resolução da quota é uma dependência adicional.
- Foi preparada a alternativa de conta aberta final `CDB939`, com conferência somente de metadados/permissões. Ela não foi vinculada automaticamente. Não foi enviado pedido de suporte/aumento de quota em nome do usuário.
- Em seguida, o usuário escolheu expressamente a alternativa **Conta 1**, final `CDB939`. Uma solicitação de vínculo foi executada somente para a homologação e também foi recusada com HTTP 400 `FAILED_PRECONDITION`, detalhe `google.rpc.QuotaFailure` / `Cloud billing quota exceeded`, agora referente à conta escolhida. A leitura posterior confirmou cobrança desativada e nenhuma conta associada; produção não foi alterada. As duas contas abertas disponíveis estão, portanto, bloqueadas por quota para esta associação. Foi preparado um rascunho separado de pedido de aumento para a Conta 1; nenhum pedido foi enviado ao Google.

Evidências ignoradas: `.local/homologacao-publication/billing-activation.json`, `billing-preconditions.json`, `billing-activation-verification.json`, `alternative-billing-preflight.json` e `billing-activation-account1.json`. Sem mudança de código, deploy, commit, push, seed ou emulador. Documentação e diff foram validados.

## 2026-11-20 — Diagnóstico do preflight de mandatePublicData

- O usuário informou HTTP 404 no `OPTIONS` de `https://southamerica-east1-campanha-ulissis-lima-hml.cloudfunctions.net/mandatePublicData`. A reprodução com origem do Hosting, método POST e headers de autorização/conteúdo retornou 404 e nenhum `Access-Control-Allow-Origin`.
- A consulta autenticada do recurso `projects/campanha-ulissis-lima-hml/locations/southamerica-east1/functions/mandatePublicData` retornou `404 NOT_FOUND`: a Function não está publicada. O código declara `cors: true`. Portanto, este diagnóstico aponta ausência do endpoint, não uma configuração de CORS a alterar no frontend.
- A consulta de faturamento retornou `billingEnabled: false`. A documentação oficial [Get started with Cloud Functions](https://firebase.google.com/docs/functions/get-started) exige Blaze para publicar Functions. Nenhum vínculo de faturamento ou recurso pago foi ativado durante o diagnóstico.
- Foi preparado o escopo mínimo de publicação `functions:mandatePublicData`, Node.js 22, `southamerica-east1`, 512 MiB e timeout de 120 segundos. Essa Function não declara segredos. A publicação exige autorização da conta de faturamento e revisão da invocação Cloud Run para permitir o transporte callable mantendo a autorização Firebase Auth do handler; nenhuma política IAM foi modificada.
- Duas contas de faturamento abertas estavam acessíveis. Foi consultada somente a configuração de cobrança do projeto de produção para identificar qual delas já o atende; sem mudança de cobrança ou acesso a dados de negócio. Identificadores completos e identidades pessoais não foram incluídos neste registro. A escolha/autorização para associar cobrança à homologação permanece com o usuário.

Evidências locais ignoradas: `.local/homologacao-publication/mandate-function-diagnostic.json`, `mandate-deployment-plan.json` e `billing-options.json`. Não houve alteração de código, deploy, commit, push, seed ou emulador nesta investigação.

## 2026-11-20 — Credencial de homologação configurada por solicitação explícita

- O usuário forneceu e-mail/senha e solicitou a configuração da conta de homologação. A seleção foi limitada ao único UID do manifesto do tenant autorizado em `campanha-ulissis-lima-hml`; projeto/número, vínculo do perfil e papel `admin` foram conferidos antes da alteração. O e-mail solicitado já correspondia à conta e não apresentou colisão com outro UID. Nenhuma identidade de login ou senha foi incluída neste registro.
- A senha foi atualizada pela API administrativa `projects.accounts.update` somente na homologação. O corpo foi mantido em memória, sem arquivo de credencial, variável de shell, linha de comando com senha, fixture ou log de requisição. Não houve envio de e-mail, cópia de senha de produção ou alteração de claims/papéis.
- Login real via `accounts:signInWithPassword`: HTTP 200. As claims do token corresponderam a projeto, emissor, UID e e-mail esperados, provedor `password`, sem claim de administrador de plataforma. Tokens de sessão não foram persistidos nem impressos.
- Com o ID token do usuário, as leituras REST de seu perfil e de seu tenant retornaram HTTP 200; o perfil permaneceu `admin`, vinculado ao tenant selecionado e sem `platformRole`. Um caminho sintético válido de outro tenant retornou HTTP 403, sem criar documento de teste. A primeira sonda negativa usou um ID reservado e recebeu 400; esse resultado não foi tratado como teste de autorização aprovado, e a sonda foi corrigida para um ID válido.
- O HTML local que continha o link temporário anterior foi substituído por mensagem sem segredo, com permissão 0600. A senha escolhida não foi adicionada a código, documentação, arquivos `.env` ou snapshots. Evidência sanitizada: `.local/environment-transition/live-homologacao/credential-result.json`.
- Produção não foi acessada nem alterada nesta etapa; não houve escrita de dados de negócio no Firestore, deploy, commit, push, emulador ou seed. A validação foi restrita a Auth e leituras autorizadas de perfil/tenant; funcionalidades dependentes das Functions ausentes continuam sem validação. `check:docs` e `git diff --check` passaram após atualizar o registro operacional.

## 2026-11-19 — Publicação remota da homologação

- Solicitação explícita do usuário para publicar homologação. Projeto confirmado por leitura autenticada: `campanha-ulissis-lima-hml`, número `110983028593`; os dois sites pertencem ao projeto. Base local `main`/`developer`: `5735db4fe9e489a545fceb2fb685bb9007657654`, com alterações de ambientes revisadas e ainda não commitadas. Não houve commit, push ou alteração em produção.
- O preparador gerou `firebase.ci.json` com somente os sites `campanha-ulissis-lima-hml` e `gerenciador-campanha-hml`. `npm run check:deploy` passou com `VITE_DEPLOY_ENVIRONMENT=homologacao` e o JSON público real: frontend e Functions compilaram, com aviso de chunks grandes. O build não usou fixture nem configuração de produção.
- Comando efetivo na raiz: Node.js 22.21.1 executando Firebase CLI 15.30.0, `deploy --project campanha-ulissis-lima-hml --config firebase.ci.json --only hosting,firestore:rules,firestore:indexes --non-interactive`, com seleção explícita da conta autorizada em memória. A identidade da conta e tokens não foram incluídos no log sanitizado. O CLI publicou 586 arquivos por site, compilou/liberou as regras e enviou os índices, encerrando com código 0.
- Releases Hosting: principal `sites/campanha-ulissis-lima-hml/versions/ce876aacef1571f8`, liberada em `2026-11-20T02:32:58.034Z`; secundária `sites/gerenciador-campanha-hml/versions/7832ea2cb5daf98b`, liberada em `2026-11-20T02:32:57.243Z`. A listagem posterior mostrou somente essa release em cada site; não havia release anterior para rollback.
- Regras: release `projects/campanha-ulissis-lima-hml/releases/cloud.firestore`, ruleset `25e109d5-afb4-4004-a800-4ff162065849`. O texto remoto correspondeu byte a byte ao local, SHA-256 `9f70f502eb408242e948be56a4be9e9dd34018572c07608ea2dd6c426ce51f90`. A conferência do perfil importado confirmou vínculo com o tenant, ausência de claims e ausência de correspondência à exceção legada de administrador por e-mail. Leitura anônima do tenant retornou HTTP 403 depois da liberação.
- Índices: a API listou 13 índices no estado `CREATING` na consulta pós-publicação. A aceitação do deploy não foi confundida com índice pronto; não houve polling de conclusão.
- Navegador Chrome/Playwright sem sessão persistida verificou `https://campanha-ulissis-lima-hml.web.app/painel` e `https://gerenciador-campanha-hml.web.app/painel`: HTTP 200, formulário e-mail/senha visível e nenhum erro de página. Raiz e link direto `/emendas` também retornaram 200. O HTML servido nos dois sites teve o mesmo SHA-256 do build local: `7be944a47dbb7adcd54ef92fa427668156d3746e0df8ff8bc1981c62f49ebc88`. Metadados públicos de Auth retornaram 200 e confirmaram o número do projeto de homologação. Nenhum acesso a produção ou requisição externa inesperada foi observado no smoke.
- Limites: nenhuma sessão autenticada foi criada para testar o painel ou as regras com dados de usuário. Functions continuam ausentes, Storage não tem bucket e faturamento permaneceu desativado antes/depois. O CLI avisou que `syncCompletedContractToFinance`, referenciada pelo rewrite de contratos, não existe; manteve o rewrite sem publicar a Function. Não foram criados segredos falsos, copiados segredos de produção ou ativados recursos pagos para contornar esses bloqueios. O CI/CD GitHub/WIF continua pendente.
- Os 105 documentos e a conta Auth não foram recopiados. O Compose local permaneceu ativo. `check:docs` e `git diff --check` passaram após registrar a publicação. Não foram repetidas suítes completas sem mudança de código nem iniciados emuladores ou seeds.

Evidências locais ignoradas em `.local/homologacao-publication/`: recibo, build/log de deploy sanitizado, pré-condições de destino/isolamento, metadados de releases/regras/índices e smoke de navegador com screenshots. A publicação foi parcial quanto aos serviços do ambiente: frontend/regras/índices entregues; backend e Storage ainda dependem de provisionamento autorizado.

## 2026-11-19 — Auth da homologação inicializado e conta importada

- A configuração de Auth foi explicitamente autorizada para a homologação e a única conta vinculada ao tenant escolhido. A documentação oficial de provedores e o código instalado do `firebase-tools` 15.30.0 identificaram a API `firebase:provisionFirebaseApp`, que habilita somente e-mail/senha no app/projeto já existentes. Não foi executado comando de deploy.
- A solicitação foi feita uma vez, com `requestId` e recibo de operação persistidos; uma leitura do recibo confirmou `done: true`. A configuração passou de HTTP 404 para HTTP 200, com e-mail/senha habilitado e senha obrigatória. O subtipo retornado é `IDENTITY_PLATFORM`; `billingEnabled` foi conferido como `false` antes e depois. Nenhum plano, vínculo de cobrança, serviço pago adicional ou recurso de produção foi solicitado.
- Domínios autorizados: os dois domínios Hosting de homologação, seu domínio `firebaseapp.com`, `localhost` e `127.0.0.1`. A atualização preservou os domínios que já existiam. A conferência pública de Auth retornou HTTP 200 e número do projeto correspondente ao app real.
- A retomada foi somente de Auth: conferiu o manifesto, o hash do único UID permitido e os perfis de origem/destino, além do tenant existente. Não executou escrita Firestore nem reaplicou os 105 documentos. As buscas por UID e e-mail no destino não encontraram conflito. Uma conta foi criada com `allowOverwrite: false` e conferida por leitura posterior: mesmo UID/e-mail, perfil `admin` do tenant solicitado, nenhuma claim personalizada ou concessão persistida de administrador de plataforma. Produção recebeu somente leituras.
- Senhas, hashes, salts, tokens, MFA, telefone e claims de produção não foram copiados. Foi gerado um link exclusivo de definição de senha de homologação com `returnOobLink: true`, sem envio de e-mail. O link foi validado em memória contra domínio/API key de homologação e salvo somente em HTML local ignorado, modo 0600; não foi aberto ou consumido. Nenhum segredo ou identidade de login foi incluído nestas evidências textuais.
- Novo smoke Chrome/Playwright sem sessão persistida: `http://127.0.0.1:5173/painel` retornou HTTP 200 e exibiu o formulário de e-mail/senha, sem erros de página. Os SDKs inicializaram em `campanha-ulissis-lima-hml`: Auth em `identitytoolkit.googleapis.com`, Firestore `(default)` com TLS em `firestore.googleapis.com`, Functions em `southamerica-east1` sem emulator origin e Storage em `firebasestorage.googleapis.com` com o bucket declarado de homologação. Auth não tinha usuário atual; não houve tentativa de login autenticado nem leitura de dados pelo navegador.
- HMR já havia aplicado/revertido CSS sem reload no mesmo runtime; nenhuma fonte frontend mudou nesta etapa. O container continuou saudável em `127.0.0.1:5173`, sem reinício ou rebuild. Não foram repetidas suítes completas: a etapa alterou somente Auth remoto autorizado, arquivos ignorados/evidências e documentação. `check:docs` e `git diff --check` foram aprovados.
- Conclusão específica: snapshot Firestore com 105 documentos verificados e uma conta Auth importada. Definir a senha de homologação permanece uma ação do responsável pelo link local; acesso autenticado aos dados não foi comprovado. Storage, Functions, publicação de regras, credenciais de integrações, faturamento e CI/CD remoto continuam pendentes e não foram autorizados por esta etapa.

Evidências ignoradas: `auth-provisioning.json` e `browser-auth-ready.json` em `.local/environment-transition/live-homologacao/`; `auth-result.json` e resumo `completion.json` junto ao manifesto do recorte. O `result.json` anterior permanece como evidência histórica da primeira aplicação, quando Auth ainda estava ausente. Nenhum commit/push/publicação, seed ou emulador foi executado.

## 2026-11-19 — Configuração real, runtime local e snapshot lean autorizado

- Uma terceira conta autenticada passou a listar os dois projetos. Leituras da API Firebase confirmaram homologação `campanha-ulissis-lima-hml` (`110983028593`) e produção `campanha-ulissis-lima` (`682289196715`). O app web de homologação é `1:110983028593:web:5a517c12ddf8042010e0d0`. Seu JSON público real, obtido pela API autenticada, foi gravado em `.env.homologacao`, ignorado e com modo 0600; não contém credenciais administrativas.
- Os dois sites registrados de homologação e os dois sites registrados de produção tiveram propriedade confirmada. Firestore de homologação existe em `southamerica-east1`; a listagem de Functions e de buckets estava vazia; faturamento estava desativado. Auth retornou `404 NOT_FOUND`, mensagem `CONFIGURATION_NOT_FOUND`, na API administrativa, e HTTP 400 na conferência pública de metadados usada pelo frontend.
- Compose de desenvolvimento iniciado na raiz com `.local/environment-transition/control.sh start`, que usa `compose.yaml`, `.env.homologacao` e um override ignorado com a imagem de desenvolvimento verificada. Container `campanha-homologacao-frontend-1`, porta `127.0.0.1:5173`, healthcheck aprovado e reinício `unless-stopped`. Node da imagem 22.23.5 e do host de execução 22.21.1; Firebase CLI usado na descoberta inicial 14.11.2; Compose 2.29.7. O helper oferece `stop`, `restart`, `status` e `logs`. Não houve novo build de dependências.
- Navegador Chrome/Playwright sem sessão persistida abriu `http://127.0.0.1:5173/painel`: HTTP 200, título correto, porém corpo vazio e erro fatal `Remote Firebase Auth configuration is unavailable (HTTP 400).` A tela de login **não** apareceu e os SDKs **não** inicializaram. O resolvedor confirmou somente o projeto de homologação para Auth, Firestore, Storage e origem Functions `https://southamerica-east1-campanha-ulissis-lima-hml.cloudfunctions.net`, sem emuladores. Isso verifica configuração de destino, não disponibilidade ou acesso aos serviços.
- HMR real de CSS aplicou e reverteu uma propriedade de teste sem recarregar o documento; o arquivo foi restaurado byte a byte. Nenhuma conta real foi usada para login e não houve chamada de negócio no smoke. A URL ficou servida, mas o ambiente não está funcional enquanto Auth estiver ausente.
- O usuário solicitou separadamente snapshot lean de um tenant de mandato e incluiu expressamente suas contas Auth. A seleção retornou exatamente um tenant, um perfil e uma conta Auth. `scripts/firestore-lean-snapshot.mjs plan` preparou 105 documentos sanitizados (1.138.636 bytes), ano 2026: tenant/perfil, monitor, 40 notificações, 12 datas de pagamento, 20 notificações de programas, um escopo com 12 emendas e seis fontes, sete snapshots de fontes, uma despesa, estado de pesquisa e duas pesquisas. Nenhuma coleção atingiu o limite amostral configurado.
- A auditoria local contou zero campos de segredo, e-mails reais, blobs, referências ao projeto de produção ou vínculos a outro tenant no arquivo preparado. Não há payload Auth persistido. A política conserva apenas UID/e-mail de login/verificação/estado para futura importação remota de Auth; senhas/hashes/tokens/claims não são copiados.
- `apply` foi executado uma vez e criou **105 documentos**, todos conferidos por leitura posterior contra o recorte. Nenhum documento foi sobrescrito ou excluído. Produção recebeu somente leituras. Resultado parcial: `authCreated: 0`, `authPending: 1`, `complete: false`, pois a consulta da configuração Auth do destino retornou 404. Não houve tentativa de habilitar cobrança ou Identity Platform para contornar isso. A retomada explícita usa o mesmo manifesto e confere documentos existentes antes de qualquer escrita.
- O destino não tinha release `cloud.firestore` (HTTP 404) e recusou leitura anônima do caminho de tenant (HTTP 403), coerente com negação padrão. Nenhuma regra foi publicada. Acesso do cliente após ativar Auth ainda depende de publicação autorizada das regras de isolamento e das Functions necessárias; o snapshot não concede acesso por si só.
- Validações da nova ferramenta: 16 testes focados aprovados com transporte simulado, incluindo conflito sem sobrescrita, isolamento, sanitização, Auth mínimo, retomada, commit incerto sem retentativa, tipos Firestore e recusa de política de regras divergente. Lint passou sem erros, com avisos existentes; documentação e `git diff --check` aprovados. Não foram repetidos os testes completos já aprovados nem iniciados emuladores.
- Pré-requisitos remotos: contas de runtime/deploy da homologação existem e estão habilitadas. Provider WIF está ativo, mas sua condição e o vínculo federado da conta usam `EstratosTech/gerenciador-campanha-mandato`, divergente do nome real `Estratos-Tech/gerenciador-campanha-mandato`. Secret Manager respondeu `403 SERVICE_DISABLED`. Produção não listou pools WIF. GitHub continuou sem environments/variáveis e com bloqueio de plano para ler proteção de branch. Nenhuma dessas configurações foi alterada.
- Preparação revisável: `.local/environment-transition/live-homologacao/provisioning-plan.json` registra provider/domínios de Auth, bucket real previsto e região proposta, identidade/runtime, correção esperada de WIF e variáveis/proteções GitHub; `auth-config.expected.json` contém somente a configuração esperada, não aplicada. `functions/.env.campanha-ulissis-lima-hml`, ignorado, fixa a origem verificada e mantém contratos desabilitados sem endpoint aprovado.

Evidências ignoradas: `.local/environment-transition/live-homologacao/` e `.local/firestore-lean-transfer/`. Manifesto do recorte: SHA-256 `d90ed7f0d0b6605bd96ce12302b696f8bf570ffc315d0c42636b771edb953335`; `result.json` diferencia a cópia Firestore concluída da conta Auth pendente. Não houve commit, push, deploy, alteração de produção, seed, emulador ou recurso pago. A `main` e as referências de recuperação foram preservadas.

## 2026-11-19 — Nova conferência de acesso após ativação informada

- A autenticação Firebase CLI está válida para duas contas. As listagens de projetos tiveram sucesso, mas não incluíram `campanha-ulissis-lima-hml` nem `campanha-ulissis-lima`. A consulta autenticada de apps web da homologação retornou `403 PERMISSION_DENIED` nas duas contas. Nenhuma identidade pessoal ou token foi registrado nas evidências.
- As consultas de Hosting dos dois projetos retornaram 403; o endpoint público de configuração da homologação retornou 404. A leitura do provider WIF de homologação também retornou 403 para ambas as contas. Esses resultados não comprovam inexistência de recursos; indicam que o acesso disponível não permite verificá-los.
- A nova leitura do GitHub continuou sem environments e variáveis de repositório; proteção da main retornou 403 por exigência de plano compatível. Não houve alteração remota.
- A imagem de desenvolvimento existente foi comparada por SHA-256 com os 666 arquivos do frontend, configuração pública compartilhada e locks atuais, sem divergências. Ela foi referenciada por uma tag local própria e um override Compose ignorado, evitando reinstalar dependências com menos de 600 MB livres. O controle local passou em `bash -n`; isso prepara o início, sem comprovar execução do aplicativo.
- `main`, `developer` e `origin/developer` permanecem em `5735db4fe9e489a545fceb2fb685bb9007657654`; as duas referências de recuperação foram conferidas e preservadas. Não houve commit, push, publicação, seed, emulador ou leitura/escrita de dados de usuários.
- A configuração pública real de homologação permanece indisponível. Nenhum container está ativo; HTTP, login e HMR com backend real ainda não foram validados. A URL prevista `http://127.0.0.1:5173/painel` continua indisponível. É necessário acesso ao projeto ou o JSON público real do seu app web para prosseguir com a ativação local.

Evidências locais ignoradas: `.local/environment-transition/live-homologacao/` contém resultados sanitizados de acesso, comparação da imagem e override; `.local/environment-transition/control.sh` oferece `start`, `stop`, `restart`, `status` e `logs` para usar após a configuração real de homologação. A preparação não altera o contrato canônico de Compose descrito em [Operação](operations.md).

## 2026-11-19 — Correções após revisão independente dos ambientes

A revisão da entrega não commitada identificou dois destinos fixos de produção, a recusa indevida de Hosting secundário e adaptadores públicos não simulados na integração. As quatro áreas foram corrigidas na raiz, sem modificar refs, publicar código ou acessar produção.

- Contratos: `functions/src/index.ts` delega o POST a `functions/src/contract-roster-sync.ts`. `CONTRACT_ROSTER_SYNC_URL` é obrigatório; projeto/origem/caminho são validados antes de ler o segredo ou emitir HTTP; homologação recusa os destinos de produção e redirecionamentos não são seguidos. Não foi inventado um serviço externo de contratos de homologação.
- WhatsApp: `app/whatsapp-assistant-settings.tsx` exibe o webhook derivado do projeto Firebase selecionado, por `lib/firebase-endpoints.mjs`. Há regressões de renderização para os dois projetos e recusa de projeto desconhecido.
- Hosting: `APPLICATION_ORIGIN` aceita somente os sites registrados do projeto selecionado, inclusive os secundários, com HTTPS e sem URL de outro projeto. Runtime não registrado é recusado. O registro público único está em `functions/src/firebase-environments.json`, compartilhado com frontend e Functions; propriedade e disponibilidade atuais desses sites ainda precisam de reconfirmação remota.
- Integração: o teste do monitor agora simula `collectiveMonitor`; cache hit e cache miss contam/rejeitam chamadas a adaptadores de Câmara/Transferegov e Fetch mesmo quando o handler captura erros. Os cinco arquivos de integração e os scripts npm carregam o bloqueio comum de rede antes dos adaptadores. Tentativa externa não simulada faz o arquivo falhar, inclusive se a exceção for capturada; fixtures loopback/Unix e mocks explícitos continuam permitidos.
- Docker: o contexto inclui somente o JSON público de `functions/src`, sem copiar código backend/configuração do host. A primeira verificação detectou uma exceção de ignore ampla; ela foi corrigida e a inspeção passou. O frontend compilou dentro do contexto filtrado, reutilizando a imagem de dependências cujo lock é idêntico. Não foi reinstalada uma camada de dependências inalteradas com apenas 1,7 GB livres; isso não é uma reconstrução completa dos dois alvos padrão.

| Verificação nesta correção | Resultado |
| --- | --- |
| Suíte unitária completa (`node scripts/test-unit.mjs`, após build) | 368/368 aprovados |
| Regressões focadas finais de contratos, origens e rede | 14/14 aprovados após o último ajuste de Hosting |
| Regressões focadas incluindo renderização WhatsApp | 32/32 aprovados antes da inclusão do caso adicional do runner Node |
| Bloqueio de rede isolado | 5/5 aprovados, incluindo runner Node real que falha após tentativa externa capturada |
| `npm run test:ci-config` | 56/56 aprovados |
| `npm run check:build` e build final das Functions | aprovados |
| `npm run lint`, `npm run check:docs`, `git diff --check` | aprovados |
| Contexto Docker filtrado e build frontend com lock existente idêntico | aprovados |
| Sintaxe dos cinco arquivos de integração | aprovada |

A suíte Firestore não foi executada nesta correção, em respeito à orientação de não iniciar emuladores. Seus mocks, entrada de preload e arquivos foram ajustados; a execução completa em ambiente isolado autorizado continua necessária para aceite da integração. Não foram iniciados seed, servidor na porta 5173, login remoto ou chamadas a contratos/Meta reais. Sem commit, push, deploy ou recursos remotos.

As pendências externas permanecem separadas destas correções: reautenticação Firebase, configuração pública real e serviços da homologação, comprovação do endpoint de contratos e da associação dos sites, além de ambientes/variáveis/proteções/identidades GitHub. Nenhuma credencial ou endpoint de homologação foi inventado. Evidências locais: `.local/environment-transition/review-fixes/`, incluindo `report.json`, logs e patch relativo ao snapshot revisado; esses artefatos temporários não são versionados.

## 2026-11-19 — Nova base de main e ambientes Firebase remotos

- A `main` local em `/home/eu/gerenciador-campanha-mandato` foi reposicionada de `100dbb9b7ff212d6bd3d1ed8b6e0f02561ca4839` para `5735db4fe9e489a545fceb2fb685bb9007657654`, igual à `developer` e à `origin/developer` atualizadas. As antigas mudanças de main não foram incorporadas à nova implementação.
- Recuperação: branch `recovery/main-before-developer-20261119T220800Z`; alterações anteriores do checkout preservadas em `refs/recovery/main-worktree-20261119T220800Z` (`6e9cccb35d1c7381056d69eee18add9c4fd65646`). Nenhum commit ou push foi executado; `origin/main` permanece em `ea5dd3feb87a815cf2b856a7d348ab0ce76a82ba`.
- Projetos configurados: homologação `campanha-ulissis-lima-hml`, número `110983028593`, identificado no alias/registro versionado de provisionamento de 18/11 da branch remota `codex/docker-homologacao-emendas`; produção `campanha-ulissis-lima`, número `682289196715`. Não foram criados recursos remotos.
- Mudanças: configuração pública obrigatória e sem fallback, bloqueio de produção em dev/loopback, contas/URLs de Functions resolvidas pelo projeto, Compose com frontend remoto para ambos os ambientes, remoção de runtime de emuladores, scripts/contas de seed e snapshots de demonstração, CI/CD com ambientes e proteções explícitas. Decisão registrada no ADR 011.

| Verificação executada | Resultado |
| --- | --- |
| `npm run setup` | dependências dos dois locks instaladas; locks inalterados |
| `npm run lint` | aprovado, sem erros; avisos preexistentes preservados |
| `npm run check:docs` | aprovado |
| `npm run check:build` | frontend e Functions compilados com fixture exclusiva de validação |
| `npm run test:unit` | 353/353 aprovados; fetch externo bloqueado nos unitários |
| `npm run test:ci-config` | 56/56 aprovados, incluindo resolução de destinos, política GitHub e parsing dos dois Composes |
| actionlint 1.7.7 | workflow aprovado, sem exceção para condição constante |
| Build Docker development e production | aprovados; produção compilada com sua configuração pública real |
| Healthchecks dos dois Composes | aprovados em containers temporários de validação |
| Guardas Docker | configuração ausente, projeto cruzado, produção em dev e flag de emulador recusados antes de servir a aplicação |
| Navegador/HMR | login renderizado com fixture de homologação; Auth/Firestore/Functions/Storage remotos coerentes e metadados de chave Auth de outro projeto recusados (mocks); CSS aplicado/revertido sem reload; produção bloqueada em loopback |
| Deploy manual sem ambiente | recusado antes de chamar Firebase |
| `git diff --check` | aprovado |

Limites: a validação de navegador usou configuração fictícia exclusivamente de teste, com requisições remotas bloqueadas; não comprova login ou disponibilidade do backend de homologação. A suíte de integração não foi executada nesta máquina: permanece isolada no job de CI, sem iniciar emuladores como backend local. O CI/CD remoto não foi executado porque não houve commit/push/publicação.

A listagem dos projetos Firebase retornou HTTP 401; a renovação OAuth retornou 400. Nenhuma configuração pública real de homologação foi encontrada nos arquivos locais disponíveis. O endpoint público de configuração do Hosting de homologação retornou 404. O registro anterior informa provisionamento parcial e bloqueio de faturamento/Auth/Functions/Storage; seu estado atual não pôde ser reconfirmado sem reautenticação.

A API GitHub retornou listas vazias de environments e variáveis de repositório. A leitura de proteção de branch retornou HTTP 403 com exigência de plano compatível. O CD permanece dependente da ativação explícita e da configuração externa de environments, variáveis, WIF/IAM e aprovação de produção.

Os containers anteriores de demonstração/produção local e os containers de teste foram retirados; volumes não foram apagados. O desenvolvimento não foi deixado com fixture nem com produção como substituto. A URL prevista é `http://127.0.0.1:5173/painel`, ainda indisponível até fornecer a configuração pública real da homologação e confirmar seus serviços. Logs e evidências locais ficam em `.local/environment-transition/`, fora do Git.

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

## 2026-11-25 — Revisão local antes da publicação

A composição foi conciliada com a developer em 17555f5 no checkout de revisão e na branch local codex/cartao-03-validacao-socio-20261125. Foram preservados o build sintético centralizado, as fixtures atuais e o bloqueio de rede externa nos testes integrados.

Os testes reproduziram a perda de eventos quando o inteiro teor chegava após outra coleta bem-sucedida, a expressão dividida por quebra de linha no PDF e um lote de 400 observações com 12 MB de corpos. A implementação passou a recuperar eventos posteriores à linha de base, normalizar quebras de linha dentro do campo e dividir lotes por bytes. A agenda de boletins passou a declarar timeout de 540 segundos, concorrência unitária e retomada da janela por retentativas após esgotar o orçamento de 480 segundos. O Gmail recebeu timeout por chamada. Um teste com relógio virtual reproduziu 600 destinatários e a retomada sem duplicar os 480 envios já confirmados. Os adaptadores de Câmara e Senado passaram a preservar datas civis sem atribuir meia-noite como hora oficial.

O cenário de agenda autenticada e entrega real por e-mail continua dependendo do ambiente e das credenciais de homologação. O produto foi verificado com emulador e transporte simulado. A cobertura integral de fontes e a confirmação de horário de extras do DOU continuam limitadas às evidências disponíveis.


## 2026-11-25 — Conciliação com o catálogo certificado do DOU

O ensaio público de 24/11 encontrou a edição regular 220 e as extras 220-A e 220-B tanto no índice HTML quanto no catálogo certificado. Os PDFs certificados somam 156, 2 e 31 páginas, respectivamente. Os atos do índice começam em 87, 2 e 11 páginas distintas nessas edições. Os 23 títulos indexados da extra B foram encontrados nas respectivas páginas do PDF certificado completo. Uma leitura inversa das 31 páginas, pela posição e pelo padrão dos cabeçalhos dos atos numerados e dos despachos presidenciais, encontrou as mesmas 23 rubricas, incluindo publicações agrupadas. A conciliação é específica dessa edição e desses padrões de impressão. Nas páginas 29 a 31 foram observadas continuações e anexos. Dados de criação, modificação e assinatura observados no PDF não comprovam o horário oficial de publicação. O portal diário INLABS exibiu manutenção na consulta.

Na edição regular 220, a Portaria CGPCIND 2.465 aparece na página 59 do PDF. No HTML ela está agrupada no artigo da Portaria 2.464, sem linha própria no índice. A Resolução CEP 25 começa na página 2 do PDF e o índice indica a página 5. A verificação do catálogo e do intervalo de páginas não comprova enumeração de atos individuais.

Um teste automatizado reproduziu a virada de data com uma edição extra do dia anterior e parte do índice malformada. A coleta reteve o ato válido e seu identificador oficial. O ensaio certificado registra divergência quando falta uma edição em uma das duas fontes.


## 2026-11-25 — Registro das 27 casas e comissões federais

O registro local passou a conter 27 fontes das casas estaduais e do DF, Câmara, Senado, DOU e duas fontes de comissões. O teste de seleção confirmou 32 fontes distintas com todas as UFs e eliminou escolhas repetidas. As amostras de comissões confirmaram reunião e item de pauta na Câmara, além de reunião, resultado e relatório do colegiado no Senado. As lacunas de transcrição, horário de revisão e descoberta incremental permanecem sinalizadas por fonte.

Na ALEPA, a amostra de duas páginas confirmou onze fichas e onze PDFs. Uma regressão reproduz o dia final incluso na resposta do portal. Outra separa moção e projeto com o mesmo identificador numérico. Na Alesp, um detalhe de outro processo foi rejeitado e a publicação identificada na listagem foi preservada sem o corpo divergente. PR e MA usam edições oficiais com escopos específicos de publicação. A listagem paginada da ALERJ e a ficha do PL 8.548/2026 foram reproduzidas por HTTPS, com ementa e texto oficial. A data de publicação permaneceu sem hora. A cobertura da ingestão continua variável conforme o [contrato de cada fonte](integrations.md#fontes-do-monitor-legislativo).

O emulador Firestore executou 59 casos de integração. Um ensaio com Firestore e Storage conferiu os bytes e o hash da evidência e os caminhos isolados de dois gabinetes fictícios. O remetente e a agenda autenticada do Firebase HML continuam pendentes de validação.

## 2026-11-25 — Integração local do Cartão 03 com a main atual

A revisão usa a main `8a5518852f33af5f8a9c49912613eb6d803beaac` em checkout separado, na branch exclusivamente local `codex/cartao-03-integracao-main-local`. O checkout anterior, baseado em developer, foi preservado. Os conflitos foram conciliados sem restaurar módulos removidos da main. Monitor e boletim resolvem a conta de execução pelo projeto selecionado; o Gmail usa o segredo dedicado do Secret Manager, conforme a arquitetura atual. A Callable segue o acesso de transporte das demais Callables e exige administrador autorizado no handler.

A conferência de envios foi integrada à interface e à Callable. O administrador registra evidência do Gmail para confirmar envio ou liberar retentativa; a identidade da entrega é resolvida no gabinete autenticado. A auditoria transacional em subcoleção preserva comprovantes de incidentes sucessivos. Testes verificaram paginação de 101 entregas, ausência de exposição entre gabinetes, reserva ativa/expirada, comprovante inválido, repetição idempotente e reparo da fila sem novo envio.

As primeiras rodadas expuseram falta de inicialização no novo teste, datas vencidas em fixtures antigas do WhatsApp, comparação intermitente de timestamps e incompatibilidades Windows. Foram corrigidos o teste de inicialização, a data futura da fixture e a comparação de payloads com validação individual dos timestamps. O empacotador local usa junction no Windows quando as dependências existem. O teste de rejeição de links continua verificando a proteção com uma junction. `.gitattributes` mantém LF no workflow; seus bytes seguem exatamente o blob da main e o hash protegido permanece inalterado. Nenhuma verificação de publicação foi desativada.

No Node 22.23.5, a rodada final passou **678 testes unitários, 60 testes de integração Firestore e 56 testes de configuração CI**, sem casos ignorados. Os 87 testes dirigidos de portabilidade e barreiras de publicação também passaram e estão incluídos na suíte geral. `check:build` compilou frontend e Functions com fixture sintética; lint passou com avisos preexistentes, documentação e `git diff --check` passaram. O navegador executou componente/cliente reais com Callable simulada e rede interceptada. Firestore e Storage efêmeros preservaram bytes, hash e caminhos separados para dois gabinetes fictícios, com bloqueio de rede externa no processo de teste. Os logs desta rodada estão no diretório local `Documents/Codex/2026-11-25/mandato-prime/outputs`, sob prefixo `cartao-03-main-`.

Esta evidência confirma integração local, não certifica operação remota ou completude das fontes. Permanecem a comprovação de cobertura integral do DOU e das lacunas declaradas pelos conectores, a hora oficial das extras posteriores da mesma data e a validação autenticada da agenda e do Gmail. O piloto Executivo DF/SP e sua expansão continuam sujeitos à sequência de aceite definida na especificação. Não houve commit, push, PR, deploy, envio real de e-mail ou escrita em banco remoto. A main e a produção não foram alteradas.

## 2026-11-25 — Correções locais de DOU e conectores legislativos

Na mesma branch local `codex/cartao-03-integracao-main-local`, base main `8a5518852f33af5f8a9c49912613eb6d803beaac`, foram reproduzidos e corrigidos: perda de dias anteriores a ontem após interrupção do DOU; bloqueio indevido de datas quando um ato está comprovadamente fora do recorte; leitura integral de respostas antes de verificar tamanho; listas SAPL com total positivo e continuação ausente tratadas como completas; e perda do restante de lotes do Senado acima de 100 processos. A retomada do Senado preserva falhas que saem da listagem e reconhece novas revisões de processos já detalhados. Os checkpoints continuam internos e a deduplicação das ocorrências permanece vigente.

O adaptador da Câmara foi separado do catálogo para validar paginação, repetição, erros parciais e leitura limitada durante o stream. A documentação oficial e uma consulta delegada ao histórico mostraram que 75 tramitações podem vir sem paginação; o antigo alerta automático em 15 itens foi removido. A ALESP passou a obter o PDF público do documento inicial do Sem Papel com validação de número/ano, página e URL. Foram corrigidas a conversão de campos numéricos de identidade e a sinalização de truncamento. A ALESC descarta detalhe de outra proposição ou de origem divergente. Limites de texto/evidência e descoberta de movimentos antigos continuam declarados nas integrações.

Foi criado um auditor de ZIP XML local, sem login, download, banco ou e-mail. O download de leitura do arquivo público oficial de outubro (`S01102026.zip`, 51.357.463 bytes, SHA-256 `5d85a0519eaa256b13361145d6412a40f6a3aa7b707d592d86157eb4638b7469`) foi feito fora do repositório. O auditor selecionou 341 XMLs de 01/10/2026 diretamente do ZIP mensal, ignorando 7.516 XMLs de outras datas, sem rejeições. Conservou os 27 documentos sem título próprio com aviso de contexto. O recorte contém a regular 186 e extras 186-A, 186-B e 186-C. `id` e `idMateria` são distintos; a comparação com o índice HTML dessa data não encontrou equivalência numérica direta, portanto não há união automática de identidades nem ativação desse arquivo como origem do coletor. A coincidência de contagens não certifica enumeração de atos individuais. Os campos observados não comprovaram a hora oficial de publicação; o horário de atualização de um arquivo não a substitui.

Verificação central no Node 22.23.5: **708/708 testes unitários**, **60/60 integrações Firestore**, **56/56 testes de configuração CI**, e **1/1 cenário adicional Firestore/Storage** passaram, sem casos ignorados. O cenário adicional persiste checkpoints, recupera falha, verifica bytes/hash e separa dois gabinetes fictícios sem reabrir entrega já enviada. `check:build` compilou frontend e Functions com fixture sintética. Lint passou com avisos preexistentes; documentação e `git diff --check` passaram. Os testes automatizados usaram mocks e rede externa bloqueada; o ZIP oficial foi analisado offline em processo também com bloqueio de rede. As leituras de fontes públicas foram pesquisas separadas, sem escrita remota. Logs locais desta etapa: prefixo `dou-conectores-` no diretório `Documents/Codex/2026-11-25/mandato-prime/outputs`.

O usuário confirmou que o acesso ao INLABS precisa ser preparado. O procedimento e a separação entre histórico público e acesso diário autenticado foram documentados; não houve cadastro, login, provisionamento de segredo ou configuração remota. Permanecem pendentes a disponibilidade/validação da origem XML diária, a conciliação de identidades para sua ingestão, a hora oficial das extras, as lacunas declaradas de cobertura das fontes e a homologação real de agenda/Gmail. Não houve commit, push, PR, deploy, e-mail real ou escrita em banco remoto.

## 2026-11-26 — Ensaio da semana e correções de Câmara, SAPL e SUS

Ambiente exclusivamente local, na branch `codex/cartao-03-integracao-main-local`, base main `8a5518852f33af5f8a9c49912613eb6d803beaac`. A varredura de leitura pública consultou as 32 fontes para 23–26/11/2026 com saúde mental, orçamento, SUS e crédito suplementar. Foram obtidos 5.044 eventos datados no período, com cobertura parcial; limites do ensaio de tempo/requisições foram separados dos limites do próprio conector. Não houve commit, push, PR, deploy, envio real de e-mail ou escrita em banco remoto.

O ensaio reproduziu títulos da Câmara sem número/ano e rejeição de documentos SAPL cujo link HTTP possui variante HTTPS no mesmo host. As regressões falharam antes das correções. Títulos agora preservam os campos numéricos; ano zero de documento acessório é omitido na apresentação sem presumir outro ano. O SAPL consulta a variante HTTPS do mesmo host e preserva a URL recebida no payload, recusando credenciais, porta divergente e outros hosts. Após a correção, as leituras dirigidas de AC e AM retornaram `ok` no contrato do conector; AL permaneceu parcial. Isso não certifica cobertura integral das fontes.

O solicitante decidiu que SUS exige palavra inteira. A regra foi aplicada com limites Unicode, mantendo OU, normalização de acentos/caixa e a correspondência dos demais termos. A reavaliação do material disponível, incluindo textos recuperados no SAPL, encontrou 264 correspondências e excluiu 419 que dependiam exclusivamente de SUS dentro de outra palavra. Não são 264 atos certificados individualmente nem uma contagem exaustiva de novidades. O PL 5972/2026 foi conferido com o registro oficial capturado e com leitura independente. O RIC 3067/2026 foi comprovado independentemente, mas não apareceu no recorte capturado sob o orçamento de requisições, evidenciando a incompletude. Atividades de comissão não foram usadas como prova de hora de publicação de pauta.

Verificação final em Node 22: **712/712 unitários**, **60/60 integrações Firestore**, **56/56 testes de configuração CI** e **1/1 cenário adicional Firestore/Storage** passaram. Os 36 testes dirigidos de Câmara/core/SAPL estão incluídos na suíte unitária. Um replay offline final de 57 ocorrências reais amostradas conferiu núcleo, isolamento em store de memória, deduplicação, linha de base sem retroativos e decisões/renderização do boletim parcial ou vazio. Esse replay não enviou e-mail nem substitui integração persistida. `check:build` compilou frontend e Functions com configuração sintética; lint passou com avisos existentes, documentação e diff foram verificados. O primeiro `check:deploy` sem configuração Firebase foi corretamente recusado e não foi usado como aprovação. Os testes automatizados e o replay bloquearam rede externa; as consultas públicas ocorreram em processos separados. Evidências locais: `Documents/Codex/2026-11-26/mandato-prime/outputs/resultado-semana.txt` e logs/resumos `semana-*`.

O DOU teve índices intermitentes/indisponíveis e nenhum ato elegível capturado: isso não prova ausência de atos. A consulta independente confirmou somente a página inicial da edição regular de 23/11. Permanecem sem comprovação a cobertura diária integral e a hora oficial das extras. A consulta web ao INLABS expirou e o acesso diário continua não configurado/integrado. SP/SC restringiram a janela a dois dias; PDFs, movimentos antigos e enumeração de outras casas continuam com as lacunas declaradas. Agenda e Gmail autenticados, piloto Executivo DF/SP e expansão posterior não foram homologados nesta etapa. O resultado do sistema é parcial e não autoriza declarar o projeto integralmente concluído.
