# Mandato Prime — resumo executivo C05

## Entrega local

O início do C05 cobre os indicadores por etapa de RF-07 sobre a projeção financeira existente. A resposta de `unifiedSearch` acrescenta `executiveSummary` para o conjunto completo de emendas que corresponde aos filtros do servidor no exercício. Todas as páginas desse recorte recebem o mesmo agregado. A autorização vigente e a resolução da autoria continuam no fluxo de [Emendas](../modules/amendments.md).

O cálculo usa [projectMandatoBudgetSummary](../../functions/src/mandato-budget-summary.ts) após a projeção de cada emenda. Ele valida exercício, autoria e unicidade das emendas. A agregação conserva valores em centavos e ajustes negativos. As evidências, fórmulas e memórias por fonte permanecem nas métricas financeiras de cada emenda.

## Resposta

`executiveSummary` contém `{version:1,year,amendments,scopeComplete,metrics,bands,funnel,territory,municipalTerritory,ministries,extensions}`. `amendments` é a quantidade de emendas do recorte. `scopeComplete` indica que o retrato de origem tem cobertura completa segundo os metadados existentes. `extensions.version:2` identifica os campos aditivos descritos abaixo.

Cada métrica contém `{key,amount,knownAmount,coverage,counts,contributions}`.

- `amount` é o total quando todas as emendas têm o indicador confirmado e o retrato está completo. Nos demais casos vale `null`.
- `knownAmount` soma apenas parcelas confirmadas das emendas. Pode conter zero conhecido, ajustes negativos ou um subtotal quando existem lacunas.
- `coverage` usa `confirmed`, `partial`, `unavailable` ou `conflict`. Conflitos são preservados. Sem parcelas confirmadas, o indicador fica indisponível.
- `counts` informa quantas emendas têm cada estado de cobertura. `contributions` identifica cada emenda e seu estado, com o valor confirmado que entrou na soma ou `null`.

As chaves seguem a projeção financeira vigente de dotação, indicação, propostas, empenho, pago no exercício, restos pagos, pago total e saldos derivados. `paid` usa o total canônico já conciliado. Os componentes `paidInYear` e `remainsPaid` têm indicadores próprios. `settled` representa liquidação e permanece indisponível nesta entrega porque a projeção canônica atual ainda não fornece esse indicador.

Retrato ausente retorna um resumo com zero emendas, `scopeComplete:false` e valores monetários indisponíveis. Um recorte sem emendas também mantém seus valores monetários indisponíveis. A posição temporal e o frescor vêm dos metadados existentes da busca.

## Cinco faixas executivas

`bands` contém `{version:1,precedence,counts,assignments}`. Cada emenda recebe exatamente uma faixa. A precedência local é a seguinte.

1. `conflict` quando existe conflito registrado na conciliação da própria emenda ou cobertura `conflict` em uma métrica financeira.
2. `paid` quando o valor pago total é confirmado e positivo.
3. `committed_unpaid` quando o empenho é confirmado e positivo e o pago é confirmado em zero.
4. `budget_uncommitted` quando a dotação é confirmada e positiva e empenho e pago são confirmados em zero.
5. `unconfirmed` nos demais casos, incluindo falta de evidência suficiente para uma faixa anterior.

`counts` traz a quantidade de emendas em cada faixa. A soma corresponde a `amendments`. Cada atribuição em `assignments` contém código da emenda, faixa, motivo, referências dos conflitos e `hasPositivePaidAmount`. Esse campo preserva a indicação de pagamento confirmado positivo mesmo quando o conflito tem precedência. Sem confirmação do pago, vale `null`.

A classificação considera valores em centavos. Ausência ou cobertura parcial de pagamento e empenho deixam de satisfazer os critérios que exigem zero confirmado. A quinta faixa também acolhe zero em todas as etapas e ajustes que não sustentem outra classificação. Pendências cadastrais externas precisam de evidência própria para entrar no catálogo de conflitos.

## Funil e comparações

`funnel` contém `{version:1,stages,comparisons}`. As etapas dotação, indicação, empenho, liquidação e pago reutilizam os valores e a cobertura das métricas canônicas.

As comparações calculam indicação/dotação, empenho/indicação e pago/empenho. Cada uma identifica os indicadores `base` e `key`, as emendas com ambos os valores confirmados, a quantidade total do recorte, o numerador, o denominador e `ratePercent`. As parcelas são somadas em centavos. A taxa só é calculada se ambos os indicadores estiverem confirmados em todas as emendas e o retrato tiver cobertura completa.

Os motivos são `CALCULATED`, `NO_COMPARABLE_AMENDMENTS`, `INCOMPLETE_COVERAGE` e `NO_POSITIVE_BASE`. Uma base zero ou negativa deixa a taxa indisponível. Taxas acima de 100% e ajustes com sinal são preservados. As comparações descrevem as razões entre valores publicados do mesmo recorte. Liquidação tem sua etapa própria e permanece indisponível enquanto faltar a projeção correspondente.

## Parcelas municipais por UF

`territory` contém `{version:1,basis:'MUNICIPAL_PARCELS',amendments,withoutStateProjection,scopeComplete,states}`. A projeção agrega os resumos `stateFinancials` já derivados durante a leitura autorizada, sobre todas as emendas que satisfazem os filtros do servidor antes da paginação. `withoutStateProjection` conta emendas desse recorte sem projeção estadual disponível. A ausência dessa projeção não confirma ausência de destinação ou execução.

Cada estado contém `{uf,amendments,ufOnlyRecords,metrics,contributions}`. `amendments` conta emendas com projeção para a UF, inclusive projeções sem valor conhecido. Uma emenda pode ter parcelas em várias UFs; somar essas contagens não produz a quantidade de emendas únicas. `ufOnlyRecords` preserva a contagem de registros somente estaduais. Esses registros permanecem fora dos subtotais municipais conforme a [projeção territorial canônica](../modules/amendments.md#execução-municipal).

As métricas são `indications`, `committed`, `paid` e `withoutCommitment`, cada uma com `{key,amount,knownAmount,coverage,counts,unlocated,conflicts}`. `knownAmount` soma em centavos os valores conhecidos, confirmados ou parciais, dos resumos estaduais canônicos. Preserva zero, ajustes negativos e parcelas conhecidas mesmo quando outras parcelas têm conflitos. Uma métrica com cobertura `conflict` não contribui com seu valor. Sem parcelas numéricas elegíveis, o subtotal vale `null`.

`amount` permanece `null`: os subtotais localizados não representam o total completo da UF. `coverage` é `conflict` quando há conflito na cobertura ou no contador de origem; nos demais casos é `partial` quando existe subtotal conhecido ou `unavailable` quando ele falta. `counts` conta os estados de cobertura das projeções contribuintes. `unlocated` e `conflicts` somam os respectivos contadores por emenda nessa UF. Os mesmos limites de localização de uma emenda podem aparecer em mais de uma UF; os contadores estaduais não formam um total nacional exclusivo. `scopeComplete` descreve a cobertura do retrato de origem e não promove a cobertura financeira territorial.

Cada contribuição identifica emenda, UF, registros somente estaduais e os valores/estados/contadores das métricas recebidas. A memória detalhada continua nas projeções territoriais existentes. O agregado rejeita UF inválida, versão de projeção incompatível, UF repetida na mesma emenda e valores acima da precisão segura. Ele não atribui os totais globais das emendas a seus destinos. Dotação e liquidação globais não substituem parcelas municipais ausentes.

O consolidado de múltiplos exercícios recompõe esses subtotais pelas contribuições de cada ano. Anos solicitados sem retrato utilizável mantêm `scopeComplete:false` e constam em `unavailableYears` no resumo superior. Os campos territoriais estão disponíveis no contrato do backend; a formatação textual executiva do assistente continua descrita abaixo.

## Detalhamento municipal executivo

`municipalTerritory` contém `{version:1,basis:'MUNICIPAL_PARCELS',amendments,withoutMunicipalProjection,scopeComplete,municipalities}`. Cada localidade tem chave UF+nome normalizado, UF, nome publicado, contagem de emendas, métricas e contribuições. As mesmas quatro métricas territoriais mantêm `amount:null`, `knownAmount`, cobertura, contadores de cobertura, lacunas e conflitos. Municípios homônimos em UFs diferentes permanecem separados. Não há união por nome de beneficiário.

O [agregador municipal](../../functions/src/mandato-budget-municipalities.ts) recebe as decisões de inclusão da projeção estadual canônica, depois de deduplicação e exclusão de geografias conflitantes sobre o contexto autorizado completo. Não recompõe valores usando os totais globais. Exclusões com conflito permanecem na memória estadual mesmo quando outra parcela da mesma localidade é conhecida. Um subtotal municipal pode conter parcelas conhecidas e cobertura `conflict`; essas parcelas são as entradas incluídas separadamente, não as operações conflitantes excluídas. Zero e ajustes negativos são preservados em centavos com precisão segura.

Os contadores de localização herdados da emenda não são alocados artificialmente a um município. A mesma lacuna pode acompanhar mais de uma localidade e suas contagens não formam um total exclusivo. `withoutMunicipalProjection` conta emendas sem projeção municipal, sem afirmar ausência de destinação. O consolidado recompõe as contribuições por UF+nome entre os exercícios, com anos ausentes preservados no resumo superior. As parcelas e posições anuais permanecem distintas de totais completos dos municípios.

## Ministérios e órgãos orçamentários

`ministries` contém `{version:1,basis:'BUDGET_ORGAN',scopeComplete,amendments,unclassifiedAmendments,organs,catalogs}`. Os grupos têm chave `exercício:códigoDoÓrgão`, ano, código, nome oficial, quantidade de emendas, métricas e contribuições. O agrupamento abrange órgãos orçamentários, que podem ser ministérios ou outros órgãos; não atribui condição de ministério a todos eles. Um mesmo código em exercícios diferentes não é fundido. Uma emenda pode aparecer em vários órgãos e as contagens não são aditivas.

A classificação usa o vínculo explícito `loa:temOrgao` da unidade orçamentária no grafo oficial de cada exercício. A fonte e a consulta são documentadas pelo [SIOP](https://www1.siop.planejamento.gov.br/siopdoc/doku.php/acesso_publico:scripts_sparql). O [catálogo versionado](../../functions/src/reference/budget-organs.json) preserva respostas brutas, consulta, grafo, instante de captura e SHA-256 para 2009–2026; a integridade e a unicidade das UOs são verificadas antes do uso. Nenhuma chamada externa é feita durante a leitura do resumo. Novos exercícios e correções do catálogo exigem atualização das capturas e dos testes. `capturedAt` é o instante da consulta, não uma data de publicação oficial.

Só entram classificações SIOP ou classificações oficiais do Portal, da mesma emenda/exercício. Não se infere órgão por prefixo da UO, função, título de programa ou nome de proposta. `unclassifiedAmendments` conta emendas sem classificação completa, incluindo ausência de catálogo ou UO não mapeada, mesmo quando existe outro órgão conhecido para a emenda.

As métricas são dotação, indicações, empenhado, liquidado e pago. Todas conservam `amount:null`, subtotal conhecido e cobertura parcial, indisponível ou em conflito. Dotação e indicações podem ser atribuídas pelas entradas incluídas na projeção financeira canônica, com UO inequívoca em todas as cópias da mesma chave. Uma classificação canônica repetida com órgãos divergentes não recebe atribuição. Totais globais confirmados de uma etapa só entram quando o retrato está completo e todas as classificações observadas identificam um único órgão. Emendas com vários órgãos não têm seus totais globais de execução rateados ou duplicados; sem parcela própria comprovada, empenhado e pago permanecem indisponíveis nesse agrupamento. Liquidação conserva a indisponibilidade da projeção financeira canônica.

## Benchmark RF-08

A Callable existente `housePosition` usa a autorização de Emendas e o exercício solicitado; esta entrega define e protege a comparação da execução vigente. Exercícios históricos retornam indisponibilidade explícita em vez de utilizar a composição atual para representar uma Câmara histórica. O resultado permanece separado dos subtotais multiexercício.

O universo de referência é a lista atual completa da Câmara, conciliada com nomes oficiais normalizados, de forma exata e unívoca, no CSV RP6 do exercício. Quando nem todos os deputados têm correspondência financeira, `coverage:'partial'` permite apresentar posição, médias e cenário somente entre os conciliados, com o denominador e a cobertura explícitos; esses valores não representam a classificação ou as médias de toda a Câmara. Ausência não vira execução zero. Códigos de autor com nomes divergentes são excluídos integralmente do recorte; se o próprio parlamentar for excluído, a comparação permanece indisponível. Nome duplicado entre autores conciliados, paginação incompleta, UF inválida ou falta de posição temporal impedem a comparação. Autores sem correspondência positiva na Câmara são excluídos, inclusive autores do Senado; não se define Câmara apenas pela ausência na lista de senadores. `universe` informa definição, quantidade esperada, conciliada e autores excluídos.

O ranking usa o total publicado pago no exercício mais restos pagos das emendas RP6 daquele exercício, em centavos. Empates recebem `1 + quantidade de pares com valor maior`. As médias nacional e estadual em reais usam os mesmos pares conciliados. `houseAveragePercentage` e `stateAveragePercentage` permanecem `null` sem cotas individuais dos pares; a cota do parlamentar consultado não é aplicada a todos. Seu próprio percentual usa a cota RP6 confirmada do retrato autorizado, com `quotaGeneratedAt` separado da posição publicada do arquivo comparativo.

A cota exclui outros RPs e exige metadados de exercício/autoria/versão, retrato completo, RP conhecido e métricas canônicas de dotação confirmadas. Cota parcial, vazia, não positiva ou sem precisão segura impede consultar a comparação externa. A soma do CSV rejeita cópias, divergência de autoria, outro exercício/tipo e valores ausentes ou sem precisão segura; ajustes com sinal permanecem. Não se trata fonte indisponível como ausência financeira.

`scenario` identifica `kind:'SIMULATION'`, pagamento adicional hipotético do saldo empenhado, pago projetado e posição simulada. Não grava emenda nem altera a posição oficial, e não prevê pagamento. Os campos legados de cenário são preservados. `rankingBasis` identifica a base financeira. A proveniência da coleta conserva URL, ETag e hash do membro CSV, além das URLs, instante e hash da composição da Câmara. Dados públicos compartilhados podem usar cache; dados privados de outros tenants não integram a comparação. Antes de retornar, a Callable revalida acesso e identidade do gabinete, inclusive quando a coleta falha.

O card Cenário Preditivo do Dashboard pode apresentar `scenario.rank`, `committedAwaitingPayment` e a posição publicada somente quando o resultado `housePosition` estiver confirmado. O texto deve chamar o resultado de simulação hipotética de pagamento integral do saldo empenhado não pago; não calcula ganho previsto, não estima quando o pagamento ocorreria e não substitui a posição publicada.

## Consulta do assistente

O assistente usa `{module:'emendas',view:'executive',year}` ou `{module:'emendas',view:'executive',years:[...]}` após revalidar o vínculo e o acesso do contato ao gabinete. A consulta usa a autoria materializada e o mesmo resumo da busca, inclusive no modo público. Pedidos de funil, resumo executivo, panorama orçamentário, comparação entre exercícios ou taxa de execução podem selecionar essa consulta. Sem seleção, usa os exercícios presentes no monitor, conferindo a autoria de cada ano antes da leitura.

A seleção aceita um exercício, uma lista de exercícios ou intervalo explícito. `year` e `years` são mutuamente exclusivos. Filtros por beneficiário, RP e outros recortes continuam nas consultas existentes; as dimensões executivas adicionais seguem o contrato abaixo. A resposta executiva é formatada deterministicamente pelo backend com os valores, taxas e motivos calculados. O pedido de arquivo TXT usa o mesmo texto do resumo. A seleção territorial por UF tem o contrato específico abaixo.

Para múltiplos exercícios, `executiveSummary` identifica `year:null` e `years`, com valores consolidados e taxas recalculadas pelas bases comparáveis somadas. `exercises` conserva o resumo e a posição de cada ano. `unavailableYears` informa anos solicitados sem autoria, sem retrato utilizável ou com falha de leitura. Esses anos deixam a cobertura consolidada incompleta, preservando apenas o subtotal conhecido. A contagem de emendas se refere aos retratos utilizáveis. As taxas anuais ficam nos resumos de cada ano e a taxa consolidada usa a razão entre os valores somados.

O consolidado também contém `yearComparisons`, com pares de exercícios selecionados em ordem cronológica. Cada par informa `previousYear`, `year`, `previousAmendments`, `currentAmendments` e `metrics`. Uma seleção de 2024 e 2026 compara esses dois exercícios e conserva ambos os anos nos identificadores. As contagens identificam o tamanho de cada população; as emendas de exercícios diferentes são conjuntos próprios.

Cada comparação de dotação, indicação, empenho, liquidação e pago contém `{key,previousAmount,currentAmount,amountChange,changePercent,reason}`. `amountChange` é o total atual menos o anterior, calculado em centavos. `changePercent` divide essa diferença pelo total anterior e multiplica por 100, com duas casas decimais. Ambos os totais precisam ter cobertura confirmada e retratos completos. A diferença absoluta admite base zero ou negativa; o percentual exige base anterior positiva. Valores negativos e percentuais acima de 100% são preservados.

Os motivos são `CALCULATED`, `MISSING_EXERCISE`, `CONFLICT`, `INCOMPLETE_COVERAGE`, `NO_POSITIVE_BASE` e `PRECISION_LIMIT`. Um exercício ausente impede calcular os pares que o incluem. Outros pares completos continuam calculáveis mesmo quando o consolidado tem lacunas em anos anteriores. Diferenças que ultrapassem a precisão segura ficam indisponíveis. O texto do assistente apresenta a variação do pago e explica sua indisponibilidade. As variações são nominais, sem correção monetária, entre os totais dos retratos de cada exercício. A posição temporal de cada retrato permanece em `exercises`.

No WhatsApp, o detalhamento anual é apresentado em páginas de até cinco exercícios dentro do limite da mensagem. Cada página repete o consolidado e os avisos de cobertura e informa quando há continuação. “Mais” usa o deslocamento guardado no contexto da conversa e preserva a seleção dos exercícios. Uma seleção automática é registrada como lista explícita para essa continuação. Cada página relê os dados e apresenta suas posições atuais. O TXT contém todos os exercícios do recorte, independentemente da página de conversa.

### Consulta territorial do assistente

A consulta `{module:'emendas',view:'executive',groupBy:'uf',year}` ou a variante com `years` apresenta as parcelas municipais conhecidas agrupadas por UF. `uf` é opcional e seleciona uma única UF brasileira válida; sem ele, aparecem as UFs com projeção. `uf` sem `groupBy:'uf'`, `BR`, UF inválida e filtros adicionais como RP ou beneficiário são rejeitados pelo validador e pela leitura do serviço. A autorização e a conferência da autoria permanecem idênticas à consulta executiva.

Pedidos como “emendas por UF em 2025 e 2026”, “resumo executivo de emendas em Rondônia” ou “e no RO?” selecionam essa apresentação. Nomes estaduais e siglas são reconhecidos pelo [interpretador territorial](../../functions/src/whatsapp-budget-territory.ts). Um pedido territorial preserva a seleção de exercícios anterior de Emendas quando não informa outro período. Uma continuação de ano ou “mais” preserva a UF. “Por UF” substitui a seleção de estado por todas as UFs disponíveis. Ao mudar para uma consulta de execução de emendas, os campos territoriais executivos são retirados. Pedidos reconhecidos com várias UFs específicas, UF inválida ou filtros adicionais sem suporte recebem orientação determinística para reformular a consulta; não executam uma consulta geral em seu lugar.

A seleção de UF afeta a apresentação das parcelas de `executiveSummary.territory`; não filtra a população do funil global nem transforma totais globais em valores estaduais. O texto territorial apresenta somente os subtotais estaduais, com cobertura, conflitos, lacunas e registros somente estaduais excluídos. Não apresenta totais globais do funil, taxas ou variações globais como se pertencessem à UF. A contagem “universo autorizado” e a ausência de projeção se referem ao conjunto inteiro autorizado de emendas dos exercícios selecionados.

Ausência de projeção para uma UF recebe mensagem explícita de indisponibilidade. Os limites de parcelas municipais descritos acima acompanham todas as páginas; zero conhecido e ajustes negativos são preservados. O consolidado de vários exercícios conserva anos ausentes e valores nominais sem correção monetária. As posições de cada retrato anual são apresentadas separadamente. O texto não calcula novas razões ou atribuições financeiras.

A consulta municipal usa `groupBy:municipality`, exige `uf` válida e aceita `municipality` como nome publicado para uma seleção exata normalizada. Sem esse nome, apresenta os municípios da UF. Pedidos “por município em RO” ou “município de Cidade Sintética em RO” selecionam essa dimensão; falta de UF recebe orientação sem consulta substituta. `groupBy:ministry` apresenta os órgãos de cada exercício, sem filtros territoriais combinados, e reconhece pedidos “por ministério” ou “por órgão”. Essas dimensões também preservam anos, cobertura e posição anual, sem apresentar o funil global como se pertencesse ao grupo.

A conversa pagina os blocos estaduais, municipais ou de órgãos e as posições anuais em até cinco itens por mensagem dentro do limite de tamanho. O contexto conserva exercício(s), agrupamento, UF e deslocamento; cada continuação relê os retratos autorizados. O TXT contém todas as UFs selecionadas e posições anuais, independentemente da página. Consulta e exportação utilizam formatação determinística, sem enviar esses valores ao modelo para aritmética.

## Pendências do C05

O núcleo local do backend tem contratos executáveis para agregados, municípios, órgãos, alertas e progresso do funil. A adoção da extensão C05 v2 na tela está em curso. A curva permanece explicitamente indisponível até haver conector mensal autenticado e retratos históricos armazenados. Comparação com composição histórica da Câmara e filtros combinados adicionais exigem extensão própria; não estão representados como dados confirmados desta entrega. Adoção final, aprovação das telas e homologação da coleta/entrega real permanecem pendentes.


A primeira adoção visual do núcleo RF-07 está descrita na [superfície de dashboard C05](mandato-prime-budget-design.md), com prévia sintética, escopo e limitações próprios.

A versão de autorização pode ser C02 v1 ou v2 sem mudar o envelope funcional deste contrato. Resolução, revalidação e limites de convergência seguem a [fronteira operacional C02](mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2). Os gates continuam independentes e desativados.

## Extensões C05 v2 para o Dashboard Stitch

O resumo preserva `version:1` e todos os campos existentes. `executiveSummary.extensions.version:2` anuncia os campos aditivos abaixo; consumidores que ainda não os usam podem continuar lendo o núcleo v1. A composição visual e a ordem dos blocos seguem a [referência Stitch do Dashboard Executivo](../references/stitch/stitch_design_system_component_library/dashboard_executivo_mandato_prime/code.html).

### Progresso do funil contra a dotação

`extensions.budgetStageProgress` contém `{version:1,basis:'DOTATION',stages}`. As etapas `budget`, `indications`, `committed` e `paid` informam `{key,coverage,ratePercent,reason}`. `ratePercent` é cada valor confirmado dividido pela dotação confirmada do mesmo resumo, em percentuais com duas casas. A taxa da própria dotação é 100%. Sem cobertura confirmada em qualquer operando, o percentual fica `null`. Motivos: `CALCULATED`, `NO_COMPARABLE_AMENDMENTS`, `CONFLICT`, `INCOMPLETE_COVERAGE` e `NO_POSITIVE_BASE`. Essa métrica apoia a escala visual do funil e não substitui as comparações sequenciais definidas em `funnel.comparisons`.

### Indicações que pedem atenção

`extensions.attentionIndications` contém `{version:1,basis:'MAX_CONFIRMED_INDIVIDUAL_BALANCE',limit:5,eligible,items}`. Cada item traz `amendment`, `priority`, `excessIndication:{amount,coverage}` e `indicatedNotCommitted:{amount,coverage}`. Cada saldo só contém valor quando seus dois operandos canônicos foram confirmados. Os saldos não são somados: `priority` é o maior dos valores confirmados, tratando saldo não confirmado como zero apenas para ordenar a prioridade conhecida. Entram somente emendas com prioridade conhecida positiva; a ordenação é decrescente por prioridade e, em empate, crescente pelo código da emenda. `eligible` informa quantas emendas satisfizeram esse critério antes do limite. Cada barra mantém sua própria cobertura e pode permanecer indisponível. A lista não declara irregularidade; interpretações e limites seguem a regra canônica descrita em [Navegação e alertas](../modules/amendments.md#navegação-e-alertas).

### Execução temporal

`extensions.temporalExecution` contém `{version:1,year,series}` para um exercício ou `{version:1,year:null,years,series}` para vários. Cada série tem `key`, `status`, `reason`, `points` e, no consolidado, `year`. `key` é `mandate`, `caucus` ou `chamber`. As séries `caucus` e `chamber` ficam `unavailable` com `COMPARABLE_COHORT_SNAPSHOTS_NOT_MATERIALIZED` até haver retratos mensais comparáveis para as respectivas populações. Nunca se completa a série usando a posição atual ou interpolação.

A série do mandato usa `basis:'CUMULATIVE_PAID_OVER_MONTHLY_DOTATION'`. Seus doze pontos mensais têm `{month,paid,budget,ratePercent,coverage}`. `paid` é o pago acumulado confirmado no retrato do mês; `budget` é a dotação confirmada no mesmo retrato; `ratePercent` é `paid / budget * 100`, arredondado a duas casas, apenas quando os dois valores têm cobertura confirmada e a dotação é positiva. Acima de 100% é preservado. Sem evidência mensal comparável, o ponto tem valores e taxa `null`, `coverage:'unavailable'`, e a série informa `status:'unavailable'` e `reason:'MONTHLY_HISTORY_NOT_MATERIALIZED'`. O retrato anual C05 não pode ser distribuído entre meses.

O [Web Service Quantitativo do SIOP](https://www1.siop.planejamento.gov.br/siopdoc/doku.php/webservices:manual-wsquantitativo) documenta consulta mensal de execução. A extensão C05 exige um conector autenticado e armazenamento de posições mensais reconciliáveis antes de publicar valores. Isso não é fornecido pelo atual conector `siop_graphql`; o `siop_soap` ainda consta em C03 como não suportado. Até essa dependência ser implementada e autorizada, a curva de Mandato permanece explicitamente indisponível. O payload não presume que uma resposta mensal atual reconstrua meses anteriores.

### Eixos ministeriais

`extensions.ministerialAxes` contém `{version:1,basis:'SIOP_BUDGET_ORGAN',options,unclassifiedAmendments}`. Cada opção é `{key,year,code,name}` e espelha um agrupamento oficial já presente em `ministries.organs`; a seleção filtra as contribuições financeiras do mesmo `year:code`. São exibidos órgãos orçamentários oficiais do catálogo SIOP, que podem ser ministérios ou outros órgãos. Os rótulos do mockup “Saúde”, “Cidades”, “Educação” e “Agricultura” não são tratados como classificação oficial nem mapeados por inferência. `unclassifiedAmendments` mantém a cobertura não classificada visível. As fontes, capturas e limites do catálogo seguem a seção [Ministérios e órgãos orçamentários](#ministérios-e-órgãos-orçamentários).

## Leitura individual de alertas com política atual

As ações C04 `markNotificationRead` e `markAllNotificationsRead` exigem `orcamento.emendas.read`. A primeira recebe `tenantId,kind:'amendments'|'programs',id`; a segunda recebe `tenantId,kind?`, omitindo `kind` para ambas. Retornam respectivamente `{version:1,kind,id,read:true}` e `{version:1,kind:'amendments'|'programs'|'all',read:true}`, sem configuração de integração. O tenant continua sendo conferido contra a política atual do ator; UID ou autoridade enviados pelo cliente são recusados. São novas ações, sem mudar os retornos legados de `read/readProgram/readAll`.

Recibos individuais ficam em `alertReadTenants/{tenant}/users/{uid}/kinds/{kind}/items/{id}` e não alteram evento, evidência ou leitura de outro membro. Grants e identidade são conferidos dentro de cada transação de escrita e antes da resposta. Lotes usam até 400 recibos por transação; cada página relê fonte/escopo. Revogação entre páginas bloqueia páginas posteriores, preservando marcações anteriores autorizadas. Repetição é idempotente; nenhum resultado incerto autoriza mudar fonte oficial. As ações antigas sem equivalência continuam fechadas para v2.
