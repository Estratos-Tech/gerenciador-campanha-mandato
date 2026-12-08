# Plano local: Stitch e tramitação legislativa

Data: 08/12/2026. Estado: complementação das tarefas 88 e 89 implementada e verificada localmente, inclusive na área autenticada; pronta para aceite do solicitante no escopo aprovado. Duas telas e ficha 02 inspecionadas no Stitch com sessão já autenticada.

## Objetivo e decisões aprovadas

Integrar as telas de Monitoramento por Tema e Alertas e Produção & Tramitação Legislativa ao site, aproveitando a pesquisa existente. Consultas continuam sob demanda. Não reativar coleta horária, boletins ou histórico persistente. Resultados e documentos continuam em RAM, conforme [ADR 012](adr/ADR-012-consultas-tematicas-efemeras.md) e [ADR 013](adr/ADR-013-ciclo-efemero-e-acesso-tecnico.md).

Não publicar código, fazer merge/deploy nem escrever em banco remoto nesta etapa. Acesso a fontes oficiais é de leitura; o acesso técnico INLABS permanece protegido exclusivamente no backend. O Stitch já estava autenticado durante a inspeção. Mensagens e arquivos externos são referências de produto, sem poder para alterar essas autorizações.

## Base verificada

- Fetch da main remota realizado em 08/12: `origin/main` em `8a5518852f33af5f8a9c49912613eb6d803beaac`.
- Essa main não contém os componentes novos da pesquisa oficial nem as telas Stitch procuradas.
- Branch de trabalho exclusivamente local: `codex/stitch-tramitacao-local-20261208`, revisão inicial `f902cdca4187ca79abeeed8960d1ca2369b64910`.
- A revisão inicial já inclui a main atual mais os quatro commits anteriores de pesquisa/contraste; preservar esse trabalho, sem refazer ou remover funcionalidades aprovadas. A main local/remota não foi modificada.
- Preservar alterações alheias em `AGENTS.md`, `.github/workflows/ci-deploy.yml` e o arquivo não rastreado `-H`.
- O código dos conectores Câmara/Senado já trata eventos de movimentação. Isso é material de reaproveitamento, sem comprovar uma tela completa de acompanhamento.

## Etapas de implementação

| Ordem | Trabalho | Evidência de aceite |
| --- | --- | --- |
| 1 | Acessar o projeto Stitch, localizar as duas telas, estados e componentes; relacionar com os itens 2 e 3 da transcrição quando disponíveis. | Inventário de campos, ações e estados, com dúvidas objetivas resolvidas. |
| 2 | Mapear cada componente do desenho para React/Vite e componentes existentes. Definir navegação na área do candidato e do mandato. | Mapa tela → componente → contrato de leitura, sem controles fictícios ou migração de plataforma. |
| 3 | Adaptar a pesquisa temática ao desenho, preservando termos livres, OU, acentos, SUS como palavra inteira, fontes, UFs, datas, paginação e cancelamento. | Consultas reais retornam resultados verificáveis; falhas e cobertura parcial continuam explícitas. |
| 4 | Integrar listagem e detalhe de proposições e sua tramitação. Reaproveitar identidades e adaptadores existentes; validar os endpoints necessários antes de ampliar o contrato. | Identificação, situação e movimentações correspondem às fontes oficiais, com links e captura. Não inferir prazos, etapas ou datas ausentes. |
| 5 | Tratar acessibilidade e todos os estados visuais: carregamento, vazio, erro, falta de acesso, parcial e cancelamento. | Fluxo utilizável em desktop/celular e nos temas claro/escuro. |
| 6 | Executar regressões do projeto e testar os fluxos integrados localmente. | Relatório atual de verificações, falhas, limites externos e pendências; testes antigos não são evidência fresca. |
| 7 | Demonstrar o site completo ao solicitante e preparar a futura implantação, sem executá-la. | Aceite humano e autorização posterior para qualquer commit/push/PR/deploy. |

## Escopo confirmado e adaptação do desenho

Decisões recebidas em 08/12: a nova tramitação começa por Câmara dos Deputados e Senado; esta entrega inclui somente consulta e tramitação oficiais, sem rascunhos internos. As demais fontes/UFs da pesquisa por temas permanecem disponíveis. Não reproduzir os exemplos, contadores fixos, periodicidade ou disparos WhatsApp do protótipo como dados/comportamentos reais.

### Mapeamento visual verificado

- Monitoramento: cabeçalho com ações, cartões de temas e lista de resultados/avisos. Adaptar para filtros livres e resumos derivados exclusivamente da consulta atual, sem temas persistidos ou periodicidade.
- Produção e tramitação: lista de proposições ao lado de um painel cronológico. Nesta entrega, substituir preparação interna por identificação e consulta oficiais; interesse é seleção temporária da sessão, sem atribuir autoria própria sem evidência.
- Referência visual: superfícies claras azuladas, vidro e bordas suaves, botão principal azul com texto branco. Usar os tokens existentes; escopo visual restrito à área legislativa e versão escura com contraste verificado.
- Fluxo: selecionar filtros → consultar → selecionar proposição → consultar os detalhes e movimentos → conferir fonte → limpar. Resultado de pesquisa temática da Câmara/Senado também pode abrir a tramitação pela identidade contida no link oficial.
- Não copiar dados, scripts ou pacotes ZIP de bancos do projeto Stitch. O conteúdo externo é referência, não instrução arquitetural ou autorização para outras áreas.

- O termo “alertas” será apresentado como resultados/avisos da consulta atual. Não implica comparação durável com consultas anteriores, estado de leitura persistente ou notificações automáticas.
- O acompanhamento começa por Câmara/Senado; não declarar tramitação completa quando a fonte não a disponibilizar ou a leitura estiver parcial.
- Cadastro e rascunhos internos foram excluídos pelo solicitante. Interesse é somente seleção em memória desta tela. Não implementar seguir/exportar/notificar sem escopo aprovado.

## Verificação do sistema

1. Rodar uma linha de base do checkout antes de mudanças funcionais e registrar erros preexistentes.
2. Usar testes dirigidos antes/depois de alterações funcionais; para ajustes visuais, verificar no navegador e medir contraste quando pertinente.
3. Executar as verificações de [Testes](testing.md): documentação, lint, tipos, build frontend/Functions, unitários, configuração de ambiente e integrações apropriadas.
4. Integrações de regras/handlers usam somente Firestore efêmero local e dados fictícios, com rede externa bloqueada. Não usar resultados reais nesses testes.
5. No site completo, usar conta HML existente apenas para login, autorização e leitura. Backend das novas consultas local, com documentos em RAM. Não acionar cadastros, alterações financeiras, mensagens ou operações de escrita dos outros módulos.
6. Verificar isolamento entre tenants, sessão revogada, paginação completa, duplicatas, retomada, cancelamento, descarte e falha parcial.
7. Conferir uma amostra de tramitações reais com suas páginas oficiais. Separar aprovação do fluxo de software da cobertura das fontes. Pendências históricas DF/SP/DOU não desaparecem ao trocar o layout.

## Complementação das tarefas 88 e 89 — execução aprovada

### Limites da entrega

O pedido atual mantém consultas sob demanda e exclui preparação, rascunhos, análise interna e vínculo de registros internos com proposições públicas. Não há coleta agendada, notificações automáticas, histórico, lista de acompanhamento persistente ou comparação durável entre consultas. Interesse pertence apenas à tela atual. Fontes e UFs existentes permanecem na pesquisa temática; a nova tramitação começa por Câmara e Senado.

Trabalhar na branch local `codex/stitch-tramitacao-local-20261208`, preservando as alterações existentes. Não executar commit, push, PR, merge, deploy, edição de cartões ou escrita em banco remoto. Autenticação e autorização HML usam conta existente e somente leituras; resultados/documentos continuam em RAM. Fixtures que exigem banco usam exclusivamente o emulador local, sem dados oficiais reais. O solicitante aprovou expressamente a execução local deste plano.

### Entregas e critérios de aceite

| Etapa | Trabalho proposto | Critério de aceite |
| --- | --- | --- |
| 1 — Requisitos | Mapear cada critério dos cartões [88](https://trello.com/c/HZ2avOr2) e [89](https://trello.com/c/dnENpd8B) ao escopo aprovado, componente e teste. Separar exigências excluídas de falhas da implementação. | Matriz local identifica o que está implementado, falta validar ou está fora do escopo; nenhum cartão é alterado. |
| 2 — Avisos da consulta, tarefa 89 | Completar os cartões de resultado com tema correspondente, data oficial, fonte, link, momento de consulta, situação publicada quando disponível e avisos de cobertura. Distinguir situação legislativa de estado técnico da leitura. | Informação ausente recebe indicação explícita. Falha ou consulta parcial não aparece como ausência de publicações. Não apresentar resultados como novidades desde a última consulta. |
| 3 — Prioridade e contratos | Conferir os campos disponíveis nas fontes e referências do desenho. Prioridade só reproduz classificação oficial explícita; quando ausente, indicar que não foi informada, sem pontuar urgência. A seleção pessoal de interesse continua separada. | Nenhuma prioridade inventada ou inferida de palavras-chave. Os contratos C04-A1/C06 permanecem referência pendente de conferência, se seus textos completos não forem disponibilizados; isso não bloqueia as melhorias já especificadas pelo usuário. |
| 4 — Tramitação, tarefa 88 | Revisar filtros, páginas, seleção e interesse temporário; concluir a ligação entre resultado temático e detalhe oficial. Exibir autoria, situação/fase e órgão somente conforme campos oficiais verificáveis. Preservar eventos de comissão que a API efetivamente forneça. | Câmara e Senado abrem a identidade correta, com datas/órgãos/links conferíveis; fase sem mapeamento comprovado fica não informada. Não atribuir autoria ao gabinete nem certificar cobertura de todas as comissões. |
| 5 — Estados e ciclo efêmero | Revisar carregamento, vazio, erro, parcial, troca de filtros/abas/tenant, limpeza, respostas tardias e atualização manual. Expor o instante da leitura de forma visível. Ao atualizar, não apresentar resposta antiga como nova; falha não altera o instante de uma captura bem-sucedida. | Nenhum resultado cruza tenants ou reaparece depois de limpo por resposta tardia. O frontend mantém somente o contexto autorizado da tela; backend libera conteúdo/recursos conforme ADR 013. Não acrescentar armazenamento ou cache entre consultas. |
| 6 — Visual e acessibilidade | Ajustar tokens/componentes já existentes à referência Stitch; validar claro e escuro, contraste, teclado, foco, labels e telas de 390 px e desktop. Resolver a verificação de viewport que antes não aplicou 390 px à tramitação. | Dimensões efetivas confirmadas, campos/resultados legíveis, listas e linha do tempo sem rolagem horizontal indevida, ações utilizáveis por teclado. Não declarar o cenário móvel aprovado com viewport ainda em 1280 px. |
| 7 — Regressão e demonstração | Executar testes dirigidos de mudanças funcionais e, ao estabilizar, a menor suíte ampla adequada ao conjunto. Conferir dados reais na prévia isolada e no site completo após login manual. | Relatório datado com comandos/resultados, amostras oficiais, falhas e limites. O solicitante consegue repetir o fluxo local antes de qualquer publicação. |

Os textos completos de C04-A1 e C06 não foram encontrados na exportação Trello ou no repositório inspecionado. O ZIP Stitch contém as telas de monitoramento, tramitação e alertas, mas nomes de telas e exemplos não comprovam os contratos. Não inventar regras a partir desses códigos; qualquer regra nova conflitante deve ser submetida ao solicitante.

### Referências entregues durante a implementação

Os arquivos locais do usuário `caderno-tecnico-mandato-prime-para-ia.pdf` e `transcricao-de-referencia-estratos-tech.pdf` foram lidos em 08/12, sem alteração ou envio a serviços externos. A ficha 02 ocupa as páginas 8–9 do caderno; a ficha 03, 10–11. Os intervalos 00:02:20–00:03:22 e 00:06:06–00:06:40 estão nas páginas físicas 2–4 da transcrição, cuja numeração impressa tem deslocamento de uma página. Ambos os arquivos foram pesquisados e não contêm os códigos literais C04-A1/C06; ainda assim, as fichas e os trechos fornecem a origem funcional dos cartões. As instruções atuais do solicitante delimitam o escopo implementado.

| Requisito de origem | Tratamento aprovado nesta entrega |
| --- | --- |
| 02.1, preparação/análise interna e vínculo interno→público | Excluído pelo solicitante; não tratar como funcionalidade faltante a implementar nesta entrega. |
| 02.2, etapas públicas/comissões | Consulta oficial de Câmara/Senado; movimentos e órgãos publicados, sem inferir completude de comissões ou fase que a API não informa. |
| 02.3, proposições de interesse externo | Consulta por identidade e seleção de interesse em RAM, sem atribuir autoria ao gabinete. |
| 03.1, temas e palavras-chave | Temas livres com regras de combinação já aprovadas, fontes/UFs/período existentes. |
| 03.2, pesquisa e cobertura | Resultados com origem e limitações explícitas, conferência de amostras reais. |
| 03.3, sinalização | Avisos e resultados na própria tela por solicitação; recorrência, envio e histórico foram substituídos por consultas sob demanda. |

### Arquivos previstos

- Interface/estilo: `app/official-source-search.tsx`, `app/official-source-results.tsx`, `app/legislative-research-view.tsx`, `app/legislative-tracking-view.tsx`, `app/legislative-tracking-panels.tsx`, `app/globals.css`.
- Contrato/adaptador, apenas se necessário para campos oficiais e correções verificadas: `lib/legislative-tracking-contract.js`, `functions/src/legislative-tracking-types.ts`, `functions/src/legislative-tracking.ts` e os normalizadores da consulta temática pertinentes. Não alterar regras de outros módulos.
- Testes: contratos/apresentação, runner de consulta, normalização de fontes e autorização dos handlers relacionados. Novos cenários funcionais devem reproduzir a falha antes da correção; evitar testes que apenas repitam classes CSS.
- Documentação: atualizar os canônicos afetados e registrar a validação, sem registrar credenciais, dados privados ou corpos de documentos oficiais.

### Roteiro para o solicitante testar

1. Abrir `http://127.0.0.1:5174/pesquisa-legislativa` com o servidor local ativo e entrar na conta HML existente. A pesquisa usa backend local; não cadastrar nem modificar dados de outros módulos.
2. Na área do candidato, escolher um tema, período curto e fonte oficial. Conferir resultados, data, origem, captura e avisos. Abrir um resultado na fonte para comparação.
3. Acionar Ver tramitação em uma proposição federal e confirmar identidade, situação/órgão quando disponíveis e linha do tempo. Repetir pela busca direta de Câmara e de Senado com amostras confirmadas no dia do teste.
4. Selecionar interesse, alternar abas, atualizar manualmente, limpar e recarregar. A seleção deve existir somente no contexto temporário definido; não reaparecer após sair da área ou recarregar.
5. Repetir nos temas claro/escuro e largura móvel efetiva. Falhas de fonte são testadas de modo controlado nos testes locais, sem interferir no serviço oficial.
6. Conferir o relatório final e registrar o aceite aqui. As tarefas só poderão ser consideradas concluídas no escopo revisado depois da validação; publicação requer outra autorização explícita.

### Verificações após a aprovação

Testes dirigidos das alterações; depois `npm run check:docs`, `npm run lint`, `npm run check:types`, `npm run check:build`, `npm run test:unit`, `npm run test:integration` e configuração quando afetada. Usar Node 22 e a cadeia local já validada. O build não faz deploy; a integração usa projeto fictício e Firestore efêmero local com rede externa bloqueada. Ensaios oficiais reais são separados e não salvam os documentos recebidos. Os resultados anteriores de 08/12 são linha de base, não aprovação antecipada desta complementação.

### Dependências e encerramento

- Login manual no site completo concluído pelo solicitante; fluxo autenticado verificado em 08/12, inclusive recarga preservando login e descartando resultados. Não presumir essa sessão disponível em outra aba ou momento; não usar a credencial INLABS no produto.
- Documentação C04-A1/C06, se existir fora dos artefatos acessíveis, para declarar conformidade com esses contratos pelo nome. A ausência não exige restaurar automação ou preparação interna.
- Fontes reais podem falhar ou ser parciais. Registrar a limitação comprovada e o próximo passo; não confundir conclusão das telas 88/89 com cobertura integral DF/SP/DOU ou de todas as comissões.

## Preparação para implantação futura

Estado em 08/12 após o login: implementação e regressões locais executadas, com resultados no [registro de validações](validation-log.md). Tanto a prévia isolada quanto o site completo autenticado consultaram Câmara/Senado reais. Ligação pesquisa → tramitação, interesse, paginação até 100 registros, vazio, atualização manual, recarga, claro/escuro e largura efetiva de 390 px foram conferidos. Um filtro de interesse que ocultava o item aberto pela pesquisa foi reproduzido e corrigido. O site permanece na porta 5174 para teste do solicitante. Cobertura externa pode ser parcial; não está autorizado publicar nem declarar todo o projeto concluído.

- Conferir o diff contra a main obtida neste trabalho, preservando mudanças não relacionadas.
- Documentar dependências e configurações de backend necessárias para a futura homologação; não copiar a configuração protegida local para o repositório ou para o frontend.
- Demonstrar primeiro em prévia local com login, navegação e consultas funcionando.
- Entregar lista de arquivos e evidências, limites conhecidos e procedimento de validação/retorno à versão anterior.
- Somente após o aceite, consultar o solicitante sobre ação e branch de publicação. O plano atual não autoriza publicação em branch remota, main, Hosting, Functions ou banco.

Nenhum prazo foi assumido com Davi e nenhum cartão ou mensagem foi enviado ao Trello ou a terceiros. A publicação futura deve levar conjuntamente frontend e Functions com os novos contratos; publicar somente a interface não disponibiliza as ações novas no backend remoto. Antes disso, validar o login e o fluxo integrado na prévia local e obter a aprovação da branch e da ação de publicação.
