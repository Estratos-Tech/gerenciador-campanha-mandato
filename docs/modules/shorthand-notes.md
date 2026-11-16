# Notas taquigráficas — Câmara e Senado

## Objetivo e acesso

Formar uma linha de base pesquisável dos **30 dias calendário anteriores**, excluindo hoje, em `America/Sao_Paulo`, e sinalizar ocorrências do nome completo do deputado/senador cadastrado. O período avança automaticamente a cada dia. O módulo não coleta o dia corrente: publicações de hoje entram na janela no dia seguinte.

Disponível em **Mandato → Notas taquigráficas** (`/notas-taquigraficas`) para administradores ativos fora do escopo territorial. O servidor exige tenant ativo, modo `mandate` e identidade `parliamentarian` da Câmara/Senado. Um identificador eleitoral `tse` não substitui o identificador parlamentar federal. A interface não pode escolher outro nome para gerar alertas.

| Perfil/contexto | Acesso ao módulo |
| --- | --- |
| Administrador do tenant, ativo, em Mandato e com identidade federal válida | Permitido, conforme autorização do callable |
| Administrador em Campanha | Indisponível no modo; backend rejeita |
| Escopo `territory_agenda`, inclusive com papel admin | Menu/tela indisponíveis; backend rejeita |
| Líder ou usuário sem autenticação | Sem acesso administrativo; backend rejeita |

A rota está no catálogo central `lib/app-routes.ts`; `app/production-page.tsx` mantém menu, seleção autorizada e carregamento de `ShorthandNotesView` com `React.lazy`/`Suspense`, vinculando a sessão ao tenant. O shell de administração da plataforma não monta essa tela; eventuais operações de plataforma via API continuam sujeitas às verificações próprias do backend. Acesso direto e barra final resolvem a mesma seção privada; entrar pelo endereço não dispensa login, perfil ou modo. A tela não requer listeners operacionais adicionais do shell.

## Fontes e evidências

- Câmara: `https://dadosabertos.camara.leg.br/api/v2/eventos`, paginado por data; íntegra em `https://escriba.camara.leg.br/escriba-servicosweb/html/{idEvento}`. O coletor não confunde `urlRegistro` de vídeo com transcrição.
- Senado: agendas `https://legis.senado.leg.br/dadosabertos/plenario/agenda/mes/{AAAAMMDD}?v=2` e `/comissao/agenda/{AAAAMMDD}?v=2`; textos em `/taquigrafia/notas/sessao/{id}?v=1` e `/taquigrafia/notas/reuniao/{id}?v=1` sob o mesmo prefixo `/dadosabertos`.
- Escopo: plenário e comissões descobertos nessas agendas. Preserva texto de todos os oradores, fonte, data, título e link oficial, não apenas discursos do parlamentar monitorado.
- Notas ainda não publicadas, quartos não finais, sessões encadeadas não coletadas, erros de esquema, paginação ou HTTP geram cobertura parcial/erro. Ausência de evento não comprova ausência definitiva de publicação.
- Contrato das agendas do Senado: `Sessoes`/`reunioes` devem ser objetos não-array com propriedade própria `Sessao`/`reuniao`, contendo array (inclusive vazio) ou objeto de evento único, validado pelo coletor. Chaves adicionais são permitidas. Exceções vazias comprovadas por fixtures: contêiner `''` em ambas as agendas; ausência de `Sessoes` somente no plenário com `Metadados.VersaoServico` convertido em string igual a `'2'`, `Versao` e `DescricaoDataSet` strings. `null`, `{}`, arrays como contêiner, chave interna ausente/renomeada e valores internos ausentes, `null` ou escalares (inclusive `''`) são erros de esquema, não inventários vazios.
- Um inventário válido e outro inválido resultam em `partial`, mesmo se o válido estiver vazio; ambos inválidos, sem notas coletadas, resultam em `error`. Eventos coletados por completo na outra agenda continuam sendo importados e reconciliados individualmente. Eventos com falha, incompletos ou não coletados mantêm suas notas anteriores e seus alertas/leitura quando as menções não mudam. Somente resultado global `ok`, inclusive vazio legítimo nas duas agendas, autoriza limpar também eventos ausentes do inventário.

## Baseline e atualização

São **60 pares fonte/data**. `state` permite acompanhar pares processados e falhas. O botão de sincronização processa um par por chamada e continua até 60; cancelar interrompe após a chamada em curso. Uma nova tentativa retoma pares pendentes. Com os 60 processados, iniciar novamente atualiza um par com versão pública mais recente ou prazo de reconsulta vencido, sem ficar preso em um sucesso cujo cache ainda é válido.

A função agendada `refreshShorthandNotes`, a cada cinco minutos, coleta até um par público por execução e atualiza alertas de até dez tenants em rodízio (um par por tenant). Não depende de uma tela aberta. O baseline inicial é gradual: 60 execuções equivalem a aproximadamente cinco horas sem falhas, contenção ou atrasos; a interface pode acelerá-lo. Clientes adicionais podem levar mais ciclos para receber todos os alertas.

O cache público é reconsultado após seis horas em caso de sucesso, uma hora se parcial e quinze minutos se erro. Pares nunca coletados têm prioridade. Locks de dez minutos evitam sincronizações concorrentes e expiram se um processo morrer. Cada requisição de coleta tem até 240 segundos, deixando tempo para persistência e alertas no callable de 540 segundos.

A cobertura da fonte/data e a completude de cada evento são independentes. O coletor retorna `events: [{ id, complete }]` para os eventos descobertos; falhas e eventos não processados por prazo ou limites permanecem incompletos. Um evento só é completo após obter e validar toda a transcrição aceita pelo adaptador, sem avisos próprios. No Senado, quartos não finais, sessões encadeadas não coletadas e realização não confirmada impedem essa classificação. Na Câmara, mantém-se o contrato de validação da íntegra Escriba; não há verificação independente de completude da publicação na origem.

Somente partes de eventos completos são publicadas. Todas as partes de reposição são gravadas antes de excluir as excedentes do mesmo evento, inclusive quando outro evento ou inventário deixa o dia `partial`. Eventos incompletos não sobrescrevem o acervo anterior, mesmo que retornem algum texto; se ainda não houver acervo, aguardam uma coleta completa. Falha, texto vazio ou transcrição ainda não publicada não equivalem a um evento completo vazio. A reconciliação global de um dia `ok` também remove notas de eventos que não constam mais do inventário. A remoção dos alertas acompanha o processamento de cada cliente, não é simultânea para todos os tenants.

Novas partes incluem `eventId` e `part` (ordinal a partir de 1), preservando a fórmula dos IDs existentes. A separação inclui fonte, data e tipo de evento (`sessao`/`reuniao` no Senado). Para registros antigos sem `eventId`, somente URLs oficiais exatas geradas pelos adaptadores identificam o evento; registros sem identidade confiável são preservados em dias parciais e podem ser reconciliados num dia completo. Não há migração destrutiva ou novo índice composto.

As gravações e exclusões podem envolver vários lotes: esta política não oferece publicação atômica por versão. Leitores concorrentes ou falhas de persistência entre lotes ainda podem observar uma atualização intermediária. A pesquisa consulta apenas a janela móvel; documentos antigos não são automaticamente eliminados. A política de retenção física deve ser definida conforme custos e necessidade histórica.

## Pesquisa

`createPerson`, `action: 'shorthandNotes'`, `notesAction: 'search'`, `tenantId`, `query`, `source` (`all`, `camara`, `senado`) e `cursor` opcional.

- De 2 a 150 caracteres e no máximo dez termos; exige todas as substrings sem distinção de acentos/maiúsculas.
- Até 50 resultados e 300 partes examinadas por página; uma página sem resultados ainda pode fornecer cursor.
- Cursor vinculado a consulta, fonte, janela e identidade do parlamentar; mudanças exigem nova busca.
- Documentos extensos são divididos em partes de até 150 mil caracteres. Termos precisam ocorrer na mesma parte. O link abre a íntegra oficial.
- A resposta informa cobertura parcial e não devolve a íntegra de cada parte, apenas trecho contextual.
- Toda página inclui `context: { tenantId, identity, window: { from, to } }`, calculado com o cliente autorizado e a janela efetivamente usada na consulta, nunca com metadados de contexto enviados pelo navegador. Cursores inválidos/incompatíveis mantêm `invalid-argument` e incluem `details.reason: 'shorthand-search-cursor-invalid'` para orientar a recuperação da interface.

A interface só permite pesquisar após receber o estado inicial. Atualização, sincronização e recarga após leitura usam a mesma aceitação de estado por tenant, identidade e janela. Mudança nessa chave limpa resultados/cursor e invalida respostas pendentes, mantendo termos e fonte; atualizações de cobertura/leitura na mesma chave preservam a pesquisa. Gerações de requisição também impedem que resultados, erros e finalizações antigos alterem uma busca nova. A troca de tenant mantém a sessão React isolada por chave.

A resposta de busca precisa corresponder ao contexto capturado pela pesquisa. Metadados ausentes/divergentes ou cursor incompatível descartam os resultados, informam a necessidade de nova busca e solicitam estado atualizado. Se outra operação estiver em curso, essa recarga fica pendente até sua conclusão; novas buscas permanecem bloqueadas até a recarga válida. As chamadas Firebase em andamento não são canceladas no servidor: suas respostas obsoletas são ignoradas. Uma trava síncrona evita requisições duplicadas de busca/paginação antes do próximo render.

A mudança de dia em Brasília é detectada no estado inicial, nas atualizações periódicas da aba visível (intervalo de 60 segundos, sem garantia sob atrasos/falhas), na sincronização, na recarga após leitura ou na conferência do contexto de uma resposta de busca. Não há timer específico à meia-noite. Frontend e backend devem ser publicados com esse contrato compatível: uma resposta antiga sem `context` não é exibida.

## Alertas e isolamento

Cada parte com menções produz um alerta determinístico por identidade parlamentar e tenant, contendo contagem, trecho, data e link. **O baseline histórico também gera alertas** — diferentemente do monitor de emendas, aqui o objetivo é localizar citações já existentes nos 30 dias anteriores.

O nome completo cadastrado é comparado literalmente, sem acentos/maiúsculas e tolerando espaços/quebras de linha. Limites Unicode evitam casar nomes dentro de palavras maiores. Não há resolução de homônimos, apelidos, sobrenomes isolados ou inferência de que outro orador citou a pessoa: identificações de oradores também contam. A equipe deve conferir a fonte. A divisão prefere limites de parágrafo/palavra. Um contexto anterior de até 500 caracteres permite contar nomes que atravessem a divisão, sem contar novamente menções pertencentes à parte anterior.

Reprocessar o mesmo texto não duplica alertas nem perde a leitura; alterar a contagem volta o alerta para não lido. Trocar ID, Casa ou nome do parlamentar isola o novo conjunto de alertas. `read` só altera um alerta existente sob essa identidade. A interface mostra até 200 alertas mais recentes, com não lidos e total de menções referentes **apenas aos alertas retornados**.

Dados públicos ficam em `shorthandDays` e `shorthandNotes`. Metadados de processamento e alertas privados ficam em `shorthandClients/{tenantId}/identities/{hash}/days|alerts`. Controle do worker fica em `shorthandWorkers`. Não há leitura/escrita direta pelo cliente: aplica-se o deny-all existente em `firestore.rules`; acesso apenas pelo callable autorizado.

## Limites e implantação

Por fonte/dia: até 100 páginas, 500 eventos, 30 segundos/HTTP, 20 MB/resposta e 20 milhões de caracteres totais. Limites atingidos são reportados como cobertura parcial, nunca como ausência de menções. Corpos são lidos com limite de bytes e links/redirects são restritos a hosts oficiais HTTPS.

As partes textuais não são indexadas pelo Firestore (`firestore.indexes.json`). Lotes de até dez partes respeitam o limite de tamanho por requisição. A busca textual é feita no backend, paginada, não por índice full-text externo.

Implantar Hosting, Functions e índices pelo fluxo normal do projeto. A função agendada usa a mesma service account dos monitores existentes e requer permissões de Firestore/Cloud Scheduler já adotadas pelo projeto. Não há novas credenciais de API. **Implementar a feature não preenche o Firestore de produção**: a carga acontece após deploy pelo agendamento ou pelo botão de sincronização.

## Implementação e testes

- Interface: `app/shorthand-notes-view.tsx`; controle de contexto/concorrência em `lib/shorthand-search-session.ts`; catálogo central em `lib/app-routes.ts`, navegação/carregamento em `app/production-page.tsx`; restrição de modo em `lib/system-mode.ts`.
- Regras puras: `functions/src/shorthand-core.ts`.
- Adaptadores oficiais: `functions/src/shorthand-sources.ts`.
- Persistência, autorização, pesquisa e scheduler: `functions/src/shorthand-notes.ts`; dispatch/export em `functions/src/index.ts`.
- Unitários: `functions/test/shorthand-core.test.cjs`, `functions/test/shorthand-sources.test.cjs`, `tests/app-routes.test.mjs`, `tests/system-mode.test.mjs` e `tests/shorthand-search-session.test.mjs`. Os testes da sessão usam promessas controladas para contexto, respostas fora de ordem, recuperação e descarte após desmontagem; não substituem testes do componente montado ou de navegador.
- Emulador: `functions/test/shorthand-notes-handler.test.cjs` (incluído em `npm run test:integration`). Verifica baseline de 60 pares com fixtures, isolamento, busca/cursor, deduplicação, leitura, falha de fonte e agendamento sem UI. Inclui parser real com HTTP simulado para esquemas inválidos e revisão/redivisão de transcrição em dia parcial, remoção de partes/alertas obsoletos, preservação de eventos incompletos e compatibilidade conservadora com registros antigos. Não efetua HTTP real às Casas.

Build: `npm run check:deploy`. Testes: `npm run test:unit` e `npm run test:integration` (Node 22; integração requer Java e emulador Firestore).
