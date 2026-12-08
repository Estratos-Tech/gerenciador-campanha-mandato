# Plano de correção das leituras da Câmara

Data: 08/12/2026. Estado: **correção local implementada e verificada: onze inteiros teores processados; consulta real de 01–08/12 encerrada sem documentos pendentes/não recuperados**. São 4.837 IDs e 613 correspondências; 1.120 unitários e 72 integrações locais aprovados. OCR mantém aviso de transcrição automática e cobertura parcial. Leitor mais rápido no ensaio controlado; consulta ampla ainda demorada (30 min 35,5 s), sem garantia de SLA. Não representa autorização de publicação. Evidências anteriores e atuais no [registro de validações](validation-log.md).

## Objetivo e limites

Corrigir as leituras de detalhes, tramitações e inteiro teor da Câmara, concluir as recuperações possíveis e verificar os resultados antes de preparar a futura publicação em nova branch. Manter consultas sob demanda e os limites dos [ADRs 012/013](adr/ADR-013-ciclo-efemero-e-acesso-tecnico.md): documentos/resultados em RAM, sem cache entre consultas, arquivo de documentos ou banco remoto. Não reativar monitoramento, boletins ou preparação interna.

O trabalho parte de `codex/stitch-tramitacao-local-20261208`, base `f902cdca4187ca79abeeed8960d1ca2369b64910`, preservando o conjunto local já implementado e as alterações alheias. O solicitante aprovou a implementação e os testes locais. Não executar commit, push, PR, merge, deploy, edição de Trello, provisionamento ou escrita remota. Publicar uma nova branch exigirá autorização posterior para a ação e branch específicas.

## Evidências da investigação

Na validação autenticada, a consulta de 06/12/2026 apresentou avisos genéricos para os IDs 2662522, 2662436 e 2662419. Nesta investigação, seis GETs isolados — detalhe e tramitações de cada ID, com o mesmo intervalo — responderam HTTP 200, JSON válido e identidade/estrutura esperadas. Duraram entre 91 e 324 ms nessa amostra. Isso comprova disponibilidade naquele momento; não explica sozinho a falha histórica ou o comportamento sob carga. Nenhum corpo foi gravado.

Dois defeitos foram reproduzidos executando o coletor existente com respostas sintéticas em RAM, sem alterar código ou acessar banco:

| Cenário | Resultado observado | Defeito |
| --- | --- | --- |
| Um detalhe falha com 503 e funciona no lote seguinte | Após dois lotes: duas leituras da listagem, três de detalhe e duas de histórico para um único ID. | Ao recuperar a pendência, o coletor reabre a listagem já concluída e repete trabalho bem-sucedido. |
| 51 proposições; a primeira não oferece inteiro teor, a última é lida no lote seguinte | Primeiro lote parcial com aviso; segundo termina `ok`, sem aviso e com checkpoint limpo. | O resultado do lote seguinte apaga uma limitação ainda não resolvida da consulta inteira. |

Outros pontos confirmados no código, cuja contribuição para o incidente real precisa ser medida:

- Erros de HTTP, timeout, JSON, identidade e orçamento são condensados em mensagens genéricas, dificultando distinguir defeito local e indisponibilidade da fonte.
- Detalhe, inteiro teor e histórico são processados em sequência para cada proposição; uma retentativa pode repetir fases que já funcionaram. Há até oito proposições simultâneas nos lotes.
- A recuperação não guarda prazo/tentativas por fase nem respeita `Retry-After` de forma geral. O reconhecimento especial de 429 está concentrado na paginação.
- A prévia tem limites próprios de requisições/tempo; atingir um limite local pode aparecer como indisponibilidade de detalhe. Esses casos precisam de identificação própria.

## Execução proposta após aprovação

| Ordem | Correção | Evidência de aceite |
| --- | --- | --- |
| 1 | Converter os dois defeitos reproduzidos em regressões automatizadas e acrescentar diagnóstico seguro por fase: ID público, categoria, status HTTP quando houver, duração, tentativas e orçamento. Não registrar termos, usuário, credenciais, cabeçalhos ou corpos. | Cada falha pode ser atribuída à etapa correta; os testes falham antes da correção. |
| 2 | Separar conclusão da enumeração, trabalho pendente e cobertura. Uma listagem concluída não é reaberta para recuperar detalhe/histórico/texto. Validar a evolução do checkpoint e a compatibilidade necessária com o progresso existente. | Após a falha sintética recuperada, a listagem é lida uma única vez; candidatos, páginas e movimentos não são perdidos. |
| 3 | Separar recuperação por fase. Reaproveitar sucessos somente em RAM da mesma consulta, com limites e descarte; retomar a etapa que falhou sem baixar novamente tudo. Detalhe e histórico disponíveis devem continuar úteis mesmo se o documento não puder ser extraído. | Falha de PDF não impede a consulta do histórico; recuperação do histórico preserva o texto/identidade necessários ao matching. Nenhum sucesso é compartilhado entre consultas/tenants. |
| 4 | Controlar tentativas e concorrência conforme o diagnóstico. Respeitar `Retry-After`, aplicar espera progressiva limitada em falhas transitórias e encerrar tentativas sem utilidade. Cancelamento e prazo global têm precedência. | 429/503/timeout recuperáveis são retomados sem rajadas ou loop; cancelamento interrompe a leitura. Limite local tem categoria própria e não se confunde com 404, HTML ou JSON inválido. |
| 5 | Manter um balanço da consulta inteira: IDs enumerados, fases concluídas, falhas ainda abertas e limitações do conteúdo. Recuperar uma falha resolve apenas sua pendência; um lote posterior não apaga problema de outro ID. | O caso de 51 registros encerra como parcial enquanto faltar texto, mesmo sem retentativa útil. Fonte sem texto não vira sucesso integral nem gera repetição infinita da listagem. |
| 6 | Alinhar coletor, runtime e tela: distinguir leitura em andamento, espera por retentativa, conclusão, cancelamento e resultado parcial. A continuação não deve girar sem avanço nem ser encerrada prematuramente enquanto houver recuperação legítima. | O usuário vê progresso e causas acionáveis, conserva resultados confirmados e consegue cancelar. Ao concluir, o backend descarta a consulta; nova solicitação lê as fontes novamente. |
| 7 | Reexecutar regressões e ensaios oficiais, comparar identidades/datas/textos e preparar um relatório de liberação local. | Critérios abaixo comprovados com evidências novas, sem publicação ou banco remoto. |

Não aumentar limites, reduzir cobertura ou eliminar avisos apenas para obter um resultado verde. Ajustes de concorrência, timeout ou orçamento precisam de medições do ensaio, respeitando os limites da fonte e do ambiente. Uma resposta 404 ou um formato inválido não deve ser repetido como se houvesse garantia de recuperação; deve permanecer explicado como não recuperado nesta consulta, sem presumir ausência factual.

## Regras de preservação

- Não descartar proposições antigas com movimentações no período; manter datas, identidades, paginação e deduplicação por evento.
- Não usar apenas ementa/título para excluir um candidato quando a regra de busca requer consultar o inteiro teor.
- Preservar situação histórica versus atual e a proveniência de cada representação.
- Nenhum cache global de documentos: reutilização limitada à consulta ativa, com isolamento, limites de memória e descarte ao finalizar/cancelar/expirar.
- Esperas e retentativas só pertencem à solicitação ativa; não criar jobs agendados ou recuperação persistente.
- Quando a fonte não publicar texto/dado suficiente, informar o limite; não inventar informação nem declarar completude.

## Testes e amostras

### Regressões controladas

Cobrir: 429 com `Retry-After` em segundos/data; 503; timeout; conexão interrompida; limite de bytes/tempo/requisições; 404; HTML 200; JSON inválido; ID divergente; PDF falho com histórico legível; recuperação isolada de fase; página repetida; enumeração concluída com pendências; aviso anterior preservado; aviso resolvido retirado corretamente; cancelamento/expiração; isolamento por tenant e ausência de gravação.

Os testes de regras/handlers usam somente fixtures e banco efêmero local, com rede externa bloqueada. Documentos de fontes reais não entram nesses testes nem são arquivados. Atualizar os testes existentes, evitando criar uma infraestrutura paralela.

### Conferência oficial real

1. Repetir detalhe e histórico dos IDs 2662522, 2662436 e 2662419, com diagnóstico por etapa.
2. Reexecutar a consulta Câmara de 06/12/2026, com Inclusão Produtiva, até encerramento próprio. Conferir o PL 2092/2026 (2620131), histórico de dez movimentos e registros 17/18 de 06/12, já verificados no ensaio anterior.
3. Repetir a consulta Imposto de 01–08/12, começando somente pela Câmara para isolar o problema; conferir as páginas e contagens efetivamente retornadas pela fonte. Não fixar como expectativa os 47 resultados da consulta anterior com cinco fontes.
4. Conferir também consulta direta e abertura da tramitação no site autenticado. Repetir atualização manual, interesse, paginação, vazio, cancelamento, claro/escuro e celular nas partes afetadas.
5. Registrar requisições, duração, fases recuperadas, IDs ainda não lidos e motivo. Não salvar corpos, PDFs, resultados completos ou credenciais. Comparar a leitura serial de referência com o comportamento do coletor, sem gerar carga excessiva.

Fontes oficiais de referência: [OpenAPI da Câmara](https://dadosabertos.camara.leg.br/api/v2/api-docs), detalhe `/api/v2/proposicoes/{id}` e histórico `/api/v2/proposicoes/{id}/tramitacoes`. Revalidar os contratos efetivamente utilizados antes de alterar filtros ou paginação.

### Verificações do repositório

Com Node 22, após estabilizar: testes dirigidos antes/depois; `check:docs`, `lint`, `check:types`, `check:build`, `test:unit` e `test:integration`. Não executar compilações que escrevem nos mesmos diretórios em paralelo. Ensaios reais são separados das suites com fixtures. Atualizar documentação canônica e registro de validações no mesmo conjunto de mudanças.

## Critério para considerar a correção pronta

- Dois defeitos reproduzidos corrigidos e protegidos por regressões, sem perder páginas, documentos ou movimentos.
- Causas das falhas observadas identificadas com evidência, sem rótulo genérico que esconda limite local.
- Ensaios dos IDs/períodos anteriores encerrados ou com impedimento específico comprovado; nenhuma pendência recuperável silenciosamente descartada e nenhuma enumeração reiniciada sem necessidade.
- Contagens, identidades e datas conferidas na origem; nenhuma declaração de completo com texto/histórico ainda faltando.
- Suites aplicáveis aprovadas e fluxo autenticado validado após a correção.
- Relatório final distingue defeitos resolvidos, limites próprios da fonte e impedimentos remanescentes. Se algum caso continuar sem solução, informar claramente e não declarar tudo corrigido.
- Somente depois desse relatório, preparar os arquivos elegíveis para uma **nova branch** a ser autorizada. Manter fora do envio segredos, artefatos locais e alterações alheias de workflow/AGENTS. Nenhuma publicação é autorizada por este plano.

Arquivos prováveis: `functions/src/legislative-monitor-camara.ts`, serviços de recuperação/consulta oficial estritamente necessários, transporte local quando afetado, `functions/src/legislative-tracking.ts` se compartilhar a causa, frontend de progresso/avisos, testes relacionados e documentos canônicos. Evitar mudar DF/SP/DOU ou regras dos demais módulos por associação.
