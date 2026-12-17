# Navegação por módulos

## Regra de navegação

A barra superior contém o seletor **Módulo**. O menu lateral mostra somente as páginas do módulo ativo. No celular, o painel operacional mantém seu menu lateral recolhível; os templates Maré legados também apresentam as páginas do módulo abaixo do seletor.

A URL é a fonte de verdade do módulo e da página selecionados. Abrir um link direto, atualizar a página ou usar voltar/avançar deve reconstruir a mesma seleção. O módulo não é guardado como preferência independente no armazenamento do navegador. Subrotas pertencem ao módulo da rota base, respeitando o limite de segmento: `/emendas/acompanhamento` pertence a Emendas; `/emendas-outro` não pertence.

Ao selecionar outro módulo, navegar para sua primeira página disponível na ordem do catálogo. Uma seleção desconhecida não deve produzir navegação. Com um único módulo já ativo, exibir seu nome com o seletor desabilitado. Se a rota atual não estiver mais disponível, permitir escolher o único módulo restante para recuperar a navegação, sem redirecionamento implícito. Sem módulos disponíveis, mostrar esse estado, sem adotar um módulo como fallback. Uma rota sem correspondência autorizada não recebe seleção nem menu de outro módulo; o painel operacional apresenta página indisponível.

## Catálogo

O catálogo de apresentação fica em [prime-navigation.ts](../lib/prime-navigation.ts), reutilizando as rotas de [app-routes.ts](../lib/app-routes.ts). As páginas abaixo só aparecem quando implementadas e disponíveis no contexto atual.

| Módulo | Páginas e rotas base, na ordem de entrada |
| --- | --- |
| Visão geral | Visão geral (`/`) |
| Relacionamento | Apoiadores (`/apoiadores`), Rede e jornada (`/rede-e-jornada`), Líderes / campanha (`/lideres-campanha`), Grupos (`/grupos`) |
| Atuação Política | Mapa territorial (`/mapa-territorial`), Agenda (`/agenda`), Eventos (`/eventos`) |
| Emendas | Emendas (`/emendas`), com a navegação interna existente de dashboard, acompanhamento, beneficiários e programas |
| Legislativo | Pesquisa legislativa (`/pesquisa-legislativa`), Propostas (`/propostas`) |
| Comunicação e alertas | Comunicação (`/comunicacao`), Alertas (`/alertas`) |
| Financeiro | Financeiro (`/financeiro`), Pagamentos (`/pagamentos`), Notas e reembolsos (`/reembolsos`) |
| Estratégia e resultados | Resultado Eleições 2026 (`/resultados-2026`), Meu Resultado (`/meu-resultado`), Estratégias (`/estrategias`) |
| Configurações do gabinete | Configurações (`/configuracoes`), Conformidade (`/conformidade`), Integrações (`/integracoes`, disponível atualmente na prévia C03) |
| Administração da plataforma | Gabinetes (`/administracao-plataforma`), Planos (`/administracao-plataforma/planos`), Faturamento (`/administracao-plataforma/faturamento`) |

Para o superadmin autenticado, as três rotas de Administração da plataforma abrem Gabinetes, Planos ou Faturamento do Console Superadmin. A autorização usa o papel persistido da plataforma. Gabinetes combina a projeção de navegação C02 com as operações C10 de implantação e prontidão; Planos e Faturamento usam exclusivamente a Callable C10. As ações são revalidadas no backend e não usam SDK direto do Firestore. App Check, gates e integração remota permanecem conforme os contratos de cada Callable e não são presumidos pela navegação. As rotas não usam o menu operacional legado.

Esse agrupamento não muda o modo persistido `campaign`/`mandate` do tenant. Modo, vínculo, permissões e disponibilidade da implementação filtram as páginas antes de construir os módulos. Módulos sem páginas restantes não são exibidos.

`/ativar-mandato` é uma rota de convite e configuração, fora dos módulos e menus operacionais. Usa uma entrada autenticada separada do shell: o destinatário precisa de conta Firebase e e-mail verificado; a tela aceita o token do fragmento do link e o remove do endereço depois da confirmação. A rota usa as ações `accept` de C02 e `get/save/complete` de `mandatoOnboarding`. Não cria contas, não concede acesso ao painel enquanto o tenant está em onboarding e não substitui os gates de Callables/App Check. O acesso direto sem convite aceito mostra estado restrito, sem abrir conteúdo do gabinete.

## Evolução Stitch para Mandato

A organização de destino mantém quatro áreas em ordem fixa e filtra páginas e ações pela [projeção C02 v2](specs/mandato-prime-governance-contract.md#projeção-do-painel-superior). Perfis personalizados combinam permissões registradas sem definir a hierarquia do menu. O [plano Stitch](specs/mandato-prime-stitch-migration.md) mapeia a migração e os contratos por tela. O catálogo operacional descrito acima é a referência enquanto a nova integração estiver pendente.

## Permissões e escopo

O catálogo não atribui permissões. O chamador fornece somente destinos já disponíveis naquele contexto. No painel operacional, o filtro existente por perfil, escopo, modo do tenant e administração global é preservado. A migração para grants C02 não é ativada por esta navegação. Nos templates de design, C02 usa a capacidade explícita de plataforma validada e C03 usa o contexto de leitura de integrações; gestão de credenciais continua sendo verificada separadamente.

Ser administrador da plataforma não concede acesso implícito ao gabinete. Não adicionar módulos de gabinete ao Console global, nem links globais à página do gabinete, por conveniência de navegação. Links diretos e operações continuam sujeitos à autorização real do backend e às regras de dados, conforme o [modelo de segurança](security-model.md).

Não publicar destinos fictícios ou telas de contratos futuros para preencher o menu. As prévias sintéticas C03/C04 compartilham os destinos implementados Configurações do gabinete → Integrações e Emendas → Acompanhamento, no mesmo gabinete fictício. A troca ocorre pela URL, com suporte a links diretos e voltar/avançar; não inclui acesso global à plataforma. No painel operacional, as páginas legadas já implementadas são agrupadas conforme o catálogo.

## Implementação e verificação

O [seletor compartilhado](../components/prime/module-selector.tsx) recebe módulos filtrados, módulo ativo e callback de navegação. O [shell operacional](../app/production-page.tsx) usa React Router. O [template Maré legado](../components/prime/console-template.tsx) deriva a seleção da URL e aceita navegação injetada; as prévias de gabinete compartilham um roteador local sintético que monta a tela correspondente; a ausência de callback mantém links completos.

Verificar filtragem, módulos vazios, seleção pela URL, subrotas, troca de módulo, voltar/avançar, links diretos, revogação do contexto e navegação por teclado em desktop e celular. Testes não substituem a autorização do backend nem autorizam ativação de contratos remotos.

Testes do catálogo: `node --test tests/prime-navigation.test.mjs`. Testes de navegador: `node tests/mandato-ui.browser.mjs --group=navigation`. A fixture exclusiva do shell simula navegação entre destinos locais para testar o componente; não representa uma entrega das telas de negócio. A execução depende do runtime descrito em [testes de interface](../tests/mandato-ui/README.md).

A primeira superfície de design C04 publica `/emendas/acompanhamento` no módulo Emendas e permite alternar para a prévia de Integrações, conforme [acompanhamento C04](specs/mandato-prime-tracking-design.md). As demais entradas do módulo continuam restritas aos contextos em que suas implementações já estão disponíveis.

A prévia C05 agrega `/emendas` (resumo executivo), Acompanhamento e Integrações no mesmo contexto sintético de gabinete, conforme a [primeira superfície C05](specs/mandato-prime-budget-design.md). As prévias anteriores preservam seu catálogo até a aprovação da tela nova.

A prévia C06 disponibiliza Legislativo → Propostas (`/propostas`) para produção oficial RF-19, conforme a [primeira superfície C06](specs/mandato-prime-legislative-design.md), com grant de leitura explícito. Minutas e monitores não recebem entradas antecipadas.

As superfícies C06–C09 e seus grants de apresentação estão documentados na [adoção visual dos contratos disponíveis](specs/mandato-prime-workspace-design.md). Na prévia, as rotas implementadas são adicionadas ao catálogo somente quando o escopo dispõe do grant correspondente.

A [prévia do shell e perfis C02 v2](specs/mandato-prime-governance-v2-design.md) implementa as quatro áreas com projeção injetável e revalidação. A operação usa o mesmo catálogo para o shell protegido e destinos preparados: cada rota só aparece depois de anunciada pelo servidor e passa pela mesma projeção antes de montar conteúdo. Equipe reutiliza sua tela C02 v2; destinos sem conteúdo de domínio mostram estado de preparação. Campanha e Superadmin mantêm catálogos independentes. A Callable permanece sob gate e migração próprios; sem `VITE_APP_CHECK_SITE_KEY` ou backend v2 disponível, o conteúdo privado fecha. A prévia de C02 v2 usa fixtures sintéticas e não comprova integração Firebase.

Na SPA operacional, o gabinete C02 v2 apresenta essa projeção no cabeçalho e na barra lateral do painel existente da `developer`, com a mesma URL como seleção. O menu, a entrada pela raiz e a rota direta compartilham a decisão de autorização. A tela Equipe e permissões consome `mandatoTeam` v2. O destino `budget.assistant` abre o [chat factual C11](specs/mandato-ai-chat-contract.md) em `/emendas/assistente` apenas quando o backend o anuncia com a flag ativa e `orcamento.emendas.read`; a Callable revalida o acesso. As demais rotas sem integração exibem título e estado de preparação até que suas leituras e operações sejam compatíveis com C02. O catálogo de apresentação não autoriza consultas ou mutações. As telas dos gabinetes `legacy` continuam no fluxo operacional anterior, conforme o modo confirmado por C01.

Lideranças (`/liderancas`), cadastro demonstrativo (`/liderancas/nova`), perfil demonstrativo (`/liderancas/:id`) e recepção demonstrativa (`/recepcao`) montam uma só área de Atuação Política dentro da fronteira C02 v2. As seções e ações de cadastro/perfil trocam o conteúdo localmente; o seletor principal continua fazendo a troca de módulos. `/liderancas` e `/recepcao` permanecem entradas diretas para respeitar os respectivos destinos autorizados pelo C02; os subcaminhos de Lideranças dependem do destino pai. Essas telas mostram registros fictícios e mantêm alterações somente na memória da tela; não consultam nem gravam dados do gabinete. O contrato C07 e seus grants próprios continuam necessários para uma integração funcional e não são concedidos pela navegação C02.

A prévia local `firebase-app/political-preview.html` usa a mesma hierarquia visual do menu Mandato: macroárea no cabeçalho, contexto da página e páginas no menu lateral. Ela reúne Diretório e carômetro, cadastro/perfil, recepção, agenda/eventos, portaria, acervo, comunicação/pesquisas, território, inscrição e relatórios. A seleção funciona dentro da prévia e mantém dados fictícios em memória; não cria rotas operacionais nem concede acesso aos módulos do C02.

O endereço operacional antigo `/agenda` encaminha para `/eventos` somente quando o destino C02 de eventos está autorizado. Outros endereços desconhecidos permanecem indisponíveis.

O `authorizationMode` de [C01](specs/mandato-prime-access-contract.md#resposta-de-sucesso) define a precedência do shell para Mandato. `legacy` preserva as rotas e o conteúdo operacionais existentes sem depender da Callable v2. `c02-v2` encaminha toda rota privada pela projeção, inclusive `/` e caminhos antigos. A raiz segue o primeiro destino anunciado e implementado. Em caminhos com destinos sobrepostos, a rota mais específica do catálogo é resolvida antes de conferir o acesso. Sem confirmação para esse destino, o conteúdo fica fechado. Campo ausente ou desconhecido bloqueia a entrada de membros de Mandato. Campanha, páginas públicas e Superadmin mantêm seus fluxos.

A administração apresenta páginas independentes no menu lateral: Gabinetes (`/administracao-plataforma`), Planos (`/administracao-plataforma/planos`), Faturamento (`/administracao-plataforma/faturamento`) e Suporte (`/administracao-plataforma/suporte`). O painel de suporte é montado exclusivamente na sua rota; a navegação preserva os dados da sessão já carregados. Todas exigem acesso de plataforma persistido.

Na administração, a troca entre páginas reutiliza dados em memória e preserva filtros e formulários durante a sessão autorizada. As cobranças são pré-carregadas após a primeira leitura da administração. A ação Atualizar mantém o conteúdo visível durante a consulta; mutações atualizam suas listas afetadas. Nenhum cache concede autorização e o servidor revalida cada operação. O estado é descartado ao desmontar a sessão; não há persistência em localStorage.

Na prévia Stitch TEST, `/budget/programas` e `/budget/alertas-programas` são as páginas de Consulta e Alertas de Programas, ambas condicionadas ao destino `budget.programs` e à permissão de leitura de emendas. São rotas de apresentação sintética; os detalhes e limites estão no [C04-P1](specs/mandato-prime-programs-contract.md).

No aplicativo operacional autenticado, `/mapa-territorial` usa o shell Stitch com a projeção C02 v2 revalidada pela barreira de navegação e consulta `mandatePublicData` para eleitos atuais. A entrada TEST `/political/mapa` continua isolada da API real porque sua autenticação é simulada; ver [Módulo Mandato](modules/mandate.md).

## Atuação Política no shell Stitch TEST

O Next.js integra a rota [AP01 · Diretório de Lideranças](specs/atuacao-politica/diretorio-liderancas.md) pelo C07. A entrada `/diretorio-liderancas` e o alias `/liderancas` compartilham a tela, e `/liderancas/:id` abre a projeção básica autorizada pelo backend.

O [AP02 · Cadastro de Liderança](specs/atuacao-politica/cadastro-lideranca.md) usa `/cadastro-lideranca` e o alias `/liderancas/nova`. O cadastro exige `politica.liderancas.write` e o perfil que abre após a confirmação continua sujeito ao grant de leitura.

O [AP03 · Perfil da Liderança](specs/atuacao-politica/perfil-lideranca.md) amplia `/liderancas/:id` com identidade, contatos sob ação explícita e histórico por registro. O menu `/perfil-lideranca` orienta a seleção pelo Diretório.

A entrada `stitch-shell-preview.html` em modo TEST oferece Carômetro/cadastro/perfil (`political.leaders`), Recepção (`political.reception`), Mapa territorial (`political.territory`), Agenda Oficial/Agenda Interna/detalhe/acervo/QR de evento (`political.events`), Portaria (`political.eventCheckIn`), Comunicação/Pesquisas (`political.communications`) e Resumo territorial/Relatórios/Conferência factual (`political.reports`). QR do Assessor reutiliza `office.self`. O Mapa em `/political/mapa` exige `politica.territorio.read` e reutiliza a tela do shell operacional `/mapa-territorial`; a consulta de eleitos atuais usa representantes fictícios identificados como TEST. O Resumo em `/political/territorio` permanece o briefing C09. São mapeamentos de apresentação para destinos C02 existentes; as ações de domínio revalidam seus próprios grants. O detalhe usa `/political/detalhe?event=…`; o parâmetro apenas seleciona um evento, sem conceder acesso. Recepção e Portaria mantêm o menu e o cabeçalho comuns do Stitch, com formulários e painéis operacionais compactos na área de conteúdo. O menu marca a Recepção ou o subitem Portaria conforme a rota. A Portaria exige também leitura de eventos para selecionar o contexto autorizado. O seletor global de exercício não aparece nas telas políticas, que usam seus recortes próprios quando aplicáveis. Rotas, estados e bloqueios: [passagem C07–C09](specs/mandato-prime-political-stitch-progress.md).

Os formulários `/political/inscricao?convite=…` e `/political/pesquisa?token=…` abrem fora do shell privado, em tema claro. Os links/recibos da simulação vivem somente na mesma sessão; isso não comprova o acesso público remoto. Em `/political/resultado`, o cenário TEST padrão oferece uma prévia visual de Meu resultado com dados eleitorais e sociais sintéticos, sem chamadas ao TSE, Instagram ou Firebase privados. Ela não representa um destino nem um grant C02; nos demais cenários a entrada continua bloqueada. `/political/estrategias` e seus detalhes usam fixture sintética, destino `political.strategies` e grant `politica.estrategias.read`; a consulta eleitoral geral permanece sem destino próprio.


No submenu **Agenda e eventos**, **Agenda Oficial** (`/political/agenda-oficial`) usa a mesma interface da agenda operacional, com estilos Stitch e dados sintéticos. **Agenda Interna** (`/political/agenda`, também acessível por `/political/eventos`) mantém o fluxo C08 de organização de eventos. A entrada de Agenda Oficial em TEST exige `political.events` e `politica.eventos.read`. Quem tem somente leitura consulta os compromissos e as fontes oficiais simuladas. Em TEST, criação, edição e a área de mobilização exigem também `politica.eventos.write`. Veja a [passagem da Agenda Oficial](specs/mandato-prime-political-stitch-progress.md#agenda-oficial-do-legado-no-stitch-test).

A gestão de equipe aguarda a restauração da sessão e a leitura das permissões antes de avaliar o acesso. Uma falha transitória de consulta oferece nova tentativa. A entrada pelo convite de equipe permite autenticar e aceitar o vínculo antes de abrir a navegação do gabinete. O catálogo de perfis inicia pelo filtro Ativos e agrupa permissões por área na visualização e na edição.
