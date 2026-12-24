# Mandato Prime — resumos factuais e relatórios C09

Contrato local `version:1`, com implementação em [mandato-briefs.ts](../../functions/src/mandato-briefs.ts). Cobre núcleo factual de RF-18/30, priorização assistida por modelo e exportações RF-31. Não declara concluídos geração livre de narrativas, discurso ou todos os relatórios do produto.

## Escopo e autorização

Callable `mandatoBriefs`, desativada por `MANDATO_BRIEFS_ENABLED:false`. Reutiliza a governança C02 pronta e o contexto persistido; tenant, identidade e grants não vêm do pedido. Papel de plataforma não os contorna. Mantém o papel legado conhecido e a restrição por raiz nas referências de eventos.

Todo resumo exige `orcamento.emendas.read`. Criar, consultar, conciliar ou exportar relatório exige também `orcamento.relatorios.export`. Incluir eventos exige `politica.eventos.read`; incluir produção legislativa exige `legislativo.proposicoes.read`. A união explícita de perfis concede somente as ações conhecidas; falta de grant não vira resultado vazio.

Relatórios/recibos são privados por tenant e operador, sob `mandatoBriefs/{tenant}/operators/{uid}`. Não existe busca global, compartilhamento entre operadores ou URL pública de relatório. O serviço revalida antes da coleta, ao publicar/retornar e em cada leitura/exportação. Troca da identidade parlamentar, revogação, tenant inativo ou evento movido para fora da raiz impede servir o material correspondente.

## Configuração e ações

Todas as ações exigem `{version:1,action}` e recusam campos desconhecidos.

`config` contém `kind:executive|territorial|coach`, `years` explícitos, únicos e válidos de 2009 até o ano atual; `uf?`, `municipality?`, `eventIds?` e `legislative?`. Município exige UF e usa a chave territorial canônica por UF+nome. Tipo territorial exige UF. Eventos são até dez UUIDs do escopo. Produção legislativa é até dez seleções `{year,relation:author|rapporteur,page:1..100}`, com ano presente em `years`.

| Ação | Campos | Resposta |
| --- | --- | --- |
| `getBrief` | `config` | Material factual transitório, fatos/referências, cobertura e perguntas sugeridas. |
| `createReport` | `config,operationId` UUID | Recibo privado com `reportId` determinístico. |
| `inspectOperation` | `operationId` | `unknown` ou recibo concluído, após revalidar acesso ao relatório. |
| `getReport` | `reportId` | Configuração, criação e conteúdo imutável autorizado. |
| `exportReport` | `reportId,format:txt|json|pdf` | Bytes base64, MIME, nome, SHA-256 e hash do conteúdo de origem. |

Configurações iguais sob a mesma operação conciliam o mesmo relatório. Conteúdo diferente retorna `aborted`. Concorrência pode repetir leituras, mas grava somente um relatório/recibo transacional. Não há efeito externo ou envio por essa API. Conteúdo acima de 600 KB exige reduzir o recorte; não se corta silenciosamente o relatório. A exportação interativa é inline. O fluxo assíncrono separado, descrito abaixo, produz arquivo privado sem ampliar o recorte ou a memória de origem.

## Fontes, cálculos e limites

Nos resumos `getBrief` e relatórios, `generator:DETERMINISTIC_V1` declara a geração efetiva, sem chamada a modelo ou aritmética por LLM. O Coach separado pode priorizar perguntas pelo modelo conforme descrito abaixo. Nenhum dos fluxos aceita contexto livre/prompt do cliente ou executa ação recomendada; `actionsExecuted:false` é explícito.

Orçamento usa o [leitor executivo C05](mandato-prime-budget-contract.md#consulta-do-assistente) e a projeção financeira canônica, com autoria verificada do tenant e suporte a múltiplos exercícios. Ausência, zero conhecido, parcial e conflito permanecem distintos. Variações entre exercícios são nominais; pagamento publicado não prova crédito bancário ou entrega física.

Cada exercício cita ID, instante do retrato, escopo materializado, hash de conteúdo e estados/instantes das fontes disponíveis. Contribuições identificam emendas de origem; fonte sem evidência mantém referência indisponível. O leitor executivo acrescenta esses metadados sem alterar os cálculos ou enviar registros privados para um modelo. Esses IDs são referências do backend, não URLs oficiais inventadas.

Recorte territorial retorna somente parcelas municipais canônicas da UF/município selecionados. `metrics` global fica vazio nesse recorte; totais globais não são atribuídos artificialmente ao território. Municípios sem projeção não recebem zero, e não se afirma ausência de execução. Os subtotais mantêm cobertura parcial/conflitos e seus IDs contribuintes. O estado de completude do retrato de origem não significa completude territorial.

Coach produz perguntas de conferência sobre cobertura, autoria/posição de cada exercício e estágios financeiros, sem inventar gargalo quantificado. Sem retrato informa insuficiência. Não move etapa, confirma fato financeiro ou cria compromisso. O briefing territorial é material administrativo factual para revisão, sem afirmar entrega física ou compor mensagem persuasiva por localidade.

Eventos incluem apenas título, data, revisão e contagens internas, com instante de captura e referência. Não incluem nomes, contatos, consentimentos individuais ou fotos. Inscrições são cumulativas; check-ins são registros internos, não comprovação externa de identidade/comparecimento.

Produção legislativa lê somente o cache da consulta exata do C06 para identidade atual, ano, relação e página. Relatório não dispara coleta externa. Cache ausente não confirma ausência de proposições. Câmara mantém página de origem; Senado pagina até o limite retido pelo conector. Cobertura/posição/evidência/continuação permanecem explícitas, com `total:null`. Cache antigo, limite ou detalhe ausente produz parcial; relatoria não suportada permanece indisponível. Não se mistura minuta interna com protocolo oficial.

Seções podem ter instantes distintos, declarados nas referências; não se afirma snapshot simultâneo de todas as fontes. Relatório salvo conserva a posição histórica, mesmo após novas coletas. Uma nova posição exige outra operação. Acesso à versão histórica continua sujeito à identidade e grants atuais.

## Exportação PDF local

`format:pdf` devolve `mime:application/pdf`, bytes base64, nome, quantidade de páginas, SHA-256 do arquivo e `sourceContentHash` do relatório imutável. O PDF imprime o corpo factual e seus limites de interpretação, preservando exercícios, recorte, referências e lacunas. A memória estruturada completa dos fatos permanece na exportação JSON. Nenhuma fonte é coletada ou valor recalculado para montar o documento.

O [renderizador](../../functions/src/mandato-brief-pdf.ts) usa `pdf-lib` e `@pdf-lib/fontkit` com versões fixas no pacote das Functions. A fonte Inter está embarcada em `functions/assets/mandato-report`, com licença OFL e [proveniência/hash](../../functions/assets/mandato-report/source.json). Não há download de fonte, impressão pelo navegador, serviço externo ou criação de URL pública. O caminho do asset é relativo ao módulo compilado; o pacote Firebase inclui a pasta de assets.

A fonte completa preserva os IDs originais dos glifos: o subset da fonte variável apresentou perda visual de letras apesar de a extração textual passar. O teste protege a integridade do programa de fonte incorporado. Caracteres sem glifo suportado retornam `REPORT_GLYPH_UNAVAILABLE`, orientando TXT/JSON, sem trocar conteúdo silenciosamente. Acentos portugueses são mantidos; pontuação tipográfica de traço usa hífen ASCII e quebras de linha seguem a largura disponível.

Papel A4, margens, cabeçalho e rodapé repetidos, número/total de páginas e separação das referências têm limites próprios. Mais de 240.000 caracteres de corpo/aviso/recorte, 80 páginas ou 5 MiB retorna `resource-exhausted`; não se entrega um documento cortado. O hash do arquivo não é assinatura digital nem certificação da fonte. Metadados temporais usam a criação do relatório salvo.

Após renderizar, o serviço relê permissões por seção, identidade e referências autorizadas antes de devolver os bytes. Revogação durante a renderização impede a resposta. Um arquivo já baixado continua acessível offline; a política protege novas leituras/exportações. Não há ativação ou publicação implícita.

## Exportações assíncronas

A Callable aditiva `mandatoBriefExports` usa o mesmo gate C09 desativado. Implementação: [fila/worker](../../functions/src/mandato-brief-exports.ts) e [Storage privado](../../functions/src/mandato-brief-export-storage.ts). Não é coleta de fontes ou criação assíncrona de outro recorte: exporta o relatório imutável previamente criado. Mantém a memória de origem de até 600 KB; não promete relatórios arbitrariamente grandes.

| Ação v1 | Campos adicionais | Resposta |
| --- | --- | --- |
| `createExport` | `reportId,operationId,format:txt|json|pdf` | Identificador e estado do mesmo job após repetição. |
| `inspectExportOperation` | `operationId` próprio | Job conhecido ou `state:unknown`. |
| `getExport` | `jobId` | Estado e metadados do arquivo, sem caminho/URL. |
| `cancelExport` | `jobId` | Cancelamento idempotente que impede novos downloads/publicação. |
| `getExportDownload` | `jobId` | URL assinada, vencimento, nome, MIME, tamanho e hashes. |

Tenant e operador vêm do perfil; IDs de operação são UUIDs e campos desconhecidos são recusados. O ID do job deriva de tenant+UID+operação; repetir com outro relatório/formato dá `aborted`. Consulta, cancelamento e download exigem o operador proprietário e autorização atual do relatório, incluindo grants das seções, identidade parlamentar e raiz dos eventos. Nem o papel de plataforma consulta job de outro usuário.

`mandatoBriefExportJobs/{jobId}` é uma fila privada negada nas regras. Contém vínculos, hash do relatório, estado, tentativas, instantes, lease e metadados do arquivo; não copia o corpo ou URL assinada. Estados são `queued`, `processing`, `completed`, `failed`, `cancelled` e `expired`. `reason` contém classificação sanitizada, sem resposta bruta do provedor.

O trigger `processMandatoBriefExportJob` reclama uma execução com lease de dez minutos, fixa o tenant/hash, renderiza sem coletar dados e grava objeto imutável em `mandato-brief-exports/{tenant}/{uid}/{jobId}.{format}`. Revalida fonte/grants e posse antes de publicar o resultado. Uma resposta de dono antigo ou cancelamento durante upload não publica arquivo. Retomada após upload inspeciona metadados de origem/job e reutiliza a geração existente, sem renderizar ou gravar novamente. Arquivo alheio ou hash de origem diferente não é aceito.

Falha transitória tem até três tentativas e backoff de um a três minutos. Autorização/escopo/artefato inválido cancela; limite de tamanho/páginas falha explicitamente. O agendador `recoverMandatoBriefExportJobs`, a cada cinco minutos, considera até dez jobs vencidos por janela, dois de cada vez, incluindo leases interrompidos. Novas tentativas respeitam `nextAttemptAt`; lease ativo não é contado como nova falha. Índice de estado+próxima tentativa está versionado.

O worker usa até quatro instâncias com concorrência dois e memória de 1 GiB, sem habilitá-lo em nuvem. PDF em background mantém o mesmo layout/fonte e admite até 240 páginas, 600.000 caracteres e 15 MiB; formato interativo conserva seus limites menores. Não há corte silencioso. TXT/JSON usam o mesmo conteúdo do relatório salvo.

Job tem validade de processamento/download de 24 horas. URL V4 dura no máximo 60 segundos, limitada também à validade restante do job e vinculada à geração. Depois de assinar, o serviço revalida job, dono, geração, hash e permissões antes de entregar o link. Cancelamento/revogação bloqueia novos links, mas link já entregue pode funcionar até vencer e arquivo já baixado continua offline. Não há download token permanente. Validade do job não é promessa de exclusão física do objeto; retenção/lifecycle e eventuais órfãos privados devem ser operacionalizados antes da ativação.

[Testes emulados da fila](../../functions/test/mandato-brief-exports.integration.cjs) cobrem repetição concorrente, worker real de PDF, recuperação depois do upload, lease, cancelamento, revogação durante upload/assinatura, tenant alterado mesmo com ID de relatório repetido, origem/arquivo divergente, validade, três falhas, recuperação periódica e bucket de outro ambiente. As [regras privadas](../../functions/test/mandato-private-rules.integration.cjs) negam acesso direto à fila. Storage/assinatura são simulados; IAM, trigger/scheduler reais e lifecycle permanecem pendentes de homologação.

## Coach com priorização assistida por IA

### Integração futura da conversa sobre o parlamentar

Por decisão do responsável em 14/12/2026, a conversa com IA exibida na referência de Meu Resultado pertence ao **AI Mandato Coach**, rota `/ai-mandato-coach`. Implementação pendente: a retirada de Meu Resultado não ativa essa capacidade no Coach. O contrato atual de `mandatoCoach` descrito abaixo continua restrito à priorização estruturada C09 e não aceita perguntas livres; a nova conversa exige evolução explícita do contrato e testes próprios.

Na futura integração, reutilizar os leitores autorizados de [Meu Resultado](mandato-prime-my-result-contract.md) para identidade parlamentar, eleição selecionada, distribuição territorial e, somente com os grants correspondentes, custos e métricas do Instagram. Funcionar com Instagram desconectado, declarando sua indisponibilidade. O servidor deve resolver gabinete, parlamentar, exercício e permissões; não aceitar contexto ou identidade arbitrários do cliente.

A apresentação atual de `AiMandatoCoachView` não comprova chat integrado: seu campo livre não é aceito pelo enum `focus` do contrato vigente. Corrigir esse encaixe na etapa do Coach, sem encaminhar perguntas livres para `generate` como se fossem focos válidos.

Encomenda funcional: leitura do histórico, envio da pergunta, par pergunta/resposta consistente, limpeza somente da conversa selecionada, estados de carregamento/falha e recuperação por recibo sem duplicar solicitação ao modelo. Definir antes da implementação retenção, escopo por usuário/exercício, revalidação após revogação e proteção contra exposição de mensagens com dados que o leitor deixou de poder consultar. Não importar automaticamente o histórico compartilhado legado `candidateAiChats`, nem ampliar grants ou habilitar o Coach por este registro. A análise pontual do Instagram continua em Meu Resultado.

### Contrato vigente de priorização

`mandatoCoach` é uma Callable C09 aditiva sob o mesmo gate desativado, com [implementação](../../functions/src/mandato-coach.ts) e [testes emulados](../../functions/test/mandato-coach.integration.cjs). `generate` aceita `{version:1,action,operationId,years,uf?,municipality?,focus?}`; `inspect` aceita versão, ação e operação própria. `focus` é `all|coverage|execution`, padrão `all`. Exercícios/filtros seguem C05/C09 e município exige UF. Não aceita tenant, prompt, instrução, texto de pergunta ou contexto arbitrário do cliente. Exige `orcamento.emendas.read`, identidade ativa e governança pronta.

O servidor constrói candidatos de conferência a partir do briefing autorizado: exercício sem retrato, indicador parcial/indisponível/em conflito, limites territoriais, comparação multiexercício e separação de etapas financeiras. Perguntas/referências são textos e IDs controlados pelo backend. O modelo recebe somente foco, exercícios e candidatos `{id,kind,citationIds}`; não recebe valores monetários, registros brutos, notas, contatos, nomes de pessoas ou identificação do parlamentar.

Usa a integração Workers AI já configurada no produto, sem novo fornecedor ou credencial. A resposta só pode conter `selectedIds`, de um a cinco IDs conhecidos e distintos. Texto livre, nova pergunta, valor, referência inventada, chaves extras ou JSON inválido invalida a análise. O servidor monta a resposta final usando os candidatos originais; `selection:MODEL_ASSISTED` declara que o modelo apenas priorizou IDs. Não calcula indicadores, recomenda execução automática, confirma crédito bancário ou presume entrega física.

Sem retrato confirmado, o modelo não é chamado. `selection:DETERMINISTIC_INSUFFICIENT_CONTEXT` traz perguntas de atualização e referências indisponíveis, cobrindo todos os exercícios da seleção. O briefing é relido após a inferência; mudança dos fatos/referências invalida a resposta com `SNAPSHOT_CHANGED`. Antes de persistir, identidade, tenant, grants e posse da execução são revalidados.

Resultados/recibos ficam em `mandatoBriefs/{tenant}/operators/{uid}/coachRuns/{operationId}`, privados por operador. Mesma operação/conteúdo concluído retorna o resultado histórico sem novo modelo, com posição e hash preservados; novo retrato exige novo ID de operação. Repetição com outro recorte/foco dá conflito. Consulta histórica mantém a autorização/identidade atual. Não se grava prompt ou resposta bruta do modelo.

Uma execução tem lease de três minutos e até três retomadas após interrupção. Resposta tardia não substitui retomada. Recibo falho é inspecionável e exige nova operação para outra análise. Há intervalo de dez segundos e até cinquenta reservas por operador/dia UTC, incluindo pedidos sem contexto; repetição de resultado concluído não consome nova reserva. A chamada ao provedor não tem garantia externa de cobrança única se houver interrupção antes do recibo; retomadas são limitadas e não executam ações de domínio.

Saída contém perguntas selecionadas com citações, exercícios, foco, hash dos fatos, instante, contagem de outros candidatos e aviso da modalidade. `MODEL_OUTPUT_INVALID`, `SNAPSHOT_CHANGED`, limite e indisponibilidade permanecem estados explícitos; falha do provedor não vira análise factual bem-sucedida. Credenciais e disponibilidade real do modelo exigem homologação. Geração livre de narrativa, discurso e dados de outros módulos não integram esse Coach.

## Erros e validação

Entrada inválida retorna `invalid-argument`, ausência no escopo `not-found`, grant ausente `permission-denied`, política/identidade indisponível `failed-precondition`, operação divergente `aborted`, tamanho excessivo `resource-exhausted` e dependência indisponível `unavailable`. Falha de autorização não é convertida em cobertura parcial.

[Testes emulados](../../functions/test/mandato-briefs.integration.cjs) verificam exercícios múltiplos/ausentes, exportação, hash, repetição concorrente, cross-tenant, revogação durante coleta, identidade alterada, grants por seção, referências legislativas e uso do leitor real de retratos. Os [testes do PDF](../../functions/test/mandato-brief-pdf.test.cjs) verificam fonte, acentos, sinal dos valores, referências, paginação integral e recusa de conteúdo não representável ou excessivo. Fontes e identidades dos cenários são sintéticas; não há chamada a modelo, publicação ou envio real.

Pendências: ativação/migração C02, integração de frontend e aprovação visual, homologação com retratos/modelo reais, narrativas generativas específicas, fontes adicionais e relatórios que excedam os limites assíncronos. Capacidades locais não equivalem a aceite completo de RF-18/30/31.

A versão de autorização pode ser C02 v1 ou v2 sem mudar o envelope funcional deste contrato. Resolução, revalidação e limites de convergência seguem a [fronteira operacional C02](mandato-prime-governance-contract.md#consumidores-operacionais-da-política-v2). Os gates continuam independentes e desativados.

## Adoção no Stitch TEST

A passagem da Atuação Política registra as superfícies, rotas, testes e fronteiras desta adoção local com fixtures fiéis às ações v1. Não amplia o contrato nem ativa gates, transporte ou Storage. Homologação integrada e aceite visual permanecem separados.
