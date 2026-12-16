# Mobilização da Agenda Oficial — contrato C02 v1 proposto

**Versão:** 1.0 · **Estado:** parser e adapter locais sob gate desligado; sugestão por coordenadas conhecidas local, consumidor, grants atribuídos e integração pendentes.

Este contrato complementa a [Agenda Oficial](stitch-agenda-oficial-api-v1.md) em `/agenda`. Abrange a seleção de líderes e apoiadores para compromissos legados de `events` e a sugestão por proximidade. Não cobre inscrições, presença ou comunicação da Agenda Interna [C08](mandato-prime-events-contract.md), nem mobilização musical de candidatos e missas.

## Fronteira de autorização

O servidor deriva tenant, UID, estado do gabinete, vínculo C02 e política efetiva do perfil persistido. `eventId` é apenas identificador; nenhum `tenantId`, papel, grant, raiz de líder, telefone, nome, coordenada ou estado de consentimento enviado pelo navegador é autoridade. A Callable exige Auth e gate próprio, desligado por padrão. Nenhum perfil ou plano recebe grants automaticamente.

| Grant proposto | Permite | Não permite |
| --- | --- | --- |
| `politica.agenda.mobilizacao.read` | Ler atribuições e nomes e consultar elenco elegível do próprio tenant. | Ler telefone, notas, pessoas de outro tenant ou outros dados do cadastro. |
| `politica.agenda.contatos.read` | Acrescentar telefone ao elenco e às atribuições quando a leitura de mobilização também for concedida. | Exportar cadastros, enviar mensagem ou ampliar o conjunto de pessoas. |
| `politica.agenda.mobilizacao.write` | Substituir atribuições de um compromisso do tenant, com revisão e recibo. | Criar/editar compromisso, alterar cadastro de pessoa, enviar aviso ou confirmar presença. |

Todas as operações exigem também `politica.agenda.read`. A escrita exige `politica.agenda.mobilizacao.write`; não herda `politica.agenda.write`, `politica.eventos.write` nem ações C08. O papel legado `territory_agenda` e a exceção nominal de música não se convertem em grant C02 por nome. A revisão de equivalência por operação deve preceder qualquer atribuição.

## Operações e projeções

O transporte proposto é a Callable `mandatoOfficialAgendaMobilization` com `{version:1,action}` e rejeição de campos desconhecidos. Um compromisso de outro tenant ou inexistente retorna o mesmo `not-found`. A projeção de cada pessoa inclui apenas `personType:'leader'|'supporter'`, `personId`, `name`, vínculo de líder quando necessário e `phone` somente com `politica.agenda.contatos.read`. Nunca devolve documentos brutos de `people` ou `sources`.

| Ação | Entrada adicional | Resposta |
| --- | --- | --- |
| `getAssignments` | `eventId` | Atribuições atuais, revisão opaca do documento `events` e capacidade de contato da projeção. |
| `rosterPage` | `eventId`, `query?`, `limit?`, `cursor?` | Página limitada de líderes/apoiadores elegíveis, próximo cursor e cobertura. |
| `suggest` | `eventId`, `quantity`, `collaborationFilter` | Pessoas sugeridas, comunidades, distância e cobertura/avisos da geocodificação. |
| `saveAssignments` | `eventId`, `operationId`, `expectedRevision`, `assignments` | Recibo com ID e quantidade, sem nomes ou telefones. |
| `inspectOperation` | `operationId` | Recibo do próprio ator, sob grants atuais, ou `unknown`. |

`rosterPage` e `suggest` consultam somente registros com `tenantId` igual ao tenant autorizado; cada documento é conferido antes da projeção. Líder deve estar ativo e ter `type:'leader'`; apoiador deve estar ativo, com `participation:'supporter'`. A elegibilidade e os vínculos de líder são apurados no servidor. Falha ou cobertura incompleta de qualquer fonte não se converte em elenco vazio completo. O cálculo de proximidade não grava coordenadas no compromisso como efeito de uma leitura; ausência de localização verificável do evento é erro explícito.

Na implementação local, `rosterPage.limit` é 1–50 (padrão 25), `query` tem até 80 caracteres e busca apenas nome, sem telefone; o cursor HMAC é vinculado a tenant, UID, revisões, evento, filtro e capacidade de contato. Cada fonte é lida com `tenantId` e ordem por ID, até 2.000 documentos por coleção. Acima disso retorna `resource-exhausted/ROSTER_SCAN_LIMIT`, sem afirmar cobertura completa. Registro elegível sem nome válido produz `coverage:'partial'` e `INVALID_LEGACY_ROW`. Os índices de `sources` e `people` em `firestore.indexes.json` sustentam o recorte por tenant/ID, mas não foram implantados. Essa varredura limitada ainda requer avaliação de custo e latência antes de liberar o consumidor.

`suggest.quantity` aceita 1–30 e o filtro `all|paid|volunteer`. O adapter local usa coordenadas válidas do compromisso ou, sem elas, a coordenada da comunidade catalogada somente quando o endereço efetivo do compromisso é igual ao endereço do catálogo. Um endereço diferente sem coordenadas próprias responde `EVENT_LOCATION_UNAVAILABLE`; não é localizado por semelhança textual nem herda a coordenada da comunidade selecionada. Seleciona pessoas elegíveis do tenant e ordena pela distância da comunidade catalogada. Declara `coverage:'partial'` com `UNLOCATED_OR_INVALID_LEGACY_ROW` quando um candidato filtrado não tiver dados suficientes ou a coordenada catalogada for aproximada. A resposta inclui avisos e só traz telefone sob grant separado. Não há geocodificação externa nem mutação de dados. A proveniência de coordenadas próprias legadas e endereços fora do catálogo ainda exigem auditoria; localização verificável destes endereços permanece pendente antes de liberar o consumidor.

`assignments` é a lista completa de `{personType,personId,function}`; `function` aceita `music|instrument|video|general`. O servidor rejeita duplicatas, quantidade excessiva e pessoa inexistente, inativa, não elegível ou de outro tenant. Resolve nome e telefone atuais pelo cadastro no momento da escrita; o navegador não os fornece. A projeção de leitura pode ocultar telefone sem remover a atribuição persistida. Edição do compromisso pelo [contrato principal](stitch-agenda-oficial-api-v1.md#2-compromissos-e-escrita) preserva `mobilizationAssignments` e `mobilizationUpdatedAt`.

A gravação revalida tenant, membro, política, compromisso, pessoas e revisão dentro da transação. Usa revisão do `updateTime` real de `events`, inclusive para detectar writer legado. `operationId` UUID identifica o comando: repetição com mesmo conteúdo retorna o recibo; reutilização com conteúdo diferente e revisão divergente retornam conflito. A transação grava atribuições, instante de atualização, recibo privado e auditoria mínima. Após timeout, `inspectOperation` concilia o UUID; `unknown` não prova falha. A leitura e a sugestão revalidam autorização antes da resposta, inclusive após cache ou serviço externo.

## Compatibilidade e condições de implementação

O diálogo legado em `app/agenda-view.tsx` lê `sources` e `people` diretamente e salva atribuições com nomes/telefones por `updateDoc(events)`. [`buildEventVolunteerSuggestions`](../../functions/src/index.ts) faz leituras globais dessas duas coleções e pode preencher coordenadas durante uma sugestão. Esses caminhos não são fallback C02. As regras legadas de [`events`](../../firestore.rules) bloqueiam perfis C02 v2; a nova Callable deve ser a única entrada C02 para mobilização.

O parser e os adapters em `functions/src/mandato-agenda-mobilization*` e `functions/src/mandato-agenda-suggestion.ts` implementam leitura de atribuições e elenco, sugestão por coordenadas conhecidas, escrita com revisão e recibo, grants separados e revalidação. A Callable `mandatoOfficialAgendaMobilization` exige Auth e tem `MANDATO_AGENDA_MOBILIZATION_ENABLED=false` por padrão. Recibos e auditoria são privados nas regras. Nenhum perfil ou plano recebe os grants automaticamente. A projeção de atribuições relê as pessoas atuais; pessoa removida ou inativa mantém a atribuição, com nome indisponível e telefone nulo. Os testes emulados cobrem revogação após o início das leituras e sugestão, e antes da transação de escrita, sem devolver dados nem gravar recibo.

Antes de liberar consumidor ou destino: definir localização verificável para endereços fora do catálogo e auditar coordenadas próprias legadas; conferir cobertura parcial e custo/latência com cardinalidade representativa de `events`, `people` e `sources`. O teste local cobre pessoa removida sem expor nome ou telefone atual. Verificar também índices implantados, links diretos e recarga de `/agenda` conforme o [contrato principal](stitch-agenda-oficial-api-v1.md#3-autorização-e-compatibilidade). Esta especificação não ativa rota, gate, perfil, plano, integração ou deploy.
