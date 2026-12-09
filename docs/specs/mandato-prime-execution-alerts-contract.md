# C04-A1 v1 — Alertas de execução e prazos

> Os tipos e a fixture Stitch citados abaixo ainda não estão versionados nesta revisão; a prévia local não comprova disponibilidade na branch.

## Estado e escopo

Contrato definido para implementação do RF-14 e RN-02/06/07. Revisão de escopo: consulta autorizada de ocorrências com evidência, prioridade, cobertura, leitura individual e acesso à tratativa existente no acompanhamento. As regras deste documento são o alvo de implementação; a ação de leitura abaixo ainda não existe na Callable. A [prévia Stitch](mandato-prime-execution-alerts-design.md) permanece sintética até sua adoção e verificação. Contrato definido não significa integração disponível ou homologada.

O contrato complementa o [Módulo Emendas](../modules/amendments.md) e preserva os ADRs [006](../adr/ADR-006-evidencia-de-fontes-oficiais.md), [007](../adr/ADR-007-processamento-assincrono-e-idempotencia.md), [017](../adr/ADR-017-leitura-individual-de-alertas.md) e [018](../adr/ADR-018-preferencias-e-entregas-de-alertas.md). Não substitui decisões arquiteturais nem os contratos existentes de notificações, acompanhamento ou C05.

## Catálogo e elegibilidade

Cada ocorrência exige identidade oficial do registro, exercício, fonte, evidência preservada e regra identificada por `ruleId` e `ruleVersion`. A emenda é vinculada apenas por código completo e autoria autorizada no exercício; instrumento, proposta e CNPJ exigem vínculo oficial explícito. Nome, valor parecido ou proximidade temporal não estabelecem vínculo.

| Tipo | Evidência mínima | Condição de encerramento |
| --- | --- | --- |
| `official_blocker` | Código/situação publicados que indiquem expressamente impedimento ou rejeição, com relação oficial ao objeto afetado | Nova posição oficial da mesma entidade que retire expressamente a condição bloqueadora |
| `financial_conflict` | Conflito já registrado na conciliação canônica, com identificação das evidências comparadas | Nova conciliação canônica que resolva esse mesmo conflito |
| `official_deadline` | Data e finalidade publicadas para proposta, instrumento ou janela de programa autorizados | Cumprimento/cancelamento oficial da obrigação ou substituição oficial da janela; vencer o prazo mantém o alerta aberto |
| `official_pending` | Pendência expressamente publicada e vinculada, sem comprovação de bloqueio | Posição oficial que confirme atendimento/retirada da pendência |

Um campo de situação genérico não basta: cada adaptador precisa de um catálogo versionado de códigos e campos comprovados por payloads preservados. Sem esse mapeamento, o tipo fica `unsupported` na cobertura da fonte, sem geração inferida. CAUC/SIAFI só pode compor `official_blocker` quando uma evidência oficial publicada demonstrar a restrição aplicável ao próprio objeto; a consulta cadastral sob demanda não comprova bloqueio de todas as emendas do CNPJ. Nesta versão, nenhum conector é declarado apto por este documento.

Janelas de programa sem emenda explicitamente associada conservam `amendment:null`, identificação do programa e escopo oficial de UF já autorizado. A interface oferece acesso ao programa; não cria código de emenda. Falha de fonte, cadastro indisponível, falta de pagamento publicado e saldo não empenhado não constituem impedimento. Atualizações genéricas e documentos de pagamento continuam na central de notificações existente, sem promoção automática ao catálogo RF-14.

## Prioridade e relógio

`type` e `priority` são dimensões independentes. `priority` usa `critical`, `deadline` e `attention`, com os rótulos Crítico, Prazo e Atenção. O servidor calcula a classificação em `evaluatedAt`, preserva a regra aplicada e usa `America/Sao_Paulo` para calendário e apresentação.

1. Impedimento oficial confirmado e conflito financeiro canônico recebem `critical`.
2. Prazo vencido ou com até 7 dias corridos restantes recebe `critical`; de 8 a 30 dias recebe `deadline`; acima de 30 dias recebe `attention`.
3. Pendência oficial sem bloqueio recebe `attention`. Ausência de data não produz prazo estimado.

Data sem horário vence ao final do dia publicado em Brasília; data com offset preserva o instante oficial. Dias restantes são a diferença entre datas locais para prazos sem horário; para instantes, é o teto da diferença em horas dividido por 24. Instante anterior a `evaluatedAt` já está vencido. `deadline` informa data original, precisão `date|instant`, fuso, `daysRemaining` e `overdue`; zero dias significa vence hoje, salvo instante já vencido. As faixas são operacionais do produto, não interpretação de prazo legal. v1 não calcula dias úteis nem prorrogações presumidas.

Lista: prioridade Crítico → Prazo → Atenção, vencidos antes dos demais na mesma prioridade, prazo mais próximo, `firstDetectedAt` crescente e ID crescente para desempate. Prazos sem data ficam após os datados. Filtro e cursor usam a classificação fixada no retrato, sem mudar a ordenação entre páginas.

## Ocorrência, evento e resolução

`occurrenceKey` é o hash do tenant, identidade/autoria, exercício, fonte, entidade oficial, tipo e identificador oficial da condição ou janela. Repetir a coleta da mesma condição atualiza a observação, sem criar outra ocorrência. Condições distintas do mesmo objeto permanecem distintas. A mudança material de situação, prazo, prioridade ou valor comprovado gera uma revisão/evento determinístico; retentativa não duplica o evento. Mudança apenas do instante de coleta não é mudança material.

Primeira coleta completa por fonte/escopo estabelece baseline. Condições atuais podem aparecer na lista com `origin:'baseline'`; não geram entrega retroativa nem entram como novas ocorrências do período. Histórico anterior desconhecido fica explícito. Fontes parciais não permitem concluir ausências ou encerramentos por comparação do conjunto inteiro.

Estado oficial: `open` ou `resolved`. Uma ocorrência resolvida que retorne abre novo episódio (`episode` incremental) e novo evento, preservando o anterior. Encerramento exige evidência da mesma condição e escopo com instante posterior à evidência ativa. Desaparecimento da lista, erro, página faltante, valor zero, leitura ou movimentação no Kanban não resolvem ocorrência. Revisões de horário/prioridade por relógio não contam como resolução. `resolvedAt` é o instante em que a resolução foi detectada; a data publicada fica em campo próprio.

Tratativa é compartilhada pelo gabinete, com autor, horários, revisão e histórico nos [registros do acompanhamento C04-N2](mandato-prime-tracking-design.md). A tela abre esse fluxo existente; v1 não cria outra escrita de tratativa nem permite ao usuário alterar o estado oficial. Notas continuam sujeitas a `orcamento.registros.write` e ao contrato vigente. Uma nota dizendo “resolvido” não comprova resolução oficial.

## Evidência, cobertura e atualidade

Cada evidência retorna `source`, `officialRecordId`, `sourceUrl`, `sourcePublishedAt:null|string`, `checkedAt`, `snapshotId` e `evidenceRef` opaco. O backend preserva payload bruto e hash no mecanismo de evidências existente. Texto oficial e interpretação da regra são campos distintos. Referências não autorizam acesso direto a payload privado; detalhes revalidam o mesmo escopo. Sem data publicada, mostrar “não informada”, conservando o instante da consulta.

Por fonte/tipo, `coverage` usa `confirmed|partial|unavailable|unsupported`, com motivo e última tentativa separados do último sucesso. `confirmed` descreve somente o escopo explicitamente coberto. Uma evidência individual de bloqueio pode ser confirmada em uma fonte cuja cobertura global é parcial. Lista vazia com cobertura parcial/indisponível não confirma inexistência de alertas.

Falhas conservam o último retrato válido da mesma identidade, exercício e filtros. `stale` é verdadeiro quando a tentativa posterior falhou ou a idade excedeu dois intervalos do agendamento declarado pela fonte. Sem intervalo conhecido, atualidade é `unknown`, sem selo de atualização. Sempre mostrar última tentativa, último sucesso e motivo da defasagem. Dados de outra identidade não são reutilizados; revogação limpa resultados. Nenhuma atualização é executada ao apenas abrir a lista ou um card: a tela relê retratos do monitor existente.

## Valores e indicadores

Valores são BRL em centavos inteiros seguros, com `amountCents:null|number`, `coverage`, `basis`, `financialFactId` e evidência. Zero publicado é preservado; ausência não vira zero. O valor tem vínculo comprovado com a entidade afetada, estágio financeiro e parcela da emenda. Totais globais de instrumento/programa ou valores conflitantes não são atribuídos à emenda por estimativa.

Os três cards mantêm a estrutura visual Stitch, com alcance explícito:

- **Valor com bloqueio comprovado**: parcelas expressamente bloqueadas de ocorrências abertas `official_blocker`. Somar o valor da emenda inteira exige prova de bloqueio integral; conflito financeiro não entra como dinheiro retido.
- **Valor associado a prazos**: parcelas comprovadamente relacionadas à obrigação de prazo aberta em até 30 dias ou vencida. O rótulo não afirma perda financeira.
- **Sanados no mês**: episódios resolvidos uma única vez no mês corrente em Brasília, com `resolvedAt` e evidência de resolução. Valor, se disponível, é identificado como parcela anteriormente afetada, sem inferir pagamento ou liberação bancária.

Deduplicar valores pelo `financialFactId` canônico em cada card, inclusive quando vários alertas apontam à mesma parcela. Fontes alternativas não são somadas; sobreposição sem identidade financeira verificável exclui a parcela e informa o motivo. Cards não são somáveis entre si. A contagem de alertas e a quantidade de emendas distintas são campos separados. Valor total só fica confirmado com cobertura completa de todas as parcelas elegíveis; caso contrário retornar `amountCents:null`, `knownAmountCents`, cobertura e contagens de exclusão/indisponibilidade. Nenhuma parcela elegível conhecida implica subtotal `null`; conjunto comprovadamente vazio implica zero.

## Transporte, entradas e resposta v1

Extensão alvo da Callable de Emendas existente: `action:'executionAlertPage'`, `contractVersion:1`, `tenantId`, `years:number[]` (1–5 exercícios únicos do contexto), `filters?`, `limit?` (padrão 20, máximo 50) e `cursor?` opaco. Esta ação depende de implementação, sem alterar respostas das ações atuais.

`filters` admite `types[]`, `priorities[]`, `states[]` (padrão `['open']`), `sources[]`, `read:'all'|'unread'|'read'` (padrão `all`), `amendment?` exata, `cnpj?` de 14 dígitos e `query?` normalizada de até 120 caracteres. Lista omitida significa todos; lista presente vazia ou valor desconhecido é inválido. OR dentro da dimensão e AND entre dimensões. Busca cobre código, nome publicado, título, motivo e identificador oficial, excluindo textos privados de notas. Filtros e indicadores são calculados no servidor sobre o mesmo recorte autorizado completo, antes da paginação.

Resposta: `{contractVersion:1,ruleVersion:1,scope,snapshot,evaluatedAt,capabilities,items,summary,nextCursor}`. `scope` contém tenant, fingerprint opaco da identidade e anos; `snapshot` contém ID, geração, posição das fontes, cobertura e atualidade; `capabilities` identifica tipos suportados por fonte e links disponíveis. `items` contém os campos definidos neste contrato: ID da ocorrência, chave, episódio, revisão, tipo, prioridade, estado, origem, entidade oficial, exercício, emenda/CNPJ quando comprovados, título, motivo, evidências, prazo opcional, valor, detecção inicial, última observação, resolução opcional, leitura e referências de navegação. Datas são ISO 8601 com offset, exceto datas oficiais sem horário (`YYYY-MM-DD`). Ausências explícitas usam `null`.

`summary` contém contagens por prioridade/tipo/estado, emendas distintas e os três indicadores financeiros com cobertura. Leitura: `{read:boolean,eventRef:null|{kind:'amendments'|'programs',id:string}}`; `read` se refere ao evento material atual. Baseline sem evento tem `read:true,eventRef:null`, sem ação de marcar leitura nem entrada na contagem de não lidos. IDs novos da projeção não podem ser enviados como IDs de notificação.

Contagens e indicadores usam os filtros aplicados antes da paginação. A exceção explícita é “Sanados no mês”: conserva os demais filtros, substitui o filtro de estado por `resolved` e limita `resolvedAt` ao mês corrente. O card informa esse alcance para continuar útil quando a lista padrão mostra abertos. Um conjunto resolvido tem a prioridade registrada no encerramento, sem nova elevação por prazo posterior à resolução.

Cursor vincula usuário, tenant, identidade, filtros, versão da regra, retrato e ordenação; expira em 15 minutos. Cursor vencido ou retrato não mais disponível exige reiniciar a consulta, nunca continuar com uma página de outro retrato. Uma primeira página mais recente recalcula prazos e indicadores. Não misturar páginas de retratos diferentes.

## Permissões e leitura

Sessão válida, tenant ativo, autoria do exercício e `orcamento.emendas.read` são exigidos no servidor na entrada e antes da resposta; destino `budget.executionAlerts` controla apresentação no C02. Cliente não define UID, autoria, evidência nem escopo. Firestore permanece inacessível diretamente para essas operações. Mudança de usuário, gabinete, identidade ou permissão invalida consultas pendentes e dados privados.

Leitura usa `markNotificationRead` com o `eventRef` autorizado. Abrir página, card ou link não marca automaticamente. Repetição é idempotente e mantém a leitura dos demais usuários, conforme ADR 017; eventos legados preservam a compatibilidade existente. Novo evento material volta a não lido para o usuário. Leitura nunca altera prioridade ou resolução.

“Marcar página como lida” chama a ação individual para cada evento exibido, com resultados por item e nova consulta para conciliar falhas. A ação existente `markAllNotificationsRead` cobre a categoria autorizada inteira, independentemente dos filtros da tela; v1 não a usa para prometer marcação de um recorte filtrado. Entregas continuam no fluxo e preferências do ADR 018, sem envio ao abrir a página.

Links de consulta e acompanhamento preservam exercício/código exatos; links de programa preservam seu identificador oficial. Link indisponível é declarado em `capabilities`, sem abrir uma página genérica como se o registro estivesse selecionado. URL não concede acesso nem dispara coleta.

## Erros e estados da interface

| Código / motivo | Tratamento |
| --- | --- |
| `invalid-argument` / `INVALID_FILTER` | Corrigir entrada, conservar rascunho e não executar consulta ampliada silenciosamente |
| `failed-precondition` / `CONTRACT_UNSUPPORTED` | Informar versão indisponível; não substituir por fixture em produção |
| `failed-precondition` / `SCOPE_UNAVAILABLE` | Recarregar contexto, remover resultado da identidade anterior |
| `failed-precondition` / `CURSOR_EXPIRED` | Reiniciar primeira página com os mesmos filtros |
| `unauthenticated` ou `permission-denied` | Limpar dados privados e revalidar sessão/acesso |
| `unavailable`, `deadline-exceeded` ou resposta incompatível | Preservar somente retrato válido do mesmo escopo com aviso e tentativa explícita |

Estados: carregamento inicial com `StitchPageLoading`; resultado completo; parcial; dados desatualizados; fonte/tipo não suportado; nenhum alerta confirmado no recorte; resultado vazio sem cobertura suficiente; erro; acesso negado. Spinner encerra em falha e dá lugar ao erro. A estrutura, cabeçalho, filtros e cards seguem o Stitch e ambos os temas; filtros aplicados, data do retrato e limites dos valores permanecem visíveis. O ano do shell precisa alterar a consulta; não pode exibir um ano diferente do retrato retornado.

## Critérios de implementação e verificação

Antes da integração real, implementar e verificar: autorização entre tenants e revogação durante consulta/escrita; associação exata de entidade/ano/autoria; filtros e paginação estável; limites 7/8/30/31 dias, vence hoje e vencido; evidência ausente/ambígua; baseline sem entrega; repetição de coleta sem duplicação; reabertura por episódio; resolução positiva e preservação em falha parcial; leitura de dois usuários; lote parcial; valores nulos/zero e parcelas sobrepostas; fonte não suportada e último retrato válido; resposta incompatível e retorno tardio de outra identidade.

Situação de implementação: `lib/stitch-execution-alerts.ts` e `tests/fixtures/stitch-execution-alerts.ts` e [tela Stitch](../../firebase-app/stitch-execution-alerts.tsx) adotam o DTO, prioridades, filtros, resumos financeiros e leitura simulada. O contrato de transporte remoto, os adaptadores de evidência e os episódios de resolução/reabertura no monitor ainda dependem de implementação. A fixture contém episódios fixos e não comprova transições remotas. `notificationPage` e as ações de leitura existentes em [amendments.ts](../../functions/src/amendments.ts) são bases de reutilização; não substituem a nova projeção de ocorrências. Verificações e limites da prévia estão no [documento da tela](mandato-prime-execution-alerts-design.md).
