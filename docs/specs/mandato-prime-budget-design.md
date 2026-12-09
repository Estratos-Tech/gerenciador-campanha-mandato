# Mandato Prime — dashboard C05, primeira superfície

## Escopo e liberação

A tela `/emendas` apresenta o núcleo executivo de RF-07 e a comparação vigente de RF-08 pelo núcleo v1 e extensão aditiva v2 de `executiveSummary` da ação `unifiedSearch`, definidos em [C05](mandato-prime-budget-contract.md). A extensão v2 fornece alertas de indicação e eixos orçamentários do catálogo SIOP. A curva de Mandato usa pago acumulado sobre dotação mensal; permanece indisponível até integração e armazenamento de posições mensais. Bancada e Câmara ficam indisponíveis até haver snapshots mensais comparáveis. O usuário aprovou explicitamente a tela de Acompanhamento antes de autorizar esta etapa. Essa aprovação não aprova o dashboard novo nem conclui os contratos C04/C05 inteiros.

Esta superfície usa os indicadores, cinco faixas, funil e projeções estaduais, municipais e por órgão já calculados pelo backend. As dependências de consulta, projeção financeira e autoria reutilizam a implementação existente descrita no [Módulo Emendas](../modules/amendments.md). Não introduz fórmulas financeiras no frontend, outra coleta ou novas permissões. Comparação entre exercícios e filtros combinados permanecem fora desta superfície. RF-08 usa o contrato vigente de `housePosition`, sem comparação com composição histórica.

## Transporte e contexto

[BudgetSource](../../lib/mandato-budget-design.ts) recebe `{action:'unifiedSearch',filter:{year,page:1,programKey:'all'}}`. Consome `executiveSummary`, `generatedAt` em milissegundos ou `null`, `partial` e `stale` da resposta existente. A página 1 pertence à busca; o resumo abrange o exercício inteiro daquele recorte, antes da paginação. A tela não soma as linhas da página. Esta primeira superfície não oferece outros filtros de servidor.

O contexto contém UID, tenant, identidade parlamentar, leitura autorizada e exercícios disponíveis. Não envia esse contexto como prova de autorização. O backend continua resolvendo tenant, papel e autoria na Callable vigente. Mudanças no contexto desmontam a apresentação, fecham modais e invalidam respostas pendentes. A identidade do exercício é validada junto às emendas das contribuições recebidas.

O exercício inicial é o primeiro autorizado, salvo seleção explícita em `?year=YYYY`. Uma seleção inválida não inicia consulta e exige escolher exercício disponível. Mudanças de exercício atualizam a URL; recarregar reconstrói a seleção. O agrupamento e a UF são apenas estado local de apresentação. Nenhum dado financeiro é guardado em localStorage.

## Apresentação

- Indicadores: dotação, indicações, empenho, liquidação e pago total. Exibir `amount` como total confirmado; na ausência, `knownAmount` como subtotal conhecido. `null` aparece como indisponível, nunca zero. Zero conhecido, ajustes negativos e taxas acima de 100% são preservados. Liquidação permanece indisponível conforme o contrato.
- Posição: contagem do exercício, instante de geração do retrato em Brasília, cobertura incompleta e desatualização. Geração do retrato não é apresentada como data de publicação de todas as fontes.
- Cinco faixas: contagens exclusivas e precedência recebidas. O modal lista as atribuições do mesmo resumo, incluindo indicação de pagamento positivo quando um conflito tem precedência.
- Funil: cinco etapas com cobertura própria; taxas são valores fornecidos pelo backend, com motivo quando indisponíveis. Não inferir conservação ou conversão entre estágios.
- Grupos: UF, municípios e órgãos mostram somente parcelas conhecidas e cobertura. O seletor de eixos usa exclusivamente código/nome dos órgãos oficiais SIOP recebidos em `extensions.ministerialAxes`; não traduz nomes de órgão em Saúde, Cidades, Educação ou outros rótulos sem taxonomia oficial. O filtro de UF não altera a população ou os indicadores globais. Contagens de grupos não são somadas como emendas únicas. Órgãos mantêm código e exercício; municípios mantêm nome e UF.
- Indicações em alerta: até cinco emendas de `extensions.attentionIndications`, na ordem e com os dois saldos independentes recebidos do backend. Cobertura parcial/ausente permanece indisponível; os saldos nunca são somados.
- Curva temporal: doze meses de `extensions.temporalExecution`. Mandato usa `pago acumulado / dotação do mês`; valores ausentes permanecem indisponíveis. Bancada e Câmara não usam interpolação nem a composição atual para reconstruir históricos.
- Memória: modal com contribuições de cada indicador e faixas, paginado localmente em 20 registros; agrupamentos em páginas de 10. Abrir memória ou trocar apresentação não executa nova chamada.
- Modais seguem centralização, origem e preservação do conteúdo na saída definidos no [DESIGN.md](../../DESIGN.md). Cores, tipografia, vidro e sombras usam os tokens compartilhados; componentes locais ficam em [budget-page.tsx](../../app/budget/budget-page.tsx).

## Posição na Câmara — RF-08

[HousePositionPanel](../../app/budget/house-position.tsx) consome `{action:'housePosition',year}` separadamente do resumo financeiro. [HouseSource](../../lib/mandato-house-design.ts) valida o DTO existente, sem adicionar cálculo de ranking, médias, cota ou simulação no navegador. O carregamento não bloqueia os indicadores do resumo.

A posição publicada identifica a quantidade total de deputados conciliados e preserva empates. A execução percentual usa apenas a cota confirmada do próprio parlamentar. As médias nacional e estadual aparecem em reais; percentuais médios permanecem indisponíveis sem cotas individuais dos pares. A seção identifica a base RP6 (pago no exercício + restos pagos), a data publicada do arquivo, a geração do retrato da cota e a consulta da composição, sem unir essas posições temporais.

Uma ação explícita revela a simulação hipotética do saldo empenhado, com pagamento adicional, pago projetado e posição simulada recebidos do backend. A simulação é visualmente separada, não altera a posição publicada, não grava dados e não prevê pagamento. Zero, ajustes com sinal e percentuais superiores a 100% são preservados.

O painel de fontes apresenta universo esperado/conciliado, autores excluídos, versão ETag, hashes e links oficiais validados para a CGU e a Câmara. Exercícios históricos apresentam indisponibilidade explícita; não usam a composição atual como Câmara histórica. Cota, universo ou fonte sem confirmação não produzem posição zero. Erros de consulta são sanitizados. Falha de autorização nessa consulta fecha também os dados privados do resumo. Troca de contexto/exercício invalida respostas tardias e fecha a simulação.

A fixture da comparação é gerada pelo projetor canônico `projectHousePosition` com um universo de 500 parlamentares sintéticos. Não representa ranking ou composição reais.

As cores dos textos de estado seguem [DESIGN.md — cores semânticas](../../DESIGN.md#cores-semânticas-nos-textos), com `SemanticText` compartilhado em indicadores, faixas, funil, agrupamentos, memória e comparação da Câmara. Valores continuam preservando seu sinal e não recebem julgamento de desempenho apenas pela cor.

## Prévia e exportação PDF

A ação **Prévia & PDF** abre uma revisão do exercício, quantidade de emendas, indicadores principais e posição/simulação disponíveis antes do download. **Baixar PDF** gera o arquivo no navegador usando somente o `BudgetResponse` C05 e o `HousePosition` já autorizados e carregados na página; não chama novo endpoint, não grava arquivo no servidor e não recalcula métricas. O nome contém `mandato-dashboard-orcamentario` e o exercício.

O adapter [C05 do Stitch](../../lib/stitch-budget-source.ts) mantém a fonte sintética isolada em TEST e, nos demais ambientes, encaminha `unifiedSearch` e `housePosition` para a Callable `manageAmendments` com o `tenantId` da sessão. O adapter não cria sessão, não contorna permissões e não substitui a validação dos DTOs C05. A execução em HML com autenticação e dados reais continua pendente; a tela de prévia TEST não comprova essa integração.

O relatório inclui instante do retrato, cobertura e estado parcial/desatualizado; indicadores canônicos, comparações recebidas, contagens das cinco faixas, posição publicada e simulação explicitamente hipotética, órgãos SIOP e subtotais municipais conhecidos, alertas, indisponibilidade das séries temporais e limites de interpretação. A seleção de órgão é identificada como recorte da distribuição por órgão; os totais executivos permanecem referentes ao exercício completo. Parcelas incompletas mantêm sua cobertura e subtotais conhecidos, e ausências permanecem indisponíveis. A troca de exercício e a atualização explícita invalidam os dados que alimentam uma prévia ainda aberta.

O PDF é renderizado diretamente com objetos PDF locais, sem rede para buscar fontes ou fontes tipográficas e sem `window.print`. Falha de geração mantém os dados na tela e apresenta uma mensagem recuperável; o download só fica disponível após validar o resumo C05.

## Estados e validação

A tela distingue carregamento, resumo vazio, falta de posição, cobertura parcial, retrato desatualizado, conflito financeiro, exercício inválido, resposta incompatível, falha de consulta e acesso revogado. Uma falha não apresenta totais antigos como se pertencessem ao novo recorte. Erros são sanitizados; não exibir mensagens brutas de provedores.

A projeção consumida verifica versão, exercício, precisão monetária, cobertura, unicidade de contribuições/faixas, contagens exclusivas, consistência das etapas, motivos das taxas e limites territoriais/órgãos. A interface não promove subtotais de grupos a totais completos.

## Prévia e verificação

- `node tests/mandato-budget-preview.mjs`: prévia sintética em `http://127.0.0.1:5199/emendas`, com navegação para Acompanhamento e Integrações. Não usa backend remoto.
- `node --test tests/mandato-budget.test.mjs tests/mandato-house-design.test.mjs`: valida respostas e distinções financeiras.
- `node --test tests/mandato-budget-pdf.test.mjs`: valida a geração e leitura do PDF local com retratos completos e parciais.
- `node tests/mandato-ui.browser.mjs --group=budget`: verifica temas/tamanhos, memória, faixas, agrupamento, exercício/URL, navegação, cobertura, erros e mudança de contexto. `--group=house` seleciona os cenários RF-08, incluindo proveniência, simulação, empates, histórico, erros e revogação.
- [generate-budget-fixture.cjs](../../tests/helpers/generate-budget-fixture.cjs) gera os retratos sintéticos com o agregador canônico compilado das Functions. Não há cálculo financeiro alternativo na fixture do navegador.

Testes sintéticos não comprovam integração ou coleta real. O avanço contínuo, a apresentação dos dois temas e o registro das verificações seguem [AGENTS.md](../../AGENTS.md#avanço-do-frontend-por-etapa).
