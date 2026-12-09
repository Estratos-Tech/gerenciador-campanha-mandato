# Atuação Política — passagem do Stitch TEST

## Escopo e contratos

Rodada local de 7 de dezembro de 2026, referente às etapas 20–33 do [inventário Stitch](mandato-prime-stitch-test-inventory.md#atuação-política). A implementação adota [C07 v1](mandato-prime-political-contract.md), [C08 v1](mandato-prime-events-contract.md) e [C09 v1](mandato-prime-briefs-contract.md), sob os destinos e grants existentes do [C02](mandato-prime-governance-contract.md). Esta passagem registra implementação e verificações locais; não constitui aceite visual do usuário ou homologação integrada.

A entrada é `http://127.0.0.1:5178/stitch-shell-preview.html#/political/carometro`, com Vite em modo `test`. O [shell](../../firebase-app/stitch-shell-preview.tsx) usa o [Carômetro](../../firebase-app/stitch-political-directory.tsx) e a [suíte política](../../firebase-app/stitch-political/index.tsx). Paleta, tipografia, raios, cabeçalho e menu derivam do [pacote Stitch](../references/stitch/README.md); as variáveis CSS da suíte são obtidas do catálogo central `components/stitch/colors.json`. Não há importação de componentes ou tokens Maré/Prime nessa suíte.

## Etapas implementadas e fronteiras

Os caminhos da tabela são fragmentos da entrada de prévia, e não novas rotas de produção.

| Etapa | Entrada TEST | Implementado no contrato disponível | Limite que permanece |
| --- | --- | --- | --- |
| 20 · Diretório | `/political/carometro` | Cards/lista, filtros C07, busca na página, paginação e abertura do perfil. | Sem foto autorizada, totais globais ou filtros por vínculos no DTO da lista. |
| 21 · Cadastro | `/political/nova` | Dados declarados e contatos opcionais, revisão antes da confirmação e `createLeader` idempotente. | Descrição livre de “Outra atuação” exige extensão; não cria conta Auth. |
| 22 · Perfil/dossiê | `/political/perfil?leader=…` | Perfil, consulta explícita de contatos, notas, visitas, demandas, relações e histórico paginado. | Valor direcionado/total e exportação do dossiê precisam de contrato, fonte e autorização próprios. |
| 23 · Recepção | `/political/recepcao` | Projeção mínima e entrada idempotente na fila de espera. | Atribuir assessor, retirar, justificar e recolocar não integram C07 v1. |
| 24 · Agenda interna | `/political/agenda` e `/political/eventos` | Lista paginada, busca local e painel do evento, com submenu de etapas. | Não representa agenda oficial coletada de fonte externa. |
| 25 · Portaria | `/political/portaria` | Inscritos e check-in manual com recibo. | Leitura de QR individual de presença exige operação própria. |
| 26 · Inscrição | `/political/inscricao?convite=…` | QR/convite, formulário público claro, finalidades separadas, recibo, retirada/revogação e preenchimento local opcional com edição/apagar. | Link sintético só funciona na mesma sessão; não há reconhecimento de pessoa por e-mail nem validação de titularidade. |
| 27 · Evento | Modal Novo evento e painel de edição | Campos C08, revisão e metadados administrativos declarados. | Solicitante, responsável, assessores e referências textuais não criam relações com entidades. |
| 28 · Acervo | `/political/acervo` | Lista privada, validação de arquivo e simulação de registro de metadados C08 v1. | Upload remoto e links assinados não foram integrados. Retratos, seleção sensível C08 v2 e busca facial continuam indisponíveis. |
| 29 · Comunicação/pesquisas | `/political/comunicacao`, `/political/pesquisas`, `/political/pesquisa?token=…` | Preparação/cancelamento de avisos, pesquisa operacional vinculada ou avulsa, revisão/estados, emissão/revogação de link, resposta/retirada e contagens distintas. Preenchimento de nome/contato é opcional e local. | Sem segmentação por interesse, campanhas, transporte, prova de contato ou entrega. |
| 30 · Resumo territorial | `/political/territorio` | Briefing factual C09 com UF e recorte explícitos, fontes e cobertura. | Não conclui RF-25 (mapa/eleitos) nem gera discurso livre. |
| 31 · Relatórios | `/political/relatorios` | Configuração, relatório imutável, exportação inline TXT/JSON/PDF e apresentação da fila. | Downloads assinados da fila exigem Storage e integração real; não há sucesso simulado para eles. |
| 32 · Detalhe do evento | `/political/detalhe?event=…` | Edição, inscrições, convite e acervo C08 v1 contextualizados. | Subálbuns, feed com pessoas marcadas e seleção sensível aguardam a etapa C08 v2. |
| 33 · Anotações do evento | Sem ação de gravação | Fronteira registrada no inventário. | Faltam operação versionada, revisão e histórico para Assunto/Compromissos/Assessoria. Não foi criado salvamento fictício. |

`/political/conferencia` apresenta o Coach factual C09. `/political/qr` reutiliza Meu Perfil/QR do Assessor C02/C07, separado do QR de inscrição C08. O Resumo territorial reutiliza `political.reports`. O Mapa territorial ganhou rota TEST própria após esta passagem, descrita abaixo.

## Mapa territorial no Stitch TEST — 8 de dezembro de 2026

`/political/mapa` apresenta o [Mapa territorial](../../app/mandate-territory.tsx) dentro do shell Stitch, separado do Resumo territorial C09 em `/political/territorio`. A rota exige o destino C02 `political.territory` e o grant `politica.territorio.read`. A navegação de Brasil, UF, município ou região administrativa do DF, filtros por cargo e acervo histórico reutilizam o componente do shell operacional `/mapa-territorial`.

Na prévia, a [fonte TEST](../../app/stitch-test/territory-source.ts) fornece somente representantes fictícios para a consulta de eleitos atuais. O aviso TEST, os nomes demonstrativos e a ausência de links para propostas, votos e fonte oficial impedem que essa resposta pareça dado confirmado. O acervo histórico continua lendo os arquivos TSE versionados pelo componente; malhas de UFs e municípios externos ainda dependem do IBGE. A consulta operacional mantém sua fonte pública real. A prévia não comprova integração remota do novo destino C02 nem homologação dessas fontes.

O build Stitch TEST, o lint e a inspeção no navegador passaram: menu separado, mapa do Brasil, seleção do DF e suas regiões, representantes demonstrativos e temas claro e escuro. A rota operacional `/mapa-territorial` também passou a usar um shell Stitch próprio, preservando a barreira C02 e o adaptador real da Callable `mandatePublicData`. O gate C02 e a homologação remota seguem como etapas distintas, sem deploy nesta alteração.

## Estado e autorização da simulação

A [fonte TEST](../../firebase-app/stitch-political/source.ts) vive por sessão/tenant do shell e preserva alterações ao trocar de página. Recarregar reinicia os dados; uma nova aba não compartilha os tokens ou recibos. A fixture revalida grants atuais nas operações cobertas. A simulação de [pesquisas](../../firebase-app/stitch-political/feedback-source.ts) usa as ações já contratadas de `mandatoFeedback`, sem novo endpoint ou fornecedor. A navegação continua fechada enquanto C02 é revalidado; um destino disponível não concede permissão de mutação.

O preenchimento público opcional guarda apenas campos de preenchimento no dispositivo. Não guarda tokens de acesso, respostas ou consentimentos. O aviso sobre dispositivo compartilhado e a ação de apagar ficam disponíveis antes e depois da confirmação. Retirada da resposta e exclusão da preferência local são ações distintas.

Os gates C07–C09 não foram ativados. Nenhum transporte, Storage, Firebase Auth, App Check, fonte oficial, modelo de IA ou migração foi homologado por esta rodada. Os retornos sintéticos não comprovam integração pública anônima, separação real entre tenants ou efeitos remotos.

## Verificações e continuidade

`npm run check:docs` passou. `npm run lint` terminou sem erros e com avisos fora dos arquivos novos da suíte; o lint dirigido à suíte terminou sem avisos. O build TEST passou com o aviso de tamanho de chunks. `npm run build:firebase` não pôde iniciar a compilação por ausência de `VITE_FIREBASE_CONFIG`, inclusive usando o arquivo local de ambiente HML disponível. Não foi inventada configuração para declarar esse build aprovado.

Foram executados os testes locais de diretório (`../../tests/stitch-political-directory.test.mjs`, pendente de consolidação no Git), suíte (`../../tests/stitch-political-suite.test.mjs`, pendente de consolidação no Git) e [workspace](../../tests/mandato-workbench.test.mjs), além de checagem TypeScript da suíte, lint e build da entrada TEST. Os cenários protegem revisão, repetição/conflito, projeção mínima, retirada/revogação, contagens de pesquisa e exportação/hash.

O navegador local percorreu cadastro/revisão de liderança, consulta explícita de contatos, notas, visitas/histórico, demandas, vínculo com evento, fila de recepção, cadastro de evento, check-in, preparação de aviso, convite/inscrição, resposta/retirada de pesquisa, registro sintético de metadados de foto e download TXT. Foram capturadas telas claras/escuras e conferida a ausência de transbordamento horizontal a 390 px na Agenda. A inspeção visual identificou e corrigiu variáveis de cor ausentes, que deixavam os painéis transparentes. Essas verificações são locais com dados sintéticos; não equivalem a E2E integrado ou aceite individual das telas.

A próxima etapa funcional exige resolver os limites da tabela nos respectivos contratos ou disponibilizar backend em ambiente autorizado. As partes contratadas independentes desta rodada estão implementadas. Não houve deploy, publicação, commit ou push.

## Plano de recuperação de fidelidade — 7 de dezembro de 2026

A auditoria visual identificou identidade próxima e composição insuficiente. Esta rodada mantém C07/C08/C09 v1 e implementa os templates do Stitch com adaptações explícitas, sem novos endpoints ou ativação de backend.

| Ordem | Prioridade / entrega | Situação | Verificação de saída |
| --- | --- | --- | --- |
| 1 | P0 — cabeçalhos, superfícies, modais e navegação mobile | Implementado e verificado localmente | Modal central, dois temas e conteúdo acessível na primeira tela mobile. |
| 2 | P1 — Recepção e Portaria enxutas | Implementado e verificado localmente | Busca local, ficha/fila e tabela de check-in; grants e recibos preservados. |
| 3 | P2 — Carômetro, cadastro, dossiê, Agenda e detalhe | Implementado e verificado localmente | Estruturas próprias do Stitch; cadastro, edição, notas e vínculos funcionais. |
| 4 | P3 — Acervo, Comunicação e Pesquisas | Implementado e verificado localmente | Galeria/estados vazios, composição em painéis e preparação sem promessa de envio. |
| 5 | P4 — Território, Relatórios, Coach, QR e páginas públicas | Implementado e verificado localmente | Recortes e fontes em templates próprios, exportação e consentimentos; regressão visual/funcional. |

A anotação de evento, os subálbuns/recursos sensíveis v2 e as outras extensões já relacionadas nesta passagem continuam dependentes de contrato. Recuperar a fidelidade visual não cria essas capacidades.


## Resultado da recuperação de fidelidade

As cinco etapas acima foram executadas na ordem P0–P4. A [composição visual](../../firebase-app/stitch-political/fidelity.css) recupera cards horizontais no Carômetro, três blocos no cadastro, cabeçalho/feed/resumo do dossiê, lista/contexto da Agenda, galeria do Acervo e painéis próprios de Comunicação, Pesquisas, Território, Relatórios e Coach. Recepção e Portaria mantêm os painéis operacionais compactos no [shell compartilhado](../../firebase-app/stitch-shell-preview.tsx), com acesso ao menu do módulo. A navegação mobile começa recolhida; links de perfil/cadastro e detalhe mantêm o destino pai selecionado. O detalhe do evento tem rota própria e recebe a navegação somente após a confirmação de criação.

Os QRs mantêm dimensões legíveis; o QR de inscrição C08 continua distinto do QR do assessor C07. Os formulários públicos usam cartões compactos e tema claro, com consentimentos separados. O [cartão de captação](../../firebase-app/stitch-political/intake.tsx) apresenta identidade genérica do canal porque a projeção pública não informa o nome do assessor. A fixture C07 foi alinhada aos estados `received`/`withdrawn`, mantendo a revogação/retirada pela capacidade de gestão mesmo após revogação do convite. Ela não afirma identidade verificada ou mensagem enviada.

A tabela da Portaria mantém a seleção/registro visíveis e reconsulta os indicadores do evento após o recibo de check-in. A lista não informa presença anterior por participante, e o contrato não permite calcular espera ativa a partir do total cumulativo de inscrições. A comunicação mantém a tabela com rolagem própria e os retornos em painel lateral. Recursos sem contrato permanecem explicitamente indisponíveis, sem fotos, quantidades ou vínculos inventados.

Os [formatadores de briefing](../../firebase-app/stitch-political/presentation.ts) preservam ausência, conflito e subtotal parcial, sem somar etapas financeiras. Seus cenários e os de captação/revogação foram adicionados aos testes de apresentação (`../../tests/stitch-political-presentation.test.mjs`, pendente de consolidação no Git). Passaram os quatro arquivos de teste (apresentação, diretório, suíte e workspace), TypeScript dirigido, `npm run lint` sem erros (avisos existentes no repositório) e `git diff --check`. O build da entrada Stitch em modo TEST passou; permanece o aviso de chunks grandes. O build principal continua limitado pela configuração Firebase ausente já registrada acima.

A regressão final de navegador passou por 14 grupos de fluxos C07–C09: cadastro/revisão; edição/contatos; notas; visitas/histórico/vínculos; recepção; check-in e indicadores; preparação sem envio; metadados/galeria e link assinado indisponível; detalhe/modal; inscrição e retirada/revogação; pesquisa e retirada; relatórios e download TXT; Coach; QR/captação e retirada/revogação. Não houve erro de página. Foram registradas capturas nos dois temas e seis recortes mobile a 390 × 844, sem transbordamento horizontal; o conteúdo principal inicia entre 78 e 367 px. As capturas finais e a comparação interativa ficam no artefato local `stitch-fidelity-after/resultado-stitch.html`, acompanhado de `verification.json` e `result-manifest.json` na área de visualizações da sessão. A comparação é qualitativa e registra adaptações; não declara identidade pixel a pixel nem aceite visual do usuário.

Próxima etapa: disponibilizar integrações em ambiente autorizado ou definir as extensões contratuais listadas na tabela. Essas dependências não foram declaradas concluídas por esta recuperação visual. Gates C07–C09 continuam desativados; não houve deploy, publicação, commit ou push.


## Agenda Oficial do legado no Stitch TEST

A rota `/political/agenda-oficial` reutiliza [MandateAgenda](../../app/mandate-agenda.tsx) e [AgendaView](../../app/agenda-view.tsx), preservando calendário mensal, seleção da data, agenda do parlamentar, cadastro, edição de data e endereço, mobilização, Câmara, Senado e STF, períodos de um ou sete dias, links de programação, votações paginadas e leis. A [camada visual Stitch](../../firebase-app/stitch-political/official-agenda.css) adapta superfícies, botões, tipografia e diálogos nos dois temas. A rota C08 continua em `/political/agenda` sob o rótulo Agenda Interna.

Os contratos operacionais reutilizados são a [Callable mandatePublicData](../../functions/src/mandate-public.ts) para `agenda`, `votes` e `laws`, a coleção `events` e suas [regras](../../firestore.rules) para compromissos internos e o fluxo `suggestEventVolunteers` para mobilização. São operações legadas existentes com os formatos em código, sem conversão para o contrato de eventos C08. A [fonte TEST](../../firebase-app/stitch-political/official-agenda-source.ts) simula esses dados em memória por sessão e gabinete, sob a projeção C02 descrita em [Navegação](../frontend-navigation.md#atuação-política-no-shell-stitch-test). Os componentes compartilhados preservam seus adaptadores operacionais quando não recebem a fonte TEST.

A revisão local verificou troca de mês e de fonte, períodos e resultado vazio, paginação de votações e consulta de leis, cadastro, edição e mobilização, preservação de alterações ao alternar entre as agendas, temas claro e escuro e largura de 390 px. O navegador não fez chamadas aos serviços Firebase. Os testes da fonte TEST (`../../tests/stitch-official-agenda.test.mjs`, pendente de consolidação no Git) verificam permissões, isolamento e formatos de consulta. Restam a homologação das fontes reais e a equivalência das permissões operacionais legadas no ambiente C02 antes de qualquer migração em produção.

O formulário **Atividade legislativa · Votações e leis** usa os controles de formulário Stitch (`../../components/stitch/form-controls.tsx`, pendente de consolidação no Git) na rota TEST, com rótulos associados, seleção, datas e busca responsivas, além dos botões da biblioteca Stitch. A consulta, a filtragem local e a paginação permanecem no componente compartilhado; o consumidor operacional legado conserva sua apresentação anterior. As cores dos controles e da Agenda Oficial vêm do catálogo central `components/stitch/colors.json`, aplicado nos dois temas.


A adaptação por perfil foi verificada no navegador em três cenários TEST: leitura de compromissos e fontes com o cenário **C02: agenda somente leitura**, gestão com os dois grants e bloqueio por link direto sem destino ou permissão. Em leitura, os cartões não abrem mobilização e a fonte não retorna a lista de pessoas ou as sugestões. A autorização da fixture só existe enquanto a projeção atual do mesmo gabinete libera `political.events`. A simulação não amplia permissões de mobilização em produção.

As [regras de `events`](../../firestore.rules) usam papéis e fronteiras legadas para leitura e gravação e excluem membros C02 v2. A integração real depende de uma operação autorizada no servidor para consultar e alterar os compromissos existentes, preservando datas, calendário e campos legados. O catálogo e a projeção de pessoas da mobilização precisam explicitar quem pode ver nomes e contatos e como filtrar gabinete e rede. A consulta a pautas, votações e leis conserva as fontes e o formato existentes. Esses ajustes de autorização não exigem reescrever a tela nem transferir eventos para o C08.
