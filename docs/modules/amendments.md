# Módulo Emendas e Pesquisa Legislativa

## Objetivo

Consolidar evidências oficiais sobre emendas do parlamentar vinculado ao tenant, monitorar atualizações e permitir pesquisa legislativa sem afirmar mais do que as fontes comprovam.

## Identidade e autorização

O módulo é destinado a administradores autorizados do tenant. O backend resolve a identidade parlamentar e o código orçamentário do cliente. Um nome ou código enviado pelo navegador não autoriza consulta de outro parlamentar.

## Fontes

- Portal da Transparência: execução e documentos de pagamento.
- SIOP: orçamento, autoria, beneficiários, impedimentos, bloqueios e histórico de pedidos.
- Transferegov: planos e instrumentos relacionados.
- InvestSUS/FNS: recursos de saúde vinculados pelo código completo da emenda. FNAS e FNDE estão `not_connected` até confirmação de contratos oficiais adequados; consulte [Integrações](../integrations.md#viabilidade-das-fontes-setoriais-de-emendas--12112026). EstruturaSUAS e SIMEC/FNDE são IDs de snapshots legados, não fontes consultadas pelo fluxo novo.
- Câmara, Senado e referências legais: pesquisa legislativa.

Valores de fontes distintas não devem ser somados sem equivalência semântica comprovada.

Valores monetários apresentados em cards, detalhes, evidências textuais, conflitos, documentos e memória de cálculo usam reais no padrão brasileiro (`R$ 1.234,56`); valores ausentes permanecem identificados como não informados. O payload original da fonte preserva sua representação publicada para auditoria. Códigos de emenda, documentos, CNPJ, exercícios e percentuais não recebem formatação monetária.

## Consolidação

A busca individual lê a visão materializada descrita no [ADR 010](../adr/ADR-010-visao-materializada-emendas.md). Quando o cadastro do tenant contém o código oficial do autor, a leitura usa esse código e confere ano e autor nos metadados do escopo, sem consultar novamente os catálogos externos; cadastros sem código mantêm a validação oficial como fallback. O cache vencido permanece legível com estado explícito; falhas de fonte não convertem o snapshot anterior em lista vazia.

A lista individual usa cards responsivos por emenda, com código, RP, beneficiário ou quantidade, situação, valor pago publicado, data do último documento de pagamento e uma ação de detalhes. Frescor e cobertura aparecem uma vez acima da lista. O modal mostra primeiro identificação, valores e beneficiários; documentos, linha do tempo e evidências vêm em seguida; cobertura das fontes e memória de cálculo encerram o detalhe. Atribuição ao parlamentar aparece como valor separado somente quando difere do total. Seções técnicas ficam fechadas por padrão.

O detalhe da emenda oferece navegação lateral por emendas da página, documentos e beneficiários, com botões e teclas de seta para avançar e voltar. No celular, o índice abre sob demanda. Listas extensas do detalhe e de seus painéis recolhíveis são paginadas a cada dez itens. Os identificadores de documento, beneficiário/CNPJ e registro da memória de cálculo abrem uma vista contextual com os dados já obtidos e a fonte correspondente; documentos do Portal podem ser consultados pelo fluxo autorizado existente. CNPJs publicados são exibidos na forma `00.000.000/0000-00`. A vista do beneficiário aponta outras emendas carregadas na mesma página que publiquem o mesmo identificador, sem representar uma busca global. Registros de origem oferecem acesso ao payload original preservado, formatado para leitura, sujeito à autorização já aplicada pela Callable. Quando a fonte só publicou o identificador, a interface explicita a lacuna, sem inferir identidade, pagamento ou vínculo adicional. A troca de emenda respeita o exercício e o tenant já selecionados. O cache local de detalhes segue a decisão do [ADR 010](../adr/ADR-010-visao-materializada-emendas.md).

Na consulta detalhada, o SIOP publica `classificacao.emenda` com oito dígitos, sem o prefixo do exercício. A resposta bruta é vinculada à emenda pelo código de oito dígitos, exercício e autor publicados; o ID do registro é composto pelo sistema a partir de emenda, programação, dotação e beneficiário e não precisa aparecer literalmente no JSON. A vista do registro mostra o item e o detalhamento correspondentes e permite abrir a resposta original completa. Uma resposta do SIOP pode conter itens de outras emendas do mesmo autor; a vista destacada usa apenas a combinação do registro selecionado. Evidências de consultas anteriores a essa associação exigem nova consulta detalhada para ganhar essa referência, sem preencher a lacuna por inferência.

O topo dos detalhes mostra o caminho clicável percorrido dentro da emenda. Ao abrir um documento, registro ou beneficiário a partir do item atual, o caminho preserva essa origem; ao escolher outro ramo na navegação lateral, retorna à emenda e ao novo item. Abrir outra emenda inicia um novo caminho. Em coletivas, a ficha do beneficiário mantém a emenda como origem. Para IDs completos de registros SIOP, o tooltip separa código da emenda, sete classificadores da programação, cinco classificadores da dotação e CNPJ do beneficiário, seguindo o [formato publicado pelo SIOP](https://orcamento.dados.gov.br/siopdoc/doku.php/api:impositivo). Esses segmentos são códigos, não quantias em reais.

Na ficha contextual de beneficiário de emenda coletiva, registros da mesma emenda são associados somente quando publicam o mesmo CNPJ completo. Nome e localidade encontrados em outro registro associado são exibidos com as fontes e referências de origem; valores continuam separados por registro. Sem esse vínculo, a ficha mantém a lacuna explícita. Essa associação não consulta um cadastro geral de CNPJ nem estabelece vínculo com emendas fora da consulta.

O valor empenhado consolidado e o número de cada nota de empenho são evidências distintas. O número só aparece quando um documento NE identificado foi retornado; durante a consulta de detalhes, a interface indica que os documentos ainda estão sendo carregados. Se a fonte falhar, a mensagem informa indisponibilidade; se publicar valor empenhado sem uma NE identificável na consulta, a interface preserva o valor e explica a ausência do número, sem inferir que não houve empenho.

Na abertura da tela, contexto parlamentar, estado do monitor e catálogo de programas carregam de forma independente: a busca individual começa assim que os anos do contexto ficam disponíveis, sem aguardar programas externos. O backend lê em paralelo os documentos independentes do estado e devolve somente metadados das fontes; as linhas permanecem nos snapshots e na visão materializada, sem serem retransmitidas no carregamento inicial. A interface indica separadamente a espera do contexto, a leitura do cache e a atualização das fontes, e abre os resultados durante a busca. Em “Todas”, as coletivas só consultam APIs depois da ação “Consultar emendas coletivas”; selecionar um tipo coletivo específico também inicia sua consulta. O filtro RP6 não consulta coletivas.

Recarregar a página reinicia o estado do navegador e solicita novamente contexto, estado e lista individual ao backend; a lista individual relê o cache persistente. A lista de coletivas consulta APIs oficiais somente após a escolha do usuário, com uma solicitação compartilhada durante a remontagem em modo de desenvolvimento para evitar duplicação. Os alertas de programas leem o snapshot e podem iniciar uma atualização se a linha de base estiver ausente ou vencida. A consulta completa das fontes individuais ocorre no monitor ou em “Atualizar emendas”.

Uma segunda solicitação de atualização durante a coleta ativa usa o mesmo snapshot e recebe estado `refreshing`; o lock do monitor expira para permitir recuperação. A chave da visão e os eventos do cache não contêm credenciais.

- Preservar a fonte e o identificador de cada evidência.
- Código, ano e autor devem ser validados antes da união.
- Campo ausente não equivale a zero.
- Falha de uma fonte mantém resultado parcial e aviso explícito.
- Pagamento documentado tem prioridade sobre explicações orçamentárias, sem provar crédito em conta.
- Remanejamento só pode ser rotulado quando a evidência do histórico satisfizer todas as condições implementadas; casos ambíguos permanecem sem inferência.
- Impedimento ou bloqueio parcial não comprova ausência total de execução.

## Assistência IA sobre o retrato da emenda

Cada card individual com emenda na visão materializada oferece **O que fazer** e **Limites da consulta**, com botões independentes de geração. “Limites” descreve cobertura, frescor, lacunas e conclusões que o retrato daquela emenda não permite; não é uma configuração de cotas. A abertura da lista apenas recupera resultados persistidos: nunca solicita geração automaticamente. Esta assistência não se aplica às coletivas fora da visão materializada individual.

- A Callable `createPerson`, com `action: amendments`, encaminha `amendmentsAction: assistanceGet` ou `assistanceGenerate`. O contrato contém `tenantId`, `year`, código completo `amendment`, `kind` (`whatToDo` ou `queryLimits`) e `clientRequestId` opcional. A autoria e o retrato são resolvidos pelo backend, não aceitos do navegador.
- As duas operações exigem perfil persistido ativo, administrador com escopo permitido, tenant ativo e vínculo ao tenant ou papel explícito de administrador da plataforma. Não usam exceção nominal por email. Ano, autor e código da emenda precisam coincidir com o documento persistido.
- O resultado válido é salvo junto à emenda e reutilizado ao reabrir a tela ou repetir a solicitação. A geração não altera valores oficiais nem o `updatedAt` da emenda. Estrutura dos campos: [Modelo de domínio](../domain-model.md#mandato-e-fontes-públicas).
- Quando uma materialização altera o conteúdo ou desativa a emenda, remove a assistência. A leitura também apaga resultados cuja atualização da emenda seja posterior à geração, ou cuja versão de origem não corresponda mais ao documento. O fingerprint inclui dados usados no prompt e metadados do escopo, inclusive cobertura das fontes e data do retrato: mudanças nesses metadados invalidam a assistência mesmo sem alteração dos valores da emenda. A transação final relê escopo e emenda; uma atualização descarta a resposta de IA ainda em trânsito, sem disparar nova geração. O usuário precisa clicar novamente.
- Um lock transacional por emenda e tipo evita chamadas concorrentes ao provedor enquanto válido. Expira em 120 segundos para recuperação; não garante cobrança única após falha do processo. Falhas liberam o lock quando possível, sem produzir texto heurístico ou confirmar fatos por ausência de dados.
- O backend usa somente o retrato normalizado e metadados de cobertura/frescor, com limite de 80.000 bytes UTF-8, sem truncamento silencioso. A integração usa o Workers AI já configurado, conforme [Integrações](../integrations.md#assistência-ia-de-emendas).
- A resposta deve citar IDs presentes no retrato. A validação de referências não comprova a correção semântica da recomendação: o texto continua identificado como IA, sujeito à revisão humana, sem confirmar crédito em conta, prazo legal ou viabilidade jurídica.
- A interface apresenta texto escapado, datas e referências de origem; informa carregamento, falha, geração concorrente e resposta obsoleta. Trocas de tenant, exercício, emenda, configuração e atualização invalidam o estado local e descartam respostas tardias. Após atualização no servidor, uma nova leitura recupera somente assistência válida; não há assinatura Firestore em tempo real.

Regressões: `functions/test/amendment-assistance.test.cjs`, `functions/test/amendments-auth-handler.test.cjs`, `functions/test/tenant-rules.test.cjs` e `tests/amendment-assistance-ui.test.mjs`. Implementação: `functions/src/amendment-assistance.ts`, delegação em `functions/src/amendments.ts`, `app/amendment-assistance.tsx` e `app/amendment-assistance-state.ts`.

## Monitor e alertas

O monitor consulta automaticamente, a cada hora, todos os exercícios disponíveis nos mandatos do parlamentar vinculado ao tenant. O usuário não escolhe um ano monitorado nem pode desativar esse agendamento na configuração de acessos. O exercício mais recente disponível é mantido apenas como referência interna da configuração. A primeira coleta completa de cada fonte e exercício forma linha de base e não deve disparar alertas históricos. Notificações usam chave de deduplicação e respeitam ativação do tenant, identidade e contato.

Depois das fontes orçamentárias e de transferências, o monitor deriva a rota setorial exclusivamente de códigos oficiais completos e das unidades orçamentárias publicadas pelo SIOP. Somente fontes com credencial institucional configurada são consultadas. Uma rota ambígua não é promovida para setor. Falhas parciais preservam o último snapshot dos códigos afetados, registram cobertura parcial e não transformam indisponibilidade em ausência de proposta ou execução. Atualizações setoriais geram alertas operacionais, mas não são classificadas como pagamento nem crédito em conta.

## Observabilidade e linhagem

Cada chamada autorizada recebe um `operationId`; a interface principal também envia um `clientRequestId`. O backend registra no Cloud Logging eventos estruturados de início, conclusão, erro e chamadas às fontes externas. O Firestore mantém em `operationRuns/{operationId}` um resumo backend-only e, em `steps`, a fonte, o endpoint sem parâmetros, a duração, o status HTTP, a transformação e os destinos persistidos. Payloads, credenciais e dados pessoais não pertencem a esses registros.

Leituras e materializações do cache emitem evento `amendments.cache` com camada, acerto, idade, uso de dado vencido, motivo, hash do escopo, status, contagens e duração. A chave do evento só aceita hash hexadecimal; segredo e payload não entram na telemetria.

Para uma consulta detalhada, a etapa de linhagem conecta os hashes das evidências capturadas ao dossiê canônico e aos fatos financeiros. Para o monitor, conecta cada fonte ao snapshot correspondente em `amendmentMonitors/{tenant}/sources`.

## Programas, chamamentos e prazos do Transferegov

O monitor consulta o catálogo público de Transferências Discricionárias e Legais para o exercício corrente e para a UF vinculada ao parlamentar do tenant. Registros repetidos pela fonte são agregados por programa, instrumento e janela de proposta. O painel apresenta somente alertas produzidos pelo monitor sobre o catálogo completo dessa UF. Cada alteração do intervalo opcional de datas refaz a consulta dos alertas no backend e aplica a sobreposição com a janela do programa, sem restringir a coleta nem a geração de alertas.

- Prazos voluntários, de emenda e de beneficiário específico permanecem separados.
- Programas com até 30 dias para o encerramento são destacados como prazo próximo.
- RP publicado no nome, descrição ou qualificação é preservado. Proposta voluntária sem indicação de emenda pode ser classificada como RP2 com rótulo explícito de inferência.
- A lista exibe a classificação de RP em uma tag ao lado do título oficial do programa. Classificações inferidas ou ambíguas permanecem identificadas visualmente e não são incorporadas silenciosamente ao nome publicado pela fonte.
- Quando a fonte informa apenas que se trata de emenda, sem distinguir autoria individual ou de comissão, o sistema exibe RP6/RP8 como possibilidades, sem fabricar uma classificação única.
- Quando há credencial SIOP e ação orçamentária compatível, o painel cruza o programa com as emendas indicadas do tenant e usa o RP confirmado nesse item orçamentário.
- A primeira sincronização automática forma baseline de todos os programas publicados para a UF do parlamentar. Consultas posteriores criam alertas deduplicados para inclusão ou alteração de programa, janela, prazo, situação, RP ou vínculo explícito, no mesmo painel e fluxo de leitura dos alertas de movimentação das emendas. Filtros e abrangência usados na pesquisa interativa não restringem o monitoramento.
- O painel separa os programas e janelas presentes na baseline dos alertas gerados depois dela. O período selecionado filtra ambos por sobreposição de datas, de modo que programas já existentes na primeira coleta permaneçam visíveis sem serem tratados como novidades.
- A lista de programas usa por padrão a data de publicação oficial em ordem decrescente; registros sem data publicada ficam depois dos registros datados. A identificação da fonte, o código e a janela permanecem em uma linha abaixo do título.
- Cada programa pode ser expandido para consultar sob demanda todos os campos oficiais disponíveis, inclusive descrição, observações, critérios de seleção, órgão, ação orçamentária, instrumentos, elegibilidade, janelas, subtipo e vínculos. O link da evidência aponta para a consulta oficial filtrada pelo identificador e pelo código do programa; falhas conhecidas de acentuação presentes na própria API recebem correção apenas na apresentação normalizada.
- As listas de emendas, programas e alertas são paginadas. Os alertas de prazo abrem uma visualização modal com a janela detectada e os detalhes oficiais do programa carregados sob demanda. A interface pode filtrar programas e prazos por texto, situação, tipo de janela, RP, órgão e estado de leitura; esses filtros não alteram a baseline nem o escopo monitorado.
- A elegibilidade exibida reproduz a natureza jurídica publicada; não substitui a conferência dos critérios completos do programa.

## Pesquisa legislativa

Consultas possuem limites de fonte e paginação. Análise automatizada deve citar somente IDs presentes no conjunto validado. O resultado não confirma ineditismo, vigência, constitucionalidade ou viabilidade jurídica.

## Configuração sensível

CPF/senha SIOP e demais credenciais são cifrados. Sessões obtidas no login ficam apenas em memória durante a consulta. Respostas de login não devem ser registradas nem devolvidas integralmente. Credencial principal inválida não deve causar fallback silencioso para credencial antiga.

Na configuração de acesso, uma credencial já armazenada é indicada por uma máscara de pontos no campo correspondente. A máscara é apenas visual: o frontend mantém o valor vazio e nunca recebe nem reenvia o segredo salvo quando o usuário não o substitui.

## Implementação e testes

- Backend: `functions/src/amendments*.ts`, `functions/src/transfer-programs.ts`, `legislative-research*.ts`, `amendment-*.ts`.
- Interface: `app/amendments-view.tsx`, `app/transfer-programs-view.tsx`, `app/legislative-research-view.tsx` e painéis relacionados.
- Testes: `functions/test/amendment*.test.cjs`, `amendments*.test.cjs`, `transfer-programs.test.cjs`, `siop-auth.test.cjs`, `legislative-research*.test.cjs`.
- Registro detalhado existente: [emendas-e-pesquisa-legislativa.md](../emendas-e-pesquisa-legislativa.md).
