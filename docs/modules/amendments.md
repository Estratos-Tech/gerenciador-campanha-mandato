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

## Consolidação

A busca individual lê a visão materializada descrita no [ADR 010](../adr/ADR-010-visao-materializada-emendas.md). O cache vencido permanece legível com estado explícito; falhas de fonte não convertem o snapshot anterior em lista vazia.

A lista individual usa cards responsivos por emenda, com código, RP, beneficiário ou quantidade, situação, valor pago publicado, data do último documento de pagamento e uma ação de detalhes. Frescor e cobertura aparecem uma vez acima da lista. O modal mostra primeiro identificação, valores e beneficiários; documentos e linha do tempo vêm antes de cobertura, memória de cálculo e payloads. Atribuição ao parlamentar aparece como valor separado somente quando difere do total. Seções técnicas ficam fechadas por padrão.

Uma segunda solicitação de atualização durante a coleta ativa usa o mesmo snapshot e recebe estado `refreshing`; o lock do monitor expira para permitir recuperação. A chave da visão e os eventos do cache não contêm credenciais.

- Preservar a fonte e o identificador de cada evidência.
- Código, ano e autor devem ser validados antes da união.
- Campo ausente não equivale a zero.
- Falha de uma fonte mantém resultado parcial e aviso explícito.
- Pagamento documentado tem prioridade sobre explicações orçamentárias, sem provar crédito em conta.
- Remanejamento só pode ser rotulado quando a evidência do histórico satisfizer todas as condições implementadas; casos ambíguos permanecem sem inferência.
- Impedimento ou bloqueio parcial não comprova ausência total de execução.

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
