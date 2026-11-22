# Módulo Emendas e Pesquisa Legislativa

## Objetivo

Consolidar evidências oficiais sobre emendas do parlamentar vinculado ao tenant, monitorar atualizações e permitir pesquisa legislativa sem afirmar mais do que as fontes comprovam.

## Identidade e autorização

O módulo é destinado a administradores autorizados do tenant. O backend resolve a identidade parlamentar e o código orçamentário do cliente. Um nome ou código enviado pelo navegador não autoriza consulta de outro parlamentar.

## Fontes

- Portal da Transparência: execução e documentos pelos arquivos CSV públicos, sem chave de API na coleta principal.
- SIOP: complemento autenticado opcional para orçamento, beneficiários, bloqueios e histórico de pedidos.
- Transferegov: planos e instrumentos relacionados.
- FNS público: propostas FAF com vínculo pelo exercício, código completo e CNPJ, sem token institucional. Cobertura e limites estão em [Integrações — FNS](../integrations.md#fns-coleta-do-portal-público). FNAS e FNDE estão `not_connected` até confirmação de contratos oficiais adequados; consulte [Integrações](../integrations.md#viabilidade-das-fontes-setoriais-de-emendas--12112026). EstruturaSUAS e SIMEC/FNDE são IDs de snapshots legados, não fontes consultadas pelo fluxo novo.
- Câmara, Senado e referências legais: pesquisa legislativa.

Valores de fontes distintas não devem ser somados sem equivalência semântica comprovada.

Valores monetários apresentados em cards, detalhes, evidências textuais, conflitos, documentos e memória de cálculo usam reais no padrão brasileiro (`R$ 1.234,56`); valores ausentes permanecem identificados como não informados. O payload original da fonte preserva sua representação publicada para auditoria. Códigos de emenda, documentos, CNPJ, exercícios e percentuais não recebem formatação monetária.

## Consolidação

O card apresenta o programa antes do código da emenda: usa nome e código do programa de transferência somente com vínculo explícito e mesmo exercício. Na ausência desse vínculo, mostra o código do programa orçamentário publicado na programação do item SIOP da mesma emenda, sem inventar seu nome. Tipos ou objetos de proposta FNS não são rotulados como programa. Campos ausentes e carregamento de programas permanecem explícitos; a apresentação usa os dados já carregados e não dispara consultas adicionais.

O filtro Programa usa as mesmas identidades estáveis exibidas no card e oferece Todos os programas e Sem programa identificado. A Callable aplica programa e pagamentos ao conjunto completo de emendas individuais do tenant, exercício e autor autorizados antes de paginar; uma emenda ligada a vários programas aparece uma vez em cada recorte, sem duplicar seu valor. O total e os conflitos acompanham o recorte; as opções de programa vêm de todo o exercício/autoria e não desaparecem ao filtrar pagamentos. Coletivas e alertas de programas mantêm seus filtros próprios. Trocar exercício, tenant ou tipo de emenda reinicia programa e página; pagamentos preservam o programa e reiniciam a página. Nomes de transferência vêm somente do snapshot de programas do mesmo escopo autorizado; sua indisponibilidade é explícita, preserva classificações SIOP e impede confirmar um recorte de transferência sem vínculo disponível. Nenhum segredo é transportado pelo filtro, nenhuma coleta externa ou gravação é disparada por ele.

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

## Validação local do FNS

A consulta pública local é somente leitura e serve para validar o coletor FNS antes de PR/publicação. Auth e Firestore continuam remotos na homologação. Ela não oferece as demais funcionalidades da callable ausente nem simula a consolidação de fontes. Contrato, autorização e limites: [Integrações — validação FNS local](../integrations.md#validação-fns-local-somente-leitura).

Com Node.js 22 e dependências já instaladas, na raiz:

```bash
npm --prefix functions run build
node functions/lib/fns-local-validation.js
```

Mantenha o frontend dev existente e abra `http://127.0.0.1:5173/emendas`. Entre com sua conta de homologação, informe o código completo da emenda e o CNPJ do beneficiário, e use “Consultar FNS público”. A emenda deve corresponder ao código orçamentário cadastrado no tenant. Campos não publicados permanecem ausentes; uma consulta vazia de cobertura parcial não comprova ausência de repasses. “Proposta Paga” e totais/OBs da proposta não confirmam pagamento atribuído à emenda.

O serviço escuta somente `127.0.0.1:5174` e não requer mudanças em Compose, configurações Firebase ou deploy. Encerrá-lo não altera dados remotos. O cache local de validação é efêmero; o cache/persistência do fluxo remoto mantém o contrato anterior. A UI local não é ativada em build de produção nem fora de loopback.

## Monitor e alertas

O monitor consulta o exercício mais recente a cada hora e preenche/revalida progressivamente os anteriores, conforme o [ADR 015](../adr/ADR-015-emendas-fontes-publicas.md). O usuário não escolhe um ano monitorado nem pode desativar esse agendamento na configuração de acessos. O exercício mais recente disponível é mantido apenas como referência interna da configuração. A primeira coleta completa de cada fonte e exercício forma linha de base e não deve disparar alertas históricos. Notificações usam chave de deduplicação e respeitam ativação do tenant, identidade e contato.

Depois das fontes orçamentárias e de transferências, o monitor deriva a rota setorial exclusivamente de códigos oficiais completos e das unidades orçamentárias publicadas por fonte oficial. O FNS é consultado no portal público sem credencial institucional; as demais fontes conservam sua política própria. Uma rota ambígua não é promovida para setor. Falhas parciais preservam o último snapshot dos códigos afetados, registram cobertura parcial e não transformam indisponibilidade em ausência de proposta ou execução. A coleta FNS tem cobertura parcial e não gera alertas de comparação completa. Situação, valores e documentos agregados da proposta permanecem distintos do pagamento da emenda e do crédito em conta; limites e compatibilidade de snapshots estão em [Integrações — FNS](../integrations.md#fns-coleta-do-portal-público).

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

A origem das credenciais de integração em HML segue o [contrato do Firestore remoto](../integrations.md#credenciais-no-firestore-remoto-de-homologação). Configurações por cliente mantêm criptografia e autorização existentes; valores não são devolvidos ao navegador.


## Modo público, cobertura e mudanças

O modo público é padrão e pode ser usado pela ação Atualizar emendas sem salvar credenciais. A configuração cifrada existente é preservada; somente a seleção explícita de complemento autenticado permite sua leitura. Essa seleção não transforma falha de credencial em consulta pública bem-sucedida.

Os vínculos do módulo Parcerias são coletados por autor e exercício completos, antes da paginação da tela. Os históricos públicos pertencem a planos de ação e não são rotulados como pedidos de remanejamento. Relatórios públicos de impedimentos são exibidos com sua posição histórica, sem afirmar situação operacional atual. Uma nova posição pode gerar uma novidade documental; não comprova que o impedimento começou naquele instante.

Os snapshots guardam `connectorVersion`, `sourceVersions`, `sourcePublishedAt`, `checkedAt`, `successAt` e `revision`; linhas observadas guardam `firstObservedAt`. As notificações comparam conteúdo, ignorando mudanças apenas na data de publicação/consulta, e preservam a primeira observação de uma identidade. Mudança de conector reinicia baseline, não o histórico. Fonte com falha preserva o último resultado válido e sua data de sucesso. SIOP não configurado é informado como complemento não ativado e não impede a completude das fontes públicas principais.

O nome do programa orçamentário pode ser resolvido pela classificação do CSV oficial no mesmo código/exercício. A chave interna existente de programa orçamentário é preservada para compatibilidade do filtro. Nomes de programas de transferência continuam exigindo vínculo explícito próprio. Favorecidos de execução não são usados como CNPJ de indicação para FNS.

A Callable grava apenas os dados de acompanhamento quando solicitada por usuário autorizado ou por monitor já habilitado. A implementação não cadastra pessoas nem efetua pagamentos, mensagens, migração de segredos ou publicação de infraestrutura. No preview local, Atualizar emendas testa a coleta; acompanhamento com a tela fechada depende do Scheduler efetivamente implantado, que esta alteração não publica.

A atualização manual envia o exercício visível, validado contra os mandatos pelo servidor, para priorizar sua revalidação. Não altera o escopo permanente do monitor. A nova consulta respeita pausa de fornecedor e um minuto mínimo entre verificações do mesmo recorte.
